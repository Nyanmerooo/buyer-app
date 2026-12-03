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

alter table public.po_events enable trigger po_events_no_update_delete;
alter table public.po_events enable trigger po_events_no_truncate;

commit;

-- Kiểm tra: tất cả phải bằng 0, hai dòng dưới giữ nguyên số cũ.
select
  (select count(*) from public.purchase_orders) as po,
  (select count(*) from public.po_lines) as dong_po,
  (select count(*) from public.receipts) as phieu_nhan,
  (select count(*) from public.po_events) as lich_su,
  (select count(*) from public.suppliers) as ncc_con_lai,
  (select count(*) from public.items) as hang_con_lai;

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

-- TÙY CHỌN: xóa ĐVT, đơn giá, thuế mà các PO thử đã "nhớ" theo từng NCC - mặt hàng.
--   update public.supplier_items set unit = null, unit_price = null, vat_rate = null;
