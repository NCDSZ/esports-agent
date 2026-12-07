/**
 * 预算测算（Agent「预算管家」的规则实现）
 *
 * 纯函数，无 IO。规则来自 knowledge/预算标准.md：
 * - 明细项金额 = 数量 × 单价，按分取整（避免浮点累加误差）
 * - 小计后计提应急备用金，比例可配（默认 6%）
 * - 单项超过预算上限 35% 时给出"占比告警"，供 Leader 复核
 */

/** 金额取整到分，并规避浮点误差 */
export function money(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

const CATEGORY_ORDER = ['场地', '器材', '奖品', '宣传', '人员', '保险', '其他'];

/**
 * @param {Array<{category:string,name:string,qty:number,unit:string,unitPrice:number}>} items
 * @param {{contingencyRate?:number, budgetCap?:number}} opts
 */
export function computeBudget(items, opts = {}) {
  const { contingencyRate = 0.06, budgetCap = null } = opts;
  if (!Array.isArray(items)) throw new Error('items 必须是数组');
  if (contingencyRate < 0 || contingencyRate > 1) throw new Error('应急比例应在 0~1 之间');

  const rows = items.map((it, i) => {
    if (!it.category) throw new Error(`第 ${i + 1} 项缺少 category`);
    if (!it.name) throw new Error(`第 ${i + 1} 项缺少 name`);
    const qty = Number(it.qty);
    const unitPrice = Number(it.unitPrice);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error(`「${it.name}」数量必须为正数`);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`「${it.name}」单价必须为非负数`);
    return {
      index: i + 1,
      category: it.category,
      name: it.name,
      qty,
      unit: it.unit ?? '项',
      unitPrice: money(unitPrice),
      amount: money(qty * unitPrice),
      note: it.note ?? '',
    };
  });

  const subtotal = money(rows.reduce((s, r) => s + r.amount, 0));
  const contingency = money(subtotal * contingencyRate);
  const total = money(subtotal + contingency);

  const byCategory = CATEGORY_ORDER.filter((c) => rows.some((r) => r.category === c))
    .concat([...new Set(rows.map((r) => r.category))].filter((c) => !CATEGORY_ORDER.includes(c)))
    .map((category) => {
      const amount = money(rows.filter((r) => r.category === category).reduce((s, r) => s + r.amount, 0));
      return {
        category,
        amount,
        ratio: subtotal > 0 ? Math.round((amount / subtotal) * 1000) / 10 : 0,
      };
    });

  const warnings = [];
  for (const c of byCategory) {
    if (c.ratio > 35) warnings.push(`「${c.category}」占比 ${c.ratio}%，超过 35% 的经验上限，建议压缩或分期采购`);
  }
  if (budgetCap !== null && total > Number(budgetCap)) {
    warnings.push(`总额 ${total} 元超出预算上限 ${budgetCap} 元，差额 ${money(total - Number(budgetCap))} 元`);
  }
  for (const r of rows) {
    if (r.amount === 0) warnings.push(`「${r.name}」金额为 0，确认是否漏填单价`);
  }

  return { rows, byCategory, subtotal, contingencyRate, contingency, total, warnings };
}

/** 人均成本，用于向学院申报时说明性价比 */
export function perCapitaCost(total, participants) {
  const p = Number(participants);
  if (!Number.isFinite(p) || p <= 0) return null;
  return money(Number(total) / p);
}
