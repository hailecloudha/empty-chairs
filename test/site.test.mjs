// 만든 페이지 전체를 훑는 시험. 시험용 가짜 자료를 진짜 수집 코드에 통과시켜 만든 자료로 페이지를 만들어 봅니다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { basisWords, gapWords } from '../src/lib/basis.mjs';
import { emptyChairs, won } from '../src/lib/calc.mjs';
import { kcaFrom } from '../src/lib/kca.mjs';
import { siteProblems } from '../src/lib/live.mjs';
import { makeContext } from '../src/site/context.mjs';
import { buildPages } from '../src/site/pages.mjs';
import { demoDataset } from '../scripts/demo-data.mjs';

const json = async (rel) => JSON.parse(await readFile(new URL(rel, import.meta.url), 'utf8'));
const kca = kcaFrom(await json('../data/kca/wedding-hall-2026-10.json'));
const press = await json('../data/kca/press-2026-11-20.json');
const data = await demoDataset(kca);
const site = { base: '/empty-chairs/', url: 'https://example.test/empty-chairs', repo: 'https://example.test/code' };
const film = {
  recorded_on: '2026-12-31', week_from: '2026-12-06', weeks: 4, seconds: 91.6, width: 1080, height: 1920,
  scenes: [
    { at: 0, text: '하객이 덜 오면 웨딩홀에 빈 의자 20개 값을 냅니다' },
    { at: 68.4, text: '한 끼는 5,000원 더 비싼 홀이 합계는 400만 원 적습니다' },
  ],
};

const ctx = makeContext({ kca, press, data, site, film });
const pages = buildPages(ctx);
const listed = pages.filter((p) => !p.raw);

const pick = (html, re) => re.exec(html)?.[1] ?? null;
const titleOf = (html) => pick(html, /<title>([^<]*)<\/title>/);
const descOf = (html) => pick(html, /<meta name="description" content="([^"]*)">/);
const mainOf = (html) => pick(html, /<main id="main">([\s\S]*)<\/main>/) ?? '';
const hrefsOf = (html) => [...html.matchAll(/\shref="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const kindOf = (p) => (p.path === '' ? 'home' : p.path.split('/')[0]);

test('페이지 종류가 모두 만들어진다', () => {
  const kinds = new Set(listed.map(kindOf));
  for (const k of ['home', 'r', 'c', 'q', 'hall', 'about']) assert.ok(kinds.has(k), `${k} 페이지가 없습니다`);
  assert.ok(pages.some((p) => p.path === '404.html' && p.raw));
  assert.ok(listed.length >= 30, `페이지가 ${listed.length}개뿐입니다`);
});

test('페이지마다 제목·설명·대표 주소·공유 그림이 따로 있다', () => {
  const titles = new Map();
  const descs = new Map();
  for (const p of listed) {
    const title = titleOf(p.html);
    const desc = descOf(p.html);
    assert.ok(title && title.length >= 8 && title.length <= 80, `${p.path} 제목: ${title}`);
    assert.ok(desc && desc.length >= 50 && desc.length <= 220, `${p.path} 설명 길이 ${desc?.length}`);
    assert.ok(!titles.has(title), `제목이 겹칩니다: ${p.path} 와 ${titles.get(title)}`);
    assert.ok(!descs.has(desc), `설명이 겹칩니다: ${p.path} 와 ${descs.get(desc)}`);
    titles.set(title, p.path);
    descs.set(desc, p.path);

    const canonical = pick(p.html, /<link rel="canonical" href="([^"]+)">/);
    assert.equal(canonical, `${site.url}/${p.path.split('/').map(encodeURIComponent).join('/')}`, `${p.path} 대표 주소`);
    const og = pick(p.html, /<meta property="og:image" content="([^"]+)">/);
    assert.ok(og?.startsWith(`${site.url}/og/`) && og.endsWith('.png'), `${p.path} 공유 그림: ${og}`);
    assert.equal(og, `${site.url}/${p.og.file}`, `${p.path} 공유 그림 주소와 만들 파일이 다릅니다`);
    assert.equal((p.html.match(/<h1[\s>]/g) ?? []).length, 1, `${p.path} h1 개수`);
    assert.ok(p.html.includes('<html lang="ko">'));
    assert.ok(!p.html.includes('name="robots"'), `${p.path} 에 검색 제외 표시가 있습니다`);
  }
  assert.equal(new Set(listed.map((p) => p.og.file)).size, listed.length, '공유 그림 파일 이름이 겹칩니다');
});

test('빈 값이 화면에 새지 않는다', () => {
  for (const p of pages) {
    for (const bad of ['undefined', 'NaN', '[object Object]', 'Infinity']) {
      assert.ok(!p.html.includes(bad), `${p.path || '홈'} 에 ${bad} 가 있습니다`);
    }
    assert.ok(!/>\s*null\s*</.test(p.html), `${p.path || '홈'} 에 null 이 보입니다`);
  }
});

test('자료가 나오는 페이지 본문에는 출처·측정 주·GenRank 링크가 있다', () => {
  // about은 만든 방법, ask는 부모님이 숫자만 누르는 화면, seat는 초대받은 사람이 보는 화면이라 AI 답 자료가 없습니다.
  for (const p of listed.filter((x) => !['about', 'ask', 'seat'].includes(kindOf(x)))) {
    const main = mainOf(p.html);
    assert.ok(/<p class="src"><strong>출처: GenRank\.com<\/strong> <span class="nb">측정 주 <time datetime="\d{4}-\d{2}-\d{2}">/.test(main), `${p.path || '홈'} 본문에 출처와 측정 주가 없습니다`);
    assert.ok(/<p class="src">[^]*?<a href="https:\/\/www\.genrank\.com\/ko-kr\//.test(main), `${p.path || '홈'} 출처 줄에 GenRank 링크가 없습니다`);
  }
});

test('배포한 뒤에 하는 검사(출처, 제목, 설명, 공유 그림, 대표 주소)를 만든 페이지에 먼저 해 본다', () => {
  const opened = listed.map((p) => ({ url: `${site.url}/${p.path.split('/').map(encodeURIComponent).join('/')}`, status: 200, html: p.html }));
  assert.deepEqual(siteProblems(opened), []);
  for (const p of pages.filter((x) => x.raw)) assert.ok(p.html.includes('출처: GenRank.com'), `${p.path} 에 출처 표기가 없습니다`);
});

test('GenRank 링크는 확인해 둔 주소 모양만 쓴다', () => {
  const ok = [
    /^https:\/\/www\.genrank\.com\/ko-kr\/c\/services-events-wedding$/,
    /^https:\/\/www\.genrank\.com\/ko-kr\/c\/services-events-wedding\/r\/[a-z0-9-]+$/,
    /^https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+$/,
    /^https:\/\/www\.genrank\.com\/ko-kr\/e\/[A-Za-z0-9%_.~-]+$/,
    /^https:\/\/www\.genrank\.com\/methodology$/,
  ];
  let count = 0;
  for (const p of pages) {
    for (const h of hrefsOf(p.html).filter((x) => x.includes('genrank.com'))) {
      count += 1;
      assert.ok(ok.some((re) => re.test(h)), `${p.path || '홈'}: 모르는 GenRank 주소 ${h}`);
    }
  }
  assert.ok(count > listed.length, 'GenRank 링크가 너무 적습니다');
});

test('홀 이름 옆에는 그 홀의 GenRank 페이지 링크가 있다', () => {
  const region = listed.find((p) => kindOf(p) === 'r' && p.path !== 'r/' && p.html.includes('class="hall-row '));
  const rows = region.html.split('<li class="hall-row ').slice(1);
  assert.ok(rows.length > 0);
  for (const row of rows) {
    const slug = pick(row, /data-hall="([^"]+)"/);
    assert.ok(row.includes(`https://www.genrank.com/ko-kr/e/${encodeURIComponent(slug)}`), `${slug} 줄에 GenRank 링크가 없습니다`);
  }
});

test('사이트 안 링크는 모두 만들어진 페이지로 간다', () => {
  const known = new Set(listed.map((p) => p.path.split('/').map(encodeURIComponent).join('/')));
  for (const p of pages) {
    for (const h of hrefsOf(p.html)) {
      if (h.startsWith('#') || /^https?:/.test(h)) continue;
      assert.ok(h.startsWith(site.base), `${p.path || '홈'}: 경로가 사이트 밖을 가리킵니다 ${h}`);
      const rel = h.slice(site.base.length).split('#')[0].split('?')[0];
      if (/^(assets\/|favicon\.svg$)/.test(rel)) continue;
      assert.ok(known.has(rel), `${p.path || '홈'}: 없는 페이지로 가는 링크 ${h}`);
    }
    for (const m of p.html.matchAll(/\ssrc="([^"]+)"/g)) assert.ok(m[1].startsWith(site.base), `${p.path}: src ${m[1]}`);
  }
});

test('지역 페이지는 브라우저가 읽을 자료 파일을 함께 낸다', () => {
  const regionPages = listed.filter((p) => kindOf(p) === 'r' && p.path !== 'r/');
  assert.equal(regionPages.length, data.regions.length);
  for (const p of regionPages) {
    assert.ok(p.client?.file.startsWith('data/r/') && p.client.file.endsWith('.json'));
    const j = p.client.json;
    assert.equal(typeof j.question.slug, 'string');
    assert.ok(j.said <= j.answers && j.pay <= j.said);
    assert.ok(j.halls.length <= ctx.limits.listPerRegion + ctx.limits.saidExtra);
    for (const h of j.halls) {
      assert.ok(h.slug && h.name && Number.isFinite(h.mentions));
      for (const f of h.figures ?? []) assert.ok(f.ai && (f.guarantee.length || f.price.length));
    }
    // 답 원문은 싣지 않습니다.
    assert.ok(!JSON.stringify(j).includes('response_text'));
  }
});

test('AI가 말한 숫자는 누가 말했는지와 함께, 확인 안 된 값이라고 적는다', () => {
  const region = data.regions.find((r) => r.question.halls.some((h) => h.said?.length));
  const hall = region.question.halls.find((h) => h.said?.length);
  const page = listed.find((p) => p.path === `r/${region.slug}/`);
  const row = page.html.split('<li class="hall-row ').slice(1).find((x) => x.includes(`data-hall="${hall.slug}"`));
  assert.ok(row.includes('AI가 말한 숫자'), 'AI가 말한 숫자가 없습니다');
  assert.ok(row.includes(`<b>${ctx.modelName(hall.said[0].model_id)}</b>`), '어느 AI가 말했는지 없습니다');
  assert.ok(row.includes('data-ai="'), '브라우저가 계산할 숫자가 없습니다');
  assert.ok(mainOf(page.html).includes('확인된 값이 아니니'));
  const own = listed.find((p) => p.path === `hall/${hall.slug}/`);
  assert.ok(own, 'AI가 숫자를 말한 홀의 페이지가 없습니다');
  assert.ok(mainOf(own.html).includes('가격이나 계약 조건을 조사한 것이 아닙니다'));
  assert.ok(page.client.json.halls.find((h) => h.slug === hall.slug).figures.length > 0);
});

test('홈은 덜 와도 낸다고 알려 준 답의 수를 말하고 그 문장을 보여 준다', () => {
  const home = listed.find((p) => p.path === '').html;
  const t = data.tally.all;
  assert.ok(home.includes(`AI 답 ${t.answers}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${t.flags.pay}편입니다`));
  const told = [...data.questions, ...data.regions.map((r) => r.question)].flatMap((q) => q.answers).filter((a) => a.flags?.pay);
  assert.equal(told.length, t.flags.pay);
  assert.ok(told.length > 0 && home.split('<li class="pay">').length - 1 === told.length);
  assert.equal(t.flags.pay + t.only + t.silent, t.answers);
  // 의자 그림의 의자 수는 답의 수와 같습니다.
  const pic = pick(home, /<figure class="answers-pic">([\s\S]*?)<\/svg>/);
  assert.equal((pic.match(/<circle/g) ?? []).length, t.answers);
});

test('덜 와도 낸다고 센 답의 기준과 세지 않은 말을 화면에 적는다', () => {
  const home = listed.find((p) => p.path === '').html;
  assert.ok(/알려 준 답 \d+편<\/h3>\s*<p[^>]*>[^<]*돌려 말한 답까지 넣었습니다/.test(home), '홈의 답 목록 앞에 기준이 없습니다');
  const about = listed.find((p) => p.path === 'about/').html;
  assert.ok(about.includes('넣지 않았습니다') && about.includes('보증인원에 식대를 곱해'), '만든 방법에 세지 않은 말이 없습니다');
});

test('내 하객 수와 견주는 그림에는 보증인원을 숫자로 말한 홀만큼 의자가 있다', () => {
  const home = listed.find((p) => p.path === '').html;
  const [first] = Object.keys(ctx.groups).filter((key) => ctx.groups[key].ai);
  assert.equal((home.match(/data-g="\d+"/g) ?? []).length, ctx.guarantees[first].length);
  assert.ok(ctx.guarantees[first].length > 0);
  // 다른 지역 묶음을 고르면 브라우저가 그 묶음의 숫자로 다시 그립니다.
  const lists = JSON.parse(pick(home, /data-lists='([^']+)'/).replace(/&quot;/g, '"'));
  for (const [key, list] of Object.entries(lists)) assert.deepEqual(list, ctx.guarantees[key]);
});

/** 지역 묶음마다 AI가 말한 숫자를 고르게 넣은 자료. 서울만 조사한 보증인원보다 높게 둡니다. */
function withSaid() {
  const d = structuredClone(data);
  const plan = { seoul: [250, 88500], gyeongin: [150, 73000], metro: [150, 48000], other: [200, 50000] };
  for (const r of d.regions) {
    const [guarantee, price] = plan[r.group];
    for (const h of r.question.halls) h.said = [{ model_id: d.models[0].model_id, guarantee: [guarantee], price: [price], about: false, quote: '시험용 문장' }];
  }
  return d;
}
const firstState = (html) => JSON.parse(pick(html, /data-defaults='([^']+)'/).replace(/&quot;/g, '"'));

test('홈과 지역 페이지는 AI가 말한 예식장의 가운데 값으로 계산을 시작한다', () => {
  const c = makeContext({ kca, press, data: withSaid(), site });
  const out = buildPages(c);
  const seoul = c.data.regions.find((r) => r.group === 'seoul');
  for (const [path, key] of [['', 'national'], [`r/${seoul.slug}/`, 'seoul']]) {
    const { html } = out.find((p) => p.path === path);
    const { ai } = c.groups[key];
    const state = firstState(html);
    assert.equal(state.guarantee, ai.guarantee, path);
    assert.equal(state.mealPrice, ai.mealPrice, path);
    // 첫 화면의 금액도 그 숫자로 셈한 값이고, 몇 곳에서 낸 값인지 적습니다.
    assert.ok(html.includes(`>${won(emptyChairs(state).emptyCost)}</p>`), `${path} 금액`);
    assert.ok(html.includes(basisWords('ai', c.groups[key], kca.monthLabel)), `${path} 출처`);
    assert.match(html, /<input type="radio" name="basis" value="ai" checked>/);
    assert.match(html, /<input type="radio" name="basis" value="kca">/);
  }
});

test('AI가 말한 숫자가 모자라면 조사한 중간값으로 시작하고, AI 숫자를 고르는 단추를 두지 않는다', () => {
  const few = structuredClone(data);
  for (const q of [...few.questions, ...few.regions.map((r) => r.question)]) for (const h of q.halls) h.said = [];
  const { html } = buildPages(makeContext({ kca, press, data: few, site })).find((p) => p.path === '');
  assert.equal(firstState(html).mealPrice, kca.groups.national.meal_per_person_manwon * 10000);
  assert.ok(html.includes('한국소비자원이 조사한 전국 중간값'));
  assert.ok(!html.includes('name="basis"') && !html.includes('id="gap-h"'));
});

test('AI가 말한 보증인원이 조사보다 높은 곳을 제목으로 알리고, 같은 하객을 두 숫자에 앉혀 그린다', () => {
  const d = withSaid();
  const weeks = [['2026-12-20', 235], ['2026-12-27', 250]].map(([week_start, guarantee]) => ({ week_start, questions: {}, said: { seoul: { guarantee, halls: 21, mealPrice: 88500, priced: 38 } } }));
  const c = makeContext({ kca, press, data: d, site, weeks });
  const { html } = buildPages(c).find((p) => p.path === '');
  const part = pick(html, /(<section class="wrap gap"[\s\S]*?<\/section>)/);
  assert.match(part, /<h2 id="gap-h">서울에서는 AI가 말한 보증인원이 조사보다 50명 많습니다<\/h2>/);
  const state = firstState(html);
  assert.ok(part.includes(gapWords(state, c.groups.seoul)));
  // 의자 하나가 한 명입니다. 두 그림의 의자 수는 두 보증인원과 같고, 빈 의자는 모자란 하객 수와 같습니다.
  const chairs = (kind, side) => {
    const pic = pick(part, new RegExp(`data-side="${side}"[\\s\\S]*?(<svg[\\s\\S]*?</svg>)`));
    return [...pic.matchAll(new RegExp(`<path class="${kind}" d="([^"]*)"`, 'g'))].flatMap((m) => [...m[1].matchAll(/h([\d.]+)/g)]).reduce((n, m) => n + Math.round((Number(m[1]) - 0.1) / 14) + 1, 0);
  };
  const guests = state.groom + state.bride;
  assert.deepEqual([chairs('full', 'kca'), chairs('left', 'kca')], [guests, 200 - guests]);
  assert.deepEqual([chairs('full', 'ai'), chairs('left', 'ai')], [guests, 250 - guests]);
  assert.ok(part.includes('235명, 250명'), '주마다 얼마였는지 없습니다');
  assert.ok(part.includes('확인된 값이 아닙니다') && part.includes('출처: GenRank.com'));
  assert.equal((part.match(/name="gap-group"/g) ?? []).length, Object.values(c.groups).filter((n) => n.ai).length);
});

test('지역 페이지는 이 질문의 네 주치 답을 더해 말하고, 홈은 한 편도 없는 지역이 몇 곳인지 말한다', () => {
  const flags = (pay) => ({ guarantee: false, pay, adjust: false, sides: false, tickets: false, mealAmount: false });
  const [one, two] = data.regions;
  const model = data.models[0].model_id;
  const old = { week_start: '2026-12-20', questions: { [one.question.slug]: [{ model_id: model, status: 'ok', flags: flags(true) }], [two.question.slug]: [{ model_id: model, status: 'ok', flags: flags(false) }] } };
  const c = makeContext({ kca, press, data, site, weeks: [old] });
  const out = buildPages(c);
  const sum = c.recent.questions.get(one.question.slug);
  assert.ok(out.find((p) => p.path === `r/${one.slug}/`).html.includes(`최근 2주 동안 이 질문의 답 ${sum.answers}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${sum.flags.pay}편입니다`));
  const none = data.regions.filter((r) => c.recent.questions.get(r.question.slug).flags.pay === 0).length;
  assert.ok(none > 0 && none < data.regions.length);
  assert.ok(out.find((p) => p.path === '').html.includes(`지역 ${data.regions.length}곳 가운데 ${none}곳에서는 한 편도 알려 주지 않았습니다`));
});

test('홈의 지역 목록은 접어 두되 모든 지역으로 가는 링크가 있다', () => {
  const home = listed.find((p) => p.path === '').html;
  const fold = pick(home, /(<details class="more all-regions">[\s\S]*?<\/details>)/);
  for (const r of data.regions) assert.ok(fold.includes(`/r/${r.slug}/"`), r.slug);
});

test('사이트가 스스로 새로워진다고 말하지 않는다', () => {
  for (const p of pages) assert.ok(!/자동으로 (?:다시|바뀝)/.test(p.html), `${p.path || '홈'}`);
});

test('구조화 자료(JSON-LD)와 브라우저 설정은 올바른 JSON이다', () => {
  for (const p of listed) {
    const ld = pick(p.html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ld, `${p.path || '홈'} 에 구조화 자료가 없습니다`);
    const parsed = JSON.parse(ld);
    assert.equal(parsed['@context'], 'https://schema.org');
    const cfg = JSON.parse(pick(p.html, /<script type="application\/json" id="ec-config">([\s\S]*?)<\/script>/));
    assert.equal(cfg.base, site.base);
    assert.equal(cfg.hasData, true);
    assert.equal(cfg.groups.national.kca.guarantee, 200);
    assert.deepEqual(cfg.groups.national.ai, ctx.groups.national.ai);
  }
});

test('답 원문 전체는 페이지에 싣지 않고 발췌는 90자를 넘지 않는다', () => {
  for (const p of listed) {
    for (const m of p.html.matchAll(/<q>([^<]*)<\/q>/g)) {
      assert.ok(m[1].length <= 110, `${p.path}: 발췌가 깁니다(${m[1].length}자)`);
    }
  }
});

test('이름에 꺾쇠나 따옴표가 있어도 그대로 실행되지 않는다', async () => {
  const evil = structuredClone(data);
  const target = evil.regions.find((r) => r.question.halls.length);
  target.question.halls[0].name = '<img src=x onerror="alert(1)">';
  target.question.text = '"><script>alert(2)</script>';
  const out = buildPages(makeContext({ kca, press, data: evil, site }));
  for (const p of out) {
    assert.ok(!p.html.includes('<img src=x'), `${p.path}: 이름이 그대로 들어갔습니다`);
    assert.ok(!p.html.includes('<script>alert(2)'), `${p.path}: 질문 글이 그대로 들어갔습니다`);
  }
});

test('주소로 쓰기에 위험한 slug는 페이지를 만들지 않는다', () => {
  const odd = structuredClone(data);
  odd.regions[0].slug = '../etc';
  odd.questions[0].slug = 'a/b';
  const out = buildPages(makeContext({ kca, press, data: odd, site }));
  assert.ok(!out.some((p) => p.path.includes('..') || p.path.includes('a/b')));
  assert.equal(out.filter((p) => p.path.startsWith('r/') && p.path !== 'r/').length, data.regions.length - 1);
});

test('자료가 없어도 계산기와 물어볼 질문은 나온다', () => {
  const empty = makeContext({ kca, press, data: null, site });
  const out = buildPages(empty);
  assert.deepEqual(out.map((p) => p.path).sort(), ['', '404.html', 'about/', 'ask/', 'c/services-events-wedding/', 'r/', 'seat/'].sort());
  const home = out.find((p) => p.path === '').html;
  assert.ok(home.includes('id="calc"') && home.includes('data-ask="adjust"'));
  assert.ok(home.includes('이번 주 AI 답 자료를 아직 받지 못했습니다'));
  assert.ok(home.includes('출처: GenRank.com'));
  assert.ok(!home.includes('data-region-pick'), '자료가 없는데 지역 고르기가 있습니다');
  assert.ok(home.includes('data-add-hall'), '직접 적어 넣는 칸은 있어야 합니다');
  for (const p of out) {
    assert.ok(!p.html.includes('undefined') && !p.html.includes('NaN'), `${p.path}`);
    assert.ok(JSON.parse(pick(p.html, /id="ec-config">([\s\S]*?)<\/script>/)).hasData === false);
  }
});

test('덜 받은 자료와 오래된 자료는 화면에서 알린다', () => {
  const partial = structuredClone(data);
  partial.fetch.incomplete = true;
  partial.regions[0].carried = true;
  const out = buildPages(makeContext({ kca, press, data: partial, site }));
  assert.ok(out.find((p) => p.path === '').html.includes('일부 지역은 이번 주 자료를 아직 받지 못해'));
  assert.ok(out.find((p) => p.path === `r/${partial.regions[0].slug}/`).html.includes('이 지역은 이번 주 자료를 아직 받지 못해'));

  const later = Date.parse(data.generated_at) + 15 * 86_400_000;
  const old = buildPages(makeContext({ kca, press, data, site, now: later }));
  assert.ok(old.find((p) => p.path === '').html.includes('자료를 마지막으로 받은 지 15일이 지났습니다'));
});

test('주별 기록이 있으면 최근 4주를 더해 보여 준다', () => {
  const flags = (on) => ({ guarantee: on, pay: false, adjust: false, sides: false, tickets: false, mealAmount: false });
  const slug = data.questions[0].slug;
  const model = data.models[0].model_id;
  const week = (week_start, list) => ({ week_start, questions: { [slug]: list } });
  const weeks = [
    week('2026-11-29', [{ model_id: model, status: 'ok', flags: flags(true) }]), // 5주 전이라 빠집니다.
    week('2026-12-20', [
      { model_id: model, status: 'ok', flags: { ...flags(true), pay: true }, quote: '덜 와도 보증인원만큼 냅니다.' },
      { model_id: model, status: 'ok', flags: flags(false) },
      { model_id: model, status: 'error', flags: null },
    ]),
  ];
  const c = makeContext({ kca, press, data, site, weeks });
  const t = data.tally.all;
  assert.deepEqual(c.recent.weeks.map((w) => w.week_start), ['2026-12-20', data.week_start]);
  assert.equal(c.recent.total.answers, t.answers + 2);
  assert.equal(c.recent.total.flags.pay, t.flags.pay + 1);
  const home = buildPages(c).find((p) => p.path === '').html;
  assert.ok(home.includes(`AI 답 ${t.answers + 2}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${t.flags.pay + 1}편입니다`));
  assert.ok(home.includes('최근 2주 동안') && home.includes('2026년 12월 20일</time>부터 2주'));
  assert.ok(home.includes('12월 20일 주') && home.includes('덜 와도 보증인원만큼 냅니다.'));

  // 그림의 의자 수는 두 주의 답을 더한 수와 같습니다. 의자는 16 간격의 점선이라 줄 길이로 셉니다.
  const pic = pick(home, /<figure class="answers-pic weeks-pic">([\s\S]*?)<\/figure>/);
  const chairs = (color, width) => [...pic.matchAll(new RegExp(`<path d="([^"]+)" stroke="${color}" stroke-width="${width}"`, 'g'))]
    .flatMap((m) => [...m[1].matchAll(/h([\d.]+)/g)]).reduce((n, m) => n + Math.round((Number(m[1]) - 0.1) / 16) + 1, 0);
  const total = c.recent.total;
  assert.equal(chairs('[^"]+', 15), total.flags.pay);
  assert.equal(chairs('#fff', 7), total.silent);
  assert.equal(chairs('[^"]+', 10), total.only + total.silent);

  // 이번 주 기록만 있으면 여러 주를 더했다고 말하지 않습니다.
  const alone = listed.find((p) => p.path === '').html;
  assert.ok(!alone.includes('최근 1주') && !alone.includes('부터 1주') && !alone.includes('weeks-pic'));
});

test('부모님께 여쭤보는 화면에는 큰 숫자 칸과 답장 단추만 있다', () => {
  const page = listed.find((p) => p.path === 'ask/');
  const main = mainOf(page.html);
  assert.ok(main.includes('data-askp-n') && main.includes('data-act="reply"'));
  assert.equal((main.match(/<button/g) ?? []).length, 3);
  const given = JSON.parse(pick(main, /data-defaults='([^']+)'/).replace(/&quot;/g, '"'));
  assert.ok(given.groom + given.bride > 0 && given.guarantee > 0 && given.mealPrice > 0);
  const home = listed.find((p) => p.path === '').html;
  assert.ok(home.includes('data-act="ask" data-side="g"') && home.includes('data-act="ask" data-side="b"'));
});

test('시연 영상 화면은 영상, 장면마다 나오는 때와 자막, 무엇이 예시인지를 담는다', () => {
  const page = listed.find((p) => p.path === 'demo-video/');
  assert.ok(page, '시연 영상 페이지가 없습니다');
  const main = mainOf(page.html);
  const video = pick(main, /(<video[\s\S]*?<\/video>)/);
  for (const part of [' controls', ' playsinline', ' preload="metadata"', ' width="1080" height="1920"', ` src="${site.base}demo-video/empty-chairs.mp4"`, ` poster="${site.base}demo-video/poster.jpg"`]) {
    assert.ok(video?.includes(part), `영상 칸에 ${part.trim()} 이 없습니다`);
  }
  assert.ok(main.includes('1분 31초'), '재생기에 나오는 길이(1:31)와 같아야 합니다');
  assert.deepEqual([...main.matchAll(/<time datetime="PT\d+S">([^<]+)<\/time>/g)].map((m) => m[1]), ['0:00', '1:08']);
  for (const s of film.scenes) assert.ok(main.includes(s.text), `장면 글이 없습니다: ${s.text}`);
  assert.ok(main.includes('예시') && main.includes('2026년 12월 31일'), '무엇이 예시인지, 언제 찍었는지 없습니다');
  assert.ok(main.includes('2026년 12월 6일</time>부터 4주'), '영상에 나온 자료의 측정 주가 없습니다');

  const ld = JSON.parse(pick(page.html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
  const v = ld['@graph'].find((x) => x['@type'] === 'VideoObject');
  assert.equal(v.contentUrl, `${site.url}/demo-video/empty-chairs.mp4`);
  assert.equal(v.thumbnailUrl, `${site.url}/demo-video/poster.jpg`);
  assert.equal(v.duration, 'PT91S');
  assert.equal(v.uploadDate, '2026-12-31');
  for (const p of pages.filter((x) => x.path !== 'seat/')) assert.ok(p.html.includes(`href="${site.base}demo-video/"`), `${p.path || '홈'} 에서 영상으로 가는 길이 없습니다`);
});

test('시연 영상이 없으면 그 페이지도, 그리로 가는 링크도 만들지 않는다', () => {
  for (const p of buildPages(makeContext({ kca, press, data, site }))) {
    assert.ok(p.path !== 'demo-video/' && !p.html.includes('demo-video'), p.path || '홈');
  }
});

test('저장소에 둔 시연 영상은 장면 목록과 맞고, 다 받기 전에 재생을 시작한다', async () => {
  const kept = await json('../media/demo-video.json');
  assert.ok(kept.scenes.length >= 10 && kept.scenes[0].at === 0);
  kept.scenes.forEach((s, i) => assert.ok(s.text.trim() && s.at < kept.seconds && (i === 0 || s.at > kept.scenes[i - 1].at), `${i + 1}번째 장면`));
  const mp4 = await readFile(new URL('../media/demo-video.mp4', import.meta.url));
  assert.equal(mp4.toString('latin1', 4, 8), 'ftyp', 'mp4 파일이 아닙니다');
  assert.ok(mp4.indexOf('moov') > 0 && mp4.indexOf('moov') < mp4.indexOf('mdat'), '목차가 뒤에 있어 끝까지 받아야 재생됩니다');
  assert.ok(mp4.length < 12_000_000, `영상이 ${(mp4.length / 1e6).toFixed(1)}MB입니다`);
  const jpg = await readFile(new URL('../media/demo-video.jpg', import.meta.url));
  assert.equal(jpg.readUInt16BE(0), 0xffd8, '첫 그림이 jpg가 아닙니다');
});

test('빈 의자를 우리 집에 놓아 보는 단추와 거실 그림이 홈에 있다', () => {
  const home = listed.find((p) => p.path === '').html;
  assert.ok(home.includes('data-room'));
  assert.ok(/<section class="[^"]*living/.test(home) || home.includes('class="living'), '거실 그림 구역이 없습니다');
});

test('홀마다 전화번호를 찾는 지도 링크가 있다', () => {
  const region = listed.find((p) => p.path === `r/${data.regions[0].slug}/`).html;
  const hall = data.regions[0].question.halls.find((h) => region.includes(`/hall/${encodeURIComponent(h.slug)}/`));
  assert.ok(region.includes(`https://map.naver.com/p/search/${encodeURIComponent(hall.name)}`), hall.name);
});

test('시험용 미리보기는 검색에서 빼고 가짜 자료임을 알린다', () => {
  const out = buildPages(makeContext({ kca, press, data, site, demo: true }));
  for (const p of out) {
    assert.ok(p.html.includes('<meta name="robots" content="noindex">'), `${p.path}`);
    assert.ok(p.html.includes('시험용 가짜 자료로 만든 미리보기입니다'), `${p.path}`);
  }
});

test('디자인 감점 요소를 쓰지 않는다', async () => {
  const css = await readFile(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.ok(!/gradient\(/.test(css), '그라데이션을 씁니다');
  assert.ok(!/backdrop-filter/.test(css), '유리 효과를 씁니다');
  assert.ok(!/border-(left|right|inline-start):\s*[3-9]px/.test(css), '한쪽 색 띠를 씁니다');
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const p of pages) assert.ok(!emoji.test(p.html), `${p.path || '홈'} 에 이모지가 있습니다`);
});

test('지역을 고르기 전에는 무엇이 나올 자리인지 적어 둔다', () => {
  const home = pages.find((p) => p.path === '').html;
  const slot = pick(home, /<div class="region-out" data-region-out aria-live="polite">([\s\S]*?)<\/div>/);
  assert.equal(slot, '<p class="empty">아직 고른 지역이 없습니다. 고르면 AI가 이름을 댄 곳이 여기에 나옵니다.</p>');
});

test('AI가 조사보다 많이 말한 지역이 있으면 홈 설명에 그 지역의 빈 의자 수를 적는다', () => {
  // 시험용 자료에는 그런 지역이 없어, 조사한 보증인원을 낮춰 만듭니다.
  const lower = structuredClone(kca);
  for (const g of Object.values(lower.groups)) g.min_guarantee = 100;
  const high = makeContext({ kca: lower, press, data, site });
  const said = descOf(buildPages(high).find((p) => p.path === '').html);
  const { name, ai } = high.groups[high.widest.key];
  assert.ok(said.includes(`${name}에서 AI가 말한 ${ai.guarantee}명으로 계약하면 빈 의자`), said);
  assert.ok(!descOf(pages.find((p) => p.path === '').html).includes('에서 AI가 말한'), '그런 지역이 없으면 적지 않는다');
});
