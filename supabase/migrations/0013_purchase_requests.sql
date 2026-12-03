-- Đề xuất mua từ kho, và nhớ đơn vị / giá / thuế theo từng cặp NCC - mặt hàng. Chạy SAU 0012, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- =========================================================
-- 1. Nhớ ĐVT, đơn giá, thuế theo NCC + mặt hàng (lấy theo PO gần nhất); thuế theo dòng PO
-- =========================================================
alter table public.supplier_items
  add column unit text,
  add column unit_price numeric(14, 0) check (unit_price is null or unit_price >= 0),
  add column vat_rate numeric(5, 2) check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));

alter table public.po_line_prices
  add column vat_rate numeric(5, 2) check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100));

-- Gọi sau khi lưu PO (create_po / update_po): ghi nhận hàng của NCC và nhớ ĐVT / giá / thuế vừa dùng.
create or replace function public.link_po_items(p_po_id bigint)
returns void
language sql security definer set search_path = '' as $$
  insert into public.supplier_items (supplier_id, item_id, unit, unit_price, vat_rate)
  select o.supplier_id, l.item_id, l.unit, nullif(p.unit_price, 0), p.vat_rate
  from public.po_lines l
  join public.purchase_orders o on o.id = l.po_id
  left join public.po_line_prices p on p.po_line_id = l.id
  where l.po_id = p_po_id
  on conflict (supplier_id, item_id) do update
    set unit = excluded.unit,
        unit_price = coalesce(excluded.unit_price, public.supplier_items.unit_price),
        vat_rate = coalesce(excluded.vat_rate, public.supplier_items.vat_rate)
$$;

-- =========================================================
-- 2. Đề xuất mua: bảng, mã, hàm ghi
-- =========================================================
create table public.purchase_requests (
  id bigint generated always as identity primary key,
  code text not null unique,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  note text
);

-- status: open = chờ thu mua; ordered = đã lên PO; rejected = thu mua từ chối; cancelled = kho hủy.
create table public.purchase_request_lines (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.purchase_requests (id),
  item_id bigint references public.items (id),
  item_name text not null check (btrim(item_name) <> ''),
  unit text,
  quantity numeric(12, 3) not null check (quantity > 0),
  urgent boolean not null default false,
  note text,
  status text not null default 'open' check (status in ('open', 'ordered', 'rejected', 'cancelled')),
  po_id bigint references public.purchase_orders (id),
  reject_reason text,
  handled_by uuid references public.profiles (id),
  handled_at timestamptz
);
create index on public.purchase_request_lines (request_id);
create index on public.purchase_request_lines (status);
create index on public.purchase_request_lines (po_id);

create table public.request_code_counters (
  day date primary key,
  last_no int not null
);

alter table public.purchase_requests enable row level security;
alter table public.purchase_request_lines enable row level security;
alter table public.request_code_counters enable row level security;
revoke all on public.purchase_requests, public.purchase_request_lines, public.request_code_counters from anon, authenticated;

-- Mã DX_yymmdd_xxxx, số thứ tự bắt đầu lại từ 0001 mỗi ngày.
create function public.next_request_code()
returns text
language plpgsql security definer set search_path = '' as $$
declare
  d date := public.today_vn();
  n int;
begin
  insert into public.request_code_counters (day, last_no) values (d, 1)
  on conflict (day) do update set last_no = public.request_code_counters.last_no + 1
  returning last_no into n;
  return 'DX_' || to_char(d, 'YYMMDD') || '_' || lpad(n::text, 4, '0');
end $$;

-- Mọi người dùng có vai trò đều xem được; khách chưa đăng nhập và tài khoản chưa cấp quyền thì không.
-- View chạy bằng quyền chủ sở hữu để kho thấy trạng thái PO dù không đọc được PO đó; không có giá.
-- Dòng đã lên PO nhưng PO bị hủy, hoặc mặt hàng đã bị gỡ khỏi PO, tính lại là "open".
create view public.purchase_request_board as
select
  rl.id,
  rl.request_id,
  r.code as request_code,
  r.created_at,
  r.created_by,
  pr.full_name as requester,
  rl.item_id,
  rl.item_name,
  rl.unit,
  rl.quantity,
  rl.urgent,
  rl.note,
  case when rl.status = 'ordered' and (o.id is null or o.status = 'cancelled' or l.id is null) then 'open' else rl.status end as status,
  rl.reject_reason,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.id end as po_id,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.code end as po_code,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.status::text end as po_status,
  case when rl.status = 'ordered' and l.id is not null then l.qty_ordered end as po_qty,
  case when rl.status = 'ordered' and l.id is not null then coalesce(rc.ok, 0) end as po_qty_ok
from public.purchase_request_lines rl
join public.purchase_requests r on r.id = rl.request_id
left join public.profiles pr on pr.id = r.created_by
left join public.purchase_orders o on o.id = rl.po_id
left join public.po_lines l on l.po_id = rl.po_id and l.item_id = rl.item_id
left join (
  select po_line_id, sum(qty_ok) as ok from public.receipt_lines group by po_line_id
) rc on rc.po_line_id = l.id
where public.my_role() is not null;

revoke all on public.purchase_request_board from anon, authenticated;
grant select on public.purchase_request_board to authenticated;

-- Kho gửi một phiếu đề xuất. Mỗi dòng: item_id (tùy chọn), item_name, unit, quantity, urgent, note.
-- Không chọn từ danh mục thì giữ nguyên tên kho gõ; nếu trùng tên với mặt hàng có sẵn thì tự gắn vào.
create function public.create_purchase_request(p_note text, p_lines jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_line jsonb;
  v_item_id bigint;
  v_name text;
  v_unit text;
  v_qty numeric;
begin
  perform public.require_role('receiver');

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu đề xuất phải có ít nhất một mặt hàng';
  end if;

  insert into public.purchase_requests (code, created_by, note)
  values (public.next_request_code(), auth.uid(), nullif(btrim(p_note), ''))
  returning id into v_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_item_id := nullif(v_line ->> 'item_id', '')::bigint;
    v_name := btrim(coalesce(v_line ->> 'item_name', ''));
    v_unit := nullif(btrim(coalesce(v_line ->> 'unit', '')), '');
    v_qty := (v_line ->> 'quantity')::numeric;

    if v_item_id is not null then
      select name, coalesce(v_unit, unit) into v_name, v_unit from public.items where id = v_item_id and active;
      if not found then
        raise exception 'Mặt hàng không tồn tại hoặc đã ngừng sử dụng';
      end if;
    else
      if v_name = '' then
        raise exception 'Vui lòng nhập tên mặt hàng cho tất cả các dòng';
      end if;
      select id into v_item_id from public.items where active and lower(btrim(name)) = lower(v_name) limit 1;
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Số lượng "%" phải lớn hơn 0', v_name;
    end if;

    insert into public.purchase_request_lines (request_id, item_id, item_name, unit, quantity, urgent, note)
    values (v_id, v_item_id, v_name, v_unit, v_qty, coalesce((v_line ->> 'urgent')::boolean, false), nullif(btrim(coalesce(v_line ->> 'note', '')), ''));
  end loop;

  return v_id;
end $$;

-- Kho hủy dòng đề xuất khi nhập nhầm, chỉ khi thu mua chưa xử lý.
create function public.cancel_request_line(p_line_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  perform public.require_role('receiver');
  select status into v_status from public.purchase_request_board where id = p_line_id;
  if not found then
    raise exception 'Không tìm thấy dòng đề xuất';
  end if;
  if v_status <> 'open' then
    raise exception 'Thu mua đã xử lý dòng này, không hủy được';
  end if;
  update public.purchase_request_lines set status = 'cancelled', handled_by = auth.uid(), handled_at = now() where id = p_line_id;
end $$;

-- Thu mua từ chối dòng không mua (bắt buộc ghi lý do để kho biết).
create function public.reject_request_line(p_line_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  perform public.require_role('purchaser', 'admin');
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Từ chối phải ghi lý do';
  end if;
  select status into v_status from public.purchase_request_board where id = p_line_id;
  if not found then
    raise exception 'Không tìm thấy dòng đề xuất';
  end if;
  if v_status <> 'open' then
    raise exception 'Dòng này đã được xử lý';
  end if;
  update public.purchase_request_lines
  set status = 'rejected', reject_reason = btrim(p_reason), handled_by = auth.uid(), handled_at = now()
  where id = p_line_id;
end $$;

-- Thu mua gắn dòng kho gõ tay vào mặt hàng trong danh mục (để gom theo NCC).
create function public.set_request_line_item(p_line_id bigint, p_item_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  perform public.require_role('purchaser', 'admin');
  select status into v_status from public.purchase_request_board where id = p_line_id;
  if not found then
    raise exception 'Không tìm thấy dòng đề xuất';
  end if;
  if v_status <> 'open' then
    raise exception 'Dòng này đã được xử lý';
  end if;
  if not exists (select 1 from public.items where id = p_item_id) then
    raise exception 'Không tìm thấy mặt hàng';
  end if;
  update public.purchase_request_lines set item_id = p_item_id where id = p_line_id;
end $$;

-- =========================================================
-- 3. Dòng PO: lưu thuế, và nếu dòng xuất phát từ đề xuất của kho thì đánh dấu "đã lên PO"
--    Dòng JSON nhận thêm vat_rate (tùy chọn) và request_line_ids (mảng, tùy chọn; nhiều dòng đề xuất cùng mặt hàng gộp lại).
-- =========================================================
create or replace function public.po_insert_lines(p_po_id bigint, p_lines jsonb, p_keep_items bigint[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
  v_vat numeric;
  v_unit text;
  v_line_id bigint;
  v_req_id bigint;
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
    v_vat := nullif(btrim(coalesce(v_line ->> 'vat_rate', '')), '')::numeric;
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
    if v_vat is not null and (v_vat < 0 or v_vat > 100) then
      raise exception 'Thuế "%" không hợp lệ', v_item.name;
    end if;

    insert into public.po_lines (po_id, item_id, qty_ordered, unit)
    values (p_po_id, v_item.id, v_qty, v_unit)
    returning id into v_line_id;
    if v_price is not null then
      insert into public.po_line_prices (po_line_id, unit_price, vat_rate) values (v_line_id, v_price, v_vat);
    end if;
    update public.items set unit = v_unit where id = v_item.id and unit is null;

    if jsonb_typeof(v_line -> 'request_line_ids') = 'array' then
      for v_req_id in select value::bigint from jsonb_array_elements_text(v_line -> 'request_line_ids') loop
        update public.purchase_request_lines rl
        set status = 'ordered', po_id = p_po_id, item_id = v_item.id, handled_by = auth.uid(), handled_at = now()
        where rl.id = v_req_id
          and (
            rl.status = 'open'
            or (rl.status = 'ordered' and not exists (
              select 1 from public.purchase_orders o
              join public.po_lines l on l.po_id = o.id and l.item_id = rl.item_id
              where o.id = rl.po_id and o.status <> 'cancelled'
            ))
          );
        if not found then
          raise exception 'Dòng đề xuất "%" đã được xử lý, tải lại danh sách', v_item.name;
        end if;
      end loop;
    end if;
  end loop;
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
revoke execute on function public.next_request_code() from authenticated;
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
