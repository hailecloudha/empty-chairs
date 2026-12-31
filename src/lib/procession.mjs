// 예식 날 하객이 들어와 앉는 장면의 순서와 시간을 정합니다. 움직임 자체는 브라우저(app.js)가 그립니다.
// 처음에는 보증인원만큼 의자가 모두 비어 있고, 한 명이 앉을 때마다 빈 의자값이 줄다가 결과와 같은 값에서 멈춥니다.

import { seatLayout } from './seatmap.mjs';

const WALK = 850;
const STREAM = 3000;

/**
 * @param {ReturnType<import('./seatmap.mjs').seatPlan>} plan
 * @returns {{total:number, steps:{chair:number, mark:'g'|'b', delay:number, duration:number,
 *   from:{x:number,y:number}, turn:{x:number,y:number}}[]}}
 *   from은 버진로드 끝(입구), turn은 자기 원탁 줄에서 꺾는 자리. 둘 다 앉을 의자에서 잰 거리입니다.
 */
export function procession(plan) {
  const { H, mid, tables, chairs } = seatLayout(plan);
  const queue = ['left', 'right'].flatMap((side) => {
    const seated = chairs.map((c, chair) => ({ ...c, chair })).filter((c) => c.side === side && c.mark !== 'e');
    return seated.map((c, i) => ({ ...c, turnIn: (i + 0.5) / seated.length }));
  }).sort((a, b) => a.turnIn - b.turnIn || a.chair - b.chair);
  if (!queue.length) return { total: 0, steps: [] };

  // 사람이 적으면 성큼성큼, 많으면 촘촘히 들어와 언제나 비슷한 시간에 끝납니다.
  const gap = Math.min(90, STREAM / queue.length);
  const steps = queue.map((c, i) => {
    const lane = mid + ((i % 3) - 1) * 4;
    return {
      chair: c.chair,
      mark: c.mark,
      delay: Math.round(i * gap),
      duration: WALK,
      from: { x: lane - c.x, y: H + 10 - c.y },
      turn: { x: lane - c.x, y: tables[c.table].cy - c.y },
    };
  });
  return { total: steps.at(-1).delay + WALK, steps };
}

/** 신랑 쪽 seatedGroom명, 신부 쪽 seatedBride명이 앉았을 때 아직 비어 있는 의자 수. */
export function emptySoFar(plan, seatedGroom, seatedBride) {
  const { result } = plan;
  if (result.sides) {
    return Math.max(0, result.sides.groom.guarantee - seatedGroom) + Math.max(0, result.sides.bride.guarantee - seatedBride);
  }
  return Math.max(0, result.input.guarantee - seatedGroom - seatedBride);
}
