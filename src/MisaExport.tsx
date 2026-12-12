import { useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { fmtDate, fmtMoney, todayVN } from './api'
import { MISA_CONFIG, PENDING, buildMisaRows, downloadMisaXlsx, loadMisaPos, type MisaPo } from './misa'
import { Empty, useUI } from './ui'
import DateInput from './DateInput'

// Xuất chứng từ mua hàng nhập kho theo mẫu AMIS: mỗi PO hoàn tất / đóng thiếu là một phiếu, gộp mọi lần nhận.
export default function MisaExport() {
  const [from, setFrom] = useState(todayVN().slice(0, 8) + '01')
  const [to, setTo] = useState(todayVN())
  const [pos, setPos] = useState<MisaPo[] | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ui = useUI()

  async function load() {
    setBusy(true)
    setError('')
    try {
      const list = await loadMisaPos(from, to)
      setPos(list)
      setPicked(new Set(list.map((p) => p.id)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được dữ liệu')
    }
    setBusy(false)
  }

  async function download() {
    const chosen = (pos ?? []).filter((p) => picked.has(p.id))
    if (chosen.length === 0) return
    setBusy(true)
    try {
      await downloadMisaXlsx(chosen, `MISA_nhap-kho_${from}_${to}.xlsx`)
      ui.toast(`Đã xuất ${chosen.length} phiếu nhập (${buildMisaRows(chosen).length} dòng).`, 'ok')
    } catch {
      ui.toast('Không tạo được file .xlsx. Vui lòng thử lại.', 'bad')
    }
    setBusy(false)
  }

  const chosenCount = pos ? pos.filter((p) => picked.has(p.id)).length : 0

  return (
    <div className="card form">
      <div className="section-title" style={{ marginBottom: 0 }}>
        <FileSpreadsheet size={18} style={{ marginRight: 8 }} />
        <span style={{ flex: 1 }}>Xuất file nhập MISA (.xlsx)</span>
      </div>
      <div className="muted">
        Mỗi PO đã hoàn tất hoặc đóng thiếu là một phiếu nhập, mỗi mặt hàng một dòng, số lượng là tổng SL đạt của các lần nhận. Lọc theo ngày của lần nhận cuối cùng.
      </div>
      <div className="banner warn" style={{ margin: 0 }}>
        Thành tiền = đơn giá × số lượng (không tính thuế). Tiền thuế GTGT = thành tiền × % thuế nhập lúc lên PO (dòng PO cũ chưa có thuế dùng {MISA_CONFIG.vatRate}%). Cột "Nhận kèm hóa đơn" mặc định "{MISA_CONFIG.receiveInvoice}", số phiếu nhập và số hóa đơn lấy mã PO, ngày hóa đơn = ngày hạch toán, mã kho {MISA_CONFIG.warehouse}, mã công trình {MISA_CONFIG.project}, TK kho mặc định {MISA_CONFIG.stockAccount}. Mã chưa có ghi
        chữ <b>{PENDING}</b>.
      </div>
      <div className="grid3">
        <label>
          Từ ngày nhận
          <DateInput value={from} onChange={setFrom} />
        </label>
        <label>
          Đến ngày nhận
          <DateInput value={to} onChange={setTo} />
        </label>
        <div />
        <div className="actions" style={{ margin: 0 }}>
          <button disabled={busy || !from || !to} onClick={load}>
            {busy ? 'Đang tải...' : 'Xem danh sách PO'}
          </button>
        </div>
      </div>
      {error && <div className="banner bad">{error}</div>}

      {pos && pos.length === 0 && <Empty icon={FileSpreadsheet} title="Không có PO nào phù hợp" text="Chỉ PO hoàn tất hoặc đóng thiếu có lần nhận cuối trong khoảng ngày này." />}
      {pos && pos.length > 0 && (
        <>
          <div className="table-scroll"><table className="table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={chosenCount === pos.length}
                    onChange={(e) => setPicked(e.target.checked ? new Set(pos.map((p) => p.id)) : new Set())}
                  />
                </th>
                <th>Mã PO</th>
                <th>Nhà cung cấp</th>
                <th>Ngày nhận cuối</th>
                <th className="num">Dòng</th>
                <th className="num">Thành tiền</th>
                <th className="num">Tiền thuế</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pos.map((p) => (
                <tr key={p.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${p.code}`}
                      checked={picked.has(p.id)}
                      onChange={(e) =>
                        setPicked((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(p.id)
                          else next.delete(p.id)
                          return next
                        })
                      }
                    />
                  </td>
                  <td>
                    <b>{p.code}</b>
                  </td>
                  <td>{p.supplier?.name}</td>
                  <td>{fmtDate(p.lastIso)}</td>
                  <td className="num">{p.lines.length}</td>
                  <td className="num">{fmtMoney(p.total)}</td>
                  <td className="num">{fmtMoney(p.vatTotal)}</td>
                  <td>{p.missingCodes > 0 && <span className="flag warn">Thiếu {p.missingCodes} mã</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="actions" style={{ margin: 0 }}>
            <button className="primary" disabled={busy || chosenCount === 0} onClick={download}>
              {busy ? 'Đang tạo file...' : `Tải file .xlsx (${chosenCount} PO)`}
            </button>
            <span className="muted">Mã thiếu sẽ ghi chữ {PENDING} trong file.</span>
          </div>
        </>
      )}
    </div>
  )
}
