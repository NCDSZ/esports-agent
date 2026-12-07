import test from 'node:test';
import assert from 'node:assert/strict';

import { riskLevel, classifyRisk, assessRisks, riskMatrix } from '../lib/risk.mjs';

test('riskLevel 15 分及以上判为高', () => {
  assert.deepEqual(riskLevel(5, 3), { score: 15, level: 'high', label: '高' });
  assert.equal(riskLevel(5, 5).level, 'high');
});

test('riskLevel 8~14 分判为中', () => {
  assert.equal(riskLevel(4, 2).level, 'medium');
  assert.equal(riskLevel(2, 4).level, 'medium');
  assert.equal(riskLevel(2, 4).score, 8);
  assert.equal(riskLevel(2, 5).score, 10);
});

test('riskLevel 7 分及以下判为低', () => {
  assert.equal(riskLevel(3, 2).level, 'low');
  assert.equal(riskLevel(1, 1).level, 'low');
});

test('riskLevel 边界 14 与 15 分属不同等级', () => {
  assert.equal(riskLevel(2, 5).score, 10);
  assert.equal(riskLevel(3, 5).score, 15);
  assert.equal(riskLevel(2, 5).level, 'medium');
  assert.equal(riskLevel(3, 5).level, 'high');
});

test('riskLevel 分值越界报错，不静默钳制', () => {
  assert.throws(() => riskLevel(0, 3), /取值应在 1~5/);
  assert.throws(() => riskLevel(6, 3), /取值应在 1~5/);
  assert.throws(() => riskLevel(3, 0), /取值应在 1~5/);
});

test('riskLevel 非数字报错', () => {
  assert.throws(() => riskLevel('高', 3), /必须是数字/);
  assert.throws(() => riskLevel(3, undefined), /必须是数字/);
});

test('classifyRisk 七类关键词均可命中', () => {
  assert.equal(classifyRisk('比赛日降雨导致场地湿滑'), '天气');
  assert.equal(classifyRisk('球员对抗中扭伤脚踝'), '安全');
  assert.equal(classifyRisk('裁判临时缺员'), '人员');
  assert.equal(classifyRisk('奖品采购超支'), '财务');
  assert.equal(classifyRisk('海报被清理导致曝光不足'), '宣传');
  assert.equal(classifyRisk('交接不畅导致环节延误'), '流程');
  assert.equal(classifyRisk('对外发布照片引发肖像权纠纷'), '舆情');
});

test('classifyRisk 关键词全不命中归入流程', () => {
  assert.equal(classifyRisk('某个说不清的情况'), '流程');
  assert.equal(classifyRisk(''), '流程');
  assert.equal(classifyRisk(null), '流程');
});

test('classifyRisk 天气优先于安全（同时命中时措施更可落地）', () => {
  // 同时含"雨"与"受伤"关键词，按天气归类才能得到改期/室内场地这类措施
  assert.equal(classifyRisk('下雨导致球员受伤'), '天气');
});

test('assessRisks 未给 category 时自动推断', () => {
  const r = assessRisks([{ title: '比赛日降雨', probability: 3, impact: 4 }]);
  assert.equal(r.rows[0].category, '天气');
});

test('assessRisks 未给措施时从措施库按类别取两条', () => {
  const r = assessRisks([{ title: '比赛日降雨', probability: 3, impact: 4 }]);
  assert.equal(r.rows[0].mitigations.length, 2);
  assert.ok(r.rows[0].mitigations.every((m) => typeof m === 'string' && m.length > 8));
});

test('assessRisks 输入给了措施就用输入，不覆盖', () => {
  const r = assessRisks([{ title: 'x', probability: 1, impact: 1, mitigation: ['自定措施'] }]);
  assert.deepEqual(r.rows[0].mitigations, ['自定措施']);
});

test('assessRisks 单条字符串措施被包装成数组', () => {
  const r = assessRisks([{ title: 'x', probability: 1, impact: 1, mitigation: '只有一条' }]);
  assert.deepEqual(r.rows[0].mitigations, ['只有一条']);
});

test('assessRisks 按等级升序、同等级按分值降序排序', () => {
  const r = assessRisks([
    { title: '低风险', probability: 1, impact: 1 },
    { title: '高风险低分', probability: 3, impact: 5 },
    { title: '中风险', probability: 2, impact: 4 },
    { title: '高风险高分', probability: 5, impact: 5 },
  ]);
  assert.deepEqual(r.rows.map((x) => x.title), ['高风险高分', '高风险低分', '中风险', '低风险']);
  assert.deepEqual(r.rows.map((x) => x.index), [1, 2, 3, 4]);
});

test('assessRisks 汇总各等级条数', () => {
  const r = assessRisks([
    { title: 'a', probability: 5, impact: 5 },
    { title: 'b', probability: 2, impact: 4 },
    { title: 'c', probability: 1, impact: 1 },
  ]);
  assert.deepEqual(r.summary, { total: 3, high: 1, medium: 1, low: 1 });
});

test('assessRisks 有高风险时告警', () => {
  const r = assessRisks([{ title: 'a', probability: 5, impact: 5, owner: '统筹组' }]);
  assert.ok(r.warnings.some((w) => w.includes('1 条高风险项')));
});

test('assessRisks 责任人缺省时告警并标为待指派', () => {
  const r = assessRisks([{ title: 'a', probability: 1, impact: 1 }]);
  assert.equal(r.rows[0].owner, '待指派');
  assert.ok(r.warnings.some((w) => w.includes('未指派责任人')));
});

test('assessRisks 全部指派且无高风险时无告警', () => {
  const r = assessRisks([{ title: 'a', probability: 1, impact: 2, owner: '后勤组' }]);
  assert.deepEqual(r.warnings, []);
});

test('assessRisks 缺少 title 时报错并指出第几条', () => {
  assert.throws(() => assessRisks([{ probability: 1, impact: 1 }]), /第 1 条风险缺少 title/);
});

test('assessRisks 非数组入参报错', () => {
  assert.throws(() => assessRisks('x'), /risks 必须是数组/);
});

test('riskMatrix 生成 25 格，纵向按影响从 5 到 1', () => {
  const g = riskMatrix();
  assert.equal(g.length, 25);
  assert.deepEqual([g[0].impact, g[0].probability], [5, 1]);
  assert.deepEqual([g[24].impact, g[24].probability], [1, 5]);
  assert.equal(g.filter((c) => c.level === 'high').length, 6);
});
