"""Tạo docs/Huong_dan_su_dung.pptx (hướng dẫn cho kho, thu mua, admin). Chạy: python scripts/make_user_guide.py"""
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

OUT = Path(__file__).resolve().parent.parent / "docs" / "Huong_dan_su_dung.pptx"

NAVY = RGBColor(0x0F, 0x17, 0x2A)
BLUE = RGBColor(0x25, 0x63, 0xEB)
BLUE_SOFT = RGBColor(0xDB, 0xE7, 0xFF)
TEXT = RGBColor(0x1E, 0x29, 0x3B)
MUTED = RGBColor(0x64, 0x74, 0x8B)
BG = RGBColor(0xF4, 0xF6, 0xFB)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xCB, 0xD5, 0xE1)
GREEN = RGBColor(0x04, 0x78, 0x57)
GREEN_SOFT = RGBColor(0xD1, 0xFA, 0xE5)
AMBER = RGBColor(0xB4, 0x53, 0x09)
AMBER_SOFT = RGBColor(0xFE, 0xF3, 0xC7)
RED = RGBColor(0xDC, 0x26, 0x26)
RED_SOFT = RGBColor(0xFE, 0xE2, 0xE2)

ROLE_COLOR = {"Chung": NAVY, "Kho": GREEN, "Thu mua": BLUE, "Admin": AMBER}
FONT = "Calibri"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]
counter = {"n": 0}


def rect(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE, dash=False, radius=None):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        s.fill.background()
    else:
        s.fill.solid()
        s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1.25)
        if dash:
            s.line.dash_style = MSO_LINE.DASH
    s.shadow.inherit = False
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    return s


def add_runs(p, content, size, color, bold=False, italic=False):
    """content: str hoặc list các (chữ, đậm)."""
    parts = [(content, bold)] if isinstance(content, str) else content
    for chunk, b in parts:
        r = p.add_run()
        r.text = chunk
        r.font.name = FONT
        r.font.size = Pt(size)
        r.font.bold = bool(b)
        r.font.italic = italic
        r.font.color.rgb = color


def text(slide, x, y, w, h, paras, size=16, color=TEXT, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, space=6, italic=False):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.03)
    first = True
    for item in paras if isinstance(paras, list) else [paras]:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.alignment = align
        p.space_after = Pt(space)
        if isinstance(item, dict):
            add_runs(p, item["t"], item.get("size", size), item.get("color", color), item.get("bold", bold), item.get("italic", italic))
        else:
            add_runs(p, item, size, color, bold, italic)
    return tb


def base(tag, title):
    s = prs.slides.add_slide(BLANK)
    counter["n"] += 1
    rect(s, 0, 0, 13.333, 7.5, fill=BG)
    rect(s, 0, 0, 13.333, 1.15, fill=WHITE)
    rect(s, 0, 1.15, 13.333, 0.03, fill=BORDER)
    c = ROLE_COLOR.get(tag, NAVY)
    pill = rect(s, 0.55, 0.38, 1.25, 0.4, fill=c, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
    tf = pill.text_frame
    tf.margin_left = tf.margin_right = 0
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    add_runs(p, tag.upper(), 12, WHITE, bold=True)
    text(s, 2.0, 0.22, 10.8, 0.75, title, size=28, color=NAVY, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    text(s, 0.55, 7.05, 8, 0.3, "PBG CATERING  ·  Hướng dẫn sử dụng hệ thống PO và nhập kho", size=10, color=MUTED)
    text(s, 12.0, 7.05, 0.8, 0.3, str(counter["n"]), size=10, color=MUTED, align=PP_ALIGN.RIGHT)
    return s


def shot_box(s, x, y, w, h, caption):
    rect(s, x, y, w, h, fill=WHITE, line=BORDER, dash=True, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.03)
    text(
        s, x + 0.2, y, w - 0.4, h,
        [{"t": "Dán ảnh chụp màn hình tại đây", "size": 16, "bold": True, "color": MUTED}, {"t": caption, "size": 13, "color": MUTED, "italic": True}],
        align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE,
    )


def steps_slide(tag, title, steps, caption, note=None, width=7.7):
    """steps: list (tiêu đề, mô tả). Bên phải là khung dán ảnh."""
    s = base(tag, title)
    c = ROLE_COLOR.get(tag, BLUE)
    n = len(steps)
    top = 1.5
    avail = 5.3 - (0.75 if note else 0)
    h = min(1.2, avail / n)
    dense = h < 1.0
    head_size, detail_size = (16, 13) if dense else (17, 14)
    for i, (head, detail) in enumerate(steps):
        y = top + i * h
        circ = rect(s, 0.55, y + 0.05, 0.46, 0.46, fill=c, shape=MSO_SHAPE.OVAL)
        tf = circ.text_frame
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        add_runs(p, str(i + 1), 15, WHITE, bold=True)
        paras = [{"t": head, "size": head_size, "bold": True, "color": NAVY, "space": 1}]
        if detail:
            paras.append({"t": detail, "size": detail_size, "color": TEXT, "space": 0})
        text(s, 1.15, y, width - 0.7, h, paras)
    if note:
        rect(s, 0.55, 6.15, width, 0.75, fill=AMBER_SOFT, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.15)
        text(s, 0.7, 6.15, width - 0.3, 0.75, [{"t": note, "size": 13, "color": AMBER, "bold": True}], anchor=MSO_ANCHOR.MIDDLE)
    shot_box(s, 0.55 + width + 0.3, 1.5, 12.78 - (0.55 + width + 0.3), 5.3, caption)
    return s


def section(tag, title, sub):
    s = prs.slides.add_slide(BLANK)
    counter["n"] += 1
    c = ROLE_COLOR.get(tag, NAVY)
    rect(s, 0, 0, 13.333, 7.5, fill=c)
    text(s, 0.9, 2.6, 11.5, 1.2, title, size=48, color=WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    text(s, 0.9, 3.9, 11.5, 1.2, sub, size=22, color=WHITE)
    return s


def table_slide(tag, title, headers, rows, widths, size=14, intro=None, top=1.5):
    s = base(tag, title)
    y = top
    if intro:
        text(s, 0.55, y, 12.2, 0.6, intro, size=15, color=TEXT)
        y += 0.7
    total_w = sum(widths)
    rh = min(0.72, (6.8 - y - 0.45) / (len(rows) + 1))
    shape = s.shapes.add_table(len(rows) + 1, len(headers), Inches(0.55), Inches(y), Inches(total_w), Inches(rh * (len(rows) + 1)))
    t = shape.table
    for i, w in enumerate(widths):
        t.columns[i].width = Inches(w)
    for r in range(len(rows) + 1):
        t.rows[r].height = Inches(rh)
    for ci, hd in enumerate(headers):
        cell = t.cell(0, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY
        cell.text_frame.paragraphs[0].text = ""
        add_runs(cell.text_frame.paragraphs[0], hd, size, WHITE, bold=True)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    for ri, row in enumerate(rows, start=1):
        for ci, val in enumerate(row):
            cell = t.cell(ri, ci)
            cell.fill.solid()
            cell.fill.fore_color.rgb = WHITE if ri % 2 else BG
            cell.text_frame.word_wrap = True
            p = cell.text_frame.paragraphs[0]
            p.text = ""
            add_runs(p, val, size, TEXT, bold=(ci == 0))
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    return s


def flow_slide(tag, title, boxes, foot=None):
    """boxes: list (tên, người làm, màu)."""
    s = base(tag, title)
    n = len(boxes)
    gap = 0.28
    w = (12.2 - gap * (n - 1)) / n
    for i, (name, who, color) in enumerate(boxes):
        x = 0.55 + i * (w + gap)
        rect(s, x, 2.2, w, 2.3, fill=color, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08)
        text(s, x + 0.08, 2.35, w - 0.16, 1.5, [{"t": name, "size": 16, "bold": True, "color": WHITE, "space": 0}], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        text(s, x + 0.08, 3.85, w - 0.16, 0.5, [{"t": who, "size": 13, "color": WHITE}], align=PP_ALIGN.CENTER)
        if i < n - 1:
            arrow = rect(s, x + w + 0.01, 3.15, gap - 0.02, 0.4, fill=MUTED, shape=MSO_SHAPE.RIGHT_ARROW)
            arrow.adjustments[0] = 0.5
    if foot:
        text(s, 0.55, 5.0, 12.2, 1.8, foot, size=15)
    return s


def bullets_slide(tag, title, items, size=17, col2=None):
    s = base(tag, title)
    paras = []
    for it in items:
        paras.append([("•  ", True)] + ([(it, False)] if isinstance(it, str) else it))
    text(s, 0.55, 1.5, 12.2 if not col2 else 6.0, 5.3, [{"t": p, "size": size, "space": 10} for p in paras])
    if col2:
        shot_box(s, 6.9, 1.5, 5.9, 5.3, col2)
    return s


# ---------------------------------------------------------------- 1. Trang bìa
s = prs.slides.add_slide(BLANK)
counter["n"] += 1
rect(s, 0, 0, 13.333, 7.5, fill=NAVY)
rect(s, 0, 5.2, 13.333, 0.06, fill=BLUE)
text(s, 0.9, 1.9, 11.5, 1.0, "PBG CATERING", size=22, color=BLUE_SOFT, bold=True)
text(s, 0.9, 2.6, 11.5, 2.0, "Hướng dẫn sử dụng\nhệ thống PO và nhập kho", size=44, color=WHITE, bold=True)
text(s, 0.9, 5.45, 11.5, 1.2, ["Dành cho Kho, Thu mua và Admin", "Có chỗ trống để dán ảnh chụp màn hình thực tế"], size=18, color=BLUE_SOFT)

# ---------------------------------------------------------------- 2. Tổng quan
s = base("Chung", "Hệ thống dùng để làm gì và ai làm gì")
cards = [
    ("Kho", GREEN, ["Quét QR trên PO để nhận hàng", "Nhập số lượng thực nhận, hàng lỗi", "Ghi danh sách hàng cần mua (đề xuất mua)", "Xuất file nhập MISA"]),
    ("Thu mua", BLUE, ["Tạo, sửa, hủy PO và gửi cho nhà cung cấp", "Gom hàng kho đề xuất theo nhà cung cấp", "Quản lý danh mục nhà cung cấp, mặt hàng"]),
    ("Admin", AMBER, ["Xem báo cáo PO thiếu, quá hạn", "Xuất dữ liệu CSV (cũng xuất được file MISA)", "Quản lý người dùng và cài đặt"]),
]
for i, (name, color, items) in enumerate(cards):
    x = 0.55 + i * 4.15
    rect(s, x, 1.6, 3.9, 4.6, fill=WHITE, line=BORDER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.04)
    rect(s, x, 1.6, 3.9, 0.7, fill=color, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.2)
    text(s, x + 0.2, 1.6, 3.5, 0.7, name, size=22, color=WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    text(s, x + 0.2, 2.5, 3.5, 3.6, [{"t": "•  " + it, "size": 16, "space": 12} for it in items])
text(s, 0.55, 6.4, 12.2, 0.5, "Mỗi tài khoản chỉ có một vai trò. Mỗi vai trò chỉ thấy các mục dành cho mình.", size=15, color=MUTED)

# ---------------------------------------------------------------- 3. Luồng chung
flow_slide(
    "Chung", "Luồng công việc từ đề xuất đến kế toán",
    [
        ("Đề xuất mua", "Kho", GREEN),
        ("Gom và tạo PO", "Thu mua", BLUE),
        ("Gửi PO + QR cho nhà cung cấp", "Thu mua", BLUE),
        ("Quét QR nhận hàng", "Kho", GREEN),
        ("Theo dõi thiếu, quá hạn", "Thu mua, Admin", AMBER),
        ("Xuất file MISA", "Kho", GREEN),
    ],
    foot=[
        {"t": "Kho đề xuất không cần chọn nhà cung cấp. Thu mua dựa vào đó tạo PO theo từng nhà cung cấp.", "size": 15},
        {"t": "Nhà cung cấp giao hàng kèm PO có mã QR. Kho quét QR để mở đúng PO và nhập số lượng.", "size": 15},
        {"t": "PO nhận đủ thì tự hoàn tất. Nhận thiếu thì PO ở trạng thái Nhận một phần.", "size": 15},
    ],
)

# ---------------------------------------------------------------- 4. Đăng nhập
steps_slide(
    "Chung", "Đăng nhập và đổi mật khẩu",
    [
        ("Mở địa chỉ hệ thống do IT cung cấp", "Dùng được trên máy tính và điện thoại."),
        ("Nhập tên đăng nhập và mật khẩu", "Tài khoản do IT hoặc Admin cấp, không tự đăng ký."),
        ("Lần đầu đăng nhập: đổi mật khẩu", "Hệ thống bắt đổi mật khẩu trước khi dùng."),
        ("Đổi mật khẩu sau này", "Bấm tên của bạn ở góc phải trên cùng, chọn Đổi mật khẩu."),
        ("Đăng xuất khi xong việc", "Cùng menu đó, chọn Đăng xuất. Nên làm trên máy dùng chung."),
    ],
    "Màn hình đăng nhập",
)

# ================================================================ KHO
section("Kho", "Dành cho Kho", "Nhận hàng, đề xuất mua và xuất file MISA")

steps_slide(
    "Kho", "Nhận hàng, bước 1: mở đúng PO",
    [
        ("Quét mã QR trên PO", "Máy tính: đưa đầu đọc vào mã QR, không cần bấm vào ô. Điện thoại: quét bằng camera, bấm vào đường dẫn hiện ra."),
        ("Nếu nhà cung cấp quên mang PO", "Ở màn hình Nhận hàng, mục Tra cứu: chọn nhà cung cấp (gõ mã hoặc tên), chọn ngày giao hoặc nhập mã PO, bấm Tìm."),
        ("Bấm vào dòng PO cần nhận", "Chỉ hiện PO đang chờ nhận hoặc nhận một phần."),
    ],
    "Màn hình Nhận hàng: ô quét QR và mục Tra cứu",
    note="Điện thoại: dùng thanh tab dưới cùng, chọn Nhận hàng hoặc Đề xuất mua.",
)

steps_slide(
    "Kho", "Nhận hàng, bước 2: nhập số lượng",
    [
        ("Hệ thống điền sẵn số lượng còn thiếu", "Hàng nào đúng như PO thì không cần sửa."),
        ("Nhận lần này", "Số thực tế nhà cung cấp giao trong lần này."),
        ("Trong đó đạt", "Số đạt chất lượng. Mặc định bằng số nhận lần này, giảm xuống nếu có hàng lỗi."),
        ("Số hóa đơn (không bắt buộc)", "Nhập nếu nhà cung cấp giao kèm hóa đơn."),
        ("Dòng tô xanh, bị khóa", "Hàng đã nhận đủ ở lần trước, không nhập thêm được."),
    ],
    "Bảng nhập số lượng nhận hàng",
)

steps_slide(
    "Kho", "Khi nhận thiếu hoặc có hàng lỗi",
    [
        ("Nhận ít hơn số còn thiếu của PO", "Ô Ghi chú của dòng đó bắt buộc ghi lý do (ví dụ: nhà cung cấp hết hàng)."),
        ("Số đạt ít hơn số nhận", "Phần chênh lệch là hàng lỗi. Bắt buộc ghi lý do lỗi."),
        ("Bấm Xem lại trước khi lưu", "Màn hình xác nhận liệt kê các dòng thiếu, thừa, lỗi để kiểm tra."),
        ("Bấm Xác nhận lưu", "Phiếu nhận được lưu, PO tự đổi trạng thái. Bấm Quay lại sửa nếu cần chỉnh."),
    ],
    "Màn hình Xác nhận lưu phiếu nhận",
    note="Lưu nhầm số lượng: báo Admin để sửa. Kho không tự sửa phiếu đã lưu.",
)

steps_slide(
    "Kho", "Nhà cung cấp không giao thêm được",
    [
        ("Chỉ dùng khi PO đang Nhận một phần", "Nếu nhà cung cấp còn giao tiếp thì cứ để PO mở, lần sau nhận tiếp."),
        ("Ghi lý do ở mục NCC không giao thêm", "Ví dụ: nhà cung cấp hết hàng, báo không giao thêm."),
        ("Bấm Đóng PO theo số thực nhận", "PO chuyển sang Đóng thiếu và được báo cho Thu mua và Admin."),
        ("Thu mua xử lý tiếp", "Tạo PO mua bù, hoặc mở lại PO nếu nhà cung cấp giao bổ sung."),
    ],
    "Mục NCC không giao thêm được phần còn thiếu",
)

steps_slide(
    "Kho", "Đề xuất mua: tạo phiếu",
    [
        ("Mở tab Đề xuất mua, chọn Tạo đề xuất", "Không cần chọn nhà cung cấp."),
        ("Gõ tên hoặc mã mặt hàng", "Chọn từ gợi ý nếu có. Hàng chưa có trong danh mục thì cứ gõ tên đầy đủ."),
        ("Nhập số lượng, đơn vị tính, ghi chú", "Tick Gấp cho hàng cần mua ngay."),
        ("Chọn Ngày mong muốn nhận hàng (bắt buộc)", "Một ngày cho cả phiếu. Hàng cần ngày khác thì gửi phiếu này rồi tạo phiếu mới."),
        ("Bấm Gửi cho thu mua", "Thu mua thấy ngay trong mục Kho đề xuất mua."),
    ],
    "Màn hình Tạo đề xuất",
)

steps_slide(
    "Kho", "Đề xuất mua: theo dõi",
    [
        ("Mở tab Theo dõi", "Hiện từng dòng đã gửi, gom theo mã phiếu DX_ngày_số."),
        ("Chờ thu mua", "Thu mua chưa xử lý. Bấm Hủy nếu nhập nhầm."),
        ("Đã lên PO", "Hiện mã PO, trạng thái PO và số đã nhận (ví dụ 3/5)."),
        ("Không mua", "Thu mua từ chối, kèm lý do."),
        ("Tìm kiếm và lọc", "Gõ tên hàng, mã phiếu, mã PO hoặc ghi chú. Lọc theo trạng thái."),
    ],
    "Tab Theo dõi, ô tìm kiếm",
    note="Dòng của PO đã nhận xong được ẩn mặc định. Bỏ tick Ẩn các dòng PO đã nhận xong để xem lại.",
)

steps_slide(
    "Kho", "Xuất file nhập MISA",
    [
        ("Mở menu Xuất MISA", "Chọn khoảng Từ ngày nhận, Đến ngày nhận (theo ngày của lần nhận cuối của PO)."),
        ("Bấm Xem danh sách PO", "Chỉ PO Hoàn tất hoặc Đóng thiếu. Bỏ tick PO không xuất."),
        ("Kiểm tra cột Thiếu mã", "Nhà cung cấp hoặc mặt hàng chưa có mã sẽ ghi chữ pending trong file."),
        ("Bấm Tải file .xlsx", "Điền lại các ô pending nếu cần rồi nhập vào MISA."),
    ],
    "Màn hình Xuất MISA",
    note="Mỗi PO là một phiếu nhập, mỗi mặt hàng một dòng, số lượng là tổng số đạt của các lần nhận.",
)

table_slide(
    "Kho", "Cách file MISA tính tiền",
    ["Cột MISA", "Nội dung"],
    [
        ["C  Nhận kèm hóa đơn", "Luôn ghi Nhận kèm hóa đơn"],
        ["AJ  Đơn giá", "Đơn giá thu mua nhập trên PO"],
        ["AI  Số lượng", "Tổng số đạt của các lần nhận"],
        ["AK  Thành tiền", "Đơn giá x số lượng, không liên quan thuế"],
        ["AN  % thuế GTGT", "% thuế thu mua chọn ở từng dòng PO (PO cũ chưa có thì 10%)"],
        ["AP  Tiền thuế GTGT", "Thành tiền x % thuế"],
        ["AF  TK kho", "152"],
        ["J, K  Số hóa đơn, Ngày hóa đơn", "Số hóa đơn = số phiếu nhập (mã PO); Ngày hóa đơn = ngày hạch toán"],
        ["AC  Mã kho, AX  Mã công trình", "KHO GIA VI PBG; BA_PHU BINH GIA"],
    ],
    [4.4, 7.8],
    size=15,
)

# ================================================================ THU MUA
section("Thu mua", "Dành cho Thu mua", "Danh mục, tạo PO, xử lý đề xuất của kho")

steps_slide(
    "Thu mua", "Danh mục nhà cung cấp và mặt hàng",
    [
        ("Mở Danh mục, tab Nhà cung cấp", "Thêm: mã NCC (theo MISA), tên, điện thoại, địa chỉ, mã số thuế."),
        ("Bấm Mặt hàng ở dòng nhà cung cấp", "Thêm mặt hàng có sẵn vào nhà cung cấp, hoặc gỡ ra."),
        ("Tab Mặt hàng", "Thêm: mã hàng (theo MISA), tên, đơn vị tính, đánh dấu hàng cân nếu cho phép số lẻ."),
        ("Ngừng dùng thay vì xóa", "Bỏ tick Đang giao dịch. Chỉ xóa được nhà cung cấp chưa có PO nào."),
    ],
    "Màn hình Danh mục",
    note="Mã NCC và mã hàng cần đúng với MISA để file xuất không có chữ pending.",
)

steps_slide(
    "Thu mua", "Tạo PO",
    [
        ("Bấm Tạo PO", "Chọn nhà cung cấp (gõ mã hoặc tên) và ngày giao hàng."),
        ("Chọn mặt hàng ở từng dòng", "Chỉ hiện hàng của nhà cung cấp. Hàng chưa có: bấm Mặt hàng mới chưa có trong danh mục."),
        ("Nhập số lượng, đơn vị tính, đơn giá", "Lần đầu mua hàng đó từ nhà cung cấp phải nhập tay."),
        ("Chọn Thuế cho từng dòng (bắt buộc)", "0%, 5%, 8% hoặc 10%. Hàng không chịu thuế chọn 0%."),
        ("Bấm Tạo PO", "PO có mã dạng DH_ngày_số và trạng thái Chờ giao."),
    ],
    "Màn hình Tạo PO",
    note="Hệ thống nhớ đơn vị, giá, thuế của lần mua gần nhất theo từng nhà cung cấp. Lần sau chọn đúng hàng đó thì tự điền, vẫn sửa được.",
)

steps_slide(
    "Thu mua", "Gửi PO cho nhà cung cấp",
    [
        ("Mở PO ở trạng thái Chờ giao", "Từ Danh sách PO, bấm vào dòng PO."),
        ("Bấm Tạo ảnh PO + QR hoặc Tải PDF", "Ảnh hoặc PDF có mã QR để kho quét khi nhận hàng. Không in giá."),
        ("Gửi cho nhà cung cấp", "Gửi ảnh qua Zalo hoặc in PDF kèm hàng."),
        ("Sửa hoặc hủy khi chưa có phiếu nhận", "Bắt buộc ghi lý do. PO sửa có số phiên bản v2, v3. Nhớ gửi lại bản mới."),
    ],
    "Chi tiết PO và nút Tạo ảnh PO + QR",
)

steps_slide(
    "Thu mua", "Kho đề xuất mua: gom theo nhà cung cấp",
    [
        ("Mở Kho đề xuất mua (số đếm màu xanh là dòng đang chờ)", "Dòng Gấp và dòng cần ngày sớm hiện trên cùng."),
        ("Dòng tự gom theo nhà cung cấp", "Mặt hàng từng mua từ nhà cung cấp nào thì vào nhóm đó; chưa rõ thì vào nhóm Chưa chọn."),
        ("Đổi nhà cung cấp từng dòng", "Gõ mã hoặc tên. Dòng nhảy sang nhóm tương ứng, nhóm đã có thì gộp chung."),
        ("Hàng kho gõ tay chưa có trong danh mục", "Gắn với mặt hàng trong danh mục, hoặc tạo mặt hàng mới khi lên PO."),
        ("Bỏ tick dòng chưa mua, bấm Tạo PO ở nhóm", "Form PO điền sẵn dòng, số lượng, ngày giao. Chỉ cần nhập giá, thuế rồi lưu."),
    ],
    "Màn hình Kho đề xuất mua, các nhóm nhà cung cấp",
    note="Không mua dòng nào thì bấm Từ chối và ghi lý do. Kho sẽ thấy lý do đó.",
)

steps_slide(
    "Thu mua", "PO thiếu hàng: xử lý tiếp",
    [
        ("Mục PO kho báo thiếu (số đếm màu đỏ)", "Các PO kho báo nhà cung cấp không giao thêm được."),
        ("Mở PO, chọn Tạo PO cho phần thiếu", "Điền sẵn các dòng còn thiếu. Đổi nhà cung cấp được. PO cũ tự chuyển Đóng thiếu."),
        ("Hoặc mở lại PO", "Khi nhà cung cấp giao bổ sung. Bắt buộc ghi lý do."),
        ("Hoặc đóng thiếu, không mua bù", "Ở mục Xử lý đặc biệt trong chi tiết PO, ghi lý do."),
    ],
    "Mục PO kho báo thiếu",
)

# ================================================================ ADMIN
section("Admin", "Dành cho Admin", "Theo dõi PO, quản lý người dùng")

steps_slide(
    "Admin", "Theo dõi PO và xử lý",
    [
        ("Danh sách PO có 4 thẻ thống kê", "Đang xử lý, Quá hạn, Thiếu chưa xử lý, Chờ duyệt. Bấm vào thẻ để lọc."),
        ("Mục PO kho báo thiếu", "Xem lý do kho đóng PO. Bấm vào PO để xem số thiếu."),
        ("Đánh dấu đã xử lý", "Trong Xử lý đặc biệt của PO thiếu, khi thu mua đã giải quyết xong."),
        ("Sửa số liệu phiếu nhận", "Khi kho nhập nhầm. Bắt buộc ghi lý do, mọi lần sửa được ghi lại."),
        ("Duyệt PO (khi bật công tắc duyệt)", "Duyệt hoặc từ chối (từ chối phải ghi lý do)."),
    ],
    "Danh sách PO với các thẻ thống kê",
)

steps_slide(
    "Admin", "Tạo tài khoản mới",
    [
        ("Mở Người dùng, bấm Thêm tài khoản", "Chỉ Admin thấy menu Người dùng."),
        ("Nhập Tên đăng nhập và Họ tên", "Tên đăng nhập viết liền, không dấu, ví dụ lan, kho01. Mỗi người một tên riêng."),
        ("Chọn Vai trò", "Admin, Thu mua hoặc Kho. Mỗi tài khoản chỉ có một vai trò."),
        ("Đặt Mật khẩu tạm", "Tối thiểu 8 ký tự. Bấm Tạo để hệ thống sinh mật khẩu ngẫu nhiên."),
        ("Bấm Thêm tài khoản, ghi lại thông tin", "Tên đăng nhập và mật khẩu chỉ hiện một lần. Gửi cho người dùng qua kênh riêng tư, không đăng nơi công khai."),
    ],
    "Màn hình Thêm tài khoản",
    note="Lần đăng nhập đầu, người dùng bị bắt đổi mật khẩu (nhập mật khẩu tạm, rồi đặt mật khẩu mới từ 8 ký tự).",
)

steps_slide(
    "Admin", "Quản lý người dùng và cài đặt",
    [
        ("Sửa họ tên, đổi vai trò", "Bấm Sửa ở dòng người dùng."),
        ("Đặt lại mật khẩu", "Khi người dùng quên. Họ sẽ bị bắt đổi mật khẩu ở lần đăng nhập kế tiếp."),
        ("Khóa hoặc mở khóa", "Người nghỉ việc thì khóa ngay, mất quyền tức thì. Luôn còn ít nhất một Admin, không tự khóa mình."),
        ("Nhật ký quản lý người dùng", "Ở cuối trang, ghi lại ai tạo, sửa, khóa, đặt lại mật khẩu và lúc nào."),
        ("Cài đặt: công tắc duyệt PO", "Mặc định tắt. Bật thì PO mới phải được Admin duyệt mới có hiệu lực."),
    ],
    "Màn hình Người dùng",
)

# ================================================================ CHUNG
section("Chung", "Tra cứu nhanh", "Trạng thái PO và các lỗi thường gặp")

table_slide(
    "Chung", "Các trạng thái của PO",
    ["Trạng thái", "Ý nghĩa", "Việc tiếp theo"],
    [
        ["Chờ duyệt", "Chỉ có khi bật công tắc duyệt", "Admin duyệt hoặc từ chối"],
        ["Chờ giao", "PO có hiệu lực, chưa có phiếu nhận", "Kho quét QR khi hàng đến"],
        ["Nhận một phần", "Đã nhận nhưng còn dòng thiếu", "Nhận tiếp, hoặc đóng thiếu, hoặc tạo PO mua bù"],
        ["Hoàn tất", "Mọi dòng đã nhận đủ", "Xuất MISA"],
        ["Đóng thiếu", "Đóng khi còn thiếu, không chờ nữa", "Tạo PO cho phần thiếu hoặc mở lại"],
        ["Đã hủy", "Hủy khi chưa nhận hàng", "Tạo PO thay thế nếu cần"],
    ],
    [2.6, 4.6, 5.0],
    size=15,
)

table_slide(
    "Chung", "Hỏi đáp nhanh",
    ["Tình huống", "Cách xử lý"],
    [
        ["Nhà cung cấp quên mang PO, không có QR", "Kho: màn hình Nhận hàng, mục Tra cứu theo nhà cung cấp, ngày giao hoặc mã PO"],
        ["Không bấm được Lưu vì ô viền đỏ", "Xem ô bị thiếu: ghi chú lý do thiếu hoặc lỗi, thuế, ngày"],
        ["Nhập nhầm số lượng đã lưu", "Báo Admin sửa số liệu phiếu nhận, có ghi lý do"],
        ["Cần sửa PO đã có phiếu nhận", "Không sửa được. Tạo PO cho phần thiếu hoặc nhờ Admin sửa số liệu nhận"],
        ["Quên mật khẩu", "Báo Admin hoặc IT đặt lại mật khẩu"],
        ["Ngày hiện dd/mm/yyyy", "Gõ liền số, ví dụ 25122026, hoặc bấm biểu tượng lịch"],
    ],
    [5.0, 7.2],
    size=15,
)

s = prs.slides.add_slide(BLANK)
counter["n"] += 1
rect(s, 0, 0, 13.333, 7.5, fill=NAVY)
text(s, 0.9, 2.6, 11.5, 1.2, "Cần hỗ trợ?", size=44, color=WHITE, bold=True)
text(s, 0.9, 3.8, 11.5, 2.0, ["Liên hệ người phụ trách IT của công ty.", "(Điền tên và số điện thoại tại đây)"], size=22, color=BLUE_SOFT)

OUT.parent.mkdir(parents=True, exist_ok=True)
prs.save(OUT)
print("saved", OUT, counter["n"], "slides")
