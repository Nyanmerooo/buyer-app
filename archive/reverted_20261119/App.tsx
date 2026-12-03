import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { supabase } from './supabase'

type Entry = {
  id: number
  item_name: string
  quantity: number
  note: string | null
  created_at: string
}

export default function App() {
  return (
    <div style={styles.page}>
      <EntryForm />
    </div>
  )
}

function EntryForm() {
  const [itemName, setItemName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])

  async function loadEntries() {
    const { data, error } = await supabase
      .from('test_entries')
      .select('id, item_name, quantity, note, created_at')
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) setError(error.message)
    else setEntries(data)
  }

  useEffect(() => {
    loadEntries()
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    setError('')
    setSaving(true)
    const { error } = await supabase.from('test_entries').insert({
      item_name: itemName.trim(),
      quantity: Number(quantity),
      note: note.trim() || null,
    })
    setSaving(false)
    if (error) {
      setError(error.message)
      return
    }
    setMessage('Đã lưu!')
    setItemName('')
    setQuantity('')
    setNote('')
    loadEntries()
  }

  return (
    <>
      <h1>App test Supabase + Cloudflare</h1>
      <h2>Nhập dữ liệu</h2>
      <form onSubmit={handleSubmit} style={styles.form}>
        <label>
          Tên mặt hàng
          <input style={styles.input} value={itemName} onChange={(e) => setItemName(e.target.value)} required />
        </label>
        <label>
          Số lượng
          <input
            style={styles.input}
            type="number"
            step="0.01"
            min="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </label>
        <label>
          Ghi chú
          <input style={styles.input} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button style={styles.button} type="submit" disabled={saving}>
          {saving ? 'Đang lưu...' : 'Lưu'}
        </button>
      </form>
      {message && <p style={styles.ok}>{message}</p>}
      {error && <p style={styles.error}>{error}</p>}

      <h2>Dữ liệu đã lưu (20 dòng mới nhất)</h2>
      <table style={styles.table}>
        <thead>
          <tr>
            <th>Mặt hàng</th>
            <th>Số lượng</th>
            <th>Ghi chú</th>
            <th>Thời gian</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((r) => (
            <tr key={r.id}>
              <td>{r.item_name}</td>
              <td>{r.quantity}</td>
              <td>{r.note}</td>
              <td>{new Date(r.created_at).toLocaleString('vi-VN')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

const styles: Record<string, CSSProperties> = {
  page: { maxWidth: 640, margin: '40px auto', padding: 16, fontFamily: 'system-ui, sans-serif' },
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
  input: { display: 'block', width: '100%', padding: 8, marginTop: 4, boxSizing: 'border-box' },
  button: { padding: '10px 16px', cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse' },
  ok: { color: 'green' },
  error: { color: 'crimson' },
}
