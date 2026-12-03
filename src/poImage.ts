import QRCode from 'qrcode'
import { fmtDate, fmtNum } from './api'
import { BRAND } from './brand'

export type PoImageData = {
  code: string
  version: number
  supplierName: string
  supplierAddress: string | null
  supplierPhone: string | null
  expectedDate: string
  note: string | null
  qrText: string
  lines: { name: string; unit: string; quantity: number }[]
}

export const LINES_PER_PAGE = 20

const W = 800
const PAD = 32
const ROW_H = 34
const QR_SIZE = 124
const LOGO_SIZE = 96
const DIVIDER_Y = PAD + QR_SIZE + 18
const TITLE_Y = DIVIDER_Y + 42
const INFO_TOP = DIVIDER_Y + 100
const NAVY = '#12365b'
const INK = '#1b2939'
const GRAY = '#53677c'
const LINE = '#9fb0c2'

const COLS = [
  { label: 'STT', w: 52, align: 'center' },
  { label: 'Tên hàng', w: 276, align: 'left' },
  { label: 'ĐVT', w: 64, align: 'center' },
  { label: 'Số lượng', w: 92, align: 'center' },
  { label: 'Thực tế', w: 96, align: 'center' },
  { label: 'Ghi chú', w: 156, align: 'left' },
] as const
const INFO_HALF = (W - PAD * 2) / 2
// Thông tin công ty chưa có thì để dòng chấm hờ, đã điền ở brand.ts thì tự thay bằng chữ thật.
const BLANK = '.'.repeat(34)
const orBlank = (v: string) => v || BLANK

const SIGNERS = ['Người lập phiếu', 'Người giao hàng', 'Người nhận hàng', 'Thủ kho']

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1)
  return t + '…'
}

// Chia chữ thành tối đa maxLines dòng theo độ rộng; dòng cuối bị cắt "…" nếu vẫn dài.
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (cur && ctx.measureText(next).width > maxWidth && lines.length < maxLines - 1) {
      lines.push(cur)
      cur = w
    } else {
      cur = next
    }
  }
  if (cur) lines.push(fit(ctx, cur, maxWidth))
  return lines
}

type InfoRow = { label: string; value: string }

// Cột thông tin (tên in đậm + các dòng nhãn: giá trị); dòng trống bị bỏ, dòng dài xuống dòng.
function layoutInfo(ctx: CanvasRenderingContext2D, name: string, rows: InfoRow[]) {
  ctx.font = 'bold 15px Arial, sans-serif'
  const nameLines = wrap(ctx, name, INFO_HALF - 28, 2)
  ctx.font = '14px Arial, sans-serif'
  const shown = rows.filter((r) => r.value)
  const rowLines = shown.map((r) => wrap(ctx, r.label + r.value, INFO_HALF - 28, 2))
  let y = 42 + (nameLines.length - 1) * 18
  rowLines.forEach((ls) => {
    y += 22 + (ls.length - 1) * 18
  })
  return { nameLines, rows: shown, rowLines, height: y + 14 }
}

async function loadLogo(): Promise<HTMLImageElement | null> {
  if (!BRAND.logo) return null
  try {
    const img = new Image()
    img.src = BRAND.logo
    await img.decode()
    return img
  } catch {
    return null
  }
}

// Mỗi ảnh là một trang phiếu giao nhận, đều có QR; PO dài tự chia nhiều ảnh. Không in giá.
// scale lớn hơn 1 cho ảnh nét hơn khi in (dùng cho PDF).
export async function renderPoImages(d: PoImageData, opts: { scale?: number; format?: 'png' | 'jpeg' } = {}): Promise<string[]> {
  const scale = opts.scale ?? 1
  const qr = new Image()
  qr.src = await QRCode.toDataURL(d.qrText, { width: QR_SIZE * 2, margin: 1, errorCorrectionLevel: 'M' })
  await qr.decode()
  const logo = await loadLogo()

  const pages: PoImageData['lines'][] = []
  for (let i = 0; i < d.lines.length; i += LINES_PER_PAGE) pages.push(d.lines.slice(i, i + LINES_PER_PAGE))

  const SIGN_H = 20 + 22 + 90 // tên người ký + "(Ký, ghi rõ họ tên)" + chỗ ký
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = '16px Arial, sans-serif'

  return pages.map((chunk, pageIdx) => {
    const isLast = pageIdx === pages.length - 1
    const infoTop = INFO_TOP
    const left = layoutInfo(measure, d.supplierName, [
      { label: 'Địa chỉ: ', value: d.supplierAddress ?? '' },
      { label: 'Điện thoại: ', value: d.supplierPhone ?? '' },
    ])
    const right = layoutInfo(measure, BRAND.company.name, [
      { label: 'Địa chỉ: ', value: orBlank(BRAND.company.address) },
      { label: 'Điện thoại: ', value: orBlank(BRAND.company.phone) },
      { label: 'Ngày giao hàng dự kiến: ', value: fmtDate(d.expectedDate) },
    ])
    const INFO_H = Math.max(left.height, right.height)
    measure.font = '16px Arial, sans-serif'
    const tableTop = infoTop + INFO_H + 16
    // Tên hàng dài tự xuống dòng (tối đa 3 dòng), hàng cao theo số dòng.
    const itemLines = chunk.map((l) => wrap(measure, l.name, COLS[1].w - 16, 3))
    const rowH = [ROW_H, ...itemLines.map((ls) => Math.max(ROW_H, ls.length * 20 + 14))]
    const rowTop = rowH.map((_, r) => tableTop + rowH.slice(0, r).reduce((a, b) => a + b, 0))
    const tableBottom = tableTop + rowH.reduce((a, b) => a + b, 0)
    const lastBlock = 28 + 26 + (d.note ? 26 : 0) + 34 + SIGN_H + 4
    const height = tableBottom + (isLast ? lastBlock : 30) + 30 + PAD

    const canvas = document.createElement('canvas')
    canvas.width = W * scale
    canvas.height = height * scale
    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, W, height)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'

    // Dải màu trên cùng; logo, thông tin công ty và mã QR cùng căn giữa theo chiều dọc
    ctx.fillStyle = NAVY
    ctx.fillRect(0, 0, W, 8)
    const zoneMid = PAD + QR_SIZE / 2
    const logoY = zoneMid - LOGO_SIZE / 2
    if (logo) {
      const s = Math.min(LOGO_SIZE / logo.naturalWidth, LOGO_SIZE / logo.naturalHeight)
      const lw = logo.naturalWidth * s
      const lh = logo.naturalHeight * s
      ctx.drawImage(logo, PAD + (LOGO_SIZE - lw) / 2, logoY + (LOGO_SIZE - lh) / 2, lw, lh)
    } else {
      ctx.strokeStyle = '#c3cfdb'
      ctx.setLineDash([5, 4])
      ctx.strokeRect(PAD + 0.5, logoY + 0.5, LOGO_SIZE, LOGO_SIZE)
      ctx.setLineDash([])
      ctx.fillStyle = '#9aa9b9'
      ctx.font = 'bold 14px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('LOGO', PAD + LOGO_SIZE / 2, logoY + LOGO_SIZE / 2 + 5)
      ctx.textAlign = 'left'
    }

    const compX = PAD + LOGO_SIZE + 20
    const compW = W - PAD - QR_SIZE - 20 - compX
    ctx.font = 'bold 22px Arial, sans-serif'
    const nameLines = wrap(ctx, BRAND.company.name.toUpperCase(), compW, 2)
    const details = [
      ['Địa chỉ: ', orBlank(BRAND.company.address)],
      ['Điện thoại: ', orBlank(BRAND.company.phone)],
      ['Mã số thuế: ', orBlank(BRAND.company.taxCode)],
    ]
    const blockH = nameLines.length * 28 + (details.length ? 6 + details.length * 22 : 0)
    let ty = zoneMid - blockH / 2 + 22
    ctx.fillStyle = NAVY
    nameLines.forEach((l) => {
      ctx.fillText(l, compX, ty)
      ty += 28
    })
    ty += details.length ? 6 : 0
    ctx.fillStyle = INK
    ctx.font = '14px Arial, sans-serif'
    details.forEach(([label, v]) => {
      ctx.fillText(fit(ctx, label + v, compW), compX, ty)
      ty += 22
    })
    ctx.drawImage(qr, W - PAD - QR_SIZE, PAD, QR_SIZE, QR_SIZE)

    ctx.strokeStyle = NAVY
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(PAD, DIVIDER_Y)
    ctx.lineTo(W - PAD, DIVIDER_Y)
    ctx.stroke()
    ctx.lineWidth = 1

    // Tiêu đề: mã PO in đậm
    ctx.textAlign = 'center'
    ctx.fillStyle = NAVY
    ctx.font = 'bold 28px Arial, sans-serif'
    ctx.fillText('PHIẾU GIAO NHẬN HÀNG', W / 2, TITLE_Y)
    const lead = 'Theo đơn đặt hàng số '
    const codeText = d.code + (d.version > 1 ? ` (bản sửa v${d.version})` : '')
    ctx.font = '17px Arial, sans-serif'
    const leadW = ctx.measureText(lead).width
    ctx.font = 'bold 17px Arial, sans-serif'
    const codeW = ctx.measureText(codeText).width
    const subX = (W - leadW - codeW) / 2
    ctx.textAlign = 'left'
    ctx.font = '17px Arial, sans-serif'
    ctx.fillStyle = INK
    ctx.fillText(lead, subX, TITLE_Y + 28)
    ctx.font = 'bold 17px Arial, sans-serif'
    ctx.fillStyle = NAVY
    ctx.fillText(codeText, subX + leadW, TITLE_Y + 28)
    ctx.textAlign = 'center'
    ctx.fillStyle = GRAY
    ctx.font = '13px Arial, sans-serif'
    ctx.fillText(`Trang ${pageIdx + 1}/${pages.length}  ·  Tổng ${d.lines.length} dòng`, W / 2, TITLE_Y + 48)
    ctx.textAlign = 'left'

    // Khung thông tin: bên giao (NCC) và bên nhận (công ty); tên dài xuống dòng
    const half = (W - PAD * 2) / 2
    ctx.strokeStyle = LINE
    ctx.strokeRect(PAD + 0.5, infoTop + 0.5, W - PAD * 2, INFO_H)
    ctx.beginPath()
    ctx.moveTo(PAD + half, infoTop)
    ctx.lineTo(PAD + half, infoTop + INFO_H)
    ctx.stroke()
    const drawInfo = (x: number, title: string, col: ReturnType<typeof layoutInfo>) => {
      ctx.fillStyle = GRAY
      ctx.font = 'bold 11px Arial, sans-serif'
      ctx.fillText(title, x, infoTop + 20)
      ctx.font = 'bold 15px Arial, sans-serif'
      ctx.fillStyle = INK
      col.nameLines.forEach((l, i) => ctx.fillText(l, x, infoTop + 42 + i * 18))
      let y = infoTop + 42 + (col.nameLines.length - 1) * 18
      col.rows.forEach((r, i) => {
        y += 22
        ctx.font = '14px Arial, sans-serif'
        col.rowLines[i].forEach((line, j) => {
          if (j === 0) {
            ctx.fillStyle = GRAY
            ctx.fillText(r.label, x, y)
            const lw = ctx.measureText(r.label).width
            ctx.fillStyle = INK
            ctx.fillText(line.slice(r.label.length), x + lw, y)
          } else {
            ctx.fillStyle = INK
            ctx.fillText(line, x, y)
          }
          if (j < col.rowLines[i].length - 1) y += 18
        })
      })
    }
    drawInfo(PAD + 14, 'ĐƠN VỊ GIAO (NCC)', left)
    drawInfo(PAD + half + 14, 'ĐƠN VỊ NHẬN', right)

    // Bảng hàng: có kẻ ô như phiếu in
    const xs: number[] = []
    COLS.reduce((x, c) => {
      xs.push(x)
      return x + c.w
    }, PAD)
    ctx.fillStyle = '#e9f2fa'
    ctx.fillRect(PAD, tableTop, W - PAD * 2, ROW_H)
    ctx.strokeStyle = LINE
    ctx.strokeRect(PAD + 0.5, tableTop + 0.5, W - PAD * 2, tableBottom - tableTop)
    for (let r = 1; r < rowH.length; r++) {
      ctx.beginPath()
      ctx.moveTo(PAD, rowTop[r] + 0.5)
      ctx.lineTo(W - PAD, rowTop[r] + 0.5)
      ctx.stroke()
    }
    xs.slice(1).forEach((x) => {
      ctx.beginPath()
      ctx.moveTo(x + 0.5, tableTop)
      ctx.lineTo(x + 0.5, tableBottom)
      ctx.stroke()
    })

    const cell = (lines: string[], col: number, row: number, bold = false, align: 'left' | 'center' | 'right' = COLS[col].align) => {
      const c = COLS[col]
      ctx.font = `${bold ? 'bold ' : ''}16px Arial, sans-serif`
      ctx.textAlign = align
      const x = align === 'center' ? xs[col] + c.w / 2 : align === 'right' ? xs[col] + c.w - 8 : xs[col] + 8
      const y0 = rowTop[row] + (rowH[row] - lines.length * 20) / 2 + 15
      lines.forEach((t, i) => ctx.fillText(fit(ctx, t, c.w - (row === 0 ? 8 : 16)), x, y0 + i * 20))
      ctx.textAlign = 'left'
    }
    ctx.fillStyle = INK
    COLS.forEach((c, i) => cell([c.label], i, 0, true, 'center'))
    chunk.forEach((l, i) => {
      ctx.fillStyle = INK
      cell([String(pageIdx * LINES_PER_PAGE + i + 1)], 0, i + 1)
      cell(itemLines[i], 1, i + 1)
      cell([l.unit], 2, i + 1)
      cell([fmtNum(l.quantity)], 3, i + 1, true)
    })

    let y = tableBottom
    if (isLast) {
      y += 28
      ctx.fillStyle = INK
      ctx.font = 'bold 16px Arial, sans-serif'
      ctx.fillText(`Tổng cộng: ${d.lines.length} mặt hàng`, PAD, y)
      if (d.note) {
        y += 26
        ctx.font = '15px Arial, sans-serif'
        ctx.fillText(fit(ctx, 'Ghi chú: ' + d.note, W - PAD * 2), PAD, y)
      }
      y += 34
      ctx.textAlign = 'right'
      ctx.font = 'italic 16px Arial, sans-serif'
      ctx.fillText('Ngày ........ tháng ........ năm ............', W - PAD, y)
      y += 26
      const colW = (W - PAD * 2) / SIGNERS.length
      SIGNERS.forEach((s, i) => {
        const cx = PAD + colW * i + colW / 2
        ctx.textAlign = 'center'
        ctx.font = 'bold 16px Arial, sans-serif'
        ctx.fillStyle = INK
        ctx.fillText(s, cx, y)
        ctx.font = 'italic 13px Arial, sans-serif'
        ctx.fillStyle = GRAY
        ctx.fillText('(Ký, ghi rõ họ tên)', cx, y + 20)
      })
      ctx.textAlign = 'left'
      y += 20 + 90
    } else {
      y += 30
      ctx.fillStyle = GRAY
      ctx.font = 'italic 14px Arial, sans-serif'
      ctx.fillText('Còn tiếp ở trang sau...', PAD, y)
    }

    y += 30
    ctx.fillStyle = '#718090'
    ctx.font = '13px Arial, sans-serif'
    ctx.fillText('Vui lòng xuất trình mã QR khi giao hàng.  Tạo lúc ' + new Date().toLocaleString('vi-VN'), PAD, y)

    return opts.format === 'jpeg' ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png')
  })
}
