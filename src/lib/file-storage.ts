import { Pool } from "@neondatabase/serverless";
import { DatabaseError, ValidationError } from "./errors";

export const MAX_EVIDENCE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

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

export function validateEvidenceFile(file: {
  name: string;
  type: string;
  size: number;
}): void {
  if (!file.name || file.name.trim().length === 0) {
    throw new ValidationError("Tệp minh chứng thiếu tên tệp.");
  }
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(file.type)) {
    throw new ValidationError(
      "Chỉ chấp nhận tệp PDF hoặc ảnh (PNG, JPEG, WEBP)."
    );
  }
  if (file.size <= 0) {
    throw new ValidationError("Tệp minh chứng đang rỗng.");
  }
  if (file.size > MAX_EVIDENCE_FILE_BYTES) {
    throw new ValidationError("Dung lượng tệp vượt quá giới hạn tối đa 5 MB.");
  }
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

export async function savePrivateEvidenceFile(file: StoredEvidenceFile): Promise<void> {
  const url = getDatabaseUrl();
  if (!url) {
    getMemoryStore().set(file.evidenceId, file);
    return;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await ensureFileTable(pool);
    await pool.query(
      `INSERT INTO evidence_files (evidence_id, file_name, mime_type, size_bytes, content)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (evidence_id) DO UPDATE
       SET file_name = EXCLUDED.file_name,
           mime_type = EXCLUDED.mime_type,
           size_bytes = EXCLUDED.size_bytes,
           content = EXCLUDED.content,
           uploaded_at = NOW()`,
      [file.evidenceId, file.fileName, file.mimeType, file.sizeBytes, file.data]
    );
  } catch (err) {
    console.error("[TBU CoopHub] Lỗi lưu tệp minh chứng riêng tư:", err);
    throw new DatabaseError("Không thể lưu tệp minh chứng lên kho lưu trữ riêng tư.");
  } finally {
    await pool.end();
  }
}

export async function getPrivateEvidenceFile(
  evidenceId: string
): Promise<StoredEvidenceFile | null> {
  const url = getDatabaseUrl();
  if (!url) {
    return getMemoryStore().get(evidenceId) || null;
  }

  const pool = new Pool({ connectionString: url });
  try {
    await ensureFileTable(pool);
    const res = await pool.query(
      "SELECT evidence_id, file_name, mime_type, size_bytes, content FROM evidence_files WHERE evidence_id = $1 LIMIT 1",
      [evidenceId]
    );
    if (res.rows.length === 0) return null;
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
