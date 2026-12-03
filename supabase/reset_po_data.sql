-- XÓA TOÀN BỘ DỮ LIỆU PO (PO, dòng hàng, giá, phiếu nhận, lịch sử) và đề xuất mua của kho. KHÔNG HOÀN TÁC ĐƯỢC.
-- Chạy SAU migration 0013. Giữ nguyên: tài khoản người dùng, nhà cung cấp, mặt hàng, liên kết NCC - hàng, cài đặt, nhật ký quản lý người dùng.
-- Dán toàn bộ vào Supabase > SQL Editor > Run. Chạy trước khi demo chính thức. Nên xuất dữ liệu sao lưu trước (nếu còn cần).

begin;

-- Lịch sử PO bị khóa không cho xóa; tắt hai khóa này trong lúc dọn, bật lại ngay sau đó (cùng một giao dịch).
alter table public.po_events disable trigger po_events_no_update_delete;
alter table public.po_events disable trigger po_events_no_truncate;

truncate table
  public.po_events,
  public.purchase_request_lines,
  public.purchase_requests,
  public.receipt_lines,
  public.receipts,
  public.po_line_prices,
  public.po_lines,
  public.purchase_orders
restart identity;

-- Số thứ tự mã PO trong ngày bắt đầu lại từ 0001.
truncate table public.po_code_counters;
truncate table public.request_code_counters;

-- Giá, thuế, đơn vị tính mà các PO thử đã "nhớ" theo từng NCC - mặt hàng: xóa hết (giữ liên kết NCC - hàng).
update public.supplier_items set unit = null, unit_price = null, vat_rate = null;

alter table public.po_events enable trigger po_events_no_update_delete;
alter table public.po_events enable trigger po_events_no_truncate;

commit;

-- Kiểm tra: 3 cột đầu và cột đề xuất, lịch sử, giá nhớ phải bằng 0; hai cột cuối giữ nguyên số cũ.
select
  (select count(*) from public.purchase_orders) as po,
  (select count(*) from public.po_lines) as dong_po,
  (select count(*) from public.receipts) as phieu_nhan,
  (select count(*) from public.purchase_request_lines) as de_xuat,
  (select count(*) from public.po_events) as lich_su,
  (select count(*) from public.supplier_items where unit_price is not null or vat_rate is not null or unit is not null) as gia_nho,
  (select count(*) from public.suppliers) as ncc_con_lai,
  (select count(*) from public.items) as hang_con_lai;

-- TÙY CHỌN: xóa NCC và mặt hàng dùng để test (tên bắt đầu bằng "Test", mã TNCC / THH). Chạy SAU khi đã xóa PO ở trên.
-- Xem trước:
--   select 'ncc' as loai, id, code, name from public.suppliers where name ilike 'Test %'
--   union all
--   select 'hang', id, code, name from public.items where code like 'THH%' or name = 'Tiêu xay hạt lớn';
-- Xóa:
--   delete from public.supplier_items where supplier_id in (select id from public.suppliers where name ilike 'Test %')
--     or item_id in (select id from public.items where code like 'THH%' or name = 'Tiêu xay hạt lớn');
--   delete from public.suppliers where name ilike 'Test %';
--   delete from public.items where code like 'THH%' or name = 'Tiêu xay hạt lớn';

-- TÙY CHỌN (bỏ dấu -- ở đầu dòng để chạy): dọn NCC và mặt hàng thử chưa có mã (không nằm trong file MISA).
-- Xem trước danh sách sẽ bị xóa:
--   select 'ncc' as loai, id, name from public.suppliers where code is null
--   union all
--   select 'hang', id, name from public.items where code is null;
-- Xóa:
--   delete from public.supplier_items where supplier_id in (select id from public.suppliers where code is null)
--     or item_id in (select id from public.items where code is null);
--   delete from public.items where code is null;
--   delete from public.suppliers where code is null;

-- TÙY CHỌN: xóa đơn vị tính mà các PO thử đã "học" vào mặt hàng, để mặt hàng bắt đầu lại không có đơn vị.
--   update public.items set unit = null where code is not null;

