import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, CheckCircle2, PackageOpen, ScanLine } from 'lucide-react'
import { supabase } from './supabase'
import DateInput from './DateInput'
import { extractToken, fmtDate, fmtNum, go, todayVN, type PoStatus, type Profile, type Supplier } from './api'
import { StatusBadge } from './OrderList'
import { Empty, Loading, useUI } from './ui'
import Combobox, { type ComboOption } from './Combobox'

type FoundRow = { id: number; code: string; qr_token: string; status: PoStatus; expected_date: string; supplier_name: string }

// Cho ghi phiếu muộn: chọn ngày nhận thực tế tối đa vài ngày trước (khớp giới hạn trong receive_po).
const RECEIVE_BACKDATE_DAYS = 7
function earliestReceiveDate() {
  const d = new Date(`${todayVN()}T00:00:00`)
  d.setDate(d.getDate() - RECEIVE_BACKDATE_DAYS)
  return d.toLocaleDateString('en-CA')
}

// Màn hình chính của kho: quét QR (đầu đọc mã vạch gõ vào ô) hoặc tra cứu khi NCC quên QR.
export function ReceiveHome() {
  const [scan, setScan] = useState('')
  const [scanError, setScanError] = useState('')
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [supplierId, setSupplierId] = useState('')
  const [date, setDate] = useState('')
  const [code, setCode] = useState('')
  const [rows, setRows] = useState<FoundRow[]>([])
  const [error, setError] = useState('')

  async function search() {
    const { data, error } = await supabase.rpc('search_pos_for_receiving', {
      p_supplier_id: supplierId ? Number(supplierId) : null,
      p_date: date || null,
      p_code: code || null,
    })
    if (error) return setError(error.message)
    setError('')
    setRows(data as FoundRow[])
  }

  useEffect(() => {
    supabase
      .from('suppliers')
      .select('id, name, phone, code')
      .eq('active', true)
      .order('name')
      .then(({ data }) => setSuppliers((data ?? []) as Supplier[]))
    search()
  }, [])

  function onScanKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const token = extractToken(scan)
    if (!token) return setScanError('Mã QR không hợp lệ')
    go(`/receive/${token}`)
  }

  return (
    <>
      <div className="page-head">
        <h2>Nhận hàng</h2>
      </div>
      <div className="scan-hero">
        <span className="ico">
          <ScanLine size={40} />
        </span>
        <div>
          <h3>Quét mã QR trên PO</h3>
          <p>Chỉ cần đưa đầu đọc vào mã QR, không cần bấm vào ô. Ô bên dưới dành cho trường hợp dán tay.</p>
          <input
            autoFocus={!window.matchMedia('(pointer: coarse)').matches}
            value={scan}
            onChange={(e) => {
              setScan(e.target.value)
              setScanError('')
            }}
            onKeyDown={onScanKey}
            placeholder="Quét QR hoặc dán đường dẫn rồi nhấn Enter"
          />
          {scanError && <p className="error" style={{ margin: '8px 0 0' }}>{scanError}</p>}
        </div>
      </div>

      <h3>Tra cứu khi NCC quên QR</h3>
      <form
        className="toolbar"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          search()
        }}
      >
        <label>
          Nhà cung cấp
          <Combobox
            options={[{ value: '', label: 'Tất cả nhà cung cấp' }, ...suppliers.map((s): ComboOption => ({ value: String(s.id), label: s.name, code: s.code }))]}
            value={supplierId}
            onChange={setSupplierId}
            placeholder="Gõ mã hoặc tên nhà cung cấp..."
            ariaLabel="Nhà cung cấp"
          />
        </label>
        <label>
          Ngày giao dự kiến
          <DateInput value={date} onChange={setDate} />
        </label>
        <label>
          Mã PO
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="VD: DH_261110_0001" />
        </label>
        <div className="actions" style={{ margin: 0 }}>
          <button type="submit" className="primary">
            Tìm
          </button>
          <button
            type="button"
            onClick={() => {
              setSupplierId('')
              setDate(todayVN())
              setCode('')
            }}
          >
            Chọn hôm nay
          </button>
        </div>
      </form>
      {error && <div className="banner bad">{error}</div>}
      <table className="table clickable">
        <thead>
          <tr>
            <th>Mã PO</th>
            <th>Nhà cung cấp</th>
            <th>Giao dự kiến</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => go(`/receive/${r.qr_token}`)}>
              <td>{r.code}</td>
              <td>{r.supplier_name}</td>
              <td>{fmtDate(r.expected_date)}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={4}>
                <Empty icon={PackageOpen} title="Không có PO đang chờ nhận" />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  )
}

type RLine = {
  po_line_id: number
  item_name: string
  unit: string
  allow_decimal: boolean
  qty_ordered: number
  qty_actual_total: number
  qty_ok_total: number
}
type Po = {
  id: number
  code: string
  status: PoStatus
  version: number
  expected_date: string
  note: string | null
  cancel_reason: string | null
  supplier_name: string
  lines: RLine[]
}
type Entry = { actual: string; ok: string; okTouched: boolean; note: string }
type Payload = { po_line_id: number; qty_actual: number; qty_ok: number; note: string }

const r3 = (n: number) => Math.round(n * 1000) / 1000

export default function Receive({ token, profile }: { token: string; profile: Profile }) {
  const [po, setPo] = useState<Po | null | undefined>(undefined)
  const [entries, setEntries] = useState<Record<number, Entry>>({})
  const [note, setNote] = useState('')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [receivedDate, setReceivedDate] = useState(todayVN())
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [pending, setPending] = useState<Payload[] | null>(null)
  const [closeReason, setCloseReason] = useState('')
  const ui = useUI()

  async function load() {
    const { data, error } = await supabase.rpc('get_po_for_receiving', { p_token: token })
    if (error) {
      setError(error.message)
      return setPo(null)
    }
    setPo(data as Po | null)
  }

  useEffect(() => {
    load()
  }, [token])

  // Mặc định nhận đủ và đạt hết theo phần còn thiếu; kho chỉ sửa những dòng khác.
  useEffect(() => {
    if (!po || profile.role !== 'receiver' || !(po.status === 'created' || po.status === 'partially_received')) return
    const init: Record<number, Entry> = {}
    for (const l of po.lines) {
      const remaining = Math.max(r3(l.qty_ordered - l.qty_ok_total), 0)
      const v = remaining > 0 ? String(remaining) : ''
      init[l.po_line_id] = { actual: v, ok: v, okTouched: false, note: '' }
    }
    setEntries(init)
  }, [po])

  if (po === undefined) return <Loading />
  if (po === null) {
    return (
      <>
        <div className="banner bad">Không tìm thấy PO (mã QR sai hoặc bạn không có quyền). {error}</div>
        <a href="#/receive" className="back-link">
          <ArrowLeft size={14} /> Quay lại
        </a>
      </>
    )
  }

  const receivable = profile.role === 'receiver' && (po.status === 'created' || po.status === 'partially_received')

  function setEntry(id: number, patch: Partial<Entry>) {
    setEntries((prev) => {
      const cur = prev[id] ?? { actual: '', ok: '', okTouched: false, note: '' }
      const next = { ...cur, ...patch }
      // Chưa chỉnh số đạt thì số đạt = số thực tế (đa số hàng đạt hết).
      if (!next.okTouched && 'actual' in patch) next.ok = next.actual
      return { ...prev, [id]: next }
    })
  }

  function prepare(e: FormEvent) {
    e.preventDefault()
    if (!po) return
    const payload: Payload[] = po.lines
      .filter((l) => (entries[l.po_line_id]?.actual ?? '') !== '')
      .map((l) => {
        const en = entries[l.po_line_id]
        return {
          po_line_id: l.po_line_id,
          qty_actual: Number(en.actual),
          qty_ok: Number(en.ok === '' ? en.actual : en.ok),
          note: en.note,
        }
      })
    if (payload.length === 0) return setError('Chưa nhập số lượng nhận cho mặt hàng nào')
    for (const p of payload) {
      const name = po.lines.find((l) => l.po_line_id === p.po_line_id)?.item_name
      if (!Number.isFinite(p.qty_actual) || !Number.isFinite(p.qty_ok) || p.qty_actual < 0 || p.qty_ok < 0) return setError(`Số lượng "${name}" không hợp lệ`)
      if (p.qty_ok > p.qty_actual) return setError(`Số đạt của "${name}" không được lớn hơn số thực tế`)
      if (p.qty_ok < p.qty_actual && p.note.trim() === '') return setError(`"${name}" có hàng không đạt chất lượng, phải ghi chú lý do`)
      const line = po.lines.find((l) => l.po_line_id === p.po_line_id)
      if (line && r3(line.qty_ok_total + p.qty_ok) < line.qty_ordered && p.note.trim() === '') return setError(`"${name}" nhận thiếu so với PO, phải ghi chú lý do`)
    }
    setError('')
    setPending(payload)
  }

  async function closeShort() {
    if (!po) return
    const ok = await ui.confirm('Đóng PO theo số đã nhận? Phần còn thiếu sẽ được báo cho thu mua và admin. PO không nhận thêm cho đến khi thu mua mở lại.', {
      title: 'NCC không giao thêm',
      danger: true,
      confirmText: 'Đóng PO',
    })
    if (!ok) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('receiver_close_short_po', { p_po_id: po.id, p_reason: closeReason })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast('Đã đóng PO và báo cho thu mua, admin.', 'ok')
    go('/receive')
  }

  async function confirmSave() {
    if (!po || !pending) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('receive_po', {
      p_po_id: po.id,
      p_lines: pending,
      p_note: note,
      p_invoice_no: invoiceNo,
      p_received_date: receivedDate,
      p_client_request_id: requestId,
    })
    setBusy(false)
    if (error) {
      setPending(null)
      return setError(error.message)
    }
    setDone(po.code)
    setPending(null)
    setRequestId(crypto.randomUUID())
  }

  if (done) {
    return (
      <div className="card done-card">
        <div className="ico">
          <CheckCircle2 size={44} />
        </div>
        <h2>Đã lưu phiếu nhận</h2>
        <p>Đã ghi nhận hàng cho {done}.</p>
        <button className="primary" autoFocus onClick={() => go('/receive')}>
          Nhận PO khác
        </button>
      </div>
    )
  }

  if (pending) {
    const rows = po.lines.map((l) => {
      const p = pending.find((x) => x.po_line_id === l.po_line_id)
      const okAfter = l.qty_ok_total + (p?.qty_ok ?? 0)
      const actualAfter = l.qty_actual_total + (p?.qty_actual ?? 0)
      return {
        l,
        p,
        short: Math.max(r3(l.qty_ordered - okAfter), 0),
        over: Math.max(r3(actualAfter - l.qty_ordered), 0),
        defect: p ? r3(p.qty_actual - p.qty_ok) : 0,
      }
    })
    const diff = rows.filter((r) => r.short > 0 || r.over > 0 || r.defect > 0).length
    return (
      <div className="form">
        <div className="page-head">
          <h2>Xác nhận lưu phiếu nhận {po.code}</h2>
        </div>
        <div className={diff ? 'banner bad' : 'banner ok'}>
          {diff ? `Có ${diff} dòng chênh lệch so với PO. Kiểm tra lại trước khi lưu.` : 'Tất cả các dòng nhận đủ theo PO.'}
        </div>
        <p className="muted" style={{ margin: '0 0 8px' }}>
          Ngày nhận hàng: <b>{fmtDate(receivedDate)}</b>  ·  Số hóa đơn: {invoiceNo.trim() === '' ? 'không có' : <b>{invoiceNo.trim()}</b>}
        </p>
        <table className="table receive-table">
          <thead>
            <tr>
              <th>Mặt hàng</th>
              <th className="num">SL PO</th>
              <th className="num">Nhận lần này</th>
              <th className="num">Trong đó đạt</th>
              <th>Chênh lệch</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ l, p, short, over, defect }) => (
              <tr key={l.po_line_id} className={short > 0 ? 'row-bad' : over > 0 || defect > 0 || (!p && l.qty_ordered > l.qty_ok_total) ? 'row-warn' : ''}>
                <td className="item-name c-name">
                  {l.item_name} <span className="muted">({l.unit})</span>
                </td>
                <td className="num c-ord" data-label="SL PO">
                  {fmtNum(l.qty_ordered)}
                </td>
                <td className="num c-actual" data-label="Nhận lần này">
                  {p ? fmtNum(p.qty_actual) : '—'}
                </td>
                <td className="num c-ok" data-label="Trong đó đạt">
                  {p ? fmtNum(p.qty_ok) : '—'}
                </td>
                <td className="c-diff">
                  {!p && l.qty_ordered > l.qty_ok_total && <span className="flag warn">Chưa nhận</span>}
                  {short > 0 && <span className="flag bad">Thiếu {fmtNum(short)}</span>}
                  {over > 0 && <span className="flag warn">Thừa {fmtNum(over)}</span>}
                  {defect > 0 && <span className="flag warn">Lỗi {fmtNum(defect)}</span>}
                  {p?.note && <span className="muted"> {p.note}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && <div className="banner bad">{error}</div>}
        <div className="sticky-bar">
          <button disabled={busy} className="big-btn" onClick={() => setPending(null)}>
            Quay lại sửa
          </button>
          <button className="primary big-btn" disabled={busy} onClick={confirmSave}>
            {busy ? 'Đang lưu...' : 'Xác nhận lưu'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="form" onSubmit={prepare}>
      <div className="page-head">
        <div>
          <a href="#/receive" className="back-link">
            <ArrowLeft size={14} /> Quay lại
          </a>
          <h2 className="od-title">
            {po.code} <StatusBadge status={po.status} />
          </h2>
        </div>
      </div>

      {po.status === 'cancelled' && <div className="banner bad">PO ĐÃ HỦY, không nhận hàng. Lý do: {po.cancel_reason}</div>}
      {(po.status === 'pending_approval' || po.status === 'rejected') && <div className="banner bad">PO chưa được duyệt, chưa nhận hàng.</div>}
      {po.version > 1 && <div className="banner">PO đã sửa {po.version - 1} lần. NCC có thể đang giữ bản cũ, hãy đối chiếu theo màn hình này.</div>}
      {po.status === 'completed' && <div className="banner ok">PO đã nhận đủ.</div>}
      {po.status === 'closed_short' && <div className="banner bad">PO đã đóng (còn thiếu), không nhận thêm.</div>}
      {profile.role !== 'receiver' && <div className="banner">Chỉ nhân viên kho mới ghi nhận hàng. Đây là bản xem.</div>}

      <div className="card">
        <div className="info-grid">
          <div>
            <div className="k">Nhà cung cấp</div>
            <div className="v">{po.supplier_name}</div>
          </div>
          <div>
            <div className="k">Ngày giao dự kiến</div>
            <div className="v">{fmtDate(po.expected_date)}</div>
          </div>
          {po.note && (
            <div>
              <div className="k">Ghi chú</div>
              <div className="v">{po.note}</div>
            </div>
          )}
        </div>
      </div>

      <table className="table receive-table">
        <thead>
          <tr>
            <th>Mặt hàng</th>
            <th className="num">SL PO</th>
            <th className="num">Đã nhận trước</th>
            {receivable && <th style={{ width: 150 }}>Nhận lần này</th>}
            {receivable && <th style={{ width: 150 }}>Trong đó đạt</th>}
            {receivable && <th>Ghi chú</th>}
          </tr>
        </thead>
        <tbody>
          {po.lines.map((l) => {
            const en = entries[l.po_line_id]
            const step = l.allow_decimal ? '0.001' : '1'
            const over = en && en.actual !== '' && l.qty_actual_total + Number(en.actual) > l.qty_ordered
            const okLess = !!en && en.actual !== '' && Number(en.ok === '' ? en.actual : en.ok) < Number(en.actual)
            const short = !!en && en.actual !== '' && l.qty_ok_total + Number(en.ok === '' ? en.actual : en.ok) < l.qty_ordered
            // Dòng đã nhận đủ ở lần trước (PO đang nhận một phần): khóa, không nhận thêm.
            const full = receivable && l.qty_ok_total >= l.qty_ordered
            return (
              <tr key={l.po_line_id} className={full ? 'row-done' : okLess ? 'row-bad' : over ? 'row-warn' : ''}>
                <td className="item-name c-name">
                  {l.item_name} <span className="muted">({l.unit})</span>
                  {full && <span className="flag ok">Đã nhận đủ</span>}
                  {short && !okLess && !over && <span className="flag warn">Chưa đủ</span>}
                </td>
                <td className="num c-ord" data-label="SL PO">
                  {fmtNum(l.qty_ordered)}
                </td>
                <td className="num c-recv" data-label="Đã nhận trước">
                  {fmtNum(l.qty_ok_total)}
                </td>
                {receivable && (
                  <td className="c-actual" data-label="Nhận lần này">
                    <input
                      className="qty-input"
                      type="number"
                      inputMode={l.allow_decimal ? 'decimal' : 'numeric'}
                      min="0"
                      step={step}
                      value={en?.actual ?? ''}
                      disabled={full}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setEntry(l.po_line_id, { actual: e.target.value })}
                    />
                    {over && <span className="flag warn">Vượt số đặt</span>}
                  </td>
                )}
                {receivable && (
                  <td className="c-ok" data-label="Trong đó đạt">
                    <input
                      className="qty-input"
                      type="number"
                      inputMode={l.allow_decimal ? 'decimal' : 'numeric'}
                      min="0"
                      step={step}
                      value={en?.ok ?? ''}
                      disabled={full}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setEntry(l.po_line_id, { ok: e.target.value, okTouched: true })}
                    />
                  </td>
                )}
                {receivable && (
                  <td className="c-note" data-label="Ghi chú">
                    <input
                      value={en?.note ?? ''}
                      disabled={full}
                      onChange={(e) => setEntry(l.po_line_id, { note: e.target.value })}
                      placeholder={okLess ? 'Bắt buộc: lý do hàng lỗi' : short ? 'Bắt buộc: lý do thiếu' : 'Thiếu / thừa / lỗi...'}
                      required={okLess || short}
                    />
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      {receivable && (
        <>
          <div className="card">
            <div className="grid3">
              <label>
                Ngày nhận hàng
                <DateInput value={receivedDate} min={earliestReceiveDate()} max={todayVN()} onChange={setReceivedDate} required />
              </label>
              <label>
                Số hóa đơn (không bắt buộc)
                <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="Nếu NCC giao kèm hóa đơn" />
              </label>
              <label>
                Ghi chú chung cho lần nhận
                <input value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </div>
            <p className="muted" style={{ margin: '8px 0 0' }}>
              Mặc định là hôm nay. Nếu hàng đã giao trước đó, chọn đúng ngày giao (tối đa {RECEIVE_BACKDATE_DAYS} ngày trước).
            </p>
          </div>
          {po.status === 'partially_received' && (
            <div className="card">
              <div className="section-title">NCC không giao thêm được phần còn thiếu?</div>
              <p className="muted" style={{ marginTop: 0 }}>
                Nếu NCC còn giao tiếp thì cứ để PO mở, lần sau nhận tiếp. Nếu không giao thêm được, đóng PO theo số đã nhận và báo cho thu mua và admin.
              </p>
              <label>
                Lý do (bắt buộc)
                <textarea rows={2} value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="VD: NCC hết hàng, báo không giao thêm" />
              </label>
              <div className="actions">
                <button type="button" className="danger" disabled={busy || closeReason.trim() === ''} onClick={closeShort}>
                  Đóng PO theo số thực nhận
                </button>
              </div>
            </div>
          )}
          {error && <div className="banner bad">{error}</div>}
          <div className="sticky-bar">
            <span className="muted">Mặc định đã điền đủ theo PO. Chỉ sửa các dòng khác với thực tế.</span>
            <button type="submit" className="primary big-btn" disabled={busy}>
              {busy ? 'Đang lưu...' : 'Xem lại trước khi lưu'}
            </button>
          </div>
        </>
      )}
      {!receivable && error && <div className="banner bad">{error}</div>}
    </form>
  )
}
