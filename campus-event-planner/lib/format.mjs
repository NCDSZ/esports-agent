/**
 * 赛制自洽校验（纯函数，M5 / W5.1）
 *
 * 职责：对 LLM 抽取的 competition 字段做确定性断言，保证赛制算术自洽。
 * 设计原则："AI proposes, code guarantees"——LLM 负责写，这里负责验。
 * 只产生告警（warnings），不抛错、不静默；告警由 run-planner 渲染进 plan.html。
 *
 * 四断言（TODO，W5.1 实现）：
 *   1) groups * advancePerGroup === totalAdvance（晋级数自洽）
 *   2) teams % groups === 0（队伍数能被分组整除）
 *   3) bo 序列非递减（如 [1,3,5] 合法，[5,3,1] 非法）
 *   4) penalties 覆盖四类必备口径：迟到 / 代打 / 外挂 / 掉线
 */

/**
 * @param {object} competition 赛制对象（见 TDD §5.4）
 * @returns {{valid: boolean, warnings: string[]}}
 */
export function validateFormat(competition) {
  // TODO(W5.1): 实现四断言，把不满足项 push 进 warnings
  const warnings = [];
  return { valid: warnings.length === 0, warnings };
}
