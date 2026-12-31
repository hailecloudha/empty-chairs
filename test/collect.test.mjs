import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collect, latestCompleted, LEAF } from '../src/lib/collect.mjs';
import { GenRankError } from '../src/lib/genrank.mjs';
import { kcaFrom } from '../src/lib/kca.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/question-results.json', import.meta.url), 'utf8'));
const kca = kcaFrom(JSON.parse(readFileSync(new URL('../data/kca/wedding-hall-2026-10.json', import.meta.url), 'utf8')));

const REGIONS = [
  { id: 'r-seoul', slug: 'seoul', level: 'sido', parent_id: null, name_ko: '서울', aliases: ['서울특별시'], leaves: [] },
  { id: 'r-guro', slug: 'seoul-guro', level: 'sigungu', parent_id: 'r-seoul', name_ko: '구로구', aliases: ['구로'], leaves: [{ key: LEAF, published: true, weeks_measured: 5 }] },
  { id: 'r-gwanak', slug: 'seoul-gwanak', level: 'sigungu', parent_id: 'r-seoul', name_ko: '관악구', aliases: ['관악'], leaves: [{ key: 'services-health-dental', published: true, weeks_measured: 5 }] },
  { id: 'r-busan', slug: 'busan', level: 'sido', parent_id: null, name_ko: '부산', aliases: [], leaves: [{ key: LEAF, published: true, weeks_measured: 3 }] },
  { id: 'r-hae', slug: 'busan-haeundae', level: 'sigungu', parent_id: 'r-busan', name_ko: '해운대구', aliases: [], leaves: [{ key: LEAF, published: false, weeks_measured: 1 }] },
];

function resultFor(slug) {
  const r = structuredClone(fixture);
  r.question.slug = slug;
  if (slug.includes('--')) { r.question.text = '웨딩홀 추천해 줘'; r.question.region_id = 'r'; }
  return r;
}

function stubClient(overrides = {}) {
  const calls = [];
  const routes = {
    '/runs': (p) => ({ runs: p.scope === 'regional'
      ? [{ week_start: '2026-12-27', status: 'completed', scope: 'regional' }]
      : [{ week_start: '2027-01-03', status: 'running', scope: 'national' }, { week_start: '2026-12-27', status: 'completed', scope: 'national' }, { week_start: '2026-12-20', status: 'completed', scope: 'national' }] }),
    '/models': () => ({ models: fixture.models }),
    [`/categories/${LEAF}`]: () => ({ category: { key: LEAF, name_ko: '웨딩플래너 및 웨딩홀', questions: 10, regional_questions: 62, brands: 372 } }),
    [`/categories/${LEAF}/questions`]: () => ({ total: 2, questions: [
      { slug: 'wedding-venues-offer-value-money-ko', text: '가성비 좋은 웨딩홀은 어디인가요?', status: 'active', region_id: null },
      { slug: 'old-question', text: '옛 웨딩홀 질문', status: 'retired', region_id: null },
      { slug: 'wedding-hanbok-brands', text: '결혼식 한복 맞추기 좋은 한복 브랜드 어디야?', status: 'active', region_id: null },
    ] }),
    '/regions': () => ({ regions: REGIONS }),
    '/questions/results': (p) => ({ results: p.slugs.split(',').map(resultFor), missing: [], unchanged: [] }),
    ...overrides,
  };
  return {
    calls,
    quota: () => ({ requests: calls.length, dayRemaining: 900 }),
    get: async (path, params = {}, opts = {}) => {
      calls.push({ path, params, opts });
      const single = /^\/questions\/([^/]+)\/results$/.exec(path);
      if (single && routes.single) return { data: await routes.single(single[1], params), fromCache: false, stale: null };
      const route = routes[path];
      if (!route) throw new GenRankError(`stub: ${path} 없음`, { status: 404, code: 'NOT_FOUND' });
      return { data: await route(params), fromCache: false, stale: null };
    },
  };
}

test('가장 최근에 끝난 주를 고른다', () => {
  assert.equal(latestCompleted([{ week_start: '2026-12-20', status: 'completed' }, { week_start: '2027-01-03', status: 'running' }, { week_start: '2026-12-27', status: 'completed' }]), '2026-12-27');
  assert.equal(latestCompleted([{ week_start: '2027-01-03', status: 'running' }]), null);
  assert.equal(latestCompleted(undefined), null);
});

test('전국 질문과 공개된 지역 질문을 모아 한 자료로 만든다', async () => {
  const client = stubClient();
  const { dataset, unchanged } = await collect(client, { kca });
  assert.equal(unchanged, false);
  assert.equal(dataset.week_start, '2026-12-27');
  assert.equal(dataset.regional_week_start, '2026-12-27');
  assert.equal(dataset.category.name_ko, '웨딩플래너 및 웨딩홀');
  assert.equal(dataset.models.length, 6);
  assert.deepEqual(dataset.questions.map((q) => q.slug), ['wedding-venues-offer-value-money-ko'], '끝난 질문과 웨딩홀을 묻지 않는 질문은 뺀다');
  assert.deepEqual(dataset.skipped_questions, ['결혼식 한복 맞추기 좋은 한복 브랜드 어디야?']);
  assert.deepEqual(dataset.regions.map((r) => r.slug), ['seoul-guro', 'busan'], '공개된 웨딩홀 지역만');
  const guro = dataset.regions[0];
  assert.equal(guro.name, '서울 구로구');
  assert.equal(guro.group, 'seoul');
  assert.equal(guro.question.slug, `${LEAF}--seoul-guro`);
  assert.equal(guro.question.region.name, '서울 구로구');
  assert.equal(dataset.regions[1].name, '부산');
  assert.equal(dataset.regions[1].group, 'metro');
  assert.ok(!guro.question.halls.some((h) => h.name === '관악' || h.name === '구로구'), '동네 이름은 홀 목록에서 뺀다');
  assert.equal(dataset.tally.national.answers, 4);
  assert.equal(dataset.tally.regional.answers, 8);
  assert.equal(dataset.tally.all.answers, 12);
  assert.equal(dataset.tally.all.flags.guarantee, 3);
  assert.equal(dataset.fetch.incomplete, false);
  assert.ok(!JSON.stringify(dataset).includes('response_text'));
});

test('주가 바뀌지 않았으면 결과를 다시 받지 않는다', async () => {
  const first = await collect(stubClient(), { kca });
  const client = stubClient();
  const again = await collect(client, { kca, previous: first.dataset });
  assert.equal(again.unchanged, true);
  assert.equal(again.dataset, first.dataset);
  assert.ok(!client.calls.some((c) => c.path.includes('/results')));
  const forced = await collect(stubClient(), { kca, previous: first.dataset, force: true });
  assert.equal(forced.unchanged, false);
});

test('묶음 조회가 안 되면 질문을 하나씩 받는다', async () => {
  const client = stubClient({
    '/questions/results': () => { throw new GenRankError('bad', { status: 400, code: 'VALIDATION_ERROR' }); },
    single: (slug) => resultFor(slug),
  });
  const { dataset } = await collect(client, { kca });
  assert.equal(dataset.questions.length, 1);
  assert.equal(dataset.regions.length, 2);
  assert.ok(client.calls.some((c) => c.path === `/questions/${LEAF}--seoul-guro/results`));
});

test('하루 한도가 끝나면 받은 데까지만 쓰고 빠진 지역을 적는다', async () => {
  let n = 0;
  const client = stubClient({
    '/questions/results': (p) => {
      n += 1;
      if (n >= 2) throw new GenRankError('quota', { status: 429, code: 'QUOTA_EXCEEDED', retryAfter: 3600 });
      return { results: p.slugs.split(',').map(resultFor), missing: [] };
    },
  });
  const { dataset } = await collect(client, { kca });
  assert.equal(dataset.questions.length, 1);
  assert.equal(dataset.regions.length, 0);
  assert.equal(dataset.fetch.incomplete, true);
  assert.deepEqual(dataset.fetch.missing_regions, ['seoul-guro', 'busan']);
  assert.match(dataset.fetch.notes.join(' '), /한도/);
});

test('이번에 못 받은 지역은 지난 자료를 그대로 둔다', async () => {
  const first = await collect(stubClient(), { kca });
  let n = 0;
  const client = stubClient({
    '/runs': () => ({ runs: [{ week_start: '2027-01-03', status: 'completed' }] }),
    '/questions/results': (p) => {
      n += 1;
      if (n >= 2) throw new GenRankError('quota', { status: 429, code: 'QUOTA_EXCEEDED' });
      const res = p.slugs.split(',').map(resultFor);
      for (const r of res) r.week_start = '2027-01-03';
      return { results: res, missing: [] };
    },
  });
  const { dataset } = await collect(client, { kca, previous: first.dataset });
  assert.equal(dataset.week_start, '2027-01-03');
  assert.equal(dataset.questions[0].week_start, '2027-01-03');
  assert.equal(dataset.regions.length, 2, '지난 자료의 지역을 유지');
  assert.equal(dataset.regions[0].question.week_start, '2026-12-27');
  assert.equal(dataset.fetch.incomplete, true);
});
