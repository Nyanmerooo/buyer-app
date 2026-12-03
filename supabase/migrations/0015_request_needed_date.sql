-- Ngày mong muốn nhận hàng cho từng dòng đề xuất mua. Chạy SAU 0014, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

alter table public.purchase_request_lines add column needed_date date;

-- Cột mới thêm vào cuối view (create or replace view không cho đổi thứ tự cột cũ).
create or replace view public.purchase_request_board as
select
  rl.id,
  rl.request_id,
  r.code as request_code,
  r.created_at,
  r.created_by,
  pr.full_name as requester,
  rl.item_id,
  rl.item_name,
  rl.unit,
  rl.quantity,
  rl.urgent,
  rl.note,
  case when rl.status = 'ordered' and (o.id is null or o.status = 'cancelled' or l.id is null) then 'open' else rl.status end as status,
  rl.reject_reason,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.id end as po_id,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.code end as po_code,
  case when rl.status = 'ordered' and o.id is not null and o.status <> 'cancelled' and l.id is not null then o.status::text end as po_status,
  case when rl.status = 'ordered' and l.id is not null then l.qty_ordered end as po_qty,
  case when rl.status = 'ordered' and l.id is not null then coalesce(rc.ok, 0) end as po_qty_ok,
  rl.needed_date
from public.purchase_request_lines rl
join public.purchase_requests r on r.id = rl.request_id
left join public.profiles pr on pr.id = r.created_by
left join public.purchase_orders o on o.id = rl.po_id
left join public.po_lines l on l.po_id = rl.po_id and l.item_id = rl.item_id
left join (
  select po_line_id, sum(qty_ok) as ok from public.receipt_lines group by po_line_id
) rc on rc.po_line_id = l.id
where public.my_role() is not null;

create or replace function public.create_purchase_request(p_note text, p_lines jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_line jsonb;
  v_item_id bigint;
  v_name text;
  v_unit text;
  v_qty numeric;
  v_needed date;
begin
  perform public.require_role('receiver');

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu đề xuất phải có ít nhất một mặt hàng';
  end if;

  insert into public.purchase_requests (code, created_by, note)
  values (public.next_request_code(), auth.uid(), nullif(btrim(p_note), ''))
  returning id into v_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_item_id := nullif(v_line ->> 'item_id', '')::bigint;
    v_name := btrim(coalesce(v_line ->> 'item_name', ''));
    v_unit := nullif(btrim(coalesce(v_line ->> 'unit', '')), '');
    v_qty := (v_line ->> 'quantity')::numeric;
    v_needed := nullif(btrim(coalesce(v_line ->> 'needed_date', '')), '')::date;

    if v_item_id is not null then
      select name, coalesce(v_unit, unit) into v_name, v_unit from public.items where id = v_item_id and active;
      if not found then
        raise exception 'Mặt hàng không tồn tại hoặc đã ngừng sử dụng';
      end if;
    else
      if v_name = '' then
        raise exception 'Vui lòng nhập tên mặt hàng cho tất cả các dòng';
      end if;
      select id into v_item_id from public.items where active and lower(btrim(name)) = lower(v_name) limit 1;
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Số lượng "%" phải lớn hơn 0', v_name;
    end if;
    if v_needed is not null and v_needed < public.today_vn() then
      raise exception 'Ngày mong muốn nhận "%" không được ở quá khứ', v_name;
    end if;

    insert into public.purchase_request_lines (request_id, item_id, item_name, unit, quantity, urgent, note, needed_date)
    values (v_id, v_item_id, v_name, v_unit, v_qty, coalesce((v_line ->> 'urgent')::boolean, false), nullif(btrim(coalesce(v_line ->> 'note', '')), ''), v_needed);
  end loop;

  return v_id;
end $$;

revoke all on public.purchase_request_board from anon, authenticated;
grant select on public.purchase_request_board to authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.link_po_items(bigint) from authenticated;
revoke execute on function public.po_insert_lines(bigint, jsonb, bigint[]) from authenticated;
revoke execute on function public.next_po_code() from authenticated;
revoke execute on function public.next_request_code() from authenticated;
revoke execute on function public.log_po_event(bigint, text, text, jsonb) from authenticated;
revoke execute on function public.po_snapshot(bigint) from authenticated;
