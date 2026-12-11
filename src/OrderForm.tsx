import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { supabase } from './supabase'
import DateInput from './DateInput'
import { fmtDate, fmtMoney, go, todayVN, type Item, type Supplier } from './api'
import { MoneyInput, useUI } from './ui'
import Combobox, { type ComboOption } from './Combobox'

type Line = { key: number; item_id: string; quantity: string; unit: string; unit_price: string; vat_rate: string; request_line_ids?: number[]; hint?: string }
type SupplierRow = Supplier & { active: boolean }
type ItemRow = Item & { active: boolean }
// ĐVT, đơn giá, thuế lần mua gần nhất của từng cặp NCC - mặt hàng.
type ItemDefault = { unit: string | null; unit_price: number | null; vat_rate: number | null }
type DefaultsMap = Record<string, Record<string, ItemDefault>>

export type FormMode =
  | { kind: 'create' }
  | { kind: 'replace'; id: number } // thay thế PO đã hủy
  | { kind: 'short'; id: number } // mua bù phần thiếu của PO đang Nhận một phần
  | { kind: 'edit'; id: number } // sửa PO chưa có phiếu nhận
  | { kind: 'request'; lineIds: number[]; supplierId: number } // lên PO từ đề xuất của kho

let nextKey = 1
const emptyLine = (): Line => ({ key: nextKey++, item_id: '', quantity: '', unit: '', unit_price: '', vat_rate: '' })

const COMMON_UNITS = ['kg', 'g', 'lít', 'chai', 'can', 'thùng', 'bao', 'gói', 'hộp', 'hũ', 'lon', 'cái', 'túi']
const VAT_RATES = ['0', '5', '8', '10']

const EDITABLE = ['created', 'pending_approval', 'rejected']

export default function OrderForm({ mode }: { mode: FormMode }) {
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([])
  const [items, setItems] = useState<ItemRow[]>([])
  // Mặt hàng đã gắn với từng NCC: supplier_id -> tập item_id.
  const [links, setLinks] = useState<Record<string, Set<string>>>({})
  const [defaults, setDefaults] = useState<DefaultsMap>({})
  const [supplierId, setSupplierId] = useState('')
  const [expectedDate, setExpectedDate] = useState(todayVN())
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [lines, setLines] = useState<Line[]>([emptyLine()])
  const [refCode, setRefCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [newSupplier, setNewSupplier] = useState<{ name: string; phone: string } | null>(null)
  const [newItem, setNewItem] = useState<{ name: string; unit: string; allow_decimal: boolean; lineKey?: number } | null>(null)
  const ui = useUI()

  const refId = mode.kind === 'create' || mode.kind === 'request' ? undefined : mode.id
  const backHref = mode.kind === 'create' ? '#/' : mode.kind === 'request' ? '#/need-buy' : `#/po/${mode.id}`

  async function loadSuppliers() {
    const { data, error } = await supabase.from('suppliers').select('id, name, phone, active, code').order('name')
    if (error) return setError(error.message)
    setSuppliers(data as SupplierRow[])
  }

  async function loadItems(): Promise<DefaultsMap | null> {
    const [it, ln] = await Promise.all([
      supabase.from('items').select('id, name, unit, allow_decimal, active, code').order('name'),
      supabase.from('supplier_items').select('supplier_id, item_id, unit, unit_price, vat_rate'),
    ])
    if (it.error) {
      setError(it.error.message)
      return null
    }
    if (ln.error) {
      setError(ln.error.message)
      return null
    }
    setItems(it.data as ItemRow[])
    const map: Record<string, Set<string>> = {}
    const def: DefaultsMap = {}
    for (const r of ln.data as ({ supplier_id: number; item_id: number } & ItemDefault)[]) {
      const k = String(r.supplier_id)
      ;(map[k] ??= new Set()).add(String(r.item_id))
      ;(def[k] ??= {})[String(r.item_id)] = { unit: r.unit, unit_price: r.unit_price === null ? null : Number(r.unit_price), vat_rate: r.vat_rate === null ? null : Number(r.vat_rate) }
    }
    setLinks(map)
    setDefaults(def)
    return def
  }

  useEffect(() => {
    loadSuppliers()
    loadItems().then((def) => {
      if (def && mode.kind === 'request') loadRequest(mode.lineIds, mode.supplierId, def)
    })
    if (refId) loadRef(refId)
  }, [mode.kind, refId])

  // Lên PO từ các dòng kho đề xuất: gộp các dòng cùng mặt hàng, điền sẵn ĐVT / giá / thuế đã nhớ theo NCC.
  async function loadRequest(ids: number[], supplier: number, def: DefaultsMap) {
    const { data, error } = await supabase.from('purchase_request_board').select('id, item_id, item_name, unit, quantity, status, needed_date').in('id', ids).order('id')
    if (error) return setError(error.message)
    const open = (data ?? []).filter((r) => r.status === 'open')
    if (open.length === 0) return setError('Các dòng đề xuất này đã được xử lý hoặc không còn. Quay lại danh sách để tải lại.')
    const built: Line[] = []
    for (const r of open) {
      const itemKey = r.item_id === null ? '' : String(r.item_id)
      const same = itemKey ? built.find((b) => b.item_id === itemKey) : undefined
      if (same) {
        same.quantity = String(Number(same.quantity) + Number(r.quantity))
        same.request_line_ids = [...(same.request_line_ids ?? []), r.id]
        continue
      }
      const d = itemKey ? def[String(supplier)]?.[itemKey] : undefined
      built.push({
        key: nextKey++,
        item_id: itemKey,
        quantity: String(Number(r.quantity)),
        unit: d?.unit ?? r.unit ?? '',
        unit_price: d?.unit_price != null ? String(d.unit_price) : '',
        vat_rate: d?.vat_rate != null ? String(d.vat_rate) : '',
        request_line_ids: [r.id],
        hint: itemKey ? undefined : r.item_name,
      })
    }
    setSupplierId(String(supplier))
    // Ngày giao dự kiến lấy theo ngày kho cần sớm nhất (nếu còn hợp lệ).
    const earliest = open.map((r) => r.needed_date as string | null).filter((d): d is string => !!d).sort()[0]
    if (earliest && earliest >= todayVN()) setExpectedDate(earliest)
    setLines(built)
  }

  async function loadRef(id: number) {
    const { data: o, error } = await supabase
      .from('purchase_orders')
      .select('code, supplier_id, status, note, expected_date')
      .eq('id', id)
      .single()
    if (error) return setError(error.message)
    if (mode.kind === 'replace' && o.status !== 'cancelled') return setError('Chỉ tạo PO thay thế từ PO đã hủy')
    if (mode.kind === 'short' && !['partially_received', 'closed_short'].includes(o.status)) return setError('Chỉ tạo PO cho phần thiếu từ PO đang Nhận một phần hoặc đã Đóng thiếu')
    if (mode.kind === 'edit' && !EDITABLE.includes(o.status)) return setError('PO đã có phiếu nhận hoặc đã kết thúc, không sửa được')

    const { data: ls, error: e2 } = await supabase.from('po_lines').select('id, item_id, qty_ordered, unit, po_line_prices(unit_price, vat_rate)').eq('po_id', id).order('id')
    if (e2) return setError(e2.message)
    const rows = ls as unknown as { id: number; item_id: number; qty_ordered: number; unit: string; po_line_prices: { unit_price: number; vat_rate: number | null } | null }[]

    let qtyByLine: Record<number, number> | null = null
    if (mode.kind === 'short') {
      const { data: prog, error: e3 } = await supabase.from('po_line_progress').select('po_line_id, qty_short').eq('po_id', id)
      if (e3) return setError(e3.message)
      qtyByLine = Object.fromEntries((prog ?? []).map((p) => [p.po_line_id, Number(p.qty_short)]))
    }

    setRefCode(o.code)
    setSupplierId(String(o.supplier_id))
    if (mode.kind === 'edit') {
      setNote(o.note ?? '')
      setExpectedDate(o.expected_date)
    } else if (mode.kind === 'replace') {
      setNote(o.note ?? '')
    }
    const prefill = rows
      .filter((l) => qtyByLine === null || (qtyByLine[l.id] ?? 0) > 0)
      .map((l) => ({
        key: nextKey++,
        item_id: String(l.item_id),
        quantity: String(qtyByLine ? qtyByLine[l.id] : l.qty_ordered),
        unit: l.unit,
        unit_price: l.po_line_prices ? String(l.po_line_prices.unit_price) : '',
        vat_rate: l.po_line_prices?.vat_rate != null ? String(l.po_line_prices.vat_rate) : '',
      }))
    setLines(prefill.length ? prefill : [emptyLine()])
  }

  function updateLine(key: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  // Chọn mặt hàng thì điền sẵn ĐVT, giá, thuế đã nhớ theo NCC đang chọn (nếu có).
  function pickItem(line: Line, itemId: string) {
    const d = itemId ? defaults[supplierId]?.[itemId] : undefined
    updateLine(line.key, {
      item_id: itemId,
      hint: itemId ? undefined : line.hint,
      unit: d?.unit ?? itemById.get(itemId)?.unit ?? line.unit,
      unit_price: d?.unit_price != null ? String(d.unit_price) : line.unit_price,
      vat_rate: d?.vat_rate != null ? String(d.vat_rate) : line.vat_rate,
    })
  }

  // Đổi NCC thì bỏ chọn những mặt hàng không thuộc NCC mới (giữ số lượng và giá đã nhập).
  function changeSupplier(id: string, linkSet: Set<string> | undefined = links[id]) {
    setSupplierId(id)
    if (mode.kind === 'request') return
    setLines((prev) => prev.map((l) => (l.item_id && !linkSet?.has(l.item_id) ? { ...l, item_id: '', unit: '' } : l)))
  }

  const usedItems = new Set(lines.map((l) => l.item_id))
  const itemById = new Map(items.map((i) => [String(i.id), i]))
  const itemOptions = items.filter((i) => i.active || usedItems.has(String(i.id)))
  const supplierOptions = suppliers.filter((s) => s.active || String(s.id) === supplierId)
  const units = [...new Set([...items.map((i) => i.unit ?? ''), ...lines.map((l) => l.unit), ...COMMON_UNITS].filter(Boolean))].sort()
  const linked = links[supplierId]
  const ofSupplier = supplierId ? itemOptions.filter((i) => linked?.has(String(i.id))) : []
  const supplierName = suppliers.find((s) => String(s.id) === supplierId)?.name
  const filledCount = lines.filter((l) => l.item_id).length
  const total = lines.reduce((sum, l) => sum + Math.round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)), 0)

  async function addSupplier() {
    if (!newSupplier) return
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('save_supplier', {
      p_id: null,
      p_name: newSupplier.name,
      p_phone: newSupplier.phone,
      p_active: true,
    })
    setBusy(false)
    if (error) return setError(error.message)
    await loadSuppliers()
    changeSupplier(String(data), undefined)
    setNewSupplier(null)
    ui.toast('Đã thêm nhà cung cấp.', 'ok')
  }

  async function addItem() {
    if (!newItem) return
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('save_item', {
      p_id: null,
      p_name: newItem.name,
      p_unit: newItem.unit,
      p_allow_decimal: newItem.allow_decimal,
      p_active: true,
    })
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    // Lưu luôn vào danh sách hàng của NCC đang chọn để lần sau có sẵn.
    if (supplierId) {
      const r = await supabase.rpc('link_supplier_item', { p_supplier_id: Number(supplierId), p_item_id: data })
      if (r.error) setError(r.error.message)
    }
    setBusy(false)
    await loadItems()
    const id = String(data)
    const unit = newItem.unit.trim()
    const lineKey = newItem.lineKey
    setLines((prev) => {
      const target = lineKey !== undefined ? prev.find((l) => l.key === lineKey) : prev.find((l) => !l.item_id)
      return target ? prev.map((l) => (l === target ? { ...l, item_id: id, unit, hint: undefined } : l)) : [...prev, { ...emptyLine(), item_id: id, unit }]
    })
    setNewItem(null)
    ui.toast('Đã thêm mặt hàng.', 'ok')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const used = new Set<string>()
    for (const l of lines) {
      if (!l.item_id) return setError('Vui lòng chọn mặt hàng cho tất cả các dòng')
      if (used.has(l.item_id)) return setError(`Mặt hàng "${itemById.get(l.item_id)?.name}" bị nhập trùng`)
      used.add(l.item_id)
      if (l.vat_rate === '') return setError(`Vui lòng chọn thuế cho "${itemById.get(l.item_id)?.name}" (chọn 0% nếu không có thuế)`)
    }
    const payloadLines = lines.map((l) => ({
      item_id: Number(l.item_id),
      quantity: Number(l.quantity),
      unit: l.unit.trim(),
      unit_price: Number(l.unit_price),
      vat_rate: l.vat_rate === '' ? null : Number(l.vat_rate),
      request_line_ids: l.request_line_ids ?? [],
    }))
    setBusy(true)
    if (mode.kind === 'edit') {
      const { error } = await supabase.rpc('update_po', {
        p_po_id: mode.id,
        p_supplier_id: Number(supplierId),
        p_expected_date: expectedDate,
        p_note: note,
        p_lines: payloadLines,
        p_reason: reason,
      })
      setBusy(false)
      if (error) return setError(error.message)
      ui.toast('Đã lưu thay đổi PO.', 'ok')
      return go(`/po/${mode.id}`)
    }
    const { data: id, error } = await supabase.rpc('create_po', {
      p_supplier_id: Number(supplierId),
      p_expected_date: expectedDate,
      p_note: note,
      p_lines: payloadLines,
      p_replaces_po_id: mode.kind === 'replace' ? mode.id : null,
      p_source_po_id: mode.kind === 'short' ? mode.id : null,
    })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast('Đã tạo PO mới.', 'ok')
    go(`/po/${id}`)
  }

  const title =
    mode.kind === 'edit'
      ? `Sửa ${refCode}`
      : mode.kind === 'replace'
        ? `Tạo PO thay thế ${refCode}`
        : mode.kind === 'short'
          ? `Tạo PO cho phần thiếu của ${refCode}`
          : mode.kind === 'request'
            ? 'Tạo PO từ đề xuất của kho'
            : 'Tạo PO'

  const toOption = (i: ItemRow): ComboOption => ({
    value: String(i.id),
    label: i.name + (i.active ? '' : ' (ngừng dùng)'),
    code: i.code,
  })
  // Chỉ mặt hàng của NCC đang chọn; giữ thêm hàng đang chọn ở dòng đó (khi sửa PO rồi đổi NCC) để không bị mất.
  // Lên PO từ đề xuất của kho: cho chọn cả hàng chưa gắn NCC này (tự gắn khi lưu PO).
  const choicesFor = (selected: string): ComboOption[] => {
    const own = mode.kind === 'request' ? ofSupplier.map((i) => ({ ...toOption(i), group: 'Hàng của nhà cung cấp' })) : ofSupplier.map(toOption)
    const list = [...own]
    if (mode.kind === 'request' && supplierId) {
      const ownIds = new Set(ofSupplier.map((i) => String(i.id)))
      for (const i of itemOptions) if (!ownIds.has(String(i.id))) list.push({ ...toOption(i), group: 'Hàng khác trong danh mục' })
    }
    const cur = selected ? itemById.get(selected) : undefined
    if (cur && !list.some((o) => o.value === selected)) list.unshift(toOption(cur))
    return list
  }
  const supplierChoices: ComboOption[] = supplierOptions.map((s) => ({ value: String(s.id), label: s.name, code: s.code }))

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="page-head">
        <div>
          <a href={backHref} className="back-link">
            <ArrowLeft size={14} /> {mode.kind === 'create' ? 'Danh sách PO' : mode.kind === 'request' ? 'Hàng kho cần mua' : `Quay lại ${refCode}`}
          </a>
          <h2 className="od-title">{title}</h2>
        </div>
      </div>
      {mode.kind === 'short' && (
        <div className="banner" style={{ margin: 0 }}>
          Các dòng đã điền sẵn số lượng còn thiếu của {refCode}. Khi tạo PO này, {refCode} sẽ tự chuyển sang "Đóng thiếu". Có thể đổi nhà cung cấp.
        </div>
      )}
      {mode.kind === 'request' && (
        <div className="banner" style={{ margin: 0 }}>
          Các dòng đã điền sẵn từ đề xuất của kho. ĐVT, đơn giá và thuế lấy theo lần mua gần nhất của nhà cung cấp này; mặt hàng chưa từng mua thì nhập lần đầu, lần sau tự hiện.
        </div>
      )}

      <div className="po-layout">
        <div className="po-side">
          <div className="card">
            <div className="section-title">
              <span className="step-no">1</span>
              <span style={{ flex: 1 }}>Thông tin chung</span>
            </div>
            <div className="form">
              <label>
                Nhà cung cấp
                <Combobox options={supplierChoices} value={supplierId} onChange={changeSupplier} placeholder="Gõ mã hoặc tên nhà cung cấp..." ariaLabel="Nhà cung cấp" required />
              </label>
              {!newSupplier && (
                <button type="button" className="link" style={{ alignSelf: 'flex-start', marginTop: -6 }} onClick={() => setNewSupplier({ name: '', phone: '' })}>
                  <Plus size={14} /> Nhà cung cấp mới
                </button>
              )}
              {newSupplier && (
                <div
                  className="inline-add"
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    if (newSupplier.name.trim() !== '' && !busy) addSupplier()
                  }}
                >
                  <b>Thêm nhà cung cấp mới</b>
                  <label>
                    Tên nhà cung cấp
                    <input autoFocus value={newSupplier.name} onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })} />
                  </label>
                  <label>
                    Số điện thoại / Zalo
                    <input value={newSupplier.phone} onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })} />
                  </label>
                  <div className="actions" style={{ margin: 0 }}>
                    <button type="button" className="primary" disabled={busy || newSupplier.name.trim() === ''} onClick={addSupplier}>
                      Lưu
                    </button>
                    <button type="button" onClick={() => setNewSupplier(null)}>
                      Hủy
                    </button>
                  </div>
                </div>
              )}
              <label>
                Ngày giao dự kiến
                <DateInput value={expectedDate} min={mode.kind === 'edit' ? undefined : todayVN()} onChange={setExpectedDate} required />
              </label>
              <label>
                Ghi chú cho PO
                <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: giao trước 3h sáng, cổng sau" />
              </label>
            </div>
          </div>

          {mode.kind === 'edit' && (
            <div className="card">
              <div className="section-title">Lý do sửa</div>
              <label>
                Bắt buộc ghi lý do
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: nhập nhầm số lượng" required />
              </label>
              <p className="muted" style={{ marginBottom: 0 }}>
                Sau khi sửa, PO tăng số phiên bản. Nhớ gửi lại bản mới cho nhà cung cấp.
              </p>
            </div>
          )}
        </div>

        <div className="po-main">
          <div className="card">
            <div className="section-title">
              <span className="step-no">2</span>
              <span style={{ flex: 1 }}>Mặt hàng</span>
              <span className="flag ok">{filledCount} mặt hàng</span>
            </div>

            {!supplierId && <div className="banner warn">Chọn nhà cung cấp trước để thấy các mặt hàng của nhà cung cấp đó.</div>}
            {supplierId && ofSupplier.length === 0 && (
              <div className="banner">Nhà cung cấp này chưa có mặt hàng nào. Thêm mặt hàng mới bên dưới, hoặc gắn hàng có sẵn vào nhà cung cấp trong mục Danh mục.</div>
            )}

            <div className="line-list">
              <div className="line-head">
                <span />
                <span>Mặt hàng</span>
                <span>Số lượng</span>
                <span>Đơn giá</span>
                <span>Thuế</span>
                <span className="num">Thành tiền</span>
                <span />
              </div>
              {lines.map((l, idx) => {
                const item = itemById.get(l.item_id)
                return (
                  <div className="line-row" key={l.key}>
                    <span className="line-no">{idx + 1}</span>
                    <div className="line-item">
                      <Combobox
                        options={choicesFor(l.item_id)}
                        value={l.item_id}
                        onChange={(v) => pickItem(l, v)}
                        placeholder={supplierId ? 'Gõ mã hoặc tên mặt hàng...' : 'Chọn nhà cung cấp trước'}
                        emptyText="Nhà cung cấp này chưa có mặt hàng này. Thêm mặt hàng mới bên dưới, hoặc gắn hàng có sẵn vào nhà cung cấp trong mục Danh mục."
                        disabled={!supplierId}
                        ariaLabel={`Mặt hàng dòng ${idx + 1}`}
                        required
                      />
                      {l.hint && !l.item_id && (
                        <div className="line-hint">
                          Kho ghi: <b>{l.hint}</b> (chưa có trong danh mục). Chọn mặt hàng có sẵn hoặc{' '}
                          <button type="button" className="link" onClick={() => setNewItem({ name: l.hint ?? '', unit: l.unit, allow_decimal: true, lineKey: l.key })}>
                            tạo mặt hàng này
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="qty-group">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={item && !item.allow_decimal ? '1' : '0.001'}
                        step={item && !item.allow_decimal ? '1' : '0.001'}
                        value={l.quantity}
                        onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                        placeholder="Số lượng"
                        required
                        aria-label={`Số lượng dòng ${idx + 1}`}
                      />
                      <input
                        className="unit-field"
                        list="unit-list"
                        value={l.unit}
                        onChange={(e) => updateLine(l.key, { unit: e.target.value })}
                        placeholder="ĐVT"
                        required
                        aria-label={`Đơn vị tính dòng ${idx + 1}`}
                      />
                    </div>
                    <MoneyInput
                      value={l.unit_price}
                      onChange={(v) => updateLine(l.key, { unit_price: v })}
                      placeholder="Đơn giá"
                      label={`Đơn giá dòng ${idx + 1}`}
                    />
                    <select
                      className="vat-field"
                      value={l.vat_rate}
                      onChange={(e) => updateLine(l.key, { vat_rate: e.target.value })}
                      aria-label={`Thuế dòng ${idx + 1}`}
                      required
                    >
                      <option value="">Thuế</option>
                      {(VAT_RATES.includes(l.vat_rate) || l.vat_rate === '' ? VAT_RATES : [...VAT_RATES, l.vat_rate]).map((v) => (
                        <option key={v} value={v}>
                          {v}%
                        </option>
                      ))}
                    </select>
                    <span className="num line-amount">{fmtMoney((Number(l.quantity) || 0) * (Number(l.unit_price) || 0))}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Xóa dòng"
                      aria-label={`Xóa dòng ${idx + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="actions">
              <button type="button" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
                <Plus size={14} /> Thêm dòng
              </button>
              {!newItem && (
                <button type="button" className="link" onClick={() => setNewItem({ name: '', unit: '', allow_decimal: true })}>
                  <Plus size={14} /> Mặt hàng mới chưa có trong danh mục
                </button>
              )}
            </div>

            {newItem && (
              <div
                className="inline-add"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (newItem.name.trim() !== '' && !busy) addItem()
                }}
              >
                <b>Thêm mặt hàng mới</b>
                <div className="grid2">
                  <label>
                    Tên mặt hàng
                    <input autoFocus value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
                  </label>
                  <label>
                    Đơn vị tính (không bắt buộc)
                    <input list="unit-list" value={newItem.unit} onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })} placeholder="kg, thùng, chai..." />
                  </label>
                </div>
                <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={newItem.allow_decimal} onChange={(e) => setNewItem({ ...newItem, allow_decimal: e.target.checked })} />
                  Cho phép số lẻ
                </label>
                <div className="actions" style={{ margin: 0 }}>
                  <button type="button" className="primary" disabled={busy || newItem.name.trim() === ''} onClick={addItem}>
                    Lưu mặt hàng
                  </button>
                  <button type="button" onClick={() => setNewItem(null)}>
                    Hủy
                  </button>
                </div>
              </div>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              Chỉ hiện mặt hàng của nhà cung cấp đã chọn. Mặt hàng mới thêm ở đây tự được lưu vào nhà cung cấp.
            </p>
          </div>
        </div>
      </div>

      {error && <div className="banner bad" style={{ margin: 0 }}>{error}</div>}
      <datalist id="unit-list">
        {units.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      <div className="sticky-bar">
        <div className="total-box">
          {supplierName ? supplierName : 'Chưa chọn nhà cung cấp'}
          <b>
            {fmtMoney(total)}
            <small style={{ fontSize: 13, marginLeft: 8 }}>
              {filledCount} mặt hàng{expectedDate && ` · giao ${fmtDate(expectedDate)}`}
            </small>
          </b>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          <a className="button" href={backHref}>
            Hủy bỏ
          </a>
          <button type="submit" className="primary big-btn" disabled={busy}>
            {busy ? 'Đang lưu...' : mode.kind === 'edit' ? 'Lưu thay đổi' : 'Tạo PO'}
          </button>
        </div>
      </div>
    </form>
  )
}
