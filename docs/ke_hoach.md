# Kế hoạch hoàn thiện nghiệp vụ

Cập nhật: 06/11/2026. Nghiệp vụ gốc: `docs/nghiep_vu.md`. File này chỉ theo dõi việc cần làm. Đánh dấu `[x]` khi xong.

Hiện trạng (07/11/2026): các chức năng cốt lõi đã được code xong (PO, kho, admin, danh mục, người dùng, tìm kiếm, xuất dữ liệu tạm). Người dùng đã thử tay một phần và thấy ổn, nhưng **chưa có bộ kiểm tra phân quyền tự động** và **chưa thử máy quét mã vạch thật**. Database đang là bản thử; thay đổi schema viết thành migration mới (`0002` đến `0005`).

## Giai đoạn A: Cập nhật khung theo trả lời ngày 06/11

Việc thay đổi nghiệp vụ, làm trước khi thêm tính năng mới.

- [x] A1. Đổi quyền: chỉ `purchaser` tạo / sửa / hủy PO. Admin không tạo PO (cả giao diện lẫn hàm RPC).
- [x] A2. **Sửa PO** khi chưa có phiếu nhận: thêm `version`, `updated_at`, bắt buộc lý do, ghi giá trị cũ / mới vào `po_events.details`. Màn hình kho hiện "PO đã sửa lần N".
- [x] A3. Bỏ tùy chọn "In đơn giá". Ảnh PO không có giá (đã đúng sẵn).
- [x] A4. **Tạo PO cho phần thiếu**: màn hình tạo PO điền sẵn các dòng còn thiếu, thêm `source_po_id`, PO cũ tự chuyển `closed_short` cùng lúc.
- [x] A5. "Đóng thiếu" chuyển sang `purchaser` (admin không tạo PO nên không còn là người đóng).
- [x] A6. Admin **sửa số liệu phiếu nhận** kèm lý do, ghi lịch sử, tính lại trạng thái PO. Kho không tự sửa.
- [x] A7. Admin nút **"Đã xử lý"** cho PO thiếu (có ghi chú). Bộ lọc "thiếu chưa xử lý".
- [x] A8. **Công tắc duyệt PO** (`app_settings.require_po_approval`, mặc định tắt): trạng thái `pending_approval` và `rejected`, admin duyệt / từ chối, sửa xong phải duyệt lại. Làm sau cùng trong giai đoạn A vì mặc định tắt.
- [x] A9. Cập nhật `seed.sql` (không cần đổi), kiểm tra build (đã qua), ghi lại trong `docs/nghiep_vu.md` mục 13. Thay đổi nằm ở `supabase/migrations/0002_po_changes.sql` và `src/`. **SQL và giao diện chưa chạy thử trên Supabase.**

## Giai đoạn 0: Kiểm chứng

- [ ] Người dùng chạy thử toàn bộ luồng sau giai đoạn A: thu mua tạo / sửa PO, kho nhận (thiếu / thừa / hàng lỗi), tạo PO cho phần thiếu, admin sửa phiếu nhận và đánh dấu "Đã xử lý". Gửi lại lỗi cho tôi.
- [ ] Sửa các lỗi tìm được.
- [ ] Kịch bản kiểm tra quyền: kho không đọc được giá qua API, admin không tạo được PO, người chưa có vai trò không thấy dữ liệu, tài khoản bị khóa mất quyền ngay.
- [ ] Kiểm tra các quy tắc: không nhận khi PO đã hủy, hàng không cân chỉ nhận số nguyên, gửi lại cùng mã yêu cầu không tạo phiếu thứ hai, đủ / thiếu tính theo `qty_ok`, sửa phiếu nhận tính lại trạng thái.

## Giai đoạn 1: Phần thiếu để dùng hằng ngày

- [x] 1. Quản lý NCC và mặt hàng cho admin (thêm, sửa, ngừng dùng): trang Danh mục, migration `0003_catalog.sql`. Chưa chạy thử.
- [x] 2. Quản lý người dùng cho admin (tạo, sửa tên / vai trò, khóa, đặt lại mật khẩu, nhật ký): trang Người dùng, Edge Function `supabase/functions/admin-users/index.ts` (phải triển khai trên Supabase), migration `0004_admin_audit.sql`. Chưa chạy thử.
- [x] 3. Đăng nhập bằng tên đăng nhập ngắn, app tự thêm đuôi cố định (`LOGIN_DOMAIN` trong `src/api.ts`, hiện là `example.com`). Khi chạy thật cần chọn đuôi chính thức và thử Supabase có chấp nhận không.
- [x] 4. Danh sách PO có tìm kiếm (mã PO, NCC, khoảng ngày giao) và phân trang 50 dòng. Tìm và phân trang chạy phía server. Chưa chạy thử.

## Giai đoạn 2: Hoàn thiện nhận hàng

- [x] 5. Làm thuận tay cho kho: mặc định nhận đủ và đạt hết, hỏi xác nhận trước khi lưu (bảng tóm tắt thiếu / thừa / lỗi), hàng lỗi bắt buộc ghi chú (`0005`), quét mã ở mọi màn hình. Chưa làm: phím tắt / nhập bằng Enter, xem lại phiếu vừa lưu (hiện xem được trong chi tiết PO).
- [ ] 6. Quét QR bằng webcam, dùng khi kho không có đầu đọc mã vạch.

## Giai đoạn 3: Báo cáo và xuất PO

- [ ] 7. Báo cáo chi tiết: PO thiếu mặt hàng nào, thiếu bao nhiêu, NCC nào hay giao thiếu.
- [x] 8. Nút xuất dữ liệu nhập kho (CSV, định dạng tạm) trong trang Xuất dữ liệu của admin. Dữ liệu dùng để nhập vào MISA sau này; chờ khách xác nhận để chỉnh theo mẫu MISA (có thể cần .xlsx, mã NCC / mã hàng, kho, VAT). Chưa chạy thử.
- [x] 9. Xuất PDF nhiều trang (nút "Tải PDF" ở chi tiết PO, chưa chạy thử).
- [x] 10. **Xuất file theo mẫu MISA (.xlsx), đã làm bản đầu (20/11/2026, chưa thử với MISA thật):** trang Xuất dữ liệu có khối "Xuất file nhập MISA (.xlsx)" (`src/MisaExport.tsx`, `src/misa.ts`, `src/misaTemplate.ts`). Chọn khoảng ngày nhận (theo lần nhận cuối), xem danh sách PO hoàn tất / đóng thiếu, bỏ chọn PO không xuất, tải file. Mỗi PO một phiếu (số phiếu nhập = mã PO), mỗi mặt hàng một dòng, SL = tổng SL đạt các lần nhận. Giữ đúng cấu trúc mẫu (6 dòng hướng dẫn, dòng nhóm Z:BF, 58 tiêu đề giống hệt mẫu, dữ liệu từ dòng 9). Giá trị cố định và các điểm chờ xác nhận nằm ở `MISA_CONFIG` trong `src/misa.ts`; ô chưa chắc ghi `pending` (mã NCC / mã hàng nếu thiếu); cột Số hóa đơn và Ngày hóa đơn (J, K) để trống; TK kho mặc định 152. **Đã chốt (30/11):** Thành tiền (AK) = đơn giá x số lượng, không liên quan thuế; Tiền thuế GTGT (AP) = thành tiền x % thuế thu mua nhập ở dòng PO; cột C luôn ghi "Nhận kèm hóa đơn"; số hóa đơn kho nhập không đưa vào file.
  - Đã có file mẫu `archive/FILE LOAD MISA (1) (1).xls`: "Chứng từ mua hàng trong nước nhập kho" để nhập vào AMIS Accounting. Một sheet, 58 cột, dòng tiêu đề số 8, dòng dữ liệu mẫu số 9 (dòng 1 đến 6 là hướng dẫn, dòng 7 là nhóm "Chi tiết hàng tiền" gộp ô Z:BF). Cột bắt buộc (*): D Ngày hạch toán, E Ngày chứng từ, F Số phiếu nhập, Z Mã hàng, AF TK kho, AG TK công nợ. Ngày là chữ `dd/mm/yyyy`; số lượng, đơn giá, thành tiền, thuế là số. Mỗi dòng file là một dòng hàng, thông tin chứng từ lặp lại ở mỗi dòng.
  - Cột lấy từ app: N mã NCC, O tên NCC, P địa chỉ, Q MST, Z mã hàng, AA tên hàng, AH ĐVT (dòng PO), AI số lượng (SL đạt), AJ đơn giá, AK thành tiền, D/E ngày nhận. Cột cố định theo mẫu: A, B, C, AF (152), AG (331), AQ (1331), AS (1), BF (Không). Cần khách trả lời: số phiếu nhập, thông tin hóa đơn, mã kho, % thuế, mã nhân viên, ĐVT khớp với MISA.
  - **Đã chốt (18/11):** **một phiếu nhập cho cả PO** (gộp mọi lần nhận: mỗi dòng hàng cộng SL đạt của tất cả lần nhận); thông tin hóa đơn (cột H đến K) để trống; mã kho ghi `KHO GIA VI`; mã nhân viên mua hàng tạm cố định (mẫu `NV001`); các giá trị cố định khác theo mẫu (152, 331, 1331, nhóm HHDV 1, "Không").
  - **Câu hỏi còn mở, người dùng sẽ hỏi khách:**
    1. Cách đặt **số phiếu nhập** (cột F, bắt buộc, mẫu để trống; MISA gom các dòng thành một phiếu theo số này). Vì một PO một phiếu, có thể lấy thẳng mã PO (`DH_yymmdd_xxxx`) làm số phiếu nếu MISA cho phép.
    1b. Với phiếu gộp nhiều lần nhận: **ngày hạch toán / ngày chứng từ** lấy ngày nhận cuối cùng hay ngày nhận đầu tiên; chỉ xuất khi PO đã **hoàn tất hoặc đóng thiếu** (tránh xuất nửa chừng); có đánh dấu "đã xuất MISA" để không xuất trùng không.
    2. **% thuế GTGT** (mẫu 10%): giá trên PO đã gồm hay chưa gồm thuế, mặc định bao nhiêu.
    3. **ĐVT** nhập ở PO có phải khớp đúng đơn vị của mặt hàng trong MISA không (nạp thử 1 đến 2 dòng để kiểm tra); **TK kho** 152 có đúng cho mọi hàng không (hay có hàng dùng 156).
    4. MISA nhận file `.xlsx` hay chỉ `.xls` (để lưu mẫu sang `.xlsx` giữ định dạng); cột C "Nhận kèm hóa đơn" để trống hay "Nhận kèm hóa đơn" khi không có thông tin hóa đơn.
    5. Mã nhân viên: sau này có cần mã riêng từng người dùng không.

## Mã NCC và mã hàng (đang thảo luận, chưa làm)

Khách có file Excel danh sách NCC và hàng, mỗi bản ghi có thêm **mã NCC** và **mã hàng**. Mục tiêu: khi lên PO, thu mua nhập mã (có gợi ý), chọn xong thì tự điền tên hàng, đơn vị tính... Việc import file Excel làm sau.

Hướng thiết kế:
- Thêm cột `code` (text) cho `suppliers` và `items`. **Không áp quy tắc định dạng** (có chỗ có dấu `_` như `PBG_gia_vi`, có chỗ có khoảng trắng như `Nuoc Mam`): chỉ cắt khoảng trắng đầu / cuối, gộp nhiều khoảng trắng liền nhau, và coi là một chuỗi nguyên. So sánh và tìm không phân biệt hoa thường.
- Chống trùng mã bằng chỉ mục duy nhất `lower(btrim(code))` (cho phép trống để không vỡ dữ liệu cũ). Mã dùng làm khóa để **import cập nhật** sau này (có mã rồi thì cập nhật, chưa có thì thêm).
- Form tạo PO: thay ô chọn bằng **ô nhập có gợi ý** (combobox) cho cả NCC và mặt hàng. Gõ mã hoặc tên (không phân biệt hoa thường, bỏ dấu) hiện danh sách `MÃ  Tên (ĐVT)`; chọn xong điền tên, đơn vị tính. Khi đã chọn NCC thì hàng của NCC hiện trước (đã có `supplier_items`).
- Hiển thị mã ở danh sách / chi tiết PO và trang Danh mục; mã cũng cần cho xuất file theo mẫu (mục 10).
- PO dùng `item_id` / `supplier_id` nên đổi mã sau này không ảnh hưởng PO cũ.

Câu trả lời của người dùng (16/11/2026):
1. **Mã hàng riêng theo từng NCC** (cùng một mặt hàng, mỗi NCC một mã) và sẽ lưu theo kiểu khác (không phải một cột mã duy nhất trên `items`; hướng dự kiến: lưu mã trong `supplier_items`).
2. File Excel **không** cho biết NCC nào bán hàng nào; chưa yêu cầu ràng buộc.
3. Số lượng NCC / mặt hàng: chưa xác định, trả lời sau.
4. Phiếu PDF gửi NCC **không** in mã hàng; hiện tại là đủ.
5. Thêm mới trong form PO có bắt buộc mã không: thảo luận sau.
- Mã NCC trong file mẫu dạng `PBG_ten_gi_do`; tên hàng là tiếng Việt không dấu. Mã dao động nhiều, đây chỉ là một nhánh nhỏ để thử.

**Cập nhật 18/11/2026:** người dùng đã có danh sách gồm **NCC, mã NCC, tên hàng, mã hàng (theo từng NCC)**, nên chuyển từ "tạm hoãn" sang lập kế hoạch import. Dữ liệu là bảng phẳng: mỗi dòng là một cặp (NCC, mặt hàng) kèm mã hàng của NCC đó.

### Kế hoạch import

Cần chốt trước khi làm (câu hỏi gửi người dùng): (a) file có cột **đơn vị tính** không (bảng `items` bắt buộc có ĐVT; hàng cân kg cho phép số lẻ); (b) cùng một tên hàng xuất hiện ở nhiều NCC có phải **cùng một mặt hàng** (gộp, mỗi NCC một mã) hay là các mặt hàng khác nhau; (c) **mã NCC** có duy nhất và một-một với tên NCC không; (d) khoảng bao nhiêu dòng; (e) một NCC có thể có hai dòng cùng tên hàng không.

Giai đoạn A, cấu trúc dữ liệu (**bản cũ, đã thay bằng mục "Chốt cấu trúc theo cột MISA" bên dưới**):
- `suppliers.code text`: mã NCC, duy nhất theo `lower(btrim(code))` (cho phép trống). Mã là chuỗi tự do, chỉ cắt khoảng trắng và gộp khoảng trắng liền nhau.
- `supplier_items.code text`: **mã hàng theo từng NCC**, duy nhất trong cùng một NCC (cho phép trống). `items` giữ tên hàng, ĐVT, kiểu số lẻ như hiện nay.
- Cập nhật `save_supplier` (thêm mã) và hàm gắn hàng vào NCC (thêm mã hàng). Trang Danh mục hiện và sửa được mã NCC, mã hàng.

Giai đoạn B, nạp dữ liệu một lần (script SQL chạy lại được, dùng cả cho môi trường thử và môi trường chạy thật):
1. Xuất Excel thành CSV UTF-8, nạp nguyên bản vào bảng tạm `import_raw` bằng Table Editor của Supabase.
2. Chạy các câu **kiểm tra trước**: dòng thiếu tên / mã, cùng mã NCC khác tên NCC, cùng tên hàng khác ĐVT, trùng mã hàng trong một NCC, trùng cặp (NCC, hàng). Sửa file hoặc quyết định cách gộp rồi mới nạp.
3. Chuẩn hóa (cắt khoảng trắng, gộp khoảng trắng thừa), rồi nạp theo thứ tự: `suppliers` (theo mã NCC), `items` (theo tên hàng), `supplier_items` (kèm mã hàng). Dùng `on conflict` để chạy lại không nhân đôi dữ liệu.
4. In báo cáo số lượng (NCC, mặt hàng, liên kết) và đối chiếu với số dòng trong Excel; xem thử vài NCC. Xong thì xóa `import_raw`.

Giai đoạn C, form tạo PO:
- Ô NCC là ô nhập có gợi ý theo **mã NCC hoặc tên** (không phân biệt hoa thường và dấu).
- Sau khi chọn NCC, ô mặt hàng gợi ý theo **mã hàng của NCC đó hoặc tên hàng**, chỉ tải hàng của NCC đã chọn nên nhanh kể cả khi dữ liệu lớn. Chọn xong tự điền tên hàng và ĐVT; dòng hàng hiện mã.
- Hàng ngoài danh sách của NCC: vẫn thêm được như hiện nay (mã hàng có thể để trống, bổ sung sau).

Giai đoạn D: hiện mã ở chi tiết PO; mã đi cùng khi xuất file theo mẫu (mục 10). Phiếu PDF gửi NCC không in mã hàng (đã chốt).

Giai đoạn E: kiểm tra bằng một PO thử cho vài NCC; đối chiếu mã hiển thị với file gốc.

Thứ tự đề xuất: A, rồi B trên môi trường thử, rồi C. Khi có dữ liệu thật, chạy lại B trên môi trường chạy thật.

### Chốt cấu trúc theo cột MISA (18/11/2026)

Các cột file xuất từ MISA: STT, MÃ NCC, TÊN NCC, MÃ HÀNG, TÊN HÀNG, Kho ngầm định, Địa chỉ, MST. Ví dụ: mã NCC `PBG_BAO CHAU` (có dấu cách), tên NCC đầy đủ có dấu, mã hàng `BANH CHOCOPIE PN 18` (có dấu cách), tên hàng có dấu và kèm quy cách (`... (18g x 96cái) 96 cái/ thùng`). Thông tin NCC (tên, địa chỉ, MST) lặp lại ở mỗi dòng hàng.

Nhận định:
- **Thiếu đơn vị tính (ĐVT)**: `items` bắt buộc có ĐVT. Cần thêm cột ĐVT từ MISA (thường là "ĐVT chính"); nếu không có thì nạp ĐVT tạm rồi sửa trước khi tạo PO (đã dùng trong PO thì không đổi được).
- **Mã hàng có vẻ là mã vật tư chung của MISA** (mỗi mặt hàng một mã), cần kiểm tra bằng dữ liệu: nếu mỗi mã hàng chỉ ứng với một mặt hàng (dù xuất hiện ở nhiều NCC) thì lưu mã ở `items.code` (duy nhất toàn hệ thống), và `supplier_items` chỉ là liên kết NCC - hàng. Nếu cùng một mặt hàng mà mỗi NCC một mã khác thì mới lưu mã ở `supplier_items.code`.
- **Kho ngầm định** là thông tin MISA cần khi nhập kho: lưu dạng chữ `items.default_warehouse` (tùy chọn) để dùng khi xuất file.
- **Địa chỉ và MST** là thông tin NCC: thêm `suppliers.address`, `suppliers.tax_code`; địa chỉ có thể in ở khung "Đơn vị giao" trên phiếu PDF.
- Giữ nguyên mã như MISA (hoa thường, khoảng trắng giữa từ); chỉ cắt đầu cuối và gộp khoảng trắng liền nhau. Khi so sánh không phân biệt hoa thường.
- Tên hàng dài (kèm quy cách): cột "Tên hàng" trên phiếu PDF cần tự xuống dòng thay vì cắt bằng dấu "...".

Cấu trúc đề xuất (migration `0008`, chỉ chốt sau khi kiểm tra dữ liệu thật): `suppliers.code`, `suppliers.address`, `suppliers.tax_code`; `items.code`, `items.default_warehouse`. Chỗ lưu mã hàng (`items` hay `supplier_items`) quyết định bởi kết quả kiểm tra dữ liệu ở Giai đoạn B.

**Kết quả kiểm tra file `archive/Ma NCC.xlsx` (18/11/2026):**
- Hai sheet: `Sheet1` là danh sách NCC (mã, tên, mặt hàng tóm tắt, địa chỉ, MST; 29 dòng) và `DANH SÁCH HÀNG HÓA, DỊCH VỤ` (250 dòng hàng; cột địa chỉ và MST là công thức `VLOOKUP` sang `Sheet1` theo mã NCC).
- 250 mã hàng, **không trùng** (không phân biệt hoa thường), không trùng tên hàng, mỗi mã hàng thuộc đúng một NCC, mỗi mã NCC chỉ có một tên: dùng được `items.code` duy nhất toàn hệ thống, `supplier_items` là 250 liên kết 1-1.
- Kho ngầm định: cả 250 dòng cùng `Kho Gia vị PBG`.
- **Không có cột đơn vị tính.** **Quyết định (18/11/2026):** đơn vị tính nhập **khi lên PO**, mỗi dòng PO có đơn vị riêng (`po_lines.unit`); `items.unit` tùy chọn (migration `0008`), mặt hàng chưa có đơn vị thì tự học theo lần lên PO đầu tiên. Khi nào có dữ liệu đơn vị thì nạp sau. Cho phép số lẻ mặc định bật (`items.allow_decimal` mặc định `true`).
- Lệch giữa hai sheet: 3 NCC có hàng nhưng **không có ở `Sheet1`** (`PBG_ ANH DUONG`, `PBG_ THUY DIEU`, `PBG_THUAN LOI`; 25 dòng hàng bị `#N/A` địa chỉ / MST), và 3 NCC ở `Sheet1` **chưa có hàng** (`PBG_ NHU PHAM`, `PBG_HOANG ANH KHOA`, `PBG_HOANG KIM GIA BAO`). 5 NCC chưa có địa chỉ (`ANH HONG`, `CO LAN_GIA VI`, `MINH HANH_GIA VI`, `PHAM NGOC HUNG`, `DIEU THANH_NUOC MAM`).
- Mã NCC có chỗ có dấu cách sau `_` (`PBG_ HO NAI`) và một mã có **hai dấu cách** (`PBG_PHUONG NGA  FOOD`). Mã phải **giữ y nguyên như MISA** (không gộp khoảng trắng trong mã) để xuất lại cho MISA vẫn khớp; chỉ so sánh trùng bằng dạng đã gộp khoảng trắng và hạ chữ thường. Tên hàng thì gộp khoảng trắng thừa được (có `DUONG TRANG BH  50KG`).
- MST có dạng 12 số (hộ kinh doanh) và `3700723994-004` (chi nhánh): lưu dạng chữ.
- **Phạm vi import (quyết định 18/11):** chỉ dùng sheet `DANH SÁCH HÀNG HÓA, DỊCH VỤ`, bỏ qua `Sheet1` (NCC thiếu ở sheet này sẽ bổ sung sau). Địa chỉ / MST lấy từ chính sheet này, ô `#N/A` hoặc trống để trống. Kết quả: 29 NCC, 250 mặt hàng. Đã làm: migration `0009_codes.sql` (cột mã, địa chỉ, MST, kho ngầm định; chỉ mục duy nhất theo mã), `scripts/make_import_sql.py` tạo `archive/import_ncc_hang.sql`; Danh mục và form PO hiện mã, tìm theo mã. Chưa làm: ô nhập có gợi ý theo mã trong form PO (Giai đoạn C), sửa mã trong Danh mục.

**Quyết định cũ (16/11, đã thay bằng kế hoạch trên):** tạm hoãn vì đang vận hành thử.

## Giai đoạn 4: Trước khi dùng thật

- [ ] Tắt cho tự đăng ký (Authentication > Sign In / Providers). Việc của người vận hành trên Supabase.
- [ ] Bật xác thực hai lớp cho tài khoản **Supabase và Cloudflare** (việc của người vận hành, quan trọng nhất).
- MFA cho admin **trong app**: quyết định để sau (khách nhỏ, 1-2 admin, đã có nhật ký). Xem lại khi admin truy cập từ ngoài công ty, có hơn 2 admin, hoặc khách yêu cầu.
- Giữ đăng nhập khi tắt trình duyệt: đã có. Tự đăng xuất sau thời gian không dùng: chưa làm, chờ quyết định (liên quan máy kho dùng chung nhiều ca).
- [ ] Soát lại quyền một lần nữa.
- [ ] Quy trình sao lưu: xuất dữ liệu tay mỗi tuần khi chạy thử (đã đồng ý chạy thử gói miễn phí). Nâng gói trả phí khi chạy thật.
- [ ] Deploy lên Cloudflare Pages. Trước mỗi lần deploy kiểm tra `dist` không chứa khóa nhạy cảm.
- [ ] Để sau: bảng tồn kho (tính từ `sum(qty_ok)`), hướng dẫn sử dụng.

## Còn mở (xem `docs/nghiep_vu.md` mục 12)

- [ ] Công tắc duyệt: ai duyệt khi bật, từ chối rồi xử lý ra sao, sửa PO đã duyệt có phải duyệt lại.
- [ ] Sửa PO có bắt buộc lý do (mặc định có).
- [ ] Admin sửa phiếu nhận khi PO đã `closed_short` có được không.
- [ ] Giao thừa: nhận và đóng PO luôn là tạm thời.
- [ ] Lý do khách không muốn trả phí hàng tháng. Ai phụ trách nếu mua máy chủ riêng.

## Việc cần kiểm tra (chưa chạy thử)

Thứ tự chạy SQL trên Supabase: `0002`, `0003`, `0004`, `0005`. Edge Function `admin-users` phải dán lại bản mới nhất (có `must_change_password`).

- [ ] Thu mua: tạo PO, sửa PO (lý do), hủy PO, tạo ảnh PO kèm QR.
- [ ] Kho: mặc định nhận đủ, sửa số, màn hình xác nhận trước khi lưu, nhận thiếu, nhận thừa, hàng lỗi (phải có ghi chú).
- [ ] Thu mua: "Tạo PO cho phần thiếu" (PO cũ tự đóng thiếu), "Đóng thiếu".
- [ ] Admin: sửa số liệu phiếu nhận, đánh dấu "Đã xử lý", công tắc duyệt PO (Cài đặt), Danh mục NCC / mặt hàng.
- [ ] Admin: Người dùng (thêm, sửa, khóa, đặt lại mật khẩu, nhật ký). Người dùng mới bị bắt đổi mật khẩu lần đầu. Tự đổi mật khẩu ở góc trên.
- [ ] Danh sách PO: tìm theo mã / NCC, lọc ngày, phân trang.
- [ ] **Máy quét mã vạch thật** (chờ có máy): quét ở bất kỳ màn hình có nhảy tới PO không; thử khi tắt và bật Unikey/Telex; thử máy quét không gửi Enter.
- [ ] Kiểm tra quyền: kho không đọc được giá, admin không tạo được PO, tài khoản bị khóa mất quyền ngay (có thể nhờ tôi viết bộ SQL kiểm tra).

## Ghi chú kỹ thuật

- Máy này dùng `npm.cmd` / `npx.cmd` (PowerShell chặn `npm.ps1`). Không có `psql`, SQL chỉ chạy thử được trên Supabase.
- Kho dùng máy tính, không có điện thoại: quét QR bằng đầu đọc mã vạch (gõ vào ô nhập) hoặc webcam.
- Không bao giờ đưa khóa `secret` / `service_role` vào mã nguồn trình duyệt hoặc `.env.local`.
