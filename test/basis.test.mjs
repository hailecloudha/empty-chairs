import test from 'node:test';
import assert from 'node:assert/strict';
import { basisWords, countedWords, ENOUGH, gapWords, groupNumbers, sideBySide, startWords, widestGap } from '../src/lib/basis.mjs';
import { DEFAULT_STATE } from '../src/lib/calc.mjs';

const kca = {
  national: { guarantee: 200, mealPrice: 60000 },
  seoul: { guarantee: 200, mealPrice: 80000 },
  gyeongin: { guarantee: 200, mealPrice: 63000 },
  metro: { guarantee: 150, mealPrice: 53000 },
};
const said = {
  national: { guarantee: 200, halls: 68, mealPrice: 67000, priced: 114 },
  seoul: { guarantee: 250, halls: 21, mealPrice: 88500, priced: 38 },
  gyeongin: { guarantee: 150, halls: 17, mealPrice: 73000, priced: 31 },
  metro: { guarantee: 300, halls: ENOUGH - 1, mealPrice: 48000, priced: 18 },
};
const numbers = groupNumbers(kca, said);
const state = { ...DEFAULT_STATE, groom: 85, bride: 95 };

test('묶음마다 AI가 말한 숫자와 조사한 숫자를 나란히 둔다', () => {
  assert.deepEqual(numbers.seoul, { name: '서울', kca: { guarantee: 200, mealPrice: 80000 }, ai: { guarantee: 250, halls: 21, mealPrice: 88500, priced: 38 } });
  assert.equal(numbers.metro.ai, null, '숫자를 말한 예식장이 너무 적으면 가운데 값을 쓰지 않는다');
  assert.equal(groupNumbers(kca).seoul.ai, null, '자료가 없으면 조사한 숫자만 있다');
});

test('같은 하객으로 두 숫자를 견준다', () => {
  assert.deepEqual(sideBySide(state, numbers.seoul), {
    guests: 180,
    kca: { guarantee: 200, chairs: 20, cost: 1_600_000 },
    ai: { guarantee: 250, chairs: 70, cost: 6_195_000 },
  });
  assert.equal(sideBySide(state, numbers.metro).ai, null);
});

test('견준 결과를 한 문장으로 말한다', () => {
  const say = (guests, key) => gapWords({ ...state, groom: guests, bride: 0 }, numbers[key]);
  assert.equal(say(180, 'seoul'), '하객 180명이면, 조사한 200명으로 계약할 때 빈 의자 20개, AI가 말한 250명으로 계약할 때 70개입니다.');
  assert.equal(say(220, 'seoul'), '하객 220명이면, 조사한 200명으로 계약할 때는 빈 의자가 없고, AI가 말한 250명으로 계약할 때 30개입니다.');
  assert.equal(say(180, 'gyeongin'), '하객 180명이면, 조사한 200명으로 계약할 때 빈 의자 20개, AI가 말한 150명으로 계약할 때는 없습니다.');
  assert.equal(say(180, 'national'), '하객 180명이면, 조사한 보증인원과 AI가 말한 보증인원이 200명으로 같아 빈 의자도 20개로 같습니다.');
  assert.equal(say(400, 'seoul'), '하객 400명이면, 조사한 200명으로도 AI가 말한 250명으로도 빈 의자가 없습니다.');
  assert.equal(say(0, 'seoul'), '올 것 같은 하객 수를 적으면 견줘 봅니다.');
  assert.match(say(180, 'metro'), /^이 묶음에서는 AI가 보증인원을 말한 예식장이 적어/);
});

test('AI가 말한 보증인원이 조사보다 가장 많이 높은 묶음을 찾는다', () => {
  assert.deepEqual(widestGap(numbers), { key: 'seoul', more: 50 });
  assert.equal(widestGap({ national: numbers.national, gyeongin: numbers.gyeongin }), null, '높은 곳이 없으면 없다고 한다');
});

test('숫자가 어디서 왔는지 말한다', () => {
  assert.equal(basisWords('ai', numbers.seoul, '2026년 10월'), 'AI가 말한 서울 예식장의 가운데 값(보증인원 21곳, 식대 38곳)');
  assert.equal(basisWords('kca', numbers.seoul, '2026년 10월'), '한국소비자원이 조사한 서울 중간값(2026년 10월 조회)');
});

test('처음 숫자와 바꾼 숫자를 어디서 가져왔는지 알리고, 견적서 숫자로 바꾸라고 한다', () => {
  assert.equal(startWords('ai', numbers.seoul, '2026년 10월'), 'AI가 말한 서울 예식장의 가운데 값(보증인원 21곳, 식대 38곳)으로 시작합니다. 확인된 값이 아니니, 견적서를 받았다면 그 숫자로 바꾸세요.');
  assert.equal(startWords('kca', numbers.seoul, '2026년 10월', true), '한국소비자원이 조사한 서울 중간값(2026년 10월 조회)으로 바꿨습니다. 견적서를 받았다면 그 숫자로 바꾸세요.');
});

test('금액 아래에는 무엇으로 센 값인지 적는다', () => {
  const on = (more) => countedWords({ ...state, guarantee: 250, mealPrice: 88500, ...more }, 'ai', numbers.seoul, '2026년 10월');
  assert.equal(on({}), 'AI가 말한 서울 예식장의 가운데 값(보증인원 21곳, 식대 38곳)으로 셌습니다.');
  assert.equal(on({ groom: 10 }), on({}), '하객 수를 바꿔도 보증인원과 식대의 출처는 그대로다');
  assert.equal(on({ guarantee: 230 }), '직접 넣은 숫자로 셌습니다.');
  assert.equal(on({ mealPrice: 60000 }), '직접 넣은 숫자로 셌습니다.');
});
