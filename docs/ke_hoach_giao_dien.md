# Kế hoạch làm lại giao diện

Cập nhật: 07/11/2026. Chỉ đổi giao diện, không đổi nghiệp vụ. Mỗi giai đoạn build và kiểm tra lại trước khi sang giai đoạn sau.

## Đã chốt

- Menu **bên trái** (thanh bên), có icon, hiện đúng mục theo vai trò.
- Màu chủ đạo: xanh dương trung tính (tạm). Đổi trong `src/index.css` (biến `--primary`) khi có màu thương hiệu.
- Tên công ty, logo: chưa có. Để ở **một file duy nhất** `src/brand.ts`.
- Có **chế độ tối** (nút ở thanh trên, nhớ lựa chọn). Hữu ích cho kho ban đêm.
- Tự viết bộ thành phần nhỏ nhẹ, không dùng thư viện giao diện nặng. Dùng thêm font Inter (hỗ trợ tiếng Việt, cài sẵn trong app) và bộ icon `lucide-react`.

## Giai đoạn

- [x] **G1. Nền tảng:** biến màu / chữ / khoảng cách / bo góc / đổ bóng (sáng và tối), kiểu cho nút, ô nhập, thẻ, bảng, nhãn, hộp thông báo, tab. Thay `confirm()` / `alert()` của trình duyệt bằng hộp thoại và thông báo nhỏ của app (`src/ui.tsx`).
- [x] **G2. Khung ứng dụng:** thanh bên + thanh trên (nút chế độ tối, menu người dùng: đổi mật khẩu, đăng xuất), màn hình đăng nhập có thương hiệu, co lại trên màn hình nhỏ.
- [x] **G3. Thu mua và PO:** danh sách PO (thẻ số liệu nhanh, thanh lọc gọn), chi tiết PO (tóm tắt, thanh tiến trình trạng thái, nhóm nút hành động), biểu mẫu tạo / sửa PO.
- [x] **G4. Kho:** khu quét mã lớn, ô nhập số lượng to và tương phản cao, tô nổi dòng khác thường, màn hình xác nhận và "đã lưu" rõ ràng.
- [x] **G5. Admin:** Danh mục, Người dùng, Cài đặt, Xuất dữ liệu cùng kiểu với các màn hình trên.
- [x] **G6. Hoàn thiện:** trạng thái đang tải / danh sách trống / lỗi, favicon và tiêu đề tab, kiểu in, kiểm tra nhiều kích thước màn hình.

## Cần bổ sung sau

- Tên công ty, logo, màu thương hiệu (sửa `src/brand.ts` và biến màu).
- Kích thước màn hình của máy kho để chỉnh cỡ chữ và ô nhập.
