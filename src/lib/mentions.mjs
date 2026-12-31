// AI 답 원문에서 '보증인원'처럼 계약 때 돈이 걸린 말이 나왔는지 읽습니다.
// 한 문장 안에 정해 둔 낱말이 있는지만 보는 규칙입니다. 뜻을 해석하지 않으므로
// "보증인원이 없습니다"도 '말했다'로 셉니다. 만든 방법 페이지에 같은 내용을 적습니다.

import { sentencesOf, clip } from './text.mjs';
import { mealPricesIn } from './figures.mjs';

export const FLAG_KEYS = ['guarantee', 'pay', 'adjust', 'sides', 'tickets', 'meal', 'mealAmount'];

// 답 한 편에서 문장 하나만 옮길 때 고르는 차례. 드물고 중요한 말이 앞에 옵니다.
export const QUOTE_ORDER = ['pay', 'adjust', 'guarantee', 'sides', 'tickets', 'mealAmount'];

export const FLAG_LABELS = {
  guarantee: '보증인원',
  pay: '하객이 덜 와도 낸다는 설명',
  adjust: '보증인원 조정',
  sides: '양가 합산 방식',
  tickets: '남은 식권 정산',
  meal: '식대',
  mealAmount: '식대 금액',
};

// 하객이 덜 온다는 말과 돈을 낸다는 말이 한 문장에 같이 있을 때만 '덜 와도 낸다'로 봅니다.
const anyOf = (...list) => new RegExp(list.map((r) => r.source).join('|'));
const ABOUT_GUESTS = /보증|하객|최소\s*(?:이용|식사)\s*인원/;
const FEWER = anyOf(
  /안\s*오는|(?:오지|먹지|사용하지|쓰지)\s*(?:않|못)|못\s*(?:온|오는)|(?:덜|적게)\s*(?:오|와|온)|미만으로\s*(?:참석|오|와)/,
  /채우지\s*못|못\s*채(?:우|운|워)/,
  /(?:하객|인원)[^.!?]{0,12}(?:적으면|적을\s*(?:때|경우)|적다면|적더라도|적어도(?!\s*\d)|많지\s*않|모자라|부족하|못\s*미치|미달)/,
  /(?:하객|참석|인원)\s*(?:수|숫자)?\s*[와과에]?\s*(?:무관|상관\s*없|관계\s*없)/,
  /보다\s*보증\s*인원[^.!?]{0,6}(?:높|많|크)|보증\s*인원[^.!?]{0,4}예상보다\s*(?:높|많|크)/, // 보증인원이 하객보다 많다는 말
);
const PAYS = anyOf(
  /지불(?!\s*보증)|손해|청구|차액|물어\s*내|내야|냅니다|내게\s*됩/,
  /부담(?!이?\s*(?:덜|적|없|낮|크지\s*않)|을?\s*(?:줄|덜|낮))/,
  /비용이?\s*발생|(?:식대|식사비|비용)[^.!?]{0,6}정산|식대가[^.!?]{0,6}(?:나올|나옵|나와|나갑)/,
);
// 낱말 둘을 맞춰 보지 않아도 그 뜻인 말
const SAYS_SO = anyOf(
  /(?:하객[^.!?]{0,8}보증|보증[^.!?]{0,8}하객)[^.!?]{0,8}중\s*(?:더\s*)?(?:큰|많은|높은)/, // 식대 × (하객 수와 보증인원 중 큰 값)
  /보증\s*인원[은는이란]{0,2}\s*[^.!?]{0,6}최소[^.!?]{0,6}(?:식대|식사비)[^.!?]{0,6}(?:지불|결제|정산)/, // 보증인원은 최소 식대 지불을 위한 약속
  /하객\s*수에\s*비해[^.!?]{0,14}(?:크|많|높)[^.!?]{0,14}보증[^.!?]{0,8}부담/,
  /보증[^.!?]{0,30}하객\s*수에\s*따라\s*부담/,
);

/** "하객 200명 기준 … 보증 250명 때문에 약 2,425만 원"처럼 하객보다 많은 보증인원으로 돈을 셈한 말. */
function paysForMore(s) {
  const guests = /하객\s*(?:수)?\s*(\d{2,4})\s*명/.exec(s);
  const held = /보증\s*(?:인원)?\s*(\d{2,4})\s*명/.exec(s);
  return guests && held && Number(held[1]) > Number(guests[1]) && /\d\s*만?\s*원/.test(s) ? guests : null;
}

const RULES = {
  guarantee: /보증\s*인원|지불\s*보증|최소\s*보증|보증\s*\d{2,4}\s*(?:명|[~–-])|\d{2,4}\s*명\s*이상\s*보증|개런티|minimum\s+guarantee|guaranteed\s+(?:minimum|number|guests?)/i,
  pay: { exec: (s) => (ABOUT_GUESTS.test(s) && PAYS.test(s) ? FEWER.exec(s) : null) ?? SAYS_SO.exec(s) ?? paysForMore(s) },
  adjust: /인원[^.!?]{0,20}(?:조정|(?<!취소[·/\s]{0,2})변경|줄이|줄일|축소|감가|감원|증원|낮추|낮출|낮춰)|보증\s*인원[^.!?]{0,20}(?:조율|유연|탄력|낮게\s*(?:설정|계약|잡))|보증\s*인원[^.!?]{0,6}(?:협상|협의|하향|상향)|보증\s*인원[^.!?]{0,40}\d\s*명으로\s*(?:조정|조율|낮|줄)|최소\s*인원[^.!?]{0,12}조율/,
  sides: /각\s*보증|양가[^.!?]{0,12}(?:합산|따로|각각|별도)|(?:신랑|신부)\s*측[^.!?]{0,20}(?:신부|신랑)\s*측[^.!?]{0,20}(?:각각|따로|별도|합산)/,
  tickets: /식권[^.!?]{0,24}(?:정산|환불|반납|대체|교환|답례|돌려|소멸|남)|(?:남[은는]|미달|모자라|부족)[^.!?]{0,24}식권/,
  meal: /식대|뷔페\s*(?:가격|비용|1인)|1인(?:당)?\s*(?:식사|뷔페)/,
  mealAmount: {
    exec: (s) => (mealPricesIn(s).length ? /식대|뷔페|식사|코스|양식|한식|음식|식음료|1\s*인/.exec(s) : /\d\s*(?:만|천)?\s*원\s*(?:대)?(?:의|인)?\s*(?:식대|뷔페)/.exec(s)),
  },
};

/**
 * @param {unknown} text AI 답 원문
 * @returns {{flags: Record<string, boolean>, snippets: Record<string, string>}}
 *   snippets는 그 말이 처음 나온 문장(90자 이내)
 */
export function readAnswer(text) {
  const flags = Object.fromEntries(FLAG_KEYS.map((k) => [k, false]));
  const snippets = {};
  if (typeof text !== 'string' || !text) return { flags, snippets };
  for (const s of sentencesOf(text)) {
    for (const key of FLAG_KEYS) {
      if (flags[key]) continue;
      const m = RULES[key].exec(s);
      if (!m) continue;
      flags[key] = true;
      snippets[key] = clip(s, m.index, m[0].length);
    }
  }
  return { flags, snippets };
}
