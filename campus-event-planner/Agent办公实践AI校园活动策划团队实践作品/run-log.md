# 执行日志 · 计算机学院 2026 级篮球迎新杯

生成时间：2026-11-04T17:38:46.384Z

生成方式：`node scripts/run-planner.mjs --input <活动输入.json> --out output`

## Agent 调度轨迹

| # | Agent | 职责 | 任务 | 依赖 | 状态 | 耗时(ms) | 产出 |
|---|---|---|---|---|---|---|---|
| 1 | Leader | 统筹 | 拆解活动需求，形成下发各 Agent 的任务单 | — | ok | 0.1 | — |
| 2 | Budget | 预算 | 按明细测算预算、计提应急金、校验上限 | Leader | ok | 2 | 预算明细表 |
| 2 | Risk | 风控 | 5×5 矩阵评估风险并匹配缓释措施 | Leader | ok | 1.7 | 风险清单、风险矩阵 |
| 2 | Promo | 文案 | 生成宣传主视觉文案与渠道排期 | Leader | ok | 1.5 | 宣传文案、渠道排期 |
| 2 | OpsLog | 流程 | 编排当日日程，自动避让午休 | Leader | ok | 0.3 | 当日日程表 |
| 6 | Leader | 统筹 | 汇总四个 Agent 产出，生成策划方案与 HTML | Budget、Risk、Promo、OpsLog | ok | 2.1 | plan.html |
| 7 | Exporter | 导出 | 导出 预算表.xlsx | Budget | ok | 580.1 | 预算表.xlsx |
| 8 | Exporter | 导出 | 导出 风险预案.xlsx | Risk | ok | 553.5 | 风险预案.xlsx |
| 9 | Exporter | 导出 | 导出 宣传方案.pptx | Promo | ok | 489 | 宣传方案.pptx |

## 汇总告警

- 「器材」占比 45%，超过 35% 的经验上限，建议压缩或分期采购

## 产出物

- `plan.html` —— 完整策划方案（单文件，可直接打印）
- `plan.json` —— 结构化方案数据
- `预算表.xlsx` —— 预算明细 + 类别占比图
- `风险预案.xlsx` —— 风险清单 + 5×5 矩阵
- `宣传方案.pptx` —— 宣传文案与投放排期
- `run-log.json` / `run-log.md` —— 本文件
