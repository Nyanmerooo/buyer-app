-- Kho báo NCC không giao thêm (đóng PO theo số thực nhận), thu mua mở lại PO, mục "Báo từ kho". Chạy SAU 0009, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- =========================================================
-- 1. Thêm hai loại sự kiện vào lịch sử PO
-- =========================================================
alter table public.po_events drop constraint if exists po_events_action_check;
alter table public.po_events add constraint po_events_action_check check (action in
  ('create', 'update', 'approve', 'reject', 'cancel', 'receive', 'correct_receipt', 'close_short', 'mark_handled',
   'receiver_close_short', 'reopen'));

-- =========================================================
-- 2. Kho đóng PO theo số thực nhận (NCC không giao thêm được). PO chưa đóng thì vẫn nhận tiếp được.
-- =========================================================
create function public.receiver_close_short_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('receiver');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Vui lòng ghi lý do NCC không giao thêm';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'partially_received' then
    raise exception 'Chỉ đóng được PO đang ở trạng thái Nhận một phần';
  end if;

  update public.purchase_orders set status = 'closed_short', updated_at = now() where id = p_po_id;
  perform public.log_po_event(p_po_id, 'receiver_close_short', p_reason);
end $$;

-- =========================================================
-- 3. Thu mua mở lại PO đã đóng thiếu để kho nhận tiếp
-- =========================================================
create function public.reopen_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('purchaser');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Mở lại PO phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'closed_short' then
    raise exception 'Chỉ mở lại được PO đã Đóng thiếu';
  end if;
  if exists (select 1 from public.purchase_orders where source_po_id = p_po_id and status <> 'cancelled') then
    raise exception 'PO này đã có PO cho phần thiếu, không mở lại được';
  end if;

  update public.purchase_orders
  set status = 'partially_received', handled_by = null, handled_at = null, handled_note = null, updated_at = now()
  where id = p_po_id;
  perform public.log_po_event(p_po_id, 'reopen', p_reason);
end $$;

-- =========================================================
-- 4. Tạo PO cho phần thiếu: cho phép cả khi PO đã đóng thiếu; tạo xong PO gốc tự được đánh dấu đã xử lý
-- =========================================================
create or replace function public.create_po(
  p_supplier_id bigint,
  p_expected_date date,
  p_note text,
  p_lines jsonb,
  p_replaces_po_id bigint default null,
  p_source_po_id bigint default null
)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_old public.purchase_orders;
  v_src public.purchase_orders;
  v_code text;
begin
  perform public.require_role('purchaser');

  if not exists (select 1 from public.suppliers where id = p_supplier_id and active) then
    raise exception 'Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch';
  end if;
  if p_expected_date is null then
    raise exception 'Vui lòng chọn ngày giao dự kiến';
  end if;
  if p_expected_date < public.today_vn() then
    raise exception 'Ngày giao dự kiến không được ở quá khứ';
  end if;
  if p_replaces_po_id is not null and p_source_po_id is not null then
    raise exception 'Không thể vừa thay thế vừa mua bù cho PO khác';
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

  if p_source_po_id is not null then
    select * into v_src from public.purchase_orders where id = p_source_po_id for update;
    if not found or v_src.status not in ('partially_received', 'closed_short') then
      raise exception 'Chỉ tạo PO cho phần thiếu từ PO đang Nhận một phần hoặc đã Đóng thiếu';
    end if;
    if exists (select 1 from public.purchase_orders where source_po_id = p_source_po_id and status <> 'cancelled') then
      raise exception 'PO này đã có PO cho phần thiếu';
    end if;
  end if;

  insert into public.purchase_orders (supplier_id, expected_date, note, created_by, status, source_po_id)
  values (
    p_supplier_id, p_expected_date, nullif(btrim(p_note), ''), auth.uid(),
    (case when public.require_po_approval() then 'pending_approval' else 'created' end)::public.po_status,
    p_source_po_id
  )
  returning id, code into v_id, v_code;

  perform public.po_insert_lines(v_id, p_lines);
  perform public.link_po_items(v_id);

  if p_replaces_po_id is not null then
    update public.purchase_orders set replaced_by_po_id = v_id where id = p_replaces_po_id;
  end if;
  if p_source_po_id is not null then
    update public.purchase_orders
    set status = 'closed_short',
        handled_by = coalesce(handled_by, auth.uid()),
        handled_at = coalesce(handled_at, now()),
        handled_note = coalesce(handled_note, 'Đã tạo PO ' || v_code || ' cho phần thiếu'),
        updated_at = now()
    where id = p_source_po_id;
    perform public.log_po_event(p_source_po_id, 'close_short', 'Chuyển phần thiếu sang ' || v_code);
  end if;

  perform public.log_po_event(v_id, 'create', null);
  return v_id;
end $$;

-- =========================================================
-- 5. Mục "Báo từ kho": lần kho báo gần nhất của mỗi PO. pending = còn đóng thiếu và chưa xử lý.
-- =========================================================
create view public.kho_reports with (security_invoker = true) as
select
  e.id,
  e.po_id,
  o.code,
  o.status,
  s.name as supplier_name,
  e.comment,
  e.created_at,
  pr.full_name as reporter,
  o.handled_at,
  o.handled_note,
  (o.status = 'closed_short' and o.handled_at is null) as pending
from public.po_events e
join public.purchase_orders o on o.id = e.po_id
join public.suppliers s on s.id = o.supplier_id
left join public.profiles pr on pr.id = e.actor_id
where e.action = 'receiver_close_short'
  and e.id = (select max(x.id) from public.po_events x where x.po_id = e.po_id and x.action = 'receiver_close_short');

revoke select on public.kho_reports from anon;
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
