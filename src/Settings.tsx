import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useUI } from './ui'

// Cài đặt hệ thống (admin): công tắc bật / tắt duyệt PO.
export default function Settings() {
  const [requireApproval, setRequireApproval] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUI()

  async function load() {
    const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'require_po_approval').maybeSingle()
    if (error) return setError(error.message)
    setRequireApproval(data?.value === true)
  }

  useEffect(() => {
    load()
  }, [])

  async function toggle() {
    if (requireApproval === null) return
    const next = !requireApproval
    if (!(await ui.confirm(next ? 'Bật duyệt: PO mới và PO được sửa sẽ phải chờ admin duyệt. Tiếp tục?' : 'Tắt duyệt: PO mới có hiệu lực ngay. Tiếp tục?', { title: next ? 'Bật duyệt PO' : 'Tắt duyệt PO' }))) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('set_require_po_approval', { p_value: next })
    setBusy(false)
    if (error) return setError(error.message)
    ui.toast(next ? 'Đã bật duyệt PO.' : 'Đã tắt duyệt PO.', 'ok')
    load()
  }

  return (
    <>
      <div className="page-head">
        <h2>Cài đặt</h2>
      </div>
      <div className="card">
        <div className="row-between" style={{ margin: 0 }}>
          <div>
            <div className="section-title" style={{ marginBottom: 4 }}>
              Duyệt PO {requireApproval !== null && <span className={`flag ${requireApproval ? 'ok' : 'off'}`}>{requireApproval ? 'Đang bật' : 'Đang tắt'}</span>}
            </div>
            <div className="muted">Khi bật, PO mới và PO vừa sửa phải được admin duyệt mới có hiệu lực. Các PO đã có hiệu lực không bị ảnh hưởng.</div>
          </div>
          {requireApproval !== null && (
            <button
              type="button"
              role="switch"
              aria-checked={requireApproval}
              aria-label="Bật hoặc tắt duyệt PO"
              className={`switch${requireApproval ? ' on' : ''}`}
              disabled={busy}
              onClick={toggle}
            />
          )}
        </div>
        {error && <div className="banner bad" style={{ marginBottom: 0 }}>{error}</div>}
      </div>
    </>
  )
}
