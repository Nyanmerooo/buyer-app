// Ghép các ảnh JPEG thành file PDF A4 (mỗi ảnh một trang). Chữ nằm trong ảnh nên không cần nhúng font tiếng Việt.
const A4_W = 595.28
const A4_H = 841.89
const MARGIN = 28

export async function imagesToPdf(imageUrls: string[]): Promise<Blob> {
  const pages = await Promise.all(
    imageUrls.map(async (url) => {
      const img = new Image()
      img.src = url
      await img.decode()
      const jpeg = new Uint8Array(await (await fetch(url)).arrayBuffer())
      return { jpeg, width: img.naturalWidth, height: img.naturalHeight }
    }),
  )

  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b
    chunks.push(u)
    size += u.length
  }
  const begin = (n: number) => {
    offsets[n] = size
    push(`${n} 0 obj\n`)
  }
  const end = () => push('\nendobj\n')

  // Đánh số: 1 = Catalog, 2 = Pages, mỗi trang dùng 3 số (Page, Contents, Image).
  const pageNo = (i: number) => 3 + i * 3
  const total = 2 + pages.length * 3

  push('%PDF-1.4\n')
  begin(1)
  push('<< /Type /Catalog /Pages 2 0 R >>')
  end()
  begin(2)
  push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageNo(i)} 0 R`).join(' ')}] >>`)
  end()

  pages.forEach((p, i) => {
    const s = Math.min((A4_W - MARGIN * 2) / p.width, (A4_H - MARGIN * 2) / p.height)
    const w = p.width * s
    const h = p.height * s
    const x = (A4_W - w) / 2
    const y = A4_H - MARGIN - h
    const content = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`

    begin(pageNo(i))
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W} ${A4_H}] /Resources << /XObject << /Im0 ${pageNo(i) + 2} 0 R >> >> /Contents ${pageNo(i) + 1} 0 R >>`)
    end()
    begin(pageNo(i) + 1)
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    end()
    begin(pageNo(i) + 2)
    push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
    push(p.jpeg)
    push('\nendstream')
    end()
  })

  const xref = size
  push(`xref\n0 ${total + 1}\n0000000000 65535 f \n`)
  for (let n = 1; n <= total; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' })
}
