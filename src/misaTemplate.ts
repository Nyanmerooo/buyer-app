// Cấu trúc file mẫu "Chứng từ mua hàng trong nước nhập kho" của AMIS (sheet "Mua hang trong nuoc"), đọc từ archive/FILE LOAD MISA.xls.
// Dòng 1-6 hướng dẫn, dòng 7 nhóm cột Z:BF, dòng 8 tiêu đề, dữ liệu từ dòng 9.

export const MISA_SHEET = 'Mua hang trong nuoc'

export const MISA_INSTRUCTIONS = [
  'FILE MẪU CHỨNG TỪ MUA HÀNG TRONG NƯỚC ĐỂ NHẬP VÀO PHẦN MỀM AMIS ACCOUNTING',
  'Hướng dẫn:',
  '- Điền dữ liệu vào các cột tương ứng trên file này',
  '- Các cột có dấu (*) là những cột bắt buộc',
  '- Nếu muốn nhập nhiều thông tin hơn người dùng có thể tải mẫu đầy đủ/hoặc tự thêm cột trên mẫu cơ bản',
  '- Các dòng dữ liệu phía dưới chỉ là ví dụ minh họa',
]

// Thứ tự cột A..BF (58 cột). Dùng chỉ số cột để điền, không dùng tên, vì tên có thể đổi theo phiên bản MISA.
export const MISA_HEADERS = [
  'Hình thức mua hàng',
  'Phương thức thanh toán',
  'Nhận kèm hóa đơn',
  'Ngày hạch toán (*)',
  'Ngày chứng từ (*)',
  'Số phiếu nhập (*)',
  'Số chứng từ ghi nợ/Số chứng từ thanh toán',
  'Mẫu số HĐ',
  'Ký hiệu HĐ',
  'Số hóa đơn',
  'Ngày hóa đơn',
  'Số tài khoản chi',
  'Tên ngân hàng chi',
  'Mã nhà cung cấp',
  'Tên nhà cung cấp',
  'Địa chỉ',
  'Mã số thuế',
  'Người giao hàng',
  'Diễn giải',
  'Số tài khoản nhận',
  'Tên ngân hàng nhận',
  'Lý do chi/nội dung thanh toán',
  'Mã nhân viên mua hàng',
  'Số lượng chứng từ kèm theo',
  'Hạn thanh toán',
  'Mã hàng (*)',
  'Tên hàng',
  'Là dòng ghi chú',
  'Mã kho',
  'Vị trí',
  'Hàng hóa giữ hộ/bán hộ',
  'TK kho/TK chi phí (*)',
  'TK công nợ/TK tiền (*)',
  'ĐVT',
  'Số lượng',
  'Đơn giá',
  'Thành tiền',
  'Tỷ lệ CK (%)',
  'Tiền chiết khấu',
  '% thuế GTGT',
  '% thuế suất KHAC',
  'Tiền thuế GTGT',
  'TK thuế GTGT',
  'Phí hàng về kho/Chi phí mua hàng',
  'Nhóm HHDV mua vào',
  'Số Lệnh sản xuất',
  'Mã khoản mục chi phí',
  'Mã đơn vị',
  'Mã đối tượng THCP',
  'Mã công trình',
  'Số đơn đặt hàng',
  'Số đơn mua hàng',
  'Số hợp đồng mua',
  'Số hợp đồng bán',
  'Mã thống kê',
  'Số khế ước đi vay',
  'Số khế ước cho vay',
  'CP không hợp lý',
]

// Độ rộng cột (ký tự) theo mẫu.
export const MISA_WIDTHS = [
  18.7, 18.7, 18.7, 20.3, 19.3, 17.1, 17.1, 17.1, 17.1, 17.1, 17.1, 16.7, 18.1, 17.1, 22.1, 17.1, 17.1, 22.4, 20.6, 18.7, 22.4, 18.1, 15.6, 13.7,
  14.7, 17.6, 17.6, 10.6, 11.7, 11.7, 18.4, 14.6, 14.6, 14.6, 14.6, 14.6, 14.6, 16.9, 16.9, 16.9, 16.9, 16.9, 16.9, 15.3, 14.4, 14.4, 17.6, 11.0, 14.4,
  14.4, 14.4, 14.4, 13.4, 14.6, 13.4, 18.7, 21.7, 10.6,
]

// Chỉ số cột (bắt đầu từ 0) của các cột được điền.
export const COL = {
  purchaseType: 0, // A
  payment: 1, // B
  receiveInvoice: 2, // C
  postingDate: 3, // D
  voucherDate: 4, // E
  voucherNo: 5, // F
  invoiceNo: 9, // J
  invoiceDate: 10, // K
  supplierCode: 13, // N
  supplierName: 14, // O
  address: 15, // P
  taxCode: 16, // Q
  description: 18, // S
  employee: 22, // W
  itemCode: 25, // Z
  itemName: 26, // AA
  warehouse: 28, // AC
  stockAccount: 31, // AF
  debtAccount: 32, // AG
  unit: 33, // AH
  quantity: 34, // AI
  price: 35, // AJ
  amount: 36, // AK
  vatRate: 39, // AN
  vatAmount: 41, // AP
  vatAccount: 42, // AQ
  purchaseGroup: 44, // AS
  project: 49, // AX
  unreasonable: 57, // BF
}
