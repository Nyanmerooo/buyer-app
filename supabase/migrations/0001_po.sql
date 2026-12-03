-- Giai đoạn 1: danh mục, PO, nhận hàng. Theo docs/nghiep_vu.md.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run (chạy 1 lần trên database trống).

-- =========================================================
-- 1. KIỂU DỮ LIỆU & BẢNG
-- =========================================================
create type public.app_role as enum ('admin', 'purchaser', 'receiver');
create type public.po_status as enum (
  'created', 'partially_received', 'completed', 'cancelled', 'closed_short'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role,                       -- null = chưa được cấp quyền
  active boolean not null default true,       -- false = đã nghỉ, mất quyền ngay
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  phone text,
  active boolean not null default true
);

create table public.items (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  unit text not null check (btrim(unit) <> ''),
  allow_decimal boolean not null default false,  -- true cho hàng cân (kg)
  active boolean not null default true
);

create sequence public.po_code_seq;

create table public.purchase_orders (
  id bigint generated always as identity primary key,
  code text not null unique default 'PO-' || lpad(nextval('public.po_code_seq')::text, 5, '0'),
  supplier_id bigint not null references public.suppliers (id),
  expected_date date not null,
  note text,
  status public.po_status not null default 'created',
  qr_token uuid not null unique default gen_random_uuid(),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  cancel_reason text,
  replaced_by_po_id bigint references public.purchase_orders (id),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create index on public.purchase_orders (status, expected_date);
create index on public.purchase_orders (supplier_id);

create table public.po_lines (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders (id),
  item_id bigint not null references public.items (id),
  qty_ordered numeric(12, 3) not null check (qty_ordered > 0),
  unique (po_id, item_id)
);

-- Giá tách bảng riêng để kho không đọc được.
create table public.po_line_prices (
  po_line_id bigint primary key references public.po_lines (id),
  unit_price numeric(14, 0) not null check (unit_price >= 0)
);

create table public.receipts (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders (id),
  received_by uuid not null references public.profiles (id),
  received_at timestamptz not null default now(),
  note text,
  client_request_id uuid not null unique
);
create index on public.receipts (po_id);

create table public.receipt_lines (
  id bigint generated always as identity primary key,
  receipt_id bigint not null references public.receipts (id),
  po_line_id bigint not null references public.po_lines (id),
  qty_actual numeric(12, 3) not null check (qty_actual >= 0),
  qty_ok numeric(12, 3) not null check (qty_ok >= 0),
  note text,
  check (qty_ok <= qty_actual),
  unique (receipt_id, po_line_id)
);
create index on public.receipt_lines (po_line_id);

create table public.po_events (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders (id),
  actor_id uuid not null references public.profiles (id),
  action text not null check (action in ('create', 'cancel', 'receive', 'close_short')),
  comment text,
  created_at timestamptz not null default now()
);
create index on public.po_events (po_id);

-- Nhật ký chỉ ghi thêm, chặn sửa/xóa ở mức database.
create function public.prevent_change() returns trigger
language plpgsql as $$
begin
  raise exception 'Nhật ký chỉ được ghi thêm, không được sửa hoặc xóa';
end $$;

create trigger po_events_no_update_delete
  before update or delete on public.po_events
  for each row execute function public.prevent_change();
create trigger po_events_no_truncate
  before truncate on public.po_events
  for each statement execute function public.prevent_change();

-- Tự tạo hồ sơ khi có tài khoản mới (vai trò để trống, admin gán sau).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================
-- 2. HÀM TRỢ GIÚP
-- =========================================================
-- Vai trò của người đang đăng nhập; tài khoản bị khóa (active = false) coi như không có vai trò.
create function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create function public.require_role(variadic p_roles public.app_role[]) returns void
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or public.my_role() is null or not (public.my_role() = any (p_roles)) then
    raise exception 'Bạn không có quyền thực hiện thao tác này' using errcode = '42501';
  end if;
end $$;

-- Kho chỉ thấy PO đang chờ nhận; PO khác kho tra qua RPC theo mã QR.
create function public.can_see_po(p_status public.po_status) returns boolean
language sql stable set search_path = '' as $$
  select case public.my_role()
    when 'admin' then true
    when 'purchaser' then true
    when 'receiver' then p_status in ('created', 'partially_received')
    else false
  end
$$;

create function public.today_vn() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date
$$;

create function public.log_po_event(p_po_id bigint, p_action text, p_comment text)
returns void
language sql security definer set search_path = '' as $$
  insert into public.po_events (po_id, actor_id, action, comment)
  values (p_po_id, auth.uid(), p_action, nullif(btrim(p_comment), ''))
$$;

-- =========================================================
-- 3. VIEW (tuân theo RLS của người xem)
-- =========================================================
-- Tiến độ từng dòng PO. Không có giá.
create view public.po_line_progress with (security_invoker = true) as
select
  l.id as po_line_id,
  l.po_id,
  l.item_id,
  i.name as item_name,
  i.unit,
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

-- Tổng quan PO + các cờ cho báo cáo admin (thiếu, thừa, lỗi, quá hạn).
create view public.po_overview with (security_invoker = true) as
select
  o.id,
  o.code,
  o.status,
  o.supplier_id,
  s.name as supplier_name,
  o.expected_date,
  o.created_at,
  o.created_by,
  o.status in ('partially_received', 'closed_short') as is_short,
  coalesce(p.has_over, false) as has_over,
  coalesce(p.has_defect, false) as has_defect,
  (o.status in ('created', 'partially_received') and o.expected_date < public.today_vn()) as is_overdue
from public.purchase_orders o
join public.suppliers s on s.id = o.supplier_id
left join (
  select po_id, bool_or(qty_over > 0) as has_over, bool_or(qty_defect > 0) as has_defect
  from public.po_line_progress
  group by po_id
) p on p.po_id = o.id;

-- =========================================================
-- 4. RLS: client CHỈ được đọc; mọi thao tác ghi đi qua RPC
-- =========================================================
alter table public.profiles enable row level security;
alter table public.suppliers enable row level security;
alter table public.items enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.po_lines enable row level security;
alter table public.po_line_prices enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_lines enable row level security;
alter table public.po_events enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() is not null);

create policy suppliers_select on public.suppliers for select to authenticated
  using (public.my_role() is not null);

create policy items_select on public.items for select to authenticated
  using (public.my_role() is not null);

create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using (public.can_see_po(status));

create policy po_lines_select on public.po_lines for select to authenticated
  using (exists (select 1 from public.purchase_orders o where o.id = po_lines.po_id));

create policy po_line_prices_select on public.po_line_prices for select to authenticated
  using (
    public.my_role() in ('admin', 'purchaser')
    and exists (select 1 from public.po_lines l where l.id = po_line_prices.po_line_id)
  );

create policy receipts_select on public.receipts for select to authenticated
  using (exists (select 1 from public.purchase_orders o where o.id = receipts.po_id));

create policy receipt_lines_select on public.receipt_lines for select to authenticated
  using (exists (select 1 from public.receipts r where r.id = receipt_lines.receipt_id));

create policy po_events_select on public.po_events for select to authenticated
  using (exists (select 1 from public.purchase_orders o where o.id = po_events.po_id));

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke select on all tables in schema public from anon;

-- =========================================================
-- 5. RPC NGHIỆP VỤ (security definer => tự kiểm tra vai trò ở đầu hàm)
-- =========================================================

-- Tạo PO. p_lines = [{"item_id":1,"quantity":2.5,"unit_price":85000}, ...]
-- p_replaces_po_id: PO đã hủy mà PO mới này thay thế (tùy chọn).
create function public.create_po(
  p_supplier_id bigint,
  p_expected_date date,
  p_note text,
  p_lines jsonb,
  p_replaces_po_id bigint default null
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.purchase_orders;
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
  v_line_id bigint;
begin
  perform public.require_role('admin', 'purchaser');

  if not exists (select 1 from public.suppliers where id = p_supplier_id and active) then
    raise exception 'Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch';
  end if;
  if p_expected_date is null then
    raise exception 'Vui lòng chọn ngày giao dự kiến';
  end if;
  if p_expected_date < public.today_vn() then
    raise exception 'Ngày giao dự kiến không được ở quá khứ';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'PO phải có ít nhất một mặt hàng';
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

  insert into public.purchase_orders (supplier_id, expected_date, note, created_by)
  values (p_supplier_id, p_expected_date, nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items where id = (v_line ->> 'item_id')::bigint and active;
    if not found then
      raise exception 'Mặt hàng không tồn tại hoặc đã ngừng sử dụng';
    end if;
    if exists (select 1 from public.po_lines where po_id = v_id and item_id = v_item.id) then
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
    if v_price is null or v_price < 0 then
      raise exception 'Đơn giá "%" không hợp lệ', v_item.name;
    end if;

    insert into public.po_lines (po_id, item_id, qty_ordered)
    values (v_id, v_item.id, v_qty)
    returning id into v_line_id;
    insert into public.po_line_prices (po_line_id, unit_price) values (v_line_id, v_price);
  end loop;

  if p_replaces_po_id is not null then
    update public.purchase_orders set replaced_by_po_id = v_id where id = p_replaces_po_id;
  end if;

  perform public.log_po_event(v_id, 'create', null);
  return v_id;
end $$;

-- Hủy PO: chỉ khi còn Chờ giao (chưa có phiếu nhận). Bắt buộc ghi lý do.
create function public.cancel_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('admin', 'purchaser');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Hủy PO phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'created' or exists (select 1 from public.receipts where po_id = p_po_id) then
    raise exception 'Chỉ hủy được PO đang Chờ giao (chưa có phiếu nhận)';
  end if;

  update public.purchase_orders
  set status = 'cancelled', cancel_reason = btrim(p_reason)
  where id = p_po_id;
  perform public.log_po_event(p_po_id, 'cancel', p_reason);
end $$;

-- Admin đóng PO còn thiếu hàng. Bắt buộc ghi lý do.
create function public.close_short_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('admin');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Đóng thiếu phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'partially_received' then
    raise exception 'Chỉ đóng thiếu được PO đang ở trạng thái Nhận một phần';
  end if;

  update public.purchase_orders set status = 'closed_short' where id = p_po_id;
  perform public.log_po_event(p_po_id, 'close_short', p_reason);
end $$;

-- Kho nhận hàng. Toàn bộ trong 1 transaction (lỗi ở bất kỳ dòng nào => không ghi gì).
-- p_lines = [{"po_line_id":1,"qty_actual":10,"qty_ok":9,"note":"..."}, ...]
-- Gửi lại cùng p_client_request_id thì trả về phiếu cũ, không tạo phiếu mới.
create function public.receive_po(
  p_po_id bigint,
  p_lines jsonb,
  p_note text,
  p_client_request_id uuid
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
  v_receipt_id bigint;
  v_line jsonb;
  v_ol record;
  v_actual numeric;
  v_ok numeric;
  v_seen bigint[] := '{}';
  v_has_qty boolean := false;
  v_complete boolean;
begin
  perform public.require_role('receiver');

  if p_client_request_id is null then
    raise exception 'Thiếu mã yêu cầu';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;

  select id into v_receipt_id from public.receipts
  where client_request_id = p_client_request_id and po_id = p_po_id;
  if found then
    return v_receipt_id;
  end if;

  if v_po.status = 'cancelled' then
    raise exception 'PO đã hủy, không nhận hàng';
  end if;
  if v_po.status not in ('created', 'partially_received') then
    raise exception 'PO đã kết thúc, không nhận thêm';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Chưa nhập số lượng nhận';
  end if;

  insert into public.receipts (po_id, received_by, note, client_request_id)
  values (p_po_id, auth.uid(), nullif(btrim(p_note), ''), p_client_request_id)
  returning id into v_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select l.id, i.name, i.allow_decimal into v_ol
    from public.po_lines l
    join public.items i on i.id = l.item_id
    where l.id = (v_line ->> 'po_line_id')::bigint and l.po_id = p_po_id;
    if not found then
      raise exception 'Dòng hàng không thuộc PO này';
    end if;
    if v_ol.id = any (v_seen) then
      raise exception 'Mặt hàng "%" bị nhập trùng', v_ol.name;
    end if;
    v_seen := v_seen || v_ol.id;

    v_actual := (v_line ->> 'qty_actual')::numeric;
    v_ok := (v_line ->> 'qty_ok')::numeric;
    if v_actual is null or v_actual < 0 or v_ok is null or v_ok < 0 then
      raise exception 'Số lượng "%" không hợp lệ', v_ol.name;
    end if;
    if v_ok > v_actual then
      raise exception 'Số lượng đạt của "%" không được lớn hơn số thực tế', v_ol.name;
    end if;
    if not v_ol.allow_decimal and (v_actual <> trunc(v_actual) or v_ok <> trunc(v_ok)) then
      raise exception '"%" chỉ nhận số nguyên', v_ol.name;
    end if;
    if v_actual > 0 then
      v_has_qty := true;
    end if;

    insert into public.receipt_lines (receipt_id, po_line_id, qty_actual, qty_ok, note)
    values (v_receipt_id, v_ol.id, v_actual, v_ok, nullif(btrim(v_line ->> 'note'), ''));
  end loop;

  if not v_has_qty then
    raise exception 'Chưa nhập số lượng nhận cho mặt hàng nào';
  end if;

  -- "Đủ" = mọi dòng có tổng số lượng đạt >= số đặt (giao thừa vẫn là đủ).
  select not exists (
    select 1 from public.po_lines l
    where l.po_id = p_po_id
      and l.qty_ordered > coalesce(
        (select sum(rl.qty_ok) from public.receipt_lines rl where rl.po_line_id = l.id), 0)
  ) into v_complete;

  update public.purchase_orders
  set status = (case when v_complete then 'completed' else 'partially_received' end)::public.po_status
  where id = p_po_id;

  perform public.log_po_event(p_po_id, 'receive', p_note);
  return v_receipt_id;
end $$;

-- Kho quét QR: trả về PO (kể cả đã hủy / đã xong) và tiến độ từng dòng. Không có giá.
create function public.get_po_for_receiving(p_token uuid)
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
    'expected_date', v_po.expected_date,
    'note', v_po.note,
    'cancel_reason', v_po.cancel_reason,
    'supplier_name', v_supplier,
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'po_line_id', l.id,
        'item_name', i.name,
        'unit', i.unit,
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

-- Kho tra cứu PO đang chờ nhận khi NCC quên QR.
create function public.search_pos_for_receiving(
  p_supplier_id bigint default null,
  p_date date default null,
  p_code text default null
)
returns table (
  id bigint,
  code text,
  qr_token uuid,
  status public.po_status,
  expected_date date,
  supplier_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('admin', 'purchaser', 'receiver');

  return query
  select o.id, o.code, o.qr_token, o.status, o.expected_date, s.name
  from public.purchase_orders o
  join public.suppliers s on s.id = o.supplier_id
  where o.status in ('created', 'partially_received')
    and (p_supplier_id is null or o.supplier_id = p_supplier_id)
    and (p_date is null or o.expected_date = p_date)
    and (coalesce(btrim(p_code), '') = '' or o.code ilike '%' || btrim(p_code) || '%')
  order by o.expected_date, o.id
  limit 100;
end $$;

-- Chỉ người đã đăng nhập mới gọi được hàm (anon key công khai => chặn anon).
revoke execute on all functions in schema public from public, anon;
-- Hàm nội bộ, không cho gọi trực tiếp qua API.
revoke execute on function public.log_po_event(bigint, text, text) from authenticated;
