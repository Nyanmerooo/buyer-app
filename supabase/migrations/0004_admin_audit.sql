-- Nhật ký thao tác quản lý người dùng (tạo, khóa, đổi vai trò, đặt lại mật khẩu). Chạy SAU 0003, 1 lần.
-- Chỉ ghi thêm. Hàm quản lý người dùng (Edge Function admin-users) ghi vào đây bằng quyền server.

create table public.admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles (id),
  action text not null,
  target_id uuid,
  detail jsonb,
  created_at timestamptz not null default now()
);

create trigger admin_audit_no_update_delete
  before update or delete on public.admin_audit
  for each row execute function public.prevent_change();
create trigger admin_audit_no_truncate
  before truncate on public.admin_audit
  for each statement execute function public.prevent_change();

alter table public.admin_audit enable row level security;
create policy admin_audit_select on public.admin_audit for select to authenticated
  using (public.my_role() = 'admin');

revoke insert, update, delete, truncate on public.admin_audit from anon, authenticated;
revoke select on public.admin_audit from anon;
