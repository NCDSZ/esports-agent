import test from 'node:test';
import assert from 'node:assert/strict';

import { formatDateCn, urgencyText, generatePromo, EVENT_TYPES } from '../lib/promo.mjs';

const base = {
  name: '计算机学院 2026 级篮球迎新杯',
  type: 'sports',
  grade: '2026 级',
  date: '2026-11-20',
  venue: '东区篮球场',
  participants: 96,
  deadline: '2026-11-17',
};

test('EVENT_TYPES 覆盖四类场景', () => {
  assert.deepEqual(Object.keys(EVENT_TYPES), ['sports', 'culture', 'tech', 'volunteer']);
});

test('formatDateCn 去掉前导零，输出中文月日', () => {
  assert.equal(formatDateCn('2026-11-20'), '11 月 20 日');
  assert.equal(formatDateCn('2026-01-05'), '1 月 5 日');
});

test('formatDateCn 格式非法时报错', () => {
  assert.throws(() => formatDateCn('2026/11/20'), /日期格式应为 yyyy-mm-dd/);
  assert.throws(() => formatDateCn(null), /日期格式应为 yyyy-mm-dd/);
});

test('urgencyText 按剩余天数分四档', () => {
  assert.equal(urgencyText(0), '报名已截止');
  assert.equal(urgencyText(-3), '报名已截止');
  assert.equal(urgencyText(2), '仅剩 2 天，名额先到先得');
  assert.equal(urgencyText(5), '还有 5 天截止');
  assert.equal(urgencyText(12), '报名通道已开启，12 天后截止');
});

test('urgencyText 非数字返回空串', () => {
  assert.equal(urgencyText(undefined), '');
  assert.equal(urgencyText('abc'), '');
});

test('generatePromo 体育类：标题含活动名与年级', () => {
  const p = generatePromo(base);
  assert.equal(p.headline, '计算机学院 2026 级篮球迎新杯｜2026 级，球场见');
  assert.equal(p.typeLabel, '体育竞技');
});

test('generatePromo 副标题带出日期、场地、人数三项', () => {
  const p = generatePromo(base);
  assert.ok(p.subhead.includes('11 月 20 日'));
  assert.ok(p.subhead.includes('东区篮球场'));
  assert.ok(p.subhead.includes('96'));
});

test('generatePromo 钩子 3 条且不含未替换占位符', () => {
  const p = generatePromo(base);
  assert.equal(p.hooks.length, 3);
  assert.ok(p.hooks.every((h) => !h.includes('{')));
});

test('generatePromo 未给截止日期时回落为额满即止', () => {
  const p = generatePromo({ ...base, deadline: '' });
  assert.ok(p.cta.includes('额满即止'));
});

test('generatePromo 四类活动都能生成且标题各不相同', () => {
  const headlines = Object.keys(EVENT_TYPES).map((t) => generatePromo({ ...base, type: t }).headline);
  assert.equal(new Set(headlines).size, 4);
});

test('generatePromo 渠道排期固定三条且规格完整', () => {
  const p = generatePromo(base);
  assert.equal(p.channels.length, 3);
  assert.deepEqual(p.channels.map((c) => c.channel), ['公众号推文', '班级群转发', '线下海报']);
  assert.ok(p.channels.every((c) => c.format && c.publishAt));
});

test('generatePromo 话题标签 2~3 个且都以井号开头', () => {
  const p = generatePromo(base);
  assert.ok(p.hashtags.length >= 2 && p.hashtags.length <= 3);
  assert.ok(p.hashtags.every((t) => t.startsWith('#')));
});

test('generatePromo 缺少必填项时报错', () => {
  assert.throws(() => generatePromo({ ...base, name: '' }), /缺少活动名称/);
  assert.throws(() => generatePromo({ ...base, date: '' }), /缺少活动日期/);
  assert.throws(() => generatePromo({ ...base, venue: '' }), /缺少活动场地/);
});

test('generatePromo 类型不支持时报错并列出可选值', () => {
  assert.throws(() => generatePromo({ ...base, type: 'party' }), /不支持的活动类型.*party.*sports/);
});

test('generatePromo 未给人数时用 100 兜底，不出现 0 人', () => {
  const p = generatePromo({ ...base, participants: 0 });
  assert.ok(!p.subhead.includes('0 人同场'));
  assert.ok(p.subhead.includes('100'));
});

test('generatePromo 页脚含主办方与日期', () => {
  const p = generatePromo({ ...base, organizer: '软件学院学生会' });
  assert.equal(p.footer, '软件学院学生会 · 11 月 20 日');
});
