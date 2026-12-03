import { useMemo, useRef, useState } from 'react'

export type ComboOption = { value: string; label: string; code?: string | null; group?: string }

// So khớp không phân biệt hoa thường, dấu và khoảng trắng thừa.
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const MAX_SHOWN = 40

// Ô nhập có gợi ý: gõ mã hoặc tên (nhiều từ, không cần đúng thứ tự) để lọc, rồi chọn bằng chuột hoặc phím.
export default function Combobox({
  options,
  value,
  onChange,
  placeholder,
  ariaLabel,
  required,
  disabled,
  freeText,
  onFreeTextChange,
  emptyText = 'Không có kết quả. Thử gõ mã hoặc một phần tên khác.',
}: {
  options: ComboOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  required?: boolean
  disabled?: boolean
  // Chế độ gõ tự do: không chọn từ gợi ý thì giữ nguyên chữ đã gõ (freeText) thay vì bỏ.
  freeText?: string
  onFreeTextChange?: (text: string) => void
  emptyText?: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [navigated, setNavigated] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.value === value)
  const text = (o?: ComboOption) => (o ? (o.code ? `${o.code} · ${o.label}` : o.label) : '')

  const matches = useMemo(() => {
    const tokens = fold(query).split(' ').filter(Boolean)
    if (tokens.length === 0) return options
    return options.filter((o) => {
      const hay = fold(`${o.code ?? ''} ${o.label}`)
      return tokens.every((t) => hay.includes(t))
    })
  }, [options, query])
  const shown = matches.slice(0, MAX_SHOWN)

  function pick(o: ComboOption) {
    onChange(o.value)
    onFreeTextChange?.('')
    setOpen(false)
    setQuery('')
  }

  function move(delta: number) {
    setNavigated(true)
    const next = Math.min(Math.max(active + delta, 0), shown.length - 1)
    setActive(next)
    listRef.current?.querySelector<HTMLElement>(`[data-i='${next}']`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="combo">
      <input
        value={open ? query : selected ? text(selected) : (freeText ?? '')}
        placeholder={placeholder}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        autoComplete="off"
        onFocus={(e) => {
          setOpen(true)
          setQuery(freeText ?? '')
          setActive(0)
          setNavigated(false)
          e.target.select()
        }}
        onBlur={() => {
          setOpen(false)
          setQuery('')
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setActive(0)
          setNavigated(false)
          if (onFreeTextChange) {
            onFreeTextChange(e.target.value)
            if (value) onChange('')
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (!open) setOpen(true)
            else move(1)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            move(-1)
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (shown[active] && (!onFreeTextChange || navigated)) pick(shown[active])
            else setOpen(false)
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {open && (
        <div className="combo-list" ref={listRef} role="listbox">
          {shown.map((o, i) => (
            <div key={o.value}>
              {o.group && o.group !== shown[i - 1]?.group && <div className="combo-group">{o.group}</div>}
              <div
                className={`combo-opt${i === active ? ' active' : ''}${o.value === value ? ' picked' : ''}`}
                data-i={i}
                role="option"
                aria-selected={o.value === value}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(o)
                }}
                onMouseEnter={() => {
                  setActive(i)
                  setNavigated(true)
                }}
              >
                {o.code && <span className="combo-code">{o.code}</span>}
                <span>{o.label}</span>
              </div>
            </div>
          ))}
          {shown.length === 0 && <div className="combo-empty">{emptyText}</div>}
          {matches.length > shown.length && <div className="combo-empty">Còn {matches.length - shown.length} kết quả, gõ thêm để lọc.</div>}
        </div>
      )}
    </div>
  )
}
