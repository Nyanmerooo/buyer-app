-- Hàng bán của từng NCC, thu mua tự thêm NCC / mặt hàng, và bỏ nhập giá khi tạo PO. Chạy SAU 0006, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- =========================================================
-- 1. Danh sách mặt hàng của từng NCC
-- =========================================================
create table public.supplier_items (
  supplier_id bigint not null references public.suppliers (id),
  item_id bigint not null references public.items (id),
  created_at timestamptz not null default now(),
  primary key (supplier_id, item_id)
);
create index on public.supplier_items (item_id);

alter table public.supplier_items enable row level security;
create policy supplier_items_select on public.supplier_items for select to authenticated
  using (public.my_role() in ('admin', 'purchaser'));
revoke insert, update, delete, truncate on public.supplier_items from anon, authenticated;
revoke select on public.supplier_items from anon;

-- Các PO đã tạo trước đây: ghi nhận luôn mặt hàng đó là hàng của NCC.
insert into public.supplier_items (supplier_id, item_id)
select distinct o.supplier_id, l.item_id
from public.po_lines l
join public.purchase_orders o on o.id = l.po_id
on conflict do nothing;

-- Tự ghi nhận các mặt hàng trong PO vào danh sách hàng của NCC (gọi từ create_po / update_po).
create function public.link_po_items(p_po_id bigint)
returns void
language sql security definer set search_path = '' as $$
  insert into public.supplier_items (supplier_id, item_id)
  select o.supplier_id, l.item_id
  from public.po_lines l
  join public.purchase_orders o on o.id = l.po_id
  where l.po_id = p_po_id
  on conflict do nothing
$$;
revoke execute on function public.link_po_items(bigint) from public, anon, authenticated;

create function public.link_supplier_item(p_supplier_id bigint, p_item_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin', 'purchaser');
  if not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Không tìm thấy nhà cung cấp';
  end if;
  if not exists (select 1 from public.items where id = p_item_id) then
    raise exception 'Không tìm thấy mặt hàng';
  end if;
  insert into public.supplier_items (supplier_id, item_id) values (p_supplier_id, p_item_id)
  on conflict do nothing;
end $$;

create function public.unlink_supplier_item(p_supplier_id bigint, p_item_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin', 'purchaser');
  delete from public.supplier_items where supplier_id = p_supplier_id and item_id = p_item_id;
end $$;

-- =========================================================
-- 2. Thu mua cũng được thêm / sửa NCC và mặt hàng
-- =========================================================
create or replace function public.save_supplier(p_id bigint, p_name text, p_phone text, p_active boolean)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform public.require_role('admin', 'purchaser');

  if v_name = '' then
    raise exception 'Vui lòng nhập tên nhà cung cấp';
  end if;
  if exists (
    select 1 from public.suppliers
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_id
  ) then
    raise exception 'Tên nhà cung cấp "%" đã tồn tại', v_name;
  end if;

  if p_id is null then
    insert into public.suppliers (name, phone, active)
    values (v_name, nullif(btrim(p_phone), ''), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.suppliers
    set name = v_name, phone = nullif(btrim(p_phone), ''), active = coalesce(p_active, true)
    where id = p_id;
    if not found then
      raise exception 'Không tìm thấy nhà cung cấp';
    end if;
    v_id := p_id;
  end if;
  return v_id;
end $$;

create or replace function public.save_item(p_id bigint, p_name text, p_unit text, p_allow_decimal boolean, p_active boolean)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.items;
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := btrim(coalesce(p_unit, ''));
begin
  perform public.require_role('admin', 'purchaser');

  if v_name = '' then
    raise exception 'Vui lòng nhập tên mặt hàng';
  end if;
  if v_unit = '' then
    raise exception 'Vui lòng nhập đơn vị tính';
  end if;
  if exists (
    select 1 from public.items
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_id
  ) then
    raise exception 'Tên mặt hàng "%" đã tồn tại', v_name;
  end if;

  if p_id is null then
    insert into public.items (name, unit, allow_decimal, active)
    values (v_name, v_unit, coalesce(p_allow_decimal, false), coalesce(p_active, true))
    returning id into v_id;
  else
    select * into v_old from public.items where id = p_id for update;
    if not found then
      raise exception 'Không tìm thấy mặt hàng';
    end if;
    if v_old.unit <> v_unit and exists (select 1 from public.po_lines where item_id = p_id) then
      raise exception 'Mặt hàng đã dùng trong PO, không đổi đơn vị tính';
    end if;
    if v_old.allow_decimal and not coalesce(p_allow_decimal, false) and (
      exists (select 1 from public.po_lines where item_id = p_id and qty_ordered <> trunc(qty_ordered))
      or exists (
        select 1 from public.receipt_lines rl
        join public.po_lines l on l.id = rl.po_line_id
        where l.item_id = p_id and (rl.qty_actual <> trunc(rl.qty_actual) or rl.qty_ok <> trunc(rl.qty_ok))
      )
    ) then
      raise exception 'Mặt hàng đang có số lượng lẻ trong PO, không chuyển sang chỉ nhận số nguyên';
    end if;

    update public.items
    set name = v_name, unit = v_unit, allow_decimal = coalesce(p_allow_decimal, false), active = coalesce(p_active, true)
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- =========================================================
-- 3. Đơn giá không còn bắt buộc khi tạo / sửa PO (tạm bỏ, chờ khách xác nhận)
--    Có gửi unit_price thì vẫn lưu như cũ.
-- =========================================================
create or replace function public.po_insert_lines(p_po_id bigint, p_lines jsonb, p_keep_items bigint[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
  v_line_id bigint;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'PO phải có ít nhất một mặt hàng';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items
    where id = (v_line ->> 'item_id')::bigint and (active or id = any (p_keep_items));
    if not found then
      raise exception 'Mặt hàng không tồn tại hoặc đã ngừng sử dụng';
    end if;
    if exists (select 1 from public.po_lines where po_id = p_po_id and item_id = v_item.id) then
      raise exception 'Mặt hàng "%" bị nhập trùng', v_item.name;
    end if;
    v_qty := (v_line ->> 'quantity')::numeric;
    v_price := (v_line ->> 'unit_price')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Số lượng "%" phải lớn hơn 0', v_item.name;
    end if;
    if not v_item.allow_decimal and v_qty <> trunc(v_qty) then
      raise exception '"%" (đơn vị %) chỉ nhận số nguyên', v_item.name, v_item.unit;
    end if;
    if v_price < 0 then
      raise exception 'Đơn giá "%" không hợp lệ', v_item.name;
    end if;

    insert into public.po_lines (po_id, item_id, qty_ordered)
    values (p_po_id, v_item.id, v_qty)
    returning id into v_line_id;
    if v_price is not null then
      insert into public.po_line_prices (po_line_id, unit_price) values (v_line_id, v_price);
    end if;
  end loop;
end $$;

-- =========================================================
-- 4. create_po / update_po: sau khi lưu, ghi nhận mặt hàng vào danh sách hàng của NCC
-- =========================================================
create or replace function public.create_po(
  p_supplier_id bigint,
  p_expected_date date,
  p_note text,
  p_lines jsonb,
  p_replaces_po_id bigint default null,
  p_source_po_id bigint default null
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.purchase_orders;
  v_src public.purchase_orders;
  v_code text;
begin
  perform public.require_role('purchaser');

  if not exists (select 1 from public.suppliers where id = p_supplier_id and active) then
    raise exception 'Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch';
  end if;
  if p_expected_date is null then
    raise exception 'Vui lòng chọn ngày giao dự kiến';
  end if;
  if p_expected_date < public.today_vn() then
    raise exception 'Ngày giao dự kiến không được ở quá khứ';
  end if;
  if p_replaces_po_id is not null and p_source_po_id is not null then
    raise exception 'Không thể vừa thay thế vừa mua bù cho PO khác';
  end if;

  if p_replaces_po_id is not null then
    select * into v_old from public.purchase_orders where id = p_replaces_po_id for update;
    if not found or v_old.status <> 'cancelled' then
      raise exception 'Chỉ thay thế được PO đã hủy';
    end if;
    if v_old.replaced_by_po_id is not null then
      raise exception 'PO này đã có PO thay thế';
    end if;
  end if;

  if p_source_po_id is not null then
    select * into v_src from public.purchase_orders where id = p_source_po_id for update;
    if not found or v_src.status <> 'partially_received' then
      raise exception 'Chỉ tạo PO cho phần thiếu từ PO đang Nhận một phần';
    end if;
  end if;

  insert into public.purchase_orders (supplier_id, expected_date, note, created_by, status, source_po_id)
  values (
    p_supplier_id, p_expected_date, nullif(btrim(p_note), ''), auth.uid(),
    (case when public.require_po_approval() then 'pending_approval' else 'created' end)::public.po_status,
    p_source_po_id
  )
  returning id, code into v_id, v_code;

  perform public.po_insert_lines(v_id, p_lines);
  perform public.link_po_items(v_id);

  if p_replaces_po_id is not null then
    update public.purchase_orders set replaced_by_po_id = v_id where id = p_replaces_po_id;
  end if;
  if p_source_po_id is not null then
    update public.purchase_orders set status = 'closed_short' where id = p_source_po_id;
    perform public.log_po_event(p_source_po_id, 'close_short', 'Chuyển phần thiếu sang ' || v_code);
  end if;

  perform public.log_po_event(v_id, 'create', null);
  return v_id;
end $$;

create or replace function public.update_po(
  p_po_id bigint,
  p_supplier_id bigint,
  p_expected_date date,
  p_note text,
  p_lines jsonb,
  p_reason text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
  v_before jsonb;
  v_old_items bigint[];
begin
  perform public.require_role('purchaser');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Sửa PO phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status not in ('created', 'pending_approval', 'rejected')
     or exists (select 1 from public.receipts where po_id = p_po_id) then
    raise exception 'Chỉ sửa được PO chưa có phiếu nhận';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id and (active or id = v_po.supplier_id)) then
    raise exception 'Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch';
  end if;
  if p_expected_date is null then
    raise exception 'Vui lòng chọn ngày giao dự kiến';
  end if;
  if p_expected_date < public.today_vn() and p_expected_date <> v_po.expected_date then
    raise exception 'Ngày giao dự kiến không được ở quá khứ';
  end if;

  v_before := public.po_snapshot(p_po_id);
  select coalesce(array_agg(item_id), '{}') into v_old_items from public.po_lines where po_id = p_po_id;

  delete from public.po_line_prices where po_line_id in (select id from public.po_lines where po_id = p_po_id);
  delete from public.po_lines where po_id = p_po_id;
  perform public.po_insert_lines(p_po_id, p_lines, v_old_items);

  update public.purchase_orders
  set supplier_id = p_supplier_id,
      expected_date = p_expected_date,
      note = nullif(btrim(p_note), ''),
      version = version + 1,
      updated_at = now(),
      status = (case when public.require_po_approval() then 'pending_approval' else 'created' end)::public.po_status,
      approved_by = null,
      approved_at = null
  where id = p_po_id;

  perform public.link_po_items(p_po_id);

  perform public.log_po_event(p_po_id, 'update', p_reason,
    jsonb_build_object('before', v_before, 'after', public.po_snapshot(p_po_id)));
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
