import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canResetDemo } from "@/lib/rbac";
import { resetStoreAsync } from "@/lib/store";

export async function POST() {
  const user = await getCurrentUser();
  if (!canResetDemo(user)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên (ADMIN) mới được khôi phục dữ liệu DEMO." },
      { status: 403 }
    );
  }

  const fresh = await resetStoreAsync(user);
  return NextResponse.json({
    ok: true,
    lastResetAt: fresh.lastResetAt,
  });
}
