/**
 * 日程编排（Agent「流程官」的规则实现）
 *
 * 规则：
 * - 时间片首尾相接，自动跳过 12:00-13:30 午休
 * - 跨午休的环节切成两段（12:00 前一段，13:30 后续完），不整体推迟到下午
 * - 总时长不得超过当日可用窗口，超出即告警并指出超出的分钟数
 * - 每个环节必须有责任人与交付物，否则给出"待补齐"提示
 */

const LUNCH_START = 12 * 60;
const LUNCH_END = 13 * 60 + 30;

/** "08:30" → 510（分钟数） */
export function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ''));
  if (!m) throw new Error(`时间格式应为 HH:mm，收到 ${hhmm}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`时间越界：${hhmm}`);
  return h * 60 + min;
}

/** 510 → "08:30" */
export function toHhmm(minutes) {
  const total = Math.max(0, Math.round(Number(minutes)));
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * 生成日程
 * @param {{date:string, start:string, end:string, slots:Array<{title:string,minutes:number,owner?:string,output?:string}>}} input
 */
export function buildSchedule({ date, start = '08:30', end = '18:00', slots = [] } = {}) {
  if (!date) throw new Error('缺少日期');
  if (!Array.isArray(slots) || slots.length === 0) throw new Error('日程至少需要一个环节');

  const dayStart = toMinutes(start);
  const dayEnd = toMinutes(end);
  const capacity = dayEnd - dayStart;
  if (capacity <= 0) throw new Error('结束时间必须晚于开始时间');

  let cursor = dayStart;
  const rows = [];
  // 开始时间已在午休时段或之后，就不再需要插入午休
  let lunchInserted = dayStart >= LUNCH_START;
  let itemMinutes = 0;
  let currentSlot = null;

  const pushBreak = () => {
    rows.push({
      kind: 'break',
      title: '午休',
      start: toHhmm(LUNCH_START),
      end: toHhmm(LUNCH_END),
      minutes: LUNCH_END - LUNCH_START,
      owner: '—',
      output: '—',
    });
    cursor = LUNCH_END;
    lunchInserted = true;
  };

  const pushItem = (title, minutes) => {
    rows.push({
      kind: 'item',
      title,
      start: toHhmm(cursor),
      end: toHhmm(cursor + minutes),
      minutes,
      owner: currentSlot.owner ?? '待指派',
      output: currentSlot.output ?? '待补齐',
    });
    cursor += minutes;
    itemMinutes += minutes;
  };

  for (const [i, s] of slots.entries()) {
    if (!s.title) throw new Error(`第 ${i + 1} 个环节缺少 title`);
    const minutes = Number(s.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) throw new Error(`「${s.title}」时长必须为正数`);
    currentSlot = s;

    // 跨午休的环节被切成两段：先排到 12:00，午休后再续上剩余分钟，
    // 而不是把整个环节推迟到 13:30 才开始——后者会让上午场凭空晚 3 个多小时。
    let remaining = minutes;
    let part = 1;
    while (remaining > 0) {
      if (!lunchInserted && cursor >= LUNCH_START && cursor < LUNCH_END) pushBreak();

      if (!lunchInserted && cursor < LUNCH_START) {
        const available = LUNCH_START - cursor;
        const take = Math.min(remaining, available);
        pushItem(part > 1 ? `${s.title}（续）` : s.title, take);
        remaining -= take;
        part += 1;
        if (remaining > 0) pushBreak();
        continue;
      }

      pushItem(part > 1 ? `${s.title}（续）` : s.title, remaining);
      remaining = 0;
      part += 1;
    }
  }

  const usedMinutes = itemMinutes;
  const warnings = [];
  if (usedMinutes > capacity) {
    warnings.push(`日程总时长 ${usedMinutes} 分钟，超出当日窗口 ${capacity} 分钟（超 ${usedMinutes - capacity} 分钟），建议压缩或增加一天`);
  }
  if (rows.some((r) => r.owner === '待指派')) warnings.push('存在未指派负责人的环节');
  if (rows.some((r) => r.output === '待补齐')) warnings.push('存在未明确交付物的环节');

  return {
    date,
    window: { start: toHhmm(dayStart), end: toHhmm(dayEnd), capacityMinutes: capacity },
    usedMinutes,
    utilization: capacity > 0 ? Math.round((usedMinutes / capacity) * 100) : 0,
    rows,
    warnings,
  };
}
