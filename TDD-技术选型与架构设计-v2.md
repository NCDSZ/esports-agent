# 技术设计文档（TDD）· 电竞赛事资料产出智能体

> 配套 PRD v3.0 · 2026-12-04 · v2.2 · 状态：未通过

---

## 版本变更记录

| 版本 | 变更 |
|---|---|
| v1.0 | 首版：技术选型 + 架构设计（国外 provider，价格优先） |
| **v2.0** | **模型选型前置为第一决策**，改为「能力适配 > 国内稳定 > 价格」；新增多模型/温度分层、模型评测方案；清理 v1.1/v1.2 的修补痕迹 |
| **v2.1** | **刷新模型清单至 2026-12**：`deepseek-chat`→V4、`qwen-plus`→qwen3.7-plus、`glm-4-air`→GLM-4.7-Flash；新增「禁用思考」为硬性要求（新模型默认开启混合思考）；生产建议锁定快照版本 |
| **v2.2** | **自检修正**：读完 4 引擎后纠正「零改动复用」——promo.mjs 必须改（`TONE[type]` 无 esports 会硬报错）、risk.mjs 需 LLM 显式输出 category+mitigation 或改风险库；改动面从"3 处"修正为"5 处代码 + 2 处内容"；补两处架构缺口（写作环节无落点、预算区间无下限）+ 三个待决策点 |

---

## 一、一页纸结论

| 维度 | 决策 |
|---|---|
| 模型 | **非推理中档模型**（可靠 JSON + 中文 + 指令遵循），**不需要视觉、不需要强推理**；国内 OpenAI 兼容三家（DeepSeek 默认 → Qwen → GLM） |
| 模型策略 | MVP **单模型**，代码预留 `extract`/`write` 双槽位，写作质量不达标可单独升级 |
| 形态 | **campus-event-planner 目录内增强**，不新建独立项目；**改动面 5 处代码 + 2 处内容**（详见 §六） |
| 运行时 | **双语言三进程**：Node ≥18（引擎）+ Python 3.10（抽取 / 导出），**进程隔离 + JSON 文件契约** |
| 赛制 | **LLM 写 + `format.mjs` 纯函数校验自洽**（"AI proposes, code guarantees"） |
| 招商 | **dev-event-organizer-skills 知识 + LLM 填充**，产出 plan 一章 + 可选 Excel |
| 兜底 | 无 key / 断网 → `default_esports.json`，**永不输出 0 份** |

---

## 二、模型选型（第一决策）

> 选型顺序明确为：**① 能力适配 → ② 国内连接稳定 → ③ 成本**。价格只在同能力档位内做 tiebreaker，不做决策依据。

### 2.1 能力需求分析（先定需求）

LLM 在整个智能体里只承担一件事：`extract.py` 把一句中文需求抽成结构化 `esports.json`（实体抽取 + 字段映射 + 从知识库补全预算/风险/判罚）。**所有算术（预算合计、风险 5×5 打分、赛制晋级自洽）都交给确定性代码。**

| 能力 | 是否需要 | 结论 |
|---|---|---|
| 视觉（图片/海报理解） | **不需要** | 输入是一句话/一段文字需求，无图像 |
| 强推理（多步逻辑/数学） | **不需要，反而有害** | 算术由 `format.mjs`/`budget.mjs` 兜底；推理模型的 thinking tokens 会截断 JSON（EKAM_ 关 Gemini thinking 正是此因） |
| 工具调用/function calling | 不需要 | 只要 JSON 回来，不要模型调工具 |
| 超长上下文 | 不需要 | 注入的知识库只有几 KB，8k–32k 足够 |
| **可靠 JSON 输出** | **必须** | `response_format=json_object` 原生支持 + 稳定 |
| **中文理解与写作** | **必须** | 需求是中文；定位、招商两章要中文成文 |
| **指令遵循（按 schema 填）** | **必须** | 必问/可填/自推三分类要忠实执行，不乱造字段 |
| 低幻觉/低温稳定 | 必须 | 抽取温度 0.1，可复现 |

**结论**：这是一个**"可靠 JSON + 中文 + 指令遵循"的结构化抽取任务**，中等档位、**非推理**模型即达标。选思考/推理模型（deepseek-reasoner / qwen 思考模式 / GLM 全量思考版）是浪费且可能更差。

> 未来扩展提醒：若以后要支持"拍海报/通知识别赛事信息"，需求会翻转为**视觉语言模型（VLM）**，选型需重做。MVP 无此需求。

### 2.2 单模型 vs 多模型策略

本项目 LLM 实际有两个性质不同的子任务：

| 子任务 | 性质 | 温度 | 模型要求 |
|---|---|---|---|
| **抽取**（需求 → esports.json） | 结构化、需稳定 | 0.1 | 可靠 JSON、指令遵循 |
| **写作**（定位/招商成文） | 生成式、需中文成文 | 0.4 | 中文写作质量 |

**决策**：MVP 用**单模型**（默认 `deepseek-chat`）跑通全链路，但代码预留两个槽位：

```
# 环境变量（双槽位，默认指向同一模型）
LLM_EXTRACT_BASE_URL / LLM_EXTRACT_API_KEY / LLM_EXTRACT_MODEL   # 抽取槽（默认 deepseek-chat）
LLM_WRITE_BASE_URL  / LLM_WRITE_API_KEY  / LLM_WRITE_MODEL       # 写作槽（默认同抽取）
```

若上线后发现写作质量不达预期（非推理模型写文案偏平），**只改 `LLM_WRITE_*` 指向更强中文模型（如 `qwen-plus`/`qwen-max`）**，抽取仍用便宜档，架构零改动。这是"不 over-engineer，但可扩展"的诚实立场。

### 2.3 provider 选型（国内 OpenAI 兼容）

| 优先级 | Provider | 稳定别名 | 当前指向（2026-12） | JSON mode | 思考模式 | 备注 |
|---|---|---|---|---|---|---|
| 默认 | **DeepSeek 深度求索** | `deepseek-chat` | V4（非思考） | ✅ | 默认关 | 指令遵循强、JSON 稳 |
| 备选 1 | **通义千问 Qwen** | `qwen-plus` | qwen3.7-plus | ✅ | **默认开，须显式关** | 中文写作好，有免费额度 |
| 备选 2 | **智谱 GLM** | `glm-4.7-flash` | GLM-4.7-Flash | ✅ | 轻量版默认非思考 | 免费层 |

> **三条硬性要求（v2.1 新增）**：
> 1. **禁用思考**——2026 新模型默认开启「混合思考」，thinking tokens 会截断 JSON（这正是抽取最怕的）。DeepSeek 用非思考别名 `deepseek-chat`（而非 `deepseek-reasoner`）；Qwen 用 `extra_body={"enable_thinking": False}`；GLM 选轻量 Flash 版。
> 2. **用稳定别名，不写死版本号**——`deepseek-chat` / `qwen-plus` 会自动路由到各家最新版，TDD 不会因型号迭代再失准。
> 3. **生产锁快照**——上线时锁定具体快照（如 `qwen3.7-plus-2026-05-26`），避免 provider 静默升级影响线上抽取质量（Qwen 官方建议）。

- **明确排除**：推理/思考模型——`deepseek-reasoner`、Qwen 思考模式、GLM 4.7 全量思考版
- **技术改动**：从「provider 专用 SDK」改为「OpenAI 兼容 HTTP」——国内四家（DeepSeek / Qwen / GLM / Kimi / 豆包）全 OpenAI 兼容，`extract.py` 用 `openai` SDK，只改 `base_url + api_key + model` 三要素切换
- **降级链**：「DeepSeek → Qwen → GLM」+ 重试退避（3 次，timeout 30s）

### 2.4 温度分层

| 环节 | 温度 | 理由 |
|---|---|---|
| 抽取（extract.py） | **0.1** | 结构化输出必须稳定可复现，杜绝随机性 |
| 写作（定位/招商润色） | **0.4** | 文案需要一定变化与可读性 |

（EKAM_ 全局用 0.1 是因为它只做抽取；本项目多了写作环节，故引入分层。）

### 2.5 模型评测方案（怎么验证"适配"）

"适配程度"不能看参数表拍脑袋，要用 **golden 测试集**量化：

1. 建 `eval/` 目录，放 **15 条 golden 需求**，覆盖边界：错别字、口语化表达、缺字段、多天赛程、预算区间外、无场地信息等
2. 每条配一份**期望 `esports.json` 关键字段**（name/date/venue/budgetCap/participants/competition 基本盘）
3. 对每个候选模型跑 `extract.py --eval`，计算四个指标：

| 指标 | 定义 | 合格线 |
|---|---|---|
| JSON 通过率 | `_extract_json` 能否解析 | 100% |
| 必问字段准确率 | name/date/venue/budgetCap/participants 抽对比例 | ≥ 95% |
| 自推字段合理性 | budgetItems 是城市级电竞科目、risks 含四类、penalties 四类齐 | 人工抽检通过 |
| 幻觉率 | 编造输入里没有的硬字段（日期/金额）比例 | 0% |

4. **选型标准**：JSON 通过率 + 必问准确率优先；同分再看成本

> 这个评测集同时就是 PRD 九章"验收标准"的自动化前置——**选型即验收**，两者共用一套 golden。

### 2.6 成本量级（选型后参考，非决策依据）

- 一次抽取约 2000 in + 3000 out tokens，`deepseek-chat` 档位约 **1–2 分钱/次**
- 跑 100 次迭代 < 2 元，可忽略
- 结论：成本在能力适配与国内稳定之后，已无显著差异，故不作为选型依据

---

## 三、技术选型

### 3.1 运行时与语言

| 层 | 语言/运行时 | 依据 | 依赖 |
|---|---|---|---|
| 引擎层（算钱/校验/渲染） | **Node.js ≥18（ESM）** | campus 引擎原生，`"type":"module"`、零 npm 依赖 | Node 内置模块 |
| 抽取层（LLM 需求理解） | **Python 3.10+** | 抄 EKAM_ 的 LLM 调用模式 | `openai`（对接国内 OpenAI 兼容 provider） |
| 导出层（Excel/PPT） | **Python 3.10+** | `openpyxl` / `python-pptx`（campus 现有） | `openpyxl`、`python-pptx` |

**关键点**：不在 Node 里 in-process 调 Python，也不在 Python 里起 Node 服务。三进程靠**两个 JSON 文件**握手，`run-planner.mjs` 已有 `execFile`（`spawn`）桥，直接复用。

### 3.2 依赖清单

```
Node（campus 已有）:  无新增 npm 依赖
Python 新增:          openai、openpyxl、python-pptx
环境变量:             LLM_EXTRACT_*（抽取槽）/ LLM_WRITE_*（写作槽）
                      DEEPSEEK_API_KEY / QWEN_API_KEY / GLM_API_KEY（降级链）
```

---

## 四、关键决策记录（ADR）

| # | 决策 | 备选（被否） | 理由 |
|---|---|---|---|
| D1 | campus 目录内增强 | 新建项目 + submodule；npm link；copy | 复用编排器/测试/导出，避免跨目录依赖 |
| D2 | 进程隔离 + JSON 契约 | python-shell；Node embed Python；gRPC；全 Python 重写 | 最简单、可独立测试、复用已有 `execFile` 桥 |
| D3 | 国内非推理 OpenAI 兼容模型 | 抄 EKAM_ 的 Gemini/Groq/Anthropic SDK | 国内连接稳；非推理即达标；OpenAI 兼容一套代码切换 |
| D4 | 赛制 = LLM 写 + 纯函数校验 | 纯 LLM 写；纯模板 | 算术是 LLM 最易错点，必须代码兜底 |
| D5 | 招商 = skill 知识 + LLM 填充 | 全自动生成；人工写 | 领域知识（skill）+ 定制化（LLM）互补 |

---

## 五、架构设计

### 5.1 三层架构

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

### 5.2 进程拓扑与数据流

```
需求.txt / 一句话
      │
      ▼
[进程1] extract.py (Python)               ← 新建，抄 EKAM_ llm_client 模式
  ├─ is_available()? → 无 key 直接落 default_esports.json
  ├─ complete_json(抽取prompt, 温度0.1) → _extract_json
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

### 5.3 目录结构（新增/改动标记）

```
campus-event-planner/
├── extract.py                      ← 新增：LLM 抽取 + 定位/招商正文（抄 llm_client 模式）
├── run.sh                          ← 新增：extract.py → run-planner.mjs 串联
├── eval/                           ← 新增：15 条 golden 需求 + 期望字段（模型评测）
├── examples/
│   └── esports.json                ← 新增：王者荣耀城市赛样例
├── templates/
│   └── default_esports.json        ← 新增：LLM 兜底模板
├── knowledge/
│   ├── 预算标准.md                  ← 改：换城市级电竞科目（M4）
│   └── 风险标准.md                  ← 改：加电竞风险（设备/网络/代打/外挂/直播）
├── lib/
│   ├── format.mjs                  ← 新增：赛制自洽校验（纯函数）
│   ├── plan.mjs                    ← 改：validateInput 加 'esports'；assemblePlan+renderPlanHtml 加赛制/招商/AI 应用三章
│   ├── promo.mjs                   ← 改：EVENT_TYPES+TONE 加电竞文案块（不改则 type=esports 硬报错）
│   ├── risk.mjs                    ← 二选一：改风险库，或由 extract.py 显式输出 category+mitigation
│   ├── budget.mjs                  ← 可不动（接受 35% 阈值对奖金池误报），或加电竞科目类别
│   └── schedule.mjs                ← 不动（仅单日；多天需改或外置）
├── scripts/
│   ├── run-planner.mjs             ← 改：传 competition/sponsorship + 调 format.mjs
│   └── export_*.py                 ← 不动
└── test/
    └── format.test.mjs             ← 新增：约 20 条校验用例
```

> **自检修正（v2.2）**：v1.x 的"零改动复用 4 引擎"经读代码验证**不成立**。真实情况：
> - **promo.mjs 必须改**——`generatePromo` 内 `if (!TONE[type]) throw`，`esports` 无 TONE 条目会硬报错，且需创作一整块电竞文案（headline/hooks/hashtags）。
> - **risk.mjs 靠 LLM 规避**——校园缓释库无电竞类（设备/网络/代打/外挂/直播），关键词认不出"外挂""掉线"会误分类到"流程"；除非 extract.py 给每条风险显式输出 `category`+`mitigation`。
> - **budget.mjs 基本可零改**——算术规模无关，但 35% 占比阈值对电竞奖金池（常占 30–50%）会误报，且只有上限告警、无 30–100 万下限。
> - **schedule.mjs 仅单日**——硬编码午休 12:00–13:30，城市赛多天赛程需改或外置。

### 5.4 数据契约设计（`esports.json`）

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

### 5.5 核心模块设计

**① `extract.py`（LLM 抽取层）** — 抄 EKAM_ 的模式 + 国内 OpenAI 兼容 provider：

```python
from openai import OpenAI
import os

def complete_json(system, user, max_tokens=3000, temperature=0.1):
    # 三家国内 provider 降级链，全 OpenAI 兼容，改 base_url 即切换
    # 第 4 项 extra：provider 专属参数（Qwen 新模型默认开思考，须显式关）
    providers = [
        ("https://api.deepseek.com/v1", os.environ.get("DEEPSEEK_API_KEY"), "deepseek-chat", {}),
        ("https://dashscope.aliyuncs.com/compatible-mode/v1", os.environ.get("QWEN_API_KEY"), "qwen-plus",
         {"extra_body": {"enable_thinking": False}}),
        ("https://open.bigmodel.cn/api/paas/v4", os.environ.get("GLM_API_KEY"), "glm-4.7-flash", {}),
    ]
    last = RuntimeError("no provider available")
    for base_url, key, model, extra in providers:
        if not key:
            continue
        try:
            client = OpenAI(api_key=key, base_url=base_url, timeout=30)
            resp = client.chat.completions.create(
                model=model,
                messages=[{"role": "system", "content": system},
                          {"role": "user", "content": user}],
                temperature=temperature,
                response_format={"type": "json_object"},
                **extra,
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
2. **LLM 填充**：把 `sponsorship` 字段 + 赛事规模写成招商正文（写作槽，温度 0.4）
3. **确定性**：报价数字从 `sponsorship.tiers` 读，不做算术（无校验需求）

### 5.6 容错与兜底（对应 PRD 七章"兜底"）

| 故障 | 行为 |
|---|---|
| 无 LLM key | `is_available()`=false → `default_esports.json` → 仍出 4 份资料 |
| LLM 超时/返回非 JSON | `_extract_json` 失败 → try/except → 兜底模板 |
| 连接中断/限流 | 重试 3 次（退避）→ 降级下一个国内 provider → 兜底模板 |
| 赛制算术错误 | `format.mjs` 告警 → 渲染进正文，**不报错退出** |
| 无 Python 环境 | `--skip-excel --skip-pptx` → 只出 plan.html + plan.json |
| 预算浮点噪声 | `money()` 按分取整（campus 已有） |

### 5.7 AI 应用落点标注（对应 PRD F4 考核）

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

## 六、自检修正与待决策（v2.2 新增）

### 6.1 改动面（已纠正）

自检前："3 处最小改动，4 引擎零改动"。自检后（读代码验证）：

| # | 文件 | 改动 | 量级 | 依据 |
|---|---|---|---|---|
| 1 | `plan.mjs` validateInput | 加 `esports` 枚举 | 1 行 | [plan.mjs:54](campus-event-planner/lib/plan.mjs#L54) |
| 2 | `promo.mjs` EVENT_TYPES+TONE | 加电竞文案块 | **内容创作** | [promo.mjs:83](campus-event-planner/lib/promo.mjs#L83) `if(!TONE[type]) throw` |
| 3 | `plan.mjs` assemblePlan+renderPlanHtml | 加赛制/招商/AI 应用三章 | 中（模板编辑） | [plan.mjs:183](campus-event-planner/lib/plan.mjs#L183) |
| 4 | `run-planner.mjs` | 传 competition/sponsorship + 调 format.mjs | 小 | [run-planner.mjs:215](campus-event-planner/scripts/run-planner.mjs#L215) |
| 5 | `budget.mjs`（可选） | 加电竞科目类别 / 调 35% 阈值 | 小 | [budget.mjs:62](campus-event-planner/lib/budget.mjs#L62) |
| 6 | `risk.mjs` 或 extract.py prompt | 二选一：改风险库，或强制 LLM 输出 category+mitigation | 中 | [risk.mjs:14-32](campus-event-planner/lib/risk.mjs#L14-L32) |
| 7 | extract.py prompt | 注入知识库 + 生成风险 mitigation | **内容创作** | — |

### 6.2 两处架构缺口

1. **写作环节在数据流里没有落点**——§5.2 里 `extract.py` 只产出结构化 JSON，没有第二次"写 定位/招商 正文"的调用。温度 0.4 的写作槽（§2.4）实际无处安放。
2. **预算 30–100 万无法被引擎强制**——`budget.mjs` 只有上限告警 [budget.mjs:64](campus-event-planner/lib/budget.mjs#L64)，无下限；落在区间内完全依赖 LLM+知识库质量，PRD 验收标准"预算总额落在区间内"目前**无代码保证**。

### 6.3 三个待决策点（阻塞实施，需拍板）

| # | 决策 | 选项 A | 选项 B | 影响 |
|---|---|---|---|---|
| P1 | 写作落点 | extract.py **一次调用**同时输出字段+正文（简单，单次调用） | 独立 write 步骤（清晰，多一次调用，真用上写作槽） | §5.2 数据流、extract.py 结构 |
| P2 | 电竞风险来源 | **改 risk.mjs** 加电竞缓释库+关键词（确定性最强） | 靠 LLM 输出 category+mitigation（代码零改，质量依赖 LLM） | 风险表可信度、代码改动面 |
| P3 | 多天赛程 | MVP **就做多天**（改 schedule.mjs，影响"可落地"评分） | 接受单日，多天留 v2 | schedule.mjs 改动量、验收 |

---

## 七、关键技术风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| `promo.mjs` 无 `esports` TONE 条目硬报错 | **高（已知必改）** | 加 EVENT_TYPES+TONE 电竞文案块，回归测试兜底 |
| 电竞风险误分类到"流程" | 中 | P2 决策：改 risk.mjs 电竞缓释库，或 extract.py 显式输出 category+mitigation |
| 预算 30–100 万无下限强制 | 中 | 在 format/validate 层加"总额落在 [30万,100万] 区间"校验，或标为人工确认 |
| LLM 生成的 `budgetItems` 单价无依据 | 中 | 单价来自 `knowledge/预算标准.md` 参考价，方案标注"参考值，实用前人工校正" |
| 招商内容过虚（纯 LLM 套话） | 中 | skill 的 `event-sponsor-pricing` 报价逻辑 + `prospectus` 结构约束，强制输出权益分级表 |
| 非推理模型写文案质量不达预期 | 中 | 预留 `LLM_WRITE_*` 写作槽，可单独升级 `qwen-plus`/`qwen-max`，架构零改动 |
| 多天赛程（城市赛"可落地"几乎必需） | **中（原低，v2.2 上调）** | P3 决策；schedule.mjs 单日，需改多天或外置循环 |
| `validateInput` 加 `esports` 枚举破坏旧测试 | 低 | 枚举用 `includes` 扩展，旧值仍通，105 条回归兜底 |
| 国内 provider 偶发限流/超时 | 低 | 多 provider 降级 + 重试退避 + 确定性兜底，永不 0 份 |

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
