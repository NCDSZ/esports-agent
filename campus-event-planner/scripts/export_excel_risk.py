#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""导出风险预案 Excel（Risk Agent 的交付物）

用法：py scripts/export_excel_risk.py <plan.json> <输出目录>

生成两张表：
  1. 风险清单 —— 按等级排序，等级列按高中低着色，措施逐条换行
  2. 风险矩阵 —— 5×5 网格，直接对着格子讲"哪一格最危险"
"""

import json
import os
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

LEVEL_FILL = {
    "high": PatternFill("solid", fgColor="FBDDDD"),
    "medium": PatternFill("solid", fgColor="FDEBC8"),
    "low": PatternFill("solid", fgColor="D8F0E3"),
}
LEVEL_FONT = {"high": "C0272D", "medium": "9A5B00", "low": "116B45"}
LEVEL_LABEL = {"high": "高", "medium": "中", "low": "低"}
HEADER_FILL = PatternFill("solid", fgColor="1F2733")
THIN = Side(style="thin", color="D6DEEA")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def load(plan_path):
    with open(plan_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if "plan" not in data:
        raise SystemExit("plan.json 结构异常：缺少 plan 字段")
    return data["plan"]


def style_header(ws, row, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HEADER_FILL
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
    ws.row_dimensions[row].height = 22


def build_list(wb, plan):
    ws = wb.active
    ws.title = "风险清单"
    risk = plan["risk"]
    s = risk["summary"]

    ws.merge_cells("A1:I1")
    ws["A1"] = f"{plan['meta']['name']} · 风险预案"
    ws["A1"].font = Font(size=14, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    ws.merge_cells("A2:I2")
    ws["A2"] = (
        f"共 {s['total']} 条　|　高 {s['high']} 条 · 中 {s['medium']} 条 · 低 {s['low']} 条　|　"
        "评分规则：分值 = 概率 × 影响（各 1~5），≥15 高、8~14 中、≤7 低"
    )
    ws["A2"].font = Font(size=10, color="6B7789")
    ws["A2"].alignment = Alignment(horizontal="center")

    headers = ["#", "风险描述", "类别", "概率", "影响", "分值", "等级", "责任人", "缓释措施"]
    hrow = 4
    for i, h in enumerate(headers, start=1):
        ws.cell(row=hrow, column=i, value=h)
    style_header(ws, hrow, len(headers))

    r = hrow + 1
    for row in risk["rows"]:
        ws.cell(row=r, column=1, value=row["index"]).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=2, value=row["title"]).alignment = Alignment(wrap_text=True, vertical="center")
        ws.cell(row=r, column=3, value=row["category"]).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=4, value=row["probability"]).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=5, value=row["impact"]).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=6, value=row["score"]).alignment = Alignment(horizontal="center", vertical="center")
        lv = ws.cell(row=r, column=7, value=row["levelLabel"])
        lv.alignment = Alignment(horizontal="center", vertical="center")
        lv.fill = LEVEL_FILL[row["level"]]
        lv.font = Font(bold=True, color=LEVEL_FONT[row["level"]])
        ws.cell(row=r, column=8, value=row["owner"]).alignment = Alignment(horizontal="center", vertical="center")
        ms = ws.cell(row=r, column=9, value="\n".join(f"{i + 1}. {m}" for i, m in enumerate(row["mitigations"])))
        ms.alignment = Alignment(wrap_text=True, vertical="center")
        ms.font = Font(size=9)
        for c in range(1, 10):
            ws.cell(row=r, column=c).border = BORDER
            if c not in (7, 9):
                ws.cell(row=r, column=c).font = Font(size=10)
        ws.row_dimensions[r].height = 46
        r += 1

    if risk["warnings"]:
        r += 1
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=9)
        c = ws.cell(row=r, column=1, value="审核意见")
        c.font = Font(bold=True, color="B25E09")
        c.fill = PatternFill("solid", fgColor="FFF4E5")
        for w in risk["warnings"]:
            r += 1
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=9)
            cc = ws.cell(row=r, column=1, value=f"· {w}")
            cc.font = Font(size=10, color="B25E09")
            cc.fill = PatternFill("solid", fgColor="FFF4E5")

    for i, w in enumerate([5, 34, 8, 6, 6, 6, 6, 10, 52], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = f"C{hrow + 1}"
    return ws


def build_matrix(wb):
    ws = wb.create_sheet("风险矩阵")

    ws.merge_cells("A1:G1")
    ws["A1"] = "5×5 风险矩阵（纵轴影响，横轴概率，格内为分值）"
    ws["A1"].font = Font(size=13, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center")

    ws["B3"] = "影响 ↓ / 概率 →"
    ws["B3"].font = Font(size=9, color="6B7789", bold=True)
    ws["B3"].alignment = Alignment(horizontal="center", wrap_text=True)

    for p in range(1, 6):
        c = ws.cell(row=3, column=2 + p, value=p)
        c.font = Font(bold=True, size=11)
        c.alignment = Alignment(horizontal="center")
        c.fill = PatternFill("solid", fgColor="EEF2F9")

    for impact in range(5, 0, -1):
        row = 3 + (6 - impact)
        lab = ws.cell(row=row, column=2, value=impact)
        lab.font = Font(bold=True, size=11)
        lab.alignment = Alignment(horizontal="center", vertical="center")
        lab.fill = PatternFill("solid", fgColor="EEF2F9")
        for p in range(1, 6):
            score = p * impact
            level = "high" if score >= 15 else "medium" if score >= 8 else "low"
            c = ws.cell(row=row, column=2 + p, value=score)
            c.fill = LEVEL_FILL[level]
            c.font = Font(bold=True, color=LEVEL_FONT[level], size=12)
            c.alignment = Alignment(horizontal="center", vertical="center")
            c.border = BORDER
        ws.row_dimensions[row].height = 30

    ws["B10"] = "图例"
    ws["B10"].font = Font(bold=True, size=10)
    for i, lv in enumerate(["high", "medium", "low"]):
        c = ws.cell(row=11 + i, column=2, value=f"{LEVEL_LABEL[lv]}")
        c.fill = LEVEL_FILL[lv]
        c.font = Font(bold=True, color=LEVEL_FONT[lv])
        c.alignment = Alignment(horizontal="center")
        ws.cell(row=11 + i, column=3, value={"high": "15~25 必须有缓释措施与责任人", "medium": "8~14 需有预案", "low": "1~7 常规关注"}[lv]).font = Font(size=9, color="6B7789")

    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 16
    for i in range(3, 8):
        ws.column_dimensions[get_column_letter(i)].width = 10
    return ws


def main():
    if len(sys.argv) < 3:
        raise SystemExit("用法：py scripts/export_excel_risk.py <plan.json> <输出目录>")
    plan_path, out_dir = sys.argv[1], sys.argv[2]
    plan = load(plan_path)

    wb = Workbook()
    build_list(wb, plan)
    build_matrix(wb)

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "风险预案.xlsx")
    wb.save(out)
    s = plan["risk"]["summary"]
    print(f"saved {out} ({s['total']} 条, 高 {s['high']} 中 {s['medium']} 低 {s['low']})")


if __name__ == "__main__":
    main()
