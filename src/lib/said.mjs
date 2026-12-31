// AI가 예식장마다 말한 숫자를 모으고, 전화 기록표에 쓸 문장으로 바꿉니다. 빌드와 브라우저가 같은 파일을 씁니다.
// 여기 나오는 숫자는 AI가 답에 적은 말입니다. 확인된 값이 아니므로 화면에서도 늘 그렇게 부릅니다.

import { emptyChairs, won } from './calc.mjs';

const comma = (n) => won(n).slice(0, -1);
const low = (list) => (list.length ? Math.min(...list) : 0);
const high = (list) => (list.length ? Math.max(...list) : 0);
// "7만 원대"는 79,999원까지, "5만 8천 원대"는 58,999원까지로 봅니다.
const slack = (price) => (price % 10_000 === 0 ? 9_999 : 999);
/** 이 AI가 말한 식대의 가장 큰 값. 어림이면 그 끝까지입니다. */
export const priceTop = (s) => high(s.price) + (s.about ? slack(high(s.price)) : 0);

/**
 * 여러 AI가 말한 숫자를 하나로 모읍니다. 계산에는 가장 낮은 숫자(g, p)를 씁니다.
 * 보증인원이 두 배 넘게 벌어지면("30명 또는 200명") 어느 쪽인지 알 수 없어 wide로 표시하고 계산에 쓰지 않습니다.
 * @param {{guarantee: number[], price: number[], about?: boolean}[]} said
 * @returns {{g: number, gMax: number, p: number, pMax: number, wide: boolean}|null}
 */
export function mergeSaid(said = []) {
  const g = said.flatMap((s) => s.guarantee ?? []);
  const p = said.flatMap((s) => s.price ?? []);
  if (!g.length && !p.length) return null;
  return { g: low(g), gMax: high(g), p: low(p), pMax: high(said.filter((s) => s.price?.length).map(priceTop)), wide: high(g) > low(g) * 2 };
}

/** 가운데 값. 짝수 개면 가운데 두 값의 평균입니다. */
export function median(list = []) {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  if (!sorted.length) return 0;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * AI가 숫자를 말한 예식장을 지역 묶음별로 모읍니다. 한 예식장은 AI마다 숫자가 달라도 가장 낮은 숫자 하나로 세고,
 * 보증인원이 두 배 넘게 갈린 곳은 보증인원에서 뺍니다.
 * @param {Iterable<{said: {question: string, guarantee: number[], price: number[]}[]}>} halls hallIndex가 모은 예식장
 * @param {(question: string) => string|null} groupOf 질문이 묻는 지역의 묶음. 전국 질문이면 null
 * @returns {Record<string, {guarantee: number[], mealPrice: number[]}>} 작은 숫자부터. national은 모든 예식장
 */
export function saidLists(halls, groupOf) {
  const lists = {};
  const add = (group, said) => {
    const m = mergeSaid(said);
    if (!m) return;
    const row = (lists[group] ??= { guarantee: [], mealPrice: [] });
    if (m.g && !m.wide) row.guarantee.push(m.g);
    if (m.p) row.mealPrice.push(m.p);
  };
  for (const { said = [] } of halls) {
    add('national', said);
    for (const [group, list] of Map.groupBy(said, (s) => groupOf(s.question))) if (group) add(group, list);
  }
  for (const row of Object.values(lists)) for (const list of Object.values(row)) list.sort((x, y) => x - y);
  return lists;
}

/**
 * 묶음마다 보증인원과 식대의 가운데 값.
 * @returns {Record<string, {guarantee: number, halls: number, mealPrice: number, priced: number}>}
 *   halls와 priced는 가운데 값을 낸 예식장 수
 */
export function saidByGroup(halls, groupOf) {
  return Object.fromEntries(Object.entries(saidLists(halls, groupOf)).map(([group, { guarantee, mealPrice }]) => [group, {
    guarantee: median(guarantee), halls: guarantee.length, mealPrice: median(mealPrice), priced: mealPrice.length,
  }]));
}

function range(list, unit) {
  const lo = low(list);
  const hi = high(list);
  if (lo === hi) return `${comma(lo)}${unit}`;
  return hi > lo * 2 ? `${comma(lo)}${unit} 또는 ${comma(hi)}${unit}` : `${comma(lo)}~${comma(hi)}${unit}`;
}

function aboutPrice(list) {
  const lo = low(list);
  const hi = high(list);
  if (lo % 10_000 || hi % 10_000) return `${range(list, '원')}대`;
  return lo === hi ? `${lo / 10_000}만 원대` : `${lo / 10_000}만~${hi / 10_000}만 원대`;
}

/** "48,000원", "3만 원대" */
export const priceWords = ({ price = [], about = false }) => (about ? aboutPrice(price) : range(price, '원'));

/** "보증 250~300명, 식대 7만 원대" */
export function figureWords({ guarantee = [], price = [], about = false } = {}) {
  const bits = [];
  if (guarantee.length) bits.push(`보증 ${range(guarantee, '명')}`);
  if (price.length) bits.push(`식대 ${priceWords({ price, about })}`);
  return bits.join(', ');
}

/** 여러 AI가 말한 숫자를 한 줄로 줄인 말. */
export function saidWords(said = []) {
  const priced = said.filter((s) => s.price?.length);
  return figureWords({
    guarantee: said.flatMap((s) => s.guarantee ?? []),
    price: priced.flatMap((s) => s.price),
    about: priced.length > 0 && priced.every((s) => s.about),
  });
}

/**
 * 같은 예식장의 식대를 두고 가장 멀리 벌어진 두 AI를 찾습니다. 싼 쪽이 말한 가장 큰 값에서 비싼 쪽이 말한 가장 작은 값까지 잽니다.
 * @returns {{gap: number, low: object, high: object}|null} 겹치면 gap이 0이고, 식대를 말한 AI가 둘이 안 되면 null
 */
export function priceGap(said = []) {
  const rows = said.filter((s) => s.price?.length);
  if (new Set(rows.map((s) => s.model_id)).size < 2) return null;
  let found = { gap: 0, low: rows[0], high: rows[0] };
  for (const a of rows) {
    for (const b of rows) {
      const gap = low(b.price) - priceTop(a);
      if (a.model_id !== b.model_id && gap > found.gap) found = { gap, low: a, high: b };
    }
  }
  return found;
}

/**
 * AI끼리 말한 숫자가 어긋나는지 봅니다. 두 AI가 말한 범위가 겹치지 않으면 어긋난 것입니다.
 * @returns {boolean|null} 같은 것을 말한 AI가 둘이 안 되면 null
 */
export function differs(said = []) {
  const span = (s, key) => (key === 'price' ? [low(s.price), priceTop(s)] : [low(s.guarantee), high(s.guarantee)]);
  let compared = false;
  for (const key of ['guarantee', 'price']) {
    const rows = said.filter((s) => s[key]?.length);
    for (const [i, a] of rows.entries()) {
      for (const b of rows.slice(i + 1)) {
        if (a.model_id === b.model_id) continue;
        compared = true;
        const [aLow, aHigh] = span(a, key);
        const [bLow, bHigh] = span(b, key);
        if (aHigh < bLow || bHigh < aLow) return true;
      }
    }
  }
  return compared ? false : null;
}

function gap(heard, from, to, more, less, unit) {
  if (heard > to) return `${comma(heard - to)}${unit} ${more}`;
  if (heard < from) return `${comma(from - heard)}${unit} ${less}`;
  return '';
}

/** 계산에 쓸 숫자가 모자랄 때, 무엇을 물어봐야 하는지. */
function missing(ai) {
  const then = '전화로 물어 적으면 계산합니다.';
  if (ai.wide) return `AI가 말한 보증인원이 ${comma(ai.g)}명과 ${comma(ai.gMax)}명으로 갈립니다. ${then}`;
  return ai.g ? `식대는 말하지 않았습니다. ${then}` : `보증인원은 말하지 않았습니다. ${then}`;
}

/**
 * 전화 기록표 한 줄의 결과 문장. 들은 숫자가 있으면 그 숫자로, 없으면 AI가 말한 숫자로 계산합니다.
 * @param {ReturnType<typeof mergeSaid>} ai
 * @param {{g?: number, p?: number}|null} heard 전화해서 들은 숫자
 * @param {object} state 계산기에 넣은 하객 수와 세는 방식
 * @returns {{tone: 'none'|'ask'|'part'|'ai'|'mixed'|'heard', lead: string, main: string, note: string}}
 *   main은 화면에서 굵게 보여 줄 빈 의자 수와 값
 */
export function hallWords(ai, heard, state) {
  const say = (tone, lead = '', main = '', note = '') => ({ tone, lead, main, note });
  const typed = Boolean(heard?.g || heard?.p);
  const g = heard?.g || (ai && !ai.wide ? ai.g : 0);
  const p = heard?.p || ai?.p || 0;
  if (!g || !p) {
    if (typed) return say('part', '보증인원과 식대를 둘 다 적으면 계산합니다.');
    return ai ? say('ask', missing(ai)) : say('none');
  }

  const r = emptyChairs({ ...state, guarantee: g, mealPrice: p });
  const guests = comma(r.attending);
  const chairs = r.emptySeats > 0 ? `빈 의자 ${comma(r.emptySeats)}개, ${won(r.emptyCost)}` : '빈 의자 없음';
  if (!typed) return say('ai', `이 숫자가 맞다면 하객 ${guests}명일 때`, chairs);

  const bits = [`식대 합계 ${won(r.mealTotal)}.`];
  if (!heard.p) bits.push('식대는 AI가 말한 숫자로 셈했습니다.');
  if (!heard.g) bits.push('보증인원은 AI가 말한 숫자로 셈했습니다.');
  if (ai) {
    const dg = heard.g && ai.g ? gap(heard.g, ai.g, ai.gMax, '많습니다', '적습니다', '명') : '';
    const dp = heard.p && ai.p ? gap(heard.p, ai.p, ai.pMax, '비쌉니다', '쌉니다', '원') : '';
    if (dg) bits.push(`들은 보증인원이 AI가 말한 것보다 ${dg}.`);
    if (dp) bits.push(`들은 식대가 AI가 말한 것보다 ${dp}.`);
    if (!dg && !dp && heard.g && heard.p && ai.g && ai.p) bits.push('AI가 말한 숫자와 맞습니다.');
  }
  return say(heard.g && heard.p ? 'heard' : 'mixed', `하객 ${guests}명이면`, chairs, bits.join(' '));
}

/* ---------- 내 하객 수와 견주기 ---------- */

/** 지금 하객 수로 이 보증인원을 계약하면 빈 의자가 생기는지. */
export const leavesEmpty = (guarantee, state) => emptyChairs({ ...state, guarantee }).emptySeats > 0;

const EDGES = [0, 101, 200, 250, 300, Infinity];

/** AI가 말한 보증인원(작은 것부터)을 다섯 칸으로 나눕니다. 칸 이름은 그 칸에 실제로 있는 숫자로 붙입니다. */
export function fitRows(list = []) {
  const sorted = [...list].sort((a, b) => a - b);
  return EDGES.slice(0, -1)
    .map((from, i) => sorted.filter((g) => g >= from && g < EDGES[i + 1]))
    .filter((row) => row.length)
    .map((row) => ({ label: range(row, '명').replace(' 또는 ', '~').replace(/명~/, '~'), list: row }));
}

/** 하객 수를 바꿀 때마다 고쳐 쓰는 한 줄. */
export function fitWords(list = [], state) {
  if (!list.length) return '';
  const r = emptyChairs(state);
  if (!r.attending) return '올 것 같은 하객 수를 적으면 견줘 봅니다.';
  const n = list.filter((g) => leavesEmpty(g, state)).length;
  const head = `하객이 ${comma(r.attending)}명이${state.split ? '고 양가를 따로 세' : ''}면`;
  return n
    ? `${head} ${comma(list.length)}곳 가운데 ${comma(n)}곳에서 빈 의자가 생깁니다.`
    : `${head} ${comma(list.length)}곳 어디서도 빈 의자가 생기지 않습니다.`;
}
