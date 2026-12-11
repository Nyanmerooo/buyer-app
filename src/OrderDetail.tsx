import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarDays, Check, ChevronDown, ChevronUp, FileDown, Image as ImageIcon, Pencil, StickyNote, Store, User, X } from 'lucide-react'
import { supabase } from './supabase'
import {
  EVENT_LABEL,
  canCreatePo,
  canSeePrice,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  fmtPrice,
  fmtNum,
  go,
  qrUrl,
  type PoStatus,
  type Profile,
} from './api'
import { StatusBadge } from './OrderList'
import { renderPoImages } from './poImage'
import { imagesToPdf } from './pdf'
import { useUI, Loading } from './ui'

type Order = {
  id: number
  code: string
  status: PoStatus
  version: number
  expected_date: string
  note: string | null
  qr_token: string
  created_at: string
  cancel_reason: string | null
  replaced_by_po_id: number | null
  source_po_id: number | null
  handled_at: string | null
  handled_note: string | null
  suppliers: { name: string; phone: string | null; address: string | null } | null
  creator: { full_name: string } | null
  handler: { full_name: string } | null
}

type Progress = {
  po_line_id: number
  item_name: string
  unit: string
  qty_ordered: number
  qty_actual_total: number
  qty_ok_total: number
  qty_short: number
  qty_over: number
  qty_defect: number
}

type Receipt = { id: number; received_at: string; note: string | null; invoice_no: string | null; profiles: { full_name: string } | null }
type ReceiptLine = { id: number; receipt_id: number; po_line_id: number; qty_actual: number; qty_ok: number; note: string | null }
type EventRow = { id: number; action: string; comment: string | null; created_at: string; profiles: { full_name: string } | null }
type Link = { id: number; code: string }

const EDITABLE: PoStatus[] = ['created', 'pending_approval', 'rejected']

// Thanh tiến trình trạng thái PO. Trạng thái kết thúc bất thường hiện màu đỏ.
function Stepper({ status }: { status: PoStatus }) {
  const labels = ['Tạo PO', 'Chờ giao', 'Nhận hàng', 'Hoàn tất']
  let done = -1
  let current = -1
  let bad = -1
  switch (status) {
    case 'pending_approval':
      current = 0
      labels[0] = 'Chờ duyệt'
      break
    case 'rejected':
      bad = 0
      labels[0] = 'Bị từ chối'
      break
    case 'created':
      done = 0
      current = 1
      break
    case 'partially_received':
      done = 1
      current = 2
      break
    case 'completed':
      done = 3
      break
    case 'closed_short':
      done = 1
      bad = 2
      labels[2] = 'Đóng thiếu'
      break
    case 'cancelled':
      done = 0
      bad = 1
      labels[1] = 'Đã hủy'
      break
  }
  return (
    <div className="stepper">
      {labels.map((label, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center' }}>
          <div className={`step${i <= done ? ' done' : ''}${i === current ? ' current' : ''}${i === bad ? ' bad' : ''}`}>
            <span className="dot">{i === bad ? <X size={14} /> : i <= done ? <Check size={14} /> : i + 1}</span>
            {label}
          </div>
          {i < labels.length - 1 && <span className={`step-line${i < done ? ' done' : ''}`} />}
        </div>
      ))}
    </div>
  )
}

export default function OrderDetail({ orderId, profile }: { orderId: number; profile: Profile }) {
  const [order, setOrder] = useState<Order | null>(null)
  const [lines, setLines] = useState<Progress[]>([])
  const [prices, setPrices] = useState<Record<number, number>>({})
  const [vats, setVats] = useState<Record<number, number>>({})
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [receiptLines, setReceiptLines] = useState<ReceiptLine[]>([])
  const [events, setEvents] = useState<EventRow[]>([])
  const [replacedBy, setReplacedBy] = useState<Link | null>(null)
  const [sourceOf, setSourceOf] = useState<Link | null>(null)
  const [children, setChildren] = useState<Link[]>([])
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [images, setImages] = useState<string[]>([])
  const [editing, setEditing] = useState<{ id: number; actual: string; ok: string; reason: string } | null>(null)
  const [special, setSpecial] = useState(false)
  const [history, setHistory] = useState(false)
  const showPrice = canSeePrice(profile.role)
  const ui = useUI()

  async function load() {
    const [o, l, r, e, ch] = await Promise.all([
      supabase
        .from('purchase_orders')
        .select(
          'id, code, status, version, expected_date, note, qr_token, created_at, cancel_reason, replaced_by_po_id, source_po_id, handled_at, handled_note, suppliers(name, phone, address), creator:profiles!created_by(full_name), handler:profiles!handled_by(full_name)',
        )
        .eq('id', orderId)
        .maybeSingle(),
      supabase.from('po_line_progress').select('*').eq('po_id', orderId).order('po_line_id'),
      supabase.from('receipts').select('id, received_at, note, invoice_no, profiles(full_name)').eq('po_id', orderId).order('id'),
      supabase.from('po_events').select('id, action, comment, created_at, profiles(full_name)').eq('po_id', orderId).order('id'),
      supabase.from('purchase_orders').select('id, code, status, replaced_by_po_id, source_po_id').or(`replaced_by_po_id.eq.${orderId},source_po_id.eq.${orderId}`),
    ])
    const err = o.error ?? l.error ?? r.error ?? e.error ?? ch.error
    if (err) return setError(err.message)
    if (!o.data) return setError('Không tìm thấy PO hoặc bạn không có quyền xem.')
    const ord = o.data as unknown as Order
    const progress = (l.data ?? []) as Progress[]
    const rcs = (r.data ?? []) as unknown as Receipt[]
    setOrder(ord)
    setLines(progress)
    setReceipts(rcs)
    setEvents((e.data ?? []) as unknown as EventRow[])
    const related = (ch.data ?? []) as { id: number; code: string; status: PoStatus; replaced_by_po_id: number | null; source_po_id: number | null }[]
    setChildren(related.filter((x) => x.source_po_id === orderId && x.status !== 'cancelled').map((x) => ({ id: x.id, code: x.code })))

    const [rb, so] = await Promise.all([
      ord.replaced_by_po_id
        ? supabase.from('purchase_orders').select('id, code').eq('id', ord.replaced_by_po_id).maybeSingle()
        : Promise.resolve({ data: null }),
      ord.source_po_id
        ? supabase.from('purchase_orders').select('id, code').eq('id', ord.source_po_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    setReplacedBy(rb.data as Link | null)
    setSourceOf(so.data as Link | null)

    if (rcs.length) {
      const { data } = await supabase
        .from('receipt_lines')
        .select('id, receipt_id, po_line_id, qty_actual, qty_ok, note')
        .in('receipt_id', rcs.map((x) => x.id))
        .order('id')
      setReceiptLines((data ?? []) as ReceiptLine[])
    } else {
      setReceiptLines([])
    }

    if (showPrice && progress.length) {
      const { data } = await supabase
        .from('po_line_prices')
        .select('po_line_id, unit_price, vat_rate')
        .in('po_line_id', progress.map((x) => x.po_line_id))
      setPrices(Object.fromEntries((data ?? []).map((p) => [p.po_line_id, Number(p.unit_price)])))
      setVats(Object.fromEntries((data ?? []).filter((p) => p.vat_rate !== null).map((p) => [p.po_line_id, Number(p.vat_rate)])))
    }
  }

  useEffect(() => {
    load()
  }, [orderId])

  async function run(fn: string, args: Record<string, unknown>, confirmText: string) {
    const danger = ['cancel_po', 'close_short_po', 'reject_po'].includes(fn)
    if (!(await ui.confirm(confirmText, { danger, confirmText: 'Xác nhận' }))) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc(fn, { p_po_id: orderId, ...args })
    setBusy(false)
    if (error) return setError(error.message)
    setReason('')
    setImages([])
    ui.toast('Đã cập nhật PO.', 'ok')
    load()
  }

  async function saveCorrection() {
    if (!editing) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('correct_receipt_line', {
      p_receipt_line_id: editing.id,
      p_qty_actual: Number(editing.actual),
      p_qty_ok: Number(editing.ok),
      p_reason: editing.reason,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setEditing(null)
    ui.toast('Đã sửa số liệu phiếu nhận.', 'ok')
    load()
  }

  async function makeImages() {
    if (!order) return
    setImages(await renderPoImages(poImageData(order)))
  }

  async function downloadPdf() {
    if (!order) return
    setBusy(true)
    try {
      const blob = await imagesToPdf(await renderPoImages(poImageData(order), { scale: 2, format: 'jpeg' }))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${order.code}.pdf`
      a.click()
      URL.revokeObjectURL(a.href)
    } catch {
      ui.toast('Không tạo được file PDF. Vui lòng thử lại.', 'bad')
    }
    setBusy(false)
  }

  const poImageData = (o: Order) => ({
    code: o.code,
    version: o.version,
    supplierName: o.suppliers?.name ?? '',
    supplierAddress: o.suppliers?.address ?? null,
    supplierPhone: o.suppliers?.phone ?? null,
    expectedDate: o.expected_date,
    note: o.note,
    qrText: qrUrl(o.qr_token),
    lines: lines.map((l) => ({ name: l.item_name, unit: l.unit, quantity: l.qty_ordered })),
  })

  async function copyImage(src: string) {
    try {
      const blob = await (await fetch(src)).blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      ui.toast('Đã sao chép ảnh. Dán (Ctrl+V) vào Zalo để gửi NCC.', 'ok')
    } catch {
      ui.toast('Trình duyệt không cho sao chép ảnh. Vui lòng bấm "Tải ảnh".', 'bad')
    }
  }

  if (error && !order) return <div className="banner bad">{error}</div>
  if (!order) return <Loading />

  const s = order.status
  const isPurchaser = canCreatePo(profile.role)
  const isAdmin = profile.role === 'admin'
  const noReceipts = receipts.length === 0
  const canEdit = isPurchaser && EDITABLE.includes(s) && noReceipts
  const canCancel = canEdit
  const canShort = isPurchaser && s === 'partially_received'
  const canMakeShort = isPurchaser && (s === 'partially_received' || (s === 'closed_short' && children.length === 0))
  const canReopen = isPurchaser && s === 'closed_short' && children.length === 0
  const canReplace = isPurchaser && s === 'cancelled' && !order.replaced_by_po_id
  const canImage = isPurchaser && (s === 'created' || s === 'partially_received')
  const canApprove = isAdmin && s === 'pending_approval'
  const canHandle = isAdmin && (s === 'partially_received' || s === 'closed_short')
  const canCorrect = isAdmin && receipts.length > 0
  const needsReason = canCancel || canShort || canApprove || canHandle || canReopen
  const showSpecial = special || canApprove || (canHandle && !order.handled_at)
  const specialActions = [canCancel && 'hủy PO', canShort && 'đóng thiếu', canApprove && 'duyệt / từ chối', canHandle && 'đánh dấu đã xử lý', canReopen && 'mở lại PO'].filter(Boolean).join(', ')
  const hasReceipt = receipts.length > 0
  // Có phiếu nhận thì tính tiền theo số đạt thực nhận (khớp file MISA), chưa nhận thì theo số đặt.
  const unitPrice = (l: Progress) => prices[l.po_line_id] ?? 0
  const lineAmount = (l: Progress) => Math.round((hasReceipt ? l.qty_ok_total : l.qty_ordered) * unitPrice(l))
  const poAmount = (l: Progress) => Math.round(l.qty_ordered * unitPrice(l))
  const total = lines.reduce((sum, l) => sum + lineAmount(l), 0)
  const poTotal = lines.reduce((sum, l) => sum + poAmount(l), 0)
  const vatTotal = lines.reduce((sum, l) => (vats[l.po_line_id] === undefined ? sum : sum + Math.round((lineAmount(l) * vats[l.po_line_id]) / 100)), 0)
  const hasVat = lines.some((l) => vats[l.po_line_id] !== undefined)
  const lastReject = [...events].reverse().find((x) => x.action === 'reject')
  const khoReport = [...events].reverse().find((x) => x.action === 'receiver_close_short')
  const itemName = (poLineId: number) => lines.find((l) => l.po_line_id === poLineId)?.item_name ?? ''

  return (
    <>
      <div className="page-head">
        <div>
          <a href="#/" className="back-link">
            <ArrowLeft size={14} /> Danh sách PO
          </a>
          <h2 className="od-title">
            {order.code}
            {order.version > 1 && <small>(v{order.version})</small>}
            <StatusBadge status={s} />
          </h2>
        </div>
        <div className="action-bar">
          {canImage && (
            <button disabled={busy} onClick={makeImages}>
              <ImageIcon size={16} /> Tạo ảnh PO + QR
            </button>
          )}
          {canImage && (
            <button disabled={busy} onClick={downloadPdf}>
              <FileDown size={16} /> Tải PDF
            </button>
          )}
          {canEdit && (
            <button onClick={() => go(`/po/${order.id}/edit`)}>
              <Pencil size={16} /> Sửa PO
            </button>
          )}
          {canApprove && (
            <button className="primary" disabled={busy} onClick={() => run('approve_po', {}, 'Duyệt PO này?')}>
              Duyệt PO
            </button>
          )}
          {canMakeShort && (
            <button className="primary" onClick={() => go(`/new/short/${order.id}`)}>
              Tạo PO cho phần thiếu
            </button>
          )}
          {canReplace && (
            <button className="primary" onClick={() => go(`/new/replace/${order.id}`)}>
              Tạo PO thay thế
            </button>
          )}
        </div>
      </div>

      <Stepper status={s} />

      {s === 'pending_approval' && <div className="banner warn">PO đang chờ duyệt, chưa có hiệu lực.</div>}
      {s === 'rejected' && <div className="banner bad">PO bị từ chối. Lý do: {lastReject?.comment}. Sửa PO để gửi duyệt lại, hoặc hủy.</div>}
      {s === 'cancelled' && (
        <div className="banner bad">
          PO đã hủy. Lý do: {order.cancel_reason}
          {replacedBy && (
            <>
              {' '}
              · Thay bằng <a href={`#/po/${replacedBy.id}`}>{replacedBy.code}</a>
            </>
          )}
        </div>
      )}
      {s === 'closed_short' && children.length > 0 && (
        <div className="banner">
          Phần thiếu đã chuyển sang{' '}
          {children.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <a href={`#/po/${c.id}`}>{c.code}</a>
            </span>
          ))}
        </div>
      )}
      {s === 'closed_short' && khoReport && (
        <div className="banner warn">
          Kho báo NCC không giao thêm ({khoReport.profiles?.full_name}, {fmtDateTime(khoReport.created_at)}). Lý do: {khoReport.comment}
        </div>
      )}
      {sourceOf && (
        <div className="banner">
          PO này mua bù phần thiếu của <a href={`#/po/${sourceOf.id}`}>{sourceOf.code}</a>
        </div>
      )}
      {order.handled_at && (
        <div className="banner ok">
          Đã xử lý bởi {order.handler?.full_name} lúc {fmtDateTime(order.handled_at)}
          {order.handled_note && <>: {order.handled_note}</>}
        </div>
      )}

      <div className="card">
        <div className="info-grid">
          <div className="info-item">
            <span className="ico">
              <Store size={18} />
            </span>
            <div>
              <div className="k">Nhà cung cấp</div>
              <div className="v">{order.suppliers?.name}</div>
              {order.suppliers?.phone && <div className="sub">{order.suppliers.phone}</div>}
            </div>
          </div>
          <div className="info-item">
            <span className="ico">
              <CalendarDays size={18} />
            </span>
            <div>
              <div className="k">Ngày giao dự kiến</div>
              <div className="v">{fmtDate(order.expected_date)}</div>
              {hasReceipt && (
                <div className="sub">
                  Nhận thực tế: {[...new Set(receipts.map((r) => fmtDate(r.received_at)))].join(', ')}
                </div>
              )}
            </div>
          </div>
          <div className="info-item">
            <span className="ico">
              <User size={18} />
            </span>
            <div>
              <div className="k">Người tạo</div>
              <div className="v">{order.creator?.full_name}</div>
              <div className="sub">{fmtDateTime(order.created_at)}</div>
            </div>
          </div>
          <div className="info-item">
            <span className="ico">
              <StickyNote size={18} />
            </span>
            <div>
              <div className="k">Ghi chú</div>
              <div className="v">{order.note ?? <span className="muted">Không có</span>}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="card flush">
        <div className="card-head">
          <div className="section-title" style={{ margin: 0 }}>
            <span>Mặt hàng</span>
            <span className="flag off">{lines.length} dòng</span>
          </div>
        </div>
        <div className="table-scroll"><table className="table">
          <thead>
            <tr>
              <th style={{ width: 48 }}>#</th>
              <th>Mặt hàng</th>
              <th style={{ width: 90 }}>ĐVT</th>
              <th className="num">SL PO</th>
              <th className="num">Thực tế</th>
              <th className="num">Đạt</th>
              <th className="num">Thiếu</th>
              {showPrice && <th className="num">Đơn giá</th>}
              {showPrice && <th className="num">Thuế</th>}
              {showPrice && <th className="num">{hasReceipt ? 'Thành tiền (theo số đạt)' : 'Thành tiền'}</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.po_line_id}>
                <td className="muted">{i + 1}</td>
                <td style={{ minWidth: 150 }}>
                  <b>{l.item_name}</b>
                </td>
                <td>{l.unit}</td>
                <td className="num">
                  <b>{fmtNum(l.qty_ordered)}</b>
                </td>
                <td className="num">
                  {hasReceipt ? fmtNum(l.qty_actual_total) : <span className="muted">—</span>}
                  {l.qty_over > 0 && <span className="flag warn">Thừa {fmtNum(l.qty_over)}</span>}
                </td>
                <td className="num">
                  {hasReceipt ? fmtNum(l.qty_ok_total) : <span className="muted">—</span>}
                  {l.qty_defect > 0 && <span className="flag warn">Lỗi {fmtNum(l.qty_defect)}</span>}
                </td>
                <td className="num">{l.qty_short > 0 && hasReceipt ? <span className="flag bad">{fmtNum(l.qty_short)}</span> : <span className="muted">—</span>}</td>
                {showPrice && <td className="num">{fmtPrice(prices[l.po_line_id] ?? 0)}</td>}
                {showPrice && <td className="num">{vats[l.po_line_id] !== undefined ? `${vats[l.po_line_id]}%` : <span className="muted">—</span>}</td>}
                {showPrice && (
                  <td className="num">
                    <b>{fmtMoney(lineAmount(l))}</b>
                    {hasReceipt && lineAmount(l) !== poAmount(l) && <div className="muted" style={{ fontSize: 12 }}>PO: {fmtMoney(poAmount(l))}</div>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {showPrice && (
            <tfoot>
              {hasReceipt && total !== poTotal && (
                <tr>
                  <td colSpan={9} className="num muted">
                    Tổng theo PO ban đầu
                  </td>
                  <td className="num muted">{fmtMoney(poTotal)}</td>
                </tr>
              )}
              <tr>
                <td colSpan={9} className="num">
                  {hasReceipt ? 'Tổng cộng (theo số đạt thực nhận)' : 'Tổng cộng'}
                </td>
                <td className="num">
                  <b>{fmtMoney(total)}</b>
                </td>
              </tr>
              {hasVat && (
                <tr>
                  <td colSpan={9} className="num">
                    Tiền thuế GTGT (thành tiền × % thuế)
                  </td>
                  <td className="num">
                    <b>{fmtMoney(vatTotal)}</b>
                  </td>
                </tr>
              )}
            </tfoot>
          )}
        </table></div>
      </div>

      {error && <div className="banner bad">{error}</div>}

      {needsReason && (
        <div className="card">
          <button type="button" className="collapse-head" aria-expanded={showSpecial} onClick={() => setSpecial(!showSpecial)}>
            <span>
              <b>Xử lý đặc biệt</b>
              <span className="muted"> {specialActions}</span>
            </span>
            {showSpecial ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
          {showSpecial && (
            <div style={{ marginTop: 12 }}>
              <label className="form">
                Lý do / ghi chú (bắt buộc khi hủy PO, đóng thiếu, từ chối; ghi chú khi đánh dấu đã xử lý)
                <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <div className="action-bar" style={{ marginTop: 12 }}>
                {canHandle && (
                  <button disabled={busy} onClick={() => run('mark_po_handled', { p_note: reason }, 'Đánh dấu PO thiếu này đã xử lý?')}>
                    {order.handled_at ? 'Cập nhật ghi chú đã xử lý' : 'Đánh dấu đã xử lý'}
                  </button>
                )}
                {canReopen && (
                  <button disabled={busy} onClick={() => run('reopen_po', { p_reason: reason }, 'Mở lại PO để kho nhận tiếp phần còn thiếu?')}>
                    Mở lại PO để nhận tiếp
                  </button>
                )}
                {canApprove && (
                  <button className="danger" disabled={busy} onClick={() => run('reject_po', { p_reason: reason }, 'Từ chối PO này?')}>
                    Từ chối
                  </button>
                )}
                {canShort && (
                  <button className="danger" disabled={busy} onClick={() => run('close_short_po', { p_reason: reason }, 'Đóng PO còn thiếu hàng (không mua bù)? Không nhận thêm sau khi đóng.')}>
                    Đóng thiếu (không mua bù)
                  </button>
                )}
                {canCancel && (
                  <button className="danger" disabled={busy} onClick={() => run('cancel_po', { p_reason: reason }, 'Hủy PO này? QR của PO sẽ báo "PO đã hủy".')}>
                    Hủy PO
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {images.length > 0 && (
        <div className="card">
          <div className="section-title">Ảnh PO gửi nhà cung cấp</div>
          <p className="muted">{images.length} ảnh. Dán từng ảnh vào Zalo (mỗi lần copy một ảnh). Mỗi ảnh đều có QR.</p>
          {images.map((src, i) => (
            <div key={i} style={{ marginBottom: 16 }}>
              <div className="actions">
                <button className="primary" onClick={() => copyImage(src)}>
                  Sao chép ảnh {i + 1}/{images.length}
                </button>
                <a className="button" href={src} download={`${order.code}-${i + 1}.png`}>
                  Tải ảnh
                </a>
              </div>
              <img src={src} alt={`PO ${order.code} trang ${i + 1}`} className="po-image" />
            </div>
          ))}
        </div>
      )}

      {receipts.length > 0 && (
        <>
          <h3>Các lần nhận hàng</h3>
          {receipts.map((r) => (
            <div key={r.id} className="card">
              <div className="section-title" style={{ marginBottom: 6 }}>
                <span>
                  {fmtDateTime(r.received_at)} <span className="muted">· {r.profiles?.full_name}</span>
                </span>
              </div>
              {r.invoice_no && <div className="muted" style={{ marginBottom: 8 }}>Số hóa đơn: <b>{r.invoice_no}</b></div>}
              {r.note && <div className="comment" style={{ marginBottom: 8 }}>“{r.note}”</div>}
              <div className="table-scroll"><table className="table">
                <thead>
                  <tr>
                    <th>Mặt hàng</th>
                    <th className="num">Thực tế</th>
                    <th className="num">Đạt</th>
                    <th>Ghi chú</th>
                    {canCorrect && <th />}
                  </tr>
                </thead>
                <tbody>
                  {receiptLines
                    .filter((x) => x.receipt_id === r.id)
                    .map((x) =>
                      editing?.id === x.id ? (
                        <tr key={x.id}>
                          <td>{itemName(x.po_line_id)}</td>
                          <td>
                            <input type="number" min="0" step="0.001" value={editing.actual} onChange={(e) => setEditing({ ...editing, actual: e.target.value })} />
                          </td>
                          <td>
                            <input type="number" min="0" step="0.001" value={editing.ok} onChange={(e) => setEditing({ ...editing, ok: e.target.value })} />
                          </td>
                          <td>
                            <input placeholder="Lý do sửa (bắt buộc)" value={editing.reason} onChange={(e) => setEditing({ ...editing, reason: e.target.value })} />
                          </td>
                          <td>
                            <button className="primary" disabled={busy} onClick={saveCorrection}>
                              Lưu
                            </button>{' '}
                            <button className="link" onClick={() => setEditing(null)}>
                              Hủy
                            </button>
                          </td>
                        </tr>
                      ) : (
                        <tr key={x.id}>
                          <td>{itemName(x.po_line_id)}</td>
                          <td className="num">{fmtNum(x.qty_actual)}</td>
                          <td className="num">{fmtNum(x.qty_ok)}</td>
                          <td>{x.note}</td>
                          {canCorrect && (
                            <td>
                              <button className="link" onClick={() => setEditing({ id: x.id, actual: String(x.qty_actual), ok: String(x.qty_ok), reason: '' })}>
                                Sửa
                              </button>
                            </td>
                          )}
                        </tr>
                      ),
                    )}
                </tbody>
              </table></div>
            </div>
          ))}
        </>
      )}

      <div className="card">
        <button type="button" className="collapse-head" aria-expanded={history} onClick={() => setHistory(!history)}>
          <b>Lịch sử ({events.length})</b>
          {history ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
        {history && (
          <ul className="timeline" style={{ margin: '12px 0 0' }}>
            {events.map((ev) => (
              <li key={ev.id}>
                <span className="muted">{fmtDateTime(ev.created_at)}</span> · <b>{EVENT_LABEL[ev.action] ?? ev.action}</b> · {ev.profiles?.full_name}
                {ev.comment && <div className="comment">“{ev.comment}”</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
