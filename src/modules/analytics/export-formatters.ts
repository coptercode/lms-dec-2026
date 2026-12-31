import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

function toCellString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return JSON.stringify(value);
}

/**
 * Neutralizes spreadsheet formula injection in CSV and XLSX cells.
 * Any string starting with =, +, -, @, tab, or CR is prefixed with a single quote.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = toCellString(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvField(raw: string): string {
  const safe = sanitizeSpreadsheetCell(raw);
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildCsvBuffer(headers: string[], rows: unknown[][]): Buffer {
  const lines = [headers.map(escapeCsvField).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvField(toCellString(cell))).join(','));
  }
  return Buffer.from(lines.join('\r\n'), 'utf8');
}

export async function buildXlsxBuffer(
  sheetName: string,
  headers: string[],
  rows: unknown[][],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.addRow(headers.map(sanitizeSpreadsheetCell));
  for (const row of rows) {
    sheet.addRow(row.map(sanitizeSpreadsheetCell));
  }
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildPdfBuffer(title: string, headers: string[], rows: unknown[][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', reject);

    doc.fontSize(16).text(title, { underline: true });
    doc.moveDown();
    doc.fontSize(10).text(headers.join(' | '));
    doc.moveDown(0.5);
    for (const row of rows) {
      doc.fontSize(9).text(row.map((c) => sanitizeSpreadsheetCell(c)).join(' | '));
    }
    doc.end();
  });
}
