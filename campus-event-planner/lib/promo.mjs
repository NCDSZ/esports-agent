/**
 * 宣传文案生成（Agent「文案官」的规则实现）
 *
 * 不调用大模型，用"模板 + 变量插值 + 场景词库"生成可用的初稿：
 * 好处是可测试、输出稳定；不足是灵活度低于 LLM，故在 README 中明确说明定位为"初稿"。
 */

export const EVENT_TYPES = {
  sports: '体育竞技',
  culture: '文艺演出',
  tech: '学术科技',
  volunteer: '志愿公益',
};

/** 各类型的语气与卖点词库 */
const TONE = {
  sports: {
    headline: '{name}｜{grade}，球场见',
    sub: '{date}开赛 · {venue} · {participants}人同场竞技',
    hooks: ['一场球赛，认识半个学院', '哨声响起之前，胜负都还悬着', '赛后握手的那一下，比奖杯值钱'],
    cta: '扫码进群报名，{deadline}截止',
    hashtags: ['#校园篮球', '#迎新杯', '#青春不打烊'],
  },
  culture: {
    headline: '{name}｜把舞台交给{grade}',
    sub: '{date} · {venue} · 预计{audience}人到场',
    hooks: ['排练厅的灯亮到十一点，只为台上那十分钟', '不是专业的，但足够认真', '节目单里有你熟悉的歌'],
    cta: '扫码抢票，{deadline}截止',
    hashtags: ['#校园文艺', '#社团之夜', '#舞台灯光'],
  },
  tech: {
    headline: '{name}｜从想法到可运行',
    sub: '{date} · {venue} · {participants}支队伍同台',
    hooks: ['48 小时，把 PPT 变成能跑的东西', '评审看的不是你说了什么，是你做出来了什么', '最好的学习是把它做出来'],
    cta: '扫码组队报名，{deadline}截止',
    hashtags: ['#学术科技', '#黑客松', '#动手做'],
  },
  volunteer: {
    headline: '{name}｜一起做点有用的事',
    sub: '{date} · {venue} · 招募{participants}名志愿者',
    hooks: ['两小时，换一个具体的改变', '不需要经验，只需要到场', '被需要的感觉，很难被替代'],
    cta: '扫码报名，{deadline}截止',
    hashtags: ['#志愿公益', '#校园服务', '#一起做'],
  },
};

/** 日期格式化：2026-11-20 → 11 月 20 日 */
export function formatDateCn(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) throw new Error(`日期格式应为 yyyy-mm-dd，收到 ${iso}`);
  return `${Number(m[2])} 月 ${Number(m[3])} 日`;
}

/** 按剩余天数给出紧迫感文案 */
export function urgencyText(daysLeft) {
  const d = Number(daysLeft);
  if (!Number.isFinite(d)) return '';
  if (d <= 0) return '报名已截止';
  if (d <= 2) return `仅剩 ${d} 天，名额先到先得`;
  if (d <= 7) return `还有 ${d} 天截止`;
  return `报名通道已开启，${d} 天后截止`;
}

/**
 * 生成宣传文案
 * @param {{name:string,type:string,grade?:string,date:string,venue:string,participants?:number,audience?:number,deadline?:string,daysLeft?:number,organizer?:string}} input
 */
export function generatePromo(input) {
  const {
    name,
    type,
    grade = '全体同学',
    date,
    venue,
    participants = 0,
    audience = 0,
    deadline = '',
    daysLeft,
    organizer = '计算机学院学生会',
  } = input ?? {};

  if (!name) throw new Error('缺少活动名称');
  if (!TONE[type]) throw new Error(`不支持的活动类型：${type}，可选 ${Object.keys(TONE).join(' / ')}`);
  if (!date) throw new Error('缺少活动日期');
  if (!venue) throw new Error('缺少活动场地');

  const t = TONE[type];
  const vars = {
    name,
    grade,
    date: formatDateCn(date),
    venue,
    participants: participants || audience || 100,
    audience: audience || participants || 100,
    deadline: deadline ? formatDateCn(deadline) : '额满即止',
  };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));

  return {
    type,
    typeLabel: EVENT_TYPES[type],
    headline: fill(t.headline),
    subhead: fill(t.sub),
    hooks: t.hooks.map(fill),
    cta: fill(t.cta),
    hashtags: [...t.hashtags],
    urgency: urgencyText(daysLeft),
    footer: `${organizer} · ${formatDateCn(date)}`,
    // 三条渠道的投放建议，配合 knowledge/宣传标准.md
    channels: [
      { channel: '公众号推文', format: '长图文 900×383', publishAt: '活动前 7 天' },
      { channel: '班级群转发', format: '单图文 + 报名二维码', publishAt: '活动前 5 天' },
      { channel: '线下海报', format: 'A2 竖版 420×594mm', publishAt: '活动前 3 天' },
    ],
  };
}
