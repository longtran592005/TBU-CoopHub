import fs from "fs";
import path from "path";
import { Pool } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error("Thiếu DATABASE_URL hoặc POSTGRES_URL. Không thể chạy migration.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const schemaPath = path.resolve(process.cwd(), "docs/schema.sql");
    const schemaSql = fs.readFileSync(schemaPath, "utf8");

    await client.query("BEGIN");
    await client.query(schemaSql);
    await client.query("DROP TABLE IF EXISTS coophub_state;");
    await client.query(
      `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
      ["001_initial_relational_schema"]
    );
    await client.query(
      `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
      ["002_drop_legacy_coophub_state"]
    );
    await client.query("COMMIT");

    console.log("Migration hoàn tất thành công (transaction committed).");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Migration thất bại, đã ROLLBACK:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
