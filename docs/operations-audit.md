# Đối chiếu 6 mục vận hành & hướng dẫn chạy test trên nhánh Neon test

> Cập nhật: 27/12/2026

## 1. Bảng đối chiếu 6 mục vận hành

| # | Mục vận hành | API / Logic | Có trên giao diện? | Vị trí & Ghi chú |
|---|---|---|---|---|
| 1 | **Quản trị người dùng & đơn vị** (tạo, khóa, phân vai trò, đặt lại MK ≥10 ký tự, bắt đổi lần đầu) | `/api/admin/users`, `/api/admin/units`, `/api/auth/change-password` | **Có** | Tab **Quản trị tài khoản** (`AdminUsersView.tsx`), hộp bắt đổi mật khẩu lần đầu trong `CoopHubClient.tsx`. Đã có tìm kiếm, lọc vai trò, phân trang. |
| 2 | **Sửa, hủy, trả lại hồ sơ** (kèm lý do, không xóa hẳn thỏa thuận đã ký) | `PATCH/DELETE /api/agreements/[id]`, `PATCH /api/partners/[id]` | **Có (một phần)** | Giao diện chuyển trạng thái / trả lại kèm lý do có trong **Thỏa thuận & Quy trình** (`AgreementsView.tsx`) và sửa đối tác trong **Đối tác** (`PartnersView.tsx`). |
| 3 | **Chi tiết đối tác** (thỏa thuận, hoạt động, điểm qua các kỳ, người liên hệ) | Dữ liệu tổng hợp từ `/api/state` | **Có** | Bấm **Chi tiết** trong tab **Đối tác** (`PartnerDetailView.tsx`). |
| 4 | **Hộp "Việc của tôi" & thông báo theo vai trò** | `src/lib/my-tasks.ts` | **Có** | Widget **Việc của tôi**, **Cảnh báo ít hoạt động** và **So sánh kỳ trước** trên **Bảng điều hành** (`DashboardView.tsx`); bấm vào chuyển thẳng đến hồ sơ thỏa thuận. |
| 5 | **Nhắc hạn tự động hằng ngày (Vercel Cron)** | `GET /api/cron/reminders` (`CRON_SECRET`), `vercel.json` (`0 1 * * *`) | **Có (nút kích hoạt thủ công)** | Nút **Gửi nhắc hạn** trong **Thỏa thuận & Quy trình** và danh sách **Nhắc hạn 90/60/30** trên **Bảng điều hành**. Cron tự động chạy phía server Vercel. |
| 6 | **Tìm kiếm, lọc, sắp xếp, phân trang** | `src/lib/list-utils.ts`, `src/components/ListControls.tsx` (`PaginationBar`) | **Có** | Đã gắn trên **Đối tác** (`PartnersView`), **Thỏa thuận & Quy trình** (`AgreementsView`), **Quỹ & Học bổng** (`FundsView`), **Quản trị tài khoản** (`AdminUsersView`), và **Nhật ký thay đổi** (`AuditAndGuideView`). |

## 2. Chạy `npm run test:neon` trên nhánh Neon test

Hiện tại môi trường máy cục bộ **chưa đặt biến `TEST_DATABASE_URL`** nên `tests/neon-integration.test.ts` đang ở trạng thái **skipped** (không tự ghi là đạt).

### Cách tạo nhánh Neon test riêng (không dùng dữ liệu chính)
1. Đăng nhập bảng điều khiển **Neon** → chọn project **TBU CoopHub** (`sin1`).
2. Vào mục **Branches** → nhấn **Create Branch**.
3. Đặt tên nhánh (ví dụ: `test-ci`), chọn **Schema only** hoặc dữ liệu mẫu giả, tạo nhánh.
4. Sao chép **Connection string** (Postgres URI) của nhánh `test-ci`.
5. Chạy trên PowerShell:
   ```powershell
   $env:TEST_DATABASE_URL="<dán-connection-string-nhánh-test-ci>"
   npm run test:neon
   ```
6. Đo tải 50 người dùng đồng thời trên môi trường thử riêng kết nối nhánh `test-ci`:
   ```powershell
   $env:DATABASE_URL=$env:TEST_DATABASE_URL
   $env:SESSION_SECRET="<chuỗi-bí-mật-test-tối-thiểu-16-ký-tự>"
   $env:DEMO_DEFAULT_PASSWORD="<mật-khẩu-test>"
   npm run db:migrate
   npm run db:set-demo-passwords
   npx next start -p 3001
   # Terminal khác:
   node "<đường-dẫn>/load-test.mjs"
   ```
