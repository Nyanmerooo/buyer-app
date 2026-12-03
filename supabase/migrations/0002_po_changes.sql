-- Cập nhật theo trả lời ngày 06/11/2026 (docs/nghiep_vu.md). Chạy SAU 0001_po.sql, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

-- =========================================================
-- 1. KIỂU DỮ LIỆU, BẢNG, CỘT MỚI
-- =========================================================
alter type public.po_status add value if not exists 'pending_approval';
alter type public.po_status add value if not exists 'rejected';

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values ('require_po_approval', 'false'::jsonb);
alter table public.app_settings enable row level security;
create policy app_settings_select on public.app_settings for select to authenticated
  using (public.my_role() is not null);
revoke insert, update, delete, truncate on public.app_settings from anon, authenticated;
revoke select on public.app_settings from anon;

alter table public.purchase_orders
  add column version int not null default 1,
  add column updated_at timestamptz not null default now(),
  add column approved_by uuid references public.profiles (id),
  add column approved_at timestamptz,
  add column source_po_id bigint references public.purchase_orders (id),
  add column handled_by uuid references public.profiles (id),
  add column handled_at timestamptz,
  add column handled_note text;

alter table public.po_events add column details jsonb;
alter table public.po_events drop constraint if exists po_events_action_check;
alter table public.po_events add constraint po_events_action_check check (action in
  ('create', 'update', 'approve', 'reject', 'cancel', 'receive', 'correct_receipt', 'close_short', 'mark_handled'));

-- =========================================================
-- 2. HÀM TRỢ GIÚP (nội bộ)
-- =========================================================
drop function if exists public.log_po_event(bigint, text, text);
drop function if exists public.create_po(bigint, date, text, jsonb, bigint);

create function public.log_po_event(p_po_id bigint, p_action text, p_comment text, p_details jsonb default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.po_events (po_id, actor_id, action, comment, details)
  values (p_po_id, auth.uid(), p_action, nullif(btrim(p_comment), ''), p_details)
$$;

create function public.require_po_approval() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'require_po_approval'), false)
$$;

-- Ảnh chụp nội dung PO (kèm giá) để ghi lịch sử khi sửa.
create function public.po_snapshot(p_po_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'supplier_id', o.supplier_id,
    'expected_date', o.expected_date,
    'note', o.note,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'qty', l.qty_ordered, 'price', pr.unit_price) order by l.id)
      from public.po_lines l
      left join public.po_line_prices pr on pr.po_line_id = l.id
      where l.po_id = o.id
    ), '[]'::jsonb)
  )
  from public.purchase_orders o
  where o.id = p_po_id
$$;

-- Kiểm tra và thêm các dòng hàng. p_keep_items: mặt hàng đã ngừng dùng nhưng đang có trong PO (khi sửa).
create function public.po_insert_lines(p_po_id bigint, p_lines jsonb, p_keep_items bigint[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_item public.items;
  v_qty numeric;
  v_price numeric;
  v_line_id bigint;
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
    values (p_po_id, v_item.id, v_qty)
    returning id into v_line_id;
    insert into public.po_line_prices (po_line_id, unit_price) values (v_line_id, v_price);
  end loop;
end $$;

-- =========================================================
-- 3. VIEW
-- =========================================================
create or replace view public.po_overview with (security_invoker = true) as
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
  (o.status in ('created', 'partially_received') and o.expected_date < public.today_vn()) as is_overdue,
  o.version,
  (o.status in ('partially_received', 'closed_short') and o.handled_at is null) as needs_handling
from public.purchase_orders o
join public.suppliers s on s.id = o.supplier_id
left join (
  select po_id, bool_or(qty_over > 0) as has_over, bool_or(qty_defect > 0) as has_defect
  from public.po_line_progress
  group by po_id
) p on p.po_id = o.id;

-- =========================================================
-- 4. RPC NGHIỆP VỤ
-- =========================================================

-- Tạo PO (chỉ purchaser). p_lines = [{"item_id":1,"quantity":2.5,"unit_price":85000}, ...]
-- p_replaces_po_id: PO đã hủy mà PO này thay thế.
-- p_source_po_id: PO đang Nhận một phần mà PO này mua bù phần thiếu; PO đó tự đóng thiếu.
create function public.create_po(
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
    if not found or v_src.status <> 'partially_received' then
      raise exception 'Chỉ tạo PO cho phần thiếu từ PO đang Nhận một phần';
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

  if p_replaces_po_id is not null then
    update public.purchase_orders set replaced_by_po_id = v_id where id = p_replaces_po_id;
  end if;
  if p_source_po_id is not null then
    update public.purchase_orders set status = 'closed_short' where id = p_source_po_id;
    perform public.log_po_event(p_source_po_id, 'close_short', 'Chuyển phần thiếu sang ' || v_code);
  end if;

  perform public.log_po_event(v_id, 'create', null);
  return v_id;
end $$;

-- Sửa PO khi chưa có phiếu nhận (chỉ purchaser). Bắt buộc ghi lý do.
create function public.update_po(
  p_po_id bigint,
  p_supplier_id bigint,
  p_expected_date date,
  p_note text,
  p_lines jsonb,
  p_reason text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
  v_before jsonb;
  v_old_items bigint[];
begin
  perform public.require_role('purchaser');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Sửa PO phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status not in ('created', 'pending_approval', 'rejected')
     or exists (select 1 from public.receipts where po_id = p_po_id) then
    raise exception 'Chỉ sửa được PO chưa có phiếu nhận';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id and (active or id = v_po.supplier_id)) then
    raise exception 'Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch';
  end if;
  if p_expected_date is null then
    raise exception 'Vui lòng chọn ngày giao dự kiến';
  end if;
  if p_expected_date < public.today_vn() and p_expected_date <> v_po.expected_date then
    raise exception 'Ngày giao dự kiến không được ở quá khứ';
  end if;

  v_before := public.po_snapshot(p_po_id);
  select coalesce(array_agg(item_id), '{}') into v_old_items from public.po_lines where po_id = p_po_id;

  delete from public.po_line_prices where po_line_id in (select id from public.po_lines where po_id = p_po_id);
  delete from public.po_lines where po_id = p_po_id;
  perform public.po_insert_lines(p_po_id, p_lines, v_old_items);

  update public.purchase_orders
  set supplier_id = p_supplier_id,
      expected_date = p_expected_date,
      note = nullif(btrim(p_note), ''),
      version = version + 1,
      updated_at = now(),
      status = (case when public.require_po_approval() then 'pending_approval' else 'created' end)::public.po_status,
      approved_by = null,
      approved_at = null
  where id = p_po_id;

  perform public.log_po_event(p_po_id, 'update', p_reason,
    jsonb_build_object('before', v_before, 'after', public.po_snapshot(p_po_id)));
end $$;

-- Hủy PO: chỉ purchaser, chỉ khi chưa có phiếu nhận. Bắt buộc ghi lý do.
create or replace function public.cancel_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('purchaser');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Hủy PO phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status not in ('created', 'pending_approval', 'rejected')
     or exists (select 1 from public.receipts where po_id = p_po_id) then
    raise exception 'Chỉ hủy được PO chưa có phiếu nhận';
  end if;

  update public.purchase_orders
  set status = 'cancelled', cancel_reason = btrim(p_reason), updated_at = now()
  where id = p_po_id;
  perform public.log_po_event(p_po_id, 'cancel', p_reason);
end $$;

-- Duyệt / từ chối PO (khi bật công tắc duyệt). Chỉ admin.
create function public.approve_po(p_po_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('admin');

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'pending_approval' then
    raise exception 'PO không ở trạng thái Chờ duyệt';
  end if;
  if v_po.created_by = auth.uid() then
    raise exception 'Không được tự duyệt PO do chính mình tạo';
  end if;

  update public.purchase_orders
  set status = 'created', approved_by = auth.uid(), approved_at = now(), updated_at = now()
  where id = p_po_id;
  perform public.log_po_event(p_po_id, 'approve', null);
end $$;

create function public.reject_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('admin');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Từ chối phải ghi lý do';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status <> 'pending_approval' then
    raise exception 'PO không ở trạng thái Chờ duyệt';
  end if;

  update public.purchase_orders set status = 'rejected', updated_at = now() where id = p_po_id;
  perform public.log_po_event(p_po_id, 'reject', p_reason);
end $$;

-- Bật / tắt công tắc duyệt PO. Chỉ admin.
create function public.set_require_po_approval(p_value boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  if p_value is null then
    raise exception 'Thiếu giá trị';
  end if;
  update public.app_settings
  set value = to_jsonb(p_value), updated_by = auth.uid(), updated_at = now()
  where key = 'require_po_approval';
end $$;

-- Đóng PO còn thiếu hàng (không mua bù). Chỉ purchaser. Bắt buộc ghi lý do.
create or replace function public.close_short_po(p_po_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('purchaser');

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

  update public.purchase_orders set status = 'closed_short', updated_at = now() where id = p_po_id;
  perform public.log_po_event(p_po_id, 'close_short', p_reason);
end $$;

-- Admin đánh dấu đã xử lý PO thiếu.
create function public.mark_po_handled(p_po_id bigint, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  perform public.require_role('admin');

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Không tìm thấy PO';
  end if;
  if v_po.status not in ('partially_received', 'closed_short') then
    raise exception 'Chỉ đánh dấu xử lý cho PO thiếu hàng';
  end if;

  update public.purchase_orders
  set handled_by = auth.uid(), handled_at = now(), handled_note = nullif(btrim(p_note), '')
  where id = p_po_id;
  perform public.log_po_event(p_po_id, 'mark_handled', p_note);
end $$;

-- Kho nhận hàng. Toàn bộ trong 1 transaction. Gửi lại cùng p_client_request_id thì trả phiếu cũ.
-- p_lines = [{"po_line_id":1,"qty_actual":10,"qty_ok":9,"note":"..."}, ...]
create or replace function public.receive_po(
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
  if v_po.status in ('pending_approval', 'rejected') then
    raise exception 'PO chưa được duyệt, chưa nhận hàng';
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

  select not exists (
    select 1 from public.po_lines l
    where l.po_id = p_po_id
      and l.qty_ordered > coalesce(
        (select sum(rl.qty_ok) from public.receipt_lines rl where rl.po_line_id = l.id), 0)
  ) into v_complete;

  update public.purchase_orders
  set status = (case when v_complete then 'completed' else 'partially_received' end)::public.po_status,
      updated_at = now()
  where id = p_po_id;

  perform public.log_po_event(p_po_id, 'receive', p_note);
  return v_receipt_id;
end $$;

-- Admin sửa số liệu một dòng của phiếu nhận. Bắt buộc ghi lý do, ghi lịch sử, tính lại trạng thái PO.
create function public.correct_receipt_line(
  p_receipt_line_id bigint,
  p_qty_actual numeric,
  p_qty_ok numeric,
  p_reason text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rl public.receipt_lines;
  v_po public.purchase_orders;
  v_item record;
  v_complete boolean;
begin
  perform public.require_role('admin');

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Sửa số liệu phải ghi lý do';
  end if;

  select * into v_rl from public.receipt_lines where id = p_receipt_line_id;
  if not found then
    raise exception 'Không tìm thấy dòng phiếu nhận';
  end if;

  select po.* into v_po
  from public.purchase_orders po
  join public.receipts r on r.po_id = po.id
  where r.id = v_rl.receipt_id
  for update of po;

  select i.name, i.allow_decimal into v_item
  from public.po_lines l
  join public.items i on i.id = l.item_id
  where l.id = v_rl.po_line_id;

  if p_qty_actual is null or p_qty_actual < 0 or p_qty_ok is null or p_qty_ok < 0 then
    raise exception 'Số lượng không hợp lệ';
  end if;
  if p_qty_ok > p_qty_actual then
    raise exception 'Số lượng đạt không được lớn hơn số thực tế';
  end if;
  if not v_item.allow_decimal and (p_qty_actual <> trunc(p_qty_actual) or p_qty_ok <> trunc(p_qty_ok)) then
    raise exception '"%" chỉ nhận số nguyên', v_item.name;
  end if;

  update public.receipt_lines
  set qty_actual = p_qty_actual, qty_ok = p_qty_ok
  where id = p_receipt_line_id;

  if v_po.status in ('created', 'partially_received', 'completed') then
    select not exists (
      select 1 from public.po_lines l
      where l.po_id = v_po.id
        and l.qty_ordered > coalesce(
          (select sum(rl.qty_ok) from public.receipt_lines rl where rl.po_line_id = l.id), 0)
    ) into v_complete;
    update public.purchase_orders
    set status = (case when v_complete then 'completed' else 'partially_received' end)::public.po_status,
        updated_at = now()
    where id = v_po.id;
  end if;

  perform public.log_po_event(v_po.id, 'correct_receipt', p_reason, jsonb_build_object(
    'receipt_line_id', p_receipt_line_id,
    'item', v_item.name,
    'before', jsonb_build_object('qty_actual', v_rl.qty_actual, 'qty_ok', v_rl.qty_ok),
    'after', jsonb_build_object('qty_actual', p_qty_actual, 'qty_ok', p_qty_ok)
  ));
end $$;

-- Kho quét QR: trả về PO (kể cả đã hủy / chưa duyệt / đã xong) và tiến độ từng dòng. Không có giá.
create or replace function public.get_po_for_receiving(p_token uuid)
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
    'version', v_po.version,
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

-- =========================================================
-- 5. QUYỀN THỰC THI
-- =========================================================
revoke execute on all functions in schema public from public, anon;
-- Hàm nội bộ, không cho gọi trực tiếp qua API (po_snapshot lộ giá).
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
