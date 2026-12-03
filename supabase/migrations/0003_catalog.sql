-- Quản lý danh mục NCC và mặt hàng (admin). Chạy SAU 0002, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- Chống trùng tên (không phân biệt hoa thường). Nếu báo lỗi trùng, đổi tên các dòng trùng rồi chạy lại.
create unique index suppliers_name_uniq on public.suppliers (lower(btrim(name)));
create unique index items_name_uniq on public.items (lower(btrim(name)));

-- Thêm (p_id = null) hoặc sửa nhà cung cấp. active = false là ngừng giao dịch (không xóa để giữ lịch sử).
create function public.save_supplier(p_id bigint, p_name text, p_phone text, p_active boolean)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform public.require_role('admin');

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

-- Thêm hoặc sửa mặt hàng. Đã dùng trong PO thì không đổi đơn vị tính,
-- và không đổi sang "chỉ số nguyên" nếu đang có số lượng lẻ.
create function public.save_item(p_id bigint, p_name text, p_unit text, p_allow_decimal boolean, p_active boolean)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.items;
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := btrim(coalesce(p_unit, ''));
begin
  perform public.require_role('admin');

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

revoke execute on all functions in schema public from public, anon;
