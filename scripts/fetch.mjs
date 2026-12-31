#!/usr/bin/env node
// GenRank.com API에서 이번 측정 주의 웨딩홀 질문 답을 받아 data/derived/ 에 저장합니다.
//
//   node scripts/fetch.mjs            새 측정 주가 나왔을 때만 다시 받습니다.
//   node scripts/fetch.mjs --force    같은 주라도 다시 계산합니다(저장해 둔 응답이 있으면 그것을 씁니다).
//   node scripts/fetch.mjs --soft     키가 없거나 받지 못해도 오류로 끝내지 않습니다(자동 배포용).
//
// 언제 도는가
//   .github/workflows/deploy.yml 이 매일 오전 6시 23분(cron '23 21 * * *', UTC)에 --soft 로 부릅니다.
//   새 측정 주가 끝났으면 약 73번 조회해 바꾸고, 아니면 두 번만 묻고 저장해 둔 결과를 그대로 씁니다.
//   받은 응답은 ETag와 함께 .cache/genrank/ 에 남겨, 같은 것을 다시 받지 않습니다.
//
// 키는 환경 변수 GENRANK_API_KEY 에서만 읽습니다. 파일, 화면, 기록 어디에도 쓰지 않습니다.
//
// 저장하는 것
//   data/derived/latest.json          사이트가 쓰는 자료(답에 나온 말의 깃발, 90자 이내 문장, 예식장마다 말한 숫자, 이름이 많이 나온 곳과 횟수)
//   data/derived/weeks/{측정 주}.json  지난 주와 견주려고 남기는 깃발과, 지역 묶음마다 AI가 말한 숫자의 가운데 값
//   .cache/genrank/                   API 응답 원문. 저장소에 올리지 않습니다(.gitignore).

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect, LEAF, SCHEMA } from '../src/lib/collect.mjs';
import { groupLookup, weekRecord } from '../src/lib/derive.mjs';
import { createClient } from '../src/lib/genrank.mjs';
import { kcaFrom } from '../src/lib/kca.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const force = args.includes('--force');
const soft = args.includes('--soft');
const inActions = Boolean(process.env.GITHUB_ACTIONS);

const readJson = async (rel) => JSON.parse(await readFile(path.join(root, rel), 'utf8'));
const say = (line) => console.log(line);
// 자동 배포 기록에서 눈에 띄도록 경고 줄을 따로 냅니다.
const warn = (line) => console.log(inActions ? `::warning::${line}` : `주의: ${line}`);

const HINTS = {
  NO_KEY: 'GENRANK_API_KEY 환경 변수가 비어 있습니다. https://www.genrank.com/api-key 에서 받은 키를 환경 변수에 넣은 뒤 다시 실행하세요. 키를 파일에 적지 마세요.',
  UNAUTHORIZED: '키가 맞지 않습니다. 키를 다시 발급받았다면 환경 변수(또는 저장소 Secret)를 새 키로 바꾸세요.',
  QUOTA_EXCEEDED: '오늘(또는 이번 달) API 한도를 다 썼습니다. 받은 데까지는 .cache/genrank 에 남아 있어 다음 실행에서 이어 받습니다.',
  RATE_LIMITED: '분당 한도에 걸렸습니다. 1분쯤 뒤에 다시 실행하세요.',
  NETWORK: 'GenRank.com에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요.',
  TIMEOUT: 'GenRank.com 응답이 늦습니다. 잠시 뒤 다시 실행하세요.',
  NO_WEEK: 'GenRank.com에 끝난 측정 주가 아직 없습니다. 다음 측정이 끝난 뒤 다시 실행하세요.',
};

function hintFor(err) {
  if (err?.status === 401 || err?.status === 403) return HINTS.UNAUTHORIZED;
  return HINTS[err?.code] ?? '';
}

async function main() {
  const kca = kcaFrom(await readJson('data/kca/wedding-hall-2026-10.json'));
  const latestPath = 'data/derived/latest.json';
  let previous = existsSync(path.join(root, latestPath)) ? await readJson(latestPath) : null;
  if (previous?.demo || previous?.schema !== SCHEMA) previous = null;

  const client = createClient({ cacheDir: path.join(root, '.cache', 'genrank'), log: say });
  if (!client.hasKey()) {
    if (soft) {
      warn(`${HINTS.NO_KEY} 지금은 ${previous ? `저장해 둔 자료(측정 주 ${previous.week_start})로` : '저장해 둔 자료가 없어 자료 없는 화면으로'} 사이트를 만듭니다.`);
      return;
    }
    throw Object.assign(new Error(HINTS.NO_KEY), { code: 'NO_KEY', shown: true });
  }

  const { dataset, unchanged } = await collect(client, { kca, previous, force, leaf: LEAF, log: say });
  const quota = client.quota();
  const left = quota.dayRemaining == null ? '' : ` 오늘 남은 한도 ${quota.dayRemaining}회.`;

  if (unchanged) {
    say(`바뀐 것이 없습니다. 요청 ${quota.requests}번.${left}`);
    return;
  }

  await mkdir(path.join(root, 'data/derived/weeks'), { recursive: true });
  await writeFile(path.join(root, latestPath), `${JSON.stringify(dataset, null, 1)}\n`);

  // 이번에 새로 받은 질문만 주별 기록에 남깁니다(지난 주 것을 그대로 가져온 것은 뺍니다).
  const fresh = [
    ...dataset.questions.filter((q) => !q.carried),
    ...dataset.regions.filter((r) => !r.carried).map((r) => r.question),
  ];
  if (fresh.length) {
    const record = weekRecord(fresh, groupLookup(dataset.regions));
    record.week_start = dataset.week_start;
    record.saved_at = dataset.generated_at;
    await writeFile(path.join(root, `data/derived/weeks/${dataset.week_start}.json`), `${JSON.stringify(record)}\n`);
  }

  const t = dataset.tally.all;
  say([
    `저장했습니다: ${latestPath}`,
    `  측정 주 ${dataset.week_start} (지역 ${dataset.regional_week_start}), 측정 방식 ${dataset.methodology_version ?? '표기 없음'}`,
    `  전국 질문 ${dataset.questions.length}개, 지역 ${dataset.regions.length}곳`,
    `  글이 있는 AI 답 ${t.answers}편 가운데 보증인원을 말한 답 ${t.flags.guarantee}편`,
    `  요청 ${quota.requests}번.${left}`,
  ].join('\n'));
  if (dataset.skipped_questions.length) say(`  예식장을 묻지 않아 뺀 질문 ${dataset.skipped_questions.length}개: ${dataset.skipped_questions.join(' / ')}`);
  for (const note of dataset.fetch.notes) warn(note);
  if (dataset.fetch.incomplete) warn('이번 주 자료를 다 받지 못했습니다. 못 받은 곳은 지난 주 자료를 보여 주고, 다음 실행에서 이어 받습니다.');
}

main().catch((err) => {
  const hint = hintFor(err);
  const text = err?.shown ? err.message : `자료를 받지 못했습니다: ${err?.message ?? err}${hint ? `\n${hint}` : ''}`;
  if (soft) {
    warn(text.replace(/\n/g, ' '));
    say('저장해 둔 자료를 그대로 두고 끝냅니다.');
    return;
  }
  console.error(text);
  if (process.env.DEBUG) console.error(err?.stack);
  process.exitCode = 1;
});
