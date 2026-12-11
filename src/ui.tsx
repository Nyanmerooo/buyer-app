import { Component, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Inbox, type LucideIcon } from 'lucide-react'

// Trạng thái danh sách trống: biểu tượng, lời giải thích ngắn và nút hành động (nếu có).
export function Empty({ icon: Icon = Inbox, title, text, action }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="ico">
        <Icon size={26} />
      </span>
      <b>{title}</b>
      {text && <span className="muted">{text}</span>}
      {action}
    </div>
  )
}

// Ô nhập số tiền: tự hiện dấu chấm nghìn (200.000), số lẻ gõ dấu phẩy (33.333,333, tối đa 3 số lẻ).
// value là chuỗi dạng "33333.333" (dấu chấm là dấu thập phân). Dấu chấm gõ vào bị bỏ qua vì ô tự thêm dấu nghìn, tránh nhầm 50.000 thành 50.
const moneyFmt = new Intl.NumberFormat('vi-VN')
const shortFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

export function moneyHint(n: number) {
  if (n >= 1e9) return `${shortFmt.format(n / 1e9)} tỷ`
  if (n >= 1e6) return `${shortFmt.format(n / 1e6)} triệu`
  if (n >= 1e3) return `${shortFmt.format(n / 1e3)} nghìn`
  return ''
}

function moneyValue(raw: string): string {
  const comma = raw.indexOf(',')
  const int = (comma === -1 ? raw : raw.slice(0, comma)).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12)
  if (comma === -1) return int
  return `${int || '0'}.${raw.slice(comma + 1).replace(/\D/g, '').slice(0, 3)}`
}

function moneyText(value: string): string {
  if (!value) return ''
  const [int, dec] = value.split('.')
  const grouped = moneyFmt.format(Number(int))
  return dec === undefined ? grouped : `${grouped},${dec}`
}

export function MoneyInput({ value, onChange, label, placeholder }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string }) {
  const [focused, setFocused] = useState(false)
  const n = Number(value)
  const big = value ? moneyHint(n) : ''
  const hint = focused ? [big, value.includes('.') ? '' : 'số lẻ: dấu ,'].filter(Boolean).join(' · ') : big
  return (
    <div className="money-cell">
      <div className="qty-group">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={moneyText(value)}
          onChange={(e) => onChange(moneyValue(e.target.value))}
          onFocus={(e) => {
            setFocused(true)
            e.target.select()
          }}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          aria-label={label}
          required
        />
        <span className="unit-tag">đ</span>
      </div>
      {hint && <small className="money-hint">{hint}</small>}
    </div>
  )
}

// Hiện khi đang tải dữ liệu thay cho màn hình trống.
export function Loading({ text = 'Đang tải...' }: { text?: string }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      {text}
    </div>
  )
}

// Bắt lỗi hiển thị để màn hình không trắng trơn khi có lỗi bất ngờ.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="login">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <h2>Đã xảy ra lỗi</h2>
          <p className="muted">Ứng dụng gặp lỗi không mong muốn. Hãy tải lại trang; nếu vẫn lỗi, báo cho bộ phận IT.</p>
          <button className="primary" onClick={() => location.reload()}>
            Tải lại trang
          </button>
        </div>
      </div>
    )
  }
}

type ConfirmOpts = { title?: string; confirmText?: string; danger?: boolean }
type ToastKind = 'info' | 'ok' | 'bad'
type ToastItem = { id: number; text: string; kind: ToastKind }
type Dialog = { message: string; opts: ConfirmOpts; resolve: (ok: boolean) => void }
type Theme = 'light' | 'dark'

type UI = {
  confirm: (message: string, opts?: ConfirmOpts) => Promise<boolean>
  toast: (text: string, kind?: ToastKind) => void
  theme: Theme
  toggleTheme: () => void
}

const Ctx = createContext<UI | null>(null)

export function useUI() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useUI phải nằm trong UIProvider')
  return v
}

let nextId = 1

// Hộp thoại xác nhận, thông báo nhỏ và chế độ sáng / tối dùng chung cho cả app.
export function UIProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'))

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  const confirm = useCallback(
    (message: string, opts: ConfirmOpts = {}) => new Promise<boolean>((resolve) => setDialog({ message, opts, resolve })),
    [],
  )

  const toast = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = nextId++
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000)
  }, [])

  function close(ok: boolean) {
    dialog?.resolve(ok)
    setDialog(null)
  }

  useEffect(() => {
    if (!dialog) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Ctx.Provider value={{ confirm, toast, theme, toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) }}>
      {children}
      {dialog && (
        <div className="dialog-overlay" onMouseDown={() => close(false)}>
          <div className="dialog" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{dialog.opts.title ?? 'Xác nhận'}</h3>
            <p>{dialog.message}</p>
            <div className="actions">
              <button onClick={() => close(false)}>Hủy</button>
              <button autoFocus className={dialog.opts.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
                {dialog.opts.confirmText ?? 'Đồng ý'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
