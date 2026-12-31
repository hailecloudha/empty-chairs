// GenRank.com 응답을 사이트가 쓰는 작은 자료로 줄입니다.
// AI 답 원문은 남기지 않습니다. 화면에 쓰는 것만 남깁니다.
//   (1) 답마다 어떤 말을 했는지와, 화면에 옮길 90자 이내 문장
//   (2) 예식장마다 AI가 말한 보증인원과 식대 숫자
//   (3) 4주 동안 이름이 많이 불린 예식장 몇 곳과 횟수. 나머지는 모두 몇 곳이었는지만 남깁니다.

import { readAnswer, FLAG_KEYS, QUOTE_ORDER } from './mentions.mjs';
import { figuresIn } from './figures.mjs';
import { priceGap, saidByGroup } from './said.mjs';

// 질문마다 남기는 예식장 수. 화면에도 이만큼만 싣습니다.
export const TOP_HALLS = 8;

// 웨딩홀 이름이 아니라 동네·역·일반 명사인 것을 걸러 냅니다.
const PLACE_SUFFIX = /(특별자치시|특별자치도|통합특별시|특별시|광역시|지역|일대|인근|근처|부근|방면|시|군|구|동|읍|면|권|쪽)$/;
const GENERIC = new Set([
  '웨딩홀', '예식장', '호텔', '호텔웨딩', '호텔 웨딩', '컨벤션', '컨벤션홀', '하우스웨딩', '하우스 웨딩', '스몰웨딩', '스몰 웨딩',
  '야외웨딩', '야외 웨딩', '공공예식장', '공공 예식장', '뷔페', '웨딩뷔페', '채플', '채플홀', '성당', '교회', '구청', '시청',
  '웨딩플래너', '웨딩컨설팅', '웨딩박람회', '스드메', '웨딩북', '아이웨딩', '다이렉트웨딩', '공유누리',
  // 지역 목록에 없는 동네 이름
  '여의도', '신도림', '잠실', '청담', '문래', '상암', '공덕', '왕십리', '노량진', '센텀', '상무지구',
]);
// 예식장이 아니라 행사, 예약 서비스, 지원 사업, 업체인 이름
const NOT_HALL = /박람회|웨딩\s*(?:페어|엑스포)|플래너|결혼\s*준비|스튜디오$|플라워$|플랫폼|베스트샵|공제회|서비스\)?$|아름다운\s*결혼식|나만의\s*결혼식|^네이버\s/;

export function looksLikeVenue(name, placeNames = new Set()) {
  const n = String(name ?? '').trim();
  if (!n) return false;
  if (GENERIC.has(n)) return false;
  if (placeNames.has(n)) return false;
  if (NOT_HALL.test(n)) return false;
  if (/백화점/.test(n) && !/웨딩시티|웨딩홀|컨벤션|예식/.test(n)) return false;
  if (!/\s/.test(n)) {
    if (n.length <= 6 && /역$/.test(n)) return false;
    const bare = n.replace(PLACE_SUFFIX, '');
    if (bare !== n && (placeNames.has(bare) || bare.length <= 1)) return false;
  } else {
    // "서울 강남구"처럼 모든 낱말이 동네 이름이면 장소로 봅니다.
    const words = n.split(/\s+/);
    if (words.every((w) => placeNames.has(w) || placeNames.has(w.replace(PLACE_SUFFIX, '')))) return false;
  }
  return true;
}

/**
 * 웨딩홀(예식장)을 묻는 질문인지 봅니다. 같은 분류에 한복·청첩장·웨딩플래너 질문도 있는데,
 * 보증인원은 예식장 계약의 문제라서 그런 질문은 집계에 넣지 않습니다.
 */
export function isVenueQuestion(text) {
  return /웨딩홀|예식장|결혼식장|하우스\s*웨딩|야외\s*웨딩/.test(String(text ?? ''));
}

/** /regions 응답에서 동네 이름 모음을 만듭니다. */
export function placeNamesFrom(regions = []) {
  const names = new Set();
  for (const r of regions) {
    for (const raw of [r.name_ko, ...(r.aliases ?? [])]) {
      const n = String(raw ?? '').trim();
      if (!n) continue;
      names.add(n);
      const bare = n.replace(PLACE_SUFFIX, '');
      if (bare.length >= 2) names.add(bare);
    }
  }
  return names;
}

/** 화면에 옮길 문장만 남깁니다. 답 목록에는 차례가 가장 앞선 것 하나, 홀 페이지에는 보증인원 문장을 씁니다. */
function quotesOf(snippets) {
  const first = QUOTE_ORDER.find((k) => snippets[k]);
  return Object.fromEntries([first, 'guarantee'].filter((k) => snippets[k]).map((k) => [k, snippets[k]]));
}

/** 이번 주 답 가운데 이 예식장의 숫자를 말한 것들. */
function saidOf(slug, answers) {
  return answers.flatMap((a) => (a.figures ?? []).filter((f) => f.slug === slug).map(({ slug: _, ...f }) => ({ model_id: a.model_id, ...f })));
}

/**
 * /questions/{slug}/results 응답 하나를 줄입니다.
 * @param {object} raw
 * @param {{placeNames?: Set<string>, region?: {slug:string, name:string}|null}} [ctx]
 */
export function deriveQuestion(raw, { placeNames = new Set(), region = null } = {}) {
  const q = raw?.question ?? {};
  const modelsById = new Map((raw?.models ?? []).map((m) => [m.model_id, m]));

  const answers = (raw?.responses ?? []).map((r) => {
    const text = typeof r.response_text === 'string' ? r.response_text.trim() : '';
    const status = r.status === 'ok' && !text ? 'empty' : (r.status ?? (text ? 'ok' : 'empty'));
    const read = readAnswer(status === 'ok' ? text : '');
    const named = [...(r.entities ?? [])]
      .filter((e) => e.slug && looksLikeVenue(e.name, placeNames))
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
    return {
      model_id: r.model_id,
      model_name: modelsById.get(r.model_id)?.name ?? r.model_id,
      status,
      flags: read.flags,
      snippets: quotesOf(read.snippets),
      halls: named.map((e) => e.slug),
      figures: status === 'ok' ? figuresIn(text, named, placeNames) : [],
    };
  });

  // 4주 동안 이름이 불린 횟수를 홀별로 모읍니다.
  const cells = raw?.cells_4w?.cells ?? [];
  const names = new Map((raw?.entities ?? raw?.cells_4w?.entities ?? []).map((e) => [e.id, e]));
  for (const r of raw?.responses ?? []) for (const e of r.entities ?? []) if (!names.has(e.id)) names.set(e.id, e);

  const byEntity = new Map();
  for (const c of cells) {
    const e = names.get(c.entity_id);
    if (!e || !looksLikeVenue(e.name, placeNames)) continue;
    const row = byEntity.get(e.id) ?? { slug: e.slug, name: e.name, mentions: 0, models: 0, by: [] };
    const mentions = c.mentions ?? 0;
    row.mentions += mentions;
    if (mentions > 0) {
      row.models += 1;
      row.by.push({ model_id: c.model_id, mentions });
    }
    byEntity.set(e.id, row);
  }
  const halls = [...byEntity.values()]
    .filter((h) => h.mentions > 0 && h.slug)
    .sort((a, b) => b.mentions - a.mentions || b.models - a.models || a.name.localeCompare(b.name, 'ko'))
    .map(({ by, ...h }) => ({
      ...h,
      // 이름을 댄 AI. 자주 댄 곳부터.
      named_by: by.sort((a, b) => b.mentions - a.mentions).map((m) => m.model_id),
      said: saidOf(h.slug, answers),
    }));

  return {
    slug: q.slug,
    text: q.text,
    region: region ? { slug: region.slug, name: region.name } : null,
    week_start: raw?.week_start ?? null,
    answers: answers.map(({ figures, ...a }) => ({ ...a, priced: figures.length })),
    halls,
  };
}

/**
 * 화면에 싣는 예식장만 남깁니다. GenRank.com 자료의 상당 부분을 저장소에 다시 싣지 않으려는 것입니다.
 * 어느 질문에서든 앞 top곳에 들거나 AI가 숫자를 말한 곳이면 모든 질문에서 남겨, 홀 페이지의
 * '이 이름이 나온 질문'이 빠지지 않게 합니다. 이름이 모두 몇 곳이었는지는 hall_count에 적습니다.
 */
export function onlyShown(questions, top = TOP_HALLS) {
  const keep = new Set();
  for (const q of questions) q.halls.forEach((h, i) => { if (i < top || h.said.length) keep.add(h.slug); });
  return questions.map((q) => ({
    ...q,
    hall_count: q.hall_count ?? q.halls.length,
    halls: q.halls.filter((h) => keep.has(h.slug)),
    answers: q.answers.map((a) => ({ ...a, halls: a.halls.filter((slug) => keep.has(slug)) })),
  }));
}

/**
 * 답 묶음에서 깃발별로 몇 편이 말했는지 셉니다. 글이 있는 답(status ok)만 셉니다.
 * only는 보증인원을 말했지만 덜 와도 낸다는 설명은 없는 답, silent는 둘 다 없는 답입니다.
 */
export function tally(answerLists = []) {
  const flags = Object.fromEntries(FLAG_KEYS.map((k) => [k, 0]));
  let answers = 0;
  let asked = 0;
  let only = 0;
  let silent = 0;
  for (const list of answerLists) {
    for (const a of list ?? []) {
      asked += 1;
      if (a.status !== 'ok') continue;
      answers += 1;
      for (const k of FLAG_KEYS) if (a.flags?.[k]) flags[k] += 1;
      if (!a.flags?.pay) {
        if (a.flags?.guarantee) only += 1;
        else silent += 1;
      }
    }
  }
  return { asked, answers, flags, only, silent };
}

/**
 * 같은 주, 같은 질문에 답한 AI끼리 한 예식장의 1인 식대를 얼마나 다르게 말했는지.
 * compared는 두 AI 이상이 식대를 말한 횟수, rows는 말한 식대가 겹치지 않는 곳(크게 벌어진 순서)입니다.
 */
export function priceClashes(questions = []) {
  const said = ({ model_id, price, about }) => ({ model_id, price, about });
  let compared = 0;
  const rows = [];
  for (const q of questions) {
    for (const h of q.halls ?? []) {
      const found = priceGap(h.said);
      if (!found) continue;
      compared += 1;
      if (found.gap > 0) rows.push({ slug: h.slug, name: h.name, question: q.slug, gap: found.gap, low: said(found.low), high: said(found.high) });
    }
  }
  return { compared, rows: rows.sort((a, b) => b.gap - a.gap) };
}

/**
 * 주별로 쌓아 두는 기록. 답마다 무슨 말을 했는지와, 덜 와도 낸다고 알려 준 답은 그 문장(90자 이내)을 남깁니다.
 * AI가 예식장마다 말한 숫자는 지역 묶음의 가운데 값과 예식장 수만 남깁니다. 이름은 AI끼리 식대가 어긋난 예식장(한 주에 몇 곳)만 남깁니다.
 */
export function weekRecord(questions = [], groupOf = () => null) {
  const weeks = questions.map((q) => q.week_start).filter(Boolean).sort();
  const record = { week_start: weeks.at(-1) ?? null, said: saidByGroup(hallIndex(questions).values(), groupOf), clash: priceClashes(questions), questions: {} };
  for (const q of questions) {
    record.questions[q.slug] = q.answers.map((a) => ({ model_id: a.model_id, status: a.status, flags: a.flags, ...(a.flags?.pay && a.snippets?.pay ? { quote: a.snippets.pay } : {}) }));
  }
  return record;
}

/** 질문 이름을 받아 그 질문이 묻는 지역의 묶음을 돌려주는 함수를 만듭니다. 전국 질문이면 null입니다. */
export function groupLookup(regions = []) {
  const groups = new Map(regions.map((r) => [r.question.slug, r.group]));
  return (question) => groups.get(question) ?? null;
}

const DAY = 86_400_000;

/** 주마다 센 식대 비교를 더합니다. 한 예식장이 여러 주에 어긋났으면 가장 크게 벌어진 주만 목록에 남깁니다. */
function sumClashes(records) {
  const list = records.filter((r) => r.clash);
  const all = list.flatMap((r) => r.clash.rows.map((c) => ({ ...c, week_start: r.week_start }))).sort((a, b) => b.gap - a.gap);
  return {
    compared: list.reduce((n, r) => n + r.clash.compared, 0),
    count: all.length,
    rows: all.filter((c, i) => all.findIndex((o) => o.slug === c.slug) === i),
  };
}

/**
 * 주별 기록에서 가장 최근 주까지 span주 안의 것만 골라 주마다 세고, 모두 더합니다.
 * @returns {{weeks: object[], total: object, told: object[], models: Map<string, object>, questions: Map<string, object>, from: string, to: string}|null}
 *   told는 덜 와도 낸다고 알려 준 답(최근 주부터), models는 AI마다, questions는 질문마다 센 것.
 *   weeks[].said는 그 주에 AI가 말한 숫자의 묶음별 가운데 값, clash는 AI끼리 식대가 어긋난 횟수와 예식장
 */
export function recentWeeks(records = [], span = 4) {
  const sorted = records.filter((r) => r?.week_start && r.questions).sort((a, b) => a.week_start.localeCompare(b.week_start));
  const last = sorted.at(-1);
  if (!last) return null;
  const since = Date.parse(last.week_start) - (span * 7 - 1) * DAY;
  const picked = sorted.filter((r) => Date.parse(r.week_start) >= since);
  const lists = (r) => Object.values(r.questions);
  const byModel = new Map();
  for (const a of picked.flatMap(lists).flat()) byModel.set(a.model_id, [...(byModel.get(a.model_id) ?? []), a]);
  const byQuestion = Map.groupBy(picked.flatMap((r) => Object.entries(r.questions)), ([slug]) => slug);
  return {
    weeks: picked.map((r) => ({ week_start: r.week_start, said: r.said ?? null, ...tally(lists(r)) })),
    total: tally(picked.flatMap(lists)),
    told: picked.toReversed().flatMap((r) => Object.entries(r.questions).flatMap(([slug, list]) => list.filter((a) => a.status === 'ok' && a.flags?.pay).map((a) => ({ week_start: r.week_start, slug, model_id: a.model_id, quote: a.quote ?? '' })))),
    models: new Map([...byModel].map(([id, list]) => [id, tally([list])])),
    questions: new Map([...byQuestion].map(([slug, rows]) => [slug, tally(rows.map(([, list]) => list))])),
    clash: sumClashes(picked),
    from: picked[0].week_start,
    to: last.week_start,
  };
}

/** 여러 질문에 나온 홀을 slug 기준으로 한데 모읍니다. */
export function hallIndex(questions = []) {
  const index = new Map();
  for (const q of questions) {
    for (const h of q.halls ?? []) {
      const row = index.get(h.slug) ?? { slug: h.slug, name: h.name, mentions: 0, said: [], appearances: [] };
      row.mentions += h.mentions;
      for (const f of h.said ?? []) row.said.push({ ...f, question: q.slug });
      row.appearances.push({
        question: q.slug,
        text: q.text,
        region: q.region,
        week_start: q.week_start,
        mentions: h.mentions,
        models: h.models,
        named_by: h.named_by,
        // 이번 주 답 가운데 이 홀 이름이 나온 답
        answers: q.answers.filter((a) => a.halls.includes(h.slug)).map((a) => ({ model_id: a.model_id, model_name: a.model_name, flags: a.flags, snippets: a.snippets })),
      });
      index.set(h.slug, row);
    }
  }
  return index;
}
