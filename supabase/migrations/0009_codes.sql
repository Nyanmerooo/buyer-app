-- Mã NCC, mã hàng (theo MISA), địa chỉ, MST, kho ngầm định. Chạy SAU 0008, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

alter table public.suppliers
  add column code text,
  add column address text,
  add column tax_code text;

alter table public.items
  add column code text,
  add column default_warehouse text;

-- Mã giữ nguyên như MISA. Chỉ khi so trùng mới bỏ qua hoa thường và khoảng trắng thừa.
create unique index suppliers_code_uniq on public.suppliers (lower(regexp_replace(btrim(code), '\s+', ' ', 'g'))) where code is not null;
create unique index items_code_uniq on public.items (lower(regexp_replace(btrim(code), '\s+', ' ', 'g'))) where code is not null;
