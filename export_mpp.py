#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成 MS Project XML（可被 MS Project 直接打开/导入）

产出：电竞赛事资料产出智能体-项目.xml
含：WBS 层级（W1~W9 + 里程碑）、26 个工作包、工期、前后置依赖、5 人资源分配。

说明：.mpp 是微软专有二进制，开源无法直接生成；XML 是官方交换格式，等价可用。
"""

import xml.etree.ElementTree as ET
from datetime import date, timedelta

# ── 工作日 → 日期（D1 = 2026-12-08 周二，跳过周末）──
_WD = {0: date(2026, 12, 7)}
_idx, _cur = 1, date(2026, 12, 8)
while _idx <= 16:
    _WD[_idx] = _cur
    _idx += 1
    _cur += timedelta(days=1)
    while _cur.weekday() >= 5:
        _cur += timedelta(days=1)


def wd(d):
    return _WD[d]


def iso(dt):
    return dt.strftime("%Y-%m-%dT08:00:00")


def dur_hours(days):
    return f"PT{days * 8}H"


# ── 资源（5 人）──
RESOURCES = [
    ("A", "A 引擎架构"),
    ("B", "B 领域适配"),
    ("C", "C LLM 抽取"),
    ("D", "D 知识库"),
    ("E", "E 测试集成"),
]

# ── 叶子任务：(wid, 名称, 负责人, 起始工作日, 工期天数, 是否里程碑) ──
LEAVES = {
    "W1":   ("基线定稿", None, 0, 0, True),
    "W2.1": ("schema 定义", "A", 1, 1, False),
    "W2.2": ("esports 样例", "D", 5, 1, False),
    "W2.3": ("兜底模板", "D", 6, 1, False),
    "W3.1": ("validateInput 扩展", "A", 2, 1, False),
    "W3.2": ("三章渲染", "A", 3, 2, False),
    "W3.3": ("promo 电竞块", "B", 2, 2, False),
    "W3.4": ("risk 电竞库", "B", 6, 2, False),
    "W3.5": ("schedule 多天", "B", 4, 2, False),
    "W3.6": ("budget 科目", "B", 8, 1, False),
    "W4.1": ("预算标准", "D", 1, 2, False),
    "W4.2": ("风险标准", "D", 3, 2, False),
    "W5.1": ("format.mjs", "A", 5, 2, False),
    "W5.2": ("format 测试", "E", 7, 1, False),
    "W5.3": ("告警接入", "A", 8, 1, False),
    "W6.2": ("三分类 prompt", "C", 5, 2, False),
    "W6.1": ("extract.py", "C", 7, 3, False),
    "W6.3": ("兜底逻辑", "C", 10, 1, False),
    "W7.1": ("引擎接线", "A", 7, 1, False),
    "W7.3": ("多天测试", "E", 8, 1, False),
    "W7.2": ("run.sh", "E", 10, 1, False),
    "W8.1": ("golden 集", "D", 7, 2, False),
    "W8.2": ("--eval 入口", "E", 15, 1, False),
    "W8.3": ("评测报告", "E", 16, 1, False),
    "W9.1": ("端到端测试", "E", 11, 2, False),
    "W9.2": ("验收核对", "E", 13, 1, False),
    "W9.3": ("交付打包", "E", 14, 1, False),
}

# ── WBS 层级：(summary 编号, 名称, [子任务 wid]) ──
GROUPS = [
    ("W1", "基线（需求与设计）", ["W1"]),
    ("W2", "输入契约", ["W2.1", "W2.2", "W2.3"]),
    ("W3", "确定性引擎改造", ["W3.1", "W3.2", "W3.3", "W3.4", "W3.5", "W3.6"]),
    ("W4", "知识库内容", ["W4.1", "W4.2"]),
    ("W5", "赛制校验器", ["W5.1", "W5.2", "W5.3"]),
    ("W6", "LLM 抽取层", ["W6.1", "W6.2", "W6.3"]),
    ("W7", "编排集成", ["W7.1", "W7.2", "W7.3"]),
    ("W8", "模型评测", ["W8.1", "W8.2", "W8.3"]),
    ("W9", "验证与交付", ["W9.1", "W9.2", "W9.3"]),
]

MILESTONES = [
    ("M1", "引擎可跑", 8),
    ("M2", "抽取打通", 10),
    ("M3", "全链路贯通", 10),
    ("M4", "评测通过", 16),
    ("M5", "验收交付", 14),
]

# ── 依赖：(后置 wid, 前置 wid) ──
PREDECESSORS = [
    ("W3.1", "W2.1"), ("W3.2", "W2.1"), ("W3.3", "W2.1"), ("W3.5", "W2.1"),
    ("W2.2", "W2.1"), ("W2.3", "W2.1"), ("W8.1", "W2.1"),
    ("W3.6", "W4.1"), ("W6.2", "W4.1"), ("W6.2", "W4.2"), ("W3.4", "W4.2"),
    ("W7.1", "W3.1"), ("W7.1", "W3.5"), ("W5.2", "W5.1"),
    ("W5.3", "W3.2"), ("W5.3", "W5.1"), ("W7.1", "W5.1"),
    ("W7.3", "W3.5"), ("W6.1", "W6.2"), ("W6.3", "W2.3"), ("W6.3", "W6.1"),
    ("W7.2", "W6.1"), ("W7.2", "W7.1"), ("W8.2", "W6.1"), ("W8.2", "W8.1"),
    ("W8.3", "W8.2"), ("W5.3", "W7.1"),
    ("W9.1", "W7.2"), ("W9.1", "W5.3"), ("W9.2", "W9.1"), ("W9.3", "W9.2"),
]


def build():
    ns = "http://schemas.microsoft.com/project"
    ET.register_namespace("", ns)
    proj = ET.Element(f"{{{ns}}}Project")

    ET.SubElement(proj, "SaveVersion").text = "12"
    ET.SubElement(proj, "Name").text = "电竞赛事资料产出智能体"
    ET.SubElement(proj, "Title").text = "电竞赛事资料产出智能体 · 实施计划"
    ET.SubElement(proj, "StartDate").text = iso(wd(1))
    ET.SubElement(proj, "ScheduleFromStart").text = "1"

    # 预分配 UID（两遍：先给所有任务定 UID，再写依赖，避免前置任务排在后置组）
    ordered = []  # (key, name, level, summary, milestone, start_d, dur_d)
    ordered.append(("ROOT", "电竞赛事资料产出智能体", 1, True, False, 0, 16))
    for gid, gname, children in GROUPS:
        ordered.append((gid, f"{gid} {gname}", 2, True, False, 0, 0))
        for c in children:
            name, owner, sd, dur, ms = LEAVES[c]
            ordered.append((c, f"{c} {name}", 3, False, ms, sd, dur))
    ordered.append(("MS", "里程碑", 2, True, False, 0, 0))
    for mid, mname, mday in MILESTONES:
        ordered.append((mid, f"{mid} {mname}", 3, False, True, mday, 0))

    uid_map = {key: i for i, (key, *_rest) in enumerate(ordered, start=1)}

    tasks = ET.SubElement(proj, "Tasks")

    def add_task(uid, name, level, summary, milestone, start_d, dur_d, preds):
        t = ET.SubElement(tasks, "Task")
        ET.SubElement(t, "UID").text = str(uid)
        ET.SubElement(t, "ID").text = str(uid)
        ET.SubElement(t, "Name").text = name
        ET.SubElement(t, "Type").text = "1"
        ET.SubElement(t, "IsNull").text = "0"
        ET.SubElement(t, "CreateDate").text = iso(wd(1))
        ET.SubElement(t, "WBS").text = name
        ET.SubElement(t, "OutlineLevel").text = str(level)
        ET.SubElement(t, "Priority").text = "500"
        ET.SubElement(t, "Manual").text = "0"
        ET.SubElement(t, "Summary").text = "1" if summary else "0"
        ET.SubElement(t, "Milestone").text = "1" if milestone else "0"
        ET.SubElement(t, "Start").text = iso(wd(start_d))
        ET.SubElement(t, "Finish").text = iso(wd(start_d + max(dur_d - 1, 0)))
        ET.SubElement(t, "Duration").text = dur_hours(max(dur_d, 0))
        ET.SubElement(t, "DurationFormat").text = "7"
        for p in preds:
            pl = ET.SubElement(t, "PredecessorLink")
            ET.SubElement(pl, "PredecessorUID").text = str(uid_map[p])
            ET.SubElement(pl, "Type").text = "1"
            ET.SubElement(pl, "CrossProject").text = "0"
            ET.SubElement(pl, "LinkLag").text = "0"
        return t

    for key, name, level, summary, milestone, start_d, dur_d in ordered:
        preds = [p for (s, p) in PREDECESSORS if s == key]
        add_task(uid_map[key], name, level, summary, milestone, start_d, dur_d, preds)

    # 资源
    res = ET.SubElement(proj, "Resources")
    res_uid = {}
    rid = 1
    for code, name in RESOURCES:
        r = ET.SubElement(res, "Resource")
        ET.SubElement(r, "UID").text = str(rid)
        ET.SubElement(r, "ID").text = str(rid)
        ET.SubElement(r, "Name").text = name
        ET.SubElement(r, "Type").text = "1"
        ET.SubElement(r, "IsNull").text = "0"
        ET.SubElement(r, "Initials").text = code
        ET.SubElement(r, "MaxUnits").text = "1"
        ET.SubElement(r, "StandardRate").text = "0"
        ET.SubElement(r, "Group").text = "项目组"
        res_uid[code] = rid
        rid += 1

    # 分配
    asg = ET.SubElement(proj, "Assignments")
    aid = 1
    for wid, (name, owner, sd, dur, ms) in LEAVES.items():
        if owner is None or ms:
            continue
        a = ET.SubElement(asg, "Assignment")
        ET.SubElement(a, "UID").text = str(aid)
        ET.SubElement(a, "TaskUID").text = str(uid_map[wid])
        ET.SubElement(a, "ResourceUID").text = str(res_uid[owner])
        ET.SubElement(a, "Start").text = iso(wd(sd))
        ET.SubElement(a, "Finish").text = iso(wd(sd + dur - 1))
        ET.SubElement(a, "Work").text = dur_hours(dur)
        ET.SubElement(a, "Units").text = "1"
        aid += 1

    tree = ET.ElementTree(proj)
    ET.indent(tree, space="  ")
    out = "电竞赛事资料产出智能体-项目.xml"
    tree.write(out, encoding="utf-8", xml_declaration=True)
    print(f"saved {out}（{len(LEAVES)} 叶子 + {len(MILESTONES)} 里程碑 + {len(RESOURCES)} 资源）")


if __name__ == "__main__":
    build()
