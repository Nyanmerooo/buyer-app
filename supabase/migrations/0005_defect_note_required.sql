-- Hàng đạt chất lượng ít hơn thực tế (hàng lỗi) bắt buộc có ghi chú. Chạy SAU 0004, 1 lần.

-- Ràng buộc ở mức database. NOT VALID: không kiểm tra dữ liệu cũ, chỉ áp dụng cho dòng mới / dòng được sửa.
alter table public.receipt_lines
  add constraint receipt_lines_defect_note_check
  check (qty_ok = qty_actual or nullif(btrim(note), '') is not null) not valid;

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
    if v_ok < v_actual and coalesce(btrim(v_line ->> 'note'), '') = '' then
      raise exception '"%" có hàng không đạt chất lượng, phải ghi chú lý do', v_ol.name;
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

-- Admin sửa số liệu: nếu thành hàng lỗi mà dòng chưa có ghi chú thì lấy lý do sửa làm ghi chú.
create or replace function public.correct_receipt_line(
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
  set qty_actual = p_qty_actual,
      qty_ok = p_qty_ok,
      note = case
        when p_qty_ok < p_qty_actual and coalesce(btrim(note), '') = '' then btrim(p_reason)
        else note
      end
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

revoke execute on all functions in schema public from public, anon;
