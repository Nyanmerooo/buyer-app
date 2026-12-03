import { useState, type FormEvent } from 'react'
import { supabase } from './supabase'
import { go } from './api'

function translate(message: string) {
  if (/different from the old/i.test(message)) return 'Mật khẩu mới phải khác mật khẩu cũ'
  if (/weak|at least|characters/i.test(message)) return 'Mật khẩu quá yếu hoặc quá ngắn'
  return message
}

// Người dùng tự đổi mật khẩu. forced = lần đăng nhập đầu hoặc vừa được admin đặt lại: bắt buộc đổi.
export default function ChangePassword({ email, forced = false }: { email: string; forced?: boolean }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (next.length < 8) return setError('Mật khẩu mới tối thiểu 8 ký tự')
    if (next !== confirm) return setError('Mật khẩu nhập lại không khớp')
    setBusy(true)
    if (!forced) {
      // Xác nhận lại mật khẩu cũ trước khi đổi.
      const { error } = await supabase.auth.signInWithPassword({ email, password: current })
      if (error) {
        setBusy(false)
        return setError('Mật khẩu hiện tại không đúng')
      }
    }
    const { error } = await supabase.auth.updateUser({ password: next, data: { must_change_password: false } })
    setBusy(false)
    if (error) return setError(translate(error.message))
    setDone(true)
  }

  if (done) {
    return (
      <div className="card">
        <p className="ok">Đã đổi mật khẩu.</p>
        <button className="primary" onClick={() => go('/')}>
          Tiếp tục
        </button>
      </div>
    )
  }

  return (
    <form className="card form" style={{ maxWidth: 420 }} onSubmit={submit}>
      <h2>{forced ? 'Đổi mật khẩu để tiếp tục' : 'Đổi mật khẩu'}</h2>
      {forced && <div className="banner">Đây là lần đăng nhập đầu hoặc mật khẩu vừa được đặt lại. Vui lòng tự đặt mật khẩu mới.</div>}
      {!forced && (
        <label>
          Mật khẩu hiện tại
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        </label>
      )}
      <label>
        Mật khẩu mới (tối thiểu 8 ký tự)
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} autoComplete="new-password" />
      </label>
      <label>
        Nhập lại mật khẩu mới
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Đang lưu...' : 'Đổi mật khẩu'}
        </button>
        {!forced && <a href="#/">Hủy bỏ</a>}
      </div>
    </form>
  )
}
