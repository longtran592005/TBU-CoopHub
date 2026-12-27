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

export const MIN_PASSWORD_LENGTH = 10;

/**
 * Băm mật khẩu an toàn bằng scrypt + salt ngẫu nhiên 16 byte.
 * Bắt buộc tối thiểu 10 ký tự.
 */
export function validatePasswordPolicy(password: string): { valid: boolean; error?: string } {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`,
    };
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  const check = validatePasswordPolicy(password);
  if (!check.valid) {
    throw new Error(check.error);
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
