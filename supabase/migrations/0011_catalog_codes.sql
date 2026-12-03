-- Cho nhập mã (MISA) khi thêm / sửa NCC và mặt hàng; NCC thêm địa chỉ, MST. Chạy SAU 0010, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

drop function if exists public.save_supplier(bigint, text, text, boolean);
drop function if exists public.save_item(bigint, text, text, boolean, boolean);

create function public.save_supplier(
  p_id bigint, p_name text, p_phone text, p_active boolean,
  p_code text default null, p_address text default null, p_tax_code text default null
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_name text := btrim(coalesce(p_name, ''));
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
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
  if v_code is not null and exists (
    select 1 from public.suppliers
    where lower(regexp_replace(btrim(code), '\s+', ' ', 'g')) = lower(regexp_replace(v_code, '\s+', ' ', 'g'))
      and id is distinct from p_id
  ) then
    raise exception 'Mã nhà cung cấp "%" đã tồn tại', v_code;
  end if;

  if p_id is null then
    insert into public.suppliers (name, phone, active, code, address, tax_code)
    values (v_name, nullif(btrim(p_phone), ''), coalesce(p_active, true), v_code,
            nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_tax_code, '')), ''))
    returning id into v_id;
  else
    update public.suppliers
    set name = v_name, phone = nullif(btrim(p_phone), ''), active = coalesce(p_active, true), code = v_code,
        address = nullif(btrim(coalesce(p_address, '')), ''), tax_code = nullif(btrim(coalesce(p_tax_code, '')), '')
    where id = p_id;
    if not found then
      raise exception 'Không tìm thấy nhà cung cấp';
    end if;
    v_id := p_id;
  end if;
  return v_id;
end $$;

create function public.save_item(
  p_id bigint, p_name text, p_unit text, p_allow_decimal boolean, p_active boolean,
  p_code text default null
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.items;
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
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
  if v_code is not null and exists (
    select 1 from public.items
    where lower(regexp_replace(btrim(code), '\s+', ' ', 'g')) = lower(regexp_replace(v_code, '\s+', ' ', 'g'))
      and id is distinct from p_id
  ) then
    raise exception 'Mã hàng "%" đã tồn tại', v_code;
  end if;

  if p_id is null then
    insert into public.items (name, unit, allow_decimal, active, code)
    values (v_name, v_unit, coalesce(p_allow_decimal, true), coalesce(p_active, true), v_code)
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
    set name = v_name, unit = v_unit, allow_decimal = coalesce(p_allow_decimal, true), active = coalesce(p_active, true), code = v_code
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
