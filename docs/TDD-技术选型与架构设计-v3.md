# 技术设计文档（TDD）· 电竞赛事资料产出智能体

> 配套 PRD v3.0 · 2026-12-07 · v3.1 · 状态：待评审

---

## 版本变更记录

| 版本 | 变更 |
|---|---|
| v1.0 | 首版：技术选型 + 架构设计（国外 provider、价格优先、"零改动复用"假设） |
| v2.0 | 模型选型前置为第一决策（能力适配 > 国内稳定 > 价格）；新增多模型/温度分层、评测方案 |
| v3.0 | **自检修正 + 决策拍板**：读完 4 引擎纠正"零改动"→"5 代码 + 2 内容"；三个决策 P1/P2/P3 锁定；模型刷新至 2026-12 并新增「禁用思考」硬性要求 |
| v3.1 | 新增「八 团队协作与版本管理」：单一仓库 + GitHub Flow 分支工作流 + 文件所有权分工（5 人并行开发） |

---

## 一、一页纸结论

| 维度 | 决策 |
|---|---|
| 模型 | **非推理中档模型**（可靠 JSON + 中文 + 指令遵循），**不需要视觉、不需要强推理**；国内 OpenAI 兼容三家（DeepSeek 默认 → Qwen → GLM），**禁用思考** |
| 模型策略 | MVP **单模型单次调用**（温度 0.1，字段+正文一次出）；`LLM_WRITE_*` 写作槽预留但 MVP 不用（P1） |
| 形态 | **campus-event-planner 目录内增强**，不新建独立项目；**改动面 5 处代码 + 2 处内容** |
| 运行时 | **双语言三进程**：Node ≥18（引擎）+ Python 3.10（抽取/导出），**进程隔离 + JSON 文件契约** |
| 赛制 | **LLM 写 + `format.mjs` 纯函数校验自洽**（"AI proposes, code guarantees"） |
| 招商 | **dev-event-organizer-skills 知识 + LLM 填充**，产出 plan 一章 + 可选 Excel |
| 风险 | **改 risk.mjs** 加电竞缓释库 + 关键词（P2，确定性优先） |
| 赛程 | **多天赛程**，改 schedule.mjs 支持多日（P3） |
| 兜底 | 无 key / 断网 → `default_esports.json`，**永不输出 0 份** |

---

## 二、模型选型（第一决策）

> 选型顺序：**① 能力适配 → ② 国内连接稳定 → ③ 成本**。价格只在同能力档位内做 tiebreaker。

### 2.1 能力需求分析（先定需求）

LLM 在整个智能体里只承担一件事：`extract.py` 把一句中文需求抽成结构化 `esports.json`（实体抽取 + 字段映射 + 从知识库补全预算/风险/判罚 + 定位/招商正文）。**所有算术（预算合计、风险 5×5 打分、赛制晋级自洽）都交给确定性代码。**

| 能力 | 是否需要 | 结论 |
|---|---|---|
| 视觉（图片/海报理解） | **不需要** | 输入是一句话/一段文字需求，无图像 |
| 强推理（多步逻辑/数学） | **不需要，反而有害** | 算术由 `format.mjs`/`budget.mjs` 兜底；推理模型的 thinking tokens 会截断 JSON |
| 工具调用/function calling | 不需要 | 只要 JSON 回来，不要模型调工具 |
| 超长上下文 | 不需要 | 注入的知识库只有几 KB，8k–32k 足够 |
| **可靠 JSON 输出** | **必须** | `response_format=json_object` 原生支持 + 稳定 |
| **中文理解与写作** | **必须** | 需求是中文；定位、招商两章要中文成文 |
| **指令遵循（按 schema 填）** | **必须** | 必问/可填/自推三分类要忠实执行，不乱造字段 |
| 低幻觉/低温稳定 | 必须 | 抽取温度 0.1，可复现 |

**结论**：这是一个**"可靠 JSON + 中文 + 指令遵循"的结构化抽取任务**，中等档位、**非推理**模型即达标。选思考/推理模型（deepseek-reasoner / qwen 思考模式 / GLM 全量思考版）是浪费且可能更差。

> 未来扩展提醒：若以后要支持"拍海报/通知识别赛事信息"，需求会翻转为**视觉语言模型（VLM）**，选型需重做。MVP 无此需求。

### 2.2 单模型 vs 多模型（P1 已定）

本项目 LLM 有两个性质不同的子任务：**抽取**（结构化、需稳定）和**写作**（定位/招商成文、需中文成文）。

**P1 决策**：MVP 用**单模型单次调用**——`extract.py` 一次调用同时产出结构化字段 + 定位/招商正文，统一温度 0.1。正文质量按"初稿"定位（与 campus 的 promo.mjs 哲学一致：确定性初稿，可测、稳定），不追求 LLM 高温创意。

- 温度冲突的取舍：抽取要求低温（0.1），写作理想 0.4，二者冲突 → 以**抽取稳定优先**，正文接受 0.1 的"初稿"质量。
- 预留升级口：环境变量 `LLM_WRITE_*` 写作槽保留，若日后正文质量不达标，可单独拆出写作调用指更强模型（`qwen-plus`/`qwen-max`），架构零改动。MVP 不启用。

### 2.3 provider 选型（国内 OpenAI 兼容）

| 优先级 | Provider | 稳定别名 | 当前指向（2026-12） | JSON mode | 思考模式 | 备注 |
|---|---|---|---|---|---|---|
| 默认 | **DeepSeek 深度求索** | `deepseek-chat` | V4（非思考） | ✅ | 默认关 | 指令遵循强、JSON 稳 |
| 备选 1 | **通义千问 Qwen** | `qwen-plus` | qwen3.7-plus | ✅ | **默认开，须显式关** | 中文写作好，有免费额度 |
| 备选 2 | **智谱 GLM** | `glm-4.7-flash` | GLM-4.7-Flash | ✅ | 轻量版默认非思考 | 免费层 |

> **三条硬性要求**：
> 1. **禁用思考**——2026 新模型默认开启「混合思考」，thinking tokens 会截断 JSON。DeepSeek 用非思考别名 `deepseek-chat`；Qwen 用 `extra_body={"enable_thinking": False}`；GLM 选轻量 Flash 版。
> 2. **用稳定别名，不写死版本号**——`deepseek-chat` / `qwen-plus` 自动路由各家最新版，TDD 不因型号迭代失准。
> 3. **生产锁快照**——上线锁定具体快照（如 `qwen3.7-plus-2026-05-26`），避免 provider 静默升级影响抽取质量。

- **明确排除**：`deepseek-reasoner`、Qwen 思考模式、GLM 全量思考版
- **技术改动**：从「provider 专用 SDK」改为「OpenAI 兼容 HTTP」——国内四家全 OpenAI 兼容，`extract.py` 用 `openai` SDK，只改 `base_url + api_key + model` 三要素切换
- **降级链**：「DeepSeek → Qwen → GLM」+ 重试退避（3 次，timeout 30s）

### 2.4 温度分层

| 环节 | 温度 | 说明 |
|---|---|---|
| 抽取 + 正文（单次调用） | **0.1** | P1 决定单次调用后，温度统一为 0.1，稳定优先 |

（若日后拆出写作槽，写作可调 0.4。）

### 2.5 模型评测方案（怎么验证"适配"）

"适配程度"用 **golden 测试集**量化，不拍脑袋：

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

> 这个评测集同时是 PRD 九章"验收标准"的自动化前置——**选型即验收**，共用一套 golden。

### 2.6 成本量级（选型后参考，非决策依据）

- 一次抽取约 2000 in + 3000 out tokens，`deepseek-chat` 档位约 **1–2 分钱/次**
- 跑 100 次迭代 < 2 元，可忽略

---

## 三、技术选型

### 3.1 运行时与语言

| 层 | 语言/运行时 | 依据 | 依赖 |
|---|---|---|---|
| 引擎层（算钱/校验/渲染） | **Node.js ≥18（ESM）** | campus 引擎原生，`"type":"module"`、零 npm 依赖 | Node 内置模块 |
| 抽取层（LLM 需求理解） | **Python 3.10+** | 抄 EKAM_ 的 LLM 调用模式 | `openai` |
| 导出层（Excel/PPT） | **Python 3.10+** | `openpyxl` / `python-pptx`（campus 现有） | `openpyxl`、`python-pptx` |

**关键点**：三进程靠**两个 JSON 文件**握手，`run-planner.mjs` 已有 `execFile`（`spawn`）桥，直接复用。

### 3.2 依赖清单

```
Node（campus 已有）:  无新增 npm 依赖
Python 新增:          openai、openpyxl、python-pptx
环境变量:             LLM_API_KEY / LLM_BASE_URL / LLM_MODEL（单模型）
                      DEEPSEEK_API_KEY / QWEN_API_KEY / GLM_API_KEY（降级链）
                      LLM_WRITE_*（预留写作槽，MVP 不用）
```

---

## 四、关键决策记录（ADR）

| # | 决策 | 备选（被否） | 理由 |
|---|---|---|---|
| D1 | campus 目录内增强，**改动 5 代码 + 2 内容** | 新建项目 + submodule；npm link；copy | 复用编排器/测试/导出；代价是改 promo/risk/schedule 的领域适配 |
| D2 | 进程隔离 + JSON 契约 | python-shell；Node embed Python；gRPC；全 Python 重写 | 最简单、可独立测试、复用已有 `execFile` 桥 |
| D3 | 国内非推理 OpenAI 兼容模型 | 抄 EKAM_ 的 Gemini/Groq/Anthropic SDK | 国内连接稳；非推理即达标；OpenAI 兼容一套代码切换 |
| D4 | 赛制 = LLM 写 + 纯函数校验 | 纯 LLM 写；纯模板 | 算术是 LLM 最易错点，必须代码兜底 |
| D5 | 招商 = skill 知识 + LLM 填充 | 全自动生成；人工写 | 领域知识（skill）+ 定制化（LLM）互补 |
| D6 | P1/P2/P3（见 §六） | 各对应备选 | 见 §六 |
| D7 | 单一共享仓库 + GitHub Flow（分支 + PR） | 多仓库；submodule；直接提交 main | 5 人并行开发需共享代码；分支保证 main 稳定；单一仓库最简单 |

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

### 5.2 进程拓扑与数据流（P1：单次调用出字段+正文）

```
需求.txt / 一句话
      │
      ▼
[进程1] extract.py (Python)               ← 新建，抄 EKAM_ llm_client 模式
  ├─ is_available()? → 无 key 直接落 default_esports.json
  ├─ complete_json(抽取+成文prompt, 温度0.1) → _extract_json
  │    └─ 一次调用同时产出：结构化字段 + background/objective/sponsorship 正文
  └─ 写 esports.json
      │
      ▼
esports.json  ← 契约① = campus input 超集（+competition +sponsorship +多天 schedule +type:esports）
      │
      ▼
[进程2] run-planner.mjs (Node)            ← 复用，加 format.mjs + 多天 schedule 调用
  ├─ validateInput(含 esports 枚举)
  ├─ Leader 拆解 → 4 Agent 并行（budget/risk/promo/opslog）
  ├─ format.mjs 校验 competition 自洽 → 告警并入 plan.warnings
  ├─ buildMultiDaySchedule 编排多天赛程（P3）
  ├─ assemblePlan 加"赛制设计""招商方案""AI 应用"三章 → plan.html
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

### 5.3 目录结构（最终改动面）

```
campus-event-planner/
├── extract.py                      ← 新增：LLM 抽取 + 定位/招商正文（单次调用）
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
│   ├── plan.mjs                    ← 改：validateInput 加 'esports'；assemblePlan+renderPlanHtml 加赛制/招商/AI 三章
│   ├── promo.mjs                   ← 改：EVENT_TYPES+TONE 加电竞文案块（不改则 type=esports 硬报错）
│   ├── risk.mjs                    ← 改：MITIGATION_LIB+CATEGORY_KEYWORDS 加电竞类（P2）
│   ├── schedule.mjs                ← 改：新增 buildMultiDaySchedule 支持多日（P3，向后兼容单日）
│   └── budget.mjs                  ← 改（小）：CATEGORY_ORDER 加电竞科目类别
├── scripts/
│   ├── run-planner.mjs             ← 改：传 competition/sponsorship + 调 format.mjs + 多天 schedule
│   └── export_*.py                 ← 不动
└── test/
    ├── format.test.mjs             ← 新增：约 20 条校验用例
    └── schedule-multiday.test.mjs  ← 新增：多天赛程用例
```

**改动面定稿：5 处代码 + 2 处内容创作**

| 类型 | 文件 |
|---|---|
| 代码 | `plan.mjs`、`promo.mjs`、`risk.mjs`、`schedule.mjs`、`run-planner.mjs`、`budget.mjs`（小改） |
| 内容 | `knowledge/预算标准.md`、`knowledge/风险标准.md`（城市级电竞科目/风险措施） |

> 自检结论（读代码验证）：promo.mjs 的 `if(!TONE[type]) throw` 决定其**必改**；risk.mjs 校园缓释库无电竞类决定其**必改**（P2）；schedule.mjs 单日决定其**必改**（P3）；budget.mjs 算术规模无关，仅小改科目类别。

### 5.4 数据契约设计（`esports.json`）

campus 现有 input（`basketball.json` 已验证）+ 扩展：

```jsonc
{
  // ── 已有字段（沿用）──
  "name": "2026 王者荣耀城市高校联赛",
  "type": "esports",              // 新增枚举值
  "organizer": "XX 电竞协会",
  "date": "2026-12-20",
  "venue": "市体育馆",
  "participants": 320,
  "durationDays": 3,
  "background": "…（LLM 写定位正文）",
  "objective": ["…"],
  "budgetCap": 800000,            // 30–100 万
  "budgetItems": [ /* 城市级电竞科目 */ ],
  "risks": [ /* 电竞风险，含 category 由 risk.mjs 识别 */ ],

  // ── 赛程：多天（P3，向后兼容单日 {date,start,end,slots}）──
  "schedule": {
    "days": [
      { "date": "2026-12-20", "start": "09:00", "end": "21:00", "slots": [/* 海选 */] },
      { "date": "2026-12-21", "start": "10:00", "end": "20:00", "slots": [/* 复赛 */] },
      { "date": "2026-12-22", "start": "14:00", "end": "22:00", "slots": [/* 总决赛 */] }
    ]
  },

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
    "summary": "…（LLM 写招商正文）",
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

**① `extract.py`（LLM 抽取 + 成文，单次调用）** — 抄 EKAM_ 模式 + 国内 OpenAI 兼容：

```python
from openai import OpenAI
import os

def complete_json(system, user, max_tokens=4000, temperature=0.1):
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
            last = e
    raise last
```

（`_extract_json` / `is_available` / 重试退避 照搬 EKAM_）

SYSTEM prompt 三分类（必问/可填/自推）+ 成文要求：
- 必问:  name / date / venue / type / budgetCap / participants / 赛制基本盘(teams/groups/bo)
- 可填:  sponsorship / objective / matchDuration
- 自推:  budgetItems(城市级电竞科目) / risks(电竞风险，含 category) / penalties(四类)
- 成文:  background（定位正文）、sponsorship.summary（招商正文）

流程:  is_available() → false 落 default_esports.json；true → complete_json → 校验必问齐全 → 写 esports.json；全链路失败 → 兜底模板（永不 0 份）

**② `lib/format.mjs`（赛制校验器，M5）** — 纯函数：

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

**③ `lib/risk.mjs`（电竞风险库，P2）** — 新增电竞类别与缓释措施：

```
MITIGATION_LIB 新增类别（举例）：
  设备  → ['赛前设备全量巡检并留 10% 备用机', '关键设备双路供电/双机热备']
  网络  → ['现场专线 + 4G 双链路，断网自动切换', '掉线重开规则写入裁判手册']
  竞技公平 → ['代打/外挂启用账号检测与录像回溯', '裁判全程录屏，争议 24h 内裁定']
  直播  → ['推流双路备份，主备切换 < 30s', '关键场次提前彩排导播']

CATEGORY_KEYWORDS 新增关键词：
  设备 ← 设备/故障/硬件/宕机；网络 ← 掉线/断网/延迟/网络
  竞技公平 ← 代打/外挂/作弊/假赛；直播 ← 直播/推流/转播/导播
```

（`assessRisks` 本身零改——它已支持 `category` 字段 + `MITIGATION_LIB[category]` 查表。）

**④ `lib/schedule.mjs`（多天赛程，P3）** — 新增 `buildMultiDaySchedule`，向后兼容单日：

```
buildMultiDaySchedule({ days: [{date,start,end,slots}] })
  → 对每天调 buildSchedule()（单日逻辑复用）
  → 汇总 { days: [...], totalUsedMinutes, warnings[] }
```

（单日 `buildSchedule` 零改，basketball.json 与 105 条旧测试不受影响。）

**⑤ 招商章节（D5）** — 三层来源合成：`event-sponsor-prospectus` 模板骨架 → LLM 填 `sponsorship.summary` 正文 → `tiers` 报价确定性读（不做算术）。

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
| 需求理解 | **LLM（extract.py）** | 一句话 → 结构化 esports.json + 定位/招商正文 |
| 预算测算 | **规则引擎（budget.mjs）** | 明细 × 单价 = 金额，应急金计提 |
| 赛制校验 | **规则引擎（format.mjs）** | 晋级/整除/BO/判罚自洽断言 |
| 风险分级 | **规则引擎（risk.mjs）** | 5×5 矩阵 概率×影响 分级 + 电竞措施库 |
| 招商方案 | **LLM + 知识库（skill）** | 权益结构模板 + 定制填充 |
| 场地真实性 | **人工确认** | 线下场地由主办方核实 |

---

## 六、已定决策（P1/P2/P3）

| # | 决策 | 选定 | 理由 |
|---|---|---|---|
| P1 | 写作落点 | extract.py **单次调用**出字段 + 正文，温度 0.1 | 单次 LLM 成本，正文"初稿"够用，架构最简单 |
| P2 | 电竞风险 | **改 risk.mjs** 加电竞缓释库 + 关键词 | 确定性最强，符合"AI proposes, code guarantees" |
| P3 | 多天赛程 | **改 schedule.mjs** 支持多日 | 城市赛"可落地"几乎必需 |

---

## 七、关键技术风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| `promo.mjs` 无 `esports` TONE 条目硬报错 | **高（已知必改）** | 加 EVENT_TYPES+TONE 电竞文案块，回归测试兜底 |
| 电竞风险误分类到"流程" | 中 | P2 已改 risk.mjs 电竞缓释库 + 关键词 |
| 预算 30–100 万无下限强制 | 中 | format/validate 层加"总额落 [30万,100万]"校验，或标为人工确认 |
| LLM 生成的 `budgetItems` 单价无依据 | 中 | 单价来自 `knowledge/预算标准.md` 参考价，方案标注"参考值，实用前人工校正" |
| 招商内容过虚（纯 LLM 套话） | 中 | skill 的 `event-sponsor-pricing` + `prospectus` 结构约束，强制输出权益分级表 |
| 正文温度 0.1 质量偏平（P1 代价） | 中 | 预留 `LLM_WRITE_*` 写作槽，日后可拆出高温写作调用 |
| 多天赛程改 schedule.mjs 破坏旧测试 | 中 | 新增 `buildMultiDaySchedule`，单日 `buildSchedule` 零改，向后兼容 |
| `validateInput` 加 `esports` 枚举破坏旧测试 | 低 | 枚举用 `includes` 扩展，旧值仍通，105 条回归兜底 |
| 国内 provider 偶发限流/超时 | 低 | 多 provider 降级 + 重试退避 + 确定性兜底，永不 0 份 |

---

## 八、团队协作与版本管理（5 人并行开发）

> v3.1 新增：补齐「5 人如何并行开发、代码放哪、怎么同步」——此前 TDD 只定义"改哪些文件"。

### 8.1 仓库结构（单一仓库）

```
NCDSZ/esports-agent/
├── docs/                          # PRD / TDD / WBS + archive 旧版本
├── campus-event-planner/          # 引擎（唯一真跑；改动面见 §5.3）
├── EKAM_/                         # 参考：LLM 调用模式（只抄不跑，零改动）
├── dev-event-organizer-skills/    # 参考：招商知识源（只读，零改动）
├── scripts/                       # 一次性生成器（export_wbs.py / gantt.py 等）
├── outputs/                       # 已产出产物（WBS xlsx / 甘特图 / 项目 xml）
└── .gitignore
```

- 一个仓库 `NCDSZ/esports-agent` 装全部：`docs/`（文档）+ `campus-event-planner/`（引擎代码）+ `EKAM_` + `dev-event-organizer-skills`（参考来源）+ `scripts/` + `outputs/`。
- 5 人 clone 同一仓库，各改自己的文件（见 8.2），push 上去互相同步。
- 三个参考来源（`campus-event-planner/`、`EKAM_`、`dev-event-organizer-skills`）均已删除内层 `.git` 并纳入本仓库，团队 clone 一次即全有；原独立 remote 仍可追溯（EKAM_→neha23jk/EKAM_、skills→samber/dev-event-organizer-skills）。

### 8.2 分工与文件所有权（对齐 WBS）

| 角色 | 负责人 | 负责文件（只改自己的，避免冲突） |
|---|---|---|
| A 引擎架构 | — | `lib/plan.mjs`、`lib/format.mjs`、`lib/schedule.mjs`、`scripts/run-planner.mjs` |
| B 领域适配 | — | `lib/promo.mjs`、`lib/budget.mjs`、`lib/risk.mjs` |
| C LLM 抽取 | — | `extract.py` |
| D 知识库 | — | `knowledge/*.md`、`examples/esports.json`、`templates/` |
| E 测试集成 | — | `test/*.test.mjs`、`run.sh`、`eval/` |

### 8.3 Git 工作流（GitHub Flow：不直接提交 main）

1. `git pull` —— 拉最新 main
2. `git checkout -b w3.1-validateInput` —— 按工作包编号开分支
3. 改自己负责的文件 → `git add` → `git commit`
4. `git push origin w3.1-validateInput` —— 推分支到 GitHub
5. 在 GitHub 开 Pull Request，请求合并进 main
6. 检查通过后 merge 进 main（A 或组长审）
7. 其他人 `git pull` 拉到最新

**好处**：main 永远可运行；别人的改动不会突然打断你。**代价**：比直接提交多几步。

### 8.4 命名与提交规范

- 分支名：`w{编号}-{简述}`，如 `w3.1-validateInput`、`w6.1-extract`
- 提交信息：`动词: 说明`，如 `feat: plan.mjs 加 esports 枚举`、`test: format 校验 20 条用例`
- 任何 merge 前先跑 `node --test`，全绿再合

### 8.5 冲突处理

- 每人只改自己的文件，冲突少见。
- 遇冲突：`git pull` 后手动解决冲突标记，或找文件负责人协调。

---

## 附录：参与资产（仅此 3 个来源）

| 来源 | 文件 | 作用 |
|---|---|---|
| campus-event-planner | `lib/{budget,risk,schedule,promo}.mjs` | 确定性引擎（预算/风险/日程/宣传，需领域适配） |
| campus-event-planner | `lib/format.mjs`（新建） | 赛制自洽校验 |
| campus-event-planner | `scripts/export_*.py` | Excel/PPT 导出 |
| EKAM_ | `backend/app/services/llm_client.py` | LLM 调用模式（JSON-mode/降级/兜底） |
| EKAM_ | `backend/app/services/blueprint_synth.py` | "确定性先跑 + LLM 增强 + 兜底"模式 |
| dev-event-organizer-skills | `skills/event-sponsor-*` | 招商方案知识源 |
