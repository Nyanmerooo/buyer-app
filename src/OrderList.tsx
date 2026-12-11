import { useEffect, useState, type CSSProperties } from 'react'
import { AlarmClock, AlertTriangle, ClipboardList, Clock, FilePlus2, Search, SearchX, ShieldQuestion } from 'lucide-react'
import { supabase } from './supabase'
import DateInput from './DateInput'
import { Empty, Loading } from './ui'
import { STATUS_COLOR, STATUS_LABEL, fmtDate, go, todayVN, type PoStatus } from './api'

type Row = {
  id: number
  code: string
  status: PoStatus
  supplier_name: string
  expected_date: string
  is_short: boolean
  has_over: boolean
  has_defect: boolean
  is_overdue: boolean
  version: number
  needs_handling: boolean
}

const OPEN: PoStatus[] = ['pending_approval', 'rejected', 'created', 'partially_received']
const PAGE_SIZE = 50

// Bỏ các ký tự có nghĩa đặc biệt trong bộ lọc của PostgREST.
export const cleanTerm = (s: string) => s.replace(/[,()%*\\:]/g, ' ').trim()

const daysLate = (expected: string) => Math.round((Date.parse(todayVN()) - Date.parse(expected)) / 86400000)

// Viền màu bên trái dòng: đỏ khi quá hạn hoặc thiếu chưa xử lý, vàng khi thừa / lỗi, còn lại theo màu trạng thái.
const accentColor = (r: Row) =>
  r.is_overdue || r.needs_handling ? 'var(--danger)' : r.has_over || r.has_defect ? 'var(--warn)' : r.status === 'completed' ? 'var(--success)' : STATUS_COLOR[r.status]

export default function OrderList({ canCreate, defaultFilter = 'open' }: { canCreate: boolean; defaultFilter?: string }) {
  const [filter, setFilter] = useState(defaultFilter)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState({ open: 0, overdue: 0, unhandled: 0, pending: 0 })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const base = () => supabase.from('po_overview').select('id', { count: 'exact', head: true })
    Promise.all([
      base().in('status', OPEN),
      base().eq('is_overdue', true),
      base().eq('needs_handling', true),
      base().eq('status', 'pending_approval'),
    ]).then(([o, od, u, p]) => setCounts({ open: o.count ?? 0, overdue: od.count ?? 0, unhandled: u.count ?? 0, pending: p.count ?? 0 }))
  }, [])

  // Chờ người dùng gõ xong mới tìm.
  useEffect(() => {
    const t = setTimeout(() => setTerm(cleanTerm(search)), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(0)
  }, [filter, term, from, to])

  useEffect(() => {
    setLoading(true)
    let q = supabase
      .from('po_overview')
      .select('id, code, status, supplier_name, expected_date, is_short, has_over, has_defect, is_overdue, version, needs_handling', {
        count: 'exact',
      })
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
    if (filter === 'open') q = q.in('status', OPEN)
    else if (filter === 'overdue') q = q.eq('is_overdue', true)
    else if (filter === 'short') q = q.eq('is_short', true)
    else if (filter === 'unhandled') q = q.eq('needs_handling', true)
    else if (filter === 'diff') q = q.or('is_short.eq.true,has_over.eq.true,has_defect.eq.true')
    else if (filter !== 'all') q = q.eq('status', filter)
    if (term) q = q.or(`code.ilike.%${term}%,supplier_name.ilike.%${term}%`)
    if (from) q = q.gte('expected_date', from)
    if (to) q = q.lte('expected_date', to)
    q.then(({ data, error, count }) => {
      setLoading(false)
      if (error) return setError(error.message)
      setError('')
      setRows(data as Row[])
      setTotal(count ?? 0)
    })
  }, [filter, term, from, to, page])

  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)
  const firstShown = total === 0 ? 0 : page * PAGE_SIZE + 1
  const lastShown = Math.min(total, (page + 1) * PAGE_SIZE)
  const filtered = search !== '' || from !== '' || to !== ''

  const cards = [
    { key: 'open', label: 'Đang xử lý', value: counts.open, icon: Clock, color: 'blue' },
    { key: 'overdue', label: 'Quá hạn', value: counts.overdue, icon: AlarmClock, color: 'red' },
    { key: 'unhandled', label: 'Thiếu chưa xử lý', value: counts.unhandled, icon: AlertTriangle, color: 'amber' },
    { key: 'pending_approval', label: 'Chờ duyệt', value: counts.pending, icon: ShieldQuestion, color: 'green' },
  ] as const

  return (
    <>
      <div className="page-head">
        <h2>Danh sách PO</h2>
        {canCreate && (
          <button className="primary" onClick={() => go('/new')}>
            <FilePlus2 size={16} /> Tạo PO
          </button>
        )}
      </div>

      <div className="stat-grid">
        {cards.map((c) => (
          <button key={c.key} className={`stat${filter === c.key ? ' on' : ''}`} onClick={() => setFilter(filter === c.key ? 'all' : c.key)}>
            <span className={`ico ${c.color}`}>
              <c.icon size={20} />
            </span>
            <div>
              <b className={c.value > 0 && (c.color === 'red' || c.color === 'amber') ? c.color : ''}>{c.value}</b>
              <span>{c.label}</span>
            </div>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-box grow">
          <Search size={16} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm mã PO, nhà cung cấp..." aria-label="Tìm theo mã PO hoặc nhà cung cấp" />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Trạng thái" style={{ width: 'auto', minWidth: 170 }}>
          <option value="open">Đang xử lý</option>
          <option value="overdue">Quá hạn</option>
          <option value="short">Thiếu hàng</option>
          <option value="unhandled">Thiếu chưa xử lý</option>
          <option value="diff">Có chênh lệch</option>
          <option value="all">Tất cả</option>
          {(Object.keys(STATUS_LABEL) as PoStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <label>
          Từ ngày
          <DateInput value={from} onChange={setFrom} />
        </label>
        <label>
          Đến ngày
          <DateInput value={to} onChange={setTo} />
        </label>
        {filtered && (
          <button
            onClick={() => {
              setSearch('')
              setFrom('')
              setTo('')
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {error && <div className="banner bad">{error}</div>}
      <table className="table clickable" style={{ marginTop: 0 }}>
        <thead>
          <tr>
            <th>Mã PO</th>
            <th>Nhà cung cấp</th>
            <th>Giao dự kiến</th>
            <th>Trạng thái</th>
            <th>Cảnh báo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className={`accent${r.status === 'cancelled' ? ' dim' : ''}`}
              style={{ '--accent': accentColor(r) } as CSSProperties}
              onClick={() => go(`/po/${r.id}`)}
            >
              <td>
                <b>{r.code}</b>
                {r.version > 1 && <small> (v{r.version})</small>}
              </td>
              <td>{r.supplier_name}</td>
              <td>
                {fmtDate(r.expected_date)}
                {r.is_overdue && <span className="late">quá {daysLate(r.expected_date)} ngày</span>}
              </td>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td>
                {r.needs_handling ? <span className="flag bad">Chưa xử lý</span> : r.is_short && <span className="flag off">Thiếu</span>}
                {r.has_over && <span className="flag warn">Thừa</span>}
                {r.has_defect && <span className="flag warn">Lỗi</span>}
              </td>
            </tr>
          ))}
          {loading && rows.length === 0 && (
            <tr>
              <td colSpan={5}>
                <Loading />
              </td>
            </tr>
          )}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={5}>
                {filtered || filter !== 'all' ? (
                  <Empty
                    icon={SearchX}
                    title="Không có PO phù hợp"
                    text="Thử đổi bộ lọc hoặc từ khóa tìm kiếm."
                    action={
                      <button
                        onClick={() => {
                          setSearch('')
                          setFrom('')
                          setTo('')
                          setFilter('all')
                        }}
                      >
                        Xem tất cả PO
                      </button>
                    }
                  />
                ) : (
                  <Empty
                    icon={ClipboardList}
                    title="Chưa có PO nào"
                    action={
                      canCreate && (
                        <button className="primary" onClick={() => go('/new')}>
                          <FilePlus2 size={16} /> Tạo PO
                        </button>
                      )
                    }
                  />
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="row-between">
        <span className="muted">{lastPage === 0 ? `${total} PO` : `${firstShown}-${lastShown} / ${total} PO`}</span>
        {lastPage > 0 && (
          <div className="actions" style={{ margin: 0 }}>
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>
              ← Trước
            </button>
            <span className="muted">
              Trang {page + 1}/{lastPage + 1}
            </span>
            <button disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
              Sau →
            </button>
          </div>
        )}
      </div>
    </>
  )
}

export function StatusBadge({ status }: { status: PoStatus }) {
  return (
    <span className="badge" style={{ background: STATUS_COLOR[status] }}>
      {STATUS_LABEL[status]}
    </span>
  )
}
