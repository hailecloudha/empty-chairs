#!/usr/bin/env node
// 사이트를 정적 파일로 만듭니다.
//
//   node scripts/build.mjs            data/derived/latest.json 으로 dist/ 를 만듭니다(없으면 자료 없는 화면).
//   node scripts/build.mjs --demo     시험용 가짜 자료로 dist-demo/ 를 만듭니다. 배포하지 않습니다.
//
// 주소는 환경 변수로 정합니다. SITE_BASE(예: /empty-chairs/), SITE_URL(예: https://example.github.io/empty-chairs),
// SITE_REPO(코드 저장소 주소). API 키는 이 스크립트가 쓰지 않습니다.

import { mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild, transform } from 'esbuild';
import subsetFont from 'subset-font';
import { kcaFrom } from '../src/lib/kca.mjs';
import { makeContext } from '../src/site/context.mjs';
import { buildPages } from '../src/site/pages.mjs';
import { renderOg } from '../src/og/og.mjs';
import { demoDataset } from './demo-data.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const demo = flag('demo');
const outDir = path.resolve(root, option('out', demo ? 'dist-demo' : 'dist'));
const site = {
  base: option('base', process.env.SITE_BASE || '/'),
  url: option('url', process.env.SITE_URL || 'http://localhost:4173'),
  repo: process.env.SITE_REPO || '',
};

const readJson = async (rel) => JSON.parse(await readFile(path.join(root, rel), 'utf8'));
const hashOf = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

async function put(rel, content) {
  const file = path.join(outDir, ...rel.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return typeof content === 'string' ? Buffer.byteLength(content) : content.length;
}

const FONT_SOURCES = {
  jua: 'node_modules/@expo-google-fonts/jua/400Regular/Jua_400Regular.ttf',
  r: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundR.ttf',
  b: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundB.ttf',
  eb: 'node_modules/@kfonts/nanum-square-round/src/NanumSquareRoundEB.ttf',
};

// 화면에 나올 수 있는 글자만 남겨 글꼴 파일을 줄입니다.
const ALWAYS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~'
  + '·…“”‘’「」『』〈〉→←↑↓×÷−–—±％°′″~￦₩℃㎡'
  + '가나다라마바사아자차카타파하일이삼사오육칠팔구십백천만억원명개곳편주월화수목금토년분초쪽';

function uniqueChars(texts) {
  const set = new Set(ALWAYS);
  for (const t of texts) for (const ch of t) if (ch >= ' ') set.add(ch);
  return [...set].sort().join('');
}

async function main() {
  const started = Date.now();
  const kca = kcaFrom(await readJson('data/kca/wedding-hall-2026-10.json'));
  const press = await readJson('data/kca/press-2026-11-20.json');

  let data = null;
  if (demo) {
    data = await demoDataset(kca);
  } else if (existsSync(path.join(root, 'data/derived/latest.json'))) {
    data = await readJson('data/derived/latest.json');
  }
  if (data?.demo && !demo) throw new Error('data/derived/latest.json 이 시험용 가짜 자료입니다. 실제 자료로 바꾼 뒤 다시 만드세요.');

  // 주마다 쌓아 둔 기록. 최근 4주를 더해 보여 주는 데 씁니다.
  const weeks = [];
  const weeksDir = path.join(root, 'data/derived/weeks');
  if (!demo && existsSync(weeksDir)) {
    for (const name of (await readdir(weeksDir)).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))) weeks.push(await readJson(`data/derived/weeks/${name}`));
  }

  // 시연 영상과 장면 목록(scripts/film.mjs --web media 가 만든 것). 없으면 그 화면 없이 만듭니다.
  const film = !demo && existsSync(path.join(root, 'media/demo-video.json')) ? await readJson('media/demo-video.json') : null;

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  // 1) 브라우저에서 도는 스크립트를 묶습니다. app은 모든 페이지가, room은 '우리 집에 놓아 보기'를 눌렀을 때만 받습니다.
  const bundled = async (name) => Buffer.from((await esbuild({
    entryPoints: [path.join(root, `src/client/${name}.js`)],
    bundle: true,
    format: 'esm',
    minify: true,
    // 한글을 \uXXXX로 바꾸지 않게 합니다. 바뀌면 아래에서 글자를 모을 때 빠져 글꼴 파일에 들어가지 않습니다.
    charset: 'utf8',
    write: false,
    target: ['es2020', 'safari14'],
    legalComments: 'none',
  })).outputFiles[0].contents);
  const [appJs, roomJs] = await Promise.all(['app', 'room'].map(bundled));
  const appName = `assets/app.${hashOf(appJs)}.js`;
  const roomName = `assets/room.${hashOf(roomJs)}.js`;

  // 2) 글자를 모으려고 페이지를 한 번 만들어 봅니다(자산 이름은 아직 임시).
  const draft = buildPages(makeContext({ kca, press, data, site, demo, weeks, film }));
  const clientJson = draft.filter((p) => p.client).map((p) => JSON.stringify(p.client.json));
  const chars = uniqueChars([...draft.map((p) => p.html), ...clientJson, appJs.toString('utf8'), roomJs.toString('utf8')]);

  // 3) 글꼴을 줄여 woff2로 만듭니다.
  const fonts = {};
  for (const [key, rel] of Object.entries(FONT_SOURCES)) {
    const source = await readFile(path.join(root, rel));
    const woff2 = await subsetFont(source, chars, { targetFormat: 'woff2' });
    fonts[key] = { name: `${key === 'jua' ? 'jua' : `nsr-${key}`}.${hashOf(woff2)}.woff2`, bytes: woff2 };
  }

  // 4) 스타일
  const cssSource = (await readFile(path.join(root, 'src/client/styles.css'), 'utf8'))
    .replace('__FONT_JUA__', fonts.jua.name)
    .replace('__FONT_NSR_R__', fonts.r.name)
    .replace('__FONT_NSR_B__', fonts.b.name)
    .replace('__FONT_NSR_EB__', fonts.eb.name);
  const css = (await transform(cssSource, { loader: 'css', minify: true })).code;
  const cssName = `assets/styles.${hashOf(css)}.css`;

  // 5) 자산 이름이 정해졌으니 페이지를 다시 만듭니다.
  const assets = { css: cssName, app: appName, room: roomName, fontDisplay: `assets/fonts/${fonts.jua.name}`, fontBody: `assets/fonts/${fonts.r.name}` };
  const ctx = makeContext({ kca, press, data, site, demo, assets, weeks, film });
  const pages = buildPages(ctx);

  let bytes = 0;
  bytes += await put(appName, appJs);
  bytes += await put(roomName, roomJs);
  bytes += await put(cssName, css);
  for (const f of Object.values(fonts)) bytes += await put(`assets/fonts/${f.name}`, f.bytes);
  await put('assets/fonts/LICENSES.txt', [
    '이 폴더의 글꼴 파일은 아래 두 글꼴에서 이 사이트에 쓰는 글자만 남겨 만든 것입니다.',
    '',
    'Jua (주아): Copyright 2018 The Jua Project Authors. SIL Open Font License 1.1.',
    '나눔스퀘어라운드 (NanumSquareRound): Copyright NAVER Corp. SIL Open Font License 1.1. https://hangeul.naver.com/font',
    '',
    await readFile(path.join(root, 'node_modules/@expo-google-fonts/jua/LICENSE_FONT'), 'utf8'),
  ].join('\n'));

  for (const page of pages) {
    bytes += await put(page.raw ? page.path : `${page.path}index.html`, page.html);
    if (page.client) bytes += await put(page.client.file, JSON.stringify(page.client.json));
  }

  let filmBytes = 0;
  if (film) {
    filmBytes += await put('demo-video/empty-chairs.mp4', await readFile(path.join(root, 'media/demo-video.mp4')));
    filmBytes += await put('demo-video/poster.jpg', await readFile(path.join(root, 'media/demo-video.jpg')));
  }

  // 6) 공유용 그림
  let ogCount = 0;
  if (!flag('no-og')) {
    const fontFiles = [path.join(root, FONT_SOURCES.jua), path.join(root, FONT_SOURCES.eb)];
    for (const page of pages) {
      if (!page.og) continue;
      bytes += await put(page.og.file, renderOg(page.og, { fontFiles }));
      ogCount += 1;
    }
  }

  // 7) 검색 엔진용 파일
  const lastmod = (data?.generated_at ?? new Date().toISOString()).slice(0, 10);
  const listed = pages.filter((p) => !p.raw);
  await put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    listed.map((p) => `<url><loc>${ctx.site.url}/${encodePath(p.path)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  await put('robots.txt', demo
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\n\nSitemap: ${ctx.site.url}/sitemap.xml\n`);
  await put('.nojekyll', '');
  await put('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#FFF3F5"/><circle cx="20" cy="20" r="7.5" fill="#fff" stroke="#EFC6CE" stroke-width="1.6"/>${
    Array.from({ length: 10 }, (_, k) => {
      const a = ((-90 + k * 36) * Math.PI) / 180;
      const x = (20 + Math.cos(a) * 13.2).toFixed(1);
      const y = (20 + Math.sin(a) * 13.2).toFixed(1);
      return k >= 7
        ? `<circle cx="${x}" cy="${y}" r="2.5" fill="#fff" stroke="#B4304E" stroke-width="1.2" stroke-dasharray="1.6 1.2"/>`
        : `<circle cx="${x}" cy="${y}" r="3" fill="${k % 2 ? '#86BBA4' : '#F29CB0'}"/>`;
    }).join('')}</svg>\n`);
  await put('build.json', JSON.stringify({
    built_at: new Date().toISOString(),
    demo,
    week_start: data?.week_start ?? null,
    regional_week_start: data?.regional_week_start ?? null,
    pages: listed.length,
    answers: data?.tally?.all?.answers ?? null,
    said_guarantee: data?.tally?.all?.flags?.guarantee ?? null,
  }, null, 2));

  const kb = (n) => `${Math.round(n / 1024)}KB`;
  console.log([
    `${path.relative(root, outDir)}/ 에 만들었습니다${demo ? ' (시험용 가짜 자료)' : ''}.`,
    `  페이지 ${listed.length}개, 공유용 그림 ${ogCount}개, 지역 자료 ${pages.filter((p) => p.client).length}개`,
    `  측정 주 ${data?.week_start ?? '자료 없음'}${data ? `, AI 답 ${data.tally.all.answers}편 중 보증인원을 말한 답 ${data.tally.all.flags.guarantee}편` : ''}`,
    `  글꼴 ${chars.length}자: ${Object.values(fonts).map((f) => `${f.name.split('.')[0]} ${kb(f.bytes.length)}`).join(', ')}`,
    `  스크립트 ${kb(appJs.length)}(놓아 보기 ${kb(roomJs.length)} 따로), 스타일 ${kb(Buffer.byteLength(css))}, 전체 ${kb(bytes)}${film ? `(시연 영상 ${kb(filmBytes)} 따로)` : ''}, ${((Date.now() - started) / 1000).toFixed(1)}초`,
    `  주소 기준: ${ctx.site.url}${ctx.site.base === '/' ? '' : ` (경로 ${ctx.site.base})`}`,
  ].join('\n'));
}

main().catch((err) => {
  console.error(`만들지 못했습니다: ${err.message}`);
  if (process.env.DEBUG) console.error(err.stack);
  process.exitCode = 1;
});
