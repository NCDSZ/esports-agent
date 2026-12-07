/**
 * 总装：把各 Agent 的产出整合成一份策划方案
 *
 * 对应 AgentTeam 的协作模型：Leader 收到活动信息 → 分发给四个专业 Agent →
 * 汇总为 plan 对象 → 渲染单文件 HTML 并通过 CLI 导出 Excel / PPTX 附件。
 */

import { computeBudget, perCapitaCost, money } from './budget.mjs';
import { assessRisks } from './risk.mjs';
import { generatePromo } from './promo.mjs';
import { buildSchedule } from './schedule.mjs';

/** 日期加减天（按 UTC 处理，避免时区把日期算偏一天） */
export function shiftDate(iso, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) throw new Error(`日期格式应为 yyyy-mm-dd，收到 ${iso}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

/** 执行清单：按 T-N 倒排，责任人由各环节推导 */
export function buildChecklist(input) {
  const date = input.date;
  const base = [
    { offset: -14, title: '场地确认与报备', owner: '统筹', output: '场地使用许可' },
    { offset: -12, title: '预算报批', owner: '财务', output: '审批通过的预算表' },
    { offset: -10, title: '赞助与奖品采购下单', owner: '财务', output: '采购订单' },
    { offset: -7, title: '宣传首推（公众号长图）', owner: '宣传', output: '推文链接' },
    { offset: -5, title: '班级群转发 + 海报张贴', owner: '宣传', output: '张贴照片' },
    { offset: -3, title: '报名截止与名单确认', owner: '统筹', output: '参赛/参与名单' },
    { offset: -2, title: '物料验收与器材调试', owner: '后勤', output: '物料清点表' },
    { offset: -1, title: '现场彩排与分工确认', owner: '统筹', output: '彩排记录' },
    { offset: 0, title: '活动执行', owner: '全体', output: '现场签到表' },
    { offset: 1, title: '复盘会与费用结算', owner: '统筹', output: '复盘纪要与决算表' },
  ];
  return base.map((b) => ({
    ...b,
    date: shiftDate(date, b.offset),
    label: b.offset === 0 ? 'T0' : b.offset < 0 ? `T${b.offset}` : `T+${b.offset}`,
  }));
}

/**
 * 校验必填项。任何一项缺失都一次性报全，避免"改一处跑一次"。
 */
export function validateInput(input = {}) {
  const errors = [];
  if (!input.name) errors.push('缺少活动名称 name');
  if (!input.date) errors.push('缺少活动日期 date');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.date))) errors.push(`date 应为 yyyy-mm-dd，收到 ${input.date}`);
  if (!input.venue) errors.push('缺少活动场地 venue');
  if (!input.type) errors.push('缺少活动类型 type');
  else if (!['sports', 'culture', 'tech', 'volunteer'].includes(input.type)) errors.push(`type 取值不支持：${input.type}`);
  if (!Number.isFinite(Number(input.participants)) || Number(input.participants) <= 0) errors.push('participants 必须为正数');
  if (!Array.isArray(input.budgetItems) || input.budgetItems.length === 0) errors.push('budgetItems 至少需要一项');
  if (!Array.isArray(input.risks) || input.risks.length === 0) errors.push('risks 至少需要一条');
  if (errors.length) {
    const err = new Error(errors.join('；'));
    err.code = 'INPUT_INVALID';
    throw err;
  }
}

/**
 * 各专业 Agent 的产出。拆成独立函数，编排器才能把它们当作可并行调度的任务。
 * @param {object} input 见 examples/basketball.json
 */
export function buildParts(input = {}) {
  const {
    name,
    type,
    organizer = '计算机学院学生会',
    grade = '2026 级',
    date,
    venue,
    participants = 0,
    schedule = null,
    promoOverrides = {},
  } = input;

  const budget = computeBudget(input.budgetItems ?? [], { budgetCap: input.budgetCap ?? null });
  const risk = assessRisks(input.risks ?? []);
  const promo = generatePromo({
    name,
    type,
    grade,
    date,
    venue,
    participants,
    deadline: shiftDate(date, -3),
    daysLeft: promoOverrides.daysLeft,
    organizer,
  });
  const agenda = schedule
    ? buildSchedule(schedule)
    : { date, window: null, usedMinutes: 0, utilization: 0, rows: [], warnings: ['未提供日程，已跳过排期'] };

  return { budget, risk, promo, agenda };
}

/**
 * 生成完整方案
 * @param {object} input 见 examples/basketball.json
 */
export function buildPlan(input = {}) {
  validateInput(input);
  return assemblePlan(input, buildParts(input));
}

/**
 * 总装：把已算好的部件合成方案对象。
 * @param {object} input 原始输入
 * @param {{budget:object,risk:object,promo:object,agenda:object}} parts
 */
export function assemblePlan(input = {}, parts = {}) {
  const {
    name,
    type,
    organizer = '计算机学院学生会',
    grade = '2026 级',
    date,
    venue,
    participants = 0,
    durationDays = 1,
    background = '',
    objective = [],
  } = input;

  if (!name) throw new Error('缺少活动名称 name');
  if (!date) throw new Error('缺少活动日期 date');
  if (!venue) throw new Error('缺少活动场地 venue');

  const { budget, risk, promo, agenda } = parts;
  for (const [k, v] of Object.entries({ budget, risk, promo, agenda })) {
    if (!v) throw new Error(`缺少部件：${k}`);
  }

  return {
    meta: {
      name,
      type,
      typeLabel: promo.typeLabel,
      organizer,
      grade,
      date,
      venue,
      participants,
      durationDays,
      generatedAt: new Date().toISOString(),
    },
    overview: {
      background,
      objective: Array.isArray(objective) ? objective : [objective].filter(Boolean),
      keyNumbers: [
        { label: '预计参与人数', value: `${participants} 人` },
        { label: '预算总额', value: `¥${budget.total.toFixed(2)}` },
        { label: '人均成本', value: `¥${perCapitaCost(budget.total, participants) ?? '—'}` },
        { label: '风险项', value: `${risk.summary.total} 条（高 ${risk.summary.high}）` },
      ],
    },
    schedule: agenda,
    budget,
    risk,
    promo,
    checklist: buildChecklist(input),
    warnings: [...budget.warnings, ...risk.warnings, ...agenda.warnings],
  };
}

/* ------------------------------------------------------------------ */
/* 渲染单文件 HTML                                                     */
/* ------------------------------------------------------------------ */

const LEVEL_COLOR = { high: '#d93a3a', medium: '#d98200', low: '#1a9d64' };

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const yuan = (n) => `¥${Number(n).toFixed(2)}`;

export function renderPlanHtml(plan) {
  const { meta, overview, schedule, budget, risk, promo, checklist, warnings } = plan;

  const budgetRows = budget.rows
    .map(
      (r) => `<tr><td>${r.index}</td><td>${escapeHtml(r.category)}</td><td>${escapeHtml(r.name)}</td>
      <td class="num">${r.qty}${escapeHtml(r.unit)}</td><td class="num">${yuan(r.unitPrice)}</td>
      <td class="num strong">${yuan(r.amount)}</td></tr>`,
    )
    .join('');

  const catBars = budget.byCategory
    .map(
      (c) => `<div class="bar-row"><span class="bar-label">${escapeHtml(c.category)}</span>
        <div class="bar"><i style="width:${Math.min(100, c.ratio)}%"></i></div>
        <span class="bar-val">${c.ratio}%</span></div>`,
    )
    .join('');

  const scheduleRows = schedule.rows
    .map(
      (r) => `<tr class="${r.kind === 'break' ? 'muted' : ''}"><td class="mono">${r.start}–${r.end}</td>
      <td>${escapeHtml(r.title)}</td><td class="num">${r.minutes}′</td>
      <td>${escapeHtml(r.owner)}</td><td>${escapeHtml(r.output)}</td></tr>`,
    )
    .join('');

  const riskRows = risk.rows
    .map(
      (r) => `<tr><td>${r.index}</td><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.category)}</td>
      <td class="num">${r.probability}×${r.impact}=${r.score}</td>
      <td><span class="pill" style="background:${LEVEL_COLOR[r.level]}1a;color:${LEVEL_COLOR[r.level]}">${r.levelLabel}</span></td>
      <td>${escapeHtml(r.owner)}</td>
      <td><ul class="tight">${r.mitigations.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul></td></tr>`,
    )
    .join('');

  const checklistRows = checklist
    .map(
      (c) => `<tr><td class="mono">${c.label}</td><td class="mono">${c.date}</td>
      <td>${escapeHtml(c.title)}</td><td>${escapeHtml(c.owner)}</td><td>${escapeHtml(c.output)}</td></tr>`,
    )
    .join('');

  const channelRows = promo.channels
    .map((c) => `<tr><td>${escapeHtml(c.channel)}</td><td>${escapeHtml(c.format)}</td><td>${escapeHtml(c.publishAt)}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(meta.name)} · 活动策划方案</title>
<style>
:root{--ink:#1f2733;--muted:#6b7789;--line:#e3e8f0;--brand:#2f6fed;--bg:#f6f8fc;--card:#fff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px 72px}
header.hero{background:linear-gradient(135deg,#2f6fed,#6a9bff);color:#fff;padding:44px 0 38px;margin-bottom:28px}
header.hero .wrap{padding-bottom:0}
.hero h1{margin:0 0 8px;font-size:28px;letter-spacing:.5px}
.hero p{margin:0;opacity:.92;font-size:14px}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.chip{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);padding:4px 12px;border-radius:999px;font-size:12.5px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px 24px;margin-bottom:18px;box-shadow:0 1px 2px rgba(16,30,54,.04),0 8px 20px rgba(16,30,54,.04)}
h2{font-size:18px;margin:0 0 14px;padding-left:10px;border-left:4px solid var(--brand);line-height:1.3}
h3{font-size:15px;margin:18px 0 8px;color:var(--muted);font-weight:600}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{background:#f2f5fa;font-weight:600;color:#48546a;font-size:12.5px;white-space:nowrap}
td.num,th.num{text-align:right;white-space:nowrap}
td.strong{font-weight:700;color:var(--brand)}
td.mono,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}
tr.muted td{color:var(--muted);background:#fafbfd}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card{background:#f8faff;border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.card span{display:block;font-size:12px;color:var(--muted)}
.card b{font-size:19px}
.bar-row{display:grid;grid-template-columns:72px 1fr 48px;align-items:center;gap:10px;margin:6px 0;font-size:13px}
.bar{height:10px;background:#eef2f9;border-radius:999px;overflow:hidden}
.bar i{display:block;height:100%;background:linear-gradient(90deg,#2f6fed,#7aa7ff)}
.bar-val{text-align:right;color:var(--muted)}
ul.tight{margin:0;padding-left:18px}
ul.tight li{margin:2px 0}
.promo{background:#fffdf7;border:1px dashed #e8d9b0;border-radius:12px;padding:18px 20px}
.promo .headline{font-size:22px;font-weight:800;letter-spacing:.5px}
.promo .subhead{color:var(--muted);margin:6px 0 12px}
.promo .hook{color:#8a6d1f;font-size:14px;margin:4px 0}
.promo .hook::before{content:"「";opacity:.5}
.promo .hook::after{content:"」";opacity:.5}
.tags{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.tag{background:#eef4ff;color:var(--brand);border-radius:6px;padding:2px 8px;font-size:12px}
.warn{background:#fff8f0;border:1px solid #f0dcc0;color:#8a5a12;border-radius:10px;padding:12px 16px;font-size:13.5px}
.warn ul{margin:6px 0 0;padding-left:18px}
footer{text-align:center;color:var(--muted);font-size:12.5px;padding:20px 0}
@media print{body{background:#fff}section{box-shadow:none;break-inside:avoid}header.hero{background:#2f6fed!important;-webkit-print-color-adjust:exact}}
</style>
</head>
<body>
<header class="hero">
  <div class="wrap">
    <h1>${escapeHtml(meta.name)}</h1>
    <p>${escapeHtml(meta.typeLabel)} · 主办：${escapeHtml(meta.organizer)} · ${escapeHtml(meta.date)} · ${escapeHtml(meta.venue)}</p>
    <div class="chips">
      <span class="chip">预计 ${meta.participants} 人</span>
      <span class="chip">预算 ${yuan(budget.total)}</span>
      <span class="chip">${meta.durationDays} 天</span>
      <span class="chip">风险 ${risk.summary.total} 条</span>
    </div>
  </div>
</header>

<div class="wrap">
  <section>
    <h2>一、活动概览</h2>
    <p>${escapeHtml(overview.background) || '（未填写背景）'}</p>
    <div class="cards">
      ${overview.keyNumbers.map((k) => `<div class="card"><span>${escapeHtml(k.label)}</span><b>${escapeHtml(k.value)}</b></div>`).join('')}
    </div>
    ${overview.objective.length ? `<h3>活动目标</h3><ul class="tight">${overview.objective.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>` : ''}
  </section>

  ${warnings.length ? `<section><h2>需要关注</h2><div class="warn"><ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></div></section>` : ''}

  <section>
    <h2>二、当日日程${schedule.window ? `（${schedule.window.start}–${schedule.window.end}，占用 ${schedule.utilization}%）` : ''}</h2>
    ${schedule.rows.length ? `<table>
      <thead><tr><th>时间</th><th>环节</th><th class="num">时长</th><th>责任人</th><th>交付物</th></tr></thead>
      <tbody>${scheduleRows}</tbody></table>` : '<p>（未提供日程）</p>'}
  </section>

  <section>
    <h2>三、预算测算</h2>
    <table>
      <thead><tr><th>#</th><th>类别</th><th>项目</th><th class="num">数量</th><th class="num">单价</th><th class="num">金额</th></tr></thead>
      <tbody>${budgetRows}</tbody>
    </table>
    <h3>类别占比</h3>
    ${catBars}
    <h3>合计</h3>
    <div class="cards">
      <div class="card"><span>明细小计</span><b>${yuan(budget.subtotal)}</b></div>
      <div class="card"><span>应急备用金（${Math.round(budget.contingencyRate * 100)}%）</span><b>${yuan(budget.contingency)}</b></div>
      <div class="card"><span>预算总额</span><b>${yuan(budget.total)}</b></div>
    </div>
  </section>

  <section>
    <h2>四、风险预案</h2>
    <p>高 ${risk.summary.high} 条 · 中 ${risk.summary.medium} 条 · 低 ${risk.summary.low} 条（按 5×5 矩阵，分值为概率×影响）</p>
    <table>
      <thead><tr><th>#</th><th>风险</th><th>类别</th><th class="num">分值</th><th>等级</th><th>责任人</th><th>缓释措施</th></tr></thead>
      <tbody>${riskRows}</tbody>
    </table>
  </section>

  <section>
    <h2>五、宣传方案</h2>
    <div class="promo">
      <div class="headline">${escapeHtml(promo.headline)}</div>
      <div class="subhead">${escapeHtml(promo.subhead)}</div>
      ${promo.hooks.map((h) => `<div class="hook">${escapeHtml(h)}</div>`).join('')}
      <p style="margin:14px 0 0"><b>${escapeHtml(promo.cta)}</b>${promo.urgency ? `　<span style="color:#d98200">${escapeHtml(promo.urgency)}</span>` : ''}</p>
      <div class="tags">${promo.hashtags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
    </div>
    <h3>渠道投放排期</h3>
    <table><thead><tr><th>渠道</th><th>规格</th><th>投放时间</th></tr></thead><tbody>${channelRows}</tbody></table>
  </section>

  <section>
    <h2>六、执行清单</h2>
    <table>
      <thead><tr><th>节点</th><th>日期</th><th>事项</th><th>责任</th><th>交付物</th></tr></thead>
      <tbody>${checklistRows}</tbody>
    </table>
  </section>

  <footer>
    ${escapeHtml(meta.organizer)} · 方案生成时间 ${escapeHtml(meta.generatedAt.slice(0, 19).replace('T', ' '))}<br/>
    由 AI 校园活动策划团队（WorkSwarm 多智能体）生成，附件另含预算 Excel、风险 Excel、宣传 PPTX
  </footer>
</div>
</body>
</html>`;
}
