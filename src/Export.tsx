import { useState } from 'react'
import { supabase } from './supabase'
import DateInput from './DateInput'
import MisaExport from './MisaExport'

type Row = {
  id: number
  qty_actual: number
  qty_ok: number
  note: string | null
  receipts: { id: number; received_at: string; purchase_orders: { code: string; suppliers: { name: string } | null } | null } | null
  po_lines: { qty_ordered: number; unit: string; items: { name: string } | null; po_line_prices: { unit_price: number } | null } | null
}

const PAGE = 1000

const monthStart = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA')
}
const today = () => new Date().toLocaleDateString('en-CA')

// Excel tiếng Việt: dấu thập phân là phẩy, ngăn cách cột là chấm phẩy.
const num = (n: number) => String(n).replace('.', ',')
const cell = (v: string | number) => {
  const s = String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// Xuất dữ liệu nhập kho. Định dạng tạm, sẽ chỉnh theo mẫu nhập MISA khi khách xác nhận.
export default function Export() {
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function run() {
    setBusy(true)
    setError('')
    setInfo('')
    const all: Row[] = []
    for (let start = 0; ; start += PAGE) {
      const { data, error } = await supabase
        .from('receipt_lines')
        .select(
          'id, qty_actual, qty_ok, note, receipts!inner(id, received_at, purchase_orders!inner(code, suppliers(name))), po_lines(qty_ordered, unit, items(name), po_line_prices(unit_price))',
        )
        .gte('receipts.received_at', `${from}T00:00:00+07:00`)
        .lte('receipts.received_at', `${to}T23:59:59.999+07:00`)
        .order('id')
        .range(start, start + PAGE - 1)
      if (error) {
        setBusy(false)
        return setError(error.message)
      }
      all.push(...(data as unknown as Row[]))
      if (data.length < PAGE) break
    }
    setBusy(false)
    if (all.length === 0) return setInfo('Không có dữ liệu nhập kho trong khoảng ngày này.')

    all.sort((a, b) => (a.receipts?.received_at ?? '').localeCompare(b.receipts?.received_at ?? '') || a.id - b.id)
    const header = ['Ngày nhận', 'Số phiếu nhận', 'Số PO', 'Nhà cung cấp', 'Tên hàng', 'ĐVT', 'SL PO', 'SL thực tế', 'SL đạt (nhập kho)', 'Đơn giá', 'Thành tiền', 'Ghi chú']
    const lines = all.map((r) => {
      const price = Number(r.po_lines?.po_line_prices?.unit_price ?? 0)
      return [
        new Date(r.receipts?.received_at ?? '').toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        r.receipts?.id ?? '',
        r.receipts?.purchase_orders?.code ?? '',
        r.receipts?.purchase_orders?.suppliers?.name ?? '',
        r.po_lines?.items?.name ?? '',
        r.po_lines?.unit ?? '',
        num(Number(r.po_lines?.qty_ordered ?? 0)),
        num(Number(r.qty_actual)),
        num(Number(r.qty_ok)),
        num(price),
        num(Math.round(Number(r.qty_ok) * price)),
        r.note ?? '',
      ]
        .map(cell)
        .join(';')
    })
    // BOM để Excel đọc đúng tiếng Việt; dòng sep= để Excel tự nhận dấu chấm phẩy.
    const csv = '\uFEFF' + ['sep=;', header.join(';'), ...lines].join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `nhap-kho_${from}_${to}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    setInfo(`Đã xuất ${all.length} dòng.`)
  }

  return (
    <>
      <div className="page-head">
        <h2>Xuất dữ liệu</h2>
      </div>
      <MisaExport />
      <div className="card form">
        <div className="section-title" style={{ marginBottom: 0 }}>
          Dữ liệu nhập kho (CSV, theo từng lần nhận)
        </div>
        <div className="muted">Mỗi dòng là một mặt hàng của một lần nhận.</div>
        <div className="grid3">
          <label>
            Từ ngày nhận
            <DateInput value={from} onChange={setFrom} />
          </label>
          <label>
            Đến ngày nhận
            <DateInput value={to} onChange={setTo} />
          </label>
          <div />
          <div className="actions">
            <button className="primary" disabled={busy || !from || !to} onClick={run}>
              {busy ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          </div>
        </div>
        <p className="muted">Số lượng nhập kho tính theo SL đạt chất lượng. Thành tiền = SL đạt x đơn giá trên PO.</p>
        {info && <div className="banner ok">{info}</div>}
        {error && <div className="banner bad">{error}</div>}
      </div>
    </>
  )
}
