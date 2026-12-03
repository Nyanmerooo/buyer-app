-- Sample quản lý thu mua: dán toàn bộ file này vào Supabase > SQL Editor > Run (chạy 1 lần).

-- =========================================================
-- 1. KIỂU DỮ LIỆU & BẢNG
-- =========================================================
create type public.app_role as enum ('admin', 'purchaser', 'approver', 'receiver');
create type public.order_status as enum ('draft', 'pending', 'approved', 'rejected', 'receiving', 'done');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role,            -- null = chưa được cấp quyền
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id bigint generated always as identity primary key,
  name text not null,
  phone text
);

create table public.items (
  id bigint generated always as identity primary key,
  name text not null,
  unit text not null,
  allow_decimal boolean not null default false
);

create sequence public.order_code_seq;

create table public.orders (
  id bigint generated always as identity primary key,
  code text not null unique default 'PO-' || lpad(nextval('public.order_code_seq')::text, 4, '0'),
  title text not null,
  supplier_id bigint not null references public.suppliers (id),
  status public.order_status not null default 'draft',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.order_lines (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  item_id bigint not null references public.items (id),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price numeric(14, 0) not null check (unit_price >= 0)
);
create index on public.order_lines (order_id);

create table public.approval_logs (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id),
  actor_id uuid not null references public.profiles (id),
  action text not null check (action in ('submit', 'approve', 'reject')),
  comment text,
  created_at timestamptz not null default now()
);
create index on public.approval_logs (order_id);

create table public.receipts (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id),
  received_by uuid not null references public.profiles (id),
  received_at timestamptz not null default now(),
  note text,
  photo_path text
);
create index on public.receipts (order_id);

create table public.receipt_lines (
  id bigint generated always as identity primary key,
  receipt_id bigint not null references public.receipts (id) on delete cascade,
  order_line_id bigint not null references public.order_lines (id),
  quantity_received numeric(12, 3) not null check (quantity_received >= 0)
);
create index on public.receipt_lines (order_line_id);

-- Nhật ký duyệt: chặn sửa/xóa ở mức database (kể cả tài khoản quản trị Supabase).
create function public.prevent_change() returns trigger
language plpgsql as $$
begin
  raise exception 'Nhật ký duyệt chỉ được ghi thêm, không được sửa hoặc xóa';
end $$;

create trigger approval_logs_no_update_delete
  before update or delete on public.approval_logs
  for each row execute function public.prevent_change();
create trigger approval_logs_no_truncate
  before truncate on public.approval_logs
  for each statement execute function public.prevent_change();

-- Bảng so sánh số đặt / số đã nhận (tuân theo RLS của người xem).
create view public.order_line_progress with (security_invoker = true) as
select
  ol.id as order_line_id,
  ol.order_id,
  i.name as item_name,
  i.unit,
  i.allow_decimal,
  ol.quantity as quantity_ordered,
  ol.unit_price,
  coalesce(r.received, 0) as quantity_received,
  coalesce(r.received, 0) - ol.quantity as difference
from public.order_lines ol
join public.items i on i.id = ol.item_id
left join (
  select order_line_id, sum(quantity_received) as received
  from public.receipt_lines
  group by order_line_id
) r on r.order_line_id = ol.id;

-- Tự tạo profile khi có tài khoản mới (vai trò để trống, admin gán sau).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================
-- 2. HÀM KIỂM TRA VAI TRÒ
-- =========================================================
create function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.require_role(variadic p_roles public.app_role[]) returns void
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or public.my_role() is null or not (public.my_role() = any (p_roles)) then
    raise exception 'Bạn không có quyền thực hiện thao tác này' using errcode = '42501';
  end if;
end $$;

-- Ai được xem đơn ở trạng thái nào.
create function public.can_see_order(p_status public.order_status) returns boolean
language sql stable set search_path = '' as $$
  select case public.my_role()
    when 'admin' then true
    when 'purchaser' then true
    when 'approver' then p_status <> 'draft'
    when 'receiver' then p_status in ('approved', 'receiving', 'done')
    else false
  end
$$;

-- =========================================================
-- 3. RLS: bật cho mọi bảng, client CHỈ được đọc; mọi thao tác ghi đi qua RPC
-- =========================================================
alter table public.profiles enable row level security;
alter table public.suppliers enable row level security;
alter table public.items enable row level security;
alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.approval_logs enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_lines enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() is not null);

create policy suppliers_select on public.suppliers for select to authenticated
  using (public.my_role() is not null);

create policy items_select on public.items for select to authenticated
  using (public.my_role() is not null);

create policy orders_select on public.orders for select to authenticated
  using (public.can_see_order(status));

create policy order_lines_select on public.order_lines for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_lines.order_id));

create policy approval_logs_select on public.approval_logs for select to authenticated
  using (exists (select 1 from public.orders o where o.id = approval_logs.order_id));

create policy receipts_select on public.receipts for select to authenticated
  using (exists (select 1 from public.orders o where o.id = receipts.order_id));

create policy receipt_lines_select on public.receipt_lines for select to authenticated
  using (exists (select 1 from public.receipts r where r.id = receipt_lines.receipt_id));

-- Lớp bảo vệ thứ hai: thu hồi luôn quyền ghi trực tiếp.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke select on all tables in schema public from anon;

-- =========================================================
-- 4. RPC NGHIỆP VỤ (security definer => tự kiểm tra vai trò ở đầu hàm)
-- =========================================================

-- Thu mua tạo đơn nháp. p_lines = [{"item_id":1,"quantity":2.5,"unit_price":85000}, ...]
create function public.create_order(p_supplier_id bigint, p_title text, p_lines jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_order_id bigint;
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
begin
  perform public.require_role('admin', 'purchaser');

  if coalesce(trim(p_title), '') = '' then
    raise exception 'Vui lòng nhập nội dung đơn';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Nhà cung cấp không tồn tại';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Đơn phải có ít nhất một mặt hàng';
  end if;

  insert into public.orders (title, supplier_id, created_by)
  values (trim(p_title), p_supplier_id, auth.uid())
  returning id into v_order_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items where id = (v_line ->> 'item_id')::bigint;
    if not found then
      raise exception 'Mặt hàng không tồn tại';
    end if;
    v_qty := (v_line ->> 'quantity')::numeric;
    v_price := (v_line ->> 'unit_price')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Số lượng "%" phải lớn hơn 0', v_item.name;
    end if;
    if not v_item.allow_decimal and v_qty <> trunc(v_qty) then
      raise exception '"%" chỉ nhận số nguyên', v_item.name;
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'Đơn giá "%" không hợp lệ', v_item.name;
    end if;
    insert into public.order_lines (order_id, item_id, quantity, unit_price)
    values (v_order_id, v_item.id, v_qty, v_price);
  end loop;

  return v_order_id;
end $$;

-- Thu mua gửi duyệt: draft -> pending
create function public.submit_order(p_order_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.order_status;
begin
  perform public.require_role('admin', 'purchaser');

  select status into v_status from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Không tìm thấy đơn';
  end if;
  if v_status <> 'draft' then
    raise exception 'Chỉ gửi duyệt được đơn đang ở trạng thái Nháp';
  end if;

  update public.orders set status = 'pending' where id = p_order_id;
  insert into public.approval_logs (order_id, actor_id, action)
  values (p_order_id, auth.uid(), 'submit');
end $$;

-- Người duyệt: pending -> approved / rejected (từ chối bắt buộc có lý do)
create function public.decide_order(p_order_id bigint, p_approve boolean, p_comment text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  perform public.require_role('admin', 'approver');

  if p_approve is null then
    raise exception 'Thiếu quyết định duyệt';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Không tìm thấy đơn';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'Đơn không ở trạng thái Chờ duyệt';
  end if;
  if v_order.created_by = auth.uid() then
    raise exception 'Không được tự duyệt đơn do chính mình tạo';
  end if;
  if not p_approve and coalesce(trim(p_comment), '') = '' then
    raise exception 'Từ chối phải ghi lý do';
  end if;

  update public.orders
  set status = (case when p_approve then 'approved' else 'rejected' end)::public.order_status
  where id = p_order_id;

  insert into public.approval_logs (order_id, actor_id, action, comment)
  values (p_order_id, auth.uid(), case when p_approve then 'approve' else 'reject' end, nullif(trim(p_comment), ''));
end $$;

-- Nhận hàng: toàn bộ trong 1 transaction (lỗi ở bất kỳ dòng nào => không ghi gì).
-- p_lines = [{"order_line_id":1,"quantity":2.35}, ...]
create function public.receive_order(
  p_order_id bigint,
  p_lines jsonb,
  p_note text,
  p_photo_path text,
  p_finish boolean
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_receipt_id bigint;
  v_line jsonb;
  v_ol record;
  v_qty numeric;
  v_count int := 0;
begin
  perform public.require_role('admin', 'receiver');

  -- Khóa đơn để 2 người không ghi nhận cùng lúc.
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Không tìm thấy đơn';
  end if;
  if v_order.status not in ('approved', 'receiving') then
    raise exception 'Đơn chưa được duyệt hoặc đã nhận xong';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Dữ liệu nhận hàng không hợp lệ';
  end if;
  if p_photo_path is not null and p_photo_path not like (p_order_id::text || '/%') then
    raise exception 'Đường dẫn ảnh không hợp lệ';
  end if;

  insert into public.receipts (order_id, received_by, note, photo_path)
  values (p_order_id, auth.uid(), nullif(trim(p_note), ''), p_photo_path)
  returning id into v_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select ol.id, i.name, i.allow_decimal into v_ol
    from public.order_lines ol
    join public.items i on i.id = ol.item_id
    where ol.id = (v_line ->> 'order_line_id')::bigint and ol.order_id = p_order_id;
    if not found then
      raise exception 'Dòng hàng không thuộc đơn này';
    end if;

    v_qty := (v_line ->> 'quantity')::numeric;
    if v_qty is null or v_qty < 0 then
      raise exception 'Số lượng nhận "%" không hợp lệ', v_ol.name;
    end if;
    if not v_ol.allow_decimal and v_qty <> trunc(v_qty) then
      raise exception '"%" chỉ nhận số nguyên', v_ol.name;
    end if;

    insert into public.receipt_lines (receipt_id, order_line_id, quantity_received)
    values (v_receipt_id, v_ol.id, v_qty);
    v_count := v_count + 1;
  end loop;

  if v_count = 0 and not coalesce(p_finish, false) then
    raise exception 'Chưa nhập số lượng nhận cho mặt hàng nào';
  end if;

  update public.orders
  set status = (case when coalesce(p_finish, false) then 'done' else 'receiving' end)::public.order_status
  where id = p_order_id;

  return v_receipt_id;
end $$;

-- Chỉ người đã đăng nhập mới gọi được hàm (anon key công khai => chặn anon).
revoke execute on all functions in schema public from public, anon;

-- =========================================================
-- 5. STORAGE: ảnh nhận hàng (bucket riêng tư)
-- =========================================================
insert into storage.buckets (id, name, public)
values ('receipt-photos', 'receipt-photos', false)
on conflict (id) do nothing;

create policy receipt_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipt-photos' and public.my_role() in ('admin', 'receiver'));

create policy receipt_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'receipt-photos' and public.my_role() is not null);
