-- Mã PO dạng DH_yymmdd_xxxx: ngày tạo (giờ Việt Nam) + số thứ tự trong ngày, bắt đầu lại từ 0001 mỗi ngày.
-- PO cũ (PO-00001...) giữ nguyên mã.

create table public.po_code_counters (
  day date primary key,
  last_no int not null
);
alter table public.po_code_counters enable row level security;
revoke all on public.po_code_counters from anon, authenticated;

create function public.next_po_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  n int;
begin
  -- Khóa dòng của ngày đó nên hai người tạo cùng lúc không bao giờ trùng mã.
  insert into public.po_code_counters (day, last_no) values (d, 1)
  on conflict (day) do update set last_no = public.po_code_counters.last_no + 1
  returning last_no into n;
  return 'DH_' || to_char(d, 'YYMMDD') || '_' || lpad(n::text, 4, '0');
end;
$$;
revoke all on function public.next_po_code() from public, anon, authenticated;

alter table public.purchase_orders alter column code set default public.next_po_code();
drop sequence public.po_code_seq;
