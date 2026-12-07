# WBS（工作分解结构）· 电竞赛事资料产出智能体

> 配套 PRD v3.1 · TDD v3.1 · 2026-12-07 · v1.0 · 状态：待评审

---

## 〇、分解原则

1. **交付物导向**——按"要产出什么"分解，不按"人/部门/技术栈"分解。
2. **100% 规则**——子项之和完全等于父项，不遗漏、不重叠。
3. **可验收粒度**——每个工作包必须同时具备「交付物 + 前置依赖 + 验收标准」，缺一即视为未定义完成。
4. **复用既有引擎**——`budget/risk/schedule/promo` 只做领域适配，不重写算术核心。

---

## 一、WBS 树（顶层）

```
电竞赛事资料产出智能体（一句话需求 → 4 份资料）
│
├─ W1 基线（需求与设计）················ 已完成
│
├─ W2 输入契约（M1）··················· 新增文件
│   ├─ W2.1 扩展字段 schema 定义
│   ├─ W2.2 examples/esports.json 样例
│   └─ W2.3 templates/default_esports.json 兜底模板
│
├─ W3 确定性引擎改造（M2）··············· 5 代码改动
│   ├─ W3.1 plan.mjs · validateInput 加 'esports' 枚举
│   ├─ W3.2 plan.mjs · assemblePlan/renderPlanHtml 加三章
│   ├─ W3.3 promo.mjs · EVENT_TYPES + TONE 电竞文案块
│   ├─ W3.4 risk.mjs · 电竞缓释库 + 关键词（P2）
│   ├─ W3.5 schedule.mjs · buildMultiDaySchedule（P3）
│   └─ W3.6 budget.mjs · CATEGORY_ORDER 加电竞科目（小）
│
├─ W4 知识库内容（M4）·················· 2 内容改动
│   ├─ W4.1 knowledge/预算标准.md 城市级电竞科目
│   └─ W4.2 knowledge/风险标准.md 电竞风险库
│
├─ W5 赛制校验器（M5）·················· 新增 + 接入
│   ├─ W5.1 lib/format.mjs 纯函数校验器
│   ├─ W5.2 test/format.test.mjs（约 20 条用例）
│   └─ W5.3 接入 run-planner.mjs，告警渲染进 plan.html
│
├─ W6 LLM 抽取层（M3）·················· 新增（P1 单次调用）
│   ├─ W6.1 extract.py 主脚本（三 provider 降级 + 禁用思考）
│   ├─ W6.2 三分类 prompt（必问/可填/自推 + 定位/招商成文）
│   └─ W6.3 兜底逻辑（无 key/全链路失败 → default_esports.json）
│
├─ W7 编排集成（M6）···················· 新增 + 接线
│   ├─ W7.1 run-planner.mjs 传 competition/sponsorship + 调 format.mjs + 多天 schedule
│   ├─ W7.2 run.sh 一键串联（extract.py → run-planner.mjs）
│   └─ W7.3 test/schedule-multiday.test.mjs（多天赛程用例）
│
├─ W8 模型评测（TDD §2.5）··············· 新增
│   ├─ W8.1 eval/ 15 条 golden 需求 + 期望字段
│   ├─ W8.2 extract.py --eval 评测入口
│   └─ W8.3 四指标报告（JSON 通过率/必问准确率/自推合理性/幻觉率）
│
└─ W9 验证与交付························ 验收 + 打包
    ├─ W9.1 端到端测试 + 七模块红线核对
    ├─ W9.2 第九章验收标准全过（9 条逐项）
    └─ W9.3 交付物打包（4 份资料 + run-log + 文档）
```

---

## 二、工作包字典

| 编号 | 工作包 | 交付物 | 前置依赖 | 验收标准 | 复杂度 |
|---|---|---|---|---|---|
| W1 | 基线 | PRD v3.1（待评审）+ TDD v3.1 | — | 文档齐备，决策锁定 | 已完成 |
| W2.1 | schema 定义 | `competition`/`sponsorship`/多天 `schedule.days[]` 字段定义 | W1 | 与 TDD §5.4 契约一致 | L |
| W2.2 | esports 样例 | `examples/esports.json` | W2.1 | 通过 `validateInput` | M |
| W2.3 | 兜底模板 | `templates/default_esports.json` | W2.1 | 字段齐全，可跑通全链路 | M |
| W3.1 | validateInput 扩展 | `plan.mjs` 加 `esports` 枚举 | W2.1 | 旧值仍通，105 条回归不破 | L |
| W3.2 | 三章渲染 | `plan.mjs` 加「赛制设计」「招商方案」「AI 应用」三章 | W2.1 | plan.html 出现三章 | M |
| W3.3 | promo 电竞块 | `promo.mjs` EVENT_TYPES+TONE | W2.1 | `type=esports` 不硬报错 | M |
| W3.4 | risk 电竞库 | `risk.mjs` MITIGATION_LIB+关键词（P2） | W4.2 | 设备/网络/代打/外挂/直播正确分类 | M |
| W3.5 | 多天赛程 | `schedule.mjs` buildMultiDaySchedule（P3） | W2.1 | 向后兼容单日，旧测试不破 | M |
| W3.6 | budget 科目 | `budget.mjs` CATEGORY_ORDER 电竞科目 | W4.1 | 电竞科目归类正确，无误报 | L |
| W4.1 | 预算标准 | `knowledge/预算标准.md` 城市级科目 | W1 | 科目/单价齐备，总额落 30–100 万 | M |
| W4.2 | 风险标准 | `knowledge/风险标准.md` 电竞风险 | W1 | 四类必备 + 电竞类缓释措施 | M |
| W5.1 | 校验器 | `lib/format.mjs` 纯函数 | W2.1 | 晋级/整除/BO/判罚四断言 | M |
| W5.2 | 校验测试 | `test/format.test.mjs` | W5.1 | 约 20 条用例全绿 | M |
| W5.3 | 告警接入 | `run-planner.mjs` + `plan.mjs` 告警渲染 | W5.1, W3.2, W7.1 | 错误赛制出现告警且不静默 | M |
| W6.1 | 抽取脚本 | `extract.py` | W2.1, W4 | 有 key 出结构化 JSON，三 provider 降级 | H |
| W6.2 | 三分类 prompt | `extract.py` SYSTEM 提示词 | W4 | 必问齐全、可填可选、自推合理 | H |
| W6.3 | 兜底逻辑 | `extract.py` is_available/兜底分支 | W2.3 | 无 key/断网仍出默认模板 | M |
| W7.1 | 引擎接线 | `run-planner.mjs` 传参+调 format+多天 | W3.1, W5.1, W3.5 | competition/sponsorship 传入引擎 | M |
| W7.2 | 一键串联 | `run.sh` | W6.1, W7.1 | 一条命令出 4 份资料 | L |
| W7.3 | 多天测试 | `test/schedule-multiday.test.mjs` | W3.5 | 多天用例全绿 | M |
| W8.1 | golden 集 | `eval/` 15 条需求 + 期望字段 | W2.1 | 覆盖 6 类边界场景 | M |
| W8.2 | 评测入口 | `extract.py --eval` | W6.1, W8.1 | 一键跑评测 | M |
| W8.3 | 评测报告 | 四指标报告 | W8.2 | 达 TDD §2.5 合格线 | M |
| W9.1 | 端到端测试 | 全链路运行记录 | W7.2, W5.3 | 4 份资料无缺项无报错 | H |
| W9.2 | 验收核对 | 第九章 9 条逐项核对表 | W9.1 | 9 条全过 | M |
| W9.3 | 交付打包 | 最终交付物 + 文档 | W9.2 | 交付物齐全可交付 | L |

---

## 三、依赖关系与关键路径

**依赖网络（核心链路）**

```
W1（基线，已完成）
 │
 ├─→ W2.1（schema）────────────────┬─→ W3.1~W3.6（引擎改造）
 │                                  │      ├─→ W7.1（引擎接线）
 ├─→ W4.1/4.2（知识库）             │      │
 │        │                          │      ▼
 │        └─→ W3.4/3.6、W6.2        ├─→ W5.1（校验器）→ W5.2 → W5.3
 │                                  │                        │
 └─→ W2.2/2.3（样例/兜底）          └────────────────────────┤
                                                            ▼
 W6.1（抽取脚本）→ W8.2（评测）→ W8.3          W7.2（run.sh）→ W9.1 → W9.2 → W9.3
```

**关键路径**（最长无缓冲依赖链）：

> W1 → W2.1 → W3.2（三章渲染）→ W5.3（告警接入）→ W7.2（run.sh）→ W9.1（端到端）→ W9.2 → W9.3

**可并行支线**（不占关键路径）：
- W6 LLM 抽取层 + W8 模型评测：与引擎改造并行，汇合于 W7.2
- W4 知识库内容：与 schema 并行，供 W3.4/3.6 与 W6.2 使用

---

## 四、里程碑

| 里程碑 | 触发条件 | 标志交付物 |
|---|---|---|
| **M1 引擎可跑** | W2 + W3 + W5 完成 | `esports.json` → plan.html 出「赛制/招商」两章，赛制告警生效 |
| **M2 抽取打通** | W6 完成 | `extract.py` 一句需求 → 结构化 esports.json |
| **M3 全链路贯通** | W7 完成 | `run.sh` 一条命令出 4 份资料 |
| **M4 模型评测通过** | W8 完成 | 四指标达合格线 |
| **M5 验收交付** | W9 完成 | 第九章 9 条全过，交付物打包 |

---

## 五、与 PRD 任务拆解的对应关系

| 本 WBS | PRD §十 | 说明 |
|---|---|---|
| W2 | M1 输入契约 | 一致 |
| W3 | M2 引擎改造 | 细分为 6 个工作包（对应 5 代码 + 1 小改） |
| W6 | M3 LLM 抽取层 | 补 W6.3 兜底为独立工作包 |
| W4 | M4 预算科目 | 拆为预算/风险两份知识库 |
| W5 | M5 赛制校验器 | 一致，拆 3 个包（实现/测试/接入） |
| W7 | M6 编排与验证 | 编排归 W7，验证归 W9 |
| W8 | — | TDD §2.5 模型评测，PRD 未单列，此处补上 |
