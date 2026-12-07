/**
 * 风险评估（Agent「风控官」的规则实现）
 *
 * 采用 5×5 风险矩阵：score = probability × impact
 *   15~25 高（必须有缓释措施与责任人）
 *   8~14  中（需有预案）
 *   1~7   低（常规关注）
 * 缓释措施来自 knowledge/风险标准.md 的措施库，按风险类别匹配。
 */

export const RISK_LEVEL = { high: '高', medium: '中', low: '低' };

/** 措施库：类别 → 缓释措施（可被输入中的 mitigation 覆盖） */
const MITIGATION_LIB = {
  天气: ['提前 3 天开始盯天气预报，遇雨启用室内备选场地', '准备一次性雨衣与防滑垫', '设置延期公告模板，2 小时内可发出'],
  安全: ['安排 2 名持证急救员现场待命，配备急救箱', '赛前检查场地地面与器材，消除绊倒与碰撞隐患', '与校医院建立绿色通道，明确送医路线'],
  人员: ['建立签到与替补名单，缺员 10 分钟内补位', '裁判与志愿者赛前统一培训并明确分工表', '关键岗位设置 AB 角'],
  财务: ['所有支出走对公转账或电子凭证，禁止个人垫付报销', '奖品采购走学校指定平台，保留比价记录', '预留 6% 应急金，动用需 Leader 书面确认'],
  宣传: ['主视觉与文案提前一周定稿，留出修改余量', '海报张贴位置提前报备，避免被清理', '线上推文排期避开考试周'],
  流程: ['编制分钟级执行表，明确每个环节的责任人与交付物', '设置总控台与对讲频道，统一调度', '彩排至少一次，暴露交接问题'],
  舆情: ['设置活动答疑群，统一口径回复', '涉及拍照与对外发布需签署肖像使用同意', '负面反馈 24 小时内响应'],
};

const CATEGORY_KEYWORDS = [
  ['天气', ['雨', '天气', '台风', '高温', '户外', '室外']],
  ['安全', ['受伤', '安全', '扭伤', '中暑', '踩踏', '急救', '碰撞']],
  ['人员', ['缺员', '请假', '裁判', '志愿者', '人手', '迟到']],
  ['财务', ['超支', '预算', '报销', '采购', '发票', '资金']],
  ['宣传', ['宣传', '海报', '报名人数', '推广', '曝光']],
  ['流程', ['流程', '延误', '交接', '彩排', '设备', '音响']],
  ['舆情', ['投诉', '舆情', '争议', '纠纷', '拍照']],
];

/** 从自由文本推断风险类别，推断不出归入「流程」 */
export function classifyRisk(text) {
  const s = String(text ?? '');
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((k) => s.includes(k))) return category;
  }
  return '流程';
}

/** 风险等级：按 score 分档 */
export function riskLevel(probability, impact) {
  const p = Number(probability);
  const i = Number(impact);
  if (!Number.isFinite(p) || !Number.isFinite(i)) throw new Error('概率与影响必须是数字');
  if (p < 1 || p > 5 || i < 1 || i > 5) throw new Error('概率与影响取值应在 1~5');
  const score = p * i;
  if (score >= 15) return { score, level: 'high', label: RISK_LEVEL.high };
  if (score >= 8) return { score, level: 'medium', label: RISK_LEVEL.medium };
  return { score, level: 'low', label: RISK_LEVEL.low };
}

/**
 * 评估风险清单
 * @param {Array<{title:string,probability:number,impact:number,category?:string,mitigation?:string[]|string,owner?:string}>} risks
 */
export function assessRisks(risks) {
  if (!Array.isArray(risks)) throw new Error('risks 必须是数组');
  const rows = risks.map((r, i) => {
    if (!r.title) throw new Error(`第 ${i + 1} 条风险缺少 title`);
    const { score, level, label } = riskLevel(r.probability, r.impact);
    const category = r.category ?? classifyRisk(r.title);
    const provided = Array.isArray(r.mitigation) ? r.mitigation : r.mitigation ? [r.mitigation] : [];
    return {
      index: i + 1,
      title: r.title,
      category,
      probability: Number(r.probability),
      impact: Number(r.impact),
      score,
      level,
      levelLabel: label,
      owner: r.owner ?? '待指派',
      mitigations: provided.length ? provided : (MITIGATION_LIB[category] ?? MITIGATION_LIB.流程).slice(0, 2),
    };
  });

  const order = { high: 0, medium: 1, low: 2 };
  rows.sort((a, b) => order[a.level] - order[b.level] || b.score - a.score);
  // 序号必须是展示顺序，不能是录入顺序——否则报告里会出现 4、2、3、1 这种跳号
  rows.forEach((r, i) => { r.index = i + 1; });

  const summary = {
    total: rows.length,
    high: rows.filter((r) => r.level === 'high').length,
    medium: rows.filter((r) => r.level === 'medium').length,
    low: rows.filter((r) => r.level === 'low').length,
  };
  const warnings = [];
  if (summary.high > 0) warnings.push(`存在 ${summary.high} 条高风险项，必须落实责任人与演练，否则不建议按期举办`);
  if (rows.some((r) => r.owner === '待指派')) warnings.push('存在未指派责任人的风险项');

  return { rows, summary, warnings };
}

/** 风险矩阵 5×5 网格，用于报告可视化 */
export function riskMatrix() {
  const grid = [];
  for (let impact = 5; impact >= 1; impact -= 1) {
    for (let probability = 1; probability <= 5; probability += 1) {
      const { score, level } = riskLevel(probability, impact);
      grid.push({ probability, impact, score, level });
    }
  }
  return grid;
}
