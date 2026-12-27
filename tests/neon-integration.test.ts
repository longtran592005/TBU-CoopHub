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
  });
});
