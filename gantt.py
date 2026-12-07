#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成实施甘特图（资源约束：每人同一时刻只做一件事）

时长假设：L=1d / M=2d / H=3d（工作日），D1=2026-12-08（周二）。
输出：甘特图-实施计划.png
"""

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "Noto Sans CJK SC"]
plt.rcParams["axes.unicode_minus"] = False

# 车道（上→下）
LANES = ["基线", "A 引擎架构", "B 领域适配", "C LLM抽取", "D 知识库", "E 测试集成"]
LANE_COLOR = {
    "基线": "#B0BEC5",
    "A 引擎架构": "#4C72B0",
    "B 领域适配": "#55A868",
    "C LLM抽取": "#C44E52",
    "D 知识库": "#8172B2",
    "E 测试集成": "#CCB974",
}

# (车道, 编号, 标签, 起始工作日, 持续天数, 是否关键路径)
TASKS = [
    ("基线", "W1", "PRD+TDD+WBS", 0, 1, False),
    ("A 引擎架构", "W2.1", "schema", 1, 1, False),
    ("A 引擎架构", "W3.1", "validateInput", 2, 1, False),
    ("A 引擎架构", "W3.2", "三章渲染", 3, 2, False),
    ("A 引擎架构", "W5.1", "format.mjs", 5, 2, False),
    ("A 引擎架构", "W7.1", "引擎接线", 7, 1, False),
    ("A 引擎架构", "W5.3", "告警接入", 8, 1, False),
    ("B 领域适配", "W3.3", "promo", 2, 2, False),
    ("B 领域适配", "W3.5", "schedule多天", 4, 2, False),
    ("B 领域适配", "W3.4", "risk库", 6, 2, False),
    ("B 领域适配", "W3.6", "budget", 8, 1, False),
    ("C LLM抽取", "W6.2", "prompt", 5, 2, True),
    ("C LLM抽取", "W6.1", "extract.py", 7, 3, True),
    ("C LLM抽取", "W6.3", "兜底", 10, 1, False),
    ("D 知识库", "W4.1", "预算标准", 1, 2, True),
    ("D 知识库", "W4.2", "风险标准", 3, 2, True),
    ("D 知识库", "W2.2", "样例", 5, 1, False),
    ("D 知识库", "W2.3", "兜底模板", 6, 1, False),
    ("D 知识库", "W8.1", "golden", 7, 2, False),
    ("E 测试集成", "W5.2", "format测试", 7, 1, False),
    ("E 测试集成", "W7.3", "多天测试", 8, 1, False),
    ("E 测试集成", "W7.2", "run.sh", 10, 1, True),
    ("E 测试集成", "W9.1", "端到端", 11, 2, True),
    ("E 测试集成", "W9.2", "验收9条", 13, 1, True),
    ("E 测试集成", "W9.3", "打包", 14, 1, True),
    ("E 测试集成", "W8.2", "--eval", 15, 1, False),
    ("E 测试集成", "W8.3", "评测报告", 16, 1, False),
]

MILESTONES = [
    ("M1 引擎可跑", 8),
    ("M2 抽取打通", 10),
    ("M3 全链路贯通", 10),
    ("M4 评测通过", 16),
    ("M5 验收交付", 14),
]

lane_index = {name: i for i, name in enumerate(LANES)}
fig, ax = plt.subplots(figsize=(16, 6.6))

for lane, wid, label, start, dur, crit in TASKS:
    y = len(LANES) - 1 - lane_index[lane]
    color = LANE_COLOR[lane]
    ax.barh(
        y, dur, left=start, height=0.62, color=color,
        edgecolor="#C0272D" if crit else "#FFFFFF",
        linewidth=2.2 if crit else 0.8,
        zorder=3,
    )
    txt = f"{wid} {label}" if dur >= 2 else wid
    ax.text(
        start + dur / 2, y, txt, ha="center", va="center",
        fontsize=7.4, color="white", fontweight="bold" if crit else "normal", zorder=4,
    )

for name, day in MILESTONES:
    ax.axvline(day, color="#9AA4B2", linestyle="--", linewidth=1, zorder=2)
    ax.text(day + 0.08, len(LANES) - 0.35, name, rotation=90, fontsize=7.5, color="#5B6675", va="top")

ax.set_yticks(range(len(LANES)))
ax.set_yticklabels(LANES[::-1], fontsize=9.5)
ax.set_xlim(-0.6, 18.2)
ax.set_ylim(-0.6, len(LANES) - 0.4)
ax.set_xticks(range(0, 17))
ax.set_xticklabels([f"D{i}" for i in range(0, 17)], fontsize=8)
ax.set_xlabel("工作日（D1 = 2026-12-08 周二 · 跳过周末）", fontsize=9)
ax.set_title("电竞赛事资料产出智能体 · 实施甘特图（5 人 · 资源约束排程）", fontsize=12, fontweight="bold", pad=12)

ax.grid(axis="x", color="#E6EBF2", linewidth=0.7, zorder=0)
for s in ["top", "right", "left"]:
    ax.spines[s].set_visible(False)

legend = [
    Patch(facecolor="#4C72B0", label="A 引擎架构"),
    Patch(facecolor="#55A868", label="B 领域适配"),
    Patch(facecolor="#C44E52", label="C LLM 抽取"),
    Patch(facecolor="#8172B2", label="D 知识库"),
    Patch(facecolor="#CCB974", label="E 测试集成"),
    Patch(facecolor="#B0BEC5", label="基线"),
    Patch(facecolor="white", edgecolor="#C0272D", linewidth=2.2, label="关键路径（红框）"),
]
ax.legend(handles=legend, loc="lower right", fontsize=8, ncol=2, frameon=False)

fig.tight_layout()
fig.savefig("甘特图-实施计划.png", dpi=140, bbox_inches="tight")
print("saved 甘特图-实施计划.png")
