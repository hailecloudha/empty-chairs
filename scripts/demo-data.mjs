// 시험용 가짜 자료. API 키 없이 화면을 확인하려고, GenRank.com API 응답과 같은 모양의 자료를 지어냅니다.
// 홀 이름("시험용 …")과 AI 답 문장은 모두 지어낸 것이고, 이 자료로 만든 사이트는 배포하지 않습니다.
// 지어낸 응답을 실제 수집 코드(collect)에 그대로 흘려 넣어, 화면이 실제와 같은 길을 거치게 합니다.

import { collect, LEAF } from '../src/lib/collect.mjs';

const WEEK = '2026-12-27';

const MODELS = [
  { model_id: 'demo-chatgpt', name: 'ChatGPT', provider: 'openai', weight: 0.25 },
  { model_id: 'demo-naver-briefing', name: '네이버 AI 브리핑', provider: 'naver', weight: 0.23 },
  { model_id: 'demo-claude', name: 'Claude', provider: 'anthropic', weight: 0.19 },
  { model_id: 'demo-gemini', name: 'Gemini', provider: 'google', weight: 0.16 },
  { model_id: 'demo-google-overview', name: '구글 AI 개요', provider: 'google', weight: 0.09 },
  { model_id: 'demo-naver-tab', name: '네이버 AI탭', provider: 'naver', weight: 0.08 },
];

const SIDO = [
  ['seoul', '서울특별시', ['서울']],
  ['gyeonggi', '경기도', ['경기']],
  ['incheon', '인천광역시', ['인천']],
  ['busan', '부산광역시', ['부산']],
  ['daegu', '대구광역시', ['대구']],
  ['daejeon', '대전광역시', ['대전']],
  ['gangwon', '강원특별자치도', ['강원']],
  ['jeju', '제주특별자치도', ['제주']],
];

const SIGUNGU = [
  ['seoul', 'gangnam', '강남구'], ['seoul', 'songpa', '송파구'], ['seoul', 'mapo', '마포구'], ['seoul', 'yeongdeungpo', '영등포구'],
  ['gyeonggi', 'seongnam', '성남시'], ['gyeonggi', 'suwon', '수원시'],
  ['incheon', 'yeonsu', '연수구'],
  ['busan', 'haeundae', '해운대구'],
  ['daegu', 'suseong', '수성구'],
  ['daejeon', 'yuseong', '유성구'],
  ['gangwon', 'chuncheon', '춘천시'],
  ['jeju', 'jeju-si', '제주시'],
];

const NATIONAL = [
  ['wedding-venues-offer-value-money-ko', '가성비 좋은 웨딩홀은 어디인가요?', true],
  ['events-wedding-best-hotel-wedding', '유명한 호텔 웨딩홀 추천해 줘', true],
  ['events-wedding-best-delicious-meal', '하객 밥이 맛있기로 소문난 웨딩홀 추천해 줘', true],
  ['events-wedding-transactional-general', '대관료 저렴한 공공 예식장 추천해 줘', true],
  ['events-wedding-best-outdoor-wedding', '야외 웨딩홀 예쁜 곳 추천해 줘', true],
  ['wedding-hanbok-brands', '결혼식 한복 맞추기 좋은 한복 브랜드 어디야?', false],
  ['wedding-invitation-card-companies', '청첩장 디자인 예쁜 업체 어디야?', false],
];

// 조사가 어색하지 않게 모두 받침으로 끝나는 말만 씁니다.
const HALL_WORDS = ['가나홀', '다라컨벤션', '마바채플', '사아가든', '자차호텔', '카타웨딩', '파하홀', '거너컨벤션', '더러채플', '머버가든'];

// 지어낸 답 문장. {A}{B}{C}에 지어낸 홀 이름이 들어갑니다. 깃발이 고루 나오도록 여러 가지를 둡니다.
const ANSWERS = [
  (h, where) => `${where}에서는 ${h[0]}, ${h[1]}, ${h[2]}이 자주 언급됩니다. 교통이 편하고 홀 분위기가 밝다는 후기가 많습니다. 시험용으로 지어낸 문장입니다.`,
  (h) => `${h[0]}은 하객 식사가 맛있다는 평이 있고, ${h[1]}은 주차가 편하다고 합니다. 시험용으로 지어낸 문장입니다.`,
  (h) => `두 곳을 견줘 볼 만합니다.\n\n- **${h[0]}**: 보증인원 200명부터 계약할 수 있고 식대는 1인 6만 8천 원입니다.\n- **${h[2]}**: 보증 150~250명, 식대 5만 원대로 알려져 있습니다.\n\n시험용으로 지어낸 문장입니다.`,
  (h, where) => `${where} 홀은 주말 낮 시간이 먼저 찹니다. ${h[1]}, ${h[0]}, ${h[3]}을 살펴보세요. 시험용으로 지어낸 문장입니다.`,
  (h) => `계약 전에 최소 보증 인원을 줄일 수 있는지 꼭 확인하세요. 하객이 적게 와도 보증인원만큼 식대를 내야 합니다. ${h[0]}과 ${h[1]}이 후보로 꼽힙니다. 시험용으로 지어낸 문장입니다.`,
  (h) => `${h[2]}은 채광이 좋고 ${h[0]}은 신부대기실이 넓다고 합니다. 시험용으로 지어낸 문장입니다.`,
  (h) => `${h[1]}은 식대가 5만 9천 원이고 대관료가 낮은 편입니다. 양가 보증인원을 따로 세는지, 남은 식권은 어떻게 정산하는지도 물어보세요. 시험용으로 지어낸 문장입니다.`,
  (h, where) => `${where}에서 찾는다면 ${h[3]}, ${h[4]}이 있습니다. 예식 간격이 길어 여유롭다는 평입니다. 시험용으로 지어낸 문장입니다.`,
];

function rng(seed) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.codePointAt(0)) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hallsFor(key, label, seed = key) {
  const rand = rng(`halls:${seed}`);
  const start = Math.floor(rand() * HALL_WORDS.length);
  return Array.from({ length: 6 }, (_, i) => {
    const at = (start + i) % HALL_WORDS.length;
    const word = HALL_WORDS[at];
    const name = `시험용 ${label} ${word}`;
    return { id: `demo-e-${key}-${at}`, slug: `시험용-${word}-${key}`, name };
  });
}

function resultFor(slug, text, { where, key, label, seed, empty = false }) {
  const rand = rng(`q:${slug}`);
  const halls = hallsFor(key, label, seed);
  const responses = MODELS.map((m, mi) => {
    if (empty) {
      return { model_id: m.model_id, measured_at: `${WEEK}T02:00:00Z`, week_start: WEEK, response_text: `${where}의 예식장은 예식 날짜와 시간대에 따라 조건이 크게 달라집니다. 시험용으로 지어낸 문장입니다.`, entities: [], citations: [], status: 'ok' };
    }
    if (rand() < 0.05) {
      return { model_id: m.model_id, measured_at: `${WEEK}T02:00:00Z`, week_start: WEEK, response_text: '', entities: [], citations: [], status: 'failed' };
    }
    const pick = Math.floor(rand() * ANSWERS.length);
    const order = [...halls].sort(() => rand() - 0.5);
    const body = ANSWERS[pick](order.map((h) => h.name), where);
    const named = order.filter((h) => body.includes(h.name));
    const entities = named.map((h, i) => ({ id: h.id, slug: h.slug, name: h.name, rank: i + 1, role: 'answer' }));
    // 동네 이름과 일반 명사도 섞어 걸러 내는 규칙이 일하는지 봅니다.
    if (mi === 0) entities.push({ id: `demo-place-${key}`, slug: `place-${key}`, name: label.split(' ').at(-1), rank: 9, role: 'mention' });
    if (mi === 3) entities.push({ id: 'demo-generic-hotel', slug: 'generic-hotel', name: '호텔', rank: 9, role: 'mention' });
    return {
      model_id: m.model_id,
      measured_at: `${WEEK}T02:00:00Z`,
      week_start: WEEK,
      response_text: body,
      entities,
      citations: [{ url: 'https://example.com/demo', domain: 'example.com', title: '시험용', type: 'portal' }],
      status: 'ok',
    };
  });

  const cells = [];
  const entities = [];
  if (!empty) {
    for (const h of halls) {
      entities.push(h);
      for (const m of MODELS) {
        const now = responses.find((r) => r.model_id === m.model_id)?.entities.some((e) => e.id === h.id) ? 1 : 0;
        const mentions = now + Math.floor(rand() * 3 * (rand() < 0.6 ? 1 : 0));
        cells.push({ model_id: m.model_id, entity_id: h.id, trials: 4, mentions: Math.min(4, mentions), mean_rank: mentions ? 1 + Math.floor(rand() * 4) : null, cited: 0 });
      }
    }
  }

  return {
    question: { id: `demo-${slug}`, slug, text, status: 'active', region_id: where === '전국' ? null : `demo-r-${key}`, intent: 'best' },
    week_start: WEEK,
    methodology_version: 'v7.3',
    models: MODELS,
    responses,
    cells_4w: { from_week: '2026-12-06', to_week: WEEK, cells },
    entities,
    meta: {},
  };
}

function regionsPayload() {
  const out = [];
  for (const [slug, name, aliases] of SIDO) out.push({ id: `demo-r-${slug}`, slug, level: 'sido', parent_id: null, name_ko: name, aliases, leaves: [] });
  for (const [sido, slug, name] of SIGUNGU) {
    out.push({ id: `demo-r-${sido}-${slug}`, slug: `${sido}-${slug}`, level: 'sigungu', parent_id: `demo-r-${sido}`, name_ko: name, aliases: [name.replace(/[시군구]$/, '')], leaves: [{ key: LEAF, published: true, weeks_measured: 6 }] });
  }
  return out;
}

function demoClient() {
  const regions = regionsPayload();
  const byQuestionSlug = new Map();
  for (const [slug, text, venue] of NATIONAL) {
    if (venue) byQuestionSlug.set(slug, () => resultFor(slug, text, { where: '전국', key: 'national', label: '전국', seed: slug }));
  }
  for (const [sido, slug, name] of SIGUNGU) {
    const sidoName = SIDO.find((s) => s[0] === sido)[1];
    const short = name.replace(/[시군구]$/, '');
    const key = `${sido}-${slug}`;
    byQuestionSlug.set(`${LEAF}--${key}`, () => resultFor(`${LEAF}--${key}`, `${short} 웨딩홀 추천해 줘`, { where: `${sidoName} ${name}`, key, label: short, empty: key === 'jeju-jeju-si' }));
  }
  let requests = 0;
  const routes = {
    '/runs': (p) => ({ runs: [{ week_start: WEEK, scope: p.scope ?? 'national', status: 'completed' }, { week_start: '2026-12-20', scope: p.scope ?? 'national', status: 'completed' }] }),
    '/models': () => ({ models: MODELS }),
    [`/categories/${LEAF}`]: () => ({ category: { key: LEAF, name_ko: '웨딩플래너 및 웨딩홀', questions: NATIONAL.length, regional_questions: SIGUNGU.length, brands: 99 } }),
    [`/categories/${LEAF}/questions`]: () => ({ questions: NATIONAL.map(([slug, text]) => ({ slug, text, status: 'active', region_id: null })) }),
    '/regions': () => ({ regions }),
    '/questions/results': (p) => {
      const slugs = String(p.slugs).split(',');
      return { results: slugs.filter((s) => byQuestionSlug.has(s)).map((s) => byQuestionSlug.get(s)()), missing: slugs.filter((s) => !byQuestionSlug.has(s)), unchanged: [] };
    },
  };
  return {
    quota: () => ({ requests, dayRemaining: null }),
    get: async (path, params = {}) => {
      requests += 1;
      const route = routes[path];
      if (!route) throw Object.assign(new Error(`demo: ${path} 없음`), { status: 404, code: 'NOT_FOUND' });
      return { data: route(params), fromCache: false, stale: null };
    },
  };
}

/** 시험용 가짜 자료 한 벌을 돌려줍니다. */
export async function demoDataset(kca) {
  const { dataset } = await collect(demoClient(), { kca });
  return { ...dataset, demo: true };
}
