// 빈 의자에 사람을 초대하고, 받은 사람의 '앉을게요' 답장을 하객 수에 넣습니다.
// 서버가 없어 모든 것을 주소로 주고받습니다. 이름과 연락처는 묻지 않습니다.
//   초대장 주소  s 어느 쪽 손님인지(g 신랑, b 신부), d 예식 날짜. 보증인원과 식대는 담지 않습니다.
//   답장 주소    sit 앉을 사람 수, s 어느 쪽, r 답장마다 다른 표시(같은 답장을 두 번 세지 않으려는 것)

import { clean, emptyChairs, won } from './calc.mjs';
import { sideName } from './words.mjs';

export const SEAT_MAX = 10;
const keyOf = (side) => (side === 'g' ? 'groom' : 'bride');
const count = (n) => won(n).slice(0, -1);

/** 달력에 있는 날짜(YYYY-MM-DD)만 돌려줍니다. */
function realDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === m[0] ? m[0] : '';
}

export function inviteQuery({ side, date = '' }) {
  const p = new URLSearchParams({ s: side === 'g' ? 'g' : 'b' });
  if (realDate(date)) p.set('d', date);
  return p.toString();
}

export const inviteFrom = (params) => ({ side: params.get('s') === 'g' ? 'g' : 'b', date: realDate(params.get('d')) });

export const replyQuery = ({ side, n, id }) => new URLSearchParams({ sit: String(n), s: side, r: id }).toString();

/** 답장 주소에서 읽은 것. 모양이 틀리면 null입니다. */
export function replyFrom(params) {
  const [n, side, id] = [Number(params.get('sit')), params.get('s'), params.get('r') ?? ''];
  if (!Number.isInteger(n) || n < 1 || n > SEAT_MAX || !['g', 'b'].includes(side) || !/^[a-z0-9]{4,16}$/.test(id)) return null;
  return { side, n, id };
}

/**
 * 답장 하나를 하객 수에 넣습니다. 같은 답장을 다시 열면 그대로 두고, 사람 수를 고쳐 보낸 답장이면 달라진 만큼만 고칩니다.
 * @param {object} state 계산기의 숫자
 * @param {Record<string, {s: 'g'|'b', n: number}>} taken 지금까지 받은 답장
 * @param {{side: 'g'|'b', n: number, id: string}} reply
 */
export function takeSeat(state, taken, reply) {
  const next = { ...state };
  const old = taken[reply.id];
  if (old) next[keyOf(old.s)] -= old.n;
  next[keyOf(reply.side)] += reply.n;
  const after = emptyChairs(next);
  return {
    state: clean(next),
    taken: { ...taken, [reply.id]: { s: reply.side, n: reply.n } },
    added: reply.n - (old?.n ?? 0),
    before: emptyChairs(state),
    after,
  };
}

/** 답장을 연 화면의 제목. */
export function seatHead({ reply, added, before, after }) {
  if (added === 0) return '이미 넣은 답장입니다';
  const filled = before.emptySeats - after.emptySeats;
  return filled > 0 ? `빈 의자 ${count(filled)}개가 찼습니다` : `손님 ${count(reply.n)}명이 더 옵니다`;
}

/** 답장을 연 사람에게 제목 아래에 보여 줄 말. known은 이 브라우저에 적어 둔 숫자가 있는지. */
export function seatLines({ reply, added, before, after, known }) {
  if (added === 0) return [`이미 넣은 답장입니다. 빈 의자는 ${after.emptySeats ? `그대로 ${count(after.emptySeats)}개입니다` : '없습니다'}.`];
  const who = `${sideName(reply.side)} 손님 ${count(reply.n)}명이 앉겠다고 답했습니다.`;
  let what = `빈 의자가 ${count(before.emptySeats)}개에서 ${count(after.emptySeats)}개로, ${won(before.emptyCost)}에서 ${won(after.emptyCost)}으로 줄었습니다.`;
  if (!before.emptySeats) what = `보증인원을 이미 채워 빈 의자는 없습니다. 하객 수에 ${count(added)}명을 더했습니다.`;
  else if (!after.emptySeats) what = `남은 빈 의자 ${count(before.emptySeats)}개를 모두 채워 빈 의자값 ${won(before.emptyCost)}이 없어졌습니다.`;
  else if (after.emptySeats >= before.emptySeats) what = `빈 의자는 ${count(after.emptySeats)}개, ${won(after.emptyCost)}입니다.`;
  return [`${who} ${what}`, ...(known ? [] : ['이 브라우저에는 적어 둔 숫자가 없어 예시 숫자에 더했습니다. 계산하던 브라우저에서 이 주소를 다시 열면 내 숫자에 더해집니다.'])];
}

/** 초대하는 곳에 적는 말. 한 명이 와서 앉으면 빈 의자값이 어떻게 되는지입니다. r은 emptyChairs의 결과입니다. */
export function inviteWords(r) {
  const each = `${won(r.input.mealPrice)}씩`;
  if (!r.emptySeats) return `지금 숫자로는 빈 의자가 없습니다. 손님이 더 오면 한 명마다 식대를 ${each} 더 냅니다.`;
  const short = r.sides ? ['g', 'b'].filter((side) => r.sides[keyOf(side)].empty) : [];
  if (short.length === 1) return `양가를 따로 세는 계약이라 ${sideName(short[0])} 손님이 와야 빈 의자가 찹니다. 한 명이 앉을 때마다 ${each} 줄어듭니다.`;
  return `이미 식대를 내기로 한 자리라, 한 명이 와서 앉을 때마다 빈 의자값이 ${each} 줄어듭니다.`;
}

/* ---------- 주고받는 글 ---------- */

export const inviteText = (url) => `결혼식에 자리를 하나 맡아 두었어요. 식사도 준비되어 있으니 편하게 와서 앉아 주세요. 올 수 있으면 아래에서 ‘앉을게요’를 눌러 주세요.\n${url}`;

export const seatReplyText = (n, url) => `앉을게요! ${n > 1 ? `${count(n)}명 갈게요.` : '제 자리 하나 남겨 주세요.'}\n${url}`;

export const declineText = '이번엔 가기 어려워요. 자리 맡아 줘서 고마워요. 결혼 진심으로 축하해요!';

export function weddingWords(date) {
  const ymd = realDate(date);
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return `예식은 ${y}년 ${m}월 ${d}일 ${'일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}요일입니다.`;
}
