import crypto from "crypto";
import { Pool } from "@neondatabase/serverless";

const DEMO_USERS = [
  { id: "user-admin", envKey: "DEMO_ADMIN_PASSWORD" },
  { id: "user-bgh", envKey: "DEMO_BGH_PASSWORD" },
  { id: "user-htpt", envKey: "DEMO_HTPT_PASSWORD" },
  { id: "user-cntt", envKey: "DEMO_CNKT_PASSWORD" },
  { id: "user-ktqt", envKey: "DEMO_KTL_PASSWORD" },
];

function hashPasswordScrypt(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(`scrypt:${salt.toString("hex")}:${derivedKey.toString("hex")}`);
    });
  });
}

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error("Thiếu DATABASE_URL hoặc POSTGRES_URL.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    let updated = 0;

    for (const u of DEMO_USERS) {
      const password =
        process.env[u.envKey]?.trim() ||
        process.env.DEMO_DEFAULT_PASSWORD?.trim();

      if (!password) {
        console.log(`[SKIP] ${u.id}: chưa đặt ${u.envKey} hoặc DEMO_DEFAULT_PASSWORD`);
        continue;
      }

      if (password.length < 10) {
        throw new Error(`Mật khẩu cho ${u.id} phải có ít nhất 10 ký tự.`);
      }

      const hash = await hashPasswordScrypt(password);
      const res = await client.query(
        `UPDATE users
         SET password_hash = $1, active = TRUE
         WHERE id = $2 AND is_demo = TRUE`,
        [hash, u.id]
      );
      if (res.rowCount && res.rowCount > 0) {
        updated += 1;
        console.log(`[OK] Đã cập nhật & mở khóa mật khẩu DEMO cho ${u.id}`);
      } else {
        console.log(`[INFO] Không tìm thấy tài khoản DEMO ${u.id} trong bảng users.`);
      }
    }

    await client.query("COMMIT");
    console.log(`\nHoàn tất: đã cập nhật ${updated} tài khoản DEMO.`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Cập nhật mật khẩu DEMO thất bại, đã ROLLBACK:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
