-- Chạy SAU KHI đã chạy 0001_init.sql VÀ đã tạo 4 tài khoản thử trong Authentication > Users.
-- Chạy lại nhiều lần không bị trùng dữ liệu.

insert into public.suppliers (name, phone)
select * from (values
  ('Rau sạch Đà Lạt', '0901 000 001'),
  ('Thịt cá Bình Minh', '0901 000 002'),
  ('Tạp hóa Minh Anh', '0901 000 003')
) v (name, phone)
where not exists (select 1 from public.suppliers);

insert into public.items (name, unit, allow_decimal)
select * from (values
  ('Thịt heo ba rọi', 'kg', true),
  ('Cá basa phi lê', 'kg', true),
  ('Rau muống', 'kg', true),
  ('Gạo ST25', 'kg', true),
  ('Trứng gà', 'khay', false),
  ('Nước mắm 1L', 'chai', false),
  ('Mì gói', 'thùng', false),
  ('Dầu ăn 5L', 'can', false)
) v (name, unit, allow_decimal)
where not exists (select 1 from public.items);

-- Phòng trường hợp tạo tài khoản trước khi chạy migration (trigger chưa có).
insert into public.profiles (id, full_name)
select id, email from auth.users
on conflict (id) do nothing;

-- Gán vai trò theo email. Đổi email ở đây nếu bạn dùng email khác.
update public.profiles p
set role = v.role::public.app_role, full_name = v.full_name
from (values
  ('admin@example.com', 'admin', 'Quản trị'),
  ('thumua@example.com', 'purchaser', 'Chị Lan (Thu mua)'),
  ('duyet@example.com', 'approver', 'Anh Hùng (Duyệt)'),
  ('nhanhang@example.com', 'receiver', 'Cô Mai (Nhận hàng)')
) v (email, role, full_name)
join auth.users u on u.email = v.email
where p.id = u.id;

-- Kiểm tra kết quả: phải thấy 4 dòng có cột role.
select u.email, p.full_name, p.role
from public.profiles p join auth.users u on u.id = p.id
order by u.email;
