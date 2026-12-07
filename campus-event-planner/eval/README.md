# 模型评测集（W8 · TDD §2.5）

用于量化「所选 LLM 是否适配本抽取任务」，选型即验收。

## 目录约定

- 本目录放 **15 条 golden 需求**（W8.1），覆盖 6 类边界场景：
  错别字、口语化表达、缺字段、多天赛程、预算区间外、无场地信息。
- 每条需求配一份**期望 `esports.json` 关键字段**（name/date/venue/budgetCap/participants/competition 基本盘）。

## 四指标（合格线）

| 指标 | 定义 | 合格线 |
|---|---|---|
| JSON 通过率 | `_extract_json` 能否解析 | 100% |
| 必问字段准确率 | name/date/venue/budgetCap/participants 抽对比例 | ≥ 95% |
| 自推字段合理性 | budgetItems 城市级电竞科目、risks 四类、penalties 四类齐 | 人工抽检通过 |
| 幻觉率 | 编造输入里没有的硬字段（日期/金额）比例 | 0% |

## 运行

TODO(W8.2): `python extract.py --eval` 一键跑评测，产出四指标报告（W8.3）。
