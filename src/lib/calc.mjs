// 빈 의자값 계산. 브라우저와 빌드(Node)가 같은 파일을 씁니다. DOM·Node 기능을 쓰지 않습니다.
//
// 예식장은 계약서에 '최소 보증인원'을 적고, 하객이 그보다 적게 와도 그 인원만큼 식대를 받습니다.
// 빈 의자값 = (보증인원 - 온 하객) × 1인 식대.
// 양가를 따로 세는 '각보증'이면 한쪽이 모자란 만큼을 전체가 넘쳐도 냅니다.

export const LIMITS = { guests: 3000, price: 1_000_000 };

// 보증인원과 식대는 이번 주 AI 답을 받지 못했을 때 쓰는 값으로, 한국소비자원 참가격의 전국 중간값(2026년 10월 조회)입니다.
// 답을 받았으면 AI가 예식장마다 말한 숫자의 가운데 값으로 시작합니다(src/lib/basis.mjs).
// 하객 수 95명·85명은 설명을 위한 예시입니다. 소비자원 조사에서 예식장 350곳 중 294곳이
// "하객이 모자랄 때도 보증인원의 90% 이상은 온다"고 답해서, 보증인원의 90%로 잡았습니다.
export const DEFAULT_STATE = Object.freeze({
  bride: 95,
  groom: 85,
  guarantee: 200,
  mealPrice: 60000,
  split: false,
  kids: 0,
  kidPrice: 0,
  kidsSeparate: false,
});

function toInt(value, max) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[,\s원명]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, Math.round(n)));
}

/** 입력을 0 이상의 정수로 고치고 한도를 넘는 값은 한도로 맞춥니다. */
export function clean(input = {}) {
  const out = {
    bride: toInt(input.bride, LIMITS.guests),
    groom: toInt(input.groom, LIMITS.guests),
    guarantee: toInt(input.guarantee, LIMITS.guests),
    mealPrice: toInt(input.mealPrice, LIMITS.price),
    split: Boolean(input.split),
    kids: toInt(input.kids, LIMITS.guests),
    kidPrice: toInt(input.kidPrice, LIMITS.price),
    kidsSeparate: Boolean(input.kidsSeparate),
  };
  const hasSides = input.brideGuarantee != null && input.groomGuarantee != null
    && input.brideGuarantee !== '' && input.groomGuarantee !== '';
  if (out.split && hasSides) {
    out.brideGuarantee = toInt(input.brideGuarantee, LIMITS.guests);
    out.groomGuarantee = toInt(input.groomGuarantee, LIMITS.guests);
  }
  return out;
}

/**
 * 빈 의자 수와 그 값을 계산합니다.
 * @returns {{input:object, attending:number, billedHeads:number, emptySeats:number, emptyCost:number,
 *   overGuests:number, splitPenalty:number, kidsExtra:number, kidsAvoidable:number, mealTotal:number,
 *   totalGuarantee:number, sides:null|{bride:object, groom:object}}}
 */
export function emptyChairs(rawInput) {
  const input = clean(rawInput);
  const { bride, groom, mealPrice } = input;
  const attending = bride + groom;

  let sides = null;
  let totalGuarantee = input.guarantee;
  let billedHeads;
  let emptySeats;

  if (input.split) {
    // 따로 정한 값이 없으면 반씩 나누고, 홀수면 신부 쪽이 1명 더 집니다.
    const brideG = input.brideGuarantee ?? Math.ceil(input.guarantee / 2);
    const groomG = input.groomGuarantee ?? input.guarantee - brideG;
    totalGuarantee = brideG + groomG;
    sides = {
      bride: { guests: bride, guarantee: brideG, empty: Math.max(0, brideG - bride), over: Math.max(0, bride - brideG) },
      groom: { guests: groom, guarantee: groomG, empty: Math.max(0, groomG - groom), over: Math.max(0, groom - groomG) },
    };
    billedHeads = Math.max(brideG, bride) + Math.max(groomG, groom);
    emptySeats = sides.bride.empty + sides.groom.empty;
  } else {
    billedHeads = Math.max(totalGuarantee, attending);
    emptySeats = Math.max(0, totalGuarantee - attending);
  }

  const combinedBilled = Math.max(totalGuarantee, attending);
  const kidsExtra = input.kidsSeparate ? input.kids * input.kidPrice : 0;
  const kidsAvoidable = input.kidsSeparate ? Math.min(input.kids, emptySeats) * input.kidPrice : 0;

  return {
    input,
    attending,
    totalGuarantee,
    billedHeads,
    emptySeats,
    emptyCost: emptySeats * mealPrice,
    overGuests: billedHeads - totalGuarantee,
    splitPenalty: (billedHeads - combinedBilled) * mealPrice,
    kidsExtra,
    kidsAvoidable,
    mealTotal: billedHeads * mealPrice + kidsExtra,
    sides,
  };
}

/** 보증인원을 바꿔 계약하면 식대 합계가 얼마나 달라지는지. saving이 양수면 아끼는 돈입니다. */
export function withGuarantee(rawInput, newGuarantee) {
  const before = emptyChairs(rawInput);
  const after = emptyChairs({ ...before.input, guarantee: newGuarantee, brideGuarantee: undefined, groomGuarantee: undefined });
  return { ...after, saving: before.mealTotal - after.mealTotal };
}

/** 하객이 예상의 ratio배만 올 때. extraCost는 원래 예상보다 더 내는 빈 의자값입니다. */
export function withTurnout(rawInput, ratio) {
  const before = emptyChairs(rawInput);
  const r = Number.isFinite(ratio) && ratio >= 0 ? ratio : 1;
  const after = emptyChairs({
    ...before.input,
    bride: Math.round(before.input.bride * r),
    groom: Math.round(before.input.groom * r),
  });
  return { ...after, extraCost: after.emptyCost - before.emptyCost };
}

// 주소에 싣는 이름: b 신부 쪽, g 신랑 쪽, q 보증인원, p 식대, m 세는 방식(s 따로, c 합쳐서),
// k 어린이 수, kp 어린이 식대, ks 어린이 따로 청구(1).
export function toQuery(state) {
  const s = clean(state);
  const p = new URLSearchParams();
  p.set('b', s.bride);
  p.set('g', s.groom);
  p.set('q', s.guarantee);
  p.set('p', s.mealPrice);
  p.set('m', s.split ? 's' : 'c');
  if (s.kids > 0 || s.kidsSeparate) {
    p.set('k', s.kids);
    p.set('kp', s.kidPrice);
    p.set('ks', s.kidsSeparate ? '1' : '0');
  }
  return p.toString();
}

export function parseState(params, defaults = DEFAULT_STATE) {
  const raw = { ...defaults };
  const map = { b: 'bride', g: 'groom', q: 'guarantee', p: 'mealPrice', k: 'kids', kp: 'kidPrice' };
  for (const [short, key] of Object.entries(map)) {
    if (params.has(short)) raw[key] = params.get(short);
  }
  if (params.has('m')) raw.split = params.get('m') === 's';
  if (params.has('ks')) raw.kidsSeparate = params.get('ks') === '1';
  return clean(raw);
}

function comma(n) {
  return String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 3400000 → "3,400,000원" */
export function won(n) {
  const v = Number.isFinite(n) ? n : 0;
  return `${v < 0 ? '-' : ''}${comma(v)}원`;
}

/** 3400000 → "340만 원". 만 원 단위로 떨어지지 않으면 원 단위로 씁니다. */
export function manwon(n) {
  const v = Number.isFinite(n) ? Math.round(n) : 0;
  if (v !== 0 && v % 10000 === 0) return `${v < 0 ? '-' : ''}${comma(v / 10000)}만 원`;
  return won(v);
}
