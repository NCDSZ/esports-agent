import test from 'node:test';
import assert from 'node:assert/strict';

import { parseArgs, assertRequired, CliError, EXIT, KNOWN_FLAGS } from '../lib/cli.mjs';

test('parseArgs 支持 --k v 形式', () => {
  const { flags } = parseArgs(['--input', 'a.json', '--out', 'dist']);
  assert.equal(flags.input, 'a.json');
  assert.equal(flags.out, 'dist');
});

test('parseArgs 支持 --k=v 形式', () => {
  const { flags } = parseArgs(['--input=a.json']);
  assert.equal(flags.input, 'a.json');
});

test('parseArgs 值里含等号时只切第一个等号', () => {
  const { flags } = parseArgs(['--input=a=b.json']);
  assert.equal(flags.input, 'a=b.json');
});

test('parseArgs 布尔开关不吞下一个参数', () => {
  // 回归：曾经把 --skip-excel 后面的位置参数当成它的取值
  const { flags, positional } = parseArgs(['--skip-excel', 'extra.json']);
  assert.equal(flags['skip-excel'], true);
  assert.deepEqual(positional, ['extra.json']);
});

test('parseArgs 布尔开关与取值开关混用', () => {
  const { flags } = parseArgs(['--input', 'a.json', '--skip-pptx', '--json']);
  assert.equal(flags.input, 'a.json');
  assert.equal(flags['skip-pptx'], true);
  assert.equal(flags.json, true);
});

test('parseArgs 非布尔开关缺值时抛 CliError', () => {
  assert.throws(() => parseArgs(['--input']), (e) => e instanceof CliError && /缺少取值/.test(e.message));
  assert.throws(() => parseArgs(['--input', '--out', 'x']), /缺少取值/);
});

test('parseArgs 未知开关直接抛错并列出可用参数', () => {
  assert.throws(() => parseArgs(['--inpt', 'a.json']), /未知参数 --inpt/);
  try {
    parseArgs(['--nope']);
  } catch (e) {
    assert.ok(e.message.includes('--input'));
  }
});

test('parseArgs 收集位置参数', () => {
  const { positional } = parseArgs(['a.json', 'b.json']);
  assert.deepEqual(positional, ['a.json', 'b.json']);
});

test('parseArgs 遇 -- 后全部当位置参数', () => {
  const { flags, positional } = parseArgs(['--json', '--', '--input', 'x']);
  assert.equal(flags.json, true);
  assert.deepEqual(positional, ['--input', 'x']);
});

test('parseArgs 空参数返回空结果', () => {
  assert.deepEqual(parseArgs([]), { flags: {}, positional: [] });
});

test('assertRequired 缺项时报出全部缺失参数名', () => {
  assert.throws(() => assertRequired({}, ['input', 'out']), /--input --out/);
  assert.throws(() => assertRequired({ input: '' }, ['input']), /--input/);
});

test('assertRequired 齐全时通过', () => {
  assert.doesNotThrow(() => assertRequired({ input: 'a.json' }, ['input']));
});

test('退出码分层约定固定', () => {
  assert.deepEqual(EXIT, { OK: 0, INPUT: 2, RUNTIME: 3 });
});

test('KNOWN_FLAGS 与实现保持同步，不含重复项', () => {
  assert.equal(new Set(KNOWN_FLAGS).size, KNOWN_FLAGS.length);
  for (const f of ['input', 'out', 'skip-excel', 'skip-pptx', 'json', 'help']) {
    assert.ok(KNOWN_FLAGS.includes(f), `缺少参数 ${f}`);
  }
});
