import { useEffect, useRef, useState } from 'react'
import { CalendarDays } from 'lucide-react'

const toText = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '')

// "dd/mm/yyyy" -> "yyyy-mm-dd"; null nếu sai định dạng hoặc ngày không tồn tại.
function parse(text: string): string | null {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return null
  const [, d, mo, y] = m
  const dt = new Date(`${y}-${mo}-${d}T00:00:00`)
  return dt.getFullYear() === Number(y) && dt.getMonth() + 1 === Number(mo) && dt.getDate() === Number(d) ? `${y}-${mo}-${d}` : null
}

function mask(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 8)
  let out = d.slice(0, 2)
  if (d.length > 2) out += '/' + d.slice(2, 4)
  if (d.length > 4) out += '/' + d.slice(4, 8)
  return out
}

// Ô ngày luôn hiện dd/mm/yyyy (ô ngày của trình duyệt hiện theo ngôn ngữ máy). value và onChange dùng yyyy-mm-dd.
export default function DateInput({
  value,
  onChange,
  min,
  max,
  required,
  ariaLabel,
}: {
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  required?: boolean
  ariaLabel?: string
}) {
  const [text, setText] = useState(toText(value))
  const textRef = useRef<HTMLInputElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)

  // Giá trị đổi từ bên ngoài (nút "Chọn hôm nay", xóa bộ lọc...) thì cập nhật chữ hiển thị.
  useEffect(() => {
    if (parse(text) !== value && !(value === '' && text === '')) setText(toText(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const iso = parse(text)
  const outOfRange = iso !== null && ((min !== undefined && iso < min) || (max !== undefined && iso > max))
  const invalid = text !== '' && (iso === null || outOfRange)

  useEffect(() => {
    textRef.current?.setCustomValidity(invalid ? (outOfRange ? 'Ngày không hợp lệ (không được ở quá khứ)' : 'Nhập ngày theo dạng dd/mm/yyyy') : '')
  }, [invalid, outOfRange])

  function typed(raw: string) {
    const masked = mask(raw)
    setText(masked)
    if (masked === '') return onChange('')
    const next = parse(masked)
    if (next && !(min !== undefined && next < min) && !(max !== undefined && next > max)) onChange(next)
  }

  return (
    <div className="date-input">
      <input
        ref={textRef}
        value={text}
        onChange={(e) => typed(e.target.value)}
        placeholder="dd/mm/yyyy"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        required={required}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
      />
      <button
        type="button"
        className="icon-btn"
        tabIndex={-1}
        aria-label="Chọn ngày từ lịch"
        onClick={() => pickerRef.current?.showPicker?.()}
      >
        <CalendarDays size={16} />
      </button>
      <input
        ref={pickerRef}
        className="date-native"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          setText(toText(e.target.value))
          onChange(e.target.value)
        }}
      />
    </div>
  )
}
