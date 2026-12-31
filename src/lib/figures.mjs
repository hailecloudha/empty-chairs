// AI 답 원문에서 예식장마다 적힌 보증인원과 1인 식대 숫자를 읽습니다.
//
// 답은 대개 예식장마다 한 덩어리로 나뉘어 있습니다("- **이름**: …", "**1. 이름**", "## 이름", "이름 | … | …").
// 덩어리의 제목에 그 답이 이름을 댄 예식장이 딱 한 곳 있을 때만, 그 덩어리 안의 숫자를 그 예식장의 것으로 봅니다.
// 어느 예식장의 숫자인지 분명하지 않으면 버립니다. 읽은 숫자는 AI가 한 말이지 확인된 값이 아닙니다.

import { BULLET, clip, sentencesOf } from './text.mjs';

const GUARANTEE_RANGE = [20, 1000];
const PRICE_RANGE = [15_000, 400_000];

const squash = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// 이 말만 남으면 어느 예식장인지 알 수 없습니다.
const COMMON = /^(?:더|그랜드|웨딩|웨딩홀|예식장|컨벤션|컨벤션웨딩|웨딩컨벤션|호텔|호텔웨딩|채플|하우스|가든|뷔페)$/u;
const TAIL = /(?:컨벤션)?(?:웨딩홀뷔페|웨딩컨벤션|웨딩홀|웨딩|예식장|뷔페|컨벤션)$/u;

/**
 * 답 속에서 이름을 찾을 때 쓰는 모양들. 긴 것부터.
 * 괄호 안과 문장부호를 빼고, 흔한 끝말(웨딩홀 등)과 동네 이름을 뗀 모양을 함께 둡니다.
 * "웨딩그룹위더스 광주" → 웨딩그룹위더스광주, 웨딩그룹위더스
 */
export function nameKeys(name, placeNames = new Set()) {
  const bare = String(name ?? '').replace(/\([^)]*\)/g, ' ').replace(/_[^\s_]+$/, ' ').trim();
  const words = bare.split(/\s+/).filter((w) => w && !placeNames.has(w));
  const keys = new Set();
  for (const full of [squash(bare), squash(words.join(' '))]) {
    if (full.length < 2 || COMMON.test(full)) continue;
    const core = full.replace(TAIL, '');
    keys.add(core.length >= 3 && !COMMON.test(core) ? core : full);
  }
  return [...keys].sort((a, b) => b.length - a.length);
}

/**
 * 제목 글에 이름이 나온 예식장. 딱 한 곳일 때만 돌려줍니다.
 * "더컨벤션 잠실"에 "더컨벤션 송파문정"의 짧은 모양(더컨벤션)이 겹쳐 잡히는 것은 긴 쪽으로 보고,
 * "제이아트 / 위더스"처럼 서로 다른 자리에 두 곳이 나오면 버립니다.
 */
function hallIn(title, halls) {
  const t = squash(title);
  if (!t) return null;
  const hits = [];
  for (const hall of halls) {
    const key = hall.keys.find((k) => t.includes(k));
    if (key) hits.push({ hall, from: t.indexOf(key), to: t.indexOf(key) + key.length });
  }
  if (hits.length <= 1) return hits[0]?.hall ?? null;
  hits.sort((a, b) => (b.to - b.from) - (a.to - a.from));
  const [best, ...rest] = hits;
  const size = best.to - best.from;
  if (rest.some((h) => h.to - h.from === size && h.hall !== best.hall)) return null;
  return rest.every((h) => h.from < best.to && best.from < h.to) ? best.hall : null;
}

/**
 * 답을 예식장별 덩어리로 나눕니다.
 * @returns {{hall: object, lines: string[]}[]}
 */
export function blocksOf(text, halls) {
  const out = [];
  let cur = null; // { hall, lines, indent, by: 'title'|'bullet' }
  const open = (hall, line, indent, by) => {
    cur = hall ? { hall, lines: [line], indent, by } : null;
    if (cur) out.push(cur);
  };
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { // 가로줄
      cur = null;
      continue;
    }

    // 표의 한 줄: 첫 칸이 이름
    if ((line.match(/\|/g) ?? []).length >= 2) {
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      const hall = hallIn(cells[0] ?? '', halls);
      if (hall) out.push({ hall, lines: [cells.slice(1).join(' / ')], indent: 0, by: 'row' });
      cur = null;
      continue;
    }

    const bullet = BULLET.exec(line);
    const body = bullet ? line.slice(bullet[0].length) : line.trim();
    const heading = /^#{1,6}\s+(.*)$/.exec(line.trim());
    const boldLead = /^\*\*(.+?)\*\*/.exec(body);

    if (heading) {
      open(hallIn(heading[1], halls), line, 0, 'title');
      continue;
    }
    if (boldLead) {
      const hall = hallIn(boldLead[1], halls);
      const indent = bullet ? bullet[1].length : 0;
      const alone = !bullet && body.replace(boldLead[0], '').trim().length <= 40;
      if (hall) {
        open(hall, line, indent, bullet && !alone ? 'bullet' : 'title');
        continue;
      }
      // 이름이 아닌 굵은 말: 제목이면 덩어리가 끝난 것이고, 예식장 제목 아래의 "**식대**:" 같은 말이면 이어집니다.
      if (!bullet || (cur && cur.by === 'bullet' && indent <= cur.indent)) {
        cur = null;
        continue;
      }
    } else if (bullet) {
      // "- 이름: …" 이나 "- 이름 (…). …"처럼 굵게 쓰지 않은 이름
      const lead = /^([^:.。—–]{2,40})(?:[:.—–]|\s-\s)/.exec(body);
      // 이름만 있어야 합니다. "가나보다 보증인원 250명은 높습니다." 같은 문장은 제목이 아닙니다.
      const hall = lead && !/\d\s*(?:명|만|원|천)/.test(lead[1]) ? hallIn(lead[1], halls) : null;
      const indent = bullet[1].length;
      if (hall && lead[1].length <= 40 && !(cur && cur.by === 'title' && cur.hall === hall)) {
        open(hall, line, indent, 'bullet');
        continue;
      }
      if (cur && cur.by === 'bullet' && indent <= cur.indent) {
        cur = null;
        continue;
      }
    } else if (cur && cur.by === 'bullet' && !/^\s/.test(line)) {
      cur = null;
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  return out;
}

const toInt = (s) => Number(String(s).replace(/,/g, ''));
const within = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;

// "250명", "250~300명", "250명/150명/180명", "100명에서 250명"처럼 이어진 숫자 묶음. 마지막 숫자 뒤에는 꼭 '명'이 옵니다.
const HEADS = String.raw`\d{2,4}(?:\s*명)?(?:\s*(?:~|-|–|\/|에서|또는)\s*\d{2,4}(?:\s*명)?)*`;
const AFTER_GUARANTEE = new RegExp(String.raw`보증(?:\s*인원)?(?:수)?[^\d\n.!?]{0,14}(${HEADS})`, 'g');
const AT_LEAST = new RegExp(String.raw`최소\s*(${HEADS})`, 'g');

/** 한 문장에서 보증인원 숫자들을 찾습니다. "최대 500명"은 받을 수 있는 인원이라 뺍니다. */
export function guaranteesIn(sentence) {
  const s = String(sentence ?? '');
  // "200명 이상 보증 시 할인"처럼 혜택 조건을 말한 문장은 그 예식장의 최소 보증인원이 아닙니다.
  if (!/보증/.test(s) || /보증\s*(?:시|하면)|이상\s*보증/.test(s)) return [];
  const out = new Set();
  for (const re of [AFTER_GUARANTEE, AT_LEAST]) {
    for (const m of s.matchAll(re)) {
      if (!/명\s*$/.test(m[1])) continue;
      // "150명/250명"과 "30명 또는 200명"은 저마다 보증인원이고, "150~250명"은 하나의 범위입니다.
      for (const part of m[1].split(/\/|또는/)) {
        const nums = (part.match(/\d{2,4}/g) ?? []).map(toInt).filter((v) => within(v, GUARANTEE_RANGE));
        const low = Math.min(...nums);
        // "보증 250~850명"의 850은 받을 수 있는 인원입니다. 두 배가 넘게 벌어지면 작은 쪽만 봅니다.
        for (const v of nums) if (v <= low * 2) out.add(v);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

const UNIT = String.raw`(?:\d{1,2}(?:\.\d{1,2})?\s*만\s*(?:\d\s*천|\d{1,3}(?:,\d{3})|\d{4})?\s*(?:원)?|\d{2,3},\d{3}(?!,?\d)\s*원?|\d{5,6}\s*원)`;
const SHORT_PAIR = /^(\d{1,2}(?:\.\d{1,2})?)\s*[~–-]\s*(\d{1,2}(?:\.\d{1,2})?)\s*만/; // "4~5만 원대"
const FIRST = new RegExp(`^${UNIT}`);
const SECOND = new RegExp(String.raw`^\s*(?:원)?(?:대)?\s*(?:[~–-]|에서)\s*(${UNIT})`);

const ABOUT = /(?:만|천|,\d{3})\s*원?\s*대(?!관)/;

/** "9만 5천 원", "4.5만 원", "95,000원"을 원으로 바꿉니다. */
export function wonOf(text) {
  const s = String(text ?? '').replace(/\s+/g, '');
  let m = /^(\d{1,2}(?:\.\d{1,2})?)만(?:(\d)천|(\d{1,3}(?:,\d{3})|\d{4}))?원?$/.exec(s);
  if (m) return Math.round(Number(m[1]) * 10_000 + (m[2] ? Number(m[2]) * 1000 : 0) + (m[3] ? toInt(m[3]) : 0));
  m = /^(\d{2,3},\d{3}|\d{5,6})원?$/.exec(s);
  return m ? toInt(m[1]) : null;
}

// 밥값 앞에 오는 말. 숫자 앞의 "1인", "1인당"은 건너뛰고, 다음 밥값 말이 나오면 거기서 다시 시작합니다.
const MEAL_WORD = String.raw`(?:식대|뷔페|식사\s*비용|식사비|코스|양식|한식|음식|식음료)`;
const MEAL_LEAD = new RegExp(String.raw`(?:${MEAL_WORD}(?:(?!${MEAL_WORD})(?:[^\d\n]|1\s*인(?:당)?(?!\d))){0,22}|(?<!\d)1\s*인(?:당)?(?!\d)[^\d\n]{0,8})`, 'g');
const LOOSE_LEAD = /^(?:코스(?!\s*요리)|음식|식음료|1\s*인)/;
const NOT_MEAL = /소인|어린이|음주류|주류|(?<!식)음료|대관|꽃|장식|패키지|총액|합한|포함\s*총/;

/** 한 문장에서 1인 식대 숫자들을 찾습니다. 어린이 값과 음주류 값은 뺍니다. */
export function mealPricesIn(sentence) {
  const s = String(sentence ?? '');
  const out = [];
  for (const m of s.matchAll(MEAL_LEAD)) {
    if (NOT_MEAL.test(m[0])) continue;
    const rest = s.slice(m.index + m[0].length);
    // "코스 3만 평"처럼 밥값이 아닐 수 있는 말 뒤에서는 '원'까지 적힌 숫자만 봅니다.
    if (LOOSE_LEAD.test(m[0]) && (!/^[\d.,만천\s~–-]+원/.test(rest) || /(?:소인|어린이|초등|유아|주류|음료|대관)[^.!?]{0,6}$/.test(s.slice(0, m.index)))) continue;
    const pair = SHORT_PAIR.exec(rest);
    if (pair) {
      out.push(Math.round(Number(pair[1]) * 10_000), Math.round(Number(pair[2]) * 10_000));
      continue;
    }
    // "3천9백 원"이나 "4만 3천"의 앞부분만 읽지 않도록 단위까지 맞는 것만 봅니다.
    const one = FIRST.exec(rest);
    if (!one) continue;
    out.push(wonOf(one[0]));
    const two = SECOND.exec(rest.slice(one[0].length));
    if (two) out.push(wonOf(two[1]));
  }
  return [...new Set(out.filter((v) => within(v, PRICE_RANGE)))].sort((a, b) => a - b);
}

/**
 * 답 한 편에서 예식장별 숫자를 읽습니다.
 * @param {string} text 답 원문
 * @param {{slug: string, name: string}[]} named 그 답이 이름을 댄 예식장
 * @param {Set<string>} [placeNames] 동네 이름 모음. "위더스 광주"를 "위더스"로도 찾는 데 씁니다.
 * @returns {{slug: string, guarantee: number[], price: number[], about: boolean, quote: string}[]}
 *   guarantee, price는 나온 숫자를 작은 것부터. about은 식대를 "7만 원대"처럼 어림으로 말했는지.
 *   숫자가 하나도 없으면 그 예식장은 빠집니다.
 */
export function figuresIn(text, named = [], placeNames = new Set()) {
  const halls = named.map((h) => ({ slug: h.slug, keys: nameKeys(h.name, placeNames) })).filter((h) => h.slug && h.keys.length);
  const found = new Map();
  for (const block of blocksOf(text, halls)) {
    const row = found.get(block.hall.slug) ?? { slug: block.hall.slug, guarantee: [], price: [], about: false, quotes: [] };
    for (const line of block.lines) {
      for (const s of sentencesOf(line)) {
        const g = guaranteesIn(s);
        const p = mealPricesIn(s);
        if (!g.length && !p.length) continue;
        // 덩어리 안에서 다른 예식장 이야기를 하는 문장은 버립니다.
        const other = hallIn(s, halls);
        if (other && other !== block.hall) continue;
        row.guarantee.push(...g);
        row.price.push(...p);
        if (p.length && ABOUT.test(s)) row.about = true;
        row.quotes.push({ text: clip(s, Math.max(0, s.search(/보증|식대|뷔페|식사/)), 24), g: g.length > 0, p: p.length > 0 });
      }
    }
    found.set(block.hall.slug, row);
  }
  const uniq = (list) => [...new Set(list)].sort((a, b) => a - b);
  return [...found.values()]
    .map((r) => {
      const best = r.quotes.find((q) => q.g && q.p) ?? r.quotes.find((q) => q.g) ?? r.quotes[0];
      return { slug: r.slug, guarantee: uniq(r.guarantee), price: uniq(r.price), about: r.about, quote: best?.text ?? '' };
    })
    .filter((r) => r.guarantee.length || r.price.length);
}
