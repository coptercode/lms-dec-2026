const ExcelJS = require('exceljs');
const { AppError } = require('./errors');

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB decoded limit
const MAX_IMPORT_ROWS = 5000;

function escapeCsvCell(raw) {
  let str = String(raw ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function serializeCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Dependency-free RFC-4180 CSV parser supporting UTF-8 BOM, quoted fields,
 * escaped double quotes (""), CRLF/LF newlines, and empty-line skipping.
 * Returns { headers: string[], rows: Array<{ rowNumber: number, data: Record<string, string> }> }.
 */
function parseCsv(text, { maxRows = MAX_IMPORT_ROWS } = {}) {
  let input = String(text ?? '');
  if (input.charCodeAt(0) === 0xfeff) {
    input = input.slice(1);
  }

  const parsedRows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      parsedRows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      parsedRows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new AppError(400, 'Malformed CSV: unclosed quoted field');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    parsedRows.push(row);
  }

  // Skip completely blank trailing/interstitial lines
  const nonEmpty = [];
  for (let idx = 0; idx < parsedRows.length; idx++) {
    const r = parsedRows[idx];
    if (r.some((cell) => String(cell ?? '').trim() !== '')) {
      nonEmpty.push({ rawRowNumber: idx + 1, cells: r });
    }
  }

  if (nonEmpty.length === 0) {
    throw new AppError(400, 'CSV file is empty');
  }

  const headers = nonEmpty[0].cells.map((h) => String(h ?? '').trim());
  if (headers.length === 0 || headers.every((h) => !h)) {
    throw new AppError(400, 'CSV header row is missing');
  }

  const dataRows = nonEmpty.slice(1);
  if (dataRows.length > maxRows) {
    throw new AppError(400, `Import exceeds maximum row limit (${maxRows})`);
  }

  const rows = dataRows.map(({ rawRowNumber, cells }) => {
    const data = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        data[headers[c]] = cells[c] !== undefined ? String(cells[c]).trim() : '';
      }
    }
    return { rowNumber: rawRowNumber, data };
  });

  return { headers, rows };
}

function decodeBase64File(contentBase64, maxBytes = MAX_IMPORT_BYTES) {
  const cleaned = String(contentBase64 || '').trim();
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
    throw new AppError(400, 'contentBase64 must be valid base64 data');
  }
  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length === 0) {
    throw new AppError(400, 'Uploaded file cannot be empty');
  }
  if (buffer.length > maxBytes) {
    throw new AppError(413, `Uploaded file exceeds maximum allowed size of ${maxBytes} bytes`);
  }
  return buffer;
}

function extractExcelCellText(cell) {
  const v = cell?.value;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((part) => part.text || '').join('').trim();
    if (v.result !== undefined && v.result !== null) return String(v.result).trim();
    if (v.text !== undefined && v.text !== null) return String(v.text).trim();
    return '';
  }
  return String(v).trim();
}

/**
 * Parses an .xlsx buffer strictly in memory (never extracts to disk, neutralizing zip-slip).
 */
async function parseXlsxBuffer(buffer, { maxRows = MAX_IMPORT_ROWS } = {}) {
  const zipMagic = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  if (buffer.length < 4 || !buffer.subarray(0, 4).equals(zipMagic)) {
    throw new AppError(400, 'Invalid Excel (.xlsx) file signature');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new AppError(400, 'Failed to parse Excel (.xlsx) workbook');
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount === 0) {
    throw new AppError(400, 'Excel workbook contains no worksheet or rows');
  }

  const headerRow = sheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = extractExcelCellText(cell);
  });

  const cleanHeaders = headers.filter(Boolean);
  if (cleanHeaders.length === 0) {
    throw new AppError(400, 'Excel header row is missing');
  }

  const rows = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const excelRow = sheet.getRow(r);
    const data = {};
    let hasValue = false;
    for (let c = 1; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const val = extractExcelCellText(excelRow.getCell(c));
      data[key] = val;
      if (val !== '') hasValue = true;
    }
    if (hasValue) {
      rows.push({ rowNumber: r, data });
      if (rows.length > maxRows) {
        throw new AppError(400, `Import exceeds maximum row limit (${maxRows})`);
      }
    }
  }

  return { headers: cleanHeaders, rows };
}

function sanitizeExcelCellValue(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return str;
}

async function buildXlsxBuffer(sheetName, headers, rows) {
  const workbook = new ExcelJS.Workbook();
  const safeSheetName = String(sheetName || 'Data').replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Data';
  const sheet = workbook.addWorksheet(safeSheetName);
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(row.map(sanitizeExcelCellValue));
  }
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

module.exports = {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  escapeCsvCell,
  serializeCsv,
  parseCsv,
  decodeBase64File,
  parseXlsxBuffer,
  buildXlsxBuffer,
};
