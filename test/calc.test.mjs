import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyChairs, withGuarantee, withTurnout, parseState, toQuery, won, DEFAULT_STATE } from '../src/lib/calc.mjs';

const base = { bride: 80, groom: 70, guarantee: 200, mealPrice: 68000 };

test('하객이 보증인원보다 적으면 모자란 만큼이 빈 의자값이다', () => {
  const r = emptyChairs(base);
  assert.equal(r.attending, 150);
  assert.equal(r.emptySeats, 50);
  assert.equal(r.emptyCost, 3_400_000);
  assert.equal(r.billedHeads, 200);
  assert.equal(r.mealTotal, 13_600_000);
  assert.equal(r.overGuests, 0);
});

test('하객이 보증인원을 넘으면 빈 의자는 없고 온 사람만큼 낸다', () => {
  const r = emptyChairs({ ...base, bride: 120, groom: 110 });
  assert.equal(r.emptySeats, 0);
  assert.equal(r.emptyCost, 0);
  assert.equal(r.billedHeads, 230);
  assert.equal(r.overGuests, 30);
  assert.equal(r.mealTotal, 230 * 68000);
});

test('각보증이면 전체가 보증인원을 채워도 모자란 쪽 의자값을 낸다', () => {
  const r = emptyChairs({ ...base, bride: 130, groom: 70, split: true });
  assert.equal(r.sides.bride.guarantee, 100);
  assert.equal(r.sides.groom.guarantee, 100);
  assert.equal(r.sides.groom.empty, 30);
  assert.equal(r.sides.bride.empty, 0);
  assert.equal(r.emptySeats, 30);
  assert.equal(r.billedHeads, 230);
  assert.equal(r.splitPenalty, 30 * 68000, '합쳐 세면 안 냈을 30명분');
  const combined = emptyChairs({ ...base, bride: 130, groom: 70, split: false });
  assert.equal(combined.emptyCost, 0);
  assert.equal(combined.splitPenalty, 0);
});

test('각보증의 양쪽 보증인원을 따로 정할 수 있고, 홀수는 신부 쪽이 1명 더 진다', () => {
  const odd = emptyChairs({ ...base, guarantee: 201, split: true });
  assert.equal(odd.sides.bride.guarantee, 101);
  assert.equal(odd.sides.groom.guarantee, 100);
  const custom = emptyChairs({ ...base, split: true, brideGuarantee: 120, groomGuarantee: 80 });
  assert.equal(custom.sides.bride.empty, 40);
  assert.equal(custom.sides.groom.empty, 10);
  assert.equal(custom.emptySeats, 50);
});

test('어린이 식대를 따로 받으면 빈 의자가 있어도 그만큼 더 낸다', () => {
  const r = emptyChairs({ ...base, kids: 10, kidPrice: 30000, kidsSeparate: true });
  assert.equal(r.emptySeats, 50);
  assert.equal(r.kidsExtra, 300_000);
  assert.equal(r.kidsAvoidable, 300_000, '어린이를 보증인원에 넣어 셌다면 안 냈을 돈');
  assert.equal(r.mealTotal, 13_600_000 + 300_000);
  const few = emptyChairs({ ...base, bride: 100, groom: 96, kids: 10, kidPrice: 30000, kidsSeparate: true });
  assert.equal(few.emptySeats, 4);
  assert.equal(few.kidsAvoidable, 4 * 30000, '빈 의자 수만큼만 피할 수 있다');
});

test('어린이를 따로 받지 않으면 어린이 칸은 계산에 들어가지 않는다', () => {
  const r = emptyChairs({ ...base, kids: 10, kidPrice: 30000, kidsSeparate: false });
  assert.equal(r.kidsExtra, 0);
  assert.equal(r.kidsAvoidable, 0);
  assert.equal(r.mealTotal, 13_600_000);
});

test('이상한 입력은 0이나 한도로 고쳐서 계산한다', () => {
  const r = emptyChairs({ bride: -5, groom: 'abc', guarantee: '200', mealPrice: '68,000' });
  assert.equal(r.attending, 0);
  assert.equal(r.emptySeats, 200);
  assert.equal(r.emptyCost, 13_600_000);
  const huge = emptyChairs({ bride: 9e9, groom: 0, guarantee: 9e9, mealPrice: 9e9 });
  assert.equal(huge.input.bride, 3000);
  assert.equal(huge.input.guarantee, 3000);
  assert.equal(huge.input.mealPrice, 1_000_000);
  const half = emptyChairs({ ...base, bride: 80.6 });
  assert.equal(half.input.bride, 81);
});

test('보증인원을 낮추면 아끼는 돈은 온 사람 수 밑으로는 늘지 않는다', () => {
  assert.equal(withGuarantee(base, 170).saving, 30 * 68000);
  assert.equal(withGuarantee(base, 140).saving, 50 * 68000);
  assert.equal(withGuarantee(base, 230).saving, -30 * 68000, '올리면 더 낸다');
});

test('하객이 덜 오는 경우를 비율로 따져 본다', () => {
  const r = withTurnout(base, 0.9);
  assert.equal(r.input.bride, 72);
  assert.equal(r.input.groom, 63);
  assert.equal(r.emptySeats, 65);
  assert.equal(r.extraCost, 15 * 68000, '원래보다 더 내는 돈');
});

test('주소로 상태를 주고받는다', () => {
  const q = toQuery({ ...base, split: true, kids: 3, kidPrice: 30000, kidsSeparate: true });
  const s = parseState(new URLSearchParams(q));
  assert.equal(s.bride, 80);
  assert.equal(s.groom, 70);
  assert.equal(s.guarantee, 200);
  assert.equal(s.mealPrice, 68000);
  assert.equal(s.split, true);
  assert.equal(s.kids, 3);
  assert.equal(s.kidsSeparate, true);
  const empty = parseState(new URLSearchParams(''));
  assert.deepEqual(empty, DEFAULT_STATE);
  const partial = parseState(new URLSearchParams('b=10'), { ...DEFAULT_STATE, guarantee: 150 });
  assert.equal(partial.bride, 10);
  assert.equal(partial.guarantee, 150);
});

test('금액은 원 단위로 쉼표를 찍는다', () => {
  assert.equal(won(3400000), '3,400,000원');
  assert.equal(won(0), '0원');
  assert.equal(won(-2040000), '-2,040,000원');
});
