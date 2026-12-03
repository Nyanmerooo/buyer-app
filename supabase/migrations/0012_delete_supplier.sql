-- Xóa NCC chưa từng có PO. NCC đã có PO chỉ được ngừng giao dịch. Chạy SAU 0011, 1 lần.
-- Dán toàn bộ file vào Supabase > SQL Editor > Run.

create function public.delete_supplier(p_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin', 'purchaser');

  if not exists (select 1 from public.suppliers where id = p_id) then
    raise exception 'Không tìm thấy nhà cung cấp';
  end if;
  if exists (select 1 from public.purchase_orders where supplier_id = p_id) then
    raise exception 'Nhà cung cấp đã có PO, không xóa được. Hãy bỏ chọn "Đang giao dịch" để ngừng dùng.';
  end if;

  delete from public.supplier_items where supplier_id = p_id;
  delete from public.suppliers where id = p_id;
end $$;

revoke execute on function public.delete_supplier(bigint) from public, anon;
