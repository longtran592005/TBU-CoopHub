import { describe, expect, it } from "vitest";
import { Pool } from "@neondatabase/serverless";
import { MIGRATIONS } from "../src/lib/db/migrations";
import { hashPassword, verifyPassword } from "../src/lib/password";

const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
const prodDbUrl = process.env.DATABASE_URL?.trim();

const shouldRun = Boolean(testDbUrl) && testDbUrl !== prodDbUrl;

/**
 * Test tích hợp chạy trên MỘT NHÁNH NEON RIÊNG (TEST_DATABASE_URL).
 * Tuyệt đối KHÔNG chạy trên dữ liệu chính (DATABASE_URL).
 */
describe.skipIf(!shouldRun)("Neon Integration Test (nhánh TEST riêng)", () => {
  it("chạy migrations, lưu/đọc rate limit và mở khóa mật khẩu DEMO trong transaction", async () => {
    const pool = new Pool({ connectionString: testDbUrl! });
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      for (const mig of MIGRATIONS) {
        await client.query(mig.sql);
      }

      // Test login_rate_limits
      const key = "neon-test@tbu.edu.vn|127.0.0.1";
      await client.query(
        `INSERT INTO login_rate_limits (rate_key, attempts, window_start, locked_until)
         VALUES ($1, 5, NOW(), NOW() + INTERVAL '15 minutes')
         ON CONFLICT (rate_key) DO UPDATE SET attempts = 5`,
        [key]
      );
      const rl = await client.query(
        "SELECT attempts FROM login_rate_limits WHERE rate_key = $1",
        [key]
      );
      expect(Number(rl.rows[0].attempts)).toBe(5);

      // Test hash & verify scrypt round-trip
      const hash = await hashPassword("NeonBranchTest#2026");
      expect(await verifyPassword("NeonBranchTest#2026", hash)).toBe(true);

      // Rollback để không làm bẩn nhánh test
      await client.query("ROLLBACK");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  }, 60_000);

  it("restoreFullBackup rollback toàn bộ (dữ liệu + quỹ + tệp cũ còn nguyên) khi lỗi ghi tệp minh chứng", async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = testDbUrl!;
    try {
      const { getRepository } = await import("../src/lib/db/repository");
      const { listFunds } = await import("../src/lib/funds-store");
      const { listAllPrivateEvidenceFiles } = await import("../src/lib/file-storage");
      const repo = getRepository();
      const before = await repo.listAllState();
      const admin = before.users.find((u) => u.role === "ADMIN")!;
      const beforeFunds = await listFunds();
      const beforeFiles = await listAllPrivateEvidenceFiles();

      const fakeFiles = before.evidences.map((ev) => ({
        evidenceId: ev.id,
        fileName: ev.fileName || `${ev.id}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 12,
        contentBase64: Buffer.from("%PDF-1.4\n%x\n", "ascii").toString("base64"),
      }));

      await expect(
        repo.restoreFullBackup({
          data: before,
          funds: beforeFunds,
          evidenceFiles: fakeFiles,
          actor: admin,
          __testFailOnStep: "ON_EVIDENCE_FILE",
        })
      ).rejects.toThrow(/rollback/i);

      const after = await repo.listAllState();
      expect(after.partners.map((p) => p.id).sort()).toEqual(before.partners.map((p) => p.id).sort());
      expect(after.agreements.map((a) => a.id).sort()).toEqual(before.agreements.map((a) => a.id).sort());
      expect(after.commitments.map((c) => c.id).sort()).toEqual(before.commitments.map((c) => c.id).sort());
      expect(after.evidences.map((e) => e.id).sort()).toEqual(before.evidences.map((e) => e.id).sort());
      expect((await listFunds()).map((f) => f.id).sort()).toEqual(beforeFunds.map((f) => f.id).sort());
      expect((await listAllPrivateEvidenceFiles()).map((f) => f.evidenceId).sort()).toEqual(
        beforeFiles.map((f) => f.evidenceId).sort()
      );
    } finally {
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }
  }, 60_000);
});
