-- TẠM THỜI cho phép khách chưa đăng nhập (anon) thêm và xem dữ liệu bảng test_entries.
-- Chạy SAU test_entries.sql. Dán vào Supabase > SQL Editor > Run.
-- Lưu ý: ai có link app đều ghi/đọc được bảng này. Chỉ dùng để test.

alter table public.test_entries alter column created_by drop not null;

create policy "test_entries_select_anon" on public.test_entries
  for select to anon
  using (true);

create policy "test_entries_insert_anon" on public.test_entries
  for insert to anon
  with check (created_by is null);

grant select, insert on public.test_entries to anon;

-- Khi bật lại đăng nhập, chạy các lệnh sau để khóa lại:
-- drop policy "test_entries_select_anon" on public.test_entries;
-- drop policy "test_entries_insert_anon" on public.test_entries;
-- revoke all on public.test_entries from anon;
-- delete from public.test_entries where created_by is null;
-- alter table public.test_entries alter column created_by set not null;
