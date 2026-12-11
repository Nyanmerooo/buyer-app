// Thông tin thương hiệu. Sửa tại đây khi có tên công ty và logo.
export const BRAND = {
  name: 'PBG CATERING',
  tagline: 'Quản lý thu mua',
  // Đường dẫn ảnh logo (đặt file vào thư mục public/, ví dụ '/logo.svg'). Để null thì dùng chữ cái đầu.
  logo: '/logo.jpg' as string | null,
  // In trên ảnh / PDF phiếu giao nhận gửi nhà cung cấp. Để trống thì phiếu in dòng chấm hờ; điền vào đây là tự thay.
  company: {
    name: 'PBG CATERING',
    address: 'Số 90A, khu phố 7, Phường Tam Hiệp, Thành Phố Đồng Nai, Việt Nam',
    phone: '0251 655 7777',
    taxCode: '3602248652',
  },
}
