import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from './supabase'
import { go, type PoStatus } from './api'
import { StatusBadge, cleanTerm } from './OrderList'

type Hit = { id: number; code: string; supplier_name: string; status: PoStatus }

// Ô tìm nhanh PO theo mã hoặc nhà cung cấp trên thanh trên, dùng được ở mọi màn hình.
export default function QuickSearch() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const term = cleanTerm(q)

  useEffect(() => {
    if (term.length < 2) {
      setHits([])
      setLoading(false)
      return
    }
    let stale = false
    setLoading(true)
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('po_overview')
        .select('id, code, supplier_name, status')
        .or(`code.ilike.%${term}%,supplier_name.ilike.%${term}%`)
        .order('created_at', { ascending: false })
        .limit(6)
      if (stale) return
      setHits((data ?? []) as Hit[])
      setLoading(false)
    }, 250)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [term])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [])

  function pick(h: Hit) {
    go(`/po/${h.id}`)
    setQ('')
    setOpen(false)
  }

  return (
    <div className="quick-search search-box" ref={box}>
      <Search size={16} />
      <input
        value={q}
        placeholder="Tìm nhanh PO..."
        aria-label="Tìm nhanh PO"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && hits[0]) {
            e.preventDefault()
            pick(hits[0])
          }
        }}
      />
      {open && term.length >= 2 && (
        <div className="dropdown quick-results">
          {hits.map((h) => (
            <button key={h.id} type="button" onClick={() => pick(h)}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{h.code}</b>
                <span className="muted" style={{ display: 'block' }}>
                  {h.supplier_name}
                </span>
              </span>
              <StatusBadge status={h.status} />
            </button>
          ))}
          {hits.length === 0 && <div className="muted" style={{ padding: '10px 12px' }}>{loading ? 'Đang tìm...' : 'Không có PO phù hợp.'}</div>}
        </div>
      )}
    </div>
  )
}
