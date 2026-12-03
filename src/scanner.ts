import { useEffect } from 'react'
import { extractToken } from './api'

// Đọc phím theo vị trí phím khi bộ gõ (Unikey / Telex) làm event.key thành 'Process'.
function keyChar(e: KeyboardEvent): string {
  if (/^[0-9a-fA-F-]$/.test(e.key)) return e.key.toLowerCase()
  if (e.key === 'Process' || e.key === 'Unidentified') {
    const letter = /^Key([A-F])$/.exec(e.code)
    if (letter) return letter[1].toLowerCase()
    const digit = /^Digit(\d)$/.exec(e.code)
    if (digit) return digit[1]
    if (e.code === 'Minus') return '-'
  }
  return ''
}

// Máy quét mã vạch USB hoạt động như bàn phím: gõ rất nhanh nội dung QR rồi (thường) nhấn Enter.
// Ở bất kỳ màn hình nào, nếu nhận được chuỗi gõ nhanh có chứa mã PO thì gọi onToken.
export function useBarcodeScanner(onToken: (token: string) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let buf = ''
    let last = 0
    let timer: number | undefined

    const flush = () => {
      const token = extractToken(buf)
      buf = ''
      if (token) onToken(token)
    }
    const onKey = (e: KeyboardEvent) => {
      const now = Date.now()
      if (now - last > 80) buf = '' // gõ chậm là người gõ, bắt đầu lại
      last = now
      window.clearTimeout(timer)
      if (e.key === 'Enter') return flush()
      buf += keyChar(e)
      timer = window.setTimeout(flush, 120) // máy quét không gửi Enter vẫn nhận được
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [enabled, onToken])
}
