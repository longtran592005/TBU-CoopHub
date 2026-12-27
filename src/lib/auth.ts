import crypto from "crypto";
import { cookies } from "next/headers";
import { getRepository } from "./db/repository";
import { UnauthorizedError } from "./errors";
import { User } from "./types";

export const SESSION_COOKIE_NAME = "tbu_coophub_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 giờ

declare global {
  // eslint-disable-next-line no-var
  var __tbuEphemeralDevSecret: string | undefined;
}

/**
 * Lấy SESSION_SECRET nghiêm ngặt:
 * - Trên production: THIẾU hoặc quá ngắn (< 16 ký tự) -> DỪNG (throw Error), không dùng khóa dự phòng.
 * - Trên dev/test cục bộ: ưu tiên env SESSION_SECRET, nếu chưa đặt thì sinh khóa ngẫu nhiên
 *   tạm thời theo tiến trình (không bao giờ dùng chuỗi cứng trong mã nguồn).
 */
export function getSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return fromEnv;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "CẤU HÌNH LỖI: Thiếu biến môi trường SESSION_SECRET (tối thiểu 16 ký tự) trên môi trường production. Ứng dụng từ chối khởi chạy để đảm bảo an toàn phiên đăng nhập."
    );
  }

  if (!globalThis.__tbuEphemeralDevSecret) {
    globalThis.__tbuEphemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalThis.__tbuEphemeralDevSecret;
}

export function createSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${userId}.${exp}`;
  const hmac = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${hmac}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  if (!userId || !expStr || !sig) return null;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  const payload = `${userId}.${expStr}`;
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return userId;
}

/**
 * Trả về User đang đăng nhập hoặc null nếu chưa đăng nhập / phiên không hợp lệ.
 * KHÔNG bao giờ mặc định trả về Ban Giám hiệu.
 */
export async function getAuthenticatedUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const userId = verifySessionToken(rawToken);
  if (!userId) return null;

  const repo = getRepository();
  const user = await repo.findUserById(userId);
  return user;
}

/**
 * Bắt buộc đăng nhập cho mọi API nghiệp vụ.
 * Chưa đăng nhập -> ném UnauthorizedError (HTTP 401).
 */
export async function requireAuth(): Promise<User> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
