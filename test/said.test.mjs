import test from 'node:test';
import assert from 'node:assert/strict';
import { differs, figureWords, fitRows, fitWords, hallWords, median, mergeSaid, priceGap, priceWords, saidByGroup, saidWords } from '../src/lib/said.mjs';
import { emptyChairs, DEFAULT_STATE } from '../src/lib/calc.mjs';
import { toldWords, askAgain } from '../src/lib/words.mjs';

const claude = (guarantee, price, about = false) => ({ model_id: 'claude', guarantee, price, about });
const google = (guarantee, price, about = false) => ({ model_id: 'google', guarantee, price, about });
const state = { ...DEFAULT_STATE, groom: 85, bride: 95 };
const textOf = (w) => [w.lead, w.main, w.note].filter(Boolean).join(' ');

test('여러 AI가 말한 숫자는 가장 낮은 것과 가장 높은 것을 남긴다', () => {
  assert.deepEqual(mergeSaid([claude([200], [60000]), google([250], [66000])]), { g: 200, gMax: 250, p: 60000, pMax: 66000, wide: false });
  assert.equal(mergeSaid([]), null);
  assert.equal(mergeSaid([claude([], [])]), null);
});

test('"7만 원대"는 79,999원까지로 본다', () => {
  assert.equal(mergeSaid([claude([], [70000], true)]).pMax, 79999);
  assert.equal(mergeSaid([claude([], [58000], true)]).pMax, 58999);
});

test('보증인원이 두 배 넘게 벌어지면 계산에 쓰지 않고 물어보라고 한다', () => {
  const ai = mergeSaid([claude([30, 200], [88000])]);
  assert.equal(ai.wide, true);
  const w = hallWords(ai, null, state);
  assert.equal(w.tone, 'ask');
  assert.match(textOf(w), /30명과 200명으로 갈립니다/);
});

test('숫자를 말로 옮긴다', () => {
  assert.equal(figureWords(claude([250, 300], [70000], true)), '보증 250~300명, 식대 7만 원대');
  assert.equal(figureWords(claude([], [60000, 70000], true)), '식대 6만~7만 원대');
  assert.equal(figureWords(claude([30, 200], [])), '보증 30명 또는 200명');
  assert.equal(figureWords(claude([200], [66000])), '보증 200명, 식대 66,000원');
  assert.equal(saidWords([claude([200], [58000]), google([], [50000], true)]), '보증 200명, 식대 50,000~58,000원');
  assert.equal(saidWords([claude([], [70000], true)]), '식대 7만 원대');
});

test('AI끼리 말한 숫자가 겹치지 않으면 어긋난 것으로 본다', () => {
  assert.equal(differs([claude([200], [58000]), google([], [40000], true)]), true);
  assert.equal(differs([claude([], [58000]), google([], [50000], true)]), false);
  assert.equal(differs([claude([150], []), google([300], [])]), true);
  assert.equal(differs([claude([150], []), google([], [50000])]), null);
  assert.equal(differs([claude([150], []), claude([300], [])]), null);
});

test('전화하기 전에는 AI가 말한 숫자로 계산하고 그렇게 밝힌다', () => {
  const ai = mergeSaid([claude([250], [66000])]);
  assert.deepEqual(hallWords(ai, null, state), { tone: 'ai', lead: '이 숫자가 맞다면 하객 180명일 때', main: '빈 의자 70개, 4,620,000원', note: '' });
  assert.equal(hallWords(null, null, state).tone, 'none');
  assert.match(textOf(hallWords(mergeSaid([claude([], [66000])]), null, state)), /^보증인원은 말하지 않았습니다/);
  assert.match(textOf(hallWords(mergeSaid([claude([250], [])]), null, state)), /^식대는 말하지 않았습니다/);
});

test('들은 숫자를 적으면 그 숫자로 계산하고 AI 말과 견준다', () => {
  const ai = mergeSaid([claude([250], [66000])]);
  const both = hallWords(ai, { g: 300, p: 66000 }, state);
  assert.equal(both.tone, 'heard');
  assert.equal(both.main, '빈 의자 120개, 7,920,000원');
  assert.match(both.note, /들은 보증인원이 AI가 말한 것보다 50명 많습니다/);
  assert.ok(!both.note.includes('들은 식대가'));
  assert.match(hallWords(ai, { g: 250, p: 66000 }, state).note, /AI가 말한 숫자와 맞습니다/);
  assert.match(hallWords(ai, { g: 200, p: 60000 }, state).note, /50명 적습니다.*6,000원 쌉니다/);
});

test('한쪽만 들었으면 나머지는 AI가 말한 숫자로 셈했다고 밝힌다', () => {
  const ai = mergeSaid([claude([250], [66000])]);
  const w = hallWords(ai, { g: 200 }, state);
  assert.equal(w.tone, 'mixed');
  assert.match(textOf(w), /빈 의자 20개, 1,320,000원.*식대는 AI가 말한 숫자로 셈했습니다/);
  assert.equal(hallWords(null, { g: 200 }, state).tone, 'part');
});

test('AI가 말한 보증인원을 칸으로 나누고 내 하객 수와 견준다', () => {
  const list = [200, 30, 100, 150, 180, 250, 300, 350, 200];
  const rows = fitRows(list);
  assert.deepEqual(rows.map((r) => r.label), ['30~100명', '150~180명', '200명', '250명', '300~350명']);
  assert.equal(rows.reduce((n, r) => n + r.list.length, 0), list.length);
  assert.equal(fitWords(list, state), '하객이 180명이면 9곳 가운데 5곳에서 빈 의자가 생깁니다.');
  assert.equal(fitWords(list, { ...state, groom: 200, bride: 200 }), '하객이 400명이면 9곳 어디서도 빈 의자가 생기지 않습니다.');
  assert.match(fitWords(list, { ...state, groom: 0, bride: 0 }), /하객 수를 적으면/);
  // 양가를 따로 세면 전체가 넘쳐도 한쪽이 모자란 곳에서 빈 의자가 생깁니다.
  assert.equal(fitWords([200], { ...state, groom: 60, bride: 150, split: true }), '하객이 210명이고 양가를 따로 세면 1곳 가운데 1곳에서 빈 의자가 생깁니다.');
  assert.equal(fitWords([], state), '');
});

test('답이 몇 편인지 말하는 문장은 없는 것을 0편이라고 쓰지 않는다', () => {
  assert.equal(toldWords(6, 5, 1), '답 6편 가운데 보증인원을 말한 답은 5편, 하객이 덜 와도 낸다고 알려 준 답은 1편입니다.');
  assert.equal(toldWords(6, 5, 0), '답 6편 가운데 보증인원을 말한 답은 5편이지만, 하객이 덜 와도 낸다고 알려 준 답은 없습니다.');
  assert.equal(toldWords(6, 0, 0), '답 6편 가운데 보증인원을 말한 답은 없습니다.');
});

test('AI에게 다시 물을 질문에 지역과 내 하객 수가 들어간다', () => {
  const q = askAgain(emptyChairs(state), '서울특별시 마포구');
  assert.match(q, /^서울특별시 마포구 웨딩홀을 추천해 줘\. 올 하객은 180명쯤이야\./);
  assert.match(q, /줄일 수 있는지.*합쳐 세는지.*남은 식권/);
  assert.match(askAgain(emptyChairs({ ...state, groom: 0, bride: 0 })), /^우리 지역.*아직 몰라/);
});

test('가운데 값은 짝수 개면 가운데 두 값의 사이다', () => {
  assert.equal(median([300, 100, 200]), 200);
  assert.equal(median([150, 250, 200, 300]), 225);
  assert.equal(median([]), 0);
});

test('AI가 말한 보증인원과 식대의 가운데 값을 지역 묶음마다 낸다', () => {
  const says = (question, guarantee, price = []) => ({ model_id: 'm', question, guarantee, price });
  const groups = { 'halls--seoul-mapo': 'seoul', 'halls--busan': 'metro' };
  const out = saidByGroup([
    { slug: 'a', said: [says('halls--seoul-mapo', [250], [80000]), says('halls', [220])] },
    { slug: 'b', said: [says('halls--seoul-mapo', [300, 350])] },
    { slug: 'c', said: [says('halls--seoul-mapo', [30, 200], [90000])] }, // 보증인원이 두 배 넘게 갈리면 보증인원에서만 뺍니다.
    { slug: 'd', said: [says('halls--busan', [150], [50000])] },
    { slug: 'e', said: [says('halls', [100], [40000])] },
    { slug: 'f', said: [] },
  ], (question) => groups[question] ?? null);
  assert.deepEqual(out.seoul, { guarantee: 275, halls: 2, mealPrice: 85000, priced: 2 });
  assert.deepEqual(out.metro, { guarantee: 150, halls: 1, mealPrice: 50000, priced: 1 });
  // 전국은 어느 질문에서 나왔든 예식장마다 가장 낮은 숫자 하나로 셉니다.
  assert.deepEqual(out.national, { guarantee: 185, halls: 4, mealPrice: 65000, priced: 4 });
  assert.deepEqual(Object.keys(out).sort(), ['metro', 'national', 'seoul']);
});

test('같은 예식장의 식대를 두고 가장 멀리 벌어진 두 AI를 찾는다', () => {
  const said = [
    { model_id: 'a', guarantee: [200], price: [48000], about: false },
    { model_id: 'b', guarantee: [], price: [110000], about: false },
    { model_id: 'c', guarantee: [], price: [60000, 70000], about: true },
  ];
  const got = priceGap(said);
  assert.equal(got.gap, 62000);
  assert.deepEqual([got.low.model_id, got.high.model_id], ['a', 'b']);
  // "3만 원대"는 39,999원까지로 보고 그 끝에서부터 잽니다.
  assert.equal(priceGap([{ model_id: 'a', price: [30000], about: true }, { model_id: 'b', price: [82000] }]).gap, 42001);
  // 범위가 겹치면 벌어지지 않은 것이고, 식대를 말한 AI가 둘이 안 되면 견줄 수 없습니다.
  assert.equal(priceGap([{ model_id: 'a', price: [60000], about: true }, { model_id: 'b', price: [66000] }]).gap, 0);
  assert.equal(priceGap([{ model_id: 'a', price: [60000] }, { model_id: 'a', price: [90000] }]), null);
  assert.equal(priceGap([{ model_id: 'a', price: [60000] }, { model_id: 'b', guarantee: [200], price: [] }]), null);
  assert.equal(priceWords({ price: [48000] }), '48,000원');
  assert.equal(priceWords({ price: [30000], about: true }), '3만 원대');
});
