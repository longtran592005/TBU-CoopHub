# Kiến trúc thực tế (`docs/architecture.md`)

Tài liệu này mô tả **kiến trúc thực tế đang chạy** của **TBU CoopHub** (ưu tiên tương thích Vercel và Neon Postgres `sin1`).

## 1. Tổng quan ngăn xếp công nghệ
- **Frontend & API Server:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4.
- **Triển khai:** Vercel (region `sin1`), cấu hình tại `vercel.json`.
- **Cơ sở dữ liệu:** **Neon Postgres** (quan hệ chuẩn theo `docs/schema.sql`), kết nối bằng `@neondatabase/serverless` `Pool` hỗ trợ transaction thực (`BEGIN / COMMIT / ROLLBACK`).
- **Xác thực:** Mật khẩu băm bằng `crypto.scrypt` + salt ngẫu nhiên 16 byte, so sánh hằng thời gian (`crypto.timingSafeEqual`). Phiên đăng nhập ký HMAC-SHA256 lưu cookie `HttpOnly; SameSite=Lax; Secure (production)`.

## 2. Cấu trúc thư mục chính
```text
src/
├── app/
│   ├── api/
│   │   ├── auth/login/route.ts       # Đăng nhập email + mật khẩu (scrypt)
│   │   ├── auth/logout/route.ts      # Đăng xuất, xóa cookie phiên
│   │   ├── auth/me/route.ts          # Kiểm tra phiên hiện tại (401 nếu chưa đăng nhập)
│   │   ├── session/route.ts          # Đã khóa (410 Gone) — bỏ đổi vai trò tự do
│   │   ├── state/route.ts            # Dữ liệu tổng hợp đã lọc RBAC
│   │   ├── partners/route.ts         # Quản lý đối tác (RBAC + transaction + audit log)
│   │   ├── agreements/route.ts       # Danh sách / tạo thỏa thuận
│   │   ├── agreements/[id]/route.ts  # Chuyển trạng thái (optimistic locking 409) / xóa nháp
│   │   ├── commitments/route.ts      # Cam kết & xác nhận minh chứng (optimistic locking 409)
│   │   ├── scoring/route.ts          # Đổi trọng số kỳ & tính lại điểm trong transaction
│   │   ├── reminders/route.ts        # Phát nhắc hạn 90/60/30 (UNIQUE chống trùng)
│   │   ├── ai/extract/route.ts       # Trích xuất nháp an toàn (chống prompt injection)
│   │   ├── ai/chat/route.ts          # Hỏi đáp RAG có lọc RBAC
│   │   └── demo/reset/route.ts       # Khôi phục dữ liệu DEMO (chỉ ADMIN)
│   ├── globals.css                   # Token màu xanh dương dịu mắt & trắng
│   ├── layout.tsx                    # Font Be Vietnam Pro
│   └── page.tsx                      # Entry point
├── components/                       # UI modular (LoginView, CoopHubClient, Dashboard, ...)
└── lib/
    ├── auth.ts                       # SESSION_SECRET nghiêm ngặt, requireAuth()
    ├── password.ts                   # scrypt + salt + timingSafeEqual
    ├── errors.ts                     # Chuẩn hóa lỗi HTTP (400/401/403/404/409/503)
    ├── rbac.ts                       # Kiểm tra quyền xem/sửa theo vai trò & đơn vị
    ├── workflow.ts                   # State machine thỏa thuận & chặn xóa đã ký
    ├── scoring.ts                    # Công thức 0–100 & snapshot trọng số
    ├── reminders.ts                  # Tính nhắc hạn 90/60/30 chống gửi trùng
    ├── ai.ts                         # Adapter trích xuất & RAG an toàn
    ├── demo-data.ts                  # Dữ liệu mẫu DEMO (3 Khoa, 10 Ngành, mật khẩu từ env)
    └── db/
        ├── migrations.ts             # Migration SQL quan hệ (gỡ bỏ bảng JSON coophub_state cũ)
        └── repository.ts             # NeonRelationalRepository (Pool + transaction + row_version)
scripts/
├── migrate.mjs                       # Chạy migration SQL thủ công: npm run db:migrate
└── eval-ai.mjs                       # Đo Precision / Recall / F1 trên tập mẫu DEMO
```

## 3. Luồng bảo mật & xử lý lỗi
1. **Fail-closed khi thiếu `SESSION_SECRET`:** Trên `production`, thiếu hoặc < 16 ký tự sẽ ném `Error` ngay, tuyệt đối không dùng khóa dự phòng.
2. **Mọi API nghiệp vụ yêu cầu `requireAuth()`:** Chưa đăng nhập → trả `401 Unauthorized`.
3. **Không có đổi vai trò tự do:** `POST /api/session` trả `410 Gone`; đổi tài khoản phải đăng xuất và đăng nhập lại bằng mật khẩu.
4. **Kiểm soát đồng thời (Optimistic Locking):** Bảng `agreements` và `commitments` có cột `row_version`. Khi cập nhật, lệnh `UPDATE ... WHERE id = $1 AND row_version = $2` phát hiện hai người cập nhật cùng lúc và trả **`409 Conflict`**.
5. **Báo lỗi DB rõ ràng:** Lỗi Neon Postgres không bị nuốt âm thầm; transaction tự `ROLLBACK` và trả **`503 Service Unavailable`** kèm thông báo tiếng Việt.
