import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seatPlan, seatLayout } from '../src/lib/seatmap.mjs';
import { procession, emptySoFar } from '../src/lib/procession.mjs';

const base = { bride: 95, groom: 85, guarantee: 200, mealPrice: 60000 };

test('하객이 앉을 의자마다 한 번씩만 들어오고, 빈 의자로는 아무도 가지 않는다', () => {
  const plan = seatPlan(base);
  const { chairs } = seatLayout(plan);
  const { steps } = procession(plan);
  assert.equal(steps.length, 180);
  assert.equal(new Set(steps.map((s) => s.chair)).size, 180);
  assert.ok(steps.every((s) => chairs[s.chair].mark !== 'e'));
});

test('사람이 몇 명이든 입장은 4.5초 안에 끝난다', () => {
  for (const input of [base, { ...base, bride: 5, groom: 3, guarantee: 30 }, { bride: 300, groom: 300, guarantee: 1000, mealPrice: 60000 }]) {
    const { total, steps } = procession(seatPlan(input));
    assert.ok(total <= 4500, `${total}ms`);
    assert.ok(steps.every((s) => s.delay + s.duration <= total));
  }
});

test('양쪽 하객이 섞여 들어오고, 단상 가까운 자리부터 앉는다', () => {
  const plan = seatPlan(base);
  const { chairs } = seatLayout(plan);
  const { steps } = procession(plan);
  const firstTen = steps.slice(0, 10).map((s) => chairs[s.chair].mark);
  assert.ok(firstTen.includes('g') && firstTen.includes('b'));
  const left = steps.filter((s) => chairs[s.chair].side === 'left').map((s) => s.chair);
  assert.deepEqual(left, [...left].sort((a, b) => a - b));
});

test('빈 의자는 보증인원에서 시작해 앉는 만큼 줄고, 결과와 같은 수에서 멈춘다', () => {
  const plan = seatPlan(base);
  assert.equal(emptySoFar(plan, 0, 0), 200);
  assert.equal(emptySoFar(plan, 10, 15), 175);
  assert.equal(emptySoFar(plan, 85, 95), plan.result.emptySeats);
});

test('양가를 따로 세면 한쪽이 넘쳐도 다른 쪽 빈 의자는 줄지 않는다', () => {
  const plan = seatPlan({ bride: 130, groom: 70, guarantee: 200, mealPrice: 60000, split: true });
  assert.equal(emptySoFar(plan, 0, 0), 200);
  assert.equal(emptySoFar(plan, 70, 130), 30);
  assert.equal(emptySoFar(plan, 70, 130), plan.result.emptySeats);
});

test('하객이 보증인원보다 많으면 0에서 멈춘다', () => {
  const plan = seatPlan({ ...base, bride: 130, groom: 120 });
  assert.equal(emptySoFar(plan, 120, 130), 0);
});

test('의자도 하객도 없으면 할 일이 없다', () => {
  const { steps, total } = procession(seatPlan({ bride: 0, groom: 0, guarantee: 0, mealPrice: 0 }));
  assert.deepEqual(steps, []);
  assert.equal(total, 0);
});
