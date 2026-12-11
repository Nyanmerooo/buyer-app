-- Kho chọn ngày nhận hàng thực tế khi lưu phiếu (hàng giao hôm trước, hôm nay mới ghi). Chạy SAU 0016, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.
-- Ngày nhận: không ở tương lai, không cũ hơn 7 ngày, không trước ngày tạo PO. Không chọn thì lấy thời điểm lưu.
-- Xuất MISA lấy ngày của lần nhận cuối cùng làm ngày hạch toán và ngày chứng từ.

drop function public.receive_po(bigint, jsonb, text, uuid, text);

create function public.receive_po(
  p_po_id bigint,
  p_lines jsonb,
  p_note text,
  p_client_request_id uuid,
  p_invoice_no text default null,
  p_received_date date default null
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
  v_received_at timestamptz := now();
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

  if p_received_date is not null and p_received_date <> public.today_vn() then
    if p_received_date > public.today_vn() then
      raise exception 'Ngày nhận hàng không được ở tương lai';
    end if;
    if p_received_date < public.today_vn() - 7 then
      raise exception 'Ngày nhận hàng không được cũ hơn 7 ngày';
    end if;
    if p_received_date < (v_po.created_at at time zone 'Asia/Ho_Chi_Minh')::date then
      raise exception 'Ngày nhận hàng không được trước ngày tạo PO';
    end if;
    v_received_at := (p_received_date::text || ' 12:00:00+07')::timestamptz;
  end if;

  insert into public.receipts (po_id, received_by, received_at, note, client_request_id, invoice_no)
  values (p_po_id, auth.uid(), v_received_at, nullif(btrim(p_note), ''), p_client_request_id, nullif(btrim(p_invoice_no), ''))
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

revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
revoke execute on function public.next_request_code() from authenticated;
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
