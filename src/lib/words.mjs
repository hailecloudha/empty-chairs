// 계산 결과를 화면에 쓸 문장으로 바꿉니다. 처음 HTML(빌드)과 브라우저가 같은 문장을 쓰도록 한 파일에 둡니다.

import { emptyChairs, withTurnout, won } from './calc.mjs';

/** 계약서에 서명하기 전에 예식장에 물어볼 세 가지. */
export const ASKS = Object.freeze([
  {
    id: 'adjust',
    q: '보증인원은 예식 며칠 전까지, 몇 명까지 줄일 수 있나요?',
    why: '줄일 수 없는 계약이면 처음 적은 숫자가 그대로 청구됩니다.',
  },
  {
    id: 'sides',
    q: '보증인원은 양가 하객을 합쳐서 세나요, 신랑 쪽과 신부 쪽을 따로 세나요?',
    why: '따로 세면 한쪽이 넘쳐도 모자란 쪽의 빈 의자값을 냅니다.',
  },
  {
    id: 'tickets',
    q: '하객이 보증인원보다 적게 오면 남은 식권은 어떻게 정산하나요?',
    why: '답례품으로 바꿔 주는지, 돌려주는지, 그냥 없어지는지 계약서에 적어 달라고 하세요.',
  },
]);

export const ASK_KIDS = Object.freeze({
  id: 'kids',
  q: '어린이는 보증인원에 들어가나요, 식대를 따로 받나요?',
  why: '따로 받는 곳은 빈 의자가 있어도 어린이 식대를 더 청구합니다.',
});

const count = (n) => won(n).slice(0, -1);

/** 답 가운데 보증인원을 말한 답과, 덜 와도 낸다고 알려 준 답이 몇 편인지. */
export function toldWords(answers, guarantee, pay) {
  const head = `답 ${count(answers)}편 가운데`;
  if (!guarantee && !pay) return `${head} 보증인원을 말한 답은 없습니다.`;
  return pay
    ? `${head} 보증인원을 말한 답은 ${count(guarantee)}편, 하객이 덜 와도 낸다고 알려 준 답은 ${count(pay)}편입니다.`
    : `${head} 보증인원을 말한 답은 ${count(guarantee)}편이지만, 하객이 덜 와도 낸다고 알려 준 답은 없습니다.`;
}

/** AI에게 다시 물을 때 쓸 질문. AI 답에 잘 나오지 않은 것을 콕 집어 묻습니다. */
export function askAgain(r, where = '') {
  return [
    `${where || '우리 지역'} 웨딩홀을 추천해 줘. ${r.attending ? `올 하객은 ${count(r.attending)}명쯤이야.` : '올 하객 수는 아직 몰라.'}`,
    '곳마다 보증인원과 1인 식대, 그 숫자를 어디서 봤는지 적어 줘.',
    '하객이 보증인원보다 적게 오면 얼마를 더 내는지 계산해 줘.',
    '보증인원을 언제까지 몇 명까지 줄일 수 있는지, 양가 하객을 합쳐 세는지, 남은 식권은 어떻게 하는지도 알려 줘.',
    '확인할 수 없는 것은 모른다고 적어 줘.',
  ].join(' ');
}

/** 하객 입장 장면이 도는 동안 금액 아래에 보여 주는 말. */
export function showStart(r) {
  return `보증인원 ${count(r.totalGuarantee)}명으로 계약했습니다. 하객 ${count(r.attending)}명이 들어옵니다.`;
}

/** 하객 입장 장면이 끝난 뒤 금액 아래에 보여 주는 말. */
export function showNote(r) {
  const people = `하객 ${count(r.attending)}명이`;
  return r.emptySeats > 0
    ? `${people} 모두 앉아도 이 돈은 그대로 냅니다.`
    : `${people} 보증인원을 채웠습니다. 빈 의자값은 없습니다.`;
}

/* ---------- 부모님께 하객 수 여쭤보기 ---------- */

export const sideName = (side) => (side === 'g' ? '신랑 쪽' : '신부 쪽');

export function askText(side, url) {
  return `결혼식에 ${sideName(side)}에서는 몇 분이나 오실 것 같으세요? 아래 주소에서 숫자만 눌러 답장해 주세요.\n${url}`;
}

export function replyText(side, n, url) {
  return `${sideName(side)} 하객은 ${count(n)}명쯤 올 것 같아.\n${url}`;
}

/** 숫자를 고르는 동안 보여 주는 말. */
export function askLive(r) {
  const both = `양가를 더하면 ${count(r.attending)}명입니다.`;
  if (!r.totalGuarantee) return both;
  if (!r.emptySeats) return `${both} 예식장에 약속한 ${count(r.totalGuarantee)}명을 채웠습니다.`;
  const cost = `오지 않은 ${count(r.emptySeats)}명의 식대 ${won(r.emptyCost)}도 냅니다.`;
  return r.sides ? `${both} 양가를 따로 세는 계약이라 ${cost}` : `${both} 예식장에 약속한 ${count(r.totalGuarantee)}명보다 적어서, ${cost}`;
}

/* ---------- 다시 왔을 때 알려 주는 말 ---------- */

/** 두 날짜(YYYY-MM-DD) 사이의 날 수. 날짜가 아니면 null입니다. */
export function daysBetween(from, to) {
  const [a, b] = [from, to].map((d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? Date.parse(d) : NaN));
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86_400_000);
}

/** 초대에 답한 사람 수. taken은 답장마다 다른 표시를 이름으로 삼은 묶음입니다(src/lib/seat.mjs의 takeSeat). */
export function satWords(taken = {}) {
  const list = Object.values(taken);
  return list.length ? `지금까지 답장 ${count(list.length)}통으로 ${count(list.reduce((sum, t) => sum + (Number(t?.n) || 0), 0))}명이 앉기로 했습니다.` : '아직 온 답장이 없습니다.';
}

/** 카카오톡, 네이버, 인스타그램, 페이스북 앱 안에서 열린 화면인지. 이런 화면에서는 카메라가 막히기도 합니다. */
export const inApp = (agent) => /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FB_IAB|; wv\)/i.test(agent);

/**
 * '우리 집에 놓아 보기' 화면의 말. 의자를 n개까지 놓은 때입니다.
 * 초대장의 의자(head가 있는 경우)에는 돈 이야기를 적지 않습니다.
 * @param {{count: number, price?: number, head?: string, tag?: string}} pick
 */
export function roomWords(pick, n) {
  if (pick.head) return { head: pick.head, sum: '', tag: pick.tag ?? '', alt: `방에 의자 ${count(pick.count)}개를 놓은 화면. ${pick.head}` };
  return { head: `빈 의자 ${count(n)}개`, sum: won(n * pick.price), tag: won(pick.price), alt: `방에 빈 의자 ${count(pick.count)}개를 놓은 화면. ${won(pick.count * pick.price)}` };
}

/**
 * @param {{today:string, seen:{at:string, week?:string, answers?:number, pay?:number}|null, reply?:{side:string, n:number, known:boolean}|null,
 *   result?:object|null, wedding?:{weddingDate:string, daysBefore:number}|null, week?:string|null, told?:{answers:number, pay:number}|null,
 *   said?:{key:string, name:string, guarantee:number}|null, seats?:object}} args
 *   seen은 지난번에 연 날과 그때 본 측정 주와 숫자, reply는 답장으로 받은 숫자, result는 저장해 둔 숫자로 한 계산,
 *   said는 고른 지역 묶음에서 AI가 말한 보증인원의 이번 주 가운데 값, seats는 지금까지 받은 초대 답장
 */
export function backLines({ today, seen, reply = null, result = null, wedding = null, week = null, told = null, said = null, seats = {} }) {
  const lines = [];
  if (reply) lines.push(`${sideName(reply.side)} 하객 ${count(reply.n)}명이라는 답장을 넣었습니다. ${reply.known ? '나머지는 이 기기에 적어 둔 숫자입니다.' : '나머지는 예시 숫자이니 내 숫자로 바꾸세요.'}`);
  if (!seen?.at || seen.at === today) return lines;
  if (result && !reply) lines.push(result.emptySeats ? `지난번에 넣은 숫자로는 빈 의자 ${count(result.emptySeats)}개, ${won(result.emptyCost)}입니다.` : '지난번에 넣은 숫자로는 빈 의자가 없습니다.');
  if (Object.keys(seats).length) lines.push(satWords(seats));
  const toWedding = daysBetween(today, wedding?.weddingDate);
  if (toWedding !== null && toWedding >= 0) {
    const left = toWedding - (Number(wedding.daysBefore) || 0);
    if (left > 0) lines.push(`예식장에 마지막 인원을 알리는 날까지 ${count(left)}일 남았습니다.`);
    else if (left === 0) lines.push('오늘은 예식장에 마지막 인원을 알리는 날입니다.');
    else lines.push(`예식까지 ${count(toWedding)}일 남았습니다. 예식장에 마지막 인원을 알리는 날은 지났습니다.`);
  }
  if (week && told && seen.week && seen.week < week) {
    lines.push(`지난번에 보신 뒤 AI 답을 새로 받았습니다. 이번 주 ${count(told.answers)}편 가운데 덜 와도 낸다고 알려 준 답은 ${count(told.pay)}편입니다${seen.answers ? `(그때는 ${count(seen.answers)}편 가운데 ${count(seen.pay ?? 0)}편)` : ''}.`);
    const was = Number(seen.said?.[said?.key]);
    if (was > 0 && said.guarantee > 0) {
      lines.push(`AI가 말한 ${said.name} 예식장의 보증인원 가운데 값은 ${was === said.guarantee ? `그대로 ${count(was)}명입니다` : `${count(was)}명에서 ${count(said.guarantee)}명으로 바뀌었습니다`}.`);
    }
  }
  return lines;
}

/** 큰 금액 글자가 제목 글꼴(주아)에서 차지하는 폭(em). 금액이 길어지면 글자 크기를 줄여 한 줄에 넣는 데 씁니다. */
export function moneyEm(text) {
  let em = 0.05;
  for (const ch of text) em += ch === ',' ? 0.275 : ch === '원' ? 0.825 : 0.595;
  return Math.round(em * 100) / 100;
}

/**
 * @param {ReturnType<typeof emptyChairs>} r
 * @returns {{tone:'idle'|'empty'|'ok', headline:string, money:string, how:string, whatif:string[]}}
 */
export function resultWords(r) {
  const { input } = r;
  const p = input.mealPrice;
  if (r.totalGuarantee === 0) {
    return {
      tone: 'idle',
      headline: '보증인원을 넣어 주세요',
      money: '0원',
      how: '계약서나 견적서에 적힌 보증인원을 넣으면 빈 의자 수와 값을 계산합니다.',
      whatif: [],
    };
  }

  const whatif = [];
  let headline;
  let how;
  let tone;

  if (r.emptySeats > 0) {
    tone = 'empty';
    headline = `빈 의자 ${r.emptySeats}개`;
    if (r.sides) {
      const part = (label, s) => (s.empty > 0
        ? `${label}은 보증 ${s.guarantee}명에 ${s.guests}명이 와서 빈 의자 ${s.empty}개`
        : `${label}은 보증 ${s.guarantee}명을 채웠습니다`);
      const g = part('신랑 쪽', r.sides.groom);
      const b = part('신부 쪽', r.sides.bride);
      how = `${g}${g.endsWith('습니다') ? '.' : ','} ${b}${b.endsWith('습니다') ? '.' : '.'} 한 명에 ${won(p)}씩 냅니다.`;
    } else {
      how = `보증인원 ${r.totalGuarantee}명보다 ${r.emptySeats}명 적습니다. 한 명에 ${won(p)}씩 냅니다.`;
    }
  } else {
    tone = 'ok';
    headline = '빈 의자 없음';
    how = r.overGuests > 0
      ? `하객 ${r.attending}명이 보증인원 ${r.totalGuarantee}명보다 ${r.overGuests}명 많습니다. 넘는 ${r.overGuests}명의 식대 ${won(r.overGuests * p)}은 따로 더 냅니다.`
      : `올 하객 ${r.attending}명이 보증인원 ${r.totalGuarantee}명과 같습니다.`;
  }

  // 하객이 열 명 중 한 명꼴로 덜 올 때
  if (r.attending > 0 && p > 0) {
    const less = withTurnout(input, 0.9);
    if (r.emptySeats > 0 && less.extraCost > 0) {
      whatif.push(`하객이 열 명 중 한 명꼴로 덜 오면 빈 의자값은 ${won(less.emptyCost)}이 됩니다. 지금보다 ${won(less.extraCost)} 많습니다.`);
    } else if (r.emptySeats === 0 && less.emptyCost > 0) {
      whatif.push(`하객이 열 명 중 한 명꼴로 덜 오면 빈 의자가 ${less.emptySeats}개 생기고 ${won(less.emptyCost)}을 냅니다.`);
    } else if (r.emptySeats === 0) {
      const billedDrop = (r.billedHeads - less.billedHeads) * p;
      whatif.push(`하객이 열 명 중 한 명꼴로 덜 와도 빈 의자는 생기지 않습니다. 식대는 ${won(billedDrop)} 줄어듭니다.`);
    }
  }

  // 하객이 보증인원을 넘을 것 같으면 마지막 확정 때 미리 올려 두기 쉽습니다. 넘는 하객은 온 만큼 내므로 올려도 값은 줄지 않습니다.
  if (!r.sides && r.overGuests > 0 && p > 0) {
    whatif.push(`보증인원을 미리 ${r.attending}명으로 올려도 식대는 그대로입니다. 그만큼 오지 않으면 빈 의자값만 생깁니다. 올리기 전에, 보증인원보다 몇 명까지 더 식사할 수 있는지 물어보세요.`);
  }

  if (r.emptySeats > 0 && p > 0) {
    if (r.sides) {
      whatif.push(`보증인원을 한 명 낮춰 계약할 때마다 ${won(p)}을 덜 냅니다. 빈 의자가 있는 쪽에서만 그렇습니다.`);
    } else if (r.emptySeats >= 10) {
      whatif.push(`보증인원을 10명 낮춰 계약할 때마다 ${won(10 * p)}을 덜 냅니다.`);
    } else {
      whatif.push(`보증인원을 ${r.attending}명으로 낮춰 계약하면 빈 의자값이 없어집니다.`);
    }
  }

  if (r.splitPenalty > 0) {
    whatif.push(`양가를 합쳐서 세는 계약이라면 ${won(r.splitPenalty)}을 덜 냅니다.`);
  }

  if (r.kidsExtra > 0) {
    const avoid = r.kidsAvoidable > 0 ? ` 어린이를 보증인원에 넣어 세는 계약이라면 이 가운데 ${won(r.kidsAvoidable)}은 내지 않습니다.` : '';
    whatif.push(`어린이 ${input.kids}명 식대 ${won(r.kidsExtra)}은 따로 냅니다.${avoid}`);
  }

  if (p > 0) {
    whatif.push(`식대로 내는 돈은 모두 ${won(r.mealTotal)}입니다. ${r.billedHeads}명분${r.kidsExtra > 0 ? `에 어린이 ${input.kids}명분을 더한 값` : ''}입니다.`);
  }

  return { tone, headline, money: won(r.emptyCost), how, whatif };
}

/** 물어볼 질문을 복사해서 보낼 글로 만듭니다. */
export function asksText({ kids = false } = {}) {
  const list = kids ? [...ASKS, ASK_KIDS] : ASKS;
  return ['웨딩홀 계약 전에 물어볼 것', ...list.map((a, i) => `${i + 1}. ${a.q}`)].join('\n');
}

/** 배우자에게 보낼 글. 계산 결과, 질문, 같은 숫자가 열리는 주소를 담습니다. */
export function shareText(r, url) {
  const w = resultWords(r);
  const lines = [];
  if (w.tone === 'idle') lines.push('웨딩홀 보증인원을 넣고 빈 의자값을 계산해 봐.');
  else lines.push(`우리 숫자로 계산해 봤어. ${w.headline}, ${w.money}.`, w.how);
  lines.push('', asksText({ kids: r.input.kids > 0 }), '', url);
  return lines.join('\n');
}

/** 확정하는 날보다 이만큼 앞서 하객을 다시 셉니다. */
const RECOUNT = 14;

/** 달력 파일은 한 줄이 75바이트를 넘으면 접어서 다음 줄에 빈칸을 앞세워 잇습니다(RFC 5545). */
function folded(line) {
  const out = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 74) {
      out.push(part);
      part = ' ';
      size = 1;
    }
    part += ch;
    size += n;
  }
  return [...out, part].join('\r\n');
}

/**
 * 하객을 다시 세는 날과 보증인원을 확정하는 날을 달력 파일(.ics)로 만듭니다. 두 날 모두 아침 9시에 알리고,
 * 적어 둔 숫자가 그대로 열리는 주소를 담습니다.
 * @param {{weddingDate: string, daysBefore: number, url?: string, today?: string}} args 날짜는 YYYY-MM-DD.
 *   today보다 앞선 '다시 세는 날'은 넣지 않습니다.
 */
export function icsFor({ weddingDate, daysBefore = 14, url = '', today = '' }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(weddingDate ?? ''));
  if (!m) return null;
  const days = Math.max(0, Math.min(365, Math.round(Number(daysBefore) || 0)));
  const dayBefore = (n) => new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - n));
  if (Number.isNaN(dayBefore(days).getTime())) return null;
  const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');
  const stamp = `${ymd(new Date())}T000000Z`;
  const event = (id, before, title, lines) => {
    const day = dayBefore(before);
    return [
      'BEGIN:VEVENT',
      `UID:${id}-${ymd(day)}@empty-chairs`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(day)}`,
      `DTEND;VALUE=DATE:${ymd(dayBefore(before - 1))}`,
      `SUMMARY:${title} (예식 ${before}일 전)`,
      `DESCRIPTION:${[...lines, url].filter(Boolean).join('\\n')}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${title}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    ];
  };
  const recount = days + RECOUNT;
  const past = /^\d{4}-\d{2}-\d{2}$/.test(today) && dayBefore(recount).toISOString().slice(0, 10) < today;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//empty-chairs//KO',
    ...(past ? [] : event('recount', recount, '하객 수 다시 세어 보기', ['받은 답장을 세어 하객 수를 고치고 빈 의자값을 다시 보는 날입니다.', '아래 주소를 열면 적어 둔 숫자가 그대로 나옵니다.'])),
    ...event('guarantee', days, '웨딩홀 보증인원 확정', ['예식장에 마지막 보증인원을 알리는 날입니다.', '받은 답장 수를 세고, 줄일 수 있는 만큼 줄여 달라고 하세요.']),
    'END:VCALENDAR',
    '',
  ].map(folded).join('\r\n');
}
