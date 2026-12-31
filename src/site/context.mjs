// 페이지를 만들 때 함께 넘기는 값(ctx)을 한곳에서 만듭니다. 빌드와 시험이 같이 씁니다.

import { hallIndex, recentWeeks, TOP_HALLS, weekRecord } from '../lib/derive.mjs';
import { LEAF } from '../lib/collect.mjs';
import { mergeSaid } from '../lib/said.mjs';
import { pickHalls } from './pages.mjs';

// 한 페이지에 싣는 이름 수와 홀 페이지 수의 한도.
// GenRank.com 지수의 상당 부분을 다시 싣지 않으려고 이름이 많이 나온 순서로 일부만 쓰고,
// AI가 보증인원이나 식대를 숫자로 말한 곳은 순서가 뒤여도 saidExtra곳까지 더 싣습니다.
export const LIMITS = Object.freeze({ listPerRegion: TOP_HALLS, listPerQuestion: TOP_HALLS, saidExtra: 4, pagesPerRegion: 3, pagesPerQuestion: 5 });

// GenRank.com API는 AI 이름을 영어로 줍니다. 화면에서는 한국에서 부르는 이름으로 적습니다.
const KOREAN_NAMES = {
  'serpapi/naver-ai-overview': '네이버 AI 브리핑',
  'serpapi/naver-ai-mode': '네이버 AI탭',
  'serpapi/google-ai-overview': '구글 AI 개요',
};
const koreanName = (id, name) => KOREAN_NAMES[id] ?? name ?? id;
const renamed = (q) => ({ ...q, answers: (q.answers ?? []).map((a) => ({ ...a, model_name: koreanName(a.model_id, a.model_name) })) });

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** 폴더 이름과 주소 조각으로 써도 안전한 이름인지 봅니다. */
export function isSafeSegment(s) {
  const v = String(s ?? '');
  return v.length > 0 && v.length <= 100
    && /^[\p{L}\p{N}][\p{L}\p{N}\p{M}\-_.~]*$/u.test(v)
    && !v.endsWith('.') && !v.includes('..') && !WINDOWS_RESERVED.test(v);
}

/**
 * @param {{kca: object, press: object, data: object|null, site?: object, demo?: boolean, assets?: object, weeks?: object[], film?: object|null, now?: number}} args
 *   weeks는 주별 기록(data/derived/weeks/). 이번 주 기록이 없으면 data에서 만들어 씁니다.
 *   film은 시연 영상의 길이와 장면 목록(media/demo-video.json). 없으면 영상 화면을 만들지 않습니다.
 */
export function makeContext({ kca, press, data, site = {}, demo = false, assets, weeks = [], film = null, now = Date.now() }) {
  const base = site.base ?? '/';
  const clean = data ? {
    ...data,
    models: (data.models ?? []).map((m) => ({ ...m, name: koreanName(m.model_id, m.name) })),
    questions: (data.questions ?? []).filter((q) => isSafeSegment(q.slug)).map(renamed),
    regions: (data.regions ?? []).filter((r) => isSafeSegment(r.slug) && r.question).map((r) => ({ ...r, question: renamed(r.question) })),
  } : null;

  const index = clean ? hallIndex([...clean.questions, ...clean.regions.map((r) => r.question)]) : new Map();
  const halls = clean ? pickHalls(clean, index, LIMITS).filter((h) => isSafeSegment(h.slug)) : [];
  const names = new Map((clean?.models ?? []).map((m) => [m.model_id, m.name]));
  const asked = clean ? [...clean.questions, ...clean.regions.map((r) => r.question)] : [];
  const records = weeks.some((w) => w.week_start === clean?.week_start) ? weeks : [...weeks, { ...weekRecord(asked), week_start: clean?.week_start }];

  // 이름이 같은 홀이 둘 이상이면(전국 질문과 지역 질문에 따로 잡힌 경우 등) 제목에 지역 이름을 붙여 구분합니다.
  const nameCount = new Map();
  for (const h of halls) nameCount.set(h.name, (nameCount.get(h.name) ?? 0) + 1);
  const hallLabels = new Map();
  const used = new Set();
  for (const h of halls) {
    let label = h.name;
    if (nameCount.get(h.name) > 1) {
      const where = h.appearances.find((a) => a.region)?.region?.name;
      label = `${h.name}(${where ?? '전국 질문'})`;
    }
    for (let n = 2; used.has(label); n += 1) label = `${h.name}(${n})`;
    used.add(label);
    hallLabels.set(h.slug, label);
  }
  const generated = clean?.generated_at ? Date.parse(clean.generated_at) : NaN;

  return {
    site: { base: base.endsWith('/') ? base : `${base}/`, url: String(site.url ?? 'http://localhost:4173').replace(/\/+$/, ''), repo: site.repo ?? '' },
    leaf: clean?.leaf ?? LEAF,
    kca,
    press,
    data: clean,
    demo,
    film,
    assets: assets ?? { css: 'assets/styles.css', app: 'assets/app.js', room: 'assets/room.js', fontDisplay: 'assets/fonts/jua.woff2', fontBody: 'assets/fonts/nsr-r.woff2' },
    limits: LIMITS,
    halls,
    // AI가 보증인원을 숫자로 말한 예식장마다 그 숫자 하나씩. 하객 수와 견주는 데 씁니다.
    guarantees: [...index.values()].map((h) => mergeSaid(h.said)).filter((m) => m?.g && !m.wide).map((m) => m.g).sort((a, b) => a - b),
    saidHalls: [...index.values()].filter((h) => h.said?.length),
    hallPages: new Set(halls.map((h) => h.slug)),
    hallLabels,
    // 최근 4주의 집계. 자료가 없으면 null
    recent: clean ? recentWeeks(records) : null,
    modelName: (id) => names.get(id) ?? id,
    staleDays: Number.isFinite(generated) ? Math.floor((now - generated) / 86_400_000) : null,
  };
}
