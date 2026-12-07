import test from 'node:test';
import assert from 'node:assert/strict';

import { validateFormat } from '../lib/format.mjs';

// TODO(W5.2): 约 20 条用例，覆盖四断言（晋级/整除/BO/判罚）的正反例
test('validateFormat 骨架占位', () => {
  assert.equal(typeof validateFormat, 'function');
});
