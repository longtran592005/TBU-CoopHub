# Hướng dẫn sử dụng theo vai trò & Kịch bản Demo 5 phút (`docs/user-guide.md`)

Tài liệu hướng dẫn sử dụng **TBU CoopHub** (Trường Đại học Thái Bình) cho 4 vai trò.

## 1. Hướng dẫn theo vai trò

### A. Cán bộ đơn vị (`DON_VI` — các Khoa)
- Xem đối tác, thỏa thuận công khai và hồ sơ hạn chế (`HAN_CHE`) của chính đơn vị mình.
- Thêm đối tác mới, lập bản nháp thỏa thuận (`NHAP → DE_XUAT`).
- Trong chi tiết thỏa thuận, thêm **Cam kết → Hoạt động → Tải tệp minh chứng thật** (PDF hoặc ảnh PNG/JPEG/WEBP, tối đa **4 MB**).
- Không thể xem/tải tệp minh chứng của đơn vị khác, không tự xác nhận minh chứng của mình và không tự chấm điểm đơn vị mình.

### B. Phòng KHCN & HTPT (`HTPT`)
- Thẩm định thỏa thuận (`DE_XUAT → THAM_DINH` hoặc trả về bổ sung kèm lý do).
- Xác nhận/bỏ xác nhận minh chứng do các khoa tải lên (người tải không tự xác nhận).
- Chấm điểm **Đầu ra** (theo mức hoàn thiện sản phẩm) và **Tác động** (cho người học, giảng viên, Nhà trường) bằng thang `0 / 40 / 70 / 100`, bắt buộc gắn ≥ 1 minh chứng đã xác nhận và lý do chấm.
- Phát nhắc hạn `90 / 60 / 30` ngày và xuất báo cáo tiếng Việt (CSV mở bằng Excel).

### C. Ban Giám hiệu (`BGH`)
- Xem bảng điều hành 10 giây toàn trường, bản đồ mạng lưới hợp tác, quỹ và học bổng.
- Phê duyệt hiệu lực thỏa thuận (`THAM_DINH → HIEU_LUC`) hoặc từ chối/trả lại kèm lý do.
- Xác nhận minh chứng, chấm đánh giá và **Chốt kỳ đánh giá** (lưu bản chụp điểm bất biến).

### D. Quản trị hệ thống (`ADMIN`)
- Toàn quyền quản trị tài khoản (**tạo, khóa/mở khóa, phân vai trò, đặt lại mật khẩu ≥ 10 ký tự bắt đổi lần đầu**), quản lý đơn vị.
- **Sao lưu dữ liệu** (`GET /api/admin/backup`, không kèm `password_hash`) và **khôi phục dữ liệu DEMO**.
- Xem toàn bộ nhật ký thay đổi (`audit_logs`).

## 2. Kịch bản Demo 5 phút (phục vụ báo cáo / chấm thi)
1. **Phút 1 — Đăng nhập & Bản sắc TBU:** Đăng nhập bằng tài khoản `BGH`, xem Bảng điều hành 10 giây (việc cần xử lý, chuỗi liên kết, điểm TB tạm tính, nhắc hạn 90/60/30).
2. **Phút 2 — Phân quyền & Bảo mật:** Chuyển sang tài khoản `DON_VI` (Khoa KT, Luật & QHQT) để chứng minh hồ sơ hạn chế của Khoa CN&KT bị ẩn và không thể ghi/tải tệp chéo khoa (`HTTP 403`).
3. **Phút 3 — Cây đánh giá & Minh chứng thật:** Đăng nhập Khoa CN&KT, mở `MOU-2024-01`, thêm cam kết → hoạt động → tải tệp PDF thật; mở lại bằng `HTPT` xác nhận và tải tệp về.
4. **Phút 4 — Chấm điểm minh bạch & Chốt kỳ:** Đăng nhập `BGH`, bấm **Truy vết** xem công thức (không cộng chỉ tiêu khác đơn vị, gộp nhiều thỏa thuận, `< 90 ngày` ghi `Chưa đủ cơ sở`), chấm Đầu ra/Tác động và minh họa chốt kỳ.
5. **Phút 5 — Mở rộng & An toàn:** Xem **Bản đồ mạng lưới**, **Quỹ & Học bổng** (không lưu dữ liệu cá nhân), **Trợ lý AI** (chỉ giả lập nội bộ nếu chưa bật khóa & chưa đồng ý gửi ra ngoài), xuất báo cáo Excel UTF-8 và nút sao lưu/khôi phục DEMO của `ADMIN`.
