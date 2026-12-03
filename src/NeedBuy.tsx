import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Flame } from 'lucide-react'
import { supabase } from './supabase'
import { fmtDate, fmtDateTime, fmtNum, go } from './api'
import { Empty, Loading, useUI } from './ui'
import Combobox, { type ComboOption } from './Combobox'
import { REQUEST_COLUMNS, type RequestLine } from './Requests'

type Supplier = { id: number; name: string; code: string | null }
type CatalogItem = { id: number; name: string; code: string | null }

const NONE = 'none'

// Hàng kho cần mua đang chờ, tự gom theo nhà cung cấp để thu mua lên PO từng nhóm.
export default function NeedBuy({ canAct }: { canAct: boolean }) {
  const [lines, setLines] = useState<RequestLine[] | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [items, setItems] = useState<CatalogItem[]>([])
  // item_id -> các NCC đã từng bán mặt hàng đó; item_id -> NCC của PO gần nhất.
  const [sellers, setSellers] = useState<Map<number, Set<number>>>(new Map())
  const [lastSupplier, setLastSupplier] = useState<Map<number, number>>(new Map())
  const [assign, setAssign] = useState<Record<number, string>>({})
  const [unchecked, setUnchecked] = useState<Set<number>>(new Set())
  const [rejecting, setRejecting] = useState<{ id: number; reason: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUI()

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('purchase_request_board')
      .select(REQUEST_COLUMNS)
      .eq('status', 'open')
      .order('urgent', { ascending: false })
      .order('needed_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
    if (error) return setError(error.message)
    const list = data as unknown as RequestLine[]
    setLines(list)

    const itemIds = [...new Set(list.map((l) => l.item_id).filter((x): x is number => x !== null))]
    if (itemIds.length === 0) {
      setSellers(new Map())
      setLastSupplier(new Map())
      return
    }
    const [si, hist] = await Promise.all([
      supabase.from('supplier_items').select('supplier_id, item_id').in('item_id', itemIds),
      supabase.from('po_lines').select('item_id, purchase_orders!inner(supplier_id)').in('item_id', itemIds).order('id', { ascending: false }).limit(2000),
    ])
    const err = si.error ?? hist.error
    if (err) return setError(err.message)
    const sm = new Map<number, Set<number>>()
    for (const r of si.data as { supplier_id: number; item_id: number }[]) {
      if (!sm.has(r.item_id)) sm.set(r.item_id, new Set())
      sm.get(r.item_id)?.add(r.supplier_id)
    }
    const last = new Map<number, number>()
    for (const r of hist.data as unknown as { item_id: number; purchase_orders: { supplier_id: number } | { supplier_id: number }[] }[]) {
      const po = Array.isArray(r.purchase_orders) ? r.purchase_orders[0] : r.purchase_orders
      if (po && !last.has(r.item_id)) last.set(r.item_id, po.supplier_id)
    }
    setSellers(sm)
    setLastSupplier(last)
  }, [])

  useEffect(() => {
    Promise.all([
      supabase.from('suppliers').select('id, name, code').eq('active', true).order('name'),
      supabase.from('items').select('id, name, code').eq('active', true).order('name'),
    ]).then(([s, it]) => {
      if (s.error ?? it.error) return setError((s.error ?? it.error)?.message ?? '')
      setSuppliers(s.data as Supplier[])
      setItems(it.data as CatalogItem[])
    })
    load()
  }, [load])

  const supplierName = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers])
  const itemOptions: ComboOption[] = items.map((i) => ({ value: String(i.id), label: i.name, code: i.code }))
  const supplierOptions: ComboOption[] = suppliers.map((s) => ({ value: String(s.id), label: s.name, code: s.code }))

  // NCC mặc định: chỉ một NCC bán thì lấy NCC đó; nhiều NCC thì lấy NCC của PO gần nhất.
  function suggested(l: RequestLine): string {
    if (l.item_id === null) return NONE
    const set = sellers.get(l.item_id)
    const active = [...(set ?? [])].filter((id) => supplierName.has(id))
    if (active.length === 1) return String(active[0])
    const last = lastSupplier.get(l.item_id)
    if (last !== undefined && active.includes(last)) return String(last)
    return NONE
  }
  const supplierOf = (l: RequestLine) => assign[l.id] ?? suggested(l)

  const groups = useMemo(() => {
    const map = new Map<string, RequestLine[]>()
    for (const l of lines ?? []) {
      const k = (assign[l.id] ?? suggested(l)) || NONE
      if (!map.has(k)) map.set(k, [])
      map.get(k)?.push(l)
    }
    const keys = [...map.keys()].sort((a, b) => {
      if (a === NONE) return -1
      if (b === NONE) return 1
      return (supplierName.get(Number(a)) ?? '').localeCompare(supplierName.get(Number(b)) ?? '', 'vi')
    })
    return keys.map((k) => ({ key: k, lines: map.get(k) ?? [] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, assign, sellers, lastSupplier, supplierName])

  function toggle(id: number) {
    setUnchecked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function createPo(supplierKey: string, ls: RequestLine[]) {
    const ids = ls.filter((l) => !unchecked.has(l.id)).map((l) => l.id)
    if (ids.length === 0) return setError('Chưa chọn dòng nào để lên PO')
    go(`/new/request/${ids.join('-')}/${supplierKey}`)
  }

  async function linkItem(l: RequestLine, itemId: string) {
    if (!itemId) return
    setBusy(true)
    const { error } = await supabase.rpc('set_request_line_item', { p_line_id: l.id, p_item_id: Number(itemId) })
    setBusy(false)
    if (error) return setError(error.message)
    await load()
  }

  async function reject() {
    if (!rejecting) return
    setBusy(true)
    const { error } = await supabase.rpc('reject_request_line', { p_line_id: rejecting.id, p_reason: rejecting.reason })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast('Đã từ chối dòng đề xuất.', 'ok')
    setRejecting(null)
    await load()
  }

  if (!lines) return error ? <div className="banner bad">{error}</div> : <Loading />

  return (
    <>
      <div className="page-head">
        <h2>Kho đề xuất mua</h2>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        Kho lên danh sách hàng cần mua mới (chưa có PO), tự gom theo nhà cung cấp đã từng bán mặt hàng đó. Đổi nhà cung cấp ở từng dòng nếu cần, bỏ tick dòng chưa mua, rồi bấm Tạo PO ở từng nhóm.
      </p>
      {error && <div className="banner bad">{error}</div>}
      {groups.length === 0 && (
        <div className="card">
          <Empty icon={CheckCircle2} title="Không có hàng nào đang chờ mua" />
        </div>
      )}
      {groups.map((g) => {
        const picked = g.lines.filter((l) => !unchecked.has(l.id)).length
        return (
          <div key={g.key} className="card">
            <div className="row-between" style={{ margin: 0 }}>
              <div className="section-title" style={{ margin: 0 }}>
                <span>{g.key === NONE ? 'Chưa chọn nhà cung cấp' : supplierName.get(Number(g.key))}</span>
                <span className="flag off">{g.lines.length} dòng</span>
              </div>
              {canAct && g.key !== NONE && (
                <button className="primary" onClick={() => createPo(g.key, g.lines)} disabled={picked === 0}>
                  Tạo PO ({picked} dòng)
                </button>
              )}
            </div>
            <div className="req-track">
              {g.lines.map((l) => (
                <div key={l.id} className="need-row">
                  <div className="need-main">
                    {canAct && g.key !== NONE && <input type="checkbox" checked={!unchecked.has(l.id)} onChange={() => toggle(l.id)} aria-label={`Chọn ${l.item_name}`} />}
                    <div>
                      <div>
                        <b>{l.item_name}</b> <span className="muted">{fmtNum(l.quantity)} {l.unit}</span>
                        {l.urgent && (
                          <span className="flag bad">
                            <Flame size={12} /> Gấp
                          </span>
                        )}
                        {l.item_id === null && <span className="flag warn">Chưa có trong danh mục</span>}
                        {l.needed_date && <span className="flag off">Cần ngày {fmtDate(l.needed_date)}</span>}
                      </div>
                      <div className="muted">
                        {l.request_code} · {l.requester} · {fmtDateTime(l.created_at)}
                        {l.note ? ` · ${l.note}` : ''}
                      </div>
                    </div>
                  </div>
                  {canAct && (
                    <div className="need-actions">
                      {l.item_id === null && (
                        <Combobox options={itemOptions} value="" onChange={(v) => linkItem(l, v)} placeholder="Gắn với mặt hàng trong danh mục..." ariaLabel={`Gắn mặt hàng cho ${l.item_name}`} />
                      )}
                      <Combobox
                        options={supplierOptions}
                        value={supplierOf(l) === NONE ? '' : supplierOf(l)}
                        onChange={(v) => setAssign((prev) => ({ ...prev, [l.id]: v || NONE }))}
                        placeholder="Gõ mã hoặc tên nhà cung cấp..."
                        ariaLabel={`Nhà cung cấp cho ${l.item_name}`}
                      />
                      <button className="link" disabled={busy} onClick={() => setRejecting({ id: l.id, reason: '' })}>
                        Từ chối
                      </button>
                    </div>
                  )}
                  {rejecting?.id === l.id && (
                    <div className="need-reject">
                      <input
                        autoFocus
                        value={rejecting.reason}
                        onChange={(e) => setRejecting({ id: l.id, reason: e.target.value })}
                        placeholder="Lý do không mua (bắt buộc, kho sẽ thấy)"
                      />
                      <button className="primary" disabled={busy || rejecting.reason.trim() === ''} onClick={reject}>
                        Từ chối dòng này
                      </button>
                      <button onClick={() => setRejecting(null)}>Hủy</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {g.key === NONE && <p className="muted" style={{ marginBottom: 0 }}>Chọn nhà cung cấp cho từng dòng, dòng sẽ chuyển sang nhóm tương ứng.</p>}
          </div>
        )
      })}
    </>
  )
}
