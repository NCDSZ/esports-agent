import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { shiftDate, buildChecklist, validateInput, buildPlan, buildParts, assemblePlan, renderPlanHtml, escapeHtml } from '../lib/plan.mjs';

const EXAMPLE = JSON.parse(readFileSync(fileURLToPath(new URL('../examples/basketball.json', import.meta.url)), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(EXAMPLE));

test('shiftDate 跨月与跨年都算对', () => {
  assert.equal(shiftDate('2026-11-20', -14), '2026-11-06');
  assert.equal(shiftDate('2026-11-20', 11), '2026-12-01');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
});

test('shiftDate 格式非法时报错', () => {
  assert.throws(() => shiftDate('2026/11/20', 1), /日期格式应为 yyyy-mm-dd/);
});

test('buildChecklist 固定 10 项，T-14 起 T+1 止', () => {
  const list = buildChecklist(clone());
  assert.equal(list.length, 10);
  assert.deepEqual([list[0].label, list[9].label], ['T-14', 'T+1']);
  assert.equal(list[0].date, '2026-11-06');
  assert.equal(list[8].label, 'T0');
  assert.equal(list[9].date, '2026-11-21');
});

test('buildChecklist 每项都有责任人与可检查的交付物', () => {
  for (const c of buildChecklist(clone())) {
    assert.ok(c.owner && c.owner !== '大家', `${c.title} 缺责任人`);
    assert.ok(c.output && c.output.length >= 3, `${c.title} 缺交付物`);
  }
});

test('validateInput 一次报出全部缺失项', () => {
  try {
    validateInput({});
    assert.fail('应当抛错');
  } catch (e) {
    assert.equal(e.code, 'INPUT_INVALID');
    const parts = e.message.split('；');
    assert.ok(parts.length >= 6, `应报出多项，实际 ${parts.length}`);
    assert.ok(e.message.includes('name'));
    assert.ok(e.message.includes('venue'));
  }
});

test('validateInput 类型与日期格式非法时报错', () => {
  assert.throws(() => validateInput({ ...clone(), type: 'party' }), /type 取值不支持/);
  assert.throws(() => validateInput({ ...clone(), date: '2026/11/20' }), /date 应为 yyyy-mm-dd/);
  assert.throws(() => validateInput({ ...clone(), participants: 0 }), /participants 必须为正数/);
  assert.throws(() => validateInput({ ...clone(), budgetItems: [] }), /budgetItems 至少需要一项/);
  assert.throws(() => validateInput({ ...clone(), risks: [] }), /risks 至少需要一条/);
});

test('validateInput 示例输入合法', () => {
  assert.doesNotThrow(() => validateInput(clone()));
});

test('buildParts 一次产出四个部件', () => {
  const p = buildParts(clone());
  assert.deepEqual(Object.keys(p).sort(), ['agenda', 'budget', 'promo', 'risk']);
});

test('buildPlan 总装后关键数字自洽', () => {
  const plan = buildPlan(clone());
  assert.equal(plan.meta.name, EXAMPLE.name);
  assert.equal(plan.meta.typeLabel, '体育竞技');
  assert.equal(plan.budget.rows.length, EXAMPLE.budgetItems.length);
  assert.equal(plan.risk.summary.total, EXAMPLE.risks.length);
  assert.equal(plan.checklist.length, 10);
  // 人均成本 = 总额 / 人数
  const per = plan.overview.keyNumbers.find((k) => k.label === '人均成本');
  const expected = Math.round((plan.budget.total / EXAMPLE.participants + Number.EPSILON) * 100) / 100;
  assert.equal(per.value, `¥${expected}`);
});

test('buildPlan 汇总三类告警，不吞掉任何一类', () => {
  const plan = buildPlan(clone());
  assert.deepEqual(plan.warnings, [...plan.budget.warnings, ...plan.risk.warnings, ...plan.schedule.warnings]);
});

test('buildPlan 未提供日程时不报错，只给出跳过提示', () => {
  const inp = clone();
  delete inp.schedule;
  const plan = buildPlan(inp);
  assert.equal(plan.schedule.rows.length, 0);
  assert.deepEqual(plan.schedule.warnings, ['未提供日程，已跳过排期']);
});

test('buildPlan 缺少部件时 assemblePlan 抛错', () => {
  const parts = buildParts(clone());
  assert.throws(() => assemblePlan(clone(), { ...parts, budget: undefined }), /缺少部件：budget/);
});

test('escapeHtml 转义五个危险字符', () => {
  assert.equal(escapeHtml(`<img src="x" onerror='1'>&`), '&lt;img src=&quot;x&quot; onerror=&#39;1&#39;&gt;&amp;');
  assert.equal(escapeHtml(null), '');
});

test('renderPlanHtml 含六个章节标题', () => {
  const html = renderPlanHtml(buildPlan(clone()));
  for (const h of ['一、活动概览', '二、当日日程', '三、预算测算', '四、风险预案', '五、宣传方案', '六、执行清单']) {
    assert.ok(html.includes(h), `缺少章节：${h}`);
  }
  assert.ok(html.includes('<!DOCTYPE html>'));
});

test('renderPlanHtml 对活动名做转义，注入不生效', () => {
  const inp = clone();
  inp.name = '<script>alert(1)</script>篮球赛';
  const html = renderPlanHtml(buildPlan(inp));
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;篮球赛'));
});

test('renderPlanHtml 带 print 样式，可直接打印', () => {
  const html = renderPlanHtml(buildPlan(clone()));
  assert.ok(html.includes('@media print'));
});

test('renderPlanHtml 预算合计与总额一致', () => {
  const plan = buildPlan(clone());
  const html = renderPlanHtml(plan);
  assert.ok(html.includes(`¥${plan.budget.total.toFixed(2)}`));
});
