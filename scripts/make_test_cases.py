"""Tạo docs/Kich_ban_test_nguoi_dung.xlsx (kịch bản test cho người dùng, chỉ happy case). Chạy: python scripts/make_test_cases.py"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / "docs" / "Kich_ban_test_nguoi_dung.xlsx"

NAVY = "0F172A"
BLUE = "2563EB"
GREEN = "047857"
AMBER = "B45309"
FONT = "Calibri"

thin = Side(style="thin", color="CBD5E1")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="top", wrap_text=True)


def fill(hex_):
    return PatternFill("solid", start_color=hex_, end_color=hex_)


def font(**kw):
    kw.setdefault("name", FONT)
    kw.setdefault("size", 11)
    return Font(**kw)


def header_row(ws, row, values, color=NAVY):
    for i, v in enumerate(values, start=1):
        c = ws.cell(row=row, column=i, value=v)
        c.font = font(bold=True, color="FFFFFF")
        c.fill = fill(color)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER


# ------------------------------------------------------------------ dữ liệu
SUPPLIERS = [
    ("TNCC01", "Test Rau Củ Anh Khôi", "0901000001", "12 Nguyễn Huệ, Quận 1", "0312345671"),
    ("TNCC02", "Test Gia Vị Cô Lan", "0901000002", "45 Lê Lợi, Quận 1", "0312345672"),
    ("TNCC03", "Test Đồ Khô Chú Ba", "0901000003", "8 Hai Bà Trưng, Quận 3", "0312345673"),
]
ITEMS = [
    ("THH01", "Cà rốt", "kg", "Có (cho số lẻ)", "Test Rau Củ Anh Khôi"),
    ("THH02", "Khoai tây", "kg", "Có (cho số lẻ)", "Test Rau Củ Anh Khôi"),
    ("THH03", "Hành tím", "kg", "Có (cho số lẻ)", "Test Rau Củ Anh Khôi"),
    ("THH04", "Bột chiên giòn", "bịch", "Không", "Test Gia Vị Cô Lan"),
    ("THH05", "Nước tương", "chai", "Không", "Test Gia Vị Cô Lan"),
    ("THH06", "Muối tinh", "bịch", "Không", "Test Gia Vị Cô Lan"),
    ("THH07", "Gạo thơm", "bao", "Không", "Test Đồ Khô Chú Ba"),
    ("THH08", "Đường cát", "kg", "Có (cho số lẻ)", "Test Đồ Khô Chú Ba"),
]
# (mã nhóm, tên nhóm, màu, [cases]); case = (mã, vai trò, thiết bị, tên, các bước, kết quả mong đợi)
PHASES = [
    (
        "AC", "0. Tạo tài khoản mới (Admin)", AMBER,
        [
            ("AC-01", "Admin", "Máy tính", "Admin mở màn hình Người dùng",
             "1. Đăng nhập bằng tài khoản Admin (do người phụ trách cung cấp).\n2. Menu Người dùng.",
             "Hiện danh sách người dùng hiện có, nút Thêm tài khoản ở góc trên bên phải, và mục Nhật ký quản lý người dùng bên dưới."),
            ("AC-02", "Admin", "Máy tính", "Tạo tài khoản Thu mua",
             "1. Ở Người dùng, bấm Thêm tài khoản.\n2. Nhập theo bảng Tài khoản cần tạo ở sheet Dữ liệu mẫu: Tên đăng nhập thumua01, Họ tên Test Thu Mua, Vai trò Thu mua.\n3. Ở ô Mật khẩu, bấm nút Tạo để sinh mật khẩu ngẫu nhiên (hoặc tự đặt từ 8 ký tự trở lên).\n4. Bấm Thêm tài khoản.\n5. Ghi tên đăng nhập và mật khẩu vào bảng Tài khoản test ở sheet Hướng dẫn.",
             "Hiện banner xanh 'Đã tạo tài khoản' kèm tên đăng nhập và mật khẩu (chỉ hiện một lần, phải ghi lại). Tài khoản Test Thu Mua xuất hiện trong danh sách với vai trò Thu mua. Nhật ký bên dưới có dòng 'Tạo tài khoản'."),
            ("AC-03", "Admin", "Máy tính", "Tạo 2 tài khoản Kho",
             "1. Bấm Thêm tài khoản, nhập: Tên đăng nhập kho01, Họ tên Test Kho 1, Vai trò Kho, mật khẩu bấm Tạo. Bấm Thêm tài khoản.\n2. Lặp lại cho kho02, Test Kho 2.\n3. Ghi tên đăng nhập, mật khẩu vào sheet Hướng dẫn.",
             "Mỗi lần hiện banner tạo tài khoản kèm mật khẩu. Danh sách có thêm Test Kho 1 và Test Kho 2, vai trò Kho. Nhật ký có thêm 2 dòng 'Tạo tài khoản'."),
            ("AC-04", "Thu mua", "Máy tính", "Thu mua đăng nhập lần đầu và đổi mật khẩu",
             "1. Đăng xuất Admin (bấm tên ở góc phải trên cùng, chọn Đăng xuất).\n2. Đăng nhập bằng thumua01 và mật khẩu vừa tạo.\n3. Hệ thống hiện trang 'Đổi mật khẩu để tiếp tục': nhập Mật khẩu hiện tại (mật khẩu vừa được cấp), Mật khẩu mới (từ 8 ký tự), Nhập lại mật khẩu mới, bấm Đổi mật khẩu.\n4. Ghi mật khẩu mới vào sheet Hướng dẫn.",
             "Sau khi đăng nhập hiện màn hình đổi mật khẩu bắt buộc. Đổi xong vào được app. Menu có Danh sách PO, Tạo PO, Danh mục và nhóm Từ kho (Kho đề xuất mua, PO kho báo thiếu). Không có menu Người dùng."),
            ("AC-05", "Kho 1, Kho 2", "Máy tính", "Kho đăng nhập lần đầu và đổi mật khẩu",
             "1. Đăng xuất, đăng nhập bằng kho01 với mật khẩu vừa tạo, đổi mật khẩu khi được yêu cầu.\n2. Đăng xuất, làm tương tự với kho02.\n3. Ghi mật khẩu mới vào sheet Hướng dẫn.",
             "Mỗi tài khoản đều bị bắt đổi mật khẩu lần đầu. Sau đó menu chỉ có Nhận hàng và Đề xuất mua (Kho không thấy Danh sách PO, Danh mục, Người dùng)."),
        ],
    ),
    (
        "MD", "1. Nhập dữ liệu danh mục (Thu mua)", BLUE,
        [
            ("MD-01", "Thu mua", "Máy tính", "Thêm 3 nhà cung cấp",
             "1. Đăng nhập bằng tài khoản Thu mua.\n2. Menu Danh mục, tab Nhà cung cấp, bấm Thêm nhà cung cấp.\n3. Nhập mã, tên, điện thoại, địa chỉ, mã số thuế theo bảng ở sheet Dữ liệu mẫu (nhà cung cấp 1).\n4. Bấm Thêm.\n5. Lặp lại cho nhà cung cấp 2 và 3.",
             "Báo Đã thêm nhà cung cấp sau mỗi lần. Danh sách có đủ 3 nhà cung cấp, đúng mã, tên, địa chỉ, MST, trạng thái Đang giao dịch."),
            ("MD-02", "Thu mua", "Máy tính", "Thêm 8 mặt hàng",
             "1. Danh mục, tab Mặt hàng, bấm Thêm mặt hàng.\n2. Nhập mã hàng, tên, đơn vị tính theo bảng Mặt hàng ở sheet Dữ liệu mẫu.\n3. Mặt hàng ghi 'Có' ở cột Hàng cân thì tick Hàng cân (cho số lẻ); còn lại bỏ tick.\n4. Bấm Thêm. Lặp lại cho đủ 8 mặt hàng.",
             "Danh sách Mặt hàng có đủ 8 dòng, đúng mã, tên, ĐVT, cột Kiểu số lượng đúng (Cho số lẻ hoặc Chỉ số nguyên)."),
            ("MD-03", "Thu mua", "Máy tính", "Gắn mặt hàng vào từng nhà cung cấp",
             "1. Tab Nhà cung cấp, bấm Mặt hàng ở dòng Test Rau Củ Anh Khôi.\n2. Ở ô 'Thêm mặt hàng có sẵn vào nhà cung cấp', chọn Cà rốt, bấm Thêm. Làm tương tự cho Khoai tây, Hành tím.\n3. Làm tương tự cho 2 nhà cung cấp còn lại theo cột Nhà cung cấp ở bảng Mặt hàng.",
             "Mỗi lần thêm có thông báo. Bảng Mặt hàng của từng nhà cung cấp hiện đúng 3, 3, 2 mặt hàng. Cột Mặt hàng ở danh sách nhà cung cấp hiện đúng số 3, 3, 2."),
            ("MD-04", "Thu mua", "Máy tính", "Tìm kiếm nhà cung cấp không dấu",
             "1. Tab Nhà cung cấp, gõ 'khoi' vào ô tìm kiếm.\n2. Xóa ô tìm, gõ 'TNCC02'.",
             "Gõ 'khoi' chỉ còn Test Rau Củ Anh Khôi. Gõ 'TNCC02' chỉ còn Test Gia Vị Cô Lan."),
            ("MD-05", "Thu mua", "Máy tính", "Sửa thông tin nhà cung cấp",
             "1. Bấm Sửa ở nhà cung cấp Test Đồ Khô Chú Ba.\n2. Đổi số điện thoại thành 0901000099, bấm Lưu.",
             "Báo Đã lưu nhà cung cấp. Danh sách hiện số điện thoại mới 0901000099."),
        ],
    ),
    (
        "DX", "2. Kho đề xuất mua", GREEN,
        [
            ("DX-01", "Kho 1", "Máy tính", "Kho đăng nhập và thấy mục Đề xuất mua",
             "1. Đăng xuất, đăng nhập bằng tài khoản Kho 1.\n2. Quan sát menu bên trái.",
             "Menu chỉ có Nhận hàng và Đề xuất mua."),
            ("DX-02", "Kho 1", "Máy tính", "Tạo phiếu đề xuất 1 (5 dòng, có hàng gõ tay)",
             "1. Mở Đề xuất mua, tab Tạo đề xuất.\n2. Dòng 1: gõ 'ca rot', chọn Cà rốt từ gợi ý, số lượng 20.\n3. Bấm Thêm dòng. Dòng 2: Khoai tây, số lượng 15, tick Gấp.\n4. Dòng 3: Bột chiên giòn, 10. Dòng 4: Nước tương, 12.\n5. Dòng 5: gõ nguyên chữ 'Tiêu xay hạt lớn' (không chọn gợi ý), số lượng 3, ĐVT kg, ghi chú 'loại hạt to'.\n6. Ngày mong muốn nhận hàng: chọn ngày hôm nay + 2 ngày.\n7. Bấm Gửi cho thu mua.",
             "Báo Đã gửi đề xuất cho thu mua. App tự chuyển sang tab Theo dõi, hiện phiếu mới (mã dạng DX_ngày_số) với 5 dòng, tất cả trạng thái Chờ thu mua. Dòng Khoai tây có nhãn Gấp. Mỗi dòng ghi 'Cần ngày' đúng ngày đã chọn. Dòng Tiêu xay giữ nguyên tên đã gõ."),
            ("DX-03", "Kho 1", "Máy tính", "Tạo phiếu đề xuất 2 (có hàng trùng phiếu 1)",
             "1. Tab Tạo đề xuất.\n2. Dòng 1: Gạo thơm, 5. Dòng 2: Đường cát, 10. Dòng 3: Cà rốt, 10 (cố ý trùng mặt hàng với phiếu 1).\n3. Ngày mong muốn nhận hàng: hôm nay + 5 ngày.\n4. Bấm Gửi cho thu mua.",
             "Báo gửi thành công, có phiếu mới thứ hai với 3 dòng Chờ thu mua. Tab Theo dõi ghi (8 chờ thu mua)."),
            ("DX-04", "Kho 1", "Máy tính", "Tìm kiếm trong Theo dõi",
             "1. Tab Theo dõi, gõ 'ca rot' vào ô tìm.\n2. Xóa, chọn lọc trạng thái Chờ thu mua.\n3. Bấm Xóa bộ lọc.",
             "Gõ 'ca rot' ra đúng 2 dòng Cà rốt (ở hai phiếu). Lọc Chờ thu mua hiện cả 8 dòng. Xóa bộ lọc trở về đầy đủ."),
            ("DX-05", "Kho 2", "Điện thoại", "Tạo phiếu đề xuất 3 trên điện thoại",
             "1. Mở app trên điện thoại, đăng nhập Kho 2.\n2. Quan sát thanh tab dưới cùng.\n3. Chọn tab Đề xuất mua, Tạo đề xuất: dòng 1 Muối tinh, số lượng 6.\n4. Ngày mong muốn nhận hàng: hôm nay + 3 ngày (bấm biểu tượng lịch hoặc gõ liền 8 số).\n5. Bấm Gửi cho thu mua.",
             "Có thanh tab dưới cùng với Nhận hàng và Đề xuất mua. Ô nhập đủ to, không tràn ngang. Ngày hiển thị dạng dd/mm/yyyy. Gửi thành công và hiện ở tab Theo dõi."),
        ],
    ),
    (
        "TD", "3. Thu mua tạo PO theo đề xuất của kho", BLUE,
        [
            ("TD-01", "Thu mua", "Máy tính", "Thu mua thấy hàng kho cần mua, đã gom theo nhà cung cấp",
             "1. Đăng nhập Thu mua.\n2. Quan sát menu nhóm Từ kho, rồi mở Kho đề xuất mua.",
             "Menu Kho đề xuất mua có số đếm xanh (9). Trang chia nhóm: Test Rau Củ Anh Khôi (Cà rốt 20, Khoai tây 15 Gấp, Cà rốt 10), Test Gia Vị Cô Lan (Bột chiên giòn, Nước tương, Muối tinh), Test Đồ Khô Chú Ba (Gạo thơm, Đường cát), và nhóm Chưa chọn nhà cung cấp (Tiêu xay hạt lớn, có nhãn Chưa có trong danh mục). Dòng Gấp nằm trên cùng trong nhóm. Mỗi dòng hiện 'Cần ngày'."),
            ("TD-02", "Thu mua", "Máy tính", "Chọn nhà cung cấp cho hàng gõ tay",
             "1. Ở dòng Tiêu xay hạt lớn (nhóm Chưa chọn), bấm ô Nhà cung cấp, gõ 'lan' và chọn Test Gia Vị Cô Lan.",
             "Dòng Tiêu xay nhảy sang nhóm Test Gia Vị Cô Lan, nhóm này có 4 dòng. Nhóm Chưa chọn nhà cung cấp biến mất."),
            ("TD-03", "Thu mua", "Máy tính", "Tạo PO cho nhóm Anh Khôi",
             "1. Ở nhóm Test Rau Củ Anh Khôi, để tick đủ 3 dòng, bấm Tạo PO (3 dòng).\n2. Quan sát form PO.\n3. Nhập đơn giá và thuế: Cà rốt 18.000, thuế 0%. Khoai tây 22.000, thuế 0%.\n4. Bấm Tạo PO.",
             "Form có banner xanh nói các dòng điền sẵn từ đề xuất. Nhà cung cấp là Anh Khôi, 2 dòng (Cà rốt được gộp thành 30 kg, Khoai tây 15 kg). Ngày giao hàng tự là hôm nay + 2 ngày. Tổng tiền hiện 870.000 đ. Lưu xong báo Đã tạo PO mới, PO ở trạng thái Chờ giao, mã dạng DH_ngày_số."),
            ("TD-04", "Thu mua", "Máy tính", "Tạo PO cho nhóm Cô Lan, tạo mặt hàng mới từ dòng gõ tay",
             "1. Quay lại Kho đề xuất mua, nhóm Test Gia Vị Cô Lan, bấm Tạo PO (4 dòng).\n2. Dòng Tiêu xay hạt lớn đang hiện 'Kho ghi: Tiêu xay hạt lớn': bấm 'tạo mặt hàng này', bấm Lưu mặt hàng (đơn vị kg).\n3. Nhập đơn giá và thuế đều 8%: Bột chiên giòn 35.000, Nước tương 28.000, Muối tinh 8.000, Tiêu xay hạt lớn 120.000.\n4. Bấm Tạo PO.",
             "Mặt hàng mới được tạo và gán vào dòng. Tổng tiền hiện 1.094.000 đ. Lưu xong báo tạo PO thành công, trạng thái Chờ giao. Ngày giao tự là hôm nay + 2 ngày (ngày cần sớm nhất)."),
            ("TD-05", "Thu mua", "Máy tính", "Tạo PO cho nhóm Chú Ba",
             "1. Kho đề xuất mua, nhóm Test Đồ Khô Chú Ba, bấm Tạo PO (2 dòng).\n2. Nhập đơn giá và thuế: Gạo thơm 420.000, thuế 5%. Đường cát 22.000, thuế 8%.\n3. Bấm Tạo PO.",
             "Tổng tiền 2.320.000 đ. Lưu thành công. Ngày giao tự là hôm nay + 5 ngày. Menu Kho đề xuất mua không còn số đếm (không còn dòng chờ)."),
            ("TD-06", "Kho 1", "Máy tính", "Kho thấy trạng thái dòng đề xuất đã lên PO",
             "1. Đăng nhập Kho 1, mở Đề xuất mua, tab Theo dõi.",
             "Các dòng đã đổi từ Chờ thu mua sang 'Đã lên PO DH_...' kèm trạng thái PO (Chờ giao). Hàng Muối tinh của Kho 2 cũng đã lên PO của Cô Lan."),
        ],
    ),
    (
        "PO", "4. Thu mua tạo PO thường", BLUE,
        [
            ("PO-01", "Thu mua", "Máy tính", "Tạo PO thường cho Anh Khôi, giá và thuế tự điền",
             "1. Menu Tạo PO.\n2. Nhà cung cấp: gõ 'khoi' và chọn Test Rau Củ Anh Khôi. Ngày giao: hôm nay + 1 ngày.\n3. Dòng 1: chọn Hành tím, số lượng 8, đơn vị kg, đơn giá 45.000, thuế 0%.\n4. Thêm dòng. Dòng 2: chọn Cà rốt, số lượng 12. Quan sát đơn vị, đơn giá, thuế.\n5. Bấm Tạo PO.",
             "Khi chọn Cà rốt, hệ thống tự điền kg, 18.000 và thuế 0% (đã nhớ từ lần trước). Tổng tiền 576.000 đ. Lưu thành công, PO Chờ giao."),
            ("PO-02", "Thu mua", "Máy tính", "Tạo PO thường cho Cô Lan, sửa giá nhớ sẵn",
             "1. Tạo PO, nhà cung cấp Test Gia Vị Cô Lan, ngày giao hôm nay + 1 ngày.\n2. Dòng 1: chọn Nước tương. Quan sát giá điền sẵn.\n3. Số lượng 20. Sửa đơn giá thành 29.000, thuế vẫn 8%.\n4. Bấm Tạo PO.",
             "Nước tương tự điền chai, 28.000, 8%. Sau khi sửa, tổng tiền 580.000 đ. Lưu thành công."),
            ("PO-03", "Thu mua", "Máy tính", "Giá nhớ cập nhật theo lần mua gần nhất",
             "1. Bấm Tạo PO.\n2. Chọn Test Gia Vị Cô Lan, rồi chọn mặt hàng Nước tương.\n3. Quan sát giá, sau đó bấm Hủy bỏ (không lưu).",
             "Đơn giá điền sẵn là 29.000 (giá mới nhất), thuế 8%."),
            ("PO-04", "Thu mua", "Máy tính", "Tạo ảnh PO, QR và PDF",
             "1. Menu Danh sách PO, bấm vào PO của Test Rau Củ Anh Khôi vừa tạo ở PO-01.\n2. Bấm Tạo ảnh PO + QR, rồi bấm Tải PDF.",
             "Ảnh và PDF có logo, thông tin nhà cung cấp, bảng hàng và mã QR. Không có cột giá. Ảnh dùng để gửi nhà cung cấp, QR quét được."),
            ("PO-05", "Thu mua", "Máy tính", "Xem danh sách PO và tìm kiếm",
             "1. Menu Danh sách PO.\n2. Gõ 'Cô Lan' vào ô tìm, rồi xóa.\n3. Chọn các thẻ thống kê Đang xử lý.",
             "Có 5 PO ở trạng thái Chờ giao (3 từ đề xuất, 2 tạo thường). Tìm 'Cô Lan' ra 2 PO. Thẻ Đang xử lý đếm 5."),
        ],
    ),
    (
        "NH", "5. Kho nhận hàng", GREEN,
        [
            ("NH-01", "Kho 1", "Máy tính", "Nhận đủ một PO bằng quét QR",
             "1. Đăng nhập Kho 1, mở Nhận hàng.\n2. Quét mã QR trên PO của Test Đồ Khô Chú Ba bằng máy quét hoặc camera điện thoại (QR có trong ảnh hoặc PDF của PO). Nếu chưa có QR thì ở mục Tra cứu chọn nhà cung cấp Test Đồ Khô Chú Ba, bấm Tìm, bấm vào PO. Ghi vào cột Ghi chú bạn dùng cách nào.\n3. Giữ nguyên số lượng điền sẵn (Gạo thơm 5, Đường cát 10).\n4. Bấm Xem lại trước khi lưu, rồi Xác nhận lưu.",
             "PO mở đúng nhà cung cấp, số lượng điền sẵn đủ. Màn hình xác nhận ghi 'Tất cả các dòng nhận đủ theo PO'. Lưu xong có màn hình 'Đã lưu phiếu nhận'. Thu mua xem PO thấy trạng thái Hoàn tất."),
            ("NH-02", "Kho 1", "Máy tính", "Nhận đủ và nhập số hóa đơn",
             "1. Nhận hàng, mở PO của Test Rau Củ Anh Khôi do thu mua tạo từ đề xuất (Cà rốt 30, Khoai tây 15).\n2. Ở ô Số hóa đơn, nhập HD0001.\n3. Giữ nguyên số lượng điền sẵn.\n4. Bấm Xem lại trước khi lưu, rồi Xác nhận lưu.",
             "Màn hình xác nhận hiện 'Số hóa đơn: HD0001'. Lưu thành công. Thu mua mở PO thấy trạng thái Hoàn tất, phần Các lần nhận hàng ghi Số hóa đơn HD0001."),
            ("NH-03", "Kho 1", "Máy tính", "Tra cứu khi nhà cung cấp quên QR, nhận một phần",
             "1. Nhận hàng, ở mục Tra cứu: chọn nhà cung cấp 'lan' (Test Gia Vị Cô Lan), ngày giao là hôm nay + 2 ngày, bấm Tìm.\n2. Bấm vào PO của Cô Lan tạo từ đề xuất (4 dòng).\n3. Chỉnh dòng Nước tương: Nhận lần này 8 (thay vì 12), ô Ghi chú ghi 'NCC giao thiếu 4 chai'. Các dòng khác giữ nguyên.\n4. Bấm Xem lại trước khi lưu, rồi Xác nhận lưu.",
             "Tìm ra đúng PO. Màn hình xác nhận có 1 dòng chênh lệch (Nước tương thiếu 4). Lưu xong PO ở trạng thái Nhận một phần."),
            ("NH-04", "Kho 1", "Máy tính", "Nhận lần 2, dòng đã đủ bị khóa",
             "1. Nhận hàng, mở lại PO Cô Lan vừa nhận một phần.\n2. Quan sát các dòng. Ở dòng Nước tương nhập Nhận lần này 4.\n3. Bấm Xem lại trước khi lưu, rồi Xác nhận lưu.",
             "Bột chiên giòn, Muối tinh, Tiêu xay có nền xanh nhẹ, nhãn 'Đã nhận đủ' và các ô nhập bị khóa. Nước tương điền sẵn 4. Sau khi lưu, PO chuyển Hoàn tất."),
            ("NH-05", "Kho 2", "Điện thoại", "Nhận hàng trên điện thoại",
             "1. Đăng nhập Kho 2 trên điện thoại, tab Nhận hàng.\n2. Quét QR trên PO thường của Anh Khôi (Hành tím 8, Cà rốt 12) bằng camera điện thoại, hoặc dùng mục Tra cứu theo nhà cung cấp.\n3. Giữ nguyên số lượng điền sẵn, bấm Xem lại trước khi lưu, rồi Xác nhận lưu.",
             "Mỗi mặt hàng là một thẻ rõ ràng, nhãn cột là 'SL PO', 'Đã nhận trước', 'Nhận lần này', 'Trong đó đạt'. Ô nhập số to, dễ bấm. Nút lưu nằm trên thanh tab dưới, không bị che. Lưu xong PO Hoàn tất."),
            ("NH-06", "Kho 1", "Máy tính", "Kho theo dõi đề xuất đã nhận",
             "1. Đăng nhập Kho 1, Đề xuất mua, tab Theo dõi.\n2. Bỏ tick 'Ẩn các dòng PO đã nhận xong'.",
             "Các dòng Cà rốt, Khoai tây, Gạo thơm, Đường cát, Bột chiên giòn, Nước tương, Muối tinh, Tiêu xay đều hiện 'Đã lên PO ...' trạng thái Hoàn tất kèm số đã nhận (ví dụ Cà rốt 30/30)."),
        ],
    ),
    (
        "MS", "6. Kho xuất file nhập MISA", GREEN,
        [
            ("MS-01", "Kho 1", "Máy tính", "Xem danh sách PO có thể xuất MISA",
             "1. Đăng nhập Kho 1, menu Xuất MISA.\n2. Để Từ ngày nhận và Đến ngày nhận là hôm nay (hoặc khoảng ngày chứa các ngày đã nhận hàng ở giai đoạn NH).\n3. Bấm Xem danh sách PO.",
             "Hiện 4 PO đã Hoàn tất: PO Chú Ba (Thành tiền 2.320.000, Tiền thuế 122.600), PO Anh Khôi từ đề xuất (870.000, 0), PO Cô Lan từ đề xuất (1.094.000, 87.520), PO Anh Khôi tạo thường (576.000, 0). PO Cô Lan tạo thường (chưa nhận) không có trong danh sách. PO Cô Lan từ đề xuất có nhãn 'Thiếu 1 mã' (mặt hàng Tiêu xay hạt lớn chưa có mã)."),
            ("MS-02", "Kho 1", "Máy tính", "Tải file .xlsx và kiểm tra nội dung",
             "1. Để nguyên tick cả 4 PO, bấm Tải file .xlsx (4 PO).\n2. Mở file bằng Excel.\n3. Kiểm tra các cột: Số phiếu nhập (F), Nhận kèm hóa đơn (C), Đơn giá (AJ), Số lượng (AI), Thành tiền (AK), % thuế (AN), Tiền thuế GTGT (AP), Số hóa đơn và Ngày hóa đơn (J, K), Mã kho (AC), Mã công trình (AX).",
             "File có 10 dòng dữ liệu (từ dòng 9), mỗi mặt hàng một dòng. Cột F = mã PO. Cột C luôn ghi 'Nhận kèm hóa đơn'. Đơn giá là giá đã nhập trên PO (ví dụ Gạo thơm 420.000). Thành tiền = số lượng x đơn giá (Gạo thơm 5 x 420.000 = 2.100.000; Nước tương 12 x 28.000 = 336.000, số lượng 12 gộp 2 lần nhận 8 và 4). Tiền thuế = thành tiền x % thuế (Gạo 5% = 105.000, Đường 8% = 17.600, rau củ 0% = 0). Cột J = mã PO (giống cột F), cột K = ngày hạch toán. Cột AC (Mã kho) = KHO GIA VI PBG. Cột AX (Mã công trình) = BA_PHU BINH GIA. Ngày hạch toán và ngày chứng từ là ngày nhận (dd/mm/yyyy). Ô Mã hàng của Tiêu xay hạt lớn ghi 'pending' nền vàng."),
            ("MS-03", "Kho 1", "Máy tính", "Bỏ chọn một PO rồi tải",
             "1. Ở danh sách, bỏ tick PO Chú Ba.\n2. Quan sát nút tải, bấm Tải file .xlsx.",
             "Nút ghi '(3 PO)'. File chỉ còn 8 dòng dữ liệu, không có các dòng của PO Chú Ba."),
        ],
    ),
]

wb = Workbook()

# ------------------------------------------------------------------ Hướng dẫn
ws = wb.active
ws.title = "Hướng dẫn"
ws.sheet_view.showGridLines = False
ws.column_dimensions["A"].width = 3
ws.column_dimensions["B"].width = 28
ws.column_dimensions["C"].width = 28
ws.column_dimensions["D"].width = 28
ws.column_dimensions["E"].width = 38
ws["B2"] = "Kịch bản test hệ thống PO và nhập kho (PBG CATERING)"
ws["B2"].font = font(size=20, bold=True, color=NAVY)
lines = [
    ("Mục đích", "Kiểm tra các nghiệp vụ chính chạy đúng khi làm theo hướng dẫn: tạo tài khoản, nhập danh mục, kho đề xuất mua, thu mua tạo PO, nhận hàng, kho xuất file MISA."),
    ("Cách làm", "Làm lần lượt theo thứ tự trong sheet Kịch bản (AC, MD, DX, TD, PO, NH, MS). Các case sau dùng dữ liệu và tài khoản của case trước, nên không nhảy cóc."),
    ("Dữ liệu", "Nhập đúng như sheet Dữ liệu mẫu (tên, mã, số lượng, giá, thuế) để kết quả khớp cột Kết quả mong đợi."),
    ("Điền kết quả", "Với mỗi case, điền Kết quả thực tế (mô tả ngắn thứ bạn thấy), rồi chọn Đạt hoặc Không đạt ở cột Đạt / Không đạt. Cột này tự tô màu."),
    ("Khi không đạt", "Dừng ở case đó, chụp màn hình, ghi vào sheet Lỗi phát hiện, rồi báo người phụ trách trước khi làm tiếp (vì các case sau có thể phụ thuộc)."),
    ("Thiết bị", "Cột Thiết bị cho biết case nào cần làm trên điện thoại. Các case còn lại làm trên máy tính."),
    ("Ngày tháng", "Ngày nhập theo dạng dd/mm/yyyy. Có thể gõ liền 8 số (ví dụ 25122026) hoặc bấm biểu tượng lịch."),
    ("Lưu ý", "Chỉ làm đúng các bước ghi trong kịch bản. Tên nhà cung cấp và mặt hàng bắt đầu bằng 'Test', dữ liệu test sẽ được xóa trước khi dùng thật."),
]
r = 4
for k, v in lines:
    ws.cell(row=r, column=2, value=k).font = font(bold=True, color=BLUE)
    ws.cell(row=r, column=2).alignment = WRAP
    ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=5)
    c = ws.cell(row=r, column=3, value=v)
    c.font = font()
    c.alignment = WRAP
    ws.row_dimensions[r].height = 36 if len(v) < 130 else 52
    r += 1
r += 1
ws.cell(row=r, column=2, value="Tài khoản test").font = font(size=14, bold=True, color=NAVY)
r += 1
for i, h in enumerate(["Vai trò", "Tên đăng nhập", "Mật khẩu", "Người dùng test"], start=2):
    c = ws.cell(row=r, column=i, value=h)
    c.font = font(bold=True, color="FFFFFF")
    c.fill = fill(NAVY)
    c.border = BORDER
    c.alignment = Alignment(horizontal="center")
for role, uname in [("Admin", ""), ("Thu mua", "thumua01"), ("Kho 1", "kho01"), ("Kho 2", "kho02")]:
    r += 1
    for i, v in enumerate([role, uname, "", ""], start=2):
        c = ws.cell(row=r, column=i, value=v)
        c.border = BORDER
        c.font = font()
r += 2
ws.cell(row=r, column=2, value="Admin do người phụ trách cung cấp (điền trước). 3 tài khoản còn lại được tạo ở case AC-02, AC-03; ghi mật khẩu vào đây. Đăng nhập lần đầu hệ thống bắt đổi mật khẩu.").font = font(italic=True, color="64748B")

# ------------------------------------------------------------------ Dữ liệu mẫu
ds = wb.create_sheet("Dữ liệu mẫu")
ds["A1"] = "Nhà cung cấp (nhập ở Danh mục, tab Nhà cung cấp)"
ds["A1"].font = font(size=14, bold=True, color=NAVY)
header_row(ds, 2, ["Mã NCC", "Tên nhà cung cấp", "Điện thoại", "Địa chỉ", "Mã số thuế"])
for i, row in enumerate(SUPPLIERS, start=3):
    for j, v in enumerate(row, start=1):
        c = ds.cell(row=i, column=j, value=v)
        c.border = BORDER
        c.font = font()
        c.number_format = "@"
        c.alignment = WRAP
base = 3 + len(SUPPLIERS) + 1
ds.cell(row=base, column=1, value="Mặt hàng (nhập ở Danh mục, tab Mặt hàng)").font = font(size=14, bold=True, color=NAVY)
header_row(ds, base + 1, ["Mã hàng", "Tên mặt hàng", "Đơn vị tính", "Hàng cân (cho số lẻ)", "Gắn với nhà cung cấp"])
for i, row in enumerate(ITEMS, start=base + 2):
    for j, v in enumerate(row, start=1):
        c = ds.cell(row=i, column=j, value=v)
        c.border = BORDER
        c.font = font()
        c.alignment = WRAP
nxt = base + 2 + len(ITEMS) + 1
ds.cell(row=nxt, column=1, value="Hàng kho gõ tay (không có trong danh mục): Tiêu xay hạt lớn, kg").font = font(italic=True, color="64748B")

nxt += 2
ds.cell(row=nxt, column=1, value="Giá và thuế thu mua nhập khi lên PO").font = font(size=14, bold=True, color=NAVY)
header_row(ds, nxt + 1, ["Mặt hàng", "Số lượng", "Đơn giá (đ)", "Thuế", "Thành tiền (đ)"])
PRICES = [
    ("Cà rốt (gộp 2 phiếu)", 30, 18000, "0%"),
    ("Khoai tây", 15, 22000, "0%"),
    ("Bột chiên giòn", 10, 35000, "8%"),
    ("Nước tương", 12, 28000, "8%"),
    ("Muối tinh", 6, 8000, "8%"),
    ("Tiêu xay hạt lớn", 3, 120000, "8%"),
    ("Gạo thơm", 5, 420000, "5%"),
    ("Đường cát", 10, 22000, "8%"),
]
for i, (n, q, p, t) in enumerate(PRICES, start=nxt + 2):
    for j, v in enumerate([n, q, p, t], start=1):
        c = ds.cell(row=i, column=j, value=v)
        c.border = BORDER
        c.font = font()
    ds.cell(row=i, column=3).number_format = "#,##0"
    c = ds.cell(row=i, column=5, value=f"=B{i}*C{i}")
    c.number_format = "#,##0"
    c.border = BORDER
    c.font = font()
ds.cell(row=nxt + 2 + len(PRICES) + 1, column=1, value="Thành tiền = số lượng x đơn giá, chưa gồm thuế.").font = font(italic=True, color="64748B")

acc = nxt + 2 + len(PRICES) + 3
ds.cell(row=acc, column=1, value="Tài khoản cần tạo (case AC-02, AC-03)").font = font(size=14, bold=True, color=NAVY)
header_row(ds, acc + 1, ["Tên đăng nhập", "Họ tên", "Vai trò", "Mật khẩu"])
for i, row in enumerate(
    [
        ("thumua01", "Test Thu Mua", "Thu mua", "Bấm nút Tạo (tự sinh), ghi lại"),
        ("kho01", "Test Kho 1", "Kho", "Bấm nút Tạo (tự sinh), ghi lại"),
        ("kho02", "Test Kho 2", "Kho", "Bấm nút Tạo (tự sinh), ghi lại"),
    ],
    start=acc + 2,
):
    for j, v in enumerate(row, start=1):
        c = ds.cell(row=i, column=j, value=v)
        c.border = BORDER
        c.font = font()
        c.alignment = WRAP
for col, w in zip("ABCDE", [26, 28, 18, 30, 26]):
    ds.column_dimensions[col].width = w

# ------------------------------------------------------------------ Kịch bản
ks = wb.create_sheet("Kịch bản")
cols = ["Mã case", "Vai trò", "Thiết bị", "Tên case", "Các bước", "Kết quả mong đợi", "Kết quả thực tế", "Đạt / Không đạt", "Người test", "Ngày test", "Ghi chú"]
widths = [9, 10, 11, 28, 60, 55, 36, 15, 14, 12, 26]
ks["A1"] = "Kịch bản test (chỉ các trường hợp chạy đúng)"
ks["A1"].font = font(size=16, bold=True, color=NAVY)
ks["A2"] = "Tổng số case"
ks["A3"] = "Đạt"
ks["A4"] = "Không đạt"
ks["A5"] = "Chưa test"
for rr in range(2, 6):
    ks.cell(row=rr, column=1).font = font(bold=True)
    ks.merge_cells(start_row=rr, start_column=1, end_row=rr, end_column=2)
HEAD = 7
header_row(ks, HEAD, cols)
row = HEAD + 1
first_case = row
for code, title, color, cases in PHASES:
    ks.merge_cells(start_row=row, start_column=1, end_row=row, end_column=len(cols))
    c = ks.cell(row=row, column=1, value=title)
    c.font = font(size=13, bold=True, color="FFFFFF")
    c.fill = fill(color)
    c.alignment = Alignment(vertical="center")
    ks.row_dimensions[row].height = 24
    row += 1
    for cid, role, device, name, steps, expect in cases:
        vals = [cid, role, device, name, steps, expect, "", "Chưa test", "", "", ""]
        for j, v in enumerate(vals, start=1):
            c = ks.cell(row=row, column=j, value=v)
            c.font = font(bold=(j in (1, 4)))
            c.alignment = CENTER if j in (1, 2, 3, 8, 9, 10) else WRAP
            c.border = BORDER
        if device == "Điện thoại":
            ks.cell(row=row, column=3).fill = fill("FEF3C7")
            ks.cell(row=row, column=3).font = font(bold=True, color=AMBER)
        row += 1
last_case = row - 1
for i, w in enumerate(widths, start=1):
    ks.column_dimensions[get_column_letter(i)].width = w
dv = DataValidation(type="list", formula1='"Chưa test,Đạt,Không đạt"', allow_blank=False)
ks.add_data_validation(dv)
dv.add(f"H{first_case}:H{last_case}")
rng = f"H{first_case}:H{last_case}"
ks.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Đạt"'], fill=fill("D1FAE5"), font=Font(color="047857", bold=True)))
ks.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Không đạt"'], fill=fill("FEE2E2"), font=Font(color="DC2626", bold=True)))
# Thống kê (chỉ đếm dòng có mã case dạng XX-nn)
ks["C2"] = f'=COUNTIF(A{first_case}:A{last_case},"??-??")'
ks["C3"] = f'=COUNTIF(H{first_case}:H{last_case},"Đạt")'
ks["C4"] = f'=COUNTIF(H{first_case}:H{last_case},"Không đạt")'
ks["C5"] = f'=COUNTIF(H{first_case}:H{last_case},"Chưa test")'
for rr in range(2, 6):
    ks.cell(row=rr, column=3).font = font(bold=True, size=12)
    ks.cell(row=rr, column=3).alignment = Alignment(horizontal="center")
ks.freeze_panes = f"B{HEAD + 1}"
ks.sheet_view.zoomScale = 90

# ------------------------------------------------------------------ Lỗi phát hiện
ls = wb.create_sheet("Lỗi phát hiện")
lcols = ["STT", "Case liên quan", "Mô tả lỗi (bạn đã làm gì, thấy gì)", "Kết quả mong đợi", "Mức độ", "Thiết bị / trình duyệt", "Người ghi", "Ngày", "Ảnh chụp (dán hoặc ghi tên file)", "Trạng thái xử lý"]
lw = [6, 12, 55, 40, 14, 20, 14, 12, 34, 16]
header_row(ls, 1, lcols)
for i, w in enumerate(lw, start=1):
    ls.column_dimensions[get_column_letter(i)].width = w
for rr in range(2, 32):
    ls.cell(row=rr, column=1, value=rr - 1).alignment = CENTER
    for j in range(1, len(lcols) + 1):
        c = ls.cell(row=rr, column=j)
        c.border = BORDER
        c.font = font()
        if j > 1:
            c.alignment = WRAP
dv2 = DataValidation(type="list", formula1='"Nghiêm trọng,Trung bình,Nhẹ"', allow_blank=True)
ls.add_data_validation(dv2)
dv2.add("E2:E31")
dv3 = DataValidation(type="list", formula1='"Mới,Đang xử lý,Đã sửa,Không phải lỗi"', allow_blank=True)
ls.add_data_validation(dv3)
dv3.add("J2:J31")
ls.conditional_formatting.add("E2:E31", CellIsRule(operator="equal", formula=['"Nghiêm trọng"'], fill=fill("FEE2E2"), font=Font(color="DC2626", bold=True)))
ls.conditional_formatting.add("E2:E31", CellIsRule(operator="equal", formula=['"Trung bình"'], fill=fill("FEF3C7"), font=Font(color="B45309", bold=True)))
ls.freeze_panes = "A2"
ls["L1"] = "Mức độ: Nghiêm trọng = không làm tiếp được hoặc sai số liệu. Trung bình = làm được nhưng sai hoặc khó hiểu. Nhẹ = chữ, màu, vị trí."
ls["L1"].font = font(italic=True, color="64748B")

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
total = sum(len(p[3]) for p in PHASES)
print("saved", OUT, total, "cases")
