import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Library, PackageOpen, Plus, Search, Store } from 'lucide-react'
import { supabase } from './supabase'
import { Empty, useUI } from './ui'

type SupplierRow = { id: number; name: string; phone: string | null; active: boolean; code: string | null; address: string | null; tax_code: string | null }
type ItemRow = { id: number; name: string; unit: string | null; allow_decimal: boolean; active: boolean; code: string | null }

// Danh mục NCC và mặt hàng (admin, thu mua). Mặt hàng chỉ ngừng dùng; NCC xóa được nếu chưa có PO.
export default function Catalog() {
  const [tab, setTab] = useState<'suppliers' | 'items'>('suppliers')
  return (
    <>
      <div className="page-head">
        <h2>Danh mục</h2>
      </div>
      <div className="subtabs">
        <button className={tab === 'suppliers' ? 'on' : ''} onClick={() => setTab('suppliers')}>
          Nhà cung cấp
        </button>
        <button className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>
          Mặt hàng
        </button>
      </div>
      {tab === 'suppliers' ? <Suppliers /> : <Items />}
    </>
  )
}

// So khớp không phân biệt hoa thường, dấu và khoảng trắng thừa.
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

function useSearch<T extends { name: string; active: boolean; code: string | null }>(rows: T[], action: ReactNode) {
  const [q, setQ] = useState('')
  const [showOff, setShowOff] = useState(false)
  const filtered = useMemo(() => {
    const needle = fold(q)
    return rows.filter((r) => (showOff || r.active) && (!needle || fold(r.name).includes(needle) || fold(r.code ?? '').includes(needle)))
  }, [rows, q, showOff])
  const bar = (
    <div className="toolbar">
      <div className="search-box grow">
        <Search size={16} />
        <input placeholder="Tìm theo tên hoặc mã..." aria-label="Tìm theo tên hoặc mã" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
        Hiện cả đã ngừng dùng
      </label>
      {action}
    </div>
  )
  return { filtered, bar, searching: q.trim() !== '' }
}

type SupplierForm = { id: number | null; code: string; name: string; phone: string; address: string; tax_code: string; active: boolean }
const emptySupplier: SupplierForm = { id: null, code: '', name: '', phone: '', address: '', tax_code: '', active: true }

function Suppliers() {
  const [rows, setRows] = useState<SupplierRow[]>([])
  const [form, setForm] = useState<SupplierForm>(emptySupplier)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUI()
  const { filtered, bar, searching } = useSearch(
    rows,
    <button
      className="primary"
      onClick={() => {
        setForm(emptySupplier)
        setOpen(true)
      }}
    >
      <Plus size={16} /> Thêm nhà cung cấp
    </button>,
  )
  const [allItems, setAllItems] = useState<ItemRow[]>([])
  const [links, setLinks] = useState<{ supplier_id: number; item_id: number }[]>([])
  const [managing, setManaging] = useState<number | null>(null)
  const [addItemId, setAddItemId] = useState('')

  async function load() {
    const [s, it, ln] = await Promise.all([
      supabase.from('suppliers').select('id, name, phone, active, code, address, tax_code').order('name'),
      supabase.from('items').select('id, name, unit, allow_decimal, active, code').order('name'),
      supabase.from('supplier_items').select('supplier_id, item_id'),
    ])
    const err = s.error ?? it.error ?? ln.error
    if (err) return setError(err.message)
    setRows(s.data as SupplierRow[])
    setAllItems(it.data as ItemRow[])
    setLinks(ln.data as { supplier_id: number; item_id: number }[])
  }
  useEffect(() => {
    load()
  }, [])

  async function changeLink(fn: 'link_supplier_item' | 'unlink_supplier_item', supplierId: number, itemId: number) {
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc(fn, { p_supplier_id: supplierId, p_item_id: itemId })
    setBusy(false)
    if (error) return setError(error.message)
    setAddItemId('')
    ui.toast(fn === 'link_supplier_item' ? 'Đã thêm mặt hàng vào nhà cung cấp.' : 'Đã gỡ mặt hàng khỏi nhà cung cấp.', 'ok')
    load()
  }

  const managed = rows.find((r) => r.id === managing)
  const managedIds = new Set(links.filter((l) => l.supplier_id === managing).map((l) => l.item_id))
  const managedItems = allItems.filter((i) => managedIds.has(i.id))
  const addable = allItems.filter((i) => i.active && !managedIds.has(i.id))

  async function remove(r: SupplierRow) {
    const ok = await ui.confirm(`Xóa nhà cung cấp "${r.name}"? Không thể hoàn tác.`, { title: 'Xóa nhà cung cấp', confirmText: 'Xóa', danger: true })
    if (!ok) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('delete_supplier', { p_id: r.id })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast('Đã xóa nhà cung cấp.', 'ok')
    if (managing === r.id) setManaging(null)
    load()
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('save_supplier', {
      p_id: form.id,
      p_name: form.name,
      p_phone: form.phone,
      p_active: form.active,
      p_code: form.code,
      p_address: form.address,
      p_tax_code: form.tax_code,
    })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast(form.id ? 'Đã lưu nhà cung cấp.' : 'Đã thêm nhà cung cấp.', 'ok')
    setForm(emptySupplier)
    setOpen(false)
    load()
  }

  return (
    <>
      {bar}
      {open && (
        <form className="card form" onSubmit={save}>
          <div className="section-title">{form.id ? 'Sửa nhà cung cấp' : 'Thêm nhà cung cấp'}</div>
          <div className="grid3">
            <label>
              Mã NCC (theo MISA)
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Không bắt buộc" />
            </label>
            <label>
              Tên
              <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <label>
              Số điện thoại / Zalo
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label>
              Địa chỉ
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </label>
            <label>
              Mã số thuế
              <input value={form.tax_code} onChange={(e) => setForm({ ...form, tax_code: e.target.value })} />
            </label>
            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 40 }}>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
              Đang giao dịch
            </label>
            <div className="actions" style={{ margin: 0 }}>
              <button className="primary" type="submit" disabled={busy}>
                {form.id ? 'Lưu' : 'Thêm'}
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Hủy
              </button>
            </div>
          </div>
        </form>
      )}
      {error && <div className="banner bad">{error}</div>}

      {managed && (
        <div className="card">
          <div className="section-title">
            <span>Mặt hàng của {managed.name}</span>
            <button className="link" onClick={() => setManaging(null)}>
              Đóng
            </button>
          </div>
          <div className="table-scroll"><table className="table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>ĐVT</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {managedItems.map((i) => (
                <tr key={i.id} className={i.active ? '' : 'off'}>
                  <td>{i.name}</td>
                  <td>{i.unit ?? '—'}</td>
                  <td className="num">
                    <button className="link" disabled={busy} onClick={() => changeLink('unlink_supplier_item', managed.id, i.id)}>
                      Gỡ khỏi NCC
                    </button>
                  </td>
                </tr>
              ))}
              {managedItems.length === 0 && (
                <tr>
                  <td colSpan={3}>
                    <Empty icon={PackageOpen} title="Chưa có mặt hàng nào" text="Mặt hàng cũng tự được thêm khi tạo PO cho nhà cung cấp này." />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
          <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
            <select className="grow" value={addItemId} onChange={(e) => setAddItemId(e.target.value)} aria-label="Thêm mặt hàng có sẵn vào nhà cung cấp">
              <option value="">Thêm mặt hàng có sẵn vào nhà cung cấp...</option>
              {addable.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.unit ? `${i.name} (${i.unit})` : i.name}
                </option>
              ))}
            </select>
            <button className="primary" disabled={busy || !addItemId} onClick={() => changeLink('link_supplier_item', managed.id, Number(addItemId))}>
              Thêm
            </button>
          </div>
        </div>
      )}

      <div className="table-scroll"><table className="table">
        <thead>
          <tr>
            <th>Mã</th>
            <th>Tên</th>
            <th>Điện thoại</th>
            <th>Mặt hàng</th>
            <th>Trạng thái</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {filtered.map((r) => (
            <tr key={r.id} className={r.active ? '' : 'off'}>
              <td className="muted">{r.code}</td>
              <td>
                <b>{r.name}</b>
                {(r.address || r.tax_code) && (
                  <div className="muted">
                    {r.address}
                    {r.address && r.tax_code ? ' · ' : ''}
                    {r.tax_code && `MST ${r.tax_code}`}
                  </div>
                )}
              </td>
              <td>{r.phone}</td>
              <td>{links.filter((l) => l.supplier_id === r.id).length}</td>
              <td>{r.active ? <span className="flag ok">Đang giao dịch</span> : <span className="flag off">Ngừng giao dịch</span>}</td>
              <td className="num">
                <button
                  className="link"
                  onClick={() => {
                    setForm({ id: r.id, code: r.code ?? '', name: r.name, phone: r.phone ?? '', address: r.address ?? '', tax_code: r.tax_code ?? '', active: r.active })
                    setOpen(true)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                >
                  Sửa
                </button>
                <button className="link" onClick={() => setManaging(r.id)}>
                  Mặt hàng
                </button>
                <button className="link" disabled={busy} onClick={() => remove(r)}>
                  Xóa
                </button>
              </td>
            </tr>
          ))}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={5}>
                {searching ? (
                  <Empty icon={Search} title="Không tìm thấy nhà cung cấp" text="Thử từ khóa khác hoặc bật Hiện cả đã ngừng dùng." />
                ) : (
                  <Empty
                    icon={Store}
                    title="Chưa có nhà cung cấp nào"
                    text="Thêm nhà cung cấp để bắt đầu tạo PO."
                    action={
                      <button
                        className="primary"
                        onClick={() => {
                          setForm(emptySupplier)
                          setOpen(true)
                        }}
                      >
                        <Plus size={16} /> Thêm nhà cung cấp
                      </button>
                    }
                  />
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table></div>
    </>
  )
}

type ItemForm = { id: number | null; code: string; name: string; unit: string; allow_decimal: boolean; active: boolean }
const emptyItem: ItemForm = { id: null, code: '', name: '', unit: '', allow_decimal: true, active: true }

function Items() {
  const [rows, setRows] = useState<ItemRow[]>([])
  const [form, setForm] = useState<ItemForm>(emptyItem)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUI()
  const { filtered, bar, searching } = useSearch(
    rows,
    <button
      className="primary"
      onClick={() => {
        setForm(emptyItem)
        setOpen(true)
      }}
    >
      <Plus size={16} /> Thêm mặt hàng
    </button>,
  )
  const units = useMemo(() => [...new Set(rows.map((r) => r.unit ?? '').filter(Boolean))].sort(), [rows])

  async function load() {
    const { data, error } = await supabase.from('items').select('id, name, unit, allow_decimal, active, code').order('name')
    if (error) return setError(error.message)
    setRows(data as ItemRow[])
  }
  useEffect(() => {
    load()
  }, [])

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('save_item', {
      p_id: form.id,
      p_name: form.name,
      p_unit: form.unit,
      p_allow_decimal: form.allow_decimal,
      p_active: form.active,
      p_code: form.code,
    })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast(form.id ? 'Đã lưu mặt hàng.' : 'Đã thêm mặt hàng.', 'ok')
    setForm(emptyItem)
    setOpen(false)
    load()
  }

  return (
    <>
      {bar}
      {open && (
        <form className="card form" onSubmit={save}>
          <div className="section-title">{form.id ? 'Sửa mặt hàng' : 'Thêm mặt hàng'}</div>
          <div className="grid3">
            <label>
              Mã hàng (theo MISA)
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Không bắt buộc" />
            </label>
            <label>
              Tên
              <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <label>
              Đơn vị tính
              <input list="unit-list" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="kg, thùng, chai... (không bắt buộc)" />
              <datalist id="unit-list">
                {units.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </label>
            <div>
              <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={form.allow_decimal} onChange={(e) => setForm({ ...form, allow_decimal: e.target.checked })} />
                Hàng cân (cho số lẻ)
              </label>
              <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                Đang sử dụng
              </label>
            </div>
            <div className="actions" style={{ margin: 0 }}>
              <button className="primary" type="submit" disabled={busy}>
                {form.id ? 'Lưu' : 'Thêm'}
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Hủy
              </button>
            </div>
          </div>
        </form>
      )}
      {error && <div className="banner bad">{error}</div>}

      <div className="table-scroll"><table className="table">
        <thead>
          <tr>
            <th>Mã hàng</th>
            <th>Tên</th>
            <th>ĐVT</th>
            <th>Kiểu số lượng</th>
            <th>Trạng thái</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {filtered.map((r) => (
            <tr key={r.id} className={r.active ? '' : 'off'}>
              <td className="muted">{r.code}</td>
              <td>
                <b>{r.name}</b>
              </td>
              <td>{r.unit ?? '—'}</td>
              <td>{r.allow_decimal ? 'Cho số lẻ' : 'Chỉ số nguyên'}</td>
              <td>{r.active ? <span className="flag ok">Đang sử dụng</span> : <span className="flag off">Ngừng dùng</span>}</td>
              <td className="num">
                <button
                  className="link"
                  onClick={() => {
                    setForm({ id: r.id, code: r.code ?? '', name: r.name, unit: r.unit ?? '', allow_decimal: r.allow_decimal, active: r.active })
                    setOpen(true)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                >
                  Sửa
                </button>
              </td>
            </tr>
          ))}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={5}>
                {searching ? (
                  <Empty icon={Search} title="Không tìm thấy mặt hàng" text="Thử từ khóa khác hoặc bật Hiện cả đã ngừng dùng." />
                ) : (
                  <Empty
                    icon={Library}
                    title="Chưa có mặt hàng nào"
                    text="Thêm mặt hàng để dùng khi tạo PO."
                    action={
                      <button
                        className="primary"
                        onClick={() => {
                          setForm(emptyItem)
                          setOpen(true)
                        }}
                      >
                        <Plus size={16} /> Thêm mặt hàng
                      </button>
                    }
                  />
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table></div>
    </>
  )
}
