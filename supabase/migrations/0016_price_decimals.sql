-- Đơn giá cho phép tối đa 3 chữ số thập phân (ví dụ 33.333,333 đ). Chạy SAU 0015, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run. Giá đã nhập giữ nguyên.

alter table public.po_line_prices alter column unit_price type numeric(14, 3);
alter table public.supplier_items alter column unit_price type numeric(14, 3);
