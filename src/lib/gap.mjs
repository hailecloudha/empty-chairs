// AI가 말한 보증인원과 소비자원이 조사한 보증인원에 같은 하객을 앉혀 견주는 화면 조각. 빌드와 브라우저가 같은 글과 그림을 씁니다.

import { sideBySide } from './basis.mjs';
import { won } from './calc.mjs';
import { fitRows, leavesEmpty } from './said.mjs';
import { chairStack } from './seatmap.mjs';

const comma = (n) => won(n).slice(0, -1);

/** 나란히 둘 그림 두 개. AI가 말한 예식장이 모자라면 빈 글입니다. */
export function gapFigures(state, numbers) {
  const { guests, kca, ai } = sideBySide(state, numbers);
  if (!ai) return '';
  const side = (key, label, x) => `<figure data-side="${key}"><figcaption>${label} <b>${comma(x.guarantee)}명</b></figcaption>${chairStack(guests, x.guarantee)}<p>${x.chairs ? `<strong>빈 의자 ${comma(x.chairs)}개</strong> <span>${won(x.cost)}</span>` : '<strong>빈 의자 없음</strong>'}</p></figure>`;
  return side('kca', '소비자원 조사', kca) + side('ai', 'AI가 말한 숫자', ai);
}

/** 몇 곳에서 낸 값인지와, 주마다 얼마였는지. history는 오래된 주부터입니다. */
export function gapNote(numbers, history = []) {
  const from = `AI가 보증인원을 말한 ${numbers.name} 예식장 ${comma(numbers.ai.halls)}곳의 가운데 값입니다.`;
  return history.length > 1 ? `${from} 최근 ${history.length}주 동안 ${history.map((n) => `${comma(n)}명`).join(', ')}이었습니다.` : from;
}

/** 계산 결과 바로 아래에 두는 한 줄. */
export function moreWords(state, numbers) {
  const { ai } = sideBySide(state, numbers);
  return `${numbers.name}에서 AI가 말한 ${comma(ai.guarantee)}명으로 계약하면 ${ai.chairs ? `빈 의자 ${comma(ai.chairs)}개, ${won(ai.cost)}` : '빈 의자 없음'}`;
}

/** 방에 번갈아 놓을 두 경우. AI가 말한 예식장이 모자라면 조사한 숫자 하나만 돌려줍니다. */
export function roomChoices(state, numbers) {
  const { kca, ai } = sideBySide(state, numbers);
  const one = (who, x, price) => ({ label: `${who} ${comma(x.guarantee)}명`, count: x.chairs, price });
  return [one('조사한', kca, numbers.kca.mealPrice), ...(ai ? [one('AI가 말한', ai, numbers.ai.mealPrice)] : [])];
}

/** AI가 말한 보증인원마다 의자 하나씩. 의자 하나가 예식장 한 곳이고, 하객이 모자라는 곳은 빈 의자로 그립니다. */
export function fitDots(list, state) {
  return fitRows(list).map((row) => `<li><span class="fit-l">${row.label}</span><span class="fit-d" aria-hidden="true">${row.list.map((g) => `<i class="dot ${leavesEmpty(g, state) ? 'e' : 'b'}" data-g="${g}"></i>`).join('')}</span><span class="fit-n">${comma(row.list.length)}곳</span></li>`).join('');
}
