-- Đơn vị tính nhập khi lên PO (mỗi dòng PO có đơn vị riêng); đơn vị trên mặt hàng không còn bắt buộc. Chạy SAU 0007, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- =========================================================
-- 1. Mặt hàng: đơn vị tính tùy chọn, mặc định cho phép số lẻ
-- =========================================================
alter table public.items alter column unit drop not null;
alter table public.items drop constraint if exists items_unit_check;
alter table public.items add constraint items_unit_check check (unit is null or btrim(unit) <> '');
alter table public.items alter column allow_decimal set default true;

-- =========================================================
-- 2. Dòng PO: đơn vị tính của chính dòng đó
-- =========================================================
alter table public.po_lines add column unit text;
update public.po_lines l set unit = i.unit from public.items i where i.id = l.item_id and l.unit is null;
alter table public.po_lines alter column unit set not null;
alter table public.po_lines add constraint po_lines_unit_check check (btrim(unit) <> '');

-- Tiến độ từng dòng và dữ liệu cho kho lấy đơn vị từ dòng PO
create or replace view public.po_line_progress with (security_invoker = true) as
select
  l.id as po_line_id,
  l.po_id,
  l.item_id,
  i.name as item_name,
  l.unit,
  i.allow_decimal,
  l.qty_ordered,
  coalesce(r.actual, 0) as qty_actual_total,
  coalesce(r.ok, 0) as qty_ok_total,
  greatest(l.qty_ordered - coalesce(r.ok, 0), 0) as qty_short,
  greatest(coalesce(r.actual, 0) - l.qty_ordered, 0) as qty_over,
  coalesce(r.actual, 0) - coalesce(r.ok, 0) as qty_defect
from public.po_lines l
join public.items i on i.id = l.item_id
left join (
  select po_line_id, sum(qty_actual) as actual, sum(qty_ok) as ok
  from public.receipt_lines
  group by po_line_id
) r on r.po_line_id = l.id;

create or replace function public.get_po_for_receiving(p_token uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
  v_supplier text;
begin
  perform public.require_role('admin', 'purchaser', 'receiver');

  select * into v_po from public.purchase_orders where qr_token = p_token;
  if not found then
    return null;
  end if;
  select name into v_supplier from public.suppliers where id = v_po.supplier_id;

  return jsonb_build_object(
    'id', v_po.id,
    'code', v_po.code,
    'status', v_po.status,
    'version', v_po.version,
    'expected_date', v_po.expected_date,
    'note', v_po.note,
    'cancel_reason', v_po.cancel_reason,
    'supplier_name', v_supplier,
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'po_line_id', l.id,
        'item_name', i.name,
        'unit', l.unit,
        'allow_decimal', i.allow_decimal,
        'qty_ordered', l.qty_ordered,
        'qty_actual_total', coalesce(r.actual, 0),
        'qty_ok_total', coalesce(r.ok, 0)
      ) order by l.id), '[]'::jsonb)
      from public.po_lines l
      join public.items i on i.id = l.item_id
      left join (
        select po_line_id, sum(qty_actual) as actual, sum(qty_ok) as ok
        from public.receipt_lines
        group by po_line_id
      ) r on r.po_line_id = l.id
      where l.po_id = v_po.id
    )
  );
end $$;

-- =========================================================
-- 3. Thêm dòng PO: nhận unit từ form; mặt hàng chưa có đơn vị thì học theo lần đầu
-- =========================================================
create or replace function public.po_insert_lines(p_po_id bigint, p_lines jsonb, p_keep_items bigint[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
  v_unit text;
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
    v_unit := coalesce(nullif(btrim(v_line ->> 'unit'), ''), v_item.unit);
    if v_unit is null then
      raise exception 'Vui lòng nhập đơn vị tính cho "%"', v_item.name;
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Số lượng "%" phải lớn hơn 0', v_item.name;
    end if;
    if not v_item.allow_decimal and v_qty <> trunc(v_qty) then
      raise exception '"%" (đơn vị %) chỉ nhận số nguyên', v_item.name, v_unit;
    end if;
    if v_price < 0 then
      raise exception 'Đơn giá "%" không hợp lệ', v_item.name;
    end if;

    insert into public.po_lines (po_id, item_id, qty_ordered, unit)
    values (p_po_id, v_item.id, v_qty, v_unit)
    returning id into v_line_id;
    if v_price is not null then
      insert into public.po_line_prices (po_line_id, unit_price) values (v_line_id, v_price);
    end if;
    update public.items set unit = v_unit where id = v_item.id and unit is null;
  end loop;
end $$;

-- =========================================================
-- 4. Lưu mặt hàng: đơn vị tính tùy chọn (đơn vị nằm ở dòng PO nên đổi lúc nào cũng được)
-- =========================================================
create or replace function public.save_item(p_id bigint, p_name text, p_unit text, p_allow_decimal boolean, p_active boolean)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.items;
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
begin
  perform public.require_role('admin', 'purchaser');

  if v_name = '' then
    raise exception 'Vui lòng nhập tên mặt hàng';
  end if;
  if exists (
    select 1 from public.items
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_id
  ) then
    raise exception 'Tên mặt hàng "%" đã tồn tại', v_name;
  end if;

  if p_id is null then
    insert into public.items (name, unit, allow_decimal, active)
    values (v_name, v_unit, coalesce(p_allow_decimal, true), coalesce(p_active, true))
    returning id into v_id;
  else
    select * into v_old from public.items where id = p_id for update;
    if not found then
      raise exception 'Không tìm thấy mặt hàng';
    end if;
    if v_old.allow_decimal and not coalesce(p_allow_decimal, true) and (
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
    set name = v_name, unit = v_unit, allow_decimal = coalesce(p_allow_decimal, true), active = coalesce(p_active, true)
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
