-- App test: dán toàn bộ file vào Supabase > SQL Editor > Run (chạy 1 lần).

create table public.test_entries (
  id bigint generated always as identity primary key,
  item_name text not null check (btrim(item_name) <> ''),
  quantity numeric(12, 2) not null check (quantity > 0),
  note text,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- RLS: mỗi người chỉ thấy và thêm dữ liệu của chính mình; khách chưa đăng nhập không làm được gì.
alter table public.test_entries enable row level security;

create policy "test_entries_select_own" on public.test_entries
  for select to authenticated
  using (created_by = (select auth.uid()));

create policy "test_entries_insert_own" on public.test_entries
  for insert to authenticated
  with check (created_by = (select auth.uid()));

revoke all on public.test_entries from anon;
grant select, insert on public.test_entries to authenticated;
