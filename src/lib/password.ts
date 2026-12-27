import crypto from "crypto";

const SCRYPT_KEY_LEN = 64;
const SALT_BYTES = 16;

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEY_LEN, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Băm mật khẩu an toàn bằng scrypt + salt ngẫu nhiên 16 byte.
 * Định dạng lưu trữ: `scrypt:<salt_hex>:<hash_hex>`
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password || password.length < 6) {
    throw new Error("Mật khẩu phải có ít nhất 6 ký tự.");
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await scryptAsync(password, salt);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

/**
 * Kiểm tra mật khẩu bằng so sánh hằng thời gian (timingSafeEqual).
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  if (salt.length === 0 || expected.length !== SCRYPT_KEY_LEN) {
    return false;
  }
  const derived = await scryptAsync(password, salt);
  return crypto.timingSafeEqual(derived, expected);
}
