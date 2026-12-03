"""Đọc archive/Ma NCC.xlsx (sheet "DANH SÁCH HÀNG HÓA, DỊCH VỤ") và tạo file SQL nạp NCC, mặt hàng, liên kết.

Chạy: python scripts/make_import_sql.py
Kết quả: archive/import_ncc_hang.sql (dán vào Supabase SQL Editor sau khi đã chạy migration 0009).
Chạy lại nhiều lần không nhân đôi dữ liệu (cập nhật theo mã).
"""
import re
import sys
from pathlib import Path

import openpyxl

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "archive" / "Ma NCC.xlsx"
OUT = ROOT / "archive" / "import_ncc_hang.sql"
SHEET = "DANH SÁCH HÀNG HÓA, DỊCH VỤ"
EMPTY = {"", "#N/A"}


def text(v):
    return "" if v is None else str(v).strip()


def squash(s):
    return re.sub(r"\s+", " ", s).strip()


def lit(v):
    return "null" if v is None or v == "" else "'" + v.replace("'", "''") + "'"


ws = openpyxl.load_workbook(SRC, data_only=True, read_only=True)[SHEET]
rows = [r for r in list(ws.iter_rows(values_only=True))[3:] if r[1]]

suppliers = {}  # mã NCC (giữ nguyên) -> thông tin
items = {}  # mã hàng (giữ nguyên) -> thông tin
for r in rows:
    s_code, s_name, i_code, i_name, kho, addr, mst = (text(r[1]), squash(text(r[2])), text(r[3]), squash(text(r[4])), squash(text(r[5])), squash(text(r[6])), text(r[7]))
    s = suppliers.setdefault(s_code, {"name": s_name, "address": "", "tax": ""})
    if not s["address"] and addr not in EMPTY:
        s["address"] = addr
    if not s["tax"] and mst not in EMPTY:
        s["tax"] = mst
    if i_code in items:
        raise SystemExit(f"Trùng mã hàng: {i_code}")
    items[i_code] = {"supplier": s_code, "name": i_name, "kho": kho}

lines = [
    "-- Tạo tự động từ archive/Ma NCC.xlsx bằng scripts/make_import_sql.py. Chạy lại được, không nhân đôi dữ liệu.",
    "create temp table imp_s (code text, name text, address text, tax_code text);",
    "create temp table imp_i (supplier_code text, code text, name text, warehouse text);",
    "insert into imp_s values",
    ",\n".join(f"  ({lit(c)}, {lit(s['name'])}, {lit(s['address'])}, {lit(s['tax'])})" for c, s in suppliers.items()) + ";",
    "insert into imp_i values",
    ",\n".join(f"  ({lit(i['supplier'])}, {lit(c)}, {lit(i['name'])}, {lit(i['kho'])})" for c, i in items.items()) + ";",
    "",
    "insert into public.suppliers (code, name, address, tax_code, active)",
    "select code, name, address, tax_code, true from imp_s",
    "on conflict (lower(regexp_replace(btrim(code), '\\s+', ' ', 'g'))) where code is not null",
    "do update set name = excluded.name,",
    "  address = coalesce(excluded.address, public.suppliers.address),",
    "  tax_code = coalesce(excluded.tax_code, public.suppliers.tax_code);",
    "",
    "insert into public.items (code, name, default_warehouse, allow_decimal, active)",
    "select code, name, warehouse, true, true from imp_i",
    "on conflict (lower(regexp_replace(btrim(code), '\\s+', ' ', 'g'))) where code is not null",
    "do update set name = excluded.name, default_warehouse = excluded.default_warehouse;",
    "",
    "insert into public.supplier_items (supplier_id, item_id)",
    "select s.id, i.id from imp_i x",
    "join public.suppliers s on lower(regexp_replace(btrim(s.code), '\\s+', ' ', 'g')) = lower(regexp_replace(btrim(x.supplier_code), '\\s+', ' ', 'g'))",
    "join public.items i on lower(regexp_replace(btrim(i.code), '\\s+', ' ', 'g')) = lower(regexp_replace(btrim(x.code), '\\s+', ' ', 'g'))",
    "on conflict do nothing;",
    "",
    "-- Đối chiếu: so sánh với số trong file",
    "select",
    "  (select count(*) from imp_s) as ncc_trong_file,",
    "  (select count(*) from public.suppliers where code is not null) as ncc_trong_he_thong,",
    "  (select count(*) from imp_i) as hang_trong_file,",
    "  (select count(*) from public.items where code is not null) as hang_trong_he_thong,",
    "  (select count(*) from public.supplier_items si join public.items i on i.id = si.item_id where i.code is not null) as lien_ket_hang_ncc;",
    "",
    "drop table imp_s;",
    "drop table imp_i;",
]
OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"NCC: {len(suppliers)} | hàng: {len(items)} | NCC có địa chỉ: {sum(1 for s in suppliers.values() if s['address'])} | NCC có MST: {sum(1 for s in suppliers.values() if s['tax'])}")
print("Đã ghi:", OUT, f"({OUT.stat().st_size // 1024} KB)")
