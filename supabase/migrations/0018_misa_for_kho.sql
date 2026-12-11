-- Cho Kho (receiver) xuất file MISA: dữ liệu lấy qua hàm này vì kho không đọc trực tiếp được PO đã kết thúc và đơn giá.
-- Chạy SAU 0017, 1 lần. Dán toàn bộ file vào Supabase > SQL Editor > Run.
-- Lưu ý: người xuất file MISA thấy được đơn giá và thuế, kể cả Kho.

create function public.get_misa_pos(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('admin', 'receiver');

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Khoảng ngày không hợp lệ';
  end if;

  return coalesce((
    select jsonb_agg(x.po order by x.last_date, x.code)
    from (
      select
        o.code,
        d.last_date,
        jsonb_build_object(
          'id', o.id,
          'code', o.code,
          'last_date', d.last_date,
          'supplier', jsonb_build_object('code', s.code, 'name', s.name, 'address', s.address, 'tax_code', s.tax_code),
          'lines', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'unit', l.unit,
                'item_code', i.code,
                'item_name', i.name,
                'qty', coalesce(rc.ok, 0),
                'unit_price', p.unit_price,
                'vat_rate', p.vat_rate
              ) order by l.id
            ), '[]'::jsonb)
            from public.po_lines l
            join public.items i on i.id = l.item_id
            left join public.po_line_prices p on p.po_line_id = l.id
            left join lateral (
              select sum(rl.qty_ok) as ok from public.receipt_lines rl where rl.po_line_id = l.id
            ) rc on true
            where l.po_id = o.id
          )
        ) as po
      from public.purchase_orders o
      join public.suppliers s on s.id = o.supplier_id
      join lateral (
        select (max(r.received_at) at time zone 'Asia/Ho_Chi_Minh')::date as last_date
        from public.receipts r
        where r.po_id = o.id
      ) d on d.last_date is not null
      where o.status in ('completed', 'closed_short')
        and d.last_date between p_from and p_to
    ) x
  ), '[]'::jsonb);
end $$;

revoke execute on function public.get_misa_pos(date, date) from public, anon;
