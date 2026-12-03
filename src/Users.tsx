import { useEffect, useState, type FormEvent } from 'react'
import { Plus, UserX } from 'lucide-react'
import { supabase } from './supabase'
import { Empty, useUI } from './ui'
import { LOGIN_DOMAIN, ROLE_LABEL, fmtDateTime, toLoginEmail, type Role } from './api'

type U = {
  id: string
  email: string
  last_sign_in_at: string | null
  full_name: string
  role: Role | null
  active: boolean
}
type AuditRow = { id: number; action: string; target_id: string | null; created_at: string; profiles: { full_name: string } | null }

const ACTION_LABEL: Record<string, string> = {
  create_user: 'Tạo tài khoản',
  update_user: 'Sửa tài khoản',
  lock_user: 'Khóa tài khoản',
  unlock_user: 'Mở khóa tài khoản',
  reset_password: 'Đặt lại mật khẩu',
}

const loginName = (email: string) => (email.endsWith('@' + LOGIN_DOMAIN) ? email.slice(0, -(LOGIN_DOMAIN.length + 1)) : email)

function randomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

// Gọi hàm quản trị phía server (Edge Function admin-users).
async function callAdmin<T = unknown>(body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    let msg = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = await ctx.json()
        if (j?.error) msg = j.error
      } catch {
        // giữ thông báo mặc định
      }
    } else {
      msg = 'Không gọi được hàm quản lý người dùng. Kiểm tra đã triển khai hàm "admin-users" trên Supabase chưa.'
    }
    return { error: msg }
  }
  if (data?.error) return { error: data.error }
  return { data: data as T }
}

export default function Users({ meId }: { meId: string }) {
  const [users, setUsers] = useState<U[]>([])
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<{ id: string; full_name: string; role: Role } | null>(null)
  const [resetting, setResetting] = useState<{ id: string; password: string } | null>(null)
  const [form, setForm] = useState({ username: '', full_name: '', role: 'purchaser' as Role, password: '' })
  const ui = useUI()

  async function load() {
    const r = await callAdmin<{ users: U[] }>({ action: 'list' })
    if (r.error) return setError(r.error)
    setError('')
    setUsers([...r.data!.users].sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi')))
    const { data } = await supabase
      .from('admin_audit')
      .select('id, action, target_id, created_at, profiles(full_name)')
      .order('id', { ascending: false })
      .limit(20)
    setAudit((data ?? []) as unknown as AuditRow[])
  }

  useEffect(() => {
    load()
  }, [])

  const nameOf = (id: string | null) => users.find((u) => u.id === id)?.full_name ?? ''

  async function act(body: Record<string, unknown>, okMessage = '') {
    setBusy(true)
    setError('')
    setNotice('')
    const r = await callAdmin(body)
    setBusy(false)
    if (r.error) {
      setError(r.error)
      return false
    }
    if (okMessage) setNotice(okMessage)
    else ui.toast('Đã cập nhật tài khoản.', 'ok')
    await load()
    return true
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    const email = toLoginEmail(form.username)
    const ok = await act(
      { action: 'create', email, password: form.password, full_name: form.full_name, role: form.role },
      `Đã tạo tài khoản. Tên đăng nhập: ${form.username.trim()}  |  Mật khẩu: ${form.password}  (ghi lại, sẽ không hiện lại)`,
    )
    if (ok) {
      setForm({ username: '', full_name: '', role: 'purchaser', password: '' })
      setAdding(false)
    }
  }

  async function saveReset(u: U) {
    if (!resetting) return
    const ok = await act(
      { action: 'reset_password', user_id: u.id, password: resetting.password },
      `Mật khẩu mới của ${loginName(u.email)}: ${resetting.password}  (ghi lại, sẽ không hiện lại)`,
    )
    if (ok) setResetting(null)
  }

  async function toggleActive(u: U) {
    const next = !u.active
    const ok = await ui.confirm(next ? `Mở khóa ${u.full_name}?` : `Khóa ${u.full_name}? Người này sẽ mất quyền truy cập ngay.`, {
      title: next ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
      danger: !next,
    })
    if (!ok) return
    await act({ action: 'set_active', user_id: u.id, active: next })
  }

  async function saveEdit() {
    if (!editing) return
    const ok = await act({ action: 'update', user_id: editing.id, full_name: editing.full_name, role: editing.role })
    if (ok) setEditing(null)
  }

  return (
    <>
      <div className="page-head">
        <h2>Người dùng</h2>
        {!adding && (
          <button className="primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> Thêm tài khoản
          </button>
        )}
      </div>

      {adding && (
      <form className="card form" onSubmit={create}>
        <div className="section-title">Thêm tài khoản</div>
        <div className="grid4">
          <label>
            Tên đăng nhập
            <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="VD: lan" required autoCapitalize="none" />
          </label>
          <label>
            Họ tên
            <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
          </label>
          <label>
            Vai trò
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mật khẩu (tối thiểu 8 ký tự)
            <div className="row">
              <input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} />
              <button type="button" onClick={() => setForm({ ...form, password: randomPassword() })}>
                Tạo
              </button>
            </div>
          </label>
        </div>
        <div className="actions">
          <button className="primary" type="submit" disabled={busy}>
            Thêm tài khoản
          </button>
          <button type="button" onClick={() => setAdding(false)}>
            Hủy
          </button>
        </div>
      </form>
      )}

      {notice && <div className="banner ok">{notice}</div>}
      {error && <div className="banner bad">{error}</div>}

      <div className="table-scroll"><table className="table">
        <thead>
          <tr>
            <th>Họ tên</th>
            <th>Tên đăng nhập</th>
            <th>Vai trò</th>
            <th>Trạng thái</th>
            <th>Đăng nhập gần nhất</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) =>
            editing?.id === u.id ? (
              <tr key={u.id}>
                <td>
                  <input value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} />
                </td>
                <td>{loginName(u.email)}</td>
                <td>
                  <select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value as Role })}>
                    {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td colSpan={2} />
                <td>
                  <button className="primary" disabled={busy} onClick={saveEdit}>
                    Lưu
                  </button>{' '}
                  <button className="link" onClick={() => setEditing(null)}>
                    Hủy
                  </button>
                </td>
              </tr>
            ) : resetting?.id === u.id ? (
              <tr key={u.id}>
                <td>{u.full_name}</td>
                <td>{loginName(u.email)}</td>
                <td colSpan={3}>
                  <div className="row">
                    <input
                      autoFocus
                      placeholder="Nhập mật khẩu mới (tối thiểu 8 ký tự)"
                      value={resetting.password}
                      onChange={(e) => setResetting({ ...resetting, password: e.target.value })}
                    />
                    <button type="button" onClick={() => setResetting({ ...resetting, password: randomPassword() })}>
                      Tạo ngẫu nhiên
                    </button>
                  </div>
                </td>
                <td>
                  <button className="primary" disabled={busy || resetting.password.length < 8} onClick={() => saveReset(u)}>
                    Lưu
                  </button>{' '}
                  <button className="link" onClick={() => setResetting(null)}>
                    Hủy
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={u.id} className={u.active ? '' : 'off'}>
                <td>
                  {u.full_name}
                  {u.id === meId && <small> (bạn)</small>}
                </td>
                <td>{loginName(u.email)}</td>
                <td>{u.role ? ROLE_LABEL[u.role] : <span className="flag bad">Chưa có vai trò</span>}</td>
                <td>{u.active ? <span className="flag ok">Đang hoạt động</span> : <span className="flag bad">Đã khóa</span>}</td>
                <td>{u.last_sign_in_at ? fmtDateTime(u.last_sign_in_at) : '—'}</td>
                <td>
                  <button className="link" onClick={() => setEditing({ id: u.id, full_name: u.full_name, role: u.role ?? 'purchaser' })}>
                    Sửa
                  </button>
                  <button className="link" onClick={() => setResetting({ id: u.id, password: '' })}>
                    Đặt lại mật khẩu
                  </button>
                  {u.id !== meId && (
                    <button className="link" onClick={() => toggleActive(u)}>
                      {u.active ? 'Khóa' : 'Mở khóa'}
                    </button>
                  )}
                </td>
              </tr>
            ),
          )}
          {users.length === 0 && (
            <tr>
              <td colSpan={6}>
                <Empty icon={UserX} title="Chưa có người dùng" />
              </td>
            </tr>
          )}
        </tbody>
      </table></div>

      <h3>Nhật ký quản lý người dùng</h3>
      <div className="card">
        <ul className="timeline" style={{ margin: 0 }}>
          {audit.map((a) => (
            <li key={a.id}>
              <span className="muted">{fmtDateTime(a.created_at)}</span> · <b>{ACTION_LABEL[a.action] ?? a.action}</b>
              {nameOf(a.target_id) && <> · {nameOf(a.target_id)}</>} · bởi {a.profiles?.full_name}
            </li>
          ))}
          {audit.length === 0 && <li className="muted">Chưa có thao tác nào.</li>}
        </ul>
      </div>
    </>
  )
}
