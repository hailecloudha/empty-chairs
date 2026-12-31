// 빈 의자 줄, 초대하는 곳, 초대받은 사람이 보는 화면, AI끼리 다르게 말한 식대를 만든 페이지에서 확인합니다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { emptyChairs } from '../src/lib/calc.mjs';
import { chairStrip, STRIP_MOST } from '../src/lib/chairs.mjs';
import { kcaFrom } from '../src/lib/kca.mjs';
import { seatPicture } from '../src/lib/room.mjs';
import { ogSvg } from '../src/og/og.mjs';
import { makeContext } from '../src/site/context.mjs';
import { buildPages } from '../src/site/pages.mjs';
import { demoDataset } from '../scripts/demo-data.mjs';

const json = async (rel) => JSON.parse(await readFile(new URL(rel, import.meta.url), 'utf8'));
const kca = kcaFrom(await json('../data/kca/wedding-hall-2026-10.json'));
const press = await json('../data/kca/press-2026-11-20.json');
const data = await demoDataset(kca);
const site = { base: '/empty-chairs/', url: 'https://example.test/empty-chairs', repo: '' };
const pagesOf = (weeks = []) => buildPages(makeContext({ kca, press, data, site, weeks }));
const pages = pagesOf();
const at = (path, list = pages) => list.find((p) => p.path === path);
const pick = (html, re) => re.exec(html)?.[1] ?? null;
const mainOf = (html) => pick(html, /<main id="main">([\s\S]*)<\/main>/) ?? '';
const chairsIn = (svg) => (svg.match(/<use class="c"/g) ?? []).length;

test('빈 의자 줄은 의자를 수만큼 그리고, 너무 많으면 나머지를 글로 적는다', () => {
  assert.equal(chairStrip(0), '');
  assert.equal(chairsIn(chairStrip(1)), 1);
  assert.equal(chairsIn(chairStrip(20)), 20);
  assert.equal(chairsIn(chairStrip(STRIP_MOST)), STRIP_MOST);
  const many = chairStrip(200);
  const drawn = chairsIn(many);
  assert.ok(drawn < STRIP_MOST && many.includes(`외 ${200 - drawn}개`), '그리지 못한 수가 없습니다');
  assert.ok(many.includes('aria-label="빈 의자 200개"'));
  // 의자가 적어도 많아도 그림의 폭은 같아, 의자 크기가 들쭉날쭉하지 않습니다.
  assert.equal(pick(chairStrip(3), /viewBox="0 0 (\d+)/), pick(many, /viewBox="0 0 (\d+)/));
});

test('계산 결과에는 빈 의자가 줄지어 있고, 그 의자를 집에 놓는 단추와 사람을 초대하는 단추가 나란히 있다', () => {
  const { html } = at('');
  const state = JSON.parse(pick(html, /data-defaults='([^']+)'/).replace(/&quot;/g, '"'));
  const strip = pick(html, /data-out="chairs">([\s\S]*?)<\/div>/);
  assert.equal(chairsIn(strip), emptyChairs(state).emptySeats);
  const acts = pick(html, /<div class="r-acts">([\s\S]*?)<\/div>/);
  assert.ok(acts.includes('data-room') && acts.includes('href="#invite"'));
  assert.ok(!acts.includes('data-show') && html.includes('data-show'), '예식 날 미리 보기는 좌석 그림 옆에 둡니다');
  // 다른 페이지에서 누르면 숫자를 가지고 홈의 초대하는 곳으로 갑니다.
  const region = at(`r/${data.regions[0].slug}/`).html;
  assert.ok(region.includes(`href="${site.base}#invite"`) && !region.includes('id="invite"'));
});

test('홈에는 어느 쪽 손님인지 골라 초대장을 보내는 곳이 있고, 받는 사람 화면을 먼저 볼 수 있다', () => {
  const part = pick(at('').html, /(<section class="wrap invite"[\s\S]*?<\/section>)/);
  for (const side of ['g', 'b']) assert.ok(part.includes(`data-act="invite" data-side="${side}"`), side);
  assert.ok(part.includes(`href="${site.base}seat/?s=g&amp;try=1"`));
  assert.ok(part.includes('data-out="sat"') && part.includes('아직 온 답장이 없습니다.'));
  assert.equal((part.match(/<li>/g) ?? []).length, 3, '보내기, 답장 받기, 의자가 차기');
});

test('초대받은 사람의 화면에는 몇 명이 앉을지와 두 가지 답만 있고, 돈 이야기는 없다', () => {
  const page = at('seat/');
  const main = mainOf(page.html);
  assert.deepEqual([...main.matchAll(/<input type="radio" name="n" value="(\d)"/g)].map((m) => m[1]), ['1', '2', '3', '4']);
  assert.ok(main.includes('data-act="sit"') && main.includes('data-act="decline"'));
  for (const word of ['보증인원', '식대', '밥값', '빈 의자값', '원을']) assert.ok(!main.includes(word), `초대장에 ‘${word}’이 있습니다`);
  assert.ok(!/\d,\d{3}원/.test(main), '초대장에 금액이 있습니다');
  assert.ok(!page.html.includes('<nav aria-label="주요 메뉴">'), '초대장에는 메뉴를 두지 않습니다');
  assert.ok(main.includes('이름과 연락처는 묻지 않'));
});

test('초대장 그림에는 의자가 사람 수만큼 있고, 앉기로 하면 종이에 적힌 말이 바뀐다', () => {
  const count = (svg) => (svg.match(/class="rc"/g) ?? []).length;
  for (const n of [1, 2, 3, 4]) assert.equal(count(seatPicture({ n })), n);
  assert.ok(seatPicture({ n: 1 }).includes('비어 있어요') && !seatPicture({ n: 1 }).includes('내 자리'));
  const mine = seatPicture({ n: 1, taken: true });
  assert.ok(mine.includes('내 자리') && !mine.includes('비어 있어요'));
  assert.notEqual(seatPicture({ n: 1, taken: true, side: 'g' }), seatPicture({ n: 1, taken: true, side: 'b' }), '어느 쪽 손님인지에 따라 방석 색이 다릅니다');
});

test('초대장의 공유 그림에는 의자 하나와 초대하는 말만 있다', () => {
  const { og } = at('seat/');
  const svg = ogSvg(og);
  assert.equal((svg.match(/class="rc"/g) ?? []).length, 1);
  assert.ok(svg.includes('비어 있어요'));
  assert.ok(!svg.includes('빈 의자값') && !svg.includes('한국소비자원') && !svg.includes('빈 의자 20개'));
});

const flags = (on = {}) => ({ guarantee: false, pay: false, adjust: false, sides: false, tickets: false, mealAmount: false, ...on });
const [m1, m2] = data.models.map((m) => m.model_id);
const region = data.regions[0];
const clashWeek = {
  week_start: '2026-12-20',
  questions: { [region.question.slug]: [{ model_id: m1, status: 'ok', flags: flags({ guarantee: true }) }] },
  clash: {
    compared: 9,
    rows: [
      { slug: '가나홀', name: '가나홀', question: region.question.slug, gap: 62000, low: { model_id: m1, price: [48000], about: false }, high: { model_id: m2, price: [110000], about: false } },
      { slug: '다라홀', name: '다라홀', question: region.question.slug, gap: 42001, low: { model_id: m2, price: [30000], about: true }, high: { model_id: m1, price: [82000], about: false } },
    ],
  },
};

test('같은 예식장을 두고 AI끼리 다르게 말한 식대를, 누가 얼마라고 했는지와 200명일 때의 차이로 보여 준다', () => {
  const weeks = [clashWeek];
  const c = makeContext({ kca, press, data, site, weeks });
  const { html } = at('', buildPages(c));
  const part = pick(html, /(<section class="wrap clash"[\s\S]*?<\/section>)/);
  assert.ok(part.includes(`${c.recent.clash.compared}번`) && part.includes(`${c.recent.clash.count}번`));
  const row = part.split('<li').find((x) => x.includes('가나홀'));
  for (const word of ['48,000원', '110,000원', c.modelName(m1), c.modelName(m2), '12,400,000원', `/ko-kr/q/${region.question.slug}`, `/ko-kr/e/${encodeURIComponent('가나홀')}`]) assert.ok(row.includes(word), word);
  const about = part.split('<li').find((x) => x.includes('다라홀'));
  assert.ok(about.includes('3만 원대') && about.includes('8,400,000원'), '“3만 원대”는 39,999원까지로 보고 적어도 얼마인지 셉니다');
  assert.ok(part.includes('확인된 값이 아닙니다') && part.includes('출처: GenRank.com'));
  // 어긋난 곳이 하나도 없으면 이 자리를 만들지 않습니다.
  const calm = structuredClone(data);
  for (const q of [...calm.questions, ...calm.regions.map((r) => r.question)]) for (const h of q.halls) h.said = [];
  assert.ok(!at('', buildPages(makeContext({ kca, press, data: calm, site }))).html.includes('class="wrap clash"'));
});

test('AI끼리 식대를 다르게 말한 예식장의 페이지에는 그 주에 누가 얼마라고 했는지 적는다', () => {
  const hall = makeContext({ kca, press, data, site }).halls[0];
  const [row] = clashWeek.clash.rows;
  const weeks = [{ ...clashWeek, clash: { compared: 9, rows: [{ ...row, slug: hall.slug, name: hall.name }] } }];
  const c = makeContext({ kca, press, data, site, weeks });
  const list = buildPages(c);
  const words = `12월 20일 주에는 같은 질문에 AI마다 다른 식대를 말했습니다. ${c.modelName(m1)} 48,000원, ${c.modelName(m2)} 110,000원. 200명이면 적어도 12,400,000원 차이입니다.`;
  const path = `hall/${encodeURIComponent(hall.slug)}/`;
  const page = list.find((p) => p.path === path || p.path === `hall/${hall.slug}/`);
  assert.ok(page.html.includes(words), '예식장 페이지에 다른 식대가 없습니다');
  const home = at('', list).html;
  const item = pick(home, /(<ul class="rows clash-list">[\s\S]*?<\/ul>)/);
  assert.ok(item.includes(`href="${site.base}${path}"`), '홈의 이름에서 그 예식장 페이지로 가는 링크가 없습니다');
});

test('홈은 AI마다 몇 편에서 말했는지 보여 주고, 보증인원을 가장 자주 말한 AI도 드물게 알려 줬다고 적는다', () => {
  const c = makeContext({ kca, press, data, site });
  const band = pick(at('').html, /(<section class="band"[\s\S]*?<\/section>)/);
  const table = pick(band, /(<table class="flags flags-3">[\s\S]*?<\/table>)/);
  assert.equal((table.match(/<th scope="row">/g) ?? []).length, c.recent.models.size);
  const [top] = [...c.recent.models].sort((a, b) => b[1].flags.guarantee - a[1].flags.guarantee);
  assert.ok(band.includes(`${c.modelName(top[0])}`) && band.includes(`${top[1].flags.guarantee}편`));
});

test('GenRank로 가는 링크의 글은 어느 페이지인지 말한다', () => {
  for (const p of pages) {
    for (const m of p.html.matchAll(/<a[^>]* href="https:\/\/www\.genrank\.com\/ko-kr\/([ceq])\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
      const text = m[2].replace(/<[^>]+>/g, '');
      assert.ok(text.includes('GenRank.com'), `${p.path || '홈'}: ${text}`);
      assert.match(text, { c: /분류|순위/, e: /페이지/, q: /질문/ }[m[1]], `${p.path || '홈'}: ${text}`);
    }
  }
});

test('지역 자료를 불러오는 동안, 오래 걸릴 때, 받지 못했을 때, 비었을 때 보여 줄 글이 처음 HTML에 있다', () => {
  const { html } = at('');
  const say = Object.fromEntries([...html.matchAll(/<template data-say="(\w+)">([\s\S]*?)<\/template>/g)].map((m) => [m[1], m[2]]));
  assert.match(say.loading, /불러오는 중/);
  assert.match(say.slow, /오래 걸립니다/);
  assert.match(say.timeout, /15초/);
  assert.match(say.timeout, /data-retry[^>]*>다시 불러오기/);
  assert.match(say.failed, /불러오지 못했습니다/);
  assert.match(say.failed, /data-retry[^>]*>다시 불러오기/);
  assert.match(say.empty, /이름이 나오지 않았습니다/);
});
