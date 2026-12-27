import { NextResponse } from "next/server";

/**
 * ĐÃ VÔ HIỆU HÓA việc đổi vai trò tự do không cần mật khẩu.
 * Vui lòng đăng nhập qua POST /api/auth/login.
 */
export async function POST() {
  return NextResponse.json(
    {
      error:
        "Chức năng đổi vai trò tự do đã bị tắt vì lý do bảo mật. Vui lòng đăng nhập bằng email và mật khẩu qua /api/auth/login.",
      code: "ROLE_SWITCH_DISABLED",
    },
    { status: 410 }
  );
}
