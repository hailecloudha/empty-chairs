// 위에서 내려다본 예식장 좌석 배치도를 그립니다. 브라우저와 빌드가 같은 파일을 씁니다.
// 단상을 바라보고 왼쪽이 신랑 쪽, 오른쪽이 신부 쪽이고 가운데가 버진로드입니다.
// 의자는 열 개씩 원탁에 놓고, 하객을 단상 가까운 자리부터 앉힙니다. 남는 의자가 '빈 의자'입니다.

import { emptyChairs } from './calc.mjs';

export const PALETTE = Object.freeze({
  bride: '#F29CB0',
  groom: '#86BBA4',
  emptyFill: '#FFFFFF',
  emptyStroke: '#B4304E',
  table: '#FFFFFF',
  tableStroke: '#EFC6CE',
  aisle: '#FBE3E8',
  stage: '#F5BFCA',
});

const PER_TABLE = 10;
const MAX_CHAIRS = 320;
const UNITS = [1, 2, 5, 10, 20, 50];

function fillSide(cap, own, ownMark, other, otherMark) {
  const seats = [];
  const o = Math.min(own, cap);
  for (let i = 0; i < o; i += 1) seats.push(ownMark);
  const x = Math.min(other, cap - o);
  for (let i = 0; i < x; i += 1) seats.push(otherMark);
  while (seats.length < cap) seats.push('e');
  return seats;
}

/**
 * @returns {{unit:number, left:{seats:string[]}, right:{seats:string[]},
 *   counts:{groom:number, bride:number, empty:number}, split:boolean, result:object}}
 *   seats의 값: 'g' 신랑 쪽 하객, 'b' 신부 쪽 하객, 'e' 빈 의자
 */
export function seatPlan(rawInput) {
  const result = emptyChairs(rawInput);
  const { bride, groom } = result.input;
  let leftCap;
  let rightCap;
  if (result.sides) {
    leftCap = Math.max(result.sides.groom.guarantee, groom);
    rightCap = Math.max(result.sides.bride.guarantee, bride);
  } else {
    leftCap = Math.floor(result.billedHeads / 2);
    rightCap = result.billedHeads - leftCap;
  }
  const total = leftCap + rightCap;
  const unit = UNITS.find((u) => Math.ceil(total / u) <= MAX_CHAIRS) ?? UNITS.at(-1);
  const L = Math.ceil(leftCap / unit);
  const R = Math.ceil(rightCap / unit);
  const g = Math.round(groom / unit);
  const b = Math.round(bride / unit);

  let left;
  let right;
  if (result.sides) {
    left = fillSide(L, g, 'g', 0, 'b');
    right = fillSide(R, b, 'b', 0, 'g');
  } else {
    const gLeft = Math.min(g, L);
    const bRight = Math.min(b, R);
    left = fillSide(L, gLeft, 'g', b - bRight, 'b');
    right = fillSide(R, bRight, 'b', g - gLeft, 'g');
  }

  return {
    unit,
    left: { seats: left },
    right: { seats: right },
    counts: { groom, bride, empty: result.emptySeats },
    split: Boolean(result.sides),
    result,
  };
}

const f = (n) => Math.round(n * 10) / 10;

// 그림이 세로로 길어지면 휴대폰에서 맨 아랫줄의 빈 의자가 화면 밖으로 밀립니다. 가로의 1.2배 안에 들어오게 나눕니다.
function colsFor(tables) {
  if (tables <= 10) return 2;
  if (tables <= 21) return 3;
  return 4;
}

/**
 * 원탁과 의자가 놓일 자리. 그림(seatSvg)과 하객 입장 장면(procession)이 같은 자리를 씁니다.
 * chairs의 순서는 SVG에 그려지는 의자(.ch)의 순서와 같습니다.
 * @param {ReturnType<typeof seatPlan>} plan
 * @param {{cols?: number}} [opts]
 */
export function seatLayout(plan, { cols: forcedCols } = {}) {
  const cell = 60;
  const aisle = 30;
  const pad = 8;
  const top = 30;
  const tablesL = Math.ceil(plan.left.seats.length / PER_TABLE);
  const tablesR = Math.ceil(plan.right.seats.length / PER_TABLE);
  const cols = forcedCols ?? colsFor(Math.max(tablesL, tablesR));
  const rows = Math.max(1, Math.ceil(Math.max(tablesL, tablesR) / cols));
  const W = pad * 2 + cols * cell * 2 + aisle;
  const H = top + rows * cell + pad;
  const tables = [];
  const chairs = [];
  const placeSide = (seats, side) => {
    for (let t = 0; t < Math.ceil(seats.length / PER_TABLE); t += 1) {
      const c = t % cols;
      const cx = side === 'left'
        ? pad + (cols - 1 - c) * cell + cell / 2
        : pad + cols * cell + aisle + c * cell + cell / 2;
      const cy = top + Math.floor(t / cols) * cell + cell / 2;
      tables.push({ side, cx, cy });
      seats.slice(t * PER_TABLE, (t + 1) * PER_TABLE).forEach((mark, k) => {
        const a = ((-90 + k * 36) * Math.PI) / 180;
        chairs.push({ side, mark, table: tables.length - 1, x: f(cx + Math.cos(a) * 20.5), y: f(cy + Math.sin(a) * 20.5) });
      });
    }
  };
  placeSide(plan.left.seats, 'left');
  placeSide(plan.right.seats, 'right');
  return { W, H, mid: W / 2, aisle, pad, top, tables, chairs };
}

/**
 * 배치도를 SVG 글로 돌려줍니다. 색은 속성으로 직접 넣어 CSS 없이도(공유 그림에서도) 같은 모습입니다.
 * under를 켜면 하객이 앉을 자리 밑에도 빈 의자를 그려, 아직 안 온 자리가 보이게 합니다.
 * @param {ReturnType<typeof seatPlan>} plan
 * @param {{palette?: object, cols?: number, under?: boolean}} [opts]
 */
export function seatSvg(plan, { palette = PALETTE, cols, under = false } = {}) {
  const { W, H, mid, aisle, pad, top, tables, chairs } = seatLayout(plan, { cols });
  const parts = [];
  // 버진로드와 단상
  parts.push(`<rect class="aisle" x="${f(mid - aisle / 2 + 5)}" y="${f(top - 6)}" width="${aisle - 10}" height="${f(H - top + 6 - pad / 2)}" rx="6" fill="${palette.aisle}"/>`);
  parts.push(`<rect class="stage" x="${f(mid - W * 0.21)}" y="6" width="${f(W * 0.42)}" height="14" rx="7" fill="${palette.stage}"/>`);

  const emptyChair = (c, name) => `<circle class="${name}" cx="${c.x}" cy="${c.y}" r="3.9" fill="${palette.emptyFill}" stroke="${palette.emptyStroke}" stroke-width="1.3" stroke-dasharray="2 1.6"/>`;
  if (under) for (const c of chairs) if (c.mark !== 'e') parts.push(emptyChair(c, 'under'));
  tables.forEach((t, i) => {
    parts.push(`<circle class="tb" cx="${f(t.cx)}" cy="${f(t.cy)}" r="12.5" fill="${palette.table}" stroke="${palette.tableStroke}" stroke-width="1.4"/>`);
    for (const c of chairs) {
      if (c.table !== i) continue;
      parts.push(c.mark === 'e'
        ? emptyChair(c, 'ch e')
        : `<circle class="ch ${c.mark}" cx="${c.x}" cy="${c.y}" r="4.5" fill="${c.mark === 'g' ? palette.groom : palette.bride}"/>`);
    }
  });

  const { groom, bride, empty } = plan.counts;
  const label = chairs.length === 0
    ? '좌석 배치도. 아직 의자를 놓지 않았습니다.'
    : `좌석 배치도. 신랑 쪽 하객 ${groom}명, 신부 쪽 하객 ${bride}명, 빈 의자 ${empty}개.${plan.unit > 1 ? ` 의자 하나가 ${plan.unit}명입니다.` : ''}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}" role="img" aria-label="${label}">${parts.join('')}</svg>`;
}

/** 의자 쌓기 그림의 한 칸 크기와 한 줄의 의자 수. */
const STACK = { cell: 14, cols: 10 };

/**
 * 하객 수와 보증인원을 막대처럼 쌓은 의자로 그립니다. 한 줄이 열 명이고, 앉은 의자는 아래부터, 빈 의자는 그 위에 놓입니다.
 * 의자가 수백 개라 줄마다 점선 한 획으로 그립니다. 길이 0인 점선의 둥근 끝이 의자가 됩니다.
 */
export function chairStack(guests, guarantee) {
  const { cell, cols } = STACK;
  const seated = Math.min(guests, guarantee);
  const height = Math.ceil(guarantee / cols) * cell;
  const run = (from, to) => {
    let d = '';
    for (let i = from; i < to;) {
      const n = Math.min(cols - (i % cols), to - i);
      d += `M${(i % cols) * cell + cell / 2} ${height - Math.floor(i / cols) * cell - cell / 2}h${(n - 1) * cell + 0.1}`;
      i += n;
    }
    return d;
  };
  const left = run(seated, guarantee);
  return `<svg viewBox="0 0 ${cols * cell} ${height}" role="img" aria-label="의자 ${guarantee}개 가운데 ${seated}개에 하객이 앉고 ${guarantee - seated}개가 비어 있는 그림"><g fill="none" stroke-linecap="round" stroke-dasharray="0 ${cell}"><path class="full" d="${run(0, seated)}"/><path class="left" d="${left}"/><path class="hole" d="${left}"/></g></svg>`;
}
