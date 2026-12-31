// 예식장마다 AI가 말한 숫자를 읽는 규칙. 보기 문장은 실제 AI 답에 나온 모양이고, 이름은 지어냈습니다.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figuresIn, guaranteesIn, mealPricesIn, nameKeys, wonOf } from '../src/lib/figures.mjs';

const named = (...names) => names.map((name) => ({ slug: name, name }));
const read = (text, halls, places) => figuresIn(text, halls, places).map((f) => [f.slug, f.guarantee, f.price]);

test('보증인원 숫자를 읽고, 받을 수 있는 최대 인원은 뺀다', () => {
  assert.deepEqual(guaranteesIn('최소 보증 인원은 250명, 최대 수용 인원은 500명입니다.'), [250]);
  assert.deepEqual(guaranteesIn('보증인원은 250~850명으로 안내되어 있습니다.'), [250]);
  assert.deepEqual(guaranteesIn('최소 보증은 250~300명입니다.'), [250, 300]);
  assert.deepEqual(guaranteesIn('보증 인원은 100명에서 250명 사이입니다.'), [100]);
  assert.deepEqual(guaranteesIn('보증인원 · 250명/150명 대관료 · 430만원/330만원'), [150, 250]);
  assert.deepEqual(guaranteesIn('보증 인원은 자료마다 달라(최소 30명 또는 200명) 확인이 필요합니다.'), [30, 200]);
  assert.deepEqual(guaranteesIn('최소 보증 300명, 90분 분리예식'), [300]);
  assert.deepEqual(guaranteesIn('200명 이상 보증 시 할인합니다.'), [], '혜택 조건은 최소 보증인원이 아니다');
  assert.deepEqual(guaranteesIn('최소 200명에서 최대 750명까지 수용할 수 있습니다.'), [], '보증이라는 말이 없으면 읽지 않는다');
  assert.deepEqual(guaranteesIn('보증인원을 확인하세요. 주차는 300대입니다.'), []);
});

test('1인 식대를 읽고, 어린이 값·대관료·음주류는 뺀다', () => {
  assert.deepEqual(mealPricesIn('식대 1인 11만 9천 원(음주류 8천 원 별도) 수준'), [119000]);
  assert.deepEqual(mealPricesIn('뷔페 66,000원, 최소 보증 250명'), [66000]);
  assert.deepEqual(mealPricesIn('식대 · 대인 4.2만원 (소인 2.5만원)'), [42000]);
  assert.deepEqual(mealPricesIn('공개 식대는 1인 4만 3천 원부터'), [43000]);
  assert.deepEqual(mealPricesIn('식대는 100,000~110,000원, 대관료는 1,000만~1,100만 원'), [100000, 110000]);
  assert.deepEqual(mealPricesIn('식대(5만~6만 원대) 할인 폭이 있어'), [50000, 60000]);
  assert.deepEqual(mealPricesIn('식대와 대관료 350만 원'), []);
  assert.deepEqual(mealPricesIn('소인 식대는 20,000원'), [20000]);
  assert.deepEqual(mealPricesIn('총액 1,540만원'), []);
  // 큰 금액의 앞부분만 식대로 읽지 않습니다.
  assert.deepEqual(mealPricesIn('정가는 대관료와 식대를 합쳐 19,800,000원부터이고'), []);
  assert.deepEqual(mealPricesIn('식대 합계 13,400,000원'), []);
  assert.equal(wonOf('9만 5천 원'), 95000);
  assert.equal(wonOf('3.9만원'), 39000);
});

test('답이 예식장마다 나눠 적은 덩어리에서 그 예식장의 숫자만 가져온다', () => {
  const text = [
    '두 곳을 추천합니다. 보증인원은 보통 200명입니다.',
    '**1. 가나컨벤션 (상암)**',
    '- 식대 93,000원, 최소 보증 300명, 90분 분리예식입니다.',
    '**2. 다라호텔**',
    '- 식대는 88,000~110,000원입니다.',
    '- 다만 가나컨벤션보다 보증인원 250명은 높은 편입니다.',
    '**참고 사항**',
    '- 보증인원 150명 이하는 드뭅니다.',
  ].join('\n');
  assert.deepEqual(read(text, named('가나컨벤션', '다라호텔')), [['가나컨벤션', [300], [93000]], ['다라호텔', [], [88000, 110000]]]);
});

test('표와 줄 목록에서도 읽는다', () => {
  assert.deepEqual(read('| 웨딩홀 | 특징 |\n|---|---|\n| 가나홀 | 정가 기준 대관료 350만원, 식대 58,000원 |', named('가나홀 웨딩')), [['가나홀 웨딩', [], [58000]]]);
  assert.deepEqual(read('- 가나홀 (구로): 식대 약 4만 원대입니다.', named('가나홀')), [['가나홀', [], [40000]]]);
  assert.equal(figuresIn('- 가나홀 (구로): 식대 약 4만 원대입니다.', named('가나홀'))[0].about, true);
});

test('제목에 두 곳이 있으면 어느 쪽 숫자인지 몰라 버린다', () => {
  const text = '**4. 광주가나웨딩컨벤션 / 다라그룹 (서구)**\n- 가나는 뷔페 56,000원, 다라는 뷔페 61,000원입니다.';
  assert.deepEqual(read(text, named('광주가나웨딩컨벤션', '다라그룹 광주'), new Set(['광주'])), []);
});

test('같은 이름의 다른 지점과 헷갈리지 않는다', () => {
  const halls = named('더가나 잠실', '더가나 송파문정');
  const places = new Set(['잠실', '송파']);
  assert.deepEqual(read('**더가나 잠실**\n- 최소 보증 인원이 220~250명입니다.', halls, places), [['더가나 잠실', [220, 250], []]]);
  assert.deepEqual(nameKeys('위더스그룹 광주', new Set(['광주'])), ['위더스그룹광주', '위더스그룹']);
  assert.deepEqual(nameKeys('강릉 컨벤션', new Set(['강릉'])), ['강릉컨벤션']);
});
