# Rà soát bảo mật API, sao lưu/khôi phục và kết quả đo tải 50 người dùng đồng thời

> Ngày đo: 27/12/2026  
> Môi trường đo: Máy chủ sản xuất Next.js `15.5.31` cục bộ, tách biệt trên cổng `3001`, chế độ `APP_MODE=demo` (dữ liệu trong bộ nhớ, **không** dùng dữ liệu thật trên Neon).

## 1. Kết quả đo tải thật với 50 người dùng đồng thời (concurrency = 50)

Script đo: gửi yêu cầu HTTP thật có cookie phiên hợp lệ sau khi đăng nhập qua `POST /api/auth/login`.

| Endpoint | Số yêu cầu | Đồng thời | Thành công | Lỗi | Thông lượng (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/state` | 200 | 50 | 200 | 0 | 447.1 | 101.3 | 124.0 | 227.4 | 230.8 |
| `GET /api/partners` | 200 | 50 | 200 | 0 | 589.9 | 78.3 | 87.0 | 95.8 | 98.8 |
| `GET /api/agreements` | 200 | 50 | 200 | 0 | 550.8 | 88.0 | 104.6 | 109.4 | 110.5 |
| `GET /api/evidences/ev-fpt-1/download` | 100 | 50 | 100 | 0 | 384.3 | 97.8 | 126.4 | 133.7 | 135.6 |

Ghi chú kỹ thuật:
- Tệp minh chứng mẫu `ev-fpt-1` trả về HTTP `200`, `Content-Type: application/pdf`, kích thước `551` byte, header `%PDF-1.4`.
- Kết quả trên phản ánh năng lực xử lý của lớp ứng dụng Next.js + RBAC + serialization ở chế độ `DEMO` (bộ nhớ). **Chưa đo** trực tiếp trên nhánh Neon Postgres thực tế có độ trễ mạng `sin1`. Khi đưa lên môi trường thử nghiệm kết nối Neon, cần chạy lại cùng script với `LOAD_TEST_URL` trỏ tới môi trường staging riêng.

## 2. Rà soát bảo mật toàn bộ 26 route API (`src/app/api/**`)

| Route | Method | Cơ chế bảo vệ |
|---|---|---|
| `/api/activities` | `POST` | `requireAuth`, `canEditUnitRecord` |
| `/api/admin/backup` | `GET` | `requireAuth`, chỉ `ADMIN`, **loại bỏ `password_hash`**, ghi `audit_logs` |
| `/api/admin/units` | `GET`, `POST`, `PATCH` | `requireAuth`, chỉ `ADMIN` |
| `/api/admin/users` | `GET`, `POST`, `PATCH` | `requireAuth`, chỉ `ADMIN` |
| `/api/agreements` | `GET`, `POST` | `requireAuth`, `canEditUnitRecord` (khi ghi) |
| `/api/agreements/[id]` | `PATCH`, `DELETE` | `requireAuth`, `canEditUnitRecord`; cấm xóa hẳn thỏa thuận đã ký (`409`) |
| `/api/ai/chat` | `POST` | `requireAuth` |
| `/api/ai/extract` | `POST` | `requireAuth` (chỉ gửi ra ngoài khi đủ khóa + `AI_ALLOW_EXTERNAL_UPLOAD=true` + `userConsent`) |
| `/api/auth/change-password` | `POST` | `requireAuth`, tối thiểu 10 ký tự |
| `/api/auth/login` | `POST` | Công khai; băm mật khẩu `scrypt`, giới hạn đăng nhập sai trong DB (`429`) |
| `/api/auth/logout` | `POST` | Công khai; xóa cookie phiên |
| `/api/auth/me` | `GET` | `requireAuth` |
| `/api/commitments` | `POST` | `requireAuth`, `canEditUnitRecord` |
| `/api/cron/reminders` | `GET` | `CRON_SECRET` hoặc phiên `ADMIN` |
| `/api/demo/reset` | `POST` | `requireAuth`, chỉ `ADMIN` |
| `/api/evidences` | `POST`, `PATCH` | `requireAuth`, `canEditUnitRecord`; bắt buộc `multipart/form-data`, tối đa 4 MB, kiểm tra magic bytes |
| `/api/evidences/[id]/download` | `GET` | `requireAuth`, `canDownloadEvidenceFile` (đơn vị chủ trì / HTPT / BGH / ADMIN) |
| `/api/partners` | `GET`, `POST` | `requireAuth` |
| `/api/partners/[id]` | `PATCH` | `requireAuth`, `canEditUnitRecord` |
| `/api/reminders` | `POST` | `requireAuth`, `ADMIN`/vai trò quản lý |
| `/api/reports/export` | `GET` | `requireAuth` (lọc dữ liệu theo phạm vi quyền) |
| `/api/scoring` | `POST` | `requireAuth` |
| `/api/scoring/lock` | `POST` | `requireAuth`, kiểm tra vai trò |
| `/api/scoring/rubric` | `POST` | `requireAuth`, kiểm tra xung đột lợi ích (người chấm không thuộc đơn vị được chấm) |
| `/api/session` | `POST` | Đã vô hiệu hóa (`HTTP 410`) |
| `/api/state` | `GET` | `requireAuth` (lọc dữ liệu theo vai trò/đơn vị) |

## 3. Quy trình sao lưu và khôi phục dữ liệu

### Sao lưu ứng dụng (JSON)
1. Đăng nhập bằng tài khoản vai trò **`ADMIN`**.
2. Vào **Nhật ký & Hướng dẫn** → nhấn **Sao lưu JSON** (hoặc gọi `GET /api/admin/backup` với phiên `ADMIN`).
3. Hệ thống xuất tệp JSON gồm toàn bộ bảng nghiệp vụ và nhật ký (đã loại bỏ `password_hash`) và ghi lại sự kiện `EXPORT_BACKUP` vào `audit_logs`.

### Sao lưu cơ sở dữ liệu Neon Postgres (khuyến nghị trên production)
- Sử dụng **Neon Point-in-Time Restore (Branches)** hoặc `pg_dump "$DATABASE_URL"` lưu trữ ngoài repository (mã hóa trước khi lưu trữ dài hạn).
- Không đưa tệp sao lưu có dữ liệu thật vào Git.

### Khôi phục
- **Chế độ DEMO:** Tài khoản `ADMIN` vào **Nhật ký & Hướng dẫn** → nhấn **Khôi phục dữ liệu DEMO** → xác nhận trong hộp thoại `ConfirmDialog` (gọi `POST /api/demo/reset`).
- **Production (Neon):** Tạo nhánh khôi phục trên Neon từ mốc thời gian mong muốn hoặc khôi phục từ bản `pg_dump` vào nhánh thử nghiệm trước, kiểm tra đối chiếu số lượng bản ghi rồi mới chuyển `DATABASE_URL`.
