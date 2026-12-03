import { supabase } from './supabase'
import { COL, MISA_HEADERS, MISA_INSTRUCTIONS, MISA_SHEET, MISA_WIDTHS } from './misaTemplate'

// Ô chưa chắc chắn ghi chữ này để người xuất file nhìn thấy và điền lại trước khi nhập vào MISA.
export const PENDING = 'pending'

// Giá trị cố định (theo dòng ví dụ của mẫu) và các điểm chờ khách xác nhận. Sửa ở đây khi có câu trả lời.
export const MISA_CONFIG = {
  purchaseType: 'Mua hàng trong nước nhập kho',
  payment: 'Chưa thanh toán',
  receiveInvoice: 'Nhận kèm hóa đơn',
  employee: 'NV001', // tạm cố định
  warehouse: 'KHO GIA VI',
  stockAccount: '152', // chờ xác nhận với khách
  debtAccount: '331',
  vatRate: 10, // chỉ dùng cho dòng PO cũ chưa có thuế
  vatAccount: '1331',
  purchaseGroup: 1,
  unreasonable: 'Không',
}

const RECEIPT_STATUS = ['completed', 'closed_short']

export type MisaLine = { itemCode: string | null; itemName: string; unit: string; qty: number; price: number; vat: number | null }
export type MisaPo = {
  id: number
  code: string
  supplier: { code: string | null; name: string; address: string | null; tax_code: string | null } | null
  lastIso: string // yyyy-mm-dd (giờ Việt Nam) của lần nhận cuối
  lines: MisaLine[]
  total: number // tổng thành tiền (đơn giá x số lượng, chưa thuế)
  vatTotal: number // tổng tiền thuế GTGT
  missingCodes: number
}

// Thành tiền = đơn giá x số lượng (không liên quan thuế); tiền thuế = thành tiền x % thuế nhập ở dòng PO.
function lineMoney(l: MisaLine) {
  const vatRate = l.vat ?? MISA_CONFIG.vatRate
  const amount = Math.round(l.qty * l.price)
  return { vatRate, amount, vatAmount: Math.round((amount * vatRate) / 100) }
}

const vnDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
const ddmmyyyy = (iso: string) => iso.split('-').reverse().join('/')

type PoRow = {
  id: number
  code: string
  suppliers: MisaPo['supplier']
  receipts: { received_at: string }[]
  po_lines: {
    unit: string
    items: { code: string | null; name: string } | null
    po_line_prices: { unit_price: number; vat_rate: number | null } | null
    receipt_lines: { qty_ok: number }[]
  }[]
}

// PO đã hoàn tất / đóng thiếu có lần nhận cuối nằm trong khoảng ngày. Mỗi PO gộp mọi lần nhận.
export async function loadMisaPos(from: string, to: string): Promise<MisaPo[]> {
  const ids = new Set<number>()
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase
      .from('receipts')
      .select('po_id, purchase_orders!inner(status)')
      .gte('received_at', `${from}T00:00:00+07:00`)
      .lte('received_at', `${to}T23:59:59.999+07:00`)
      .in('purchase_orders.status', RECEIPT_STATUS)
      .range(start, start + 999)
    if (error) throw new Error(error.message)
    data.forEach((r) => ids.add(r.po_id))
    if (data.length < 1000) break
  }

  const all = [...ids]
  const pos: MisaPo[] = []
  for (let i = 0; i < all.length; i += 80) {
    const { data, error } = await supabase
      .from('purchase_orders')
      .select(
        'id, code, suppliers(code, name, address, tax_code), receipts(received_at), po_lines(unit, items(code, name), po_line_prices(unit_price, vat_rate), receipt_lines(qty_ok))',
      )
      .in('id', all.slice(i, i + 80))
    if (error) throw new Error(error.message)
    for (const p of data as unknown as PoRow[]) {
      const lastIso = p.receipts.map((r) => vnDate(r.received_at)).sort().at(-1) ?? ''
      if (lastIso < from || lastIso > to) continue
      const lines: MisaLine[] = p.po_lines
        .map((l) => ({
          itemCode: l.items?.code ?? null,
          itemName: l.items?.name ?? '',
          unit: l.unit,
          qty: l.receipt_lines.reduce((s, x) => s + Number(x.qty_ok), 0),
          price: Number(l.po_line_prices?.unit_price ?? 0),
          vat: l.po_line_prices?.vat_rate == null ? null : Number(l.po_line_prices.vat_rate),
        }))
        .filter((l) => l.qty > 0)
      if (lines.length === 0) continue
      pos.push({
        id: p.id,
        code: p.code,
        supplier: p.suppliers,
        lastIso,
        lines,
        total: lines.reduce((s, l) => s + lineMoney(l).amount, 0),
        vatTotal: lines.reduce((s, l) => s + lineMoney(l).vatAmount, 0),
        missingCodes: (p.suppliers?.code ? 0 : 1) + lines.filter((l) => !l.itemCode).length,
      })
    }
  }
  return pos.sort((a, b) => a.lastIso.localeCompare(b.lastIso) || a.code.localeCompare(b.code))
}

// Mỗi dòng hàng của mỗi PO là một dòng trong file.
export function buildMisaRows(pos: MisaPo[]): (string | number)[][] {
  const c = MISA_CONFIG
  const rows: (string | number)[][] = []
  for (const po of pos) {
    const date = ddmmyyyy(po.lastIso)
    const name = po.supplier?.name ?? ''
    for (const l of po.lines) {
      const { vatRate, amount, vatAmount } = lineMoney(l)
      const row: (string | number)[] = Array(MISA_HEADERS.length).fill('')
      row[COL.purchaseType] = c.purchaseType
      row[COL.payment] = c.payment
      row[COL.receiveInvoice] = c.receiveInvoice
      row[COL.postingDate] = date
      row[COL.voucherDate] = date
      row[COL.voucherNo] = po.code
      row[COL.supplierCode] = po.supplier?.code || PENDING
      row[COL.supplierName] = name
      row[COL.address] = po.supplier?.address ?? ''
      row[COL.taxCode] = po.supplier?.tax_code ?? ''
      row[COL.description] = `Mua hàng của ${name}, PO ${po.code}`
      row[COL.employee] = c.employee
      row[COL.itemCode] = l.itemCode || PENDING
      row[COL.itemName] = l.itemName
      row[COL.warehouse] = c.warehouse
      row[COL.stockAccount] = c.stockAccount
      row[COL.debtAccount] = c.debtAccount
      row[COL.unit] = l.unit
      row[COL.quantity] = l.qty
      row[COL.price] = l.price
      row[COL.amount] = amount
      row[COL.vatRate] = vatRate
      row[COL.vatAmount] = vatAmount
      row[COL.vatAccount] = c.vatAccount
      row[COL.purchaseGroup] = c.purchaseGroup
      row[COL.unreasonable] = c.unreasonable
      rows.push(row)
    }
  }
  return rows
}

// Số nguyên dùng định dạng không có phần lẻ, vì "#,##0.###" làm Excel hiện dấu chấm thừa ("12.").
const NUMBER_FORMATS: Record<number, string> = {
  [COL.quantity]: '#,##0.###',
  [COL.price]: '#,##0',
  [COL.amount]: '#,##0',
  [COL.vatAmount]: '#,##0',
}

// Tạo file .xlsx giữ cấu trúc của mẫu: 6 dòng hướng dẫn, dòng nhóm "Chi tiết hàng tiền", dòng tiêu đề, rồi dữ liệu.
export async function buildMisaXlsx(pos: MisaPo[]) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(MISA_SHEET)

  MISA_INSTRUCTIONS.forEach((t, i) => {
    const cell = ws.getCell(i + 1, 1)
    cell.value = t
    if (i === 0) cell.font = { bold: true, size: 13 }
  })
  ws.mergeCells(7, 26, 7, MISA_HEADERS.length)
  const group = ws.getCell(7, 26)
  group.value = 'Chi tiết hàng tiền'
  group.font = { bold: true }
  group.alignment = { horizontal: 'center' }

  const header = ws.getRow(8)
  MISA_HEADERS.forEach((h, i) => {
    const cell = header.getCell(i + 1)
    cell.value = h
    cell.font = { bold: true }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9F2FA' } }
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } }
    ws.getColumn(i + 1).width = MISA_WIDTHS[i] ?? 14
  })
  header.height = 47

  buildMisaRows(pos).forEach((values, r) => {
    const row = ws.getRow(9 + r)
    values.forEach((v, i) => {
      const cell = row.getCell(i + 1)
      cell.value = v === '' ? null : v
      if (typeof v === 'number') {
        const fmt = NUMBER_FORMATS[i]
        if (fmt) cell.numFmt = Number.isInteger(v) ? '#,##0' : fmt
      } else {
        cell.numFmt = '@'
        if (v === PENDING) cell.font = { color: { argb: 'FFB45309' }, italic: true }
      }
    })
  })

  return wb.xlsx.writeBuffer()
}

export async function downloadMisaXlsx(pos: MisaPo[], fileName: string) {
  const buf = await buildMisaXlsx(pos)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  a.download = fileName
  a.click()
  URL.revokeObjectURL(a.href)
}
