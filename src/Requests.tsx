import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ClipboardList, Flame, Plus, Search, SearchX, Trash2 } from 'lucide-react'
import { supabase } from './supabase'
import DateInput from './DateInput'
import { STATUS_LABEL, fmtDate, fmtDateTime, fmtNum, todayVN, type PoStatus } from './api'
import { Empty, Loading, useUI } from './ui'
import Combobox, { fold, type ComboOption } from './Combobox'

export type RequestLine = {
  id: number
  request_id: number
  request_code: string
  created_at: string
  requester: string | null
  item_id: number | null
  item_name: string
  unit: string | null
  quantity: number
  urgent: boolean
  note: string | null
  status: 'open' | 'ordered' | 'rejected' | 'cancelled'
  reject_reason: string | null
  po_id: number | null
  po_code: string | null
  po_status: PoStatus | null
  po_qty: number | null
  po_qty_ok: number | null
  needed_date: string | null
}

export const REQUEST_COLUMNS =
  'id, request_id, request_code, created_at, requester, item_id, item_name, unit, quantity, urgent, note, status, reject_reason, po_id, po_code, po_status, po_qty, po_qty_ok, needed_date'

type CatalogItem = { id: number; name: string; unit: string | null; code: string | null }
type Row = { key: number; item_id: string; name: string; quantity: string; unit: string; urgent: boolean; note: string }

let nextKey = 1
const emptyRow = (): Row => ({ key: nextKey++, item_id: '', name: '', quantity: '', unit: '', urgent: false, note: '' })

// Kho (nhận hàng) lên danh sách hàng cần mua cho thu mua, và theo dõi dòng nào đã lên PO.
export default function Requests() {
  const [items, setItems] = useState<CatalogItem[]>([])
  const [rows, setRows] = useState<Row[]>([emptyRow()])
  const [note, setNote] = useState('')
  const [neededDate, setNeededDate] = useState('')
  const [lines, setLines] = useState<RequestLine[] | null>(null)
  const [hideDone, setHideDone] = useState(true)
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | RequestLine['status']>('all')
  const [tab, setTab] = useState<'new' | 'track'>('new')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUI()

  const loadLines = useCallback(async () => {
    const { data, error } = await supabase
      .from('purchase_request_board')
      .select(REQUEST_COLUMNS)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(300)
    if (error) return setError(error.message)
    setLines(data as unknown as RequestLine[])
  }, [])

  useEffect(() => {
    supabase
      .from('items')
      .select('id, name, unit, code')
      .eq('active', true)
      .order('name')
      .then(({ data, error }) => (error ? setError(error.message) : setItems(data as CatalogItem[])))
    loadLines()
  }, [loadLines])

  const itemById = new Map(items.map((i) => [String(i.id), i]))
  const options: ComboOption[] = items.map((i) => ({ value: String(i.id), label: i.name, code: i.code }))

  function update(key: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const payload = rows.map((r) => ({
      item_id: r.item_id ? Number(r.item_id) : null,
      item_name: r.item_id ? (itemById.get(r.item_id)?.name ?? r.name) : r.name.trim(),
      unit: r.unit.trim(),
      quantity: Number(r.quantity),
      urgent: r.urgent,
      note: r.note,
      needed_date: neededDate || null,
    }))
    if (payload.some((p) => p.item_name === '')) return setError('Vui lòng nhập tên mặt hàng cho tất cả các dòng')
    if (!neededDate) return setError('Vui lòng chọn ngày mong muốn nhận hàng')
    setBusy(true)
    const { error } = await supabase.rpc('create_purchase_request', { p_note: note, p_lines: payload })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast('Đã gửi đề xuất cho thu mua.', 'ok')
    setRows([emptyRow()])
    setNote('')
    setNeededDate('')
    setTab('track')
    loadLines()
  }

  async function cancelLine(l: RequestLine) {
    const ok = await ui.confirm(`Hủy đề xuất "${l.item_name}"?`, { title: 'Hủy dòng đề xuất', confirmText: 'Hủy dòng', danger: true })
    if (!ok) return
    const { error } = await supabase.rpc('cancel_request_line', { p_line_id: l.id })
    if (error) return setError(error.message)
    loadLines()
  }

  const isDone = (l: RequestLine) => l.po_status === 'completed' || l.po_status === 'closed_short'
  const waiting = (lines ?? []).filter((l) => l.status === 'open').length
  const tokens = fold(q).split(' ').filter(Boolean)
  const matches = (l: RequestLine) => {
    if (tokens.length === 0) return true
    const hay = fold(`${l.item_name} ${l.request_code} ${l.po_code ?? ''} ${l.note ?? ''} ${l.requester ?? ''}`)
    return tokens.every((t) => hay.includes(t))
  }
  const shown = (lines ?? []).filter((l) => !(hideDone && isDone(l)) && (statusFilter === 'all' || l.status === statusFilter) && matches(l))
  const searching = q.trim() !== '' || statusFilter !== 'all'
  const groups: { code: string; created_at: string; requester: string | null; lines: RequestLine[] }[] = []
  for (const l of shown) {
    const g = groups.find((x) => x.code === l.request_code)
    if (g) g.lines.push(l)
    else groups.push({ code: l.request_code, created_at: l.created_at, requester: l.requester, lines: [l] })
  }

  return (
    <>
      <div className="page-head">
        <h2>Đề xuất mua hàng</h2>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        Ghi các mặt hàng kho cần mua, không cần chọn nhà cung cấp. Thu mua sẽ gom theo nhà cung cấp và lên PO. Hàng chưa có trong danh mục cứ gõ tên như bình thường.
      </p>
      <div className="subtabs">
        <button type="button" className={tab === 'new' ? 'on' : ''} onClick={() => setTab('new')}>
          Tạo đề xuất
        </button>
        <button type="button" className={tab === 'track' ? 'on' : ''} onClick={() => setTab('track')}>
          Theo dõi{waiting > 0 ? ` (${waiting} chờ thu mua)` : ''}
        </button>
      </div>

      {tab === 'new' && (
      <form className="card form" onSubmit={submit}>
        <div className="section-title">Phiếu đề xuất mới</div>
        <div className="req-list">
          {rows.map((r, idx) => (
            <div className="req-row" key={r.key}>
              <span className="line-no">{idx + 1}</span>
              <Combobox
                options={options}
                value={r.item_id}
                freeText={r.name}
                onFreeTextChange={(t) => update(r.key, { name: t })}
                onChange={(v) => update(r.key, { item_id: v, unit: v ? (itemById.get(v)?.unit ?? r.unit) : r.unit })}
                placeholder="Gõ tên hoặc mã mặt hàng..."
                emptyText="Không có trong danh mục, giữ nguyên tên bạn gõ."
                ariaLabel={`Mặt hàng dòng ${idx + 1}`}
                required
              />
              <div className="qty-group">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  step="0.001"
                  value={r.quantity}
                  onChange={(e) => update(r.key, { quantity: e.target.value })}
                  placeholder="Số lượng"
                  required
                  aria-label={`Số lượng dòng ${idx + 1}`}
                />
                <input
                  className="unit-field"
                  value={r.unit}
                  onChange={(e) => update(r.key, { unit: e.target.value })}
                  placeholder="ĐVT"
                  aria-label={`Đơn vị tính dòng ${idx + 1}`}
                />
              </div>
              <input value={r.note} onChange={(e) => update(r.key, { note: e.target.value })} placeholder="Ghi chú (không bắt buộc)" aria-label={`Ghi chú dòng ${idx + 1}`} />
              <label className="req-urgent">
                <input type="checkbox" checked={r.urgent} onChange={(e) => update(r.key, { urgent: e.target.checked })} />
                Gấp
              </label>
              <button
                type="button"
                className="icon-btn"
                title="Xóa dòng"
                aria-label={`Xóa dòng ${idx + 1}`}
                disabled={rows.length === 1}
                onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <button type="button" onClick={() => setRows((prev) => [...prev, emptyRow()])}>
            <Plus size={14} /> Thêm dòng
          </button>
        </div>
        <div className="grid2">
          <label>
            Ngày mong muốn nhận hàng (cho cả phiếu)
            <DateInput min={todayVN()} value={neededDate} onChange={setNeededDate} required />
          </label>
          <label>
            Ghi chú chung cho phiếu
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: kiểm kê cuối tuần" />
          </label>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Hàng nào cần ngày khác thì gửi phiếu này trước, rồi tạo phiếu mới cho nhóm hàng đó.
        </p>
        {error && <div className="banner bad">{error}</div>}
        <div className="actions" style={{ margin: 0 }}>
          <button className="primary" type="submit" disabled={busy}>
            {busy ? 'Đang gửi...' : 'Gửi cho thu mua'}
          </button>
        </div>
      </form>
      )}

      {tab === 'track' && (
      <>
      <div className="row-between">
        <h3 style={{ margin: 0 }}>Theo dõi</h3>
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
          Ẩn các dòng PO đã nhận xong
        </label>
      </div>
      <div className="toolbar">
        <div className="search-box grow">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hàng, mã phiếu, mã PO, ghi chú..." aria-label="Tìm trong theo dõi" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} aria-label="Trạng thái" style={{ width: 'auto', minWidth: 170 }}>
          <option value="all">Tất cả trạng thái</option>
          <option value="open">Chờ thu mua</option>
          <option value="ordered">Đã lên PO</option>
          <option value="rejected">Không mua</option>
        </select>
        {searching && (
          <button
            type="button"
            onClick={() => {
              setQ('')
              setStatusFilter('all')
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>
      {!lines && <Loading />}
      {lines && groups.length === 0 && (
        <div className="card">
          {searching ? (
            <Empty icon={SearchX} title="Không tìm thấy dòng nào" text="Thử từ khóa khác, hoặc bỏ tích 'Ẩn các dòng PO đã nhận xong'." />
          ) : (
            <Empty icon={ClipboardList} title="Chưa có đề xuất nào" />
          )}
        </div>
      )}
      {groups.map((g) => (
        <div key={g.code} className="card">
          <div className="row-between" style={{ margin: 0 }}>
            <b>{g.code}</b>
            <span className="muted">
              {g.requester} · {fmtDateTime(g.created_at)}
            </span>
          </div>
          <div className="req-track">
            {g.lines.map((l) => (
              <div key={l.id} className="req-track-row">
                <div className="req-track-name">
                  <b>{l.item_name}</b> <span className="muted">{fmtNum(l.quantity)} {l.unit}</span>
                  {l.urgent && (
                    <span className="flag bad">
                      <Flame size={12} /> Gấp
                    </span>
                  )}
                  {l.note && <div className="muted">{l.note}</div>}
                  {l.needed_date && <div className="muted">Cần ngày {fmtDate(l.needed_date)}</div>}
                </div>
                <div className="req-track-state">
                  {l.status === 'open' && (
                    <>
                      <span className="flag off">Chờ thu mua</span>
                      <button type="button" className="link" onClick={() => cancelLine(l)}>
                        Hủy
                      </button>
                    </>
                  )}
                  {l.status === 'ordered' && (
                    <>
                      <span className="flag ok">Đã lên PO {l.po_code}</span>
                      {l.po_status && <span className="muted">{STATUS_LABEL[l.po_status]}</span>}
                      {l.po_qty != null && (l.po_qty_ok ?? 0) > 0 && (
                        <span className="muted">
                          · đã nhận {fmtNum(l.po_qty_ok ?? 0)}/{fmtNum(l.po_qty)}
                        </span>
                      )}
                    </>
                  )}
                  {l.status === 'rejected' && (
                    <>
                      <span className="flag bad">Không mua</span>
                      <span className="muted">{l.reject_reason}</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      </>
      )}
    </>
  )
}
