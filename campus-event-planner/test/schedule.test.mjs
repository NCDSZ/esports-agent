import test from 'node:test';
import assert from 'node:assert/strict';

import { toMinutes, toHhmm, buildSchedule } from '../lib/schedule.mjs';

test('toMinutes 解析 HH:mm', () => {
  assert.equal(toMinutes('08:30'), 510);
  assert.equal(toMinutes('0:00'), 0);
  assert.equal(toMinutes('23:59'), 1439);
});

test('toMinutes 格式与越界报错', () => {
  assert.throws(() => toMinutes('8点30'), /时间格式应为 HH:mm/);
  assert.throws(() => toMinutes('24:00'), /时间越界/);
  assert.throws(() => toMinutes('08:60'), /时间越界/);
});

test('toHhmm 补齐两位，且与 toMinutes 互为逆运算', () => {
  assert.equal(toHhmm(510), '08:30');
  assert.equal(toHhmm(0), '00:00');
  assert.equal(toHhmm(75), '01:15');
  assert.equal(toMinutes(toHhmm(543)), 543);
});

test('toHhmm 跨天按 24 取模，负数钳到 0', () => {
  assert.equal(toHhmm(1440), '00:00');
  assert.equal(toHhmm(-30), '00:00');
});

test('buildSchedule 环节首尾相接', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    start: '09:00',
    end: '12:00',
    slots: [
      { title: '签到', minutes: 30, owner: '后勤组', output: '签到表' },
      { title: '开场', minutes: 30, owner: '主持', output: '流程稿' },
    ],
  });
  assert.deepEqual(s.rows.map((r) => [r.start, r.end]), [['09:00', '09:30'], ['09:30', '10:00']]);
  assert.equal(s.usedMinutes, 60);
});

test('buildSchedule 跨越 12:00 时自动插入午休，且不占用环节时长', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    start: '10:00',
    end: '16:00',
    slots: [
      { title: '上午场', minutes: 150, owner: 'a', output: 'b' },
      { title: '下午场', minutes: 60, owner: 'a', output: 'b' },
    ],
  });
  const lunch = s.rows.find((r) => r.kind === 'break');
  assert.ok(lunch, '应插入午休');
  assert.deepEqual([lunch.start, lunch.end, lunch.minutes], ['12:00', '13:30', 90]);
  assert.equal(s.rows[0].end, '12:00');
  assert.equal(s.rows[2].start, '13:30');
});

test('buildSchedule 午休只插一次', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    start: '08:00',
    end: '20:00',
    slots: [
      { title: 'a', minutes: 300, owner: 'x', output: 'y' },
      { title: 'b', minutes: 300, owner: 'x', output: 'y' },
    ],
  });
  assert.equal(s.rows.filter((r) => r.kind === 'break').length, 1);
});

test('buildSchedule 占用率按当日窗口折算', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    start: '09:00',
    end: '11:00',
    slots: [{ title: 'a', minutes: 60, owner: 'x', output: 'y' }],
  });
  assert.equal(s.window.capacityMinutes, 120);
  assert.equal(s.utilization, 50);
});

test('buildSchedule 超出当日窗口时告警并给出超出分钟数', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    start: '09:00',
    end: '10:00',
    slots: [{ title: 'a', minutes: 90, owner: 'x', output: 'y' }],
  });
  assert.ok(s.rows[0].end === '10:30');
  assert.ok(s.warnings.some((w) => /超出当日窗口 60 分钟（超 30 分钟）/.test(w)));
});

test('buildSchedule 未指派责任人 / 未给交付物时告警', () => {
  const s = buildSchedule({
    date: '2026-11-20',
    slots: [{ title: 'a', minutes: 30 }],
  });
  assert.equal(s.rows[0].owner, '待指派');
  assert.equal(s.rows[0].output, '待补齐');
  assert.equal(s.warnings.length, 2);
});

test('buildSchedule 缺少日期 / 空环节 / 时长非正数均报错', () => {
  assert.throws(() => buildSchedule({ slots: [{ title: 'a', minutes: 30 }] }), /缺少日期/);
  assert.throws(() => buildSchedule({ date: '2026-11-20', slots: [] }), /至少需要一个环节/);
  assert.throws(() => buildSchedule({ date: '2026-11-20', slots: [{ minutes: 30 }] }), /缺少 title/);
  assert.throws(
    () => buildSchedule({ date: '2026-11-20', slots: [{ title: 'a', minutes: 0 }] }),
    /时长必须为正数/,
  );
});

test('buildSchedule 结束早于开始时直接报错', () => {
  assert.throws(
    () => buildSchedule({ date: '2026-11-20', start: '18:00', end: '09:00', slots: [{ title: 'a', minutes: 30 }] }),
    /结束时间必须晚于开始时间/,
  );
});
