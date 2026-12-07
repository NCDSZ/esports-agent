#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""导出预算表 Excel（Budget Agent 的交付物）

用法：py scripts/export_excel_budget.py <plan.json> <输出目录>

生成两张表：
  1. 预算明细 —— 逐项金额 + 小计 / 应急金 / 合计，金额右对齐并带千分位
  2. 类别占比 —— 各类别金额与占比，附柱状图，便于向学院报批时一眼看出钱花在哪
"""

import json
import os
import sys

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

BRAND = "2F6FED"
HEADER_FILL = PatternFill("solid", fgColor=BRAND)
TOTAL_FILL = PatternFill("solid", fgColor="EAF0FD")
WARN_FILL = PatternFill("solid", fgColor="FFF4E5")
THIN = Side(style="thin", color="D6DEEA")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def load(plan_path):
    with open(plan_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if "plan" not in data:
        raise SystemExit("plan.json 结构异常：缺少 plan 字段")
    return data["input"], data["plan"]


def style_header(ws, row, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HEADER_FILL
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
    ws.row_dimensions[row].height = 22


def box(ws, r1, c1, r2, c2):
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            ws.cell(row=r, column=c).border = BORDER


def build_detail(wb, inp, plan):
    ws = wb.active
    ws.title = "预算明细"
    budget = plan["budget"]

    ws.merge_cells("A1:H1")
    ws["A1"] = f"{plan['meta']['name']} · 预算明细表"
    ws["A1"].font = Font(size=14, bold=True, color="1F2733")
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    ws.merge_cells("A2:H2")
    ws["A2"] = (
        f"主办：{plan['meta']['organizer']}　|　日期：{plan['meta']['date']}　|　"
        f"场地：{plan['meta']['venue']}　|　预计参与：{plan['meta']['participants']} 人　|　"
        f"预算上限：{('¥%.2f' % inp['budgetCap']) if inp.get('budgetCap') else '未设定'}"
    )
    ws["A2"].font = Font(size=10, color="6B7789")
    ws["A2"].alignment = Alignment(horizontal="center", vertical="center")

    headers = ["序号", "类别", "项目", "数量", "单位", "单价(元)", "金额(元)", "备注"]
    hrow = 4
    for i, h in enumerate(headers, start=1):
        ws.cell(row=hrow, column=i, value=h)
    style_header(ws, hrow, len(headers))

    r = hrow + 1
    for row in budget["rows"]:
        ws.cell(row=r, column=1, value=row["index"]).alignment = Alignment(horizontal="center")
        ws.cell(row=r, column=2, value=row["category"]).alignment = Alignment(horizontal="center")
        ws.cell(row=r, column=3, value=row["name"])
        ws.cell(row=r, column=4, value=row["qty"]).alignment = Alignment(horizontal="right")
        ws.cell(row=r, column=5, value=row["unit"]).alignment = Alignment(horizontal="center")
        ws.cell(row=r, column=6, value=row["unitPrice"]).number_format = "#,##0.00"
        ws.cell(row=r, column=7, value=row["amount"]).number_format = "#,##0.00"
        ws.cell(row=r, column=8, value=row.get("note") or "")
        for c in range(1, 9):
            ws.cell(row=r, column=c).font = Font(size=10)
            ws.cell(row=r, column=c).alignment = Alignment(
                horizontal=ws.cell(row=r, column=c).alignment.horizontal or "left", vertical="center", wrap_text=True
            )
        r += 1
    box(ws, hrow, 1, r - 1, len(headers))

    # 合计区
    summary = [
        ("明细小计", budget["subtotal"]),
        (f"应急备用金（{round(budget['contingencyRate'] * 100)}%）", budget["contingency"]),
        ("预算总额", budget["total"]),
    ]
    for label, amount in summary:
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
        cell = ws.cell(row=r, column=1, value=label)
        cell.alignment = Alignment(horizontal="right", vertical="center")
        cell.font = Font(bold=True, size=11)
        val = ws.cell(row=r, column=7, value=amount)
        val.number_format = "#,##0.00"
        val.font = Font(bold=True, size=11, color=BRAND if label == "预算总额" else "1F2733")
        for c in range(1, 8):
            ws.cell(row=r, column=c).fill = TOTAL_FILL
        box(ws, r, 1, r, 7)
        r += 1

    # 人均成本
    if plan["meta"]["participants"]:
        per = budget["total"] / plan["meta"]["participants"]
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
        ws.cell(row=r, column=1, value="人均成本（向学院说明性价比）").alignment = Alignment(horizontal="right")
        ws.cell(row=r, column=1).font = Font(size=10, color="6B7789")
        v = ws.cell(row=r, column=7, value=round(per, 2))
        v.number_format = "#,##0.00"
        v.font = Font(size=10, color="6B7789")
        r += 1

    # 告警
    if budget["warnings"]:
        r += 1
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=8)
        ws.cell(row=r, column=1, value="需要关注").font = Font(bold=True, color="B25E09")
        ws.cell(row=r, column=1).fill = WARN_FILL
        r += 1
        for w in budget["warnings"]:
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=8)
            c = ws.cell(row=r, column=1, value=f"· {w}")
            c.font = Font(size=10, color="B25E09")
            c.fill = WARN_FILL
            c.alignment = Alignment(wrap_text=True, vertical="center")
            ws.row_dimensions[r].height = 20
            r += 1

    widths = [6, 10, 34, 8, 8, 12, 14, 30]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = f"A{hrow + 1}"
    return ws


def build_category(wb, plan):
    ws = wb.create_sheet("类别占比")
    budget = plan["budget"]

    ws.merge_cells("A1:D1")
    ws["A1"] = "预算类别占比"
    ws["A1"].font = Font(size=13, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center")

    headers = ["类别", "金额(元)", "占明细比例", "经验上限"]
    for i, h in enumerate(headers, start=1):
        ws.cell(row=3, column=i, value=h)
    style_header(ws, 3, len(headers))

    r = 4
    for row in budget["byCategory"]:
        ws.cell(row=r, column=1, value=row["category"]).alignment = Alignment(horizontal="center")
        ws.cell(row=r, column=2, value=row["amount"]).number_format = "#,##0.00"
        c = ws.cell(row=r, column=3, value=row["ratio"] / 100)
        c.number_format = "0.0%"
        c.alignment = Alignment(horizontal="center")
        ws.cell(row=r, column=4, value="35%").alignment = Alignment(horizontal="center")
        if row["ratio"] > 35:
            for cc in range(1, 5):
                ws.cell(row=r, column=cc).fill = WARN_FILL
            ws.cell(row=r, column=1).font = Font(color="B25E09", bold=True)
        r += 1
    box(ws, 3, 1, r - 1, 4)

    chart = BarChart()
    chart.type = "bar"
    chart.style = 10
    chart.title = "各类别预算金额"
    chart.y_axis.title = "金额（元）"
    chart.x_axis.title = "类别"
    data = Reference(ws, min_col=2, min_row=3, max_row=r - 1)
    cats = Reference(ws, min_col=1, min_row=4, max_row=r - 1)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(cats)
    chart.height = 9
    chart.width = 16
    chart.legend = None
    ws.add_chart(chart, "F3")

    for i, w in enumerate([14, 16, 14, 12], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    return ws


def main():
    if len(sys.argv) < 3:
        raise SystemExit("用法：py scripts/export_excel_budget.py <plan.json> <输出目录>")
    plan_path, out_dir = sys.argv[1], sys.argv[2]
    inp, plan = load(plan_path)

    wb = Workbook()
    build_detail(wb, inp, plan)
    build_category(wb, plan)

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "预算表.xlsx")
    wb.save(out)
    print(f"saved {out} ({len(plan['budget']['rows'])} 项, 合计 {plan['budget']['total']:.2f})")


if __name__ == "__main__":
    main()
