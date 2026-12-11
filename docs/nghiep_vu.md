# Nghiệp vụ PO và nhập kho (spec để code)

Cập nhật: 06/11/2026. Khi có thay đổi nghiệp vụ, sửa file này trước. Các file HTML ghi chú trong thư mục gốc chỉ để trình bày, có thể cũ hơn file này.

Quy ước: **[CHỐT]** đã thống nhất. **[TẠM]** mặc định tạm do tôi đề xuất, chưa xác nhận, code theo mặc định này và làm dễ đổi.

## 1. Phạm vi giai đoạn 1

Làm: tạo / sửa / hủy PO, xuất PO gửi NCC (ảnh/PDF kèm QR), kho nhận hàng, báo cáo cho admin, tài khoản và phân quyền, công tắc bật/tắt duyệt PO.

Chưa làm: báo giá, gợi ý giá mua lần trước, bảng tồn kho, đối chiếu hóa đơn/thanh toán, dashboard phân tích, thông báo đẩy, OCR/AI.

Bối cảnh:
- Một kho, nhận hàng cả lúc 2-3 giờ sáng, nhiều nhân viên theo ca.
- Kho dùng **máy tính, không có điện thoại**. Quét QR bằng đầu đọc mã vạch hoặc webcam. [CHỐT]
- NCC không dùng app. PO gửi qua Zalo **thủ công**, ngoài hệ thống.
- Quy mô tham chiếu từ báo cáo: 20-50 NCC, 51-100 PO/ngày, 51-100 lượt nhận/ngày. Số dòng hàng mỗi PO chưa biết, không được giả định.
- Tiếng Việt, múi giờ Asia/Ho_Chi_Minh, tiền VND không có số lẻ.

## 2. Đã chốt [CHỐT]

Nguồn: trao đổi đến 06/11/2026.

- Giá mua nhập tay. Không có báo giá ở giai đoạn này.
- Một PO = một NCC. Danh mục NCC và mặt hàng do admin quản lý.
- Gửi PO cho NCC thủ công. Chỉ nhân viên kho nhận hàng. Kho là bên xác nhận giao hàng.
- **Không có trạng thái "Đã gửi NCC".** Tạo PO xong coi như đã gửi. Thay bằng báo cáo PO quá hạn.
- **Chỉ `purchaser` tạo, sửa, hủy PO.** Admin không tạo PO.
- **Duyệt PO là công tắc bật/tắt**, do người vận hành hệ thống bật tắt tùy tình hình. Xem mục 4.
- **PO được sửa trực tiếp khi hàng chưa về.** Sai thì sửa, không cần hủy tạo mới. Hủy PO vẫn có (ví dụ đổi NCC).
- **PO gửi NCC không hiện đơn giá.** Không có tùy chọn "In đơn giá".
- Kho ghi 3 số cho mỗi dòng: SL PO, SL thực tế, SL thực tế đạt chất lượng.
- Giao thiếu: ghi nhận thiếu. Hàng lỗi: trả về NCC, tính là thiếu, **không vào tồn kho**. "Đủ" tính theo SL đạt chất lượng.
- **Giao nhiều lần có xảy ra.** Chỉ nghiệm thu phần đã giao. Phần còn lại do purchaser tạo **PO mới**. Có màn hình tạo PO mới **điền sẵn** phần thiếu để đỡ nhập lại.
- **Sửa nhầm phiếu nhận: chỉ admin**, sửa trực tiếp số liệu, bắt buộc ghi lý do, có lịch sử.
- Admin xem PO thiếu và có nút **"Đã xử lý"** để đánh dấu PO nào đã giải quyết xong.
- Admin có danh sách **PO quá hạn** chưa nhận đủ.
- Kho không được xem giá mua.
- Dùng **tài khoản nội bộ do IT cấp** (không dùng Google). `admin` là vai trò quản trị / IT.
- Chạy thử 1-2 tháng bằng gói miễn phí trước khi chốt hướng triển khai.

## 3. Mặc định tạm [TẠM]

| Điểm | Mặc định |
|---|---|
| Ai duyệt khi bật công tắc | `admin` duyệt. Từ chối bắt buộc ghi lý do |
| Sửa PO | Bắt buộc ghi lý do sửa. Có số phiên bản (v1, v2...). Màn hình kho hiện "PO đã sửa" để biết NCC có thể đang giữ bản cũ |
| Sửa PO khi đang bật duyệt | PO sửa xong phải duyệt lại |
| Ai bấm "Đóng thiếu" | `purchaser`. Có hai cách: "Tạo PO cho phần thiếu" (tự đóng PO cũ) hoặc "Đóng thiếu" khi không mua bù |
| Giao thừa | Nhận cả phần thừa, ghi note, PO chuyển Hoàn tất luôn |
| Admin sửa phiếu nhận | Sửa được khi PO chưa hủy. PO `closed_short` vẫn sửa được số liệu nhưng không đổi lại trạng thái |
| Báo cáo thiếu / quá hạn | `admin` và `purchaser` đều xem được |

## 4. Trạng thái PO

```
(bật duyệt) pending_approval --duyệt--> created
                 |                         |
                 +--từ chối--> rejected    |
                                           |
created ------------------------------> completed   (kho nhận lần đầu đã đủ ngay)
   |
   +--> partially_received --> completed     (nhận tiếp cho đủ)
   |            |
   |            +--> closed_short            (đóng thiếu, hoặc tạo PO cho phần thiếu)
   |
   +--> cancelled                            (hủy, chưa nhận hàng)
```

| Mã | Hiển thị | Ý nghĩa | Kết thúc |
|---|---|---|---|
| `pending_approval` | Chờ duyệt | Chỉ có khi bật công tắc duyệt [TẠM] | |
| `rejected` | Bị từ chối | Chỉ có khi bật duyệt. Purchaser sửa rồi gửi duyệt lại, hoặc hủy [TẠM] | |
| `created` | Chờ giao | PO có hiệu lực, chưa có phiếu nhận | |
| `partially_received` | Nhận một phần | Đã có phiếu nhận, còn dòng chưa đủ | |
| `completed` | Hoàn tất | Mọi dòng đủ số lượng | x |
| `cancelled` | Đã hủy | Hủy khi chưa nhận hàng | x |
| `closed_short` | Đóng thiếu | Đóng khi còn thiếu, không chờ nữa | x |

Chuyển trạng thái:

| # | Từ | Hành động | Sang | Ai | Cách |
|---|---|---|---|---|---|
| 1 | (tạo) | Tạo PO, công tắc tắt | created | purchaser | |
| 2 | (tạo) | Tạo PO, công tắc bật | pending_approval | purchaser | [TẠM] |
| 3 | pending_approval | Duyệt | created | admin | [TẠM] |
| 4 | pending_approval | Từ chối + lý do | rejected | admin | [TẠM] |
| 5 | created, rejected | Sửa PO + lý do | giữ nguyên (created) hoặc pending_approval nếu bật duyệt | purchaser | Chỉ khi chưa có phiếu nhận |
| 6 | created, pending_approval, rejected | Hủy + lý do | cancelled | purchaser | Chỉ khi chưa có phiếu nhận |
| 7 | created | Kho lưu phiếu nhận đầu, còn dòng thiếu | partially_received | kho | Tự động |
| 8 | created, partially_received | Kho lưu phiếu nhận, mọi dòng đủ | completed | kho | Tự động |
| 9 | partially_received | Đóng thiếu + lý do | closed_short | purchaser | [TẠM] |
| 10 | partially_received | Tạo PO cho phần thiếu | closed_short | purchaser | PO cũ tự đóng cùng lúc với việc tạo PO mới |

Quy tắc:
- Trạng thái nhận hàng do hệ thống tính khi lưu phiếu, người dùng không chọn tay.
- "Đủ" nghĩa là với **mọi dòng**, `sum(qty_ok) >= qty_ordered`. Giao thừa vẫn là đủ.
- Sửa, hủy, đóng thiếu, từ chối bắt buộc ghi lý do.
- Mọi lần chuyển trạng thái và mọi lần sửa ghi vào `po_events`.
- Công tắc duyệt mặc định **tắt**.
- Báo cáo **PO quá hạn**: `expected_date` đã qua và status còn `created` hoặc `partially_received`.

## 5. Phân quyền

| Thao tác | admin | purchaser | receiver (kho) |
|---|:-:|:-:|:-:|
| Quản lý NCC, mặt hàng, mặt hàng của từng NCC (thêm, sửa, ngừng dùng) | x | x | |
| Tạo PO | | x | |
| Sửa PO (chưa nhận) | | x | |
| Hủy PO (chưa nhận) | | x | |
| Tạo PO cho phần thiếu / Đóng thiếu | | x | |
| Duyệt / từ chối PO (khi bật duyệt) | x | | |
| Bật / tắt công tắc duyệt | x | | |
| Xem giá | x | x | |
| Xuất file MISA (thấy đơn giá, thuế trong file) | x | | x |
| Xem PO `created` / `partially_received` | x | x | x |
| Quét QR, tạo phiếu nhận | | | x |
| Báo NCC không giao thêm (đóng PO theo số thực nhận, bắt buộc ghi lý do) | | | x |
| Mở lại PO đã đóng thiếu để nhận tiếp (bắt buộc ghi lý do) | | x | |
| Xem mục "PO kho báo thiếu" (PO kho báo không giao thêm) | x | x | |
| Sửa số liệu phiếu nhận (kèm lý do) | x | | |
| Xem PO thiếu / quá hạn / chênh lệch | x | x | |
| Đánh dấu "Đã xử lý" cho PO thiếu | x | | |
| Quản lý người dùng (tạo, khóa, đặt lại mật khẩu) | x | | |

- RLS: client chỉ đọc. Mọi thao tác ghi đi qua hàm RPC (`security definer`), kiểm tra vai trò ở đầu hàm.
- Kho không đọc được bảng giá: giá nằm ở `po_line_prices`, RLS chỉ cho admin và purchaser.
- **Giá** (khôi phục sau khi tạm bỏ ở `0007`): thu mua nhập đơn giá cho từng dòng khi tạo / sửa PO. Admin và thu mua xem giá ở chi tiết PO và file xuất CSV; kho không thấy. **Ảnh và PDF gửi NCC không có giá.** Giá là tùy chọn ở database (`unit_price` có thể trống), chỉ bắt buộc ở form.
- **Hàng bán của NCC** (`supplier_items`, migration `0007`): mỗi NCC có danh sách mặt hàng. Khi tạo PO, chọn NCC thì hàng của NCC hiện trước; chưa có thì chọn từ danh sách chung hoặc thêm mặt hàng / NCC mới ngay tại form PO. Khi lưu PO, các mặt hàng trong PO tự được ghi vào hàng của NCC. Thu mua và admin đều thêm / sửa / gỡ được. Thông tin NCC hiện chỉ có tên và số điện thoại; các trường khác (địa chỉ, người liên hệ, email, mã số thuế, ghi chú) chờ khách xác nhận.
- Mọi thao tác kiểm tra `profiles.active` ở phía server.
- Admin không tạo PO hay phiếu nhận. Mọi thao tác của admin ghi nhật ký.
- **Đề xuất mua từ kho** (migration `0013`): kho (`receiver`) lên danh sách hàng cần mua, không chọn NCC. Mỗi lần gửi là một phiếu `DX_yymmdd_xxxx`, mỗi dòng có mặt hàng (ưu tiên chọn trong danh mục, không có thì gõ tự do và giữ nguyên tên), số lượng, ĐVT, cờ Gấp, ghi chú. Thu mua và admin thấy mục "Kho đề xuất mua": các dòng chờ được tự gom theo NCC (mặt hàng chỉ có một NCC bán thì vào NCC đó; nhiều NCC thì lấy NCC của PO gần nhất; không có thì vào nhóm "Chưa chọn nhà cung cấp"). Thu mua đổi NCC từng dòng, gắn dòng gõ tay vào mặt hàng trong danh mục, từ chối dòng (bắt buộc lý do), và bấm "Tạo PO" ở từng nhóm; form PO điền sẵn dòng. Lên PO xong dòng chuyển "Đã lên PO"; kho thấy trạng thái từng dòng (chờ thu mua, đã lên PO + trạng thái PO + số đã nhận, không mua + lý do) để theo dõi, không sửa được; không thấy giá. PO bị hủy hoặc mặt hàng bị gỡ khỏi PO thì dòng tự quay lại "chờ". Thiếu hàng so với đề xuất: tạm thời không xử lý. Kho chỉ hủy được dòng khi thu mua chưa xử lý.
- **Đơn vị, đơn giá, thuế nhớ theo NCC** (migration `0013`): `supplier_items` có thêm `unit`, `unit_price`, `vat_rate`. Mỗi lần lưu PO, hệ thống ghi lại ĐVT, giá, thuế vừa dùng cho cặp NCC - mặt hàng (lần gần nhất, giá bằng 0 không ghi đè); lần sau chọn đúng mặt hàng của NCC đó thì form PO tự hiện, sửa được. Thuế (`po_line_prices.vat_rate`, chọn 0 / 5 / 8 / 10 %, có thể để trống) là theo từng dòng PO, xuất MISA dùng thuế dòng, dòng trống dùng mặc định trong `MISA_CONFIG`.

## 6. Database (Postgres)

Enum: `app_role` = admin, purchaser, receiver. `po_status` = pending_approval, rejected, created, partially_received, completed, cancelled, closed_short.

**app_settings**: `key text` PK, `value jsonb` not null. Hiện có khóa `require_po_approval` (boolean, mặc định false). Chỉ admin đổi qua RPC.

**profiles**: `id uuid` PK, FK auth.users. `full_name text` not null. `role app_role` null (null = chưa cấp quyền). `active boolean` default true (false = đã nghỉ, mất quyền ngay). `created_at timestamptz`.

**suppliers**: `id bigint` identity PK. `name text` not null, khác rỗng. `phone text`. `active boolean` default true.

**items**: `id` PK. `name text` not null. `unit text` not null. `allow_decimal boolean` default false (true = hàng cân, cho số lẻ). `active boolean` default true.

**purchase_orders**: `id` PK. `code text` unique, dạng `DH_yymmdd_xxxx` (ngày tạo theo giờ Việt Nam + số thứ tự 4 chữ số trong ngày, bắt đầu lại từ 0001 mỗi ngày; bảng `po_code_counters`, migration `0006`). PO cũ từng tạo với dạng `PO-00001` giữ nguyên. `supplier_id` FK. `expected_date date` not null, không ở quá khứ khi tạo. `note text`. `status po_status` default created. `version int` default 1 (tăng mỗi lần sửa). `qr_token uuid` unique, default `gen_random_uuid()`, không đổi khi sửa hay hủy. `created_by uuid` FK profiles. `created_at timestamptz`. `updated_at timestamptz`. `approved_by uuid`, `approved_at timestamptz` (khi bật duyệt). `cancel_reason text`. `replaced_by_po_id bigint` FK chính nó, null (PO thay thế khi hủy). `source_po_id bigint` FK chính nó, null (PO gốc mà PO này mua bù phần thiếu). `handled_by uuid`, `handled_at timestamptz`, `handled_note text` (admin đánh dấu "Đã xử lý" cho PO thiếu).

**po_lines**: `id` PK. `po_id` FK. `item_id` FK. `qty_ordered numeric(12,3)` > 0. `unique (po_id, item_id)`. Hàng `allow_decimal = false` chỉ nhận số nguyên.

**po_line_prices**: `po_line_id` PK, FK po_lines. `unit_price numeric(14,0)` >= 0.

**receipts**: `id` PK. `po_id` FK. `received_by uuid` FK profiles. `received_at timestamptz`. `note text`. `client_request_id uuid` unique not null (gửi lại cùng ID thì trả phiếu cũ, không tạo mới).

**receipt_lines**: `id` PK. `receipt_id` FK. `po_line_id` FK. `qty_actual numeric(12,3)` >= 0. `qty_ok numeric(12,3)` >= 0 và <= qty_actual. `note text`. `unique (receipt_id, po_line_id)`. Không lưu SL PO, lấy từ `po_lines.qty_ordered`.

**po_events**: `id` PK. `po_id` FK. `actor_id` FK profiles. `action text` check in (create, update, approve, reject, cancel, receive, correct_receipt, close_short, mark_handled). `comment text`. `details jsonb` (giá trị cũ / mới khi sửa PO hoặc sửa phiếu nhận). `created_at timestamptz`. Chỉ ghi thêm, trigger chặn update/delete/truncate.

Nguyên tắc thiết kế:
- Sửa PO: ghi lại giá trị cũ và mới vào `po_events.details`. `qr_token` giữ nguyên vì QR chỉ là khóa tra cứu, dữ liệu luôn lấy từ server.
- Chênh lệch tính bằng view, không lưu cờ: thiếu = `sum(qty_ok) < qty_ordered`, thừa = `sum(qty_actual) > qty_ordered`, lỗi = `qty_ok < qty_actual`.
- `status` lưu để lọc, chỉ đổi trong RPC, cùng transaction với việc ghi phiếu nhận. Khóa dòng PO (`for update`) khi nhận hàng, sửa PO, sửa phiếu nhận.
- Sửa số liệu phiếu nhận xong phải tính lại trạng thái PO (trừ `closed_short`, `cancelled`).
- Chưa có bảng tồn kho. Sau này tính từ `sum(qty_ok)`.
- Cần view cho: tiến độ từng dòng PO (đặt, thực tế, đạt, thiếu), tổng quan PO kèm cờ thiếu / thừa / lỗi / quá hạn / chưa xử lý.
- Không xóa dữ liệu danh mục hay người dùng, chỉ đặt `active = false`.

## 7. Nhận hàng

- Kho quét QR hoặc tra cứu PO theo NCC / ngày / mã PO khi NCC quên QR.
- PO đã hủy: quét QR phải báo rõ "PO đã hủy". PO đã sửa: hiện "PO đã sửa lần N".
- Màn hình kho **không hiện giá**.
- Mỗi dòng nhập `qty_actual` và `qty_ok`, kèm note khi thiếu / thừa / lỗi. Hiện SL PO để đối chiếu.
- Giao thiếu: ghi nhận thiếu. Giao thừa: nhận, ghi note. Hàng lỗi: trả về NCC, tính là thiếu, không vào tồn kho.
- Giao nhiều lần: hệ thống cho phép nhiều phiếu cho một PO. Trong thực tế chỉ nghiệm thu phần đã giao, phần còn lại do purchaser tạo PO mới.
- Hai người cùng nhận một PO tạo hai phiếu riêng. Cảnh báo khi tổng đã nhận vượt số đặt.
- Chống bấm hai lần bằng `client_request_id`.
- Kho **không tự sửa** phiếu đã lưu. Nhập nhầm thì báo admin sửa.
- **Mặc định nhận đủ và đạt hết**: số thực tế và số đạt được điền sẵn bằng phần còn phải nhận; kho chỉ sửa dòng khác thường. [CHỐT]
- **Hỏi xác nhận trước khi lưu**: hiện bảng tóm tắt (thiếu / thừa / lỗi / chưa nhận), kho bấm "Xác nhận lưu" hoặc quay lại sửa. [CHỐT]
- **Đạt chất lượng ít hơn thực tế thì bắt buộc ghi chú** cho dòng đó (kiểm tra ở giao diện, hàm RPC và ràng buộc database). Admin sửa số liệu thành hàng lỗi mà chưa có ghi chú thì lấy lý do sửa làm ghi chú. [CHỐT]
- **Quét mã bằng máy quét USB**: máy quét hoạt động như bàn phím, không tự mở trình duyệt. App phải đang mở; ở bất kỳ màn hình nào, chuỗi gõ nhanh chứa mã PO sẽ tự chuyển tới màn hình nhận hàng của PO. Trên máy kho nên tắt bộ gõ tiếng Việt. Chưa thử với máy thật.

## 8. PO thiếu và PO cho phần thiếu

- Khi PO ở trạng thái `partially_received`, purchaser có nút **"Tạo PO cho phần thiếu"**: mở màn hình tạo PO với các dòng còn thiếu đã điền sẵn (`qty_ordered - sum(qty_ok)`, giá lấy từ PO cũ), NCC mặc định là NCC cũ nhưng đổi được. Lưu xong, PO cũ tự chuyển `closed_short` (lý do tự ghi "chuyển phần thiếu sang PO mới"), PO mới có `source_po_id` trỏ về PO cũ.
- Nếu không mua bù: purchaser bấm "Đóng thiếu" kèm lý do.
- **Kho báo NCC không giao thêm** (migration `0010`): PO đang "Nhận một phần" thì kho vẫn nhận tiếp được; nếu NCC không giao thêm thì kho bấm "Đóng PO theo số thực nhận" kèm lý do bắt buộc. PO chuyển "Đóng thiếu", giữ nguyên số lượng đặt, số đã nhận và ghi chú từng dòng. Lịch sử ghi sự kiện `receiver_close_short`. Thu mua và admin thấy PO ở mục riêng **"Báo từ kho"** (tab "Cần xử lý" / "Đã xử lý", kèm lý do của kho và các dòng còn thiếu; menu có số PO cần xử lý).
- Thu mua vẫn **tạo PO cho phần thiếu** được từ PO đã đóng thiếu (khi chưa có PO bù còn hiệu lực); tạo xong PO gốc tự được đánh dấu "đã xử lý". Thu mua có thể **mở lại PO** (sự kiện `reopen`, bắt buộc ghi lý do) để kho nhận tiếp, miễn là chưa có PO bù. Kho không tự mở lại.
- Admin thấy danh sách PO thiếu và đánh dấu **"Đã xử lý"** (có ghi chú) khi vấn đề đã giải quyết. Lọc được "thiếu chưa xử lý".

## 9. Xuất PO gửi NCC

- Một layout A4 dùng chung. PDF gồm mọi trang. Ảnh: mỗi trang một file PNG.
- Phiếu đặt tên **"PHIẾU GIAO NHẬN HÀNG"** (kèm "Theo đơn đặt hàng số DH_..."). Mỗi trang: chỗ logo nhỏ (nét đứt "LOGO" cho đến khi có `BRAND.logo`), thông tin công ty (`BRAND.company`: tên, địa chỉ, điện thoại, mã số thuế), mã QR ở góc, khung đơn vị giao (NCC, điện thoại) / đơn vị nhận (công ty, ngày giao hàng dự kiến), bảng hàng có kẻ ô gồm STT, Tên hàng, ĐVT, Số lượng, Thực tế (để trống cho ghi tay), Ghi chú (để trống), "Trang x/y", "Tổng N dòng".
- Trang cuối có: tổng số mặt hàng, ghi chú PO, dòng "Ngày ... tháng ... năm ..." và 4 ô ký: Người lập phiếu, Người giao hàng, Người nhận hàng, Thủ kho.
- **Không in đơn giá.** [CHỐT]
- PO đã sửa: hiện số phiên bản (v2...) để NCC phân biệt bản mới, nhắc gửi lại NCC.
- Giới hạn 20 dòng mỗi trang (`LINES_PER_PAGE`), tự ngắt trang theo số dòng thực tế.
- QR chứa URL + `qr_token`, không chứa giá. Quét ra dữ liệu từ server (cần đăng nhập), không đọc từ nội dung tờ giấy.
- Kho dùng máy tính: cách gửi chính là nút **Copy ảnh** rồi dán vào Zalo trên máy tính. PO dài thì chia nhiều ảnh, mỗi ảnh có nút copy riêng. Có thêm nút Tải ảnh và Tải PDF.
- PDF tiếng Việt: mỗi trang ảnh (render gấp đôi độ nét, JPEG) được ghép thành file PDF A4 (`src/pdf.ts`), nên không cần nhúng font. Chữ trong PDF là ảnh, không chọn / tìm kiếm được.

## 10. Tài khoản và bảo mật

- Tài khoản nội bộ do IT cấp. Bắt đổi mật khẩu ở lần đăng nhập đầu. Quên mật khẩu thì IT đặt lại thủ công.
- Mỗi người một tài khoản, kể cả kho. Không dùng tài khoản chung.
- Nhân viên nghỉ: đặt `active = false`, không xóa. Kiểm tra ở server trong mọi thao tác. Ghi nhật ký ai khóa ai.
- Màn hình "Quản lý người dùng" cho admin / IT. Khóa quản trị (`service_role`) chỉ dùng phía server, **không bao giờ đưa vào code trình duyệt hay file `.env` đẩy lên mạng**.
- MFA cho tài khoản admin và tài khoản Supabase / Cloudflare (chỉ 1-2 người có quyền).
- Phiên đăng nhập dài trong ca ở máy kho, đổi người thì đăng xuất.
- Người dùng **tự đổi mật khẩu** được (hỏi mật khẩu cũ). Tài khoản mới tạo hoặc vừa được admin đặt lại mật khẩu bị **bắt đổi mật khẩu** ngay khi đăng nhập (cờ `must_change_password` trong user_metadata).
- Admin quản lý người dùng qua Edge Function `admin-users`: tạo, sửa tên / vai trò, khóa, đặt lại mật khẩu. Luôn còn ít nhất một admin hoạt động; không tự khóa mình. Nhật ký trong bảng `admin_audit` (chỉ ghi thêm).
- Đăng nhập bằng tên ngắn: app tự thêm đuôi cố định thành email. Cần thử Supabase có chấp nhận đuôi `.local` không, nếu không thì đổi đuôi.

## 11. Triển khai

- Hướng: cloud (Cloudflare Pages + Supabase). Giai đoạn chạy thử 1-2 tháng dùng gói miễn phí [CHỐT], sau đó nâng gói trả phí để có backup và không bị tạm dừng.
- Gói miễn phí: không có backup tự động, project bị tạm dừng sau 1 tuần không hoạt động, giới hạn 500 MB dữ liệu. Xuất dữ liệu tay mỗi tuần trong lúc chạy thử.
- Nếu khách mua máy chủ riêng chạy 24/24: cần HTTPS (camera, copy ảnh đều đòi HTTPS), tên nội bộ cố định (không dùng IP trong QR), backup hằng đêm, UPS, người phụ trách. Schema Postgres chuẩn nên chuyển được. Chưa quyết định.
- Không mở cổng ra Internet nếu dùng máy chủ riêng, dùng VPN nếu cần truy cập từ ngoài.
- Trước mỗi lần deploy: kiểm tra thư mục `dist` không chứa khóa nhạy cảm.

## 12. Câu hỏi còn mở

- Công tắc duyệt: ai duyệt khi bật (mặc định `admin`), từ chối rồi thì purchaser sửa gửi lại hay hủy, sửa PO đã duyệt có phải duyệt lại không.
- Ai bấm "Đóng thiếu" (mặc định `purchaser`, vì admin không tạo PO).
- Sửa PO có bắt buộc ghi lý do không (mặc định có).
- Admin sửa số liệu phiếu nhận khi PO đã `closed_short` có được không.
- Giao thừa: nhận và đóng PO luôn là tạm thời, chưa xác nhận với khách.
- PO cũ bị thiếu mà mua bù ở NCC khác: đã xử lý bằng "Tạo PO cho phần thiếu" (đổi được NCC).
- Xuất dữ liệu sang MISA: hiện có nút xuất CSV nhập kho (định dạng tạm). Cần hỏi khách: mẫu nhập MISA (đuôi file, các cột), mã NCC / mã hàng (hiện danh mục chưa có cột mã), mã kho, thuế VAT, nhập theo PO hay theo hóa đơn.
- Hàng giao mà không có PO (phát sinh): hiện kho không nhận được nếu không có PO. Chưa hỏi khách.
- Hàng lỗi trả về NCC: hiện chỉ ghi chú, chưa có phiếu trả hàng. Có cần cho kế toán không.
- Kho nhập nhầm lúc đêm: chỉ admin sửa, ai làm việc đó ngoài giờ? Có cho kho hủy phiếu vừa lưu trong vài phút không.
- Quy đổi đơn vị (thùng / chai / kg): hiện mỗi mặt hàng một đơn vị, không quy đổi.
- [TẠM] Kho xuất file MISA theo yêu cầu khách, nên kho thấy đơn giá, thành tiền, thuế trong file (trái với quy tắc ban đầu "kho không xem giá"). Cần chốt lại với khách: giữ vậy, hay chuyển việc xuất MISA cho kế toán / admin.
- Đề xuất mua: kho đề xuất nhiều hơn số thu mua đặt thì phần còn lại xử lý thế nào (hiện coi như xong); có cần mức ưu tiên ngoài cờ Gấp; ai được thấy phiếu của kho khác; giá trên PO đã gồm thuế hay chưa (ảnh hưởng cách tính tiền thuế khi xuất MISA).
- Lý do khách không muốn trả phí hàng tháng. Có người phụ trách nếu mua máy chủ riêng không.

## 13. Lưu ý về code hiện có

- Stack: React 19, Vite 7, TypeScript, Supabase JS. Thư viện `qrcode` đã cài. Trên máy này dùng `npm.cmd` / `npx.cmd` (PowerShell chặn `npm.ps1`). Deploy bằng `wrangler pages deploy`.
- Khung hiện có (cập nhật 06/11/2026) trong `src/`, `supabase/migrations/0001_po.sql` và `supabase/migrations/0002_po_changes.sql` đã theo các trả lời ngày 06/11: chỉ purchaser tạo / sửa / hủy PO, sửa PO có phiên bản, tạo PO cho phần thiếu, admin sửa phiếu nhận và đánh dấu "Đã xử lý", công tắc duyệt PO (trang Cài đặt của admin). Chạy 0001 rồi 0002 trên project Supabase. **SQL chưa chạy thử.**
- Chưa làm: màn hình quản lý NCC / mặt hàng, quản lý người dùng, xuất PDF, quét QR bằng webcam.
- `supabase/archive/` chứa migration cũ, chỉ để tham khảo, không dùng.
- Database đang là bản thử. Thay đổi schema viết thành migration mới (`0002`, `0003`...) để chạy tiếp trên project đang dùng, không sửa file đã chạy.
- Không đưa khóa nhạy cảm vào `.env.local` đẩy lên Git hay vào bản build.
