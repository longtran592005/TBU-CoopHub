# TBU CoopHub

Hệ thống quản lý và đánh giá hiệu quả hợp tác trong và ngoài nước của **Trường Đại học Thái Bình**, đo chuỗi cốt lõi: **Cam kết → Hoạt động → Kết quả → Tác động**.

- **Bản triển khai trực tuyến:** [https://tbu-coophub.vercel.app/](https://tbu-coophub.vercel.app/)
- **Cơ sở dữ liệu:** **Neon Postgres (`sin1`)** theo schema quan hệ chuẩn tại [`docs/schema.sql`](docs/schema.sql) (đã gỡ bỏ bảng JSON đơn `coophub_state` cũ). Có migration trong transaction (`npm run db:migrate`) và kiểm soát đồng thời `row_version` (`HTTP 409 Conflict`).
- **Tài liệu kiến trúc thực tế:** Xem [`docs/architecture.md`](docs/architecture.md) và [`docs/decisions.md`](docs/decisions.md).

Thiết kế ưu tiên **tông màu xanh dương dịu mắt và trắng**, font tiếng Việt `Be Vietnam Pro`, tối ưu cho cả máy tính và điện thoại, và **tương thích trực tiếp với Vercel** (zero-config deployment).

## Kiến trúc công nghệ
- **Frontend & API Backend:** Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4
- **Biểu đồ & Biểu tượng:** Recharts, Lucide Icons
- **Kiểm tra dữ liệu & Test:** Zod, Vitest
- **Cơ sở dữ liệu:**
  - Mặc định chạy chế độ `DEMO` với dữ liệu giả lập có nhãn `(DEMO)` (khôi phục nhanh từ giao diện bởi `ADMIN`).
  - Schema PostgreSQL chuẩn tại [`docs/schema.sql`](docs/schema.sql) sẵn sàng kết nối Neon / Supabase / Vercel Postgres khi triển khai chính thức.
- **Lý do chọn Next.js Fullstack thay vì tách Django REST:** Xem [`docs/decisions.md`](docs/decisions.md) (`ADR-001`).

## Tính năng chính đã hoàn thiện
1. **Phân quyền máy chủ (RBAC) theo vai trò và đơn vị:**
   - 4 vai trò: `ADMIN`, `BGH` (Ban Giám hiệu), `HTPT` (Phòng KHCN & HTPT), `DON_VI` (Khoa CNTT, Khoa Kinh tế...).
   - Dữ liệu đánh dấu `HAN_CHE` của đơn vị này bị máy chủ chặn khỏi đơn vị khác.
2. **Quản lý đối tác & thỏa thuận:**
   - Quy trình trạng thái `NHAP → DE_XUAT → THAM_DINH → HIEU_LUC` (chặn nhảy cóc sai quyền).
   - Chặn xóa hẳn thỏa thuận đã ký / đang hiệu lực (`HTTP 409`).
   - Quản lý phiên bản tệp đính kèm và nhắc hạn `90 / 60 / 30` ngày **không gửi trùng**.
3. **Cam kết & chấm điểm 0–100 minh bạch:**
   - Trọng số mặc định: Thực hiện `40`, Đầu ra `25`, Tác động `25`, Liên tục `10` (tổng bắt buộc `= 100`).
   - Ngưỡng phân loại: `≥ 70` Hiệu quả; `40–<70` Cần thúc đẩy; `< 40` Kém hiệu quả.
   - Thiếu dữ liệu ghi **Chưa đủ cơ sở** (không quy đổi thành `0`).
   - Hiển thị rõ công thức từng thành phần và lưu snapshot trọng số theo từng kỳ.
4. **Trợ lý AI an toàn (chế độ Mock nội bộ mặc định):**
   - Trích xuất nháp thỏa thuận, **cảnh báo prompt injection**, bắt buộc người dùng đối chiếu và xác nhận trước khi lưu.
   - Hỏi đáp RAG chỉ truy xuất dữ liệu người hỏi có quyền xem; không có nguồn thì trả lời không tìm thấy.
   - Script đánh giá Precision / Recall / F1 trên tập mẫu: `npm run eval:ai`.
5. **Nhật ký thay đổi (Audit Log), kịch bản demo 5 phút & nút khôi phục DEMO.**

## Hướng dẫn cài đặt cục bộ

```bash
npm install
cp .env.example .env.local
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000).

Hoặc chạy bằng Docker Compose:

```bash
docker compose up --build
```

## Biến môi trường bắt buộc trên Vercel (Production)
Sao chép mẫu từ [`.env.example`](.env.example):
- `SESSION_SECRET`: chuỗi ngẫu nhiên tối thiểu **16 ký tự** (**bắt buộc**, thiếu sẽ dừng ứng dụng, không có khóa dự phòng).
- `DATABASE_URL`: chuỗi kết nối Neon Postgres (`sin1`). Sau khi tạo DB, chạy `npm run db:migrate` (hoặc migration sẽ tự chạy an toàn trong transaction ở lần gọi đầu tiên).
- `DEMO_DEFAULT_PASSWORD` (hoặc đặt riêng từng biến `DEMO_ADMIN_PASSWORD`, `DEMO_BGH_PASSWORD`, `DEMO_HTPT_PASSWORD`, `DEMO_CNKT_PASSWORD`, `DEMO_KTL_PASSWORD`): mật khẩu cho các tài khoản DEMO. Không có mật khẩu mặc định trong mã nguồn.

## Kiểm thử & đánh giá

```bash
npm run db:migrate # Chạy migration quan hệ trên DATABASE_URL (trong transaction)
npm test           # Test chấm điểm, RBAC, workflow, auth 401, SESSION_SECRET, concurrency 409
npm run eval:ai    # Đo Precision / Recall / F1 cho bộ trích xuất AI mẫu
npm run typecheck  # Kiểm tra kiểu TypeScript
npm run build      # Build sản xuất (tương thích Vercel)
```

## Triển khai trên Vercel
1. Đẩy repository lên GitHub.
2. Vào [Vercel](https://vercel.com) → **Add New Project** → chọn repo `TBU-CoopHub`.
3. Giữ cấu hình mặc định (Next.js). Có thể thêm biến môi trường từ `.env.example` (`SESSION_SECRET`, `APP_MODE=demo`).
4. Nhấn **Deploy**.

## Trạng thái trung thực (các phần đang giả lập / chưa kết nối thật)
- Dữ liệu hiện tại là dữ liệu giả lập `DEMO` lưu trong bộ nhớ tiến trình server (`globalThis`). Khi chạy trên serverless Vercel, mỗi cold-start sẽ tự khởi tạo lại dữ liệu DEMO chuẩn. Để lưu bền vững đa phiên trên production, hãy kết nối PostgreSQL theo `docs/schema.sql`.
- Bộ trích xuất và hỏi đáp AI mặc định chạy bộ `mock-local` nội bộ để **không gửi tệp thật ra dịch vụ ngoài** và không yêu cầu API key khi chấm thi/demo. Có thể chuyển sang adapter Gemini thật khi cấu hình `GEMINI_API_KEY`.
- Bảng so sánh trước/sau và điểm khảo sát SUS được để trống các chỉ tiêu chưa đo thực tế.
