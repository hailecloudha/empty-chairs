#!/usr/bin/env node
// 지난 측정 주의 답을 받아 주별 기록(data/derived/weeks/)을 채웁니다. 처음 시작할 때 한 번만 돌리면 됩니다.
// 그 뒤로는 fetch.mjs가 매주 한 주씩 쌓습니다.
//
//   node scripts/backfill.mjs              최근 4주 가운데 기록이 없는 주
//   node scripts/backfill.mjs --weeks 6    최근 6주 가운데 기록이 없는 주
//   node scripts/backfill.mjs --force      기록이 있어도 다시 계산(저장해 둔 응답을 씁니다)
//
// 지난 주의 답은 묶음 조회(/questions/results)로 받을 수 없어 질문마다 한 번씩 묻습니다. 한 주에 70건쯤 듭니다.
// 남기는 것은 답마다 무슨 말을 했는지와, 지역 묶음마다 AI가 말한 숫자의 가운데 값입니다. 답 글은 저장하지 않고, 예식장 이름은 AI끼리 식대가 어긋난 곳만 남깁니다.
// 키는 환경 변수 GENRANK_API_KEY 에서만 읽습니다.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAF } from '../src/lib/collect.mjs';
import { deriveQuestion, groupLookup, placeNamesFrom, tally, weekRecord } from '../src/lib/derive.mjs';
import { createClient } from '../src/lib/genrank.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const at = args.indexOf('--weeks');
const span = Math.min(26, Math.max(1, Number(args[at + 1]) || 4));
const force = args.includes('--force');

async function main() {
  const latest = JSON.parse(await readFile(path.join(root, 'data/derived/latest.json'), 'utf8'));
  if (latest.demo) throw new Error('data/derived/latest.json 이 시험용 가짜 자료입니다. 먼저 npm run fetch로 실제 자료를 받으세요.');
  const slugs = [...latest.questions.map((q) => q.slug), ...latest.regions.map((r) => `${LEAF}--${r.slug}`)];
  const client = createClient({ cacheDir: path.join(root, '.cache', 'genrank'), log: console.log });
  const { runs } = (await client.get('/runs', { weeks: span })).data;
  const weeks = [...new Set(runs.filter((r) => r.status === 'completed').map((r) => r.week_start))].sort().slice(-span);
  const { regions } = (await client.get('/regions', {}, { scope: latest.regional_week_start, immutable: true })).data;
  const placeNames = placeNamesFrom(regions);
  await mkdir(path.join(root, 'data/derived/weeks'), { recursive: true });

  for (const week of weeks) {
    const file = path.join(root, `data/derived/weeks/${week}.json`);
    if (week >= latest.week_start || (existsSync(file) && !force)) continue;
    const questions = [];
    let missing = 0;
    for (const slug of slugs) {
      try {
        const { data } = await client.get(`/questions/${slug}/results`, { week }, { scope: week, immutable: true });
        if (data?.week_start === week) questions.push(deriveQuestion(data, { placeNames }));
        else missing += 1;
      } catch (err) {
        if (err.status !== 404) throw err;
        missing += 1;
      }
    }
    if (!questions.length) {
      console.log(`${week}: 답이 없습니다.`);
      continue;
    }
    const t = tally(questions.map((q) => q.answers));
    await writeFile(file, `${JSON.stringify({ ...weekRecord(questions, groupLookup(latest.regions)), week_start: week, saved_at: new Date().toISOString() })}\n`);
    console.log(`${week}: 질문 ${questions.length}개(없는 질문 ${missing}개), 답 ${t.answers}편, 보증인원 ${t.flags.guarantee}편, 덜 와도 낸다 ${t.flags.pay}편, 조정 ${t.flags.adjust}편, 양가 합산 ${t.flags.sides}편, 남은 식권 ${t.flags.tickets}편`);
  }
  const q = client.quota();
  console.log(`요청 ${q.requests}번.${q.dayRemaining == null ? '' : ` 오늘 남은 한도 ${q.dayRemaining}건.`}`);
}

main().catch((err) => {
  console.error(`지난 주 자료를 받지 못했습니다: ${err.message}`);
  process.exitCode = 1;
});
