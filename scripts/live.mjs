#!/usr/bin/env node
// 배포한 사이트를 밖에서 여는 사람처럼, 사이트맵에 적힌 주소를 하나도 빼지 않고 열어 봅니다.
// 200으로 답하는지, 제목·설명·공유용 그림이 페이지마다 다른지, 대표 주소와 출처가 맞는지 봅니다.
//
//   node scripts/live.mjs --url https://hailecloudha.github.io/empty-chairs/
//
// GitHub Actions가 배포를 마칠 때마다 돌립니다(.github/workflows/deploy.yml). 어긋난 것이 있으면 실패로 끝납니다.

import { addressesIn, siteProblems } from '../src/lib/live.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--url');
const base = `${(at >= 0 && args[at + 1]) || 'http://localhost:4173'}`.replace(/\/*$/, '/');
const TOGETHER = 10;
// 배포 직전에 저장된 옛 페이지가 오지 않도록 주소 뒤에 이번 시각을 붙입니다.
const fresh = Date.now().toString(36);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 잠깐 막힌 것이면 기다렸다가 세 번까지 다시 엽니다. */
async function open(url) {
  for (let turn = 1; ; turn += 1) {
    try {
      const res = await fetch(`${url}?v=${fresh}`, { signal: AbortSignal.timeout(20_000) });
      if (res.status === 200 || turn === 3) return { url, status: res.status, html: await res.text() };
    } catch (err) {
      if (turn === 3) return { url, status: err.name === 'TimeoutError' ? '시간 초과' : '연결 실패', html: '' };
    }
    await wait(turn * 4000);
  }
}

const map = await open(`${base}sitemap.xml`);
const urls = map.status === 200 ? addressesIn(map.html) : [];
if (!urls.length) {
  console.error(`${base}sitemap.xml 에서 주소를 읽지 못했습니다(${map.status}).`);
  process.exit(1);
}
const pages = new Array(urls.length);
let next = 0;
const began = performance.now();
await Promise.all(Array.from({ length: TOGETHER }, async () => {
  while (next < urls.length) {
    const i = next;
    next += 1;
    pages[i] = await open(urls[i]);
  }
}));
const problems = siteProblems(pages);
const good = pages.filter((p) => p.status === 200).length;
console.log(`주소 ${urls.length}개를 ${Math.round((performance.now() - began) / 1000)}초 동안 열었습니다. ${good}개가 200으로 답했습니다.`);
for (const line of problems.slice(0, 30)) console.log(`어긋남: ${line}`);
if (problems.length) {
  console.log(`어긋난 것이 모두 ${problems.length}개입니다.`);
  process.exitCode = 1;
} else {
  console.log('제목, 설명, 공유용 그림이 페이지마다 다르고 대표 주소와 출처가 맞습니다.');
}
