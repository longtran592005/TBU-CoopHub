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

const loginSchema = z.object({
  email: z.string().email("Vui lòng nhập email hợp lệ."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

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

    const repo = getRepository();
    const found = await repo.findUserByEmailWithPassword(parsed.data.email);
    if (!found) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không đúng." },
        { status: 401 }
      );
    }

    if (!found.passwordHash || found.passwordHash === "LOCKED_NO_ENV_PASSWORD") {
      return NextResponse.json(
        {
          error:
            "Tài khoản DEMO chưa được cấu hình mật khẩu trong biến môi trường máy chủ (DEMO_DEFAULT_PASSWORD hoặc DEMO_*_PASSWORD).",
        },
        { status: 503 }
      );
    }

    const ok = await verifyPassword(parsed.data.password, found.passwordHash);
    if (!ok) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không đúng." },
        { status: 401 }
      );
    }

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
