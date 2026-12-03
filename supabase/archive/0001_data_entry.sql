-- Sample phần nhập liệu: hồ sơ/vai trò, nhà cung cấp, mặt hàng, yêu cầu mua, báo giá.
-- Dán toàn bộ file này vào Supabase > SQL Editor rồi bấm Run (chạy 1 lần).

-- ============ Vai trò & hồ sơ người dùng ============
create type public.app_role as enum ('admin', 'purchaser', 'approver', 'receiver');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role,              -- null = chưa được cấp quyền
  created_at timestamptz not null default now()
);

-- Tự tạo hồ sơ khi có tài khoản mới
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email, ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Chỉ trả về vai trò của CHÍNH người gọi, nên security definer ở đây an toàn
create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role is not null);
$$;

create or replace function public.can_enter_data()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role in ('admin'::public.app_role, 'purchaser'::public.app_role)
  );
$$;

-- ============ Danh mục ============
create table public.suppliers (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.items (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  unit text not null check (btrim(unit) <> ''),
  allow_decimal boolean not null default false,  -- true cho hàng cân (kg)
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ Yêu cầu mua & báo giá ============
create table public.purchase_requests (
  id bigint generated always as identity primary key,
  title text not null check (btrim(title) <> ''),
  needed_date date,
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'approved', 'rejected')),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.request_lines (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.purchase_requests (id) on delete cascade,
  item_id bigint not null references public.items (id),
  quantity numeric(12, 3) not null check (quantity > 0),
  note text,
  created_at timestamptz not null default now()
);

create table public.quotes (
  id bigint generated always as identity primary key,
  request_line_id bigint not null references public.request_lines (id) on delete cascade,
  supplier_id bigint not null references public.suppliers (id),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  note text,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (request_line_id, supplier_id)
);

create index on public.request_lines (request_id);
create index on public.request_lines (item_id);
create index on public.quotes (request_line_id);
create index on public.quotes (supplier_id);

-- Hàng không cân (thùng, bao...) bắt buộc số nguyên
create or replace function public.check_line_quantity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_allow boolean;
  v_unit text;
begin
  select allow_decimal, unit into v_allow, v_unit from public.items where id = new.item_id;
  if not v_allow and new.quantity <> trunc(new.quantity) then
    raise exception 'Mặt hàng tính theo "%" chỉ được nhập số nguyên', v_unit using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger request_lines_check_quantity
  before insert or update of item_id, quantity on public.request_lines
  for each row execute function public.check_line_quantity();

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.suppliers enable row level security;
alter table public.items enable row level security;
alter table public.purchase_requests enable row level security;
alter table public.request_lines enable row level security;
alter table public.quotes enable row level security;

-- profiles: xem hồ sơ của mình (admin xem tất cả). Không ai tự sửa vai trò từ client.
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() = 'admin');

-- suppliers / items: nhân viên xem; admin + thu mua thêm/sửa
create policy "suppliers_select" on public.suppliers for select to authenticated
  using (public.is_staff());
create policy "suppliers_insert" on public.suppliers for insert to authenticated
  with check (public.can_enter_data());
create policy "suppliers_update" on public.suppliers for update to authenticated
  using (public.can_enter_data()) with check (public.can_enter_data());

create policy "items_select" on public.items for select to authenticated
  using (public.is_staff());
create policy "items_insert" on public.items for insert to authenticated
  with check (public.can_enter_data());
create policy "items_update" on public.items for update to authenticated
  using (public.can_enter_data()) with check (public.can_enter_data());

-- purchase_requests: chỉ sửa/xóa khi còn nháp
create policy "requests_select" on public.purchase_requests for select to authenticated
  using (public.is_staff());
create policy "requests_insert" on public.purchase_requests for insert to authenticated
  with check (public.can_enter_data() and created_by = auth.uid() and status = 'draft');
create policy "requests_update" on public.purchase_requests for update to authenticated
  using (public.can_enter_data() and status = 'draft')
  with check (public.can_enter_data() and status = 'draft');
create policy "requests_delete" on public.purchase_requests for delete to authenticated
  using (public.can_enter_data() and status = 'draft');

-- request_lines: chỉ thay đổi khi yêu cầu cha còn nháp
create policy "lines_select" on public.request_lines for select to authenticated
  using (public.is_staff());
create policy "lines_insert" on public.request_lines for insert to authenticated
  with check (public.can_enter_data() and exists (
    select 1 from public.purchase_requests r where r.id = request_id and r.status = 'draft'));
create policy "lines_update" on public.request_lines for update to authenticated
  using (public.can_enter_data() and exists (
    select 1 from public.purchase_requests r where r.id = request_id and r.status = 'draft'))
  with check (public.can_enter_data() and exists (
    select 1 from public.purchase_requests r where r.id = request_id and r.status = 'draft'));
create policy "lines_delete" on public.request_lines for delete to authenticated
  using (public.can_enter_data() and exists (
    select 1 from public.purchase_requests r where r.id = request_id and r.status = 'draft'));

-- quotes: chỉ thay đổi khi yêu cầu cha còn nháp
create policy "quotes_select" on public.quotes for select to authenticated
  using (public.is_staff());
create policy "quotes_insert" on public.quotes for insert to authenticated
  with check (public.can_enter_data() and created_by = auth.uid() and exists (
    select 1 from public.request_lines l join public.purchase_requests r on r.id = l.request_id
    where l.id = request_line_id and r.status = 'draft'));
create policy "quotes_update" on public.quotes for update to authenticated
  using (public.can_enter_data() and exists (
    select 1 from public.request_lines l join public.purchase_requests r on r.id = l.request_id
    where l.id = request_line_id and r.status = 'draft'))
  with check (public.can_enter_data());
create policy "quotes_delete" on public.quotes for delete to authenticated
  using (public.can_enter_data() and exists (
    select 1 from public.request_lines l join public.purchase_requests r on r.id = l.request_id
    where l.id = request_line_id and r.status = 'draft'));

-- ============ Quyền theo cột ============
-- Khách chưa đăng nhập không đụng được bảng nào
revoke all on public.profiles, public.suppliers, public.items,
  public.purchase_requests, public.request_lines, public.quotes from anon;

-- Client không tự đổi vai trò, trạng thái, người tạo hay chuyển dòng sang yêu cầu khác
revoke insert, update, delete on public.profiles from authenticated;
revoke insert, update on public.purchase_requests, public.request_lines, public.quotes from authenticated;

grant insert (title, needed_date) on public.purchase_requests to authenticated;
grant update (title, needed_date) on public.purchase_requests to authenticated;
grant insert (request_id, item_id, quantity, note) on public.request_lines to authenticated;
grant update (quantity, note) on public.request_lines to authenticated;
grant insert (request_line_id, supplier_id, unit_price, note) on public.quotes to authenticated;
grant update (unit_price, note) on public.quotes to authenticated;
