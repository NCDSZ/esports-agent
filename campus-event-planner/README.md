# AI 校园活动策划团队（多 Agent 协作）

一条活动需求进去，四份可交付物料出来——HTML 策划方案、预算 Excel、风险预案 Excel、宣传 PPTX。

对应赛题：**ICT 大赛实践赛道 1.13「AI 校园活动策划团队多Agent实践」**。

```
输入：帮我策划计算机学院2026级篮球迎新杯活动
        ↓  Leader 拆解 → 四 Agent 并行 → Leader 汇总
输出：plan.html · 预算表.xlsx · 风险预案.xlsx · 宣传方案.pptx · run-log.md
```

## 一、为什么不是"一个大模型写完全部"

单模型一次性生成的策划书有三个通病：金额算错、风险拍脑袋、文案空洞。这个项目把任务拆成**可验证的规则**和**需要判断的表述**两类，前者用代码算，后者用模板+知识库写：

| 环节 | 谁做 | 为什么 |
|---|---|---|
| 预算加减、占比、上限校验 | `lib/budget.mjs` | 算术错误零容忍，必须能测 |
| 风险分值、分级、排序 | `lib/risk.mjs` | 5×5 矩阵是确定性规则 |
| 日程排期、午休避让 | `lib/schedule.mjs` | 时间算术必须自洽 |
| 背景、目标、文案措辞 | Agent 按知识库写 | 需要判断，用规则约束而非计算 |

代价是灵活性下降（文案是模板初稿），收益是**每一步都能被断言**。107 条测试就是在守这条线。

## 二、目录结构

```
campus-event-planner/
├── agents/                     # 6 个 Agent 的行为规则（WorkSwarm Skill 机制）
│   ├── leader/SKILL.md         #   统筹：收单、拆解、交叉核对、汇总
│   ├── planner/SKILL.md        #   策划：背景、目标、执行清单
│   ├── budget/SKILL.md         #   预算：明细、应急金、占比告警
│   ├── risk/SKILL.md           #   风控：5×5 矩阵、措施匹配
│   ├── promo/SKILL.md          #   文案：五段式、渠道排期
│   └── ppt/SKILL.md            #   物料：9 页 16:9 PPT 规范
├── knowledge/                  # 4 份知识库（Agent 的规则来源）
│   ├── 统筹流程.md              #   六问表、T-N 倒排、日程规则、返工原因
│   ├── 预算标准.md              #   计算规则、类别占比、参考单价、报批口径
│   ├── 风险标准.md              #   评分方法、七类措施库、三个反模式
│   └── 宣传标准.md              #   四类语气、五段式、渠道规格、四条红线
├── lib/
│   ├── budget.mjs              # 预算引擎（纯函数）
│   ├── risk.mjs                # 风险引擎（纯函数）
│   ├── promo.mjs               # 文案引擎（模板 + 插值）
│   ├── schedule.mjs            # 日程引擎（纯函数）
│   ├── plan.mjs                # 总装 + HTML 渲染
│   ├── format.mjs              # 赛制自洽校验（纯函数，电竞新增）
│   └── cli.mjs                 # 参数解析 + 退出码约定
├── scripts/
│   ├── run-planner.mjs         # 编排器（CLI 入口）
│   ├── export_excel_budget.py  # 预算表（openpyxl，带柱状图）
│   ├── export_excel_risk.py    # 风险预案（openpyxl，5×5 矩阵着色）
│   └── export_pptx_promo.py    # 宣传方案（python-pptx，9 页）
├── examples/
│   ├── basketball.json         # 示例输入：96 人篮球迎新杯
│   └── esports.json            # 示例输入：王者荣耀城市赛（电竞新增）
├── templates/
│   └── default_esports.json    # LLM 兜底模板（电竞新增）
├── eval/                       # 模型评测：15 条 golden 需求（电竞新增）
├── extract.py                  # LLM 抽取 + 定位/招商成文（电竞新增）
├── run.sh                      # 一键串联 extract.py → run-planner.mjs（电竞新增）
├── test/                       # 107 条测试（含 7 条端到端 + 2 条电竞骨架）
└── Agent办公实践AI校园活动策划团队实践作品/   # 交付归档（手册要求的文件夹）
```

## 三、快速开始

```bash
# 只生成 HTML 与执行日志（不需要 Python）
node scripts/run-planner.mjs --input examples/basketball.json --skip-excel --skip-pptx

# 完整产出（需要 Python 3 + openpyxl + python-pptx）
py -m pip install openpyxl python-pptx
node scripts/run-planner.mjs --input examples/basketball.json

# 跑测试
node --test test/*.test.mjs
```

默认输出到 `Agent办公实践AI校园活动策划团队实践作品/`，可用 `--out <dir>` 改。

| 参数 | 说明 |
|---|---|
| `--input <path>` | 活动输入 JSON（必填） |
| `--out <dir>` | 输出目录，默认作品文件夹 |
| `--skip-excel` / `--skip-pptx` | 跳过 Office 导出（无 Python 环境时用） |
| `--json` | 以纯 JSON 打印结果，便于脚本消费 |
| `--verbose` | 把每个 Agent 的进度打到 stderr |

退出码分层：`0` 成功 / `2` 参数或输入有误 / `3` 运行期失败（如导出子进程报错）。**不存在"失败了但退出码 0"的情况**，否则 CI 里会被静默放过。

## 四、输入格式

```jsonc
{
  "name": "计算机学院 2026 级篮球迎新杯",
  "type": "sports",              // sports | culture | tech | volunteer
  "date": "2026-11-20",
  "venue": "东区篮球场（1、2 号场）",
  "participants": 96,
  "budgetCap": 12000,            // 可选，超了会告警
  "background": "...",           // 可选
  "objective": ["..."],          // 可选
  "budgetItems": [
    { "category": "器材", "name": "比赛用球", "qty": 4, "unit": "个", "unitPrice": 180 }
  ],
  "risks": [
    { "title": "比赛日降雨导致场地湿滑", "probability": 3, "impact": 4, "owner": "统筹组" }
  ],
  "schedule": {
    "date": "2026-11-20", "start": "08:30", "end": "18:00",
    "slots": [{ "title": "签到与热身", "minutes": 30, "owner": "后勤组", "output": "签到表" }]
  }
}
```

必填七项（`name`/`type`/`date`/`venue`/`participants`/`budgetItems`/`risks`）缺一项都会**一次性列全**再退出，不是报一个改一个。

## 五、四条核心规则

**1. 金额按分取整再累加**
`0.1 + 0.2 = 0.30000000000000004`，逐项累加会让报表最后一位出现 `.5600000001`。所有金额先 `round(x*100)/100` 再求和。

**2. 应急金按明细小计计提**
不是按总额，也不是逐项计提。基数错了，小数点噪声会成倍放大。

**3. 跨午休的环节要切分**
一个 10:00 开始、150 分钟的环节，如果"遇到午休就整体推后"，会被排到 13:30 才开始——凭空晚三个半小时。正确做法是切两段：10:00–12:00 + 13:30–14:00（续）。

**4. 告警保留，不为了"方案好看"删除**
示例方案里「器材占比 45%」的告警就一直留着，并在文档里写明判定理由：8 队 80 件队服是刚需，属合理结构，但超经验上限这个事实必须让审阅人知道。

## 六、测试

```
$ node --test test/*.test.mjs
# tests 107
# pass 107
# fail 0
```

测试文件分工：`budget` 20 条、`risk` 21 条、`promo` 17 条、`schedule` 13 条、`plan` 17 条、`cli` 14 条、`e2e` 7 条。

**测试逮到的 3 个真缺陷**（都保留回归用例，不是改断言让它变绿）：

| 缺陷 | 现象 | 修法 |
|---|---|---|
| 风险序号排序后跳号 | 报告里出现 4、2、3、1，读的人以为漏项 | 排序后重新编号 |
| 跨午休环节整体推迟 | 上午场被排到下午 13:30 才开始 | 按 12:00 切分，午休后续排 |
| 布尔参数吞掉位置参数 | `--skip-excel extra.json` 把 `extra.json` 当成了开关值 | 显式声明布尔开关集合 |

## 七、设计取舍

| 选择 | 取舍 |
|---|---|
| 文案用模板而非 LLM | 稳定可测、不写违规词；代价是创意上限低，定位为"初稿" |
| 风险类别用关键词推断 | 无需模型、可解释；代价是语义近似（"下雨受伤"归为天气） |
| Excel/PPT 用 python-pptx/openpyxl 直接构造 | 不依赖 Office 安装、可在 CI 跑；代价是排版能力弱于真 PPT 引擎 |
| 日程只编一天 | 实现简单；两天赛程需跑两次再合并，是已知不足 |

## 八、已知不足

1. 宣传文案是模板插值，四类活动共 12 句钩子，换活动只换变量。
2. 预算参考单价写死在知识库里，不随地区与时间变化，实用前需按当期采购价校正。
3. `durationDays` 只是元数据，日程仅支持单日。
4. PPT 只做了结构校验（页数/尺寸/文本），未做像素级渲染比对（本机无 LibreOffice）。

## 九、许可

MIT
