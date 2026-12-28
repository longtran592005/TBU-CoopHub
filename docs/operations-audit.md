# Đối chiếu 6 mục vận hành & hướng dẫn chạy test trên nhánh Neon test

> Cập nhật: 28/12/2026

## 1. Bảng đối chiếu 6 mục vận hành

| # | Mục vận hành | API / Logic | Có trên giao diện? | Vị trí & Ghi chú |
|---|---|---|---|---|
| 1 | **Quản trị người dùng & đơn vị** (tạo, khóa, phân vai trò, đặt lại MK ≥10 ký tự, bắt đổi lần đầu) | `/api/admin/users`, `/api/admin/units`, `/api/auth/change-password` | **Có** | Tab **Quản trị tài khoản** (`AdminUsersView.tsx`), hộp bắt đổi mật khẩu lần đầu trong `CoopHubClient.tsx`. Đã có tìm kiếm, lọc vai trò, phân trang. |
| 2 | **Sửa, hủy, trả lại hồ sơ** (kèm lý do, không xóa hẳn thỏa thuận đã ký) | `PATCH/DELETE /api/agreements/[id]`, `PATCH /api/partners/[id]`, `PATCH /api/commitments`, `PATCH /api/activities` | **Có** | Trả lại kèm lý do trong **Thỏa thuận & Quy trình** (`AgreementsView.tsx`), sửa đối tác trong **Đối tác** (`PartnersView.tsx`), sửa/hủy kèm lý do cho cam kết và hoạt động (tính lại điểm, chặn kỳ đã chốt) trong `AgreementChainTree.tsx`. |
| 3 | **Chi tiết đối tác** (thỏa thuận, hoạt động, điểm qua các kỳ, người liên hệ) | Dữ liệu tổng hợp từ `/api/state` | **Có** | Bấm **Chi tiết** trong tab **Đối tác** (`PartnerDetailView.tsx`). |
| 4 | **Hộp "Việc của tôi" & thông báo theo vai trò** | `src/lib/my-tasks.ts` | **Có** | Widget **Việc của tôi**, **Cảnh báo ít hoạt động** và **So sánh kỳ trước** trên **Bảng điều hành** (`DashboardView.tsx`); bấm vào chuyển thẳng đến hồ sơ thỏa thuận. |
| 5 | **Nhắc hạn tự động hằng ngày (Vercel Cron)** | `GET /api/cron/reminders` (`CRON_SECRET`), `vercel.json` (`0 1 * * *`) | **Có (nút kích hoạt thủ công)** | Nút **Gửi nhắc hạn** trong **Thỏa thuận & Quy trình** và danh sách **Nhắc hạn 90/60/30** trên **Bảng điều hành**. Cron tự động chạy phía server Vercel. |
| 6 | **Tìm kiếm, lọc, sắp xếp, phân trang** | `src/lib/list-utils.ts`, `src/components/ListControls.tsx` (`PaginationBar`) | **Có** | Đã gắn trên **Đối tác** (`PartnersView`), **Thỏa thuận & Quy trình** (`AgreementsView`), **Quỹ & Học bổng** (`FundsView`), **Quản trị tài khoản** (`AdminUsersView`), và **Nhật ký thay đổi** (`AuditAndGuideView`). |

## 2. Kết quả chạy `npm run test:neon` trên nhánh Neon test

- **Ngày ghi nhận:** `28/12/2026`
- **Kết quả:** **`2/2` test đạt** khi chạy với `--testTimeout=60000` trên nhánh Neon test riêng (`TEST_DATABASE_URL`):
  1. Chạy migrations, lưu/đọc `login_rate_limits` và băm/kiểm tra `scrypt` trong transaction (rollback cuối test).
  2. `restoreFullBackup` rollback toàn bộ (`partners`, `agreements`, `commitments`, `evidences`, `scholarship_funds`, `evidence_files` cũ còn nguyên) khi lỗi ghi tệp minh chứng.
- Đã đặt timeout `60_000` ms trực tiếp trong `tests/neon-integration.test.ts` (không đổi timeout toàn cục của các test khác).

### Cách chạy lại trên nhánh Neon test riêng (không dùng dữ liệu chính)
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
