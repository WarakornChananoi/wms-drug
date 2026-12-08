# -*- coding: utf-8 -*-
"""
Build the downloadable files of the import page from the real exports in ../drug-data.
Every file is a copy of the real workbook (same sheet, header rows, styles, column widths,
merged cells) with the data rows swapped, so it looks exactly like the source system's file.

Templates (public/templates/, .xlsx and .csv): the real layout with 3 real example drugs
  template_list · template_price · template_stock

Test sets (public/samples/), a small subset of the real data:

  1. sample-1-initial-3-files.zip   รายการยา + ราคา + stock ชุดตั้งต้น (30 รายการ)
  2. sample-2-new-drugs_list.xlsx   รายการยาเพิ่ม 12 รายการ + แก้ไขข้อมูลยาเดิม 3 รายการ
  3. sample-3-new-prices_price.xlsx ราคาใหม่: ขึ้น/ลง/มีผลในอนาคต + ราคาของยาชุดที่ 2
  4. sample-4-new-stock_stock.xlsx  stock รอบใหม่: ขาย/รับเพิ่ม/หมด + stock ยาชุดที่ 2

Each set carries a few rows the import must reject or warn about, so the data-quality
summary shows something. Upload in order 1 → 2 → 3 → 4 (e.g. as ร้านยาทดสอบ).

Run:  python -X utf8 scripts/make-sample-files.py [path/to/drug-data]
Needs openpyxl.
"""
import csv
import io
import math
import os
import sys
import zipfile
from collections import OrderedDict, defaultdict
from copy import copy

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "..", "drug-data")
OUT = os.path.join(ROOT, "public", "samples")
TPL = os.path.join(ROOT, "public", "templates")


def find(suffix):
    for f in os.listdir(SRC):
        if f.lower().endswith(suffix + ".xlsx"):
            return os.path.join(SRC, f)
    raise SystemExit(f"ไม่พบไฟล์ *{suffix}.xlsx ใน {SRC}")


def text(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def rows_of(path):
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0]
    return [list(r) for r in ws.iter_rows(values_only=True)]


# ------------------------------------------------------------------ read real files
REAL = {"list": find("_list"), "price": find("_price"), "stock": find("_stock")}
list_rows = rows_of(REAL["list"])
LIST_HEAD = list(list_rows[0])
drugs = OrderedDict()  # code → text cells (for picking)
raw = {}  # code → the row as it is in the file (for writing)
for r in list_rows[1:]:
    r = list(r) + [None] * (15 - len(r))
    t = [text(v) for v in r]
    if t[0] and t[0] not in drugs:
        drugs[t[0]] = t[:15]
        raw[t[0]] = [t[0]] + r[1:15]  # codes as text, like most rows of the real file

price_rows = rows_of(REAL["price"])
PRICE_HEAD = list(price_rows[0])  # keep the exact header cells (trailing spaces, "Unitof Measure")
prices = defaultdict(list)
for r in price_rows[1:]:
    if r and text(r[0]):
        prices[text(r[0])].append(list(r))

stock_rows = rows_of(REAL["stock"])
h = next(i for i, r in enumerate(stock_rows) if any(text(v) == "Item No." for v in r))
STOCK_HEAD = stock_rows[h]
STOCK_TOP = stock_rows[: h + 1]  # preamble (Location, Date) + the two header rows
col = {text(v).replace("\n", " ").replace("  ", " "): i for i, v in enumerate(STOCK_HEAD) if text(v)}
c_code, c_name, c_remain = col["Item No."], col["Description"], col["Remaining"]
stock = {}
for r in stock_rows[h + 1 :]:
    code = text(r[c_code]) if len(r) > c_code else ""
    if code and code not in stock:
        stock[code] = r

# ------------------------------------------------------------------ pick drugs
def remaining(code):
    v = stock[code][c_remain]
    return v if isinstance(v, (int, float)) else 0


cands = [c for c in drugs if c in prices and c in stock and remaining(c) > 0 and drugs[c][7]]
by_form = defaultdict(list)
for c in sorted(cands):
    by_form[drugs[c][4] or "-"].append(c)
picked = []
while len(picked) < 42 and any(by_form.values()):  # round-robin over forms: a varied set
    for f in sorted(by_form, key=lambda k: -len(by_form[k])):
        if by_form[f] and len(picked) < 42:
            picked.append(by_form[f].pop(0))
SET1, SET2 = picked[:30], picked[30:42]
if len(SET2) < 12:
    raise SystemExit("ข้อมูลจริงมีรายการที่ครบทั้ง 3 ไฟล์ไม่พอ")

name = lambda c: drugs[c][2] or drugs[c][1]

# ------------------------------------------------------------------ writers
def clone(kind, header_row, rows, merges=(), cells=None):
    """the real workbook with its data rows replaced by `rows` (styled like its first data row)"""
    wb = openpyxl.load_workbook(REAL[kind])
    ws = wb.worksheets[0]
    ncol = ws.max_column
    proto = [copy(ws.cell(header_row + 1, c)._style) for c in range(1, ncol + 1)]
    for rng in list(ws.merged_cells.ranges):
        if rng.min_row > header_row:
            ws.unmerge_cells(str(rng))
    ws.delete_rows(header_row + 1, ws.max_row - header_row)
    for ref, v in (cells or {}).items():
        ws[ref] = v
    for i, r in enumerate(rows):
        rr = header_row + 1 + i
        for c in range(1, ncol + 1):
            cell = ws.cell(rr, c)
            cell._style = copy(proto[c - 1])
            cell.value = r[c - 1] if c - 1 < len(r) else None
        for a, b in merges:
            ws.merge_cells(start_row=rr, start_column=a, end_row=rr, end_column=b)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def to_csv(rows):
    """UTF-8 with BOM so Excel shows Thai"""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    for r in rows:
        w.writerow(["" if v is None else v for v in r])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


STOCK_HEADER_ROW = h + 1
STOCK_MERGES = [(c_name + 1, c_name + 2)]  # Description spans C:D on every row, as in the report


def list_file(rows):
    return clone("list", 1, rows)


def price_file(rows):
    return clone("price", 1, rows)


def stock_row(code, nm, sec, shelf_, inv, snp, today, rem):
    r = [None] * len(STOCK_HEAD)
    r[c_code], r[c_name] = code, nm
    r[col["Section Code"]], r[col["Shelf Code"]] = sec, shelf_
    r[col["ID"]], r[col["Inventory."] if "Inventory." in col else col["Inventory"]] = 0, inv
    r[col["Sold not post"]], r[col["Sold Today"]], r[c_remain] = snp, today, rem
    r[col["Check Amount"]] = ""
    return r


def stock_file(location, date, lines):
    """lines: (code, name, section, shelf, inventory, sold_not_post, sold_today, remaining)"""
    loc = next(f"{openpyxl.utils.get_column_letter(c + 1)}{i + 1}" for i, r in enumerate(STOCK_TOP) for c, v in enumerate(r) if text(v).startswith("Location"))
    day = next(f"{openpyxl.utils.get_column_letter(c + 1)}{i + 1}" for i, r in enumerate(STOCK_TOP) for c, v in enumerate(r) if text(v).startswith("Date"))
    cells = {loc: f"Location : {location}", day: f"Date :  {date}"}
    return clone("stock", STOCK_HEADER_ROW, [stock_row(*l) for l in lines], STOCK_MERGES, cells)


def shelf(i):
    return f"A{1 + i // 6:02d}", f"SHELF {1 + i % 6}/6"


# ------------------------------------------------------------------ set 1: initial 3 files
s1_list = [list(raw[c]) for c in SET1]
s1_list[5][7] = None  # warning: no unit
s1_price = [r for c in SET1 for r in prices[c]]
s1_price.append(["9900001", "ยาที่ไม่มีในรายการยา (ตัวอย่างแถวที่นำเข้าไม่ได้)", "Customer Price Group", "PMX", "", 0, 99, "", ""])
qty1 = {c: int(remaining(c)) for c in SET1}
s1_stock = [(c, name(c), *shelf(i), qty1[c], 0, 0, qty1[c]) for i, c in enumerate(SET1)]
s1_stock.append(("9900002", "ยาที่ไม่มีในรายการยา (ตัวอย่างแถวที่นำเข้าไม่ได้)", "Z01", "SHELF 1/1", 5, 0, 0, 5))

# ------------------------------------------------------------------ set 2: more drugs + edits
s2_list = [list(raw[c]) for c in SET2]
for c in SET1[:3]:  # edits to drugs already imported → "อัปเดต"
    r = list(raw[c])
    r[11] = (text(r[11]) + " (ผู้จัดจำหน่ายใหม่)").strip()
    r[9] = r[9] or "รับประทานตามแพทย์สั่ง"
    s2_list.append(r)
s2_list.append([None, "ตัวอย่างแถวไม่มีรหัสยา", "NO CODE SAMPLE", None, "ยาเม็ด", None, None, "แผง", None, None, None, None, None, None, "NORMAL"])

# ------------------------------------------------------------------ set 3: new prices
def current(rows):
    """latest base-unit and per-uom price rows (the rows in effect)"""
    out = {}
    for r in rows:
        uom = text(r[4])
        out[uom] = r  # file rows are oldest → newest per drug
    return out


def bump(p, f):
    return max(1, math.ceil(p * f))


s3_price = []
for i, c in enumerate(SET1[:14]):
    old = prices[c]
    s3_price += old  # the export carries the history; the file's rows replace the drug's rows
    factor, start = (1.08, "05/12/26") if i < 9 else (0.9, "05/12/26") if i < 12 else (1.12, "01/01/27")
    for uom, r in current(old).items():
        if any(text(o[4]) == uom and text(o[7]) == start for o in old):
            continue  # the real export already has a price starting that day
        n = list(r)
        n[6], n[7], n[8] = bump(float(r[6] or 0), factor), start, ""
        s3_price.append(n)
s3_price += [r for c in SET2 for r in prices[c]]  # prices of the drugs added in set 2
s3_price.append(["9900003", "ยาที่ไม่มีในรายการยา (ตัวอย่างแถวที่นำเข้าไม่ได้)", "Customer Price Group", "PMX", "", 0, 10, "05/12/26", ""])

# ------------------------------------------------------------------ set 4: new stock round
s4_stock = []
for i, c in enumerate(SET1):
    q = qty1[c]
    if i % 5 == 0:
        new = q + 24  # received more
    elif i == 7:
        new = 0  # sold out
    elif i == 11:
        new = -2  # sold more than on hand → warning, set to 0
    else:
        new = max(0, q - (1 + i % 4))  # sold some
    sold = max(0, q - new)
    s4_stock.append((c, name(c), *shelf(i), q, 0, sold, new))
for j, c in enumerate(SET2):
    q = int(remaining(c))
    s4_stock.append((c, name(c), *shelf(30 + j), q, 0, 0, q))

# ------------------------------------------------------------------ write
os.makedirs(OUT, exist_ok=True)
with zipfile.ZipFile(os.path.join(OUT, "sample-1-initial-3-files.zip"), "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("sample-1-initial_list.xlsx", list_file(s1_list))
    z.writestr("sample-1-initial_price.xlsx", price_file(s1_price))
    z.writestr("sample-1-initial_stock.xlsx", stock_file("TST-WH", "01/12/2026", s1_stock))
open(os.path.join(OUT, "sample-2-new-drugs_list.xlsx"), "wb").write(list_file(s2_list))
open(os.path.join(OUT, "sample-3-new-prices_price.xlsx"), "wb").write(price_file(s3_price))
open(os.path.join(OUT, "sample-4-new-stock_stock.xlsx"), "wb").write(stock_file("TST-WH", "08/12/2026", s4_stock))

# ------------------------------------------------------------------ templates
EX = SET1[:3]  # real drugs found in all three files
t_list = [list(raw[c]) for c in EX]
t_price = [r for c in EX for r in prices[c]]
t_stock = [list(stock[c]) + [None] * (len(STOCK_HEAD) - len(stock[c])) for c in EX]
os.makedirs(TPL, exist_ok=True)
open(os.path.join(TPL, "template_list.xlsx"), "wb").write(list_file(t_list))
open(os.path.join(TPL, "template_price.xlsx"), "wb").write(price_file(t_price))
open(os.path.join(TPL, "template_stock.xlsx"), "wb").write(clone("stock", STOCK_HEADER_ROW, t_stock, STOCK_MERGES))
open(os.path.join(TPL, "template_list.csv"), "wb").write(to_csv([LIST_HEAD] + t_list))
open(os.path.join(TPL, "template_price.csv"), "wb").write(to_csv([PRICE_HEAD] + t_price))
open(os.path.join(TPL, "template_stock.csv"), "wb").write(to_csv([list(r) for r in STOCK_TOP] + t_stock))

print(f"templates: {EX} · price rows {len(t_price)}")
print(f"set 1: list {len(s1_list)} · price {len(s1_price)} rows · stock {len(s1_stock)}")
print(f"set 2: list {len(s2_list)} (new {len(SET2)}, edits 3, 1 bad row)")
print(f"set 3: price {len(s3_price)} rows (14 drugs changed, {len(SET2)} new drugs)")
print(f"set 4: stock {len(s4_stock)}")
print("forms:", sorted({drugs[c][4] for c in picked}))
