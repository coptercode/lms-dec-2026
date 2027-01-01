import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import yauzl from 'yauzl';
import { BadRequestError } from '../errors/app-error.js';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'video/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  [DOCX_MIME]: 'docx',
  [PPTX_MIME]: 'pptx',
};

export interface OoxmlZipLimits {
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
  maxCompressionRatio: number;
}

export const DEFAULT_OOXML_LIMITS: OoxmlZipLimits = {
  maxEntries: 500,
  maxEntryBytes: 10 * 1024 * 1024,
  maxTotalBytes: 30 * 1024 * 1024,
  maxCompressionRatio: 100,
};

const MACRO_PATH_PATTERNS = [
  /vbaproject\.bin$/i,
  /vbadata\.xml$/i,
  /vbasignature\.bin$/i,
  /\/vba\//i,
  /\.(docm|pptm|xlsm|dotm|potm)$/i,
];

/**
 * Validates DOCX/PPTX ZIP archives using the maintained `yauzl` streaming library.
 * Enforces entry count, per-entry unpacked bytes, total unpacked bytes, and
 * compression-ratio limits WHILE unpacking (never trusting ZIP header sizes).
 * Rejects fake files missing required OOXML parts and rejects macro-enabled content.
 */
export async function validateOoxmlZip(
  buffer: Buffer,
  mimeType: string,
  limits: OoxmlZipLimits = DEFAULT_OOXML_LIMITS,
): Promise<{ entryCount: number; totalUnpackedBytes: number }> {
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new BadRequestError('File is not a valid ZIP-based Office document');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: Error, zipfile?: yauzl.ZipFile) => {
      if (settled) return;
      settled = true;
      if (zipfile) {
        try {
          zipfile.close();
        } catch {
          // ignore close errors
        }
      }
      reject(err);
    };

    yauzl.fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: false },
      (openErr, zipfile) => {
        if (openErr) {
          fail(new BadRequestError('Invalid or corrupted DOCX/PPTX archive'));
          return;
        }

        let entryCount = 0;
        let totalUnpackedBytes = 0;
        let hasContentTypes = false;
        let hasMainPart = false;
        let contentTypesXml = '';

        const requiredMainPart = mimeType === DOCX_MIME ? 'word/document.xml' : 'ppt/presentation.xml';

        zipfile.on('error', () => {
          fail(new BadRequestError('Invalid or corrupted DOCX/PPTX archive'), zipfile);
        });

        zipfile.on('end', () => {
          if (settled) return;
          if (!hasContentTypes || !hasMainPart) {
            fail(
              new BadRequestError(
                `Fake or invalid ${mimeType === DOCX_MIME ? 'DOCX' : 'PPTX'} file: missing required OOXML structure`,
              ),
            );
            return;
          }
          if (/macroEnabled|vbaProject/i.test(contentTypesXml)) {
            fail(new BadRequestError('Macro-enabled Office documents are not permitted'));
            return;
          }
          settled = true;
          resolve({ entryCount, totalUnpackedBytes });
        });

        zipfile.on('entry', (entry: yauzl.Entry) => {
          if (settled) return;
          entryCount += 1;
          if (entryCount > limits.maxEntries) {
            fail(
              new BadRequestError(
                `ZIP bomb rejected: archive exceeds max entry count (${String(limits.maxEntries)})`,
              ),
              zipfile,
            );
            return;
          }

          const normalizedName = entry.fileName.replace(/\\/g, '/');
          if (normalizedName.includes('..') || normalizedName.startsWith('/')) {
            fail(new BadRequestError('ZIP entry path traversal rejected'), zipfile);
            return;
          }
          if (MACRO_PATH_PATTERNS.some((re) => re.test(normalizedName))) {
            fail(new BadRequestError('Macro-enabled Office documents are not permitted'), zipfile);
            return;
          }

          if (normalizedName === '[Content_Types].xml') {
            hasContentTypes = true;
          }
          if (normalizedName === requiredMainPart) {
            hasMainPart = true;
          }

          // Directories have trailing slash and no stream body to unpack
          if (/\/$/.test(normalizedName)) {
            zipfile.readEntry();
            return;
          }

          zipfile.openReadStream(entry, (streamErr, readStream) => {
            if (streamErr) {
              fail(new BadRequestError('Failed to unpack DOCX/PPTX entry'), zipfile);
              return;
            }

            let entryUnpackedBytes = 0;
            const captureContentTypes = normalizedName === '[Content_Types].xml';
            const ctChunks: Buffer[] = [];

            readStream.on('data', (chunk: Buffer) => {
              if (settled) {
                readStream.destroy();
                return;
              }
              entryUnpackedBytes += chunk.length;
              totalUnpackedBytes += chunk.length;

              if (entryUnpackedBytes > limits.maxEntryBytes) {
                readStream.destroy();
                fail(
                  new BadRequestError(
                    `ZIP bomb rejected: unpacked entry exceeds limit (${String(limits.maxEntryBytes)} bytes)`,
                  ),
                  zipfile,
                );
                return;
              }

              if (totalUnpackedBytes > limits.maxTotalBytes) {
                readStream.destroy();
                fail(
                  new BadRequestError(
                    `ZIP bomb rejected: total unpacked size exceeds limit (${String(limits.maxTotalBytes)} bytes)`,
                  ),
                  zipfile,
                );
                return;
              }

              if (
                buffer.length > 0 &&
                totalUnpackedBytes > limits.maxCompressionRatio * buffer.length &&
                totalUnpackedBytes > 64 * 1024
              ) {
                readStream.destroy();
                fail(
                  new BadRequestError('ZIP bomb rejected: compression ratio exceeds safe limit'),
                  zipfile,
                );
                return;
              }

              if (captureContentTypes) {
                ctChunks.push(chunk);
              }
            });

            readStream.on('error', () => {
              fail(new BadRequestError('Corrupted stream inside DOCX/PPTX archive'), zipfile);
            });

            readStream.on('end', () => {
              if (settled) return;
              if (captureContentTypes) {
                contentTypesXml = Buffer.concat(ctChunks).toString('utf8');
              }
              zipfile.readEntry();
            });
          });
        });

        zipfile.readEntry();
      },
    );
  });
}

export async function validateUploadContent(
  buffer: Buffer,
  mimeType: string,
): Promise<void> {
  if (!matchesFileSignature(buffer, mimeType)) {
    throw new BadRequestError('Uploaded file content does not match declared MIME type');
  }
  if (mimeType === DOCX_MIME || mimeType === PPTX_MIME) {
    await validateOoxmlZip(buffer, mimeType);
  }
}

/**
 * Verifies the actual content signature (magic bytes) of an uploaded buffer,
 * rather than trusting only the client-declared Content-Type / MIME header.
 */
export function matchesFileSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;

  switch (mimeType) {
    case 'application/pdf':
      // %PDF-
      return (
        buffer.length >= 5 &&
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46 &&
        buffer[4] === 0x2d
      );
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'video/mp4':
      // "ftyp" at offset 4
      return (
        buffer.length >= 8 &&
        buffer[4] === 0x66 &&
        buffer[5] === 0x74 &&
        buffer[6] === 0x79 &&
        buffer[7] === 0x70
      );
    case 'audio/mpeg':
      // ID3 tag or MPEG frame sync
      return (
        (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) ||
        (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2))
      );
    case DOCX_MIME:
    case PPTX_MIME:
      // ZIP local file header PK\x03\x04 (deep OOXML/macro/zip-bomb checks run in validateOoxmlZip)
      return (
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04
      );
    default:
      return false;
  }
}

export interface StorageAdapter {
  generateStorageKey(scopePrefix: string, resourceId: string, mimeType: string): string;
  writeObject(storageKey: string, data: Buffer): Promise<void>;
  readObject(storageKey: string): Promise<Buffer>;
  deleteObject(storageKey: string): Promise<void>;
  signDownloadToken(storageKey: string, ttlSeconds: number): string;
  verifyDownloadToken(token: string): { storageKey: string } | null;
}

/**
 * Local filesystem storage adapter for development and testing ONLY.
 * Strictly blocks path traversal outside the configured base directory.
 */
export class LocalStorageAdapter implements StorageAdapter {
  private readonly baseDir: string;

  constructor(
    localStorageDir: string,
    private readonly signingSecret: string,
  ) {
    this.baseDir = path.resolve(localStorageDir);
  }

  generateStorageKey(scopePrefix: string, resourceId: string, mimeType: string): string {
    const ext = ALLOWED_UPLOAD_TYPES[mimeType];
    if (!ext) {
      throw new BadRequestError(`Unsupported MIME type: ${mimeType}`);
    }
    const safePrefix = scopePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeResourceId = resourceId.replace(/[^a-zA-Z0-9_-]/g, '');
    return `${safePrefix}/${safeResourceId}/${crypto.randomUUID()}.${ext}`;
  }

  resolveSafePath(storageKey: string): string {
    if (!storageKey || storageKey.includes('\0') || path.isAbsolute(storageKey)) {
      throw new BadRequestError('Invalid storage key');
    }
    const normalized = path.normalize(storageKey);
    if (normalized.startsWith('..') || normalized.includes(`..${path.sep}`)) {
      throw new BadRequestError('Path traversal detected in storage key');
    }
    const resolved = path.resolve(this.baseDir, normalized);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new BadRequestError('Resolved storage path escapes base directory');
    }
    return resolved;
  }

  async writeObject(storageKey: string, data: Buffer): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, data);
  }

  async readObject(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return fs.readFile(fullPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await fs.rm(fullPath, { force: true });
  }

  signDownloadToken(storageKey: string, ttlSeconds: number): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = Buffer.from(JSON.stringify({ k: storageKey, exp }), 'utf8').toString(
      'base64url',
    );
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyDownloadToken(token: string): { storageKey: string } | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        k?: string;
        exp?: number;
      };
      if (typeof parsed.k !== 'string' || typeof parsed.exp !== 'number') return null;
      if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
      return { storageKey: parsed.k };
    } catch {
      return null;
    }
  }
}
