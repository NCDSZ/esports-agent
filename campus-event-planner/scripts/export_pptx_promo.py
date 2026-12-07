#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""导出宣传方案 PPTX（Promo Agent 的交付物）

用法：py scripts/export_pptx_promo.py <plan.json> <输出目录>

9 页 16:9：
  封面 / 活动概览 / 关键数字 / 当日日程 / 预算概览 /
  风险应对 / 宣传主文案 / 渠道排期 / 收尾
"""

import json
import os
import sys

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Emu, Inches, Pt
from pptx.oxml.ns import qn

BRAND = RGBColor(0x2F, 0x6F, 0xED)
BRAND_SOFT = RGBColor(0xEA, 0xF0, 0xFD)
INK = RGBColor(0x1F, 0x27, 0x33)
MUTED = RGBColor(0x6B, 0x77, 0x89)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
LINE = RGBColor(0xD6, 0xDE, 0xEA)
WARN = RGBColor(0xB2, 0x5E, 0x09)
WARN_BG = RGBColor(0xFF, 0xF4, 0xE5)
LEVEL_RGB = {"high": RGBColor(0xC0, 0x27, 0x2D), "medium": RGBColor(0x9A, 0x5B, 0x00), "low": RGBColor(0x11, 0x6B, 0x45)}
LEVEL_BG = {"high": RGBColor(0xFB, 0xDD, 0xDD), "medium": RGBColor(0xFD, 0xEB, 0xC8), "low": RGBColor(0xD8, 0xF0, 0xE3)}

FONT = "微软雅黑"
W, H = Inches(13.333), Inches(7.5)


def load(plan_path):
    with open(plan_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if "plan" not in data:
        raise SystemExit("plan.json 结构异常：缺少 plan 字段")
    return data["plan"]


def set_run(run, size=14, bold=False, color=INK, font=FONT):
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    run.font.name = font
    rPr = run._r.get_or_add_rPr()
    ea = rPr.find(qn("a:ea"))
    if ea is None:
        ea = rPr.makeelement(qn("a:ea"), {})
        rPr.append(ea)
    ea.set("typeface", font)


def textbox(slide, left, top, width, height, text, size=14, bold=False, color=INK,
            align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line_spacing=1.25):
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    lines = text.split("\n") if isinstance(text, str) else list(text)
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        set_run(p.add_run(), size, bold, color)
        p.runs[0].text = line
    return box


def rect(slide, left, top, width, height, fill, line=None):
    from pptx.enum.shapes import MSO_SHAPE
    shp = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(0.75)
    shp.shadow.inherit = False
    return shp


def page_header(slide, index, title, subtitle=""):
    rect(slide, 0, 0, W, Inches(0.92), BRAND)
    textbox(slide, Inches(0.6), Inches(0.16), Inches(10.6), Inches(0.6), title, 24, True, WHITE,
            anchor=MSO_ANCHOR.MIDDLE)
    textbox(slide, Inches(11.6), Inches(0.28), Inches(1.2), Inches(0.4), f"{index:02d}", 16, True,
            RGBColor(0xCF, 0xDE, 0xFF), align=PP_ALIGN.RIGHT)
    if subtitle:
        textbox(slide, Inches(0.6), Inches(1.12), Inches(12.1), Inches(0.4), subtitle, 12, False, MUTED)


def table(slide, left, top, width, col_widths, headers, rows, row_h=Inches(0.36), font_size=10.5):
    shape = slide.shapes.add_table(len(rows) + 1, len(headers), left, top, width, row_h * (len(rows) + 1))
    tbl = shape.table
    tbl.first_row = True
    for i, w in enumerate(col_widths):
        tbl.columns[i].width = w
    for c, h in enumerate(headers):
        cell = tbl.cell(0, c)
        cell.fill.solid()
        cell.fill.fore_color.rgb = BRAND
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.08)
        cell.margin_right = Inches(0.08)
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        set_run(p.add_run(), font_size, True, WHITE)
        p.runs[0].text = h
    for r, row in enumerate(rows, start=1):
        for c, val in enumerate(row):
            cell = tbl.cell(r, c)
            cell.fill.solid()
            cell.fill.fore_color.rgb = WHITE if r % 2 else RGBColor(0xF7, 0xF9, 0xFD)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.08)
            cell.margin_right = Inches(0.08)
            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER if c > 0 else PP_ALIGN.LEFT
            set_run(p.add_run(), font_size, False, INK)
            p.runs[0].text = str(val)
    return tbl


# ---------------------------------------------------------------- slides

def slide_cover(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    rect(s, 0, 0, W, H, BRAND)
    rect(s, Inches(0), Inches(5.05), W, Inches(0.06), RGBColor(0x6A, 0x9B, 0xFF))
    meta = plan["meta"]
    textbox(s, Inches(0.9), Inches(1.5), Inches(11.5), Inches(0.5), f"{meta['typeLabel']} · {meta['organizer']}",
            14, False, RGBColor(0xD5, 0xE2, 0xFF))
    textbox(s, Inches(0.9), Inches(2.1), Inches(11.5), Inches(1.4), meta["name"], 40, True, WHITE)
    textbox(s, Inches(0.9), Inches(3.5), Inches(11.5), Inches(0.6),
            f"{meta['date']}　|　{meta['venue']}　|　预计 {meta['participants']} 人参加", 16, False,
            RGBColor(0xE4, 0xEC, 0xFF))
    textbox(s, Inches(0.9), Inches(5.4), Inches(11.5), Inches(0.5),
            f"方案生成：AI 校园活动策划团队（多 Agent 协作）　·　{meta['generatedAt'][:10]}", 11, False,
            RGBColor(0xBF, 0xD3, 0xFF))


def slide_overview(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    page_header(s, 2, "活动概览", "为什么办、办成什么样")
    textbox(s, Inches(0.6), Inches(1.6), Inches(6.2), Inches(0.35), "活动背景", 13, True, BRAND)
    textbox(s, Inches(0.6), Inches(2.0), Inches(6.2), Inches(3.6), plan["overview"]["background"], 12.5,
            False, INK, line_spacing=1.5)
    textbox(s, Inches(7.2), Inches(1.6), Inches(5.5), Inches(0.35), "活动目标", 13, True, BRAND)
    y = 2.0
    for i, o in enumerate(plan["overview"]["objective"], start=1):
        rect(s, Inches(7.2), Inches(y + 0.07), Inches(0.26), Inches(0.26), BRAND)
        textbox(s, Inches(7.2), Inches(y), Inches(0.26), Inches(0.3), str(i), 10, True, WHITE,
                align=PP_ALIGN.CENTER)
        textbox(s, Inches(7.6), Inches(y - 0.02), Inches(5.0), Inches(0.9), o, 12, False, INK, line_spacing=1.4)
        y += 0.86


def slide_kpi(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    page_header(s, 3, "关键数字", "一页看清规模与成本")
    items = plan["overview"]["keyNumbers"]
    extra = [
        {"label": "活动天数", "value": f"{plan['meta']['durationDays']} 天"},
        {"label": "预算上限", "value": "见预算页"},
    ]
    cards = items + extra
    n = len(cards)
    gap = Inches(0.3)
    cw = Emu(int((W - Inches(1.2) - gap * (n - 1)) / n))
    for i, c in enumerate(cards):
        left = Inches(0.6) + Emu(int((cw + gap) * i))
        rect(s, left, Inches(1.9), cw, Inches(2.0), BRAND_SOFT)
        rect(s, left, Inches(1.9), cw, Inches(0.08), BRAND)
        textbox(s, left + Inches(0.18), Inches(2.25), cw - Inches(0.36), Inches(0.5), c["label"], 11, False, MUTED)
        textbox(s, left + Inches(0.18), Inches(2.8), cw - Inches(0.36), Inches(0.8), c["value"], 20, True, INK)
    textbox(s, Inches(0.6), Inches(4.4), Inches(12.1), Inches(1.6),
            "预算按「明细测算 + 6% 应急备用金」两步计提；人均成本用于向学院说明这笔钱的性价比。"
            "风险项按 5×5 矩阵评分，高分项必须有责任人与缓释措施——这两条是本方案的评审底线。",
            12, False, MUTED, line_spacing=1.5)


def slide_schedule(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    sch = plan["schedule"]
    sub = ""
    if sch["window"]:
        sub = f"{sch['window']['start']}–{sch['window']['end']}　占用 {sch['utilization']}%（{sch['usedMinutes']} 分钟，含午休避让）"
    page_header(s, 4, "当日日程", sub)

    rows = []
    for r in sch["rows"][:11]:
        rows.append([f"{r['start']}–{r['end']}", r["title"], f"{r['minutes']}′", r["owner"], r["output"]])
    if not rows:
        textbox(s, Inches(0.6), Inches(1.8), Inches(12), Inches(0.6), "未提供日程", 14, False, MUTED)
        return
    cw = [Inches(1.6), Inches(4.6), Inches(0.95), Inches(2.1), Inches(3.4)]
    table(s, Inches(0.6), Inches(1.65), sum(cw, Emu(0)), cw,
          ["时间", "环节", "时长", "责任人", "交付物"], rows, row_h=Inches(0.42), font_size=11)


def slide_budget(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    b = plan["budget"]
    page_header(s, 5, "预算概览",
                f"明细 {b['subtotal']:.2f} 元 + 应急 {b['contingency']:.2f} 元（{round(b['contingencyRate'] * 100)}%）= 合计 {b['total']:.2f} 元")

    rows = [[c["category"], f"{c['amount']:.2f}", f"{c['ratio']}%"] for c in b["byCategory"]]
    cw = [Inches(2.6), Inches(2.4), Inches(1.8)]
    table(s, Inches(0.6), Inches(1.7), sum(cw, Emu(0)), cw, ["类别", "金额(元)", "占比"], rows,
          row_h=Inches(0.4), font_size=11)

    # 右侧：明细里金额最大的 5 项
    top = sorted(b["rows"], key=lambda r: -r["amount"])[:5]
    textbox(s, Inches(8.0), Inches(1.65), Inches(4.7), Inches(0.35), "金额最高的 5 项", 12, True, BRAND)
    y = 2.1
    for r in top:
        textbox(s, Inches(8.0), Inches(y), Inches(3.5), Inches(0.35), r["name"], 10.5, False, INK)
        textbox(s, Inches(11.3), Inches(y), Inches(1.4), Inches(0.35), f"¥{r['amount']:.2f}", 10.5, True, BRAND,
                align=PP_ALIGN.RIGHT)
        y += 0.42

    if b["warnings"]:
        rect(s, Inches(0.6), Inches(5.55), Inches(12.1), Inches(1.0), WARN_BG)
        textbox(s, Inches(0.8), Inches(5.7), Inches(11.7), Inches(0.8),
                "\n".join(f"· {w}" for w in b["warnings"][:2]), 10.5, False, WARN, line_spacing=1.35)


def slide_risk(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    r = plan["risk"]
    s0 = r["summary"]
    page_header(s, 6, "风险应对", f"共 {s0['total']} 条　|　高 {s0['high']} · 中 {s0['medium']} · 低 {s0['low']}")

    rows = []
    for row in r["rows"][:7]:
        m = row["mitigations"][0] if row["mitigations"] else "—"
        rows.append([row["levelLabel"], row["title"], f"{row['score']}", row["owner"], m])
    cw = [Inches(0.8), Inches(4.0), Inches(0.8), Inches(1.5), Inches(5.0)]
    tbl = table(s, Inches(0.6), Inches(1.7), sum(cw, Emu(0)), cw, ["等级", "风险", "分值", "责任人", "首要缓释措施"],
                rows, row_h=Inches(0.5), font_size=10)
    for i, row in enumerate(r["rows"][:7], start=1):
        cell = tbl.cell(i, 0)
        cell.fill.solid()
        cell.fill.fore_color.rgb = LEVEL_BG[row["level"]]
        for p in cell.text_frame.paragraphs:
            for run in p.runs:
                run.font.color.rgb = LEVEL_RGB[row["level"]]
                run.font.bold = True

    if r["warnings"]:
        textbox(s, Inches(0.6), Inches(6.1), Inches(12.1), Inches(0.8),
                "\n".join(f"! {w}" for w in r["warnings"]), 10.5, False, WARN, line_spacing=1.3)


def slide_promo(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    p = plan["promo"]
    page_header(s, 7, "宣传主文案", "可直接交付设计与公众号排版")
    rect(s, Inches(0.6), Inches(1.6), Inches(12.1), Inches(3.5), RGBColor(0xFF, 0xFD, 0xF7), LINE)
    textbox(s, Inches(0.95), Inches(1.8), Inches(11.4), Inches(0.7), p["headline"], 26, True, INK)
    textbox(s, Inches(0.95), Inches(2.55), Inches(11.4), Inches(0.4), p["subhead"], 13, False, MUTED)
    y = 3.05
    for hk in p["hooks"]:
        textbox(s, Inches(0.95), Inches(y), Inches(11.4), Inches(0.35), f"「{hk}」", 12.5, False,
                RGBColor(0x8A, 0x6D, 0x1F))
        y += 0.42
    textbox(s, Inches(0.95), Inches(4.55), Inches(11.4), Inches(0.4),
            f"{p['cta']}" + (f"　　{p['urgency']}" if p["urgency"] else ""), 14, True, BRAND)

    x = Inches(0.6)
    for tag in p["hashtags"]:
        w = Inches(0.2 + 0.155 * len(tag))
        rect(s, x, Inches(5.4), w, Inches(0.36), BRAND_SOFT)
        textbox(s, x, Inches(5.4), w, Inches(0.36), tag, 10.5, False, BRAND, align=PP_ALIGN.CENTER,
                anchor=MSO_ANCHOR.MIDDLE)
        x += w + Inches(0.16)

    textbox(s, Inches(0.6), Inches(6.15), Inches(12.1), Inches(0.4), p["footer"], 10.5, False, MUTED)


def slide_channels(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    page_header(s, 8, "渠道排期与执行清单", "宣传三渠道 + 从 T-14 到 T+1 的十个关键节点")
    rows = [[c["channel"], c["format"], c["publishAt"]] for c in plan["promo"]["channels"]]
    cw = [Inches(2.2), Inches(3.4), Inches(2.0)]
    table(s, Inches(0.6), Inches(1.7), sum(cw, Emu(0)), cw, ["渠道", "规格", "投放时间"], rows,
          row_h=Inches(0.4), font_size=10.5)

    textbox(s, Inches(0.6), Inches(3.6), Inches(7.6), Inches(0.35), "执行清单", 12, True, BRAND)
    rows2 = [[c["label"], c["date"][5:], c["title"], c["owner"]] for c in plan["checklist"]]
    cw2 = [Inches(0.75), Inches(0.95), Inches(4.1), Inches(1.6)]
    table(s, Inches(0.6), Inches(4.0), sum(cw2, Emu(0)), cw2, ["节点", "日期", "事项", "责任"], rows2,
          row_h=Inches(0.26), font_size=9)

    textbox(s, Inches(8.6), Inches(3.6), Inches(4.1), Inches(0.35), "三条硬约束", 12, True, BRAND)
    textbox(s, Inches(8.6), Inches(4.0), Inches(4.1), Inches(2.6),
            "1. 场地报备必须提前 14 天，晚于这个节点无法走校内审批\n"
            "2. 所有支出用对公转账或电子凭证，不留个人垫付\n"
            "3. 对外发布含人像的照片，需事先取得肖像使用同意", 10.5, False, MUTED, line_spacing=1.5)


def slide_end(prs, plan):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    rect(s, 0, 0, W, H, BRAND)
    textbox(s, Inches(0.9), Inches(2.2), Inches(11.5), Inches(0.5), "本方案由 5 个 Agent 协作产出", 14, False,
            RGBColor(0xD5, 0xE2, 0xFF))
    textbox(s, Inches(0.9), Inches(2.75), Inches(11.5), Inches(1.0),
            "统筹 · 策划 · 预算 · 风控 · 文案", 32, True, WHITE)
    textbox(s, Inches(0.9), Inches(3.95), Inches(11.5), Inches(1.2),
            "附件：预算表.xlsx（明细 + 占比图）、风险预案.xlsx（清单 + 5×5 矩阵）、策划方案.html（可直接打印）",
            13, False, RGBColor(0xE4, 0xEC, 0xFF))
    textbox(s, Inches(0.9), Inches(5.6), Inches(11.5), Inches(0.4), plan["meta"]["organizer"], 11, False,
            RGBColor(0xBF, 0xD3, 0xFF))


def main():
    if len(sys.argv) < 3:
        raise SystemExit("用法：py scripts/export_pptx_promo.py <plan.json> <输出目录>")
    plan_path, out_dir = sys.argv[1], sys.argv[2]
    plan = load(plan_path)

    prs = Presentation()
    prs.slide_width = W
    prs.slide_height = H

    slide_cover(prs, plan)
    slide_overview(prs, plan)
    slide_kpi(prs, plan)
    slide_schedule(prs, plan)
    slide_budget(prs, plan)
    slide_risk(prs, plan)
    slide_promo(prs, plan)
    slide_channels(prs, plan)
    slide_end(prs, plan)

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "宣传方案.pptx")
    prs.save(out)
    print(f"saved {out} ({len(prs.slides)} slides)")


if __name__ == "__main__":
    main()
