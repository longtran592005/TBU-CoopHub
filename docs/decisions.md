# Quyết định kiến trúc & thiết kế (`docs/decisions.md`)

## ADR-001: Chọn Next.js App Router (Fullstack TypeScript) ưu tiên Vercel
- **Bối cảnh:** Prompt 0 gợi ý mặc định `React + Django REST + PostgreSQL + Docker Compose`, nhưng yêu cầu người dùng ưu tiên web **tương thích trực tiếp với Vercel**.
- **Quyết định:** Sử dụng **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4**, với REST Route Handlers tại `/api/*` đóng vai trò backend kiểm tra RBAC/phân quyền phía máy chủ.
- **Lý do:** Zero-config trên Vercel, hỗ trợ SSR/RSC tối ưu hiệu năng, không cần duy trì server Django riêng khi chạy bản demo/thi trên Vercel. Schema PostgreSQL chuẩn được giữ tại `docs/schema.sql` để sẵn sàng kết nối Neon / Supabase / Vercel Postgres khi triển khai chính thức.

## ADR-002: Hệ màu dịu mắt xanh dương & trắng + Font tiếng Việt `Be Vietnam Pro`
- **Bối cảnh:** Người dùng yêu cầu tông màu dịu mắt, chủ đạo xanh dương và trắng, mang bản sắc trường đại học hiện đại.
- **Bảng màu cốt lõi:**
  - Nền tổng thể (`--bg-canvas`): `#F5F8FC` (giảm chói so với trắng tinh `#FFFFFF` khi đọc lâu)
  - Bề mặt thẻ (`--surface`): `#FFFFFF`
  - Nền nhấn nhẹ (`--surface-tinted`): `#ECF3FB`
  - Xanh đại học chủ đạo (`--brand-primary`): `#1B5AA6` (độ tương phản trên trắng > 6.5:1)
  - Xanh phụ (`--brand-sky`): `#3B82C4`
  - Chữ chính (`--ink-primary`): `#0F2744`
  - Trạng thái: Hiệu quả `#157A5E`/`#E8F6F1`, Cần thúc đẩy `#B4690E`/`#FEF5E6`, Kém hiệu quả `#B9382C`/`#FDECEB`, Chưa đủ cơ sở `#4E6680`/`#EDF2F7`.
- **Typography:** `Be Vietnam Pro` (weights 400–700) + `tabular-nums` cho mọi chỉ số, điểm số, ngày tháng.

## ADR-003: Phân quyền & xác thực mật khẩu bắt buộc ở máy chủ (Server-side Auth + RBAC)
- 4 vai trò cốt lõi: `ADMIN`, `BGH`, `HTPT`, `DON_VI`.
- **Bắt buộc đăng nhập bằng email + mật khẩu** qua `POST /api/auth/login`. Chưa đăng nhập → mọi API nghiệp vụ trả `HTTP 401`.
- Đã loại bỏ hoàn toàn việc mặc định là Ban Giám hiệu và **vô hiệu hóa API đổi vai trò tự do** (`POST /api/session` trả `410 Gone`).
- Mật khẩu băm bằng **`crypto.scrypt`** + salt ngẫu nhiên 16 byte, so sánh hằng thời gian (`crypto.timingSafeEqual`).
- Mật khẩu tài khoản DEMO lấy hoàn toàn từ biến môi trường (`DEMO_DEFAULT_PASSWORD` hoặc `DEMO_*_PASSWORD`), **không** hardcode trong mã nguồn.
- `SESSION_SECRET` trên `production` bắt buộc >= 16 ký tự; thiếu sẽ **dừng (throw Error)**, không dùng khóa dự phòng.

## ADR-007: Lưu trữ quan hệ chuẩn trên Neon Postgres thay cho 1 ô JSON
- Thay thế hoàn toàn bảng tạm `coophub_state` (1 ô JSON) bằng các bảng quan hệ chuẩn theo [`docs/schema.sql`](schema.sql): `units`, `users`, `partners`, `agreements`, `agreement_versions`, `reminders`, `commitments`, `evaluation_periods`, `partner_scores`, `audit_logs`, `system_meta`, `schema_migrations`.
- Mọi thao tác ghi chạy trong **SQL transaction** (`BEGIN / COMMIT / ROLLBACK`) qua `Pool` của `@neondatabase/serverless`.
- Chống ghi đè khi hai người cập nhật cùng lúc bằng cột `row_version` (**optimistic locking**), trả `HTTP 409 Conflict`.
- Khi ghi DB lỗi, hệ thống **báo lỗi rõ ràng (`HTTP 503`)**, tuyệt đối không nuốt lỗi hay âm thầm fallback sang dữ liệu tạm.
- Xem chi tiết kiến trúc thực tế tại [`docs/architecture.md`](architecture.md).

## ADR-004: Quy trình trạng thái thỏa thuận (State Machine)
- Luồng hợp lệ:
  - `NHAP` → `DE_XUAT` (`DON_VI` thuộc đơn vị, `HTPT`, `ADMIN`)
  - `DE_XUAT` → `THAM_DINH` (`HTPT`, `ADMIN`) hoặc `NHAP` (trả về bổ sung)
  - `THAM_DINH` → `HIEU_LUC` (`BGH`, `ADMIN`) hoặc `TU_CHOI` (`BGH`, `ADMIN`) hoặc `DE_XUAT` (yêu cầu chỉnh sửa)
  - `HIEU_LUC` → `GIA_HAN` / `HET_HAN` (`HTPT`, `BGH`, `ADMIN`)
- **Tuyệt đối không xóa hẳn (hard delete)** thỏa thuận đã đạt `HIEU_LUC` hoặc đã ký (`da_ky = true`). API trả `409 Conflict`.

## ADR-005: Công thức chấm điểm hiệu quả hợp tác (0–100)
- Trọng số mặc định: Thực hiện `40`, Đầu ra `25`, Tác động `25`, Liên tục `10` (tổng bắt buộc = `100`).
- Với 4 điểm thành phần `(thuc_hien, dau_ra, tac_dong, lien_tuc)`:
  - Nếu thiếu bất kỳ thành phần nào (`null`/`undefined`), kết quả là `null` với phân loại **`Chưa đủ cơ sở`**, **không** coi là `0`.
  - Điểm tổng = làm tròn 1 chữ số thập phân của tổng có trọng số: `(thuc_hien * w1 + dau_ra * w2 + tac_dong * w3 + lien_tuc * w4) / 100`.
  - Ví dụ kiểm chuẩn: `(80, 60, 50, 100)` với trọng số `(40, 25, 25, 10)` → `32 + 15 + 12.5 + 10 = 69.5` (**Cần thúc đẩy**).
- Ngưỡng xếp loại:
  - `>= 70`: Hiệu quả
  - `40 <= điểm < 70`: Cần thúc đẩy
  - `< 40`: Kém hiệu quả
- Lưu snapshot trọng số vào từng kỳ đánh giá để đổi trọng số kỳ mới không làm sai lệch điểm kỳ cũ.

## ADR-006: Bộ kết nối AI thay thế được (Adapter Pattern)
- So sánh nhanh phương án AI/OCR tiếng Việt:
  - **Mock nội bộ (mặc định trong repo DEMO):** Chi phí `0 đ`, quyền riêng tư tuyệt đối (không gửi dữ liệu ra ngoài), ổn định khi demo offline/thi.
  - **Google Gemini 2.0/2.5 Flash API:** Tiếng Việt rất tốt, chi phí thấp, hỗ trợ multimodal đọc PDF/ảnh trực tiếp; cần bật `AI_ALLOW_EXTERNAL_UPLOAD=true` và xác nhận người dùng trước khi gửi tệp thật.
  - **Self-hosted OCR (PaddleOCR / Tesseract vie) + local LLM:** Quyền riêng tư cao nhất cho văn bản mật nhưng tốn hạ tầng GPU.
- Biện pháp an toàn bắt buộc:
  - Tách biệt chỉ thị hệ thống và nội dung tệp tải lên (chống prompt injection: dữ liệu tệp không phải lệnh).
  - RAG chỉ truy xuất thỏa thuận/tài liệu mà người hỏi có quyền xem.
  - Không có nguồn trích dẫn → trả lời thẳng **"Tôi chưa có đủ thông tin trong nguồn tài liệu bạn có quyền xem."**
  - Mọi thông tin trích xuất từ tệp đều ở trạng thái nháp chờ người dùng đối chiếu và xác nhận mới được lưu.
