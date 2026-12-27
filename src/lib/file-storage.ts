import { Pool } from "@neondatabase/serverless";
import { DatabaseError, ValidationError } from "./errors";

export const MAX_EVIDENCE_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (phù hợp giới hạn request body của Vercel)

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export interface StoredEvidenceFile {
  evidenceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  data: Buffer;
}

declare global {
  // eslint-disable-next-line no-var
  var __tbuPrivateFileMemory: Map<string, StoredEvidenceFile> | undefined;
  // eslint-disable-next-line no-var
  var __tbuFileTableReady: boolean | undefined;
}

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

function getMemoryStore(): Map<string, StoredEvidenceFile> {
  if (!globalThis.__tbuPrivateFileMemory) {
    globalThis.__tbuPrivateFileMemory = new Map();
  }
  return globalThis.__tbuPrivateFileMemory;
}

/**
 * Kiểm tra chữ ký đầu tệp (magic bytes) để không chỉ tin MIME type do client gửi.
 */
export function detectFileTypeByMagicBytes(data: Buffer): string | null {
  if (!data || data.length < 4) return null;

  // PDF: %PDF-
  if (
    data.length >= 5 &&
    data[0] === 0x25 &&
    data[1] === 0x50 &&
    data[2] === 0x44 &&
    data[3] === 0x46 &&
    data[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }

  // WEBP: RIFF....WEBP
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function validateEvidenceFile(file: {
  name: string;
  type: string;
  size: number;
  data?: Buffer;
}): string {
  if (!file.name || file.name.trim().length === 0) {
    throw new ValidationError("Tệp minh chứng thiếu tên tệp.");
  }
  if (file.size <= 0) {
    throw new ValidationError("Tệp minh chứng đang rỗng.");
  }
  if (file.size > MAX_EVIDENCE_FILE_BYTES) {
    throw new ValidationError("Dung lượng tệp vượt quá giới hạn tối đa 4 MB.");
  }
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(file.type)) {
    throw new ValidationError("Chỉ chấp nhận tệp PDF hoặc ảnh (PNG, JPEG, WEBP).");
  }

  if (file.data) {
    const detected = detectFileTypeByMagicBytes(file.data);
    if (!detected) {
      throw new ValidationError(
        "Nội dung đầu tệp không khớp định dạng PDF, PNG, JPEG hoặc WEBP hợp lệ."
      );
    }
    if (detected !== file.type) {
      throw new ValidationError(
        "Định dạng thực tế của tệp không khớp với loại tệp (MIME) đã khai báo."
      );
    }
    return detected;
  }

  return file.type;
}

export function sanitizeFileName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._\-\u00C0-\u024F\u1E00-\u1EFF]/g, "_").slice(0, 140);
}

async function ensureFileTable(pool: Pool): Promise<void> {
  if (globalThis.__tbuFileTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS evidence_files (
      evidence_id TEXT PRIMARY KEY REFERENCES evidences(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      content BYTEA NOT NULL,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  globalThis.__tbuFileTableReady = true;
}

export function savePrivateEvidenceFileMemory(file: StoredEvidenceFile): void {
  getMemoryStore().set(file.evidenceId, file);
}

export function deletePrivateEvidenceFileMemory(evidenceId: string): void {
  getMemoryStore().delete(evidenceId);
}

export async function listAllPrivateEvidenceFiles(): Promise<
  Array<{
    evidenceId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }>
> {
  const url = getDatabaseUrl();
  if (!url) {
    return Array.from(getMemoryStore().values()).map((f) => ({
      evidenceId: f.evidenceId,
      fileName: f.fileName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      contentBase64: f.data.toString("base64"),
    }));
  }

  const pool = new Pool({ connectionString: url });
  try {
    await ensureFileTable(pool);
    const res = await pool.query(
      "SELECT evidence_id, file_name, mime_type, size_bytes, content FROM evidence_files ORDER BY evidence_id ASC"
    );
    return res.rows.map((row) => {
      const buf = Buffer.from(row.content);
      return {
        evidenceId: String(row.evidence_id),
        fileName: String(row.file_name),
        mimeType: String(row.mime_type),
        sizeBytes: Number(row.size_bytes),
        contentBase64: buf.toString("base64"),
      };
    });
  } finally {
    await pool.end();
  }
}

export async function restorePrivateEvidenceFiles(
  files: Array<{
    evidenceId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }>
): Promise<number> {
  const url = getDatabaseUrl();
  if (!url) {
    const store = getMemoryStore();
    for (const f of files) {
      store.set(f.evidenceId, {
        evidenceId: f.evidenceId,
        fileName: f.fileName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        data: Buffer.from(f.contentBase64, "base64"),
      });
    }
    return files.length;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await ensureFileTable(pool);
    let count = 0;
    for (const f of files) {
      const buf = Buffer.from(f.contentBase64, "base64");
      await pool.query(
        `INSERT INTO evidence_files (evidence_id, file_name, mime_type, size_bytes, content)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (evidence_id) DO UPDATE SET
           file_name = EXCLUDED.file_name,
           mime_type = EXCLUDED.mime_type,
           size_bytes = EXCLUDED.size_bytes,
           content = EXCLUDED.content`,
        [f.evidenceId, f.fileName, f.mimeType, buf.length, buf]
      );
      count++;
    }
    return count;
  } finally {
    await pool.end();
  }
}

/**
 * Tạo nội dung PDF mẫu hợp lệ nhỏ (chỉ chứa chữ ASCII không dấu mô tả tài liệu DEMO)
 * để mọi minh chứng mẫu DEMO đều có thể mở/tải xuống thật.
 */
function buildSampleDemoPdf(title: string): Buffer {
  const safeText = title.replace(/[^\x20-\x7E]/g, " ").replace(/[()\\]/g, "").slice(0, 70);
  const content = `BT /F1 12 Tf 40 740 Td (TBU CoopHub - Minh chung DEMO) Tj 0 -22 Td (${safeText}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${content.length} >> stream
${content}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
trailer << /Size 6 /Root 1 0 R >>
startxref
0
%%EOF
`;
  return Buffer.from(pdf, "ascii");
}

export async function getPrivateEvidenceFile(
  evidenceId: string,
  fallbackFileName?: string
): Promise<StoredEvidenceFile | null> {
  const url = getDatabaseUrl();
  if (!url) {
    const existing = getMemoryStore().get(evidenceId);
    if (existing) return existing;
    if (fallbackFileName && evidenceId.startsWith("ev-")) {
      const demoPdf = buildSampleDemoPdf(fallbackFileName);
      return {
        evidenceId,
        fileName: fallbackFileName,
        mimeType: "application/pdf",
        sizeBytes: demoPdf.length,
        data: demoPdf,
      };
    }
    return null;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await ensureFileTable(pool);
    const res = await pool.query(
      "SELECT evidence_id, file_name, mime_type, size_bytes, content FROM evidence_files WHERE evidence_id = $1 LIMIT 1",
      [evidenceId]
    );
    if (res.rows.length === 0) {
      if (fallbackFileName && evidenceId.startsWith("ev-")) {
        const demoPdf = buildSampleDemoPdf(fallbackFileName);
        return {
          evidenceId,
          fileName: fallbackFileName,
          mimeType: "application/pdf",
          sizeBytes: demoPdf.length,
          data: demoPdf,
        };
      }
      return null;
    }
    const row = res.rows[0];
    return {
      evidenceId: String(row.evidence_id),
      fileName: String(row.file_name),
      mimeType: String(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      data: Buffer.from(row.content),
    };
  } catch (err) {
    console.error("[TBU CoopHub] Lỗi đọc tệp minh chứng riêng tư:", err);
    throw new DatabaseError("Không thể tải tệp minh chứng từ kho lưu trữ.");
  } finally {
    await pool.end();
  }
}
