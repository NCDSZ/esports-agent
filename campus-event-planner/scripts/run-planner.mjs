#!/usr/bin/env node
/**
 * AI 校园活动策划团队 —— 多 Agent 编排器
 *
 * 协作模型（Leader + 5 个专业 Agent）：
 *   Leader     拆解任务、下发输入、汇总产出、兜底告警
 *   Planner    撰写活动概览与执行清单
 *   Budget     预算测算（lib/budget.mjs）
 *   Risk       风险评估（lib/risk.mjs）
 *   Promo      宣传文案（lib/promo.mjs）
 *   OpsLog     日程编排（lib/schedule.mjs）
 *   Exporter   导出 Excel / PPTX 附件（scripts/export_*.py）
 *
 * 用法：
 *   node scripts/run-planner.mjs --input examples/basketball.json --out output
 *   node scripts/run-planner.mjs --input examples/basketball.json --out output --json
 *   node scripts/run-planner.mjs --input examples/basketball.json --out output --skip-excel --skip-pptx
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseArgs, CliError, EXIT } from '../lib/cli.mjs';
import { validateInput, assemblePlan, buildChecklist, renderPlanHtml } from '../lib/plan.mjs';
import { computeBudget, perCapitaCost } from '../lib/budget.mjs';
import { assessRisks } from '../lib/risk.mjs';
import { generatePromo } from '../lib/promo.mjs';
import { buildSchedule } from '../lib/schedule.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PYTHON = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'py' : 'python3');
const LOG = [];

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */

const now = () => process.hrtime.bigint();
const msSince = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;

/** 记录一个 Agent 的执行：状态、耗时、产出物、告警 */
async function runAgent({ agent, role, task, dependsOn = [] }, fn) {
  const t0 = now();
  const rec = { seq: LOG.length + 1, agent, role, task, dependsOn, status: 'ok', ms: 0, artifacts: [], warnings: [], error: '' };
  try {
    const out = await fn();
    if (out?.artifacts) rec.artifacts = out.artifacts;
    if (out?.warnings?.length) rec.warnings = out.warnings;
    if (out?.note) rec.note = out.note;
    return out?.value;
  } catch (e) {
    rec.status = 'failed';
    rec.error = e.message;
    throw e;
  } finally {
    rec.ms = Math.round(msSince(t0) * 10) / 10;
    LOG.push(rec);
  }
}

/** 调子进程，收集 stdout/stderr，非零退出即抛出 */
function execFile(cmd, args, opts = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => {
      if (e.code === 'ENOENT') reject(new Error(`找不到可执行程序「${cmd}」，请安装 Python 3 或设置环境变量 PYTHON_BIN`));
      else reject(e);
    });
    child.on('close', (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(`${cmd} ${args.join(' ')} 退出码 ${code}\n${stderr || stdout}`));
    });
  });
}

function helpText() {
  return `AI 校园活动策划团队 · 多 Agent 编排器

用法：
  node scripts/run-planner.mjs --input <活动输入.json> [--out <输出目录>] [选项]

选项：
  --input <path>   活动输入 JSON（必填），样例见 examples/basketball.json
  --out <dir>      输出目录，默认 output
  --skip-excel     跳过 Excel 导出（无 Python 环境时使用）
  --skip-pptx      跳过 PPTX 导出
  --json           以纯 JSON 打印执行结果（便于脚本消费）
  --verbose        打印每个 Agent 的明细
  --help           显示本帮助

退出码：
  0 成功   2 参数或输入有误   3 运行期失败（如导出子进程报错）
`;
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

async function main() {
  let flags;
  try {
    ({ flags } = parseArgs(process.argv.slice(2)));
  } catch (e) {
    process.stderr.write(`${e.message}\n\n${helpText()}`);
    return EXIT.INPUT;
  }

  if (flags.help) {
    process.stdout.write(helpText());
    return EXIT.OK;
  }
  if (!flags.input) {
    process.stderr.write(`缺少必填参数 --input\n\n${helpText()}`);
    return EXIT.INPUT;
  }

  const inputPath = resolve(process.cwd(), String(flags.input));
  // 默认落到手册要求的作品文件夹名，避免交付时再挪一次文件
  const outDir = resolve(process.cwd(), String(flags.out ?? 'Agent办公实践AI校园活动策划团队实践作品'));
  const verbose = Boolean(flags.verbose);

  // ---- 读取输入 ----
  let input;
  try {
    input = JSON.parse(await readFile(inputPath, 'utf8'));
  } catch (e) {
    process.stderr.write(`读取输入失败：${inputPath}\n${e.message}\n`);
    return EXIT.INPUT;
  }

  try {
    validateInput(input);
  } catch (e) {
    process.stderr.write(`输入校验未通过：\n- ${e.message.split('；').join('\n- ')}\n`);
    return EXIT.INPUT;
  }

  await mkdir(outDir, { recursive: true });

  const trace = [];
  const say = (s) => { if (verbose) process.stderr.write(`${s}\n`); else trace.push(s); };

  try {
    // ---- Leader：拆解任务 ----
    const brief = await runAgent(
      { agent: 'Leader', role: '统筹', task: '拆解活动需求，形成下发各 Agent 的任务单' },
      async () => {
        const briefObj = {
          name: input.name,
          type: input.type,
          date: input.date,
          venue: input.venue,
          participants: input.participants,
          budgetCap: input.budgetCap ?? null,
          budgetItemCount: input.budgetItems.length,
          riskCount: input.risks.length,
          scheduleSlots: input.schedule?.slots?.length ?? 0,
          assign: [
            { to: 'Planner', deliverable: '活动概览、活动目标、执行清单' },
            { to: 'Budget', deliverable: '预算明细、类别占比、人均成本' },
            { to: 'Risk', deliverable: '风险清单、等级、缓释措施' },
            { to: 'Promo', deliverable: '宣传主标题、副标题、钩子、渠道排期' },
            { to: 'OpsLog', deliverable: '当日日程表（含午休、占用率）' },
          ],
        };
        return { value: briefObj, artifacts: [], note: `下发 ${briefObj.assign.length} 个任务` };
      },
    );
    say(`[1/6] Leader：已下发 ${brief.assign.length} 个任务`);

    // ---- 四个专业 Agent 并行 ----
    const [budget, risk, promo, agenda] = await Promise.all([
      runAgent({ agent: 'Budget', role: '预算', task: '按明细测算预算、计提应急金、校验上限', dependsOn: ['Leader'] }, async () => {
        const value = computeBudget(input.budgetItems, { budgetCap: input.budgetCap ?? null });
        return { value, artifacts: ['预算明细表'], warnings: value.warnings };
      }),
      runAgent({ agent: 'Risk', role: '风控', task: '5×5 矩阵评估风险并匹配缓释措施', dependsOn: ['Leader'] }, async () => {
        const value = assessRisks(input.risks);
        return { value, artifacts: ['风险清单', '风险矩阵'], warnings: value.warnings };
      }),
      runAgent({ agent: 'Promo', role: '文案', task: '生成宣传主视觉文案与渠道排期', dependsOn: ['Leader'] }, async () => {
        const value = generatePromo({
          name: input.name,
          type: input.type,
          grade: input.grade,
          date: input.date,
          venue: input.venue,
          participants: input.participants,
          deadline: shiftForPromo(input.date),
          daysLeft: input.promoOverrides?.daysLeft,
          organizer: input.organizer,
        });
        return { value, artifacts: ['宣传文案', '渠道排期'] };
      }),
      runAgent({ agent: 'OpsLog', role: '流程', task: '编排当日日程，自动避让午休', dependsOn: ['Leader'] }, async () => {
        const value = input.schedule
          ? buildSchedule(input.schedule)
          : { date: input.date, window: null, usedMinutes: 0, utilization: 0, rows: [], warnings: ['未提供日程，已跳过排期'] };
        return { value, artifacts: value.rows.length ? ['当日日程表'] : [], warnings: value.warnings };
      }),
    ]);
    say('[2/6] Budget / Risk / Promo / OpsLog：四个 Agent 并行完成');

    // ---- Leader：汇总 ----
    const plan = await runAgent(
      { agent: 'Leader', role: '统筹', task: '汇总四个 Agent 产出，生成策划方案与 HTML', dependsOn: ['Budget', 'Risk', 'Promo', 'OpsLog'] },
      async () => {
        const value = assemblePlan(input, { budget, risk, promo, agenda });
        value.checklist = buildChecklist(input);
        const abs = join(outDir, 'plan.html');
        await writeFile(abs, renderPlanHtml(value), 'utf8');
        return { value, artifacts: ['plan.html'], warnings: value.warnings, note: 'HTML 单文件，可直接打印' };
      },
    );
    say(`[3/6] Leader：汇总完成，告警 ${plan.warnings.length} 条`);

    // ---- 落盘结构化数据，供导出脚本消费 ----
    const planJsonPath = join(outDir, 'plan.json');
    await writeFile(planJsonPath, JSON.stringify({ input, plan, log: LOG }, null, 2), 'utf8');

    // ---- 导出台账 ----
    const artifacts = ['plan.html', 'plan.json'];

    const stages = [
      { name: 'Budget', file: 'scripts/export_excel_budget.py', out: '预算表.xlsx', skip: flags['skip-excel'], agent: 'Budget' },
      { name: 'Risk', file: 'scripts/export_excel_risk.py', out: '风险预案.xlsx', skip: flags['skip-excel'], agent: 'Risk' },
      { name: 'Promo', file: 'scripts/export_pptx_promo.py', out: '宣传方案.pptx', skip: flags['skip-pptx'], agent: 'Promo' },
    ];

    for (const s of stages) {
      if (s.skip) {
        LOG.push({ seq: LOG.length + 1, agent: 'Exporter', role: '导出', task: `导出 ${s.out}`, dependsOn: [s.agent], status: 'skipped', ms: 0, artifacts: [], warnings: ['按参数跳过'], error: '' });
        say(`[-] ${s.out}：按参数跳过`);
        continue;
      }
      await runAgent(
        { agent: 'Exporter', role: '导出', task: `导出 ${s.out}`, dependsOn: [s.agent] },
        async () => {
          const { stdout } = await execFile(PYTHON, [s.file, planJsonPath, outDir]);
          artifacts.push(s.out);
          return { value: stdout, artifacts: [s.out], note: stdout.trim().split('\n').pop() };
        },
      );
      say(`[+] ${s.out}：已导出`);
    }

    // ---- 执行日志 ----
    await writeFile(join(outDir, 'run-log.json'), JSON.stringify({ generatedAt: new Date().toISOString(), input: inputPath, log: LOG }, null, 2), 'utf8');
    await writeFile(join(outDir, 'run-log.md'), renderRunLog(LOG, plan), 'utf8');
    artifacts.push('run-log.json', 'run-log.md');

    const totalMs = LOG.reduce((s, r) => s + r.ms, 0);
    const result = {
      ok: true,
      name: plan.meta.name,
      outDir,
      artifacts,
      warnings: plan.warnings,
      stats: {
        budgetTotal: plan.budget.total,
        perCapita: perCapitaCost(plan.budget.total, plan.meta.participants),
        risk: plan.risk.summary,
        scheduleUtilization: plan.schedule.utilization,
        agentStages: LOG.length,
        agentMs: Math.round(totalMs),
      },
    };

    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      printHuman(result, plan, LOG, verbose ? [] : trace);
    }
    return EXIT.OK;
  } catch (e) {
    await writeFile(join(outDir, 'run-log.json'), JSON.stringify({ generatedAt: new Date().toISOString(), ok: false, error: e.message, log: LOG }, null, 2), 'utf8').catch(() => {});
    process.stderr.write(`\n执行失败：${e.message}\n`);
    return e instanceof CliError ? e.code : EXIT.RUNTIME;
  }
}

/** 宣传报名截止 = 活动前 3 天，与 lib/plan.mjs 保持一致 */
function shiftForPromo(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 3);
  return dt.toISOString().slice(0, 10);
}

function printHuman(r, plan, log, buffered) {
  const lines = [];
  if (buffered.length) lines.push(...buffered, '');
  lines.push('='.repeat(62));
  lines.push(`  ${plan.meta.name}`);
  lines.push(`  ${plan.meta.typeLabel} · ${plan.meta.date} · ${plan.meta.venue}`);
  lines.push('='.repeat(62));
  lines.push('');
  lines.push('Agent 执行轨迹');
  lines.push('-'.repeat(62));
  for (const rec of log) {
    const mark = rec.status === 'ok' ? 'OK  ' : rec.status === 'skipped' ? 'SKIP' : 'FAIL';
    lines.push(`  ${mark} ${rec.agent.padEnd(9)} ${String(rec.ms).padStart(7)}ms  ${rec.task}`);
  }
  lines.push('');
  lines.push('关键数字');
  lines.push('-'.repeat(62));
  lines.push(`  预算总额    ¥${plan.budget.total.toFixed(2)}（明细 ${plan.budget.subtotal.toFixed(2)} + 应急 ${plan.budget.contingency.toFixed(2)}）`);
  lines.push(`  人均成本    ¥${r.stats.perCapita ?? '—'}（${plan.meta.participants} 人）`);
  lines.push(`  风险        高 ${plan.risk.summary.high} / 中 ${plan.risk.summary.medium} / 低 ${plan.risk.summary.low}`);
  lines.push(`  日程占用    ${plan.schedule.utilization}%（${plan.schedule.usedMinutes} 分钟）`);
  lines.push('');
  if (plan.warnings.length) {
    lines.push(`需要关注（${plan.warnings.length} 条）`);
    lines.push('-'.repeat(62));
    for (const w of plan.warnings) lines.push(`  ! ${w}`);
    lines.push('');
  }
  lines.push('产出物');
  lines.push('-'.repeat(62));
  for (const a of r.artifacts) lines.push(`  ${join(r.outDir, a)}`);
  lines.push('');
  lines.push(`共 ${log.length} 个 Agent 阶段，累计 ${r.stats.agentMs}ms`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

function renderRunLog(log, plan) {
  const rows = log
    .map((r) => `| ${r.seq} | ${r.agent} | ${r.role} | ${r.task} | ${r.dependsOn.join('、') || '—'} | ${r.status} | ${r.ms} | ${r.artifacts.join('、') || '—'} |`)
    .join('\n');
  const warns = plan.warnings.length ? plan.warnings.map((w) => `- ${w}`).join('\n') : '- 无';
  return `# 执行日志 · ${plan.meta.name}

生成时间：${plan.meta.generatedAt}

生成方式：\`node scripts/run-planner.mjs --input <活动输入.json> --out output\`

## Agent 调度轨迹

| # | Agent | 职责 | 任务 | 依赖 | 状态 | 耗时(ms) | 产出 |
|---|---|---|---|---|---|---|---|
${rows}

## 汇总告警

${warns}

## 产出物

- \`plan.html\` —— 完整策划方案（单文件，可直接打印）
- \`plan.json\` —— 结构化方案数据
- \`预算表.xlsx\` —— 预算明细 + 类别占比图
- \`风险预案.xlsx\` —— 风险清单 + 5×5 矩阵
- \`宣传方案.pptx\` —— 宣传文案与投放排期
- \`run-log.json\` / \`run-log.md\` —— 本文件
`;
}

main().then((code) => process.exit(code));
