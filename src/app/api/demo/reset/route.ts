import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canResetDemo } from "@/lib/rbac";

export async function POST() {
  try {
    const user = await requireAuth();
    if (!canResetDemo(user)) {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên (ADMIN) mới được khôi phục dữ liệu DEMO." },
        { status: 403 }
      );
    }

    const lastResetAt = await getRepository().resetDemoData(user);
    return NextResponse.json({
      ok: true,
      lastResetAt,
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
