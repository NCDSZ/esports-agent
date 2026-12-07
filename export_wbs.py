#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""导出 WBS 工作分解结构 Excel

用法：python export_wbs.py [输出路径]

生成三张表：
  1. 工作包字典 —— 26 个工作包（编号/工作包/交付物/前置依赖/验收标准/复杂度），复杂度着色
  2. 里程碑 —— 5 个里程碑（触发条件/标志交付物）
  3. 依赖与对应 —— PRD 任务拆解对应关系 + 关键路径/并行支线
"""

import os
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HEADER_FILL = PatternFill("solid", fgColor="1F2733")
THIN = Side(style="thin", color="D6DEEA")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

# 复杂度着色：已完成=灰 / L=绿 / M=琥珀 / H=红
CX_FILL = {
    "已完成": PatternFill("solid", fgColor="E3E8F0"),
    "L": PatternFill("solid", fgColor="D8F0E3"),
    "M": PatternFill("solid", fgColor="FDEBC8"),
    "H": PatternFill("solid", fgColor="FBDDDD"),
}
CX_FONT = {"已完成": "5B6675", "L": "116B45", "M": "9A5B00", "H": "C0272D"}

# ── 工作包字典（26 项，与 WBS-电竞资料产出智能体.md §二 一致）──
WORK_PACKAGES = [
    ("W1",    "基线",             "PRD v3.0（通过）+ TDD v3.0",                  "—",                    "文档齐备，决策锁定",                            "已完成"),
    ("W2.1",  "schema 定义",       "competition/sponsorship/多天 schedule.days[] 字段定义", "W1",            "与 TDD §5.4 契约一致",                          "L"),
    ("W2.2",  "esports 样例",      "examples/esports.json",                       "W2.1",                  "通过 validateInput",                            "M"),
    ("W2.3",  "兜底模板",          "templates/default_esports.json",              "W2.1",                  "字段齐全，可跑通全链路",                        "M"),
    ("W3.1",  "validateInput 扩展","plan.mjs 加 esports 枚举",                    "W2.1",                  "旧值仍通，105 条回归不破",                      "L"),
    ("W3.2",  "三章渲染",          "plan.mjs 加「赛制设计」「招商方案」「AI 应用」三章", "W2.1",             "plan.html 出现三章",                            "M"),
    ("W3.3",  "promo 电竞块",      "promo.mjs EVENT_TYPES+TONE",                  "W2.1",                  "type=esports 不硬报错",                         "M"),
    ("W3.4",  "risk 电竞库",       "risk.mjs MITIGATION_LIB+关键词（P2）",        "W4.2",                  "设备/网络/代打/外挂/直播正确分类",              "M"),
    ("W3.5",  "多天赛程",          "schedule.mjs buildMultiDaySchedule（P3）",    "W2.1",                  "向后兼容单日，旧测试不破",                      "M"),
    ("W3.6",  "budget 科目",       "budget.mjs CATEGORY_ORDER 电竞科目",          "W4.1",                  "电竞科目归类正确，无误报",                      "L"),
    ("W4.1",  "预算标准",          "knowledge/预算标准.md 城市级科目",            "W1",                    "科目/单价齐备，总额落 30–100 万",               "M"),
    ("W4.2",  "风险标准",          "knowledge/风险标准.md 电竞风险",              "W1",                    "四类必备 + 电竞类缓释措施",                     "M"),
    ("W5.1",  "校验器",            "lib/format.mjs 纯函数",                       "W2.1",                  "晋级/整除/BO/判罚四断言",                       "M"),
    ("W5.2",  "校验测试",          "test/format.test.mjs",                        "W5.1",                  "约 20 条用例全绿",                              "M"),
    ("W5.3",  "告警接入",          "run-planner.mjs + plan.mjs 告警渲染",         "W5.1, W3.2, W7.1",      "错误赛制出现告警且不静默",                      "M"),
    ("W6.1",  "抽取脚本",          "extract.py",                                  "W2.1, W4",              "有 key 出结构化 JSON，三 provider 降级",        "H"),
    ("W6.2",  "三分类 prompt",     "extract.py SYSTEM 提示词",                    "W4",                    "必问齐全、可填可选、自推合理",                  "H"),
    ("W6.3",  "兜底逻辑",          "extract.py is_available/兜底分支",            "W2.3",                  "无 key/断网仍出默认模板",                       "M"),
    ("W7.1",  "引擎接线",          "run-planner.mjs 传参+调 format+多天",         "W3.1, W5.1, W3.5",      "competition/sponsorship 传入引擎",              "M"),
    ("W7.2",  "一键串联",          "run.sh",                                      "W6.1, W7.1",            "一条命令出 4 份资料",                           "L"),
    ("W7.3",  "多天测试",          "test/schedule-multiday.test.mjs",             "W3.5",                  "多天用例全绿",                                  "M"),
    ("W8.1",  "golden 集",         "eval/ 15 条需求 + 期望字段",                  "W2.1",                  "覆盖 6 类边界场景",                             "M"),
    ("W8.2",  "评测入口",          "extract.py --eval",                           "W6.1, W8.1",            "一键跑评测",                                    "M"),
    ("W8.3",  "评测报告",          "四指标报告",                                  "W8.2",                  "达 TDD §2.5 合格线",                            "M"),
    ("W9.1",  "端到端测试",        "全链路运行记录",                              "W7.2, W5.3",            "4 份资料无缺项无报错",                          "H"),
    ("W9.2",  "验收核对",          "第九章 9 条逐项核对表",                       "W9.1",                  "9 条全过",                                      "M"),
    ("W9.3",  "交付打包",          "最终交付物 + 文档",                           "W9.2",                  "交付物齐全可交付",                              "L"),
]

MILESTONES = [
    ("M1 引擎可跑",    "W2 + W3 + W5 完成", "esports.json → plan.html 出「赛制/招商」两章，赛制告警生效"),
    ("M2 抽取打通",    "W6 完成",            "extract.py 一句需求 → 结构化 esports.json"),
    ("M3 全链路贯通",  "W7 完成",            "run.sh 一条命令出 4 份资料"),
    ("M4 模型评测通过","W8 完成",            "四指标达合格线"),
    ("M5 验收交付",    "W9 完成",            "第九章 9 条全过，交付物打包"),
]

# ── 5 人角色分配 ──
ROLES = [
    ("A", "引擎架构",      "Node.js，熟 campus 引擎", "关键路径主责"),
    ("B", "引擎领域适配",  "Node.js",                  "promo/risk/schedule/budget 适配"),
    ("C", "LLM 抽取",      "Python + OpenAI SDK",      "技术最难，独立支线"),
    ("D", "知识库内容",    "中文内容/领域知识",        "预算/风险标准 + 样例 + golden"),
    ("E", "测试集成",      "QA/DevOps/Node",           "测试 + 编排 + 验收收官"),
]

# 编号 → 负责人（W1 基线不分配）
OWNERS = {
    "W2.1": "A", "W2.2": "D", "W2.3": "D",
    "W3.1": "A", "W3.2": "A", "W3.3": "B", "W3.4": "B", "W3.5": "B", "W3.6": "B",
    "W4.1": "D", "W4.2": "D",
    "W5.1": "A", "W5.2": "E", "W5.3": "A",
    "W6.1": "C", "W6.2": "C", "W6.3": "C",
    "W7.1": "A", "W7.2": "E", "W7.3": "E",
    "W8.1": "D", "W8.2": "E", "W8.3": "E",
    "W9.1": "E", "W9.2": "E", "W9.3": "E",
}

# 关键路径上的工作包（★ 标记）
CRITICAL = {"W2.1", "W3.1", "W3.2", "W5.1", "W5.3", "W7.1", "W7.2", "W9.1", "W9.2", "W9.3"}

# PRD 对应关系
PRD_MAP = [
    ("W2", "M1 输入契约",   "一致"),
    ("W3", "M2 引擎改造",   "细分为 6 个工作包（对应 5 代码 + 1 小改）"),
    ("W6", "M3 LLM 抽取层", "补 W6.3 兜底为独立工作包"),
    ("W4", "M4 预算科目",   "拆为预算/风险两份知识库"),
    ("W5", "M5 赛制校验器", "一致，拆 3 个包（实现/测试/接入）"),
    ("W7", "M6 编排与验证", "编排归 W7，验证归 W9"),
    ("W8", "—",             "TDD §2.5 模型评测，PRD 未单列，此处补上"),
]


def style_header(ws, row, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HEADER_FILL
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
    ws.row_dimensions[row].height = 22


def build_dictionary(wb):
    ws = wb.active
    ws.title = "工作包字典"

    ws.merge_cells("A1:F1")
    ws["A1"] = "电竞赛事资料产出智能体 · WBS 工作包字典"
    ws["A1"].font = Font(size=14, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    ws.merge_cells("A2:F2")
    ws["A2"] = "共 26 个工作包　|　复杂度：H 高 · M 中 · L 低 · 已完成（基线）"
    ws["A2"].font = Font(size=10, color="6B7789")
    ws["A2"].alignment = Alignment(horizontal="center")

    headers = ["编号", "工作包", "交付物", "前置依赖", "验收标准", "复杂度"]
    hrow = 4
    for i, h in enumerate(headers, start=1):
        ws.cell(row=hrow, column=i, value=h)
    style_header(ws, hrow, len(headers))

    r = hrow + 1
    for wid, name, deliverable, dep, accept, cx in WORK_PACKAGES:
        ws.cell(row=r, column=1, value=wid).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=2, value=name).alignment = Alignment(vertical="center")
        ws.cell(row=r, column=3, value=deliverable).alignment = Alignment(wrap_text=True, vertical="center")
        ws.cell(row=r, column=4, value=dep).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=5, value=accept).alignment = Alignment(wrap_text=True, vertical="center")
        cxc = ws.cell(row=r, column=6, value=cx)
        cxc.alignment = Alignment(horizontal="center", vertical="center")
        cxc.fill = CX_FILL[cx]
        cxc.font = Font(bold=True, color=CX_FONT[cx])
        for c in range(1, 7):
            ws.cell(row=r, column=c).border = BORDER
        ws.row_dimensions[r].height = 34
        r += 1

    for i, w in enumerate([8, 16, 46, 16, 30, 9], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = f"A{hrow + 1}"
    return ws


def build_milestones(wb):
    ws = wb.create_sheet("里程碑")

    ws.merge_cells("A1:C1")
    ws["A1"] = "里程碑"
    ws["A1"].font = Font(size=14, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    headers = ["里程碑", "触发条件", "标志交付物"]
    hrow = 3
    for i, h in enumerate(headers, start=1):
        ws.cell(row=hrow, column=i, value=h)
    style_header(ws, hrow, len(headers))

    r = hrow + 1
    for name, cond, deliverable in MILESTONES:
        c = ws.cell(row=r, column=1, value=name)
        c.font = Font(bold=True)
        c.alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=2, value=cond).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=3, value=deliverable).alignment = Alignment(wrap_text=True, vertical="center")
        for col in range(1, 4):
            ws.cell(row=r, column=col).border = BORDER
        ws.row_dimensions[r].height = 30
        r += 1

    for i, w in enumerate([16, 20, 60], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = f"A{hrow + 1}"
    return ws


def build_dependency(wb):
    ws = wb.create_sheet("依赖与对应")

    ws.merge_cells("A1:C1")
    ws["A1"] = "WBS 与 PRD 任务拆解的对应关系"
    ws["A1"].font = Font(size=13, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 26

    headers = ["WBS", "PRD §十", "说明"]
    hrow = 3
    for i, h in enumerate(headers, start=1):
        ws.cell(row=hrow, column=i, value=h)
    style_header(ws, hrow, len(headers))

    r = hrow + 1
    for wbs, prd, note in PRD_MAP:
        ws.cell(row=r, column=1, value=wbs).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=2, value=prd).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=3, value=note).alignment = Alignment(wrap_text=True, vertical="center")
        for col in range(1, 4):
            ws.cell(row=r, column=col).border = BORDER
        ws.row_dimensions[r].height = 26
        r += 1

    r += 1
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=3)
    c = ws.cell(row=r, column=1, value="关键路径与并行支线")
    c.font = Font(size=13, bold=True)
    c.alignment = Alignment(horizontal="center", vertical="center")
    r += 1

    rows = [
        ("关键路径", "W1 → W2.1 → W3.2 → W5.3 → W7.2 → W9.1 → W9.2 → W9.3"),
        ("并行支线 1", "W6 LLM 抽取层 + W8 模型评测：与引擎改造并行，汇合于 W7.2"),
        ("并行支线 2", "W4 知识库内容：与 schema 并行，供 W3.4/3.6 与 W6.2 使用"),
    ]
    for label, desc in rows:
        lab = ws.cell(row=r, column=1, value=label)
        lab.font = Font(bold=True, color="1F2733")
        lab.alignment = Alignment(horizontal="center", vertical="center")
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
        ws.cell(row=r, column=2, value=desc).alignment = Alignment(wrap_text=True, vertical="center")
        for col in range(1, 4):
            ws.cell(row=r, column=col).border = BORDER
        ws.row_dimensions[r].height = 30
        r += 1

    for i, w in enumerate([14, 22, 60], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    return ws


def build_personnel(wb):
    ws = wb.create_sheet("人员任务清单")

    ws.merge_cells("A1:G1")
    ws["A1"] = "5 人任务清单（按角色分配）"
    ws["A1"].font = Font(size=14, bold=True)
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    # ── 角色负载摘要 ──
    ws.merge_cells("A2:G2")
    ws["A2"] = "角色与负载"
    ws["A2"].font = Font(size=11, bold=True, color="1F2733")
    ws["A2"].alignment = Alignment(horizontal="center")

    sum_headers = ["角色", "技能要求", "包数", "定位"]
    r = 3
    for i, h in enumerate(sum_headers, start=1):
        ws.cell(row=r, column=i, value=h)
    style_header(ws, r, len(sum_headers))
    r += 1
    for code, name, skill, role_type in ROLES:
        n = sum(1 for wid, *_ in WORK_PACKAGES if OWNERS.get(wid) == code)
        ws.cell(row=r, column=1, value=f"{code} · {name}").alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=2, value=skill).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=3, value=n).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=r, column=4, value=role_type).alignment = Alignment(wrap_text=True, vertical="center")
        for col in range(1, 5):
            ws.cell(row=r, column=col).border = BORDER
        ws.row_dimensions[r].height = 24
        r += 1

    # ── 分人任务明细 ──
    r += 1
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
    ws.cell(row=r, column=1, value="任务明细（★ = 关键路径）").font = Font(size=11, bold=True, color="1F2733")
    r += 1

    task_headers = ["角色", "编号", "工作包", "交付物", "前置依赖", "复杂度", "关键路径"]
    for i, h in enumerate(task_headers, start=1):
        ws.cell(row=r, column=i, value=h)
    style_header(ws, r, len(task_headers))
    r += 1

    # 按 A→E 顺序，角色内按编号排序
    def pkg_key(wid):
        parts = wid[1:].split(".")
        return tuple(int(x) for x in parts)

    for code, name, _, _ in ROLES:
        owned = [(wid, nm, dv, dp, ac, cx) for wid, nm, dv, dp, ac, cx in WORK_PACKAGES if OWNERS.get(wid) == code]
        owned.sort(key=lambda t: pkg_key(t[0]))
        for wid, nm, dv, dp, ac, cx in owned:
            ws.cell(row=r, column=1, value=f"{code} {name}").alignment = Alignment(horizontal="center", vertical="center")
            ws.cell(row=r, column=2, value=wid).alignment = Alignment(horizontal="center", vertical="center")
            ws.cell(row=r, column=3, value=nm).alignment = Alignment(vertical="center")
            ws.cell(row=r, column=4, value=dv).alignment = Alignment(wrap_text=True, vertical="center")
            ws.cell(row=r, column=5, value=dp).alignment = Alignment(horizontal="center", vertical="center")
            cxc = ws.cell(row=r, column=6, value=cx)
            cxc.alignment = Alignment(horizontal="center", vertical="center")
            cxc.fill = CX_FILL[cx]
            cxc.font = Font(bold=True, color=CX_FONT[cx])
            crit = ws.cell(row=r, column=7, value="★" if wid in CRITICAL else "")
            crit.alignment = Alignment(horizontal="center", vertical="center")
            crit.font = Font(bold=True, color="C0272D")
            for col in range(1, 8):
                ws.cell(row=r, column=col).border = BORDER
            ws.row_dimensions[r].height = 30
            r += 1

    for i, w in enumerate([16, 9, 16, 40, 16, 9, 9], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    return ws


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "WBS-电竞资料产出智能体.xlsx"
    )
    wb = Workbook()
    build_dictionary(wb)
    build_milestones(wb)
    build_dependency(wb)
    build_personnel(wb)

    out_dir = os.path.dirname(out)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    wb.save(out)
    print(f"saved {out} (26 个工作包, 5 里程碑, 4 张表)")


if __name__ == "__main__":
    main()
