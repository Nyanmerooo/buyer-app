export type Role = 'admin' | 'purchaser' | 'receiver'

export type PoStatus =
  | 'pending_approval'
  | 'rejected'
  | 'created'
  | 'partially_received'
  | 'completed'
  | 'cancelled'
  | 'closed_short'

export type Profile = { id: string; full_name: string; role: Role | null; active: boolean }
export type Supplier = { id: number; name: string; phone: string | null; code?: string | null }
export type Item = { id: number; name: string; unit: string | null; allow_decimal: boolean; code?: string | null }

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  purchaser: 'Thu mua',
  receiver: 'Kho',
}

export const STATUS_LABEL: Record<PoStatus, string> = {
  pending_approval: 'Chờ duyệt',
  rejected: 'Bị từ chối',
  created: 'Chờ giao',
  partially_received: 'Nhận một phần',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
  closed_short: 'Đóng thiếu',
}

export const STATUS_COLOR: Record<PoStatus, string> = {
  pending_approval: '#b45309',
  rejected: '#b91c1c',
  created: '#1d4ed8',
  partially_received: '#7c3aed',
  completed: '#047857',
  cancelled: '#6b7280',
  closed_short: '#9a3412',
}

export const EVENT_LABEL: Record<string, string> = {
  create: 'Tạo PO',
  update: 'Sửa PO',
  approve: 'Duyệt PO',
  reject: 'Từ chối PO',
  cancel: 'Hủy PO',
  receive: 'Nhận hàng',
  correct_receipt: 'Sửa số liệu phiếu nhận',
  close_short: 'Đóng thiếu',
  mark_handled: 'Đánh dấu đã xử lý',
  receiver_close_short: 'Kho báo NCC không giao thêm, đóng PO',
  reopen: 'Mở lại PO',
}

// Đuôi email tự thêm khi đăng nhập bằng tên ngắn (VD "admin" -> admin@example.com). Giá trị này phải trùng với đuôi email khi tạo tài khoản trên Supabase.
export const LOGIN_DOMAIN = 'example.com'
export const toLoginEmail = (input: string) => {
  const v = input.trim()
  return v.includes('@') ? v : `${v}@${LOGIN_DOMAIN}`
}

export const canSeePrice = (role: Role | null) => role === 'admin' || role === 'purchaser'
// Chỉ thu mua tạo / sửa / hủy PO; admin không tạo PO.
export const canCreatePo = (role: Role | null) => role === 'purchaser'

const numberFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })
export const fmtNum = (n: number) => numberFmt.format(n)
export const fmtMoney = (n: number) => numberFmt.format(Math.round(n)) + ' đ'
const priceFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })
export const fmtPrice = (n: number) => priceFmt.format(n) + ' đ'
export const fmtDate = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('vi-VN')
export const fmtDateTime = (d: string) => new Date(d).toLocaleString('vi-VN')

export function todayVN() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
}

export function go(path: string) {
  location.hash = path
}

// Đường dẫn trong QR: kho quét ra thẳng màn hình nhận hàng của PO.
export function qrUrl(token: string) {
  return `${location.origin}${location.pathname}#/receive/${token}`
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
export function extractToken(text: string): string | null {
  return text.match(UUID_RE)?.[0].toLowerCase() ?? null
}
