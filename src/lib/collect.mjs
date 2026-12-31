// 한 주치 자료를 GenRank.com API에서 모아 사이트용 자료 하나로 만듭니다.
//
// 쓰는 경로
//   GET /runs                               가장 최근에 끝난 측정 주(전국·지역)
//   GET /models                             AI 여섯 곳의 이름
//   GET /categories/{key}                   분류 이름
//   GET /categories/{key}/questions         전국 질문 목록
//   GET /regions                            지역 목록과 지역별로 공개된 분류
//   GET /questions/results?slugs=…          질문별 AI 답 원문·이름 불린 곳·4주 집계(한 번에 여러 질문)
//   GET /questions/{slug}/results           위 묶음 조회가 안 될 때 하나씩
//
// 지역 질문의 주소는 문서대로 {분류 key}--{지역 slug} 입니다.

import { deriveQuestion, isVenueQuestion, onlyShown, placeNamesFrom, tally } from './derive.mjs';
import { groupOf } from './kca.mjs';

export const LEAF = 'services-events-wedding';
// 저장하는 자료의 모양이 바뀌면 올립니다. 모양이 다른 지난 자료는 이어 쓰지 않습니다.
export const SCHEMA = 2;

export function latestCompleted(runs) {
  const weeks = (runs ?? []).filter((r) => r?.status === 'completed' && r.week_start).map((r) => r.week_start).sort();
  return weeks.at(-1) ?? null;
}

function chunksOf(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function regionMeta(regions, leaf, kca) {
  const byId = new Map(regions.map((r) => [r.id, r]));
  const fullName = (r) => {
    const names = [];
    const seen = new Set();
    for (let cur = r; cur && !seen.has(cur.id); cur = byId.get(cur.parent_id)) {
      seen.add(cur.id);
      names.unshift(cur.name_ko);
    }
    return names.join(' ');
  };
  return regions
    .filter((r) => (r.leaves ?? []).some((l) => l.key === leaf && l.published))
    .map((r) => {
      const name = fullName(r);
      const parent = byId.get(r.parent_id);
      return {
        slug: r.slug,
        name,
        short_name: r.name_ko,
        parent: parent ? { slug: parent.slug, name: parent.name_ko } : null,
        group: groupOf(name, kca),
      };
    });
}

/**
 * @param {{get: Function, quota: Function}} client  createClient()가 준 것
 * @param {{kca: object, previous?: object|null, force?: boolean, leaf?: string, log?: Function, chunkSize?: number}} options
 * @returns {Promise<{dataset: object, unchanged: boolean}>}
 */
export async function collect(client, { kca, previous = null, force = false, leaf = LEAF, log = () => {}, chunkSize = 25 } = {}) {
  const notes = [];
  const stale = [];
  const seen = (res, what) => {
    if (res.stale) stale.push({ what, computed_at: res.stale });
    return res.data;
  };

  const natRuns = seen(await client.get('/runs', { weeks: 4 }), '/runs').runs;
  const regRuns = seen(await client.get('/runs', { weeks: 4, scope: 'regional' }), '/runs regional').runs;
  const week = latestCompleted(natRuns);
  if (!week) throw Object.assign(new Error('GenRank.com에 끝난 측정 주가 아직 없습니다.'), { code: 'NO_WEEK' });
  const regionalWeek = latestCompleted(regRuns) ?? week;

  if (previous && !force && !previous.fetch?.incomplete
    && previous.week_start === week && previous.regional_week_start === regionalWeek) {
    log(`새 측정 주가 없습니다(${week}). 저장해 둔 자료를 씁니다.`);
    return { dataset: previous, unchanged: true };
  }

  const weekly = { scope: week, immutable: true };
  const models = seen(await client.get('/models', {}, weekly), '/models').models ?? [];
  const category = seen(await client.get(`/categories/${leaf}`, {}, weekly), 'category').category ?? {};
  const listed = seen(await client.get(`/categories/${leaf}/questions`, { limit: 200 }, weekly), 'questions').questions ?? [];
  const regionsRaw = seen(await client.get('/regions', {}, { scope: regionalWeek, immutable: true }), '/regions').regions ?? [];

  const placeNames = placeNamesFrom(regionsRaw);
  const nationalSlugs = listed.filter((q) => q.status === 'active' && !q.region_id && isVenueQuestion(q.text)).map((q) => q.slug);
  const skipped = listed.filter((q) => q.status === 'active' && !q.region_id && !isVenueQuestion(q.text)).map((q) => q.text);
  const regions = regionMeta(regionsRaw, leaf, kca);
  const regionSlug = (r) => `${leaf}--${r.slug}`;

  let quotaHit = false;
  let failed = false;

  async function fetchOne(slug, scope, into) {
    const res = await client.get(`/questions/${slug}/results`, {}, { scope, immutable: true });
    const data = seen(res, slug);
    if (data?.question?.slug) into.set(data.question.slug, data);
  }

  async function fetchResults(slugs, scope) {
    const into = new Map();
    for (const chunk of chunksOf(slugs, chunkSize)) {
      if (quotaHit) break;
      let singles = [];
      try {
        const data = seen(await client.get('/questions/results', { slugs: chunk.join(',') }, { scope, immutable: true }), 'results');
        for (const item of data?.results ?? []) {
          const r = item?.result ?? item;
          if (r?.question?.slug && Array.isArray(r.responses)) into.set(r.question.slug, r);
        }
        if (data?.missing?.length) notes.push(`GenRank.com에 없는 질문: ${data.missing.join(', ')}`);
        singles = chunk.filter((s) => !into.has(s) && !(data?.missing ?? []).includes(s));
      } catch (err) {
        if (err.code === 'QUOTA_EXCEEDED') {
          quotaHit = true;
          notes.push('GenRank.com API 하루 한도에 닿아 일부 질문을 받지 못했습니다. 다음 실행에서 이어 받습니다.');
          break;
        }
        if ([400, 403, 404].includes(err.status)) {
          singles = chunk;
        } else {
          failed = true;
          notes.push(`질문 ${chunk.length}개를 받지 못했습니다(${err.code}).`);
          continue;
        }
      }
      for (const slug of singles) {
        try {
          await fetchOne(slug, scope, into);
        } catch (err) {
          if (err.code === 'QUOTA_EXCEEDED') {
            quotaHit = true;
            notes.push('GenRank.com API 하루 한도에 닿아 일부 질문을 받지 못했습니다. 다음 실행에서 이어 받습니다.');
            break;
          }
          if (err.status !== 404) failed = true;
          notes.push(`질문 ${slug}을(를) 받지 못했습니다(${err.code}).`);
        }
      }
    }
    return into;
  }

  log(`전국 질문 ${nationalSlugs.length}개, 지역 ${regions.length}곳을 받습니다 (측정 주 ${week}).`);
  const natRaw = await fetchResults(nationalSlugs, week);
  const regRaw = await fetchResults(regions.map(regionSlug), regionalWeek);

  const prevQuestions = new Map((previous?.questions ?? []).map((q) => [q.slug, q]));
  const questions = [];
  for (const slug of nationalSlugs) {
    const raw = natRaw.get(slug);
    if (raw) questions.push(deriveQuestion(raw, { placeNames }));
    else if (prevQuestions.has(slug)) questions.push({ ...prevQuestions.get(slug), carried: true });
  }

  const prevRegions = new Map((previous?.regions ?? []).map((r) => [r.slug, r]));
  const outRegions = [];
  const missingRegions = [];
  for (const r of regions) {
    const raw = regRaw.get(regionSlug(r));
    if (raw) outRegions.push({ ...r, question: deriveQuestion(raw, { placeNames, region: { slug: r.slug, name: r.name } }) });
    else if (prevRegions.has(r.slug)) outRegions.push({ ...prevRegions.get(r.slug), carried: true });
    else missingRegions.push(r.slug);
  }

  const kept = onlyShown([...questions, ...outRegions.map((r) => r.question)]);
  const keptQuestions = kept.slice(0, questions.length);
  const keptRegions = outRegions.map((r, i) => ({ ...r, question: kept[questions.length + i] }));
  const answersOf = (list) => list.map((q) => q.answers);
  const dataset = {
    schema: SCHEMA,
    generated_at: new Date().toISOString(),
    leaf,
    week_start: week,
    regional_week_start: regionalWeek,
    methodology_version: [...natRaw.values()][0]?.methodology_version ?? previous?.methodology_version ?? null,
    category: {
      key: category.key ?? leaf,
      name_ko: category.name_ko ?? null,
    },
    skipped_questions: skipped,
    models: models.map((m) => ({ model_id: m.model_id, name: m.name })),
    questions: keptQuestions,
    regions: keptRegions,
    tally: {
      national: tally(answersOf(keptQuestions)),
      regional: tally(answersOf(keptRegions.map((r) => r.question))),
      all: tally(answersOf(kept)),
    },
    fetch: {
      stale,
      notes: [...new Set(notes)],
      missing_regions: missingRegions,
      incomplete: Boolean(quotaHit || failed || missingRegions.length || questions.length < nationalSlugs.length),
    },
  };
  return { dataset, unchanged: false };
}
