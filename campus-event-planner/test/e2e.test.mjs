import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'scripts', 'run-planner.mjs');
const INPUT = join(ROOT, 'examples', 'basketball.json');

function run(args) {
  return execFileSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8' });
}

test('CLI 端到端：只跑 HTML 与日志，退出码 0 且产出齐全', () => {
  const out = mkdtempSync(join(tmpdir(), 'cep-'));
  try {
    const stdout = run(['--input', INPUT, '--out', out, '--skip-excel', '--skip-pptx', '--json']);
    const r = JSON.parse(stdout);
    assert.equal(r.ok, true);
    assert.ok(existsSync(join(out, 'plan.html')));
    assert.ok(existsSync(join(out, 'plan.json')));
    assert.ok(existsSync(join(out, 'run-log.md')));
    assert.ok(r.artifacts.includes('plan.html'));
    assert.ok(r.stats.agentStages >= 6);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('CLI 端到端：跳过的导出阶段被标记为 skipped 而不是 ok', () => {
  const out = mkdtempSync(join(tmpdir(), 'cep-'));
  try {
    run(['--input', INPUT, '--out', out, '--skip-excel', '--skip-pptx', '--json']);
    const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
    const skipped = log.log.filter((r) => r.status === 'skipped');
    // --skip-excel 覆盖预算表与风险预案两份，--skip-pptx 覆盖一份
    assert.equal(skipped.length, 3);
    assert.ok(skipped.every((r) => r.agent === 'Exporter'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('CLI 端到端：四个专业 Agent 均记录依赖，Leader 汇总依赖四项', () => {
  const out = mkdtempSync(join(tmpdir(), 'cep-'));
  try {
    run(['--input', INPUT, '--out', out, '--skip-excel', '--skip-pptx', '--json']);
    const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8')).log;
    const leader = log.find((r) => r.agent === 'Leader' && r.dependsOn.length === 4);
    assert.ok(leader, 'Leader 汇总阶段应依赖四个 Agent');
    for (const a of ['Budget', 'Risk', 'Promo', 'OpsLog']) {
      const rec = log.find((r) => r.agent === a);
      assert.ok(rec, `缺少 ${a} 的执行记录`);
      assert.deepEqual(rec.dependsOn, ['Leader']);
      assert.equal(rec.status, 'ok');
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('CLI 缺 --input 时退出码 2 并打印用法', () => {
  let code = 0;
  let stderr = '';
  try {
    run([]);
  } catch (e) {
    code = e.status;
    stderr = e.stderr;
  }
  assert.equal(code, 2);
  assert.ok(stderr.includes('缺少必填参数 --input'));
  assert.ok(stderr.includes('用法'));
});

test('CLI 输入缺字段时退出码 2 并逐条列出', () => {
  const out = mkdtempSync(join(tmpdir(), 'cep-'));
  try {
    const bad = join(out, 'bad.json');
    execFileSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(bad)}, '{"name":"x"}')`]);
    let code = 0;
    let stderr = '';
    try {
      run(['--input', bad, '--out', out, '--skip-excel', '--skip-pptx']);
    } catch (e) {
      code = e.status;
      stderr = e.stderr;
    }
    assert.equal(code, 2);
    assert.ok(stderr.includes('输入校验未通过'));
    assert.ok(stderr.includes('date'));
    assert.ok(stderr.includes('venue'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('CLI 未知参数时退出码 2', () => {
  let code = 0;
  try {
    run(['--input', INPUT, '--wat']);
  } catch (e) {
    code = e.status;
  }
  assert.equal(code, 2);
});

test('CLI 人类可读输出含关键数字与 Agent 轨迹', () => {
  const out = mkdtempSync(join(tmpdir(), 'cep-'));
  try {
    const stdout = run(['--input', INPUT, '--out', out, '--skip-excel', '--skip-pptx']);
    assert.ok(stdout.includes('Agent 执行轨迹'));
    assert.ok(stdout.includes('预算总额'));
    assert.ok(stdout.includes('人均成本'));
    assert.ok(stdout.includes('产出物'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
