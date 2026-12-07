# 技术设计文档（TDD）· 电竞赛事资料产出智能体

> 配套 PRD v3.0 · 2026-12-04 · 状态：未通过

---

## 版本变更记录

| 版本 | 变更 |
|---|---|
| v1.0 | 首版：技术选型 + 架构设计，对齐 PRD v3.0 |
| **v1.1** | **修正 LLM provider**：国外 provider（Gemini/Groq/Anthropic）连接不稳 → 改用国内 OpenAI 兼容 provider（DeepSeek 默认 → Qwen → GLM 兜底）+ 重试退避 |
| **v1.2** | **补模型能力需求分析**：先定需求再选模型，明确本项目**无需视觉、无需强推理**（推理模型反而有害），需要的是"可靠 JSON + 中文 + 指令遵循"的中档非推理模型 |

---

## 一、一页纸结论

| 维度 | 决策 |
|---|---|
| 形态 | **campus-event-planner 目录内增强**（新增文件 + 3 处最小改动），不新建独立项目 |
| 运行时 | **双语言三进程**：Node ≥18（引擎）+ Python 3.10（LLM 抽取 / Excel·PPT 导出），**进程隔离 + JSON 文件契约** |
| LLM | **独立 `extract.py`**，抄 EKAM_ `llm_client` 的「JSON-mode + 低温 + 降级 + 兜底」模式；provider 改用**国内 OpenAI 兼容**（DeepSeek 默认 → Qwen → GLM） |
| 赛制 | **LLM 写 + `format.mjs` 纯函数校验自洽**（"AI proposes, code guarantees"） |
| 招商 | **dev-event-organizer-skills 知识 + LLM 填充**，产出 plan 一章 + 可选 Excel |
| 兜底 | 无 key / 断网 → `default_esports.json`，**永不输出 0 份** |

---

## 二、技术选型

### 2.1 运行时与语言

| 层 | 语言/运行时 | 依据 | 依赖 |
|---|---|---|---|
| 引擎层（算钱/校验/渲染） | **Node.js ≥18（ESM）** | campus 引擎原生，`package.json` 声明 `"type":"module"`、零 npm 依赖 | 仅 Node 内置模块 |
| 抽取层（LLM 需求理解） | **Python 3.10+** | 抄 EKAM_ 的 LLM 调用（其后端是 Python） | `openai`（对接国内 OpenAI 兼容 provider） |
| 导出层（Excel/PPT） | **Python 3.10+** | `openpyxl` / `python-pptx`（campus 现有 `scripts/export_*.py` 已用） | `openpyxl`、`python-pptx` |

**关键点**：不在 Node 里 in-process 调 Python，也不在 Python 里起 Node 服务。三个进程靠**两个 JSON 文件**握手，`run-planner.mjs` 已有 `execFile`（`spawn`）桥，直接复用。

### 2.2 模型选型：先定需求，再选模型（核心决策 D3）

**第一步——先定需求：这个项目到底需要模型做什么？**

LLM 在整个智能体里只承担一件事：`extract.py` 把一句中文需求抽成结构化 `esports.json`（实体抽取 + 字段映射 + 从知识库补全预算/风险/判罚）。**所有算术（预算合计、风险 5×5 打分、赛制晋级自洽）都交给确定性代码。** 据此逐项判断能力需求：

| 能力 | 是否需要 | 结论 |
|---|---|---|
| 视觉（图片/海报理解） | **不需要** | 输入是一句话/一段文字需求，无图像 |
| 强推理（多步逻辑/数学） | **不需要，反而有害** | 算术由 `format.mjs`/`budget.mjs` 兜底；推理模型的 thinking tokens 会截断 JSON（EKAM_ 关 Gemini thinking 正是此因） |
| 工具调用/function calling | 不需要 | 只要 JSON 回来，不要模型调工具 |
| 超长上下文 | 不需要 | 注入的知识库只有几 KB，8k–32k 足够 |
| **可靠 JSON 输出** | **必须** | `response_format=json_object` 原生支持 + 稳定 |
| **中文理解与写作** | **必须** | 需求是中文；定位、招商两章要中文成文 |
| **指令遵循（按 schema 填）** | **必须** | 必问/可填/自推三分类要忠实执行，不乱造字段 |
| 低幻觉/低温稳定 | 必须 | 温度 0.1，可复现 |

**结论：这不是"强推理/视觉"任务，而是"可靠 JSON + 中文 + 指令遵循"的结构化抽取任务。** 中等档位、**非推理**模型就是最适配的一档——选强推理模型（deepseek-reasoner / qwq / glm-4.5-thinking）是浪费且可能更差。

> 未来扩展提醒：若以后要支持"用户拍一张赛事海报/通知的照片识别需求"，则需求会翻转为**视觉语言模型（VLM）**，model 选型需重做。MVP 无此需求，暂不考虑。

**第二步——按能力匹配选 provider（国内 OpenAI 兼容，价格只是同档位的 tiebreaker）**

| 优先级 | Provider | model（非推理） | JSON mode | 中文 | 备注 |
|---|---|---|---|---|---|
| 默认 | **DeepSeek 深度求索** | `deepseek-chat`（V3，非推理） | ✅ | 强 | 指令遵循强、JSON 稳，同档最便宜 |
| 备选 1 | **通义千问 Qwen** | `qwen-plus`（非推理） | ✅ | 强 | 中文写作好，有免费额度 |
| 备选 2 | **智谱 GLM** | `glm-4-air`（非推理） | ✅ | 强 | 有免费层 |

> **明确排除推理模型**：DeepSeek 的 `deepseek-reasoner`、Qwen 的 `qwq`、GLM 的 `glm-4.5-thinking` 都不选，理由见上表"强推理"行。

**第三步——技术改动：provider 专用 SDK → OpenAI 兼容 HTTP**

- 国内四家（DeepSeek / Qwen / GLM / Kimi / 豆包）**全部 OpenAI 兼容**，只改 `base_url + api_key + model` 三要素即可切换，无需改代码
- `extract.py` 用 `openai` SDK（纯 HTTP，`pip install openai`，可用清华源），**不再引入** google-genai / groq / anthropic 三个 SDK
- 降级链「**DeepSeek→Qwen→GLM**」+ 重试退避（3 次，timeout 30s）应对偶发限流

**保留 EKAM_ 的模式**（这些是"怎么做"，与 provider 无关）：

| 要抄的 | 具体内容 |
|---|---|
| `_extract_json()` | 先整体 `json.loads`，再取最外层 `{...}` |
| `is_available()` | 有 key 才调 LLM 的 gate |
| 低温 JSON-mode | `temperature=0.1` + `response_format={"type":"json_object"}` |
| 确定性兜底 | LLM 任何异常 → 落 `default_esports.json` |

> **为什么去 FastAPI 化**：EKAM_ 的 `settings` 来自 pydantic-settings，拉进来等于引入 FastAPI 全家桶。`extract.py` 应是**零框架脚本**，只用 `argparse + os.environ + openai SDK`。

### 2.3 依赖清单

```
Node（campus 已有）:  无新增 npm 依赖（纯 ESM 内置模块 + 模板字符串）
Python 新增:          openai（OpenAI 兼容 SDK）、openpyxl、python-pptx
环境变量:             LLM_API_KEY / LLM_BASE_URL / LLM_MODEL
                      DEEPSEEK_API_KEY / QWEN_API_KEY / GLM_API_KEY（降级链用）
                      （默认 base_url=https://api.deepseek.com/v1, model=deepseek-chat）
```

### 2.4 关键决策记录（ADR 风格）

**D1 — 形态：campus 目录内增强，而非新建独立项目**

- 备选：新建目录 + git submodule 引 campus；npm link；copy 代码
- 决策：在 campus 内新增文件（`extract.py`、`lib/format.mjs`、`examples/esports.json`、`run.sh`），现有 5 个 `lib/*.mjs` **不改逻辑**
- 理由：复用编排器 `run-planner.mjs`（含 `runAgent` 日志、`execFile` 桥、导出流程）与 105 条测试，避免跨目录依赖与 submodule 管理成本

**D2 — 通信：进程隔离 + JSON 契约，而非 in-process 跨语言**

- 备选：Python 起 Node（python-shell）、Node embed Python、gRPC、全 Python 重写
- 决策：`esports.json`（契约①）→ Node 引擎 → `plan.json`（契约②）→ 导出脚本
- 理由：最简单、可独立测试、复用 campus 已有的 `execFile` 桥（`run-planner.mjs:246`）

**D3 — 模型与 provider：国内非推理 OpenAI 兼容，而非国外专用 SDK**

- 备选：抄 EKAM_ 原样（Gemini SDK + Groq SDK + Anthropic SDK）
- 决策：用 `openai` SDK 对接国内三家 OpenAI 兼容 provider（DeepSeek 默认 → Qwen → GLM），`base_url + key + model` 三要素切换；**选非推理模型**
- 理由：① 国外 provider 国内连接不稳；② 任务只需"可靠 JSON + 中文 + 指令遵循"，非推理模型即达标，推理模型反而因 thinking tokens 截断 JSON；③ 三家全 OpenAI 兼容，一套代码可切换

**D4 — 赛制：LLM 写 + 纯函数校验，而非纯 LLM 或纯模板**

- 决策：LLM 生成 `competition` 字段 → `format.mjs` 确定性校验 → 告警保留渲染进正文
- 理由：赛制算术（晋级数/整除/BO 递增）是 LLM 最易错的点，必须代码兜底（对应 PRD 九章"喂错误赛制须告警"）

**D5 — 招商：skill 知识 + LLM 填充**

- 决策：`dev-event-organizer-skills` 的 `event-sponsor-*`（7 个）提供**权益结构/报价逻辑/触达话术**模板，LLM 按赛事参数（规模/预算/城市）定制
- 理由：招商需要领域知识（skill 提供）+ 定制化（LLM），纯模板太死、纯 LLM 无依据

---

## 三、架构设计

### 3.1 三层架构

```
┌─────────────────────────────────────────────────────────┐
│ 方法层（Methodology）                                     │
│  dev-event-organizer-skills 的 event-sponsor-*/event-*   │
│  + campus knowledge/*.md 标准（预算/风险/统筹/宣传）      │
│  作用：给 LLM 的 prompt 与模板提供"领域知识依据"          │
└─────────────────────────────────────────────────────────┘
                          ↓ 知识注入 prompt
┌─────────────────────────────────────────────────────────┐
│ 产物层（Artifact Engine）                                 │
│  extract.py(LLM) → format.mjs(校验) → budget/risk/       │
│  schedule/promo(引擎) → plan.mjs(汇总) → export_*.py      │
│  作用：把需求变成 4 份资料，算术/校验全部确定性            │
└─────────────────────────────────────────────────────────┘
                          ↓ 产出
┌─────────────────────────────────────────────────────────┐
│ 运营叙事层（Narrative）                                   │
│  plan.html 的"AI 应用落点"章节 + run-log.md 执行轨迹       │
│  作用：诚实标注哪环节 LLM、哪环节规则引擎、哪环节人工       │
└─────────────────────────────────────────────────────────┘
```

### 3.2 进程拓扑与数据流

```
需求.txt / 一句话
      │
      ▼
[进程1] extract.py (Python)               ← 新建，抄 EKAM_ llm_client 模式
  ├─ is_available()? → 无 key 直接落 default_esports.json
  ├─ complete_json(电竞抽取prompt) → _extract_json
  └─ 写 esports.json
      │
      ▼
esports.json  ← 契约① = campus input 超集（+competition +sponsorship +type:esports）
      │
      ▼
[进程2] run-planner.mjs (Node)            ← 复用，加 format.mjs 调用
  ├─ validateInput(含 esports 枚举)
  ├─ Leader 拆解 → 4 Agent 并行（budget/risk/promo/opslog）
  ├─ format.mjs 校验 competition 自洽 → 告警并入 plan.warnings
  ├─ assemblePlan 加"赛制设计""招商方案"两章 → plan.html
  └─ 写 plan.json
      │
      ▼
plan.json   ← 契约②（结构化方案，已有）
      │
      ▼
[进程3] export_*.py (Python)             ← 复用 campus，零改动（内部 spawn）
  └─ 预算表.xlsx / 风险预案.xlsx / 宣传方案.pptx
      │
      ▼
4 份资料 + run-log.json/md
```

### 3.3 目录结构（新增/改动标记）

```
campus-event-planner/
├── extract.py                      ← 新增：LLM 抽取（抄 llm_client 模式）
├── run.sh                          ← 新增：extract.py → run-planner.mjs 串联
├── examples/
│   └── esports.json                ← 新增：王者荣耀城市赛样例
├── templates/
│   └── default_esports.json        ← 新增：LLM 兜底模板
├── knowledge/
│   ├── 预算标准.md                  ← 改：换城市级电竞科目（M4）
│   └── 风险标准.md                  ← 改：加电竞风险（设备/代打/外挂/掉线）
├── lib/
│   ├── format.mjs                  ← 新增：赛制自洽校验（纯函数）
│   ├── plan.mjs                    ← 改：validateInput 加 'esports'；assemblePlan 加两章
│   └── budget/risk/schedule/promo.mjs  ← 不动
├── scripts/
│   ├── run-planner.mjs             ← 改：调 format.mjs（3 行）
│   └── export_*.py                 ← 不动
└── test/
    └── format.test.mjs             ← 新增：约 20 条校验用例
```

> **诚实标注**：PRD 写"零改动复用"，实际有 3 处**最小改动**——`validateInput` 加 `esports` 枚举、`promo.mjs` 加 `esports` 的 `typeLabel`、`run-planner.mjs` 加 `format.mjs` 调用。现有 4 个计算引擎（budget/risk/schedule/promo）确实零改动。

### 3.4 数据契约设计（`esports.json`）

campus 现有 input（`basketball.json` 已验证）+ 两个扩展对象：

```jsonc
{
  // ── 已有字段（沿用）──
  "name": "2026 王者荣耀城市高校联赛",
  "type": "esports",              // 新增枚举值
  "organizer": "XX 电竞协会",
  "date": "2026-12-20",
  "venue": "市体育馆",
  "participants": 320,
  "durationDays": 2,
  "background": "...",
  "objective": ["..."],
  "budgetCap": 800000,            // 30–100 万
  "budgetItems": [ /* 城市级电竞科目 */ ],
  "risks": [ /* 电竞风险 */ ],
  "schedule": { /* 多天赛程 */ },

  // ── 新增：赛制（M1，供 format.mjs 校验）──
  "competition": {
    "project": "王者荣耀",
    "mode": "5v5 征召",
    "format": "小组赛 + 单败淘汰",
    "teams": 64,
    "groups": 8,
    "advancePerGroup": 2,
    "totalAdvance": 16,           // 校验点：8 × 2 === 16
    "bo": [1, 3, 5],              // 校验点：非递减
    "matchDuration": "BO1 约 20 分钟",
    "penalties": ["迟到判负", "代打取消资格", "外挂永久禁赛", "掉线重开规则"]  // 校验点：四类必备
  },

  // ── 新增：招商（M1，供招商章节渲染）──
  "sponsorship": {
    "targetClients": ["电竞外设品牌", "能量饮料", "本地网吧", "直播平台"],
    "tiers": [                     // 权益分层，来自 event-sponsor-pricing
      { "name": "冠名赞助", "price": 200000, "rights": ["赛事冠名", "LOGO 主视觉", "现场展位"] },
      { "name": "联合赞助", "price": 80000,  "rights": ["现场露出", "宣传物料", "嘉宾席位"] },
      { "name": "物料赞助", "price": 0,      "rights": ["实物赞助", "物料露出"] }
    ]
  }
}
```

### 3.5 核心模块设计

**① `extract.py`（LLM 抽取层）** — 抄 EKAM_ 的模式 + 国内 OpenAI 兼容 provider：

```python
from openai import OpenAI
import os

def complete_json(system, user, max_tokens=3000):
    # 三家国内 provider 降级链，全 OpenAI 兼容，改 base_url 即切换
    providers = [
        ("https://api.deepseek.com/v1", os.environ.get("DEEPSEEK_API_KEY"), "deepseek-chat"),
        ("https://dashscope.aliyuncs.com/compatible-mode/v1", os.environ.get("QWEN_API_KEY"), "qwen-plus"),
        ("https://open.bigmodel.cn/api/paas/v4", os.environ.get("GLM_API_KEY"), "glm-4-air"),
    ]
    last = RuntimeError("no provider available")
    for base_url, key, model in providers:
        if not key:
            continue
        try:
            client = OpenAI(api_key=key, base_url=base_url, timeout=30)
            resp = client.chat.completions.create(
                model=model,
                messages=[{"role": "system", "content": system},
                          {"role": "user", "content": user}],
                temperature=0.1,
                response_format={"type": "json_object"},
            )
            return _extract_json(resp.choices[0].message.content)
        except Exception as e:
            last = e   # 连接中断/限流 → 换下一个 provider
    raise last
```

（`_extract_json` / `is_available` / 重试退避 照搬 EKAM_ 模式）

SYSTEM prompt 三分类（对应 blueprint_synth.py 的必问/可填/自推）：
  必问:  name / date / venue / type / budgetCap / participants / 赛制基本盘(teams/groups/bo)
  可填:  sponsorship / background / objective / matchDuration
  自推:  budgetItems(按城市级电竞科目模板) / risks(按电竞风险标准) / penalties(四类必备)

流程:  is_available() → false 则落 default_esports.json
       true → complete_json(...)（内部含 3 次重试 + 3 provider 降级）
       _extract_json → 校验必问字段齐全 → 写 esports.json
       LLM 全链路失败 → 落 default_esports.json（永不 0 份）

**② `lib/format.mjs`（赛制校验器，M5）** — 纯函数，无副作用：

```js
export function validateFormat(competition) {
  const warnings = [];
  const { teams, groups, advancePerGroup, totalAdvance, bo, penalties } = competition;
  if (groups * advancePerGroup !== totalAdvance)
    warnings.push(`晋级数不自洽：${groups} 组 × 每组 ${advancePerGroup} ≠ ${totalAdvance}`);
  if (teams % groups !== 0)
    warnings.push(`队伍数 ${teams} 不能被 ${groups} 组整除`);
  for (let i = 1; i < bo.length; i++)
    if (bo[i] < bo[i - 1]) warnings.push(`BO 序列非递增：${bo.join('→')}`);
  for (const r of ['迟到', '代打', '外挂', '掉线'])
    if (!penalties.some(p => p.includes(r))) warnings.push(`判罚口径缺少「${r}」`);
  return { valid: warnings.length === 0, warnings };
}
```

接入 `run-planner.mjs`：Leader 汇总时调用，`warnings` 并入 `plan.warnings`，**告警保留渲染进 plan.html 的"需要关注"区**（不静默通过，对应 PRD 验收标准第 6 条）。

**③ 招商章节（M2 + D5）** — 三层来源合成：

1. **模板骨架**：`event-sponsor-prospectus`（招商手册结构：市场分析 → 价值主张 → 权益分级 → 报价）
2. **LLM 填充**：把 `sponsorship` 字段 + 赛事规模写成招商正文
3. **确定性**：报价数字从 `sponsorship.tiers` 读，不做算术（无校验需求）

### 3.6 容错与兜底（对应 PRD 七章"兜底"）

| 故障 | 行为 |
|---|---|
| 无 LLM key | `is_available()`=false → `default_esports.json` → 仍出 4 份资料 |
| LLM 超时/返回非 JSON | `_extract_json` 失败 → try/except → 兜底模板 |
| 连接中断/限流 | 重试 3 次（退避）→ 降级下一个国内 provider → 兜底模板 |
| 赛制算术错误 | `format.mjs` 告警 → 渲染进正文，**不报错退出** |
| 无 Python 环境 | `--skip-excel --skip-pptx` → 只出 plan.html + plan.json |
| 预算浮点噪声 | `money()` 按分取整（campus 已有） |

### 3.7 AI 应用落点标注（对应 PRD F4 考核）

`plan.html` 新增「AI 应用说明」章节，指认 ≥3 处：

| 环节 | 技术 | 落点 |
|---|---|---|
| 需求理解 | **LLM（extract.py）** | 一句话 → 结构化 esports.json |
| 预算测算 | **规则引擎（budget.mjs）** | 明细 × 单价 = 金额，应急金计提 |
| 赛制校验 | **规则引擎（format.mjs）** | 晋级/整除/BO/判罚自洽断言 |
| 风险分级 | **规则引擎（risk.mjs）** | 5×5 矩阵 概率×影响 分级 |
| 招商方案 | **LLM + 知识库（skill）** | 权益结构模板 + 定制填充 |
| 场地真实性 | **人工确认** | 线下场地由主办方核实 |

---

## 四、关键技术风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| `validateInput` 加 `esports` 枚举破坏旧测试 | 低 | 枚举用 `includes` 扩展，旧 `sports/culture/tech/volunteer` 仍通，105 条回归兜底 |
| LLM 生成的 `budgetItems` 单价无依据 | 中 | 单价来自 `knowledge/预算标准.md` 城市级科目参考价，方案标注"参考值，实用前人工校正" |
| 招商内容过虚（纯 LLM 套话） | 中 | 用 skill 的 `event-sponsor-pricing` 报价逻辑 + `prospectus` 结构约束，强制输出权益分级表 |
| 多天赛程（F8，可选） | 低 | campus `schedule.mjs` 已支持单日；多天用 `durationDays` + 循环 `buildSchedule`，列为 C 优先级 |
| 国内 provider 偶发限流/超时 | 低 | OpenAI 兼容多 provider 降级（DeepSeek→Qwen→GLM）+ 重试退避 + 确定性兜底，永不 0 份 |

---

## 附录：参与资产（仅此 3 个来源）

| 来源 | 文件 | 作用 |
|---|---|---|
| campus-event-planner | `lib/{budget,risk,schedule,promo}.mjs` | 确定性引擎（预算/风险/日程/宣传） |
| campus-event-planner | `lib/format.mjs`（新建） | 赛制自洽校验 |
| campus-event-planner | `scripts/export_*.py` | Excel/PPT 导出 |
| EKAM_ | `backend/app/services/llm_client.py` | LLM 调用模式（JSON-mode/降级/兜底） |
| EKAM_ | `backend/app/services/blueprint_synth.py` | "确定性先跑 + LLM 增强 + 兜底"模式 |
| dev-event-organizer-skills | `skills/event-sponsor-*` | 招商方案知识源 |
