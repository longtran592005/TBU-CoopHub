import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { verifyPassword } from "@/lib/password";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_WINDOW_MS = 15 * 60 * 1000; // 15 phút

const loginSchema = z.object({
  email: z.string().email("Vui lòng nhập email hợp lệ."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    return fwd.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

export async function POST(req: Request) {
  try {
    const json = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin đăng nhập chưa hợp lệ." },
        { status: 400 }
      );
    }

    const emailNormalized = parsed.data.email.trim().toLowerCase();
    const clientIp = getClientIp(req);
    const rateKey = `${emailNormalized}|${clientIp}`;

    const repo = getRepository();

    // Kiểm tra giới hạn số lần đăng nhập sai lưu trong DB (hoạt động bền vững trên serverless)
    const limitStatus = await repo.checkLoginRateLimit(
      rateKey,
      MAX_FAILED_ATTEMPTS,
      LOCK_WINDOW_MS
    );
    if (!limitStatus.allowed) {
      const waitMinutes = Math.max(1, Math.ceil(limitStatus.retryAfterSeconds / 60));
      return NextResponse.json(
        {
          error: `Bạn đã nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Vui lòng thử lại sau ${waitMinutes} phút.`,
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limitStatus.retryAfterSeconds) },
        }
      );
    }

    const found = await repo.findUserByEmailWithPassword(emailNormalized);
    if (!found) {
      await repo.recordFailedLogin(rateKey, MAX_FAILED_ATTEMPTS, LOCK_WINDOW_MS);
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không đúng." },
        { status: 401 }
      );
    }

    if (!found.passwordHash || found.passwordHash === "LOCKED_NO_ENV_PASSWORD") {
      return NextResponse.json(
        {
          error:
            "Tài khoản hiện chưa được kích hoạt mật khẩu. Vui lòng liên hệ quản trị viên.",
        },
        { status: 503 }
      );
    }

    const ok = await verifyPassword(parsed.data.password, found.passwordHash);
    if (!ok) {
      const nextStatus = await repo.recordFailedLogin(
        rateKey,
        MAX_FAILED_ATTEMPTS,
        LOCK_WINDOW_MS
      );
      if (!nextStatus.allowed) {
        const waitMinutes = Math.max(1, Math.ceil(nextStatus.retryAfterSeconds / 60));
        return NextResponse.json(
          {
            error: `Bạn đã nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Tài khoản tạm khóa ${waitMinutes} phút.`,
            code: "RATE_LIMITED",
          },
          {
            status: 429,
            headers: { "Retry-After": String(nextStatus.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không đúng." },
        { status: 401 }
      );
    }

    // Đăng nhập thành công -> xóa bộ đếm sai
    await repo.clearLoginRateLimit(rateKey);

    const token = createSessionToken(found.id);
    const { passwordHash: _ignored, ...safeUser } = found;
    void _ignored;

    const res = NextResponse.json({ user: safeUser });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
