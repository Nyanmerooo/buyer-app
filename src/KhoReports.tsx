import { useEffect, useState } from 'react'
import { BellRing, CheckCircle2 } from 'lucide-react'
import { supabase } from './supabase'
import { fmtDateTime, fmtNum, go, type PoStatus } from './api'
import { StatusBadge } from './OrderList'
import { Empty, Loading } from './ui'

type Report = {
  id: number
  po_id: number
  code: string
  status: PoStatus
  supplier_name: string
  comment: string | null
  created_at: string
  reporter: string | null
  handled_at: string | null
  handled_note: string | null
  pending: boolean
}
type Short = { po_id: number; item_name: string; unit: string; qty_short: number }

// Các PO kho báo NCC không giao thêm được (đã đóng theo số thực nhận), cho thu mua và admin xử lý.
export default function KhoReports() {
  const [rows, setRows] = useState<Report[] | null>(null)
  const [shorts, setShorts] = useState<Short[]>([])
  const [tab, setTab] = useState<'pending' | 'done'>('pending')
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      .from('kho_reports')
      .select('id, po_id, code, status, supplier_name, comment, created_at, reporter, handled_at, handled_note, pending')
      .order('created_at', { ascending: false })
      .then(async ({ data, error }) => {
        if (error) return setError(error.message)
        const list = (data ?? []) as Report[]
        setRows(list)
        if (list.length === 0) return
        const { data: p } = await supabase
          .from('po_line_progress')
          .select('po_id, item_name, unit, qty_short')
          .in('po_id', list.map((r) => r.po_id))
          .gt('qty_short', 0)
        setShorts((p ?? []) as Short[])
      })
  }, [])

  if (error) return <div className="banner bad">{error}</div>
  if (!rows) return <Loading />

  const pendingCount = rows.filter((r) => r.pending).length
  const shown = rows.filter((r) => (tab === 'pending' ? r.pending : !r.pending))

  return (
    <>
      <div className="page-head">
        <h2>PO kho báo thiếu</h2>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        PO đã có, kho báo nhà cung cấp không giao thêm được nên đã đóng theo số thực nhận. Mở PO để tạo PO cho phần thiếu, mở lại PO nếu nhà cung cấp giao bổ sung, hoặc đánh dấu đã xử lý (admin).
      </p>
      <div className="subtabs">
        <button className={tab === 'pending' ? 'on' : ''} onClick={() => setTab('pending')}>
          Cần xử lý{pendingCount > 0 ? ` (${pendingCount})` : ''}
        </button>
        <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>
          Đã xử lý
        </button>
      </div>

      {shown.length === 0 && (
        <div className="card">
          <Empty
            icon={tab === 'pending' ? CheckCircle2 : BellRing}
            title={tab === 'pending' ? 'Không có PO nào cần xử lý' : 'Chưa có PO nào đã xử lý'}
          />
        </div>
      )}
      {shown.map((r) => {
        const lines = shorts.filter((s) => s.po_id === r.po_id)
        return (
          <div key={r.id} className="card report" onClick={() => go(`/po/${r.po_id}`)}>
            <div className="row-between" style={{ margin: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <b>{r.code}</b>
                <StatusBadge status={r.status} />
                <span className="muted">{r.supplier_name}</span>
              </div>
              <span className="muted">
                {r.reporter} · {fmtDateTime(r.created_at)}
              </span>
            </div>
            <div className="comment" style={{ marginTop: 8 }}>
              Lý do kho: “{r.comment}”
            </div>
            {lines.length > 0 && (
              <div className="muted" style={{ marginTop: 6 }}>
                Còn thiếu: {lines.map((l) => `${l.item_name} (${fmtNum(l.qty_short)} ${l.unit})`).join(', ')}
              </div>
            )}
            {r.handled_at && (
              <div className="muted" style={{ marginTop: 6 }}>
                Đã xử lý lúc {fmtDateTime(r.handled_at)}
                {r.handled_note ? `: ${r.handled_note}` : ''}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}
