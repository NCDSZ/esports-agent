import test from 'node:test';
import assert from 'node:assert/strict';

import { money, computeBudget, perCapitaCost } from '../lib/budget.mjs';

const item = (over = {}) => ({ category: '器材', name: '比赛用球', qty: 2, unit: '个', unitPrice: 100, ...over });

test('money 取整到分，规避浮点残留', () => {
  assert.equal(money(0.1 + 0.2), 0.3);
  assert.equal(money(1.005), 1.01);
  assert.equal(money('12.345'), 12.35);
  assert.equal(money(0), 0);
});

test('computeBudget 单项金额 = 数量 × 单价', () => {
  const r = computeBudget([item({ qty: 3, unitPrice: 45 })]);
  assert.equal(r.rows[0].amount, 135);
  assert.equal(r.rows[0].index, 1);
});

test('computeBudget 默认 6% 应急金，基数取明细小计', () => {
  const r = computeBudget([item({ qty: 1, unitPrice: 1000 })]);
  assert.equal(r.subtotal, 1000);
  assert.equal(r.contingency, 60);
  assert.equal(r.total, 1060);
});

test('computeBudget 应急金比例可配', () => {
  const r = computeBudget([item({ qty: 1, unitPrice: 1000 })], { contingencyRate: 0.1 });
  assert.equal(r.contingency, 100);
  assert.equal(r.total, 1100);
});

test('computeBudget 浮点累加不产生尾数噪声', () => {
  const r = computeBudget([
    item({ qty: 3, unitPrice: 0.1 }),
    item({ qty: 7, unitPrice: 0.2 }),
  ]);
  assert.equal(r.subtotal, 1.7);
  assert.equal(String(r.subtotal).includes('.0000'), false);
});

test('computeBudget 类别占比按明细小计折算并保留一位小数', () => {
  const r = computeBudget([
    item({ category: '场地', qty: 1, unitPrice: 600 }),
    item({ category: '器材', qty: 1, unitPrice: 400 }),
  ]);
  assert.deepEqual(r.byCategory.map((c) => c.category), ['场地', '器材']);
  assert.equal(r.byCategory[0].ratio, 60);
  assert.equal(r.byCategory[1].ratio, 40);
});

test('computeBudget 类别顺序按固定表排，未知类别追加在后', () => {
  const r = computeBudget([
    item({ category: '其他支出', qty: 1, unitPrice: 10 }),
    item({ category: '奖品', qty: 1, unitPrice: 10 }),
    item({ category: '场地', qty: 1, unitPrice: 10 }),
  ]);
  assert.deepEqual(r.byCategory.map((c) => c.category), ['场地', '奖品', '其他支出']);
});

test('computeBudget 某类别占比超 35% 时告警', () => {
  const r = computeBudget([
    item({ category: '器材', qty: 1, unitPrice: 800 }),
    item({ category: '奖品', qty: 1, unitPrice: 200 }),
  ]);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /器材.*80%.*35%/);
});

test('computeBudget 总额超预算上限时报出差额', () => {
  const r = computeBudget([item({ qty: 1, unitPrice: 1000 })], { budgetCap: 900 });
  assert.ok(r.warnings.some((w) => /超出预算上限 900 元，差额 160 元/.test(w)));
});

test('computeBudget 未设上限时不产生超支告警', () => {
  const r = computeBudget([item({ qty: 1, unitPrice: 1e6 })]);
  assert.equal(r.warnings.some((w) => w.includes('超出预算上限')), false);
});

test('computeBudget 金额为 0 时提示可能漏填单价', () => {
  const r = computeBudget([item({ unitPrice: 0 })]);
  assert.ok(r.warnings.some((w) => w.includes('漏填单价')));
});

test('computeBudget 缺少 category / name 时报错并指出第几项', () => {
  assert.throws(() => computeBudget([{ name: 'x', qty: 1, unitPrice: 1 }]), /第 1 项缺少 category/);
  assert.throws(() => computeBudget([{ category: '器材', qty: 1, unitPrice: 1 }]), /第 1 项缺少 name/);
});

test('computeBudget 数量非正数时报错', () => {
  assert.throws(() => computeBudget([item({ qty: 0 })]), /数量必须为正数/);
  assert.throws(() => computeBudget([item({ qty: -2 })]), /数量必须为正数/);
  assert.throws(() => computeBudget([item({ qty: 'abc' })]), /数量必须为正数/);
});

test('computeBudget 单价为负数时报错，为 0 放行', () => {
  assert.throws(() => computeBudget([item({ unitPrice: -1 })]), /单价必须为非负数/);
  assert.doesNotThrow(() => computeBudget([item({ unitPrice: 0 })]));
});

test('computeBudget 应急比例越界报错', () => {
  assert.throws(() => computeBudget([item()], { contingencyRate: -0.1 }), /应急比例/);
  assert.throws(() => computeBudget([item()], { contingencyRate: 1.5 }), /应急比例/);
});

test('computeBudget 非数组入参报错', () => {
  assert.throws(() => computeBudget(null), /items 必须是数组/);
});

test('perCapitaCost 正常折算到分', () => {
  assert.equal(perCapitaCost(10684.8, 96), 111.3);
});

test('perCapitaCost 人数非法时返回 null 而不是 NaN', () => {
  assert.equal(perCapitaCost(1000, 0), null);
  assert.equal(perCapitaCost(1000, -5), null);
  assert.equal(perCapitaCost(1000, 'abc'), null);
});
