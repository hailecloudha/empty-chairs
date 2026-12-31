// 첫 화면의 빈 의자 줄. 빈 의자 하나가 의자 그림 하나입니다. 빌드와 브라우저가 같은 파일을 씁니다.

import { PALETTE } from './seatmap.mjs';

/** 한 번에 그리는 의자 수의 한도. 이보다 많으면 마지막 자리에 나머지 수를 글로 적습니다. */
export const STRIP_MOST = 80;
const COLS = 20;
const PITCH = 16;
const ROW = 29;
const TEXT_CELLS = 5;

// 등받이가 둥근 의자. 거실에 놓이는 의자(room.mjs)를 작게 줄인 모양입니다.
const CHAIR = 'M3.2 6.4a5 5.6 0 1 0 10 0a5 5.6 0 1 0-10 0M5.7 11.6v2.6M10.7 11.6v2.6M2.2 14.6h12l.9 3h-13.8zM3.4 17.9v7M13 17.9v7';

/** @param {number} n 빈 의자 수. 0이면 빈 글을 돌려줍니다. */
export function chairStrip(n) {
  const total = Math.max(0, Math.floor(n));
  if (!total) return '';
  const drawn = total > STRIP_MOST ? STRIP_MOST - TEXT_CELLS : total;
  const [W, H] = [COLS * PITCH + 2, Math.ceil(Math.min(total, STRIP_MOST) / COLS) * ROW];
  const at = (i) => [(i % COLS) * PITCH + 1, Math.floor(i / COLS) * ROW + 1.5];
  const uses = Array.from({ length: drawn }, (_, i) => `<use class="c" href="#chair" x="${at(i)[0]}" y="${at(i)[1]}"/>`).join('');
  const rest = total > drawn ? `<text x="${W - 2}" y="${H - 8}" text-anchor="end" font-family="Jua" font-size="17" fill="${PALETTE.emptyStroke}">외 ${total - drawn}개</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="빈 의자 ${total}개"><defs><path id="chair" d="${CHAIR}"/></defs><g fill="#fff" stroke="${PALETTE.emptyStroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${uses}</g>${rest}</svg>`;
}
