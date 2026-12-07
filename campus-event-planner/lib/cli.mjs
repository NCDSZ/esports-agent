/**
 * 命令行参数解析与退出码约定
 *
 * 规则：
 * - `--k v` 与 `--k=v` 等价
 * - 只有显式声明为布尔的开关才不吞下一个值（否则 `--limit 3` 会被解析成 limit=true）
 * - 位置参数收集到 positional
 * - 未知开关直接报错，避免拼错参数后静默跑出错误结果
 */

export const EXIT = { OK: 0, INPUT: 2, RUNTIME: 3 };

export const KNOWN_FLAGS = [
  'input',
  'out',
  'skip-excel',
  'skip-pptx',
  'json',
  'help',
  'verbose',
];

const BOOLEAN_FLAGS = new Set(['skip-excel', 'skip-pptx', 'json', 'help', 'verbose']);

export class CliError extends Error {
  constructor(message, code = EXIT.INPUT) {
    super(message);
    this.name = 'CliError';
    this.code = code;
  }
}

/**
 * @param {string[]} argv 不含 node 与脚本路径
 */
export function parseArgs(argv = []) {
  const flags = {};
  const positional = [];

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (raw === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (!raw.startsWith('--')) {
      positional.push(raw);
      continue;
    }

    const body = raw.slice(2);
    const eq = body.indexOf('=');
    const key = eq >= 0 ? body.slice(0, eq) : body;

    if (!KNOWN_FLAGS.includes(key)) {
      throw new CliError(`未知参数 --${key}，可用参数：${KNOWN_FLAGS.map((f) => `--${f}`).join(' ')}`);
    }

    if (eq >= 0) {
      flags[key] = body.slice(eq + 1);
      continue;
    }
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new CliError(`参数 --${key} 缺少取值`);
    }
    flags[key] = next;
    i += 1;
  }

  return { flags, positional };
}

export function assertRequired(flags, keys) {
  const missing = keys.filter((k) => flags[k] === undefined || flags[k] === '');
  if (missing.length) throw new CliError(`缺少必填参数：${missing.map((k) => `--${k}`).join(' ')}`);
}
