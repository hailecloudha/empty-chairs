// 계산을 시작하는 숫자를 어디서 가져왔는지 다룹니다. 빌드와 브라우저가 같은 파일을 씁니다.
//   ai   AI가 답에 적은 보증인원과 식대. 예식장마다 하나씩 모아 가운데 값을 냅니다(said.mjs). 확인된 값이 아닙니다.
//   kca  한국소비자원이 조사한 계약의 중간값(kca.mjs)

import { emptyChairs, won } from './calc.mjs';

/** 가운데 값을 계산에 쓰려면 숫자를 말한 예식장이 적어도 이만큼은 있어야 합니다. */
export const ENOUGH = 5;

/** 화면에서 부르는 지역 묶음 이름. 소비자원의 다섯 묶음을 그대로 따릅니다. */
export const GROUP_NAMES = Object.freeze({ national: '전국', seoul: '서울', gyeongin: '경기·인천', metro: '부산 등 광역시', other: '그 밖의 지역' });

const comma = (n) => won(n).slice(0, -1);

/**
 * 묶음마다 AI가 말한 숫자와 조사한 숫자를 나란히 둡니다.
 * @param {Record<string, {guarantee: number, mealPrice: number}>} kca
 * @param {Record<string, {guarantee: number, halls: number, mealPrice: number, priced: number}>} [said] saidByGroup의 결과
 */
export function groupNumbers(kca, said = {}) {
  return Object.fromEntries(Object.entries(kca).map(([key, { guarantee, mealPrice }]) => {
    const ai = said?.[key];
    const enough = ai?.halls >= ENOUGH && ai?.priced >= ENOUGH;
    return [key, { name: GROUP_NAMES[key] ?? key, kca: { guarantee, mealPrice }, ai: enough ? { ...ai } : null }];
  }));
}

/** 같은 하객이 왔을 때 두 숫자로 계약한 결과. AI가 말한 예식장이 모자라면 ai는 null입니다. */
export function sideBySide(state, numbers) {
  const at = ({ guarantee, mealPrice }) => {
    const r = emptyChairs({ ...state, guarantee, mealPrice });
    return { guarantee: r.totalGuarantee, chairs: r.emptySeats, cost: r.emptyCost };
  };
  return { guests: emptyChairs(state).attending, kca: at(numbers.kca), ai: numbers.ai ? at(numbers.ai) : null };
}

/** 견준 결과를 한 문장으로. */
export function gapWords(state, numbers) {
  const { guests, kca, ai } = sideBySide(state, numbers);
  if (!ai) return '이 묶음에서는 AI가 보증인원을 말한 예식장이 적어 견주지 않습니다.';
  if (!guests) return '올 것 같은 하객 수를 적으면 견줘 봅니다.';
  const head = `하객 ${comma(guests)}명이면,`;
  if (!kca.chairs && !ai.chairs) return `${head} 조사한 ${comma(kca.guarantee)}명으로도 AI가 말한 ${comma(ai.guarantee)}명으로도 빈 의자가 없습니다.`;
  if (kca.guarantee === ai.guarantee) return `${head} 조사한 보증인원과 AI가 말한 보증인원이 ${comma(ai.guarantee)}명으로 같아 빈 의자도 ${comma(ai.chairs)}개로 같습니다.`;
  if (!kca.chairs) return `${head} 조사한 ${comma(kca.guarantee)}명으로 계약할 때는 빈 의자가 없고, AI가 말한 ${comma(ai.guarantee)}명으로 계약할 때 ${comma(ai.chairs)}개입니다.`;
  const surveyed = `${head} 조사한 ${comma(kca.guarantee)}명으로 계약할 때 빈 의자 ${comma(kca.chairs)}개, AI가 말한 ${comma(ai.guarantee)}명으로 계약할 때`;
  return ai.chairs ? `${surveyed} ${comma(ai.chairs)}개입니다.` : `${surveyed}는 없습니다.`;
}

/** AI가 말한 보증인원이 조사보다 가장 많이 높은 지역 묶음. 높은 곳이 없으면 null입니다. */
export function widestGap(groups) {
  const rows = Object.entries(groups)
    .filter(([key, n]) => key !== 'national' && n.ai)
    .map(([key, n]) => ({ key, more: n.ai.guarantee - n.kca.guarantee }))
    .sort((a, b) => b.more - a.more);
  return rows[0]?.more > 0 ? rows[0] : null;
}

/** 숫자가 어디서 왔는지. "AI가 말한 서울 예식장의 가운데 값(보증인원 21곳, 식대 38곳)" */
export function basisWords(basis, numbers, month) {
  return basis === 'ai'
    ? `AI가 말한 ${numbers.name} 예식장의 가운데 값(보증인원 ${comma(numbers.ai.halls)}곳, 식대 ${comma(numbers.ai.priced)}곳)`
    : `한국소비자원이 조사한 ${numbers.name} 중간값(${month} 조회)`;
}

/** 처음 숫자(changed면 방금 바꾼 숫자)를 어디서 가져왔는지. 어느 쪽이든 견적서 숫자가 먼저입니다. */
export function startWords(basis, numbers, month, changed = false) {
  return `${basisWords(basis, numbers, month)}으로 ${changed ? '바꿨습니다' : '시작합니다'}. ${basis === 'ai' ? '확인된 값이 아니니, ' : ''}견적서를 받았다면 그 숫자로 바꾸세요.`;
}

/** 금액 아래에 적는 출처. 보증인원이나 식대를 고쳤으면 직접 넣은 숫자입니다. */
export function countedWords(state, basis, numbers, month) {
  const from = numbers[basis];
  const same = from && state.guarantee === from.guarantee && state.mealPrice === from.mealPrice;
  return same ? `${basisWords(basis, numbers, month)}으로 셌습니다.` : '직접 넣은 숫자로 셌습니다.';
}
