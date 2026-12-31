import test from 'node:test';
import assert from 'node:assert/strict';
import { groupNumbers } from '../src/lib/basis.mjs';
import { DEFAULT_STATE } from '../src/lib/calc.mjs';
import { fitDots, gapFigures, gapNote, moreWords, roomChoices } from '../src/lib/gap.mjs';

const { seoul, gyeongin, metro } = groupNumbers(
  { seoul: { guarantee: 200, mealPrice: 80000 }, gyeongin: { guarantee: 200, mealPrice: 63000 }, metro: { guarantee: 150, mealPrice: 53000 } },
  { seoul: { guarantee: 250, halls: 21, mealPrice: 88500, priced: 38 }, gyeongin: { guarantee: 150, halls: 17, mealPrice: 73000, priced: 31 } },
);
const state = { ...DEFAULT_STATE, groom: 85, bride: 95 };

test('두 숫자로 계약한 결과를 의자 그림 두 개로 나란히 둔다', () => {
  const html = gapFigures(state, seoul);
  const [kca, ai] = html.split('<figure ').slice(1);
  assert.match(kca, /data-side="kca"[\s\S]*소비자원 조사 <b>200명<\/b>[\s\S]*<strong>빈 의자 20개<\/strong> <span>1,600,000원<\/span>/);
  assert.match(ai, /data-side="ai"[\s\S]*AI가 말한 숫자 <b>250명<\/b>[\s\S]*<strong>빈 의자 70개<\/strong> <span>6,195,000원<\/span>/);
  assert.match(gapFigures(state, gyeongin).split('<figure ')[2], /<strong>빈 의자 없음<\/strong><\/p>/);
  assert.equal(gapFigures(state, metro), '', 'AI가 말한 숫자가 모자라면 그리지 않는다');
});

test('몇 곳에서 낸 값인지와 주마다 얼마였는지 적는다', () => {
  assert.equal(gapNote(seoul, [235, 235, 250, 250]), 'AI가 보증인원을 말한 서울 예식장 21곳의 가운데 값입니다. 최근 4주 동안 235명, 235명, 250명, 250명이었습니다.');
  assert.equal(gapNote(seoul, [250]), 'AI가 보증인원을 말한 서울 예식장 21곳의 가운데 값입니다.');
});

test('계산 결과 아래에서 AI가 말한 보증인원이면 어떻게 되는지 한 줄로 알려 준다', () => {
  assert.equal(moreWords(state, seoul), '서울에서 AI가 말한 250명으로 계약하면 빈 의자 70개, 6,195,000원');
  assert.equal(moreWords(state, gyeongin), '경기·인천에서 AI가 말한 150명으로 계약하면 빈 의자 없음');
});

test('AI가 숫자를 말한 예식장마다 의자 하나를 놓고, 빈 의자가 생기는 곳을 가른다', () => {
  const html = fitDots([150, 180, 200, 250], state);
  assert.equal((html.match(/data-g="\d+"/g) ?? []).length, 4);
  assert.equal((html.match(/class="dot e"/g) ?? []).length, 2);
  assert.match(html, /<span class="fit-n">1곳<\/span>/);
});

test('두 경우를 방에 번갈아 놓을 수 있게 이름, 의자 수, 한 명 식대를 넘긴다', () => {
  assert.deepEqual(roomChoices(state, seoul), [
    { label: '조사한 200명', count: 20, price: 80000 },
    { label: 'AI가 말한 250명', count: 70, price: 88500 },
  ]);
  assert.deepEqual(roomChoices(state, metro).length, 1, 'AI가 말한 숫자가 모자라면 조사한 숫자만 놓는다');
});
