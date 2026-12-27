import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, signUserId } from "@/lib/auth";
import { loadStore } from "@/lib/store";

const bodySchema = z.object({
  userId: z.string().min(1),
});

export async function POST(req: Request) {
  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Thiếu mã tài khoản DEMO." }, { status: 400 });
  }

  const store = await loadStore();
  const target = store.users.find((u) => u.id === parsed.data.userId);
  if (!target) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản DEMO." }, { status: 404 });
  }

  const token = signUserId(target.id);
  const res = NextResponse.json({ currentUser: target });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return res;
}
