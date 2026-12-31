// 페이지 만들기. buildPages(ctx)가 { path, html, og } 목록을 돌려줍니다.

import { createHash } from 'node:crypto';
import { ENOUGH } from '../lib/basis.mjs';
import { emptyChairs, won, DEFAULT_STATE } from '../lib/calc.mjs';
import { moreWords } from '../lib/gap.mjs';
import { defaultsFor } from '../lib/kca.mjs';
import { FLAG_LABELS } from '../lib/mentions.mjs';
import { differs, figureWords, mergeSaid, saidWords } from '../lib/said.mjs';
import { askLive, sideName, toldWords } from '../lib/words.mjs';
import { seatPicture } from '../lib/room.mjs';
import {
  shell, shortSource, crumbs, crumbsLd, calculator, moreLine, gapSection, livingBlock, inviteBlock, clashSection, clashLine, loadingWords, asksBlock, answersPicture, weeksPicture, againBlock, saidList, sourceLine, hallList, shownHalls, shownNote, myHalls, dataNotice,
  esc, num, seg, href, absUrl, links, dateWords,
} from './parts.mjs';

const hash = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 10);

/**
 * 처음 보여 줄 예시 숫자. 보증인원과 식대를 받아 하객을 보증인원의 90%로 둡니다.
 * 소비자원 조사에서 예식장 350곳 중 294곳이 "모자랄 때도 90% 이상은 온다"고 답했기 때문입니다.
 */
export function exampleState({ guarantee, mealPrice }) {
  const five = (n) => Math.round(n / 5) * 5;
  const guests = five(guarantee * 0.9);
  const groom = five(guests * 0.47);
  return { ...DEFAULT_STATE, groom, bride: guests - groom, guarantee, mealPrice };
}

/** 지역 묶음의 계산기: AI가 말한 예식장의 가운데 값으로 시작하고, 그런 예식장이 모자라면 조사한 중간값으로 시작합니다. */
function groupStart(ctx, group) {
  const { basis, guarantee, mealPrice } = ctx.startOf(group);
  const { name } = ctx.groups[group];
  return {
    basis,
    state: exampleState({ guarantee, mealPrice }),
    what: basis === 'ai' ? `AI가 말한 ${name} 예식장의 가운데 값` : `${name} 중간값`,
  };
}

/** 지역 질문의 최근 4주 답. 여러 주의 기록이 없으면 null */
const recentOf = (ctx, slug) => (ctx.recent?.weeks.length > 1 ? ctx.recent.questions.get(slug) ?? null : null);

const groupWords = (key, kca) => (key === 'gyeongin' ? '경기·인천' : key === 'metro' ? '부산·대구·대전·울산·전남광주' : key === 'other' ? '그 밖의 지역' : kca.groups[key]?.label ?? '전국');

function modelNames(ctx) {
  const names = (ctx.data?.models ?? []).map((m) => m.name).filter(Boolean);
  return names.length ? `${names.join(', ')} ${names.length}곳` : 'AI 여섯 곳';
}

function pressCite(ctx, page) {
  const s = ctx.press.source;
  return `<a href="${esc(s.url)}" rel="noopener">${esc(s.publisher)} 보도자료</a> ${dateWords(s.date)}, ${page}쪽`;
}

function whySection(ctx) {
  const f = ctx.press.facts;
  return `<section class="wrap why" aria-labelledby="why-h">
<h2 id="why-h">보증인원은 대개 줄여 주지 않습니다</h2>
<dl class="facts">
<div><dt>${f.cannot_lower.asked}곳 중 ${f.cannot_lower.fixed}곳</dt><dd>결혼식장이 처음 계약한 최소보증인원을 나중에 낮출 수 없다고 답했습니다. 낮출 수 있다는 ${f.can_lower.halls}곳 가운데 ${f.can_lower.raise_meal_price}곳은 낮추면 1인 식대를 올린다고 했습니다. <span class="cite">${pressCite(ctx, f.cannot_lower.page)}</span></dd></div>
<div><dt>${f.paid_for_absent.asked}명 중 ${f.paid_for_absent.count}명</dt><dd>예식장을 계약해 본 사람이 하객이 적게 왔는데도 보증인원만큼 식대를 냈다고 답했습니다. <span class="cite">${pressCite(ctx, f.paid_for_absent.page)}</span></dd></div>
</dl>
<details class="more"><summary>조사에서 나온 숫자 두 가지 더 보기</summary>
<dl class="facts">
<div><dt>${f.split_guarantee.inspected}곳 중 ${f.split_guarantee.applied}곳</dt><dd>따로 세는 것으로 의심돼 현장 조사한 예식장 가운데 실제로 신랑·신부 쪽을 따로 세던 곳입니다. 상담 때 미리 알린 곳은 ${f.split_guarantee.told_at_consult}곳이었습니다. <span class="cite">${pressCite(ctx, f.split_guarantee.page)}</span></dd></div>
<div><dt>${f.turnout.asked}곳 중 ${f.turnout.ninety_or_more}곳</dt><dd>하객이 모자랄 때도 보증인원의 90% 이상은 온다고 답했습니다. 보증 200명이면 빈 의자가 스무 개 안쪽인 경우가 많다는 뜻입니다. <span class="cite">${pressCite(ctx, f.turnout.page)}</span></dd></div>
</dl></details>
</section>`;
}

/** 답에 나온 말과 그 말을 한 답의 수. */
function flagRows(t) {
  const rows = [
    ['guarantee', '보증인원'],
    ['mealAmount', '식대 금액'],
    ['pay', '하객이 덜 와도 낸다는 설명'],
    ['adjust', '보증인원을 조정할 수 있는지'],
    ['sides', '양가를 합쳐 세는지'],
    ['tickets', '남은 식권 정산'],
  ];
  return `<table class="flags"><caption class="sr-only">AI 답에 나온 말과 그 말을 한 답의 수</caption><thead><tr><th scope="col">답에 나온 말</th><th scope="col">말한 답</th></tr></thead><tbody>${rows.map(([k, label]) => `<tr><th scope="row">${label}</th><td>${num(t.flags[k])}편<span class="of"> / ${num(t.answers)}편</span></td></tr>`).join('')}</tbody></table>`;
}

/** 최근 4주 동안 AI마다 보증인원을 말한 답과 덜 와도 낸다고 알려 준 답. */
function byModelTable(ctx) {
  const rows = [...(ctx.recent?.models ?? [])]
    .map(([id, t]) => ({ name: ctx.modelName(id), answers: t.answers, said: t.flags.guarantee, pay: t.flags.pay }))
    .filter((r) => r.answers > 0)
    .sort((a, b) => b.said - a.said);
  if (!rows.length) return '';
  return `<table class="flags flags-3"><caption class="sr-only">AI마다 보증인원을 말한 답과 덜 와도 낸다고 알려 준 답의 수</caption><thead><tr><th scope="col">AI</th><th scope="col">보증인원</th><th scope="col">덜 와도 낸다</th></tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${esc(r.name)}<span class="of">답 ${num(r.answers)}편</span></th><td>${num(r.said)}편</td><td>${num(r.pay)}편</td></tr>`).join('')}</tbody></table>`;
}

/** 질문 이름마다 질문 글과, 그 질문을 다룬 이 사이트의 주소. */
const askedWhere = (ctx) => new Map([
  ...(ctx.data?.questions ?? []).map((q) => [q.slug, { text: q.text, path: `q/${seg(q.slug)}/` }]),
  ...(ctx.data?.regions ?? []).map((r) => [r.question.slug, { text: r.question.text, path: `r/${seg(r.slug)}/` }]),
]);

/** 보증인원을 가장 자주 말한 AI도 덜 와도 낸다고는 드물게 알려 줬다는 한 문장. */
function topModelWords(ctx) {
  const [id, t] = [...ctx.recent.models].sort((a, b) => b[1].flags.guarantee - a[1].flags.guarantee)[0] ?? [];
  if (!t?.flags.guarantee) return '';
  return `‘보증인원’을 가장 많이 말한 AI는 ${esc(ctx.modelName(id))}입니다. 답 ${num(t.answers)}편 중 ${num(t.flags.guarantee)}편에서 말했지만, 덜 와도 낸다고 알려 준 답은 ${t.flags.pay ? `${num(t.flags.pay)}편입니다` : '없습니다'}.`;
}

/** 하객이 덜 와도 낸다고 알려 준 답을 최근 주부터 모읍니다. 이 문장은 홈에 그대로 보여 줍니다. */
function payAnswers(ctx) {
  const where = askedWhere(ctx);
  return (ctx.recent?.told ?? []).filter((a) => where.has(a.slug)).map((a) => ({ ...a, ...where.get(a.slug), model: ctx.modelName(a.model_id) }));
}

const weekName = (ymd) => { const [, m, d] = String(ymd).split('-').map(Number); return `${m}월 ${d}일 주`; };

function factSection(ctx, state) {
  const d = ctx.data;
  if (!d || !d.tally?.all?.answers) {
    return `<section class="band" aria-labelledby="fact-h"><div class="wrap">
<h2 id="fact-h">AI에게 웨딩홀을 물으면 빈 의자값을 알려 줄까요</h2>
${dataNotice(ctx)}
<p class="prose">자료를 받으면 이 자리에 ${modelNames(ctx)}의 답 가운데 하객이 덜 와도 낸다고 알려 준 답이 몇 편인지 적습니다.</p>
<p class="src"><strong>출처: GenRank.com</strong> <a href="${links.category(ctx.leaf)}" rel="noopener">GenRank.com 웨딩홀 분류 보기</a></p>
</div></section>`;
  }
  const { total: t, weeks, from } = ctx.recent;
  const many = weeks.length > 1;
  const told = payAnswers(ctx);
  const nq = d.questions.length;
  const nr = d.regions.length;
  const quiet = d.regions.filter((r) => !ctx.recent.questions.get(r.question.slug)?.flags.pay).length;
  const row = (a) => `<li class="pay"><b>${esc(a.model)}</b>${a.quote ? `<q>${esc(a.quote)}</q>` : ''}<span class="from">${many ? `${weekName(a.week_start)}, ` : ''}<a href="${href(ctx, a.path)}">“${esc(a.text)}”</a>에 답하며</span><a class="ext" href="${links.question(a.slug)}" rel="noopener">GenRank.com에서 이 질문 보기</a></li>`;
  return `<section class="band" aria-labelledby="fact-h"><div class="wrap pair">
<h2 id="fact-h">AI 답 ${num(t.answers)}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${t.flags.pay ? `${num(t.flags.pay)}편입니다` : '없습니다'}</h2>
<p class="prose">${many ? `최근 ${weeks.length}주 동안 ` : ''}${modelNames(ctx)}에 웨딩홀을 묻는 질문 ${num(nq + nr)}개(전국 ${num(nq)}개, 지역 ${num(nr)}개)를 ${many ? '매주 ' : ''}물어 받은 답입니다. ‘보증인원’이라는 말은 ${num(t.flags.guarantee)}편에 나오지만, 그보다 적게 오면 어떻게 되는지는 거의 말하지 않았습니다. 양가를 합쳐 세는지 말한 답은 ${num(t.flags.sides)}편, 남은 식권을 어떻게 하는지 말한 답은 ${num(t.flags.tickets)}편입니다. 지역 ${num(nr)}곳 가운데 ${num(quiet)}곳에서는 한 편도 알려 주지 않았습니다.</p>
${many ? weeksPicture(ctx.recent) : answersPicture(t)}
<div class="told">${told.length ? `<h3>알려 준 답 ${num(told.length)}편</h3>
<p class="hint">“하객이 적으면 부담이 된다”처럼 돌려 말한 답까지 넣었습니다.</p>
<ul class="rows said">${told.slice(0, 3).map(row).join('')}</ul>${told.length > 3 ? `<details class="more"><summary>나머지 ${num(told.length - 3)}편 더 보기</summary><ul class="rows said">${told.slice(3).map(row).join('')}</ul></details>` : ''}` : ''}
${sourceLine(from, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류 보기' }, { href: href(ctx, `c/${seg(ctx.leaf)}/`), text: '질문마다 나온 답 보기' }], weeks.length)}
${dataNotice(ctx)}</div>
<div class="by-ai"><h3>AI마다 센 결과</h3>
<p class="prose">${topModelWords(ctx)}</p>
${byModelTable(ctx)}</div>
${againBlock(state, '', { fold: true })}
</div></section>`;
}

function regionsBySido(ctx) {
  const groups = new Map();
  for (const r of ctx.data?.regions ?? []) {
    const key = r.parent?.name ?? r.name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return groups;
}

/** 지역 이름 옆 숫자가 무엇인지 알리는 말. */
const countsNote = (ctx) => (ctx.recent?.weeks.length > 1
  ? `지역 이름 옆은 최근 ${ctx.recent.weeks.length}주 동안 하객이 덜 와도 낸다고 알려 준 답의 수입니다.`
  : '지역 이름 옆은 하객이 덜 와도 낸다고 알려 준 답의 수입니다.');

function regionLinks(ctx, { counts = false } = {}) {
  const groups = regionsBySido(ctx);
  if (!groups.size) return '<p class="empty">지역 질문 자료를 아직 받지 못했습니다.</p>';
  return `<div class="sido-list">${[...groups].map(([sido, list]) => `<section><h3>${esc(sido)}</h3><ul>${list.map((r) => {
    const s = ctx.recent.questions.get(r.question.slug);
    return `<li><a href="${href(ctx, `r/${seg(r.slug)}/`)}">${esc(r.short_name ?? r.name)}</a>${counts && s ? `<span class="count${s.flags.pay ? ' some' : ''}">${num(s.answers)}편 중 ${num(s.flags.pay)}편</span>` : ''}</li>`;
  }).join('')}</ul></section>`).join('')}</div>`;
}

const SIDO = { 충청북도: '충북', 충청남도: '충남', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남' };
/** '서구'처럼 여러 곳에 있는 이름이 헷갈리지 않게 시·도를 앞에 붙인 짧은 이름. */
function placeName(r) {
  const sido = r.parent?.name;
  if (!sido) return r.name.replace(/(?:특별자치시|특별자치도|통합특별시|특별시|광역시)$/, '');
  return `${SIDO[sido] ?? sido.slice(0, 2)} ${r.short_name ?? r.name}`;
}

/** AI가 숫자를 많이 말한 지역. 고르기 단추로 앞에 내놓습니다. */
function busyRegions(ctx, n = 4) {
  return (ctx.data?.regions ?? [])
    .map((r) => ({ r, k: shownHalls(r.question.halls, ctx.limits.listPerRegion, ctx.limits.saidExtra).filter((h) => h.said?.length).length }))
    .filter((x) => x.k > 0)
    .sort((a, b) => b.k - a.k)
    .slice(0, n)
    .map((x) => x.r);
}

function callSection(ctx) {
  const regions = ctx.data?.regions ?? [];
  const quick = busyRegions(ctx);
  const options = regions.map((r) => `<option value="${esc(r.slug)}">${esc(r.name)}</option>`).join('');
  return `<section class="wrap call" id="call" aria-labelledby="call-h">
<h2 id="call-h">${regions.length ? 'AI가 이름을 댄 웨딩홀에 전화해서 적어 두기' : '알아보는 웨딩홀에 전화해서 적어 두기'}</h2>
<p class="prose">${regions.length ? '지역을 고르면 AI가 그 지역 웨딩홀을 묻는 질문에 이름을 댄 곳이 나옵니다. ' : '알아보는 홀 이름을 적어 넣으세요. '}전화해서 들은 보증인원과 식대를 적으면, 위에 넣은 하객 수로 홀마다 빈 의자값을 계산합니다.${regions.length ? ' AI가 숫자를 말한 곳은 그 숫자로 먼저 계산해 둡니다.' : ''} 적은 숫자는 이 기기에만 남습니다.</p>
${regions.length ? `<div class="field field-select"><label for="region-pick">지역</label><select id="region-pick" data-region-pick><option value="">지역을 고르세요</option>${options}</select></div>
${quick.length ? `<div class="quick"><p class="hint">AI가 숫자를 많이 말한 지역</p>${quick.map((r) => `<button type="button" class="chip" data-region="${esc(r.slug)}">${esc(placeName(r))}</button>`).join('')}</div>` : ''}
<div class="region-out" data-region-out aria-live="polite"><p class="empty">아직 고른 지역이 없습니다. 고르면 AI가 이름을 댄 곳이 여기에 나옵니다.</p></div>
${loadingWords}` : dataNotice(ctx)}
${myHalls}
</section>`;
}

function homePage(ctx) {
  const { state, basis } = groupStart(ctx, 'national');
  const r = emptyChairs(state);
  const title = '빈 의자값: 하객이 덜 오면 내는 웨딩홀 식대 계산';
  const t = ctx.recent?.total.answers ? ctx.recent.total : null;
  const description = `하객 ${r.attending}명이 올 때 ${state.guarantee}명으로 계약하면 빈 의자 ${r.emptySeats}개, ${won(r.emptyCost)}. ${ctx.widest ? `${moreWords(state, ctx.groups[ctx.widest.key])}. ` : ''}그 의자를 카메라로 우리 집에 놓아 보세요. ${t ? `웨딩홀을 물은 AI 답 ${num(t.answers)}편 가운데 덜 와도 낸다고 알려 준 답은 ${num(t.flags.pay)}편입니다.` : '서명하기 전에 예식장에 물어볼 세 가지도 있습니다.'}`;
  const body = `<section class="hero wrap">
<h1 data-out="h1">하객이 덜 오면<br>빈 의자 값도 냅니다</h1>
<p class="lead" data-out="lead">적게 와도 계약서의 <span class="nb">‘보증인원’만큼</span> 식대를 냅니다.${t ? ` AI 답 ${num(t.answers)}편 중 이 말을 해 준 답은 ${t.flags.pay ? `<a href="#fact-h">${num(t.flags.pay)}편</a>입니다.` : '없습니다.'}` : ' 서명하기 전에 빈 의자가 몇 개인지, 얼마인지 세어 보세요.'}</p>
${t ? shortSource(ctx) : ''}
<ul class="back" data-back role="status" hidden></ul>
</section>
<section class="wrap">${calculator(ctx, { state, basis, group: 'national', pageKey: 'home', lead: '내 숫자로 바꿔 보세요.', more: moreLine(ctx, state) })}</section>
${inviteBlock(ctx, state)}
${ctx.data ? gapSection(ctx, state) : ''}
${livingBlock(state)}
${factSection(ctx, state)}
${clashSection(ctx, (slug) => askedWhere(ctx).get(slug)?.text ?? '웨딩홀 추천')}
${callSection(ctx)}
<div class="wrap">${asksBlock(ctx)}</div>
${ctx.data?.regions?.length ? `<section class="wrap regions" aria-labelledby="regions-h">
<h2 id="regions-h">지역별로 보기</h2>
<p class="prose">지역마다 AI가 이름을 댄 곳, AI가 말한 숫자, 최근 답에서 센 결과가 있습니다.</p>
<ul class="inline-links">${busyRegions(ctx, 8).map((r) => `<li><a href="${href(ctx, `r/${seg(r.slug)}/`)}">${esc(placeName(r))}</a></li>`).join('')}</ul>
<details class="more all-regions"><summary>지역 ${num(ctx.data.regions.length)}곳 모두 보기</summary>
${regionLinks(ctx)}
</details>
</section>` : ''}
${whySection(ctx)}`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: '빈 의자값',
    url: absUrl(ctx),
    description,
    inLanguage: 'ko',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
  };
  return {
    path: '',
    html: shell(ctx, { title, description, path: '', ogImage: 'og/home.png', body, jsonld }),
    og: { file: 'og/home.png', title: '하객이 덜 오면\n빈 의자 값도 냅니다', line: `보증 ${state.guarantee}명에 ${r.attending}명이 오면 ${won(r.emptyCost)}`, state, picture: 'living' },
  };
}

function regionsIndexPage(ctx) {
  const n = ctx.data?.regions?.length ?? 0;
  const t = ctx.data?.tally?.regional;
  const title = `지역별 웨딩홀 질문 ${n}개와 빈 의자값`;
  const description = t?.answers
    ? `AI에게 지역 웨딩홀을 물은 답 ${num(t.answers)}편 가운데 보증인원을 말한 답은 ${num(t.flags.guarantee)}편, 하객이 덜 와도 낸다고 알려 준 답은 ${num(t.flags.pay)}편. 지역을 골라 AI가 이름을 댄 곳과 빈 의자값을 보세요.`
    : '지역을 골라 AI가 이름을 댄 웨딩홀과 그 지역 묶음의 가운데 값으로 계산한 빈 의자값 예시를 보세요.';
  const trail = [{ text: '지역별', path: 'r/' }];
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>지역별 웨딩홀 질문과 빈 의자값</h1>
<p class="lead">${t?.answers ? `AI에게 “○○ 웨딩홀 추천해 줘”라고 지역마다 물었습니다. ${toldWords(t.answers, t.flags.guarantee, t.flags.pay)}` : '지역마다 AI가 이름을 댄 웨딩홀을 모았습니다.'} 지역을 고르면 AI가 말한 그 지역 묶음의 가운데 값으로 계산한 예시가 나옵니다.</p>
${ctx.data ? sourceLine(ctx.data.regional_week_start, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류 보기' }]) : ''}
${dataNotice(ctx)}
</section>
<section class="wrap regions"><p class="prose">${countsNote(ctx)}</p>
${regionLinks(ctx, { counts: true })}
${ctx.recent ? sourceLine(ctx.recent.from, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류에서 지역별 답 보기' }], ctx.recent.weeks.length) : ''}</section>`;
  return {
    path: 'r/',
    html: shell(ctx, { title, description, path: 'r/', ogImage: 'og/regions.png', body, current: 'regions', jsonld: crumbsLd(ctx, trail) }),
    og: { file: 'og/regions.png', title: '지역별 웨딩홀 질문과\n빈 의자값', line: n ? `AI가 답한 지역 질문 ${n}개` : '지역을 골라 계산해 보세요', state: groupStart(ctx, 'national').state },
  };
}

function regionPage(ctx, region) {
  const q = region.question;
  const answers = q.answers.filter((a) => a.status === 'ok');
  const k = answers.filter((a) => a.flags.guarantee).length;
  const { state, basis, what } = groupStart(ctx, region.group);
  const sum = recentOf(ctx, q.slug);
  const pay = answers.filter((a) => a.flags.pay).length;
  const halls = shownHalls(q.halls, ctx.limits.listPerRegion, ctx.limits.saidExtra);
  const priced = halls.filter((h) => h.said?.length).length;
  const title = `${region.name} 웨딩홀 보증인원과 빈 의자값`;
  const description = `${answers.length ? `AI에게 “${q.text}”를 물은 답 ${answers.length}편 가운데 보증인원을 말한 답은 ${k}편, 하객이 덜 와도 낸다고 알려 준 답은 ${pay}편.` : `AI에게 “${q.text}”를 물었지만 이번 측정 주에는 글로 된 답이 없었습니다.`} ${what}(보증 ${num(state.guarantee)}명, 1인 식대 ${won(state.mealPrice)})으로 하객이 덜 올 때 내는 돈을 계산해 보세요.`;
  const trail = [{ text: '지역별', path: 'r/' }, { text: region.name, path: `r/${seg(region.slug)}/` }];
  const siblings = (ctx.data.regions ?? []).filter((x) => x.slug !== region.slug && (x.parent?.slug ?? x.slug) === (region.parent?.slug ?? region.slug)).slice(0, 24);
  const src = sourceLine(q.week_start, [
    { href: links.question(q.slug), text: 'GenRank.com에서 이 질문의 답 원문 보기' },
    { href: links.regionCategory(ctx.leaf, region.slug), text: `GenRank.com ${region.short_name ?? region.name} 웨딩홀 순위` },
  ]);
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>${esc(region.name)} 웨딩홀, <span class="nb">하객이 덜 오면</span> <span class="nb">얼마를 더 낼까요</span></h1>
<p class="lead">AI에게 “${esc(q.text)}”라고 물었더니 ${halls.length ? `${num(q.hall_count)}곳의 이름이 나왔습니다. ` : ''}${answers.length ? toldWords(answers.length, k, pay) : '이번 측정 주에는 글로 된 답이 없었습니다.'}</p>
${sum?.answers ? `<p class="prose">최근 ${ctx.recent.weeks.length}주 동안 이 질문의 답 ${num(sum.answers)}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${sum.flags.pay ? `${num(sum.flags.pay)}편입니다` : '한 편도 없습니다'}.</p>` : ''}
${src}
${region.carried ? '<p class="notice" role="note">이 지역은 이번 주 자료를 아직 받지 못해 위에 적힌 측정 주의 자료를 보여 줍니다.</p>' : ''}
</section>
<section class="wrap">${calculator(ctx, { state, basis, group: region.group, pageKey: `r:${region.slug}`, lead: `${esc(what)}으로 시작합니다.` })}</section>
<section class="wrap call" id="call" aria-labelledby="call-h">
<h2 id="call-h">AI가 이름을 댄 곳에 전화해서 적어 두기</h2>
<p class="prose">${priced ? `AI가 이름을 댄 곳이고, ${num(priced)}곳은 보증인원이나 식대를 숫자로 말했습니다. 확인된 값이 아니니 전화해서 들은 숫자를 적어 견줘 보세요.` : 'AI가 이름을 댄 곳입니다. 가격이나 계약 조건을 조사한 목록이 아닙니다. 전화해서 들은 숫자를 적으세요.'} 위에 넣은 하객 수로 계산하고, 적은 숫자는 이 기기에만 남습니다.</p>
${hallList(ctx, halls, { state })}
${shownNote(q.hall_count, halls, ctx.limits.listPerRegion)}
${src}
${myHalls}
</section>
<section class="wrap" aria-labelledby="said-h">
<h2 id="said-h">이번 주 답이 말한 것</h2>
${saidList(q.answers)}
${src}
${againBlock(state, region.name)}
</section>
<div class="wrap">${asksBlock(ctx)}</div>
${siblings.length ? `<section class="wrap regions" aria-labelledby="near-h"><h2 id="near-h">${esc(region.parent?.name ?? '다른')} 지역 더 보기</h2><ul class="inline-links">${siblings.map((x) => `<li><a href="${href(ctx, `r/${seg(x.slug)}/`)}">${esc(x.short_name ?? x.name)}</a></li>`).join('')}</ul></section>` : ''}`;
  return {
    path: `r/${region.slug}/`,
    html: shell(ctx, { title, description, path: `r/${seg(region.slug)}/`, ogImage: `og/r-${region.slug}.png`, body, current: 'regions', jsonld: crumbsLd(ctx, trail) }),
    og: { file: `og/r-${region.slug}.png`, title: `${region.name} 웨딩홀\n빈 의자값`, line: `AI 답 ${answers.length}편 중 보증인원을 말한 답 ${k}편`, state },
    client: {
      file: `data/r/${region.slug}.json`,
      json: {
        slug: region.slug,
        name: region.name,
        group: region.group,
        week_start: q.week_start,
        question: { slug: q.slug, text: q.text },
        answers: answers.length,
        said: k,
        pay,
        halls: halls.map((h) => ({
          slug: h.slug,
          name: h.name,
          mentions: h.mentions,
          models: h.models,
          page: ctx.hallPages.has(h.slug),
          ...(h.said?.length ? { figures: h.said.map((x) => ({ ai: ctx.modelName(x.model_id), guarantee: x.guarantee, price: x.price, about: x.about })) } : {}),
        })),
      },
    },
  };
}

function hallPage(ctx, hall) {
  const first = hall.appearances[0];
  const regionApp = hall.appearances.find((a) => a.region);
  const region = regionApp ? ctx.data.regions.find((r) => r.slug === regionApp.region.slug) : null;
  const group = region?.group ?? 'national';
  const gw = groupWords(group, ctx.kca);
  const median = defaultsFor(group, ctx.kca);
  // AI가 말한 숫자가 있으면 그 숫자로 계산을 시작합니다.
  const ai = mergeSaid(hall.said);
  const words = saidWords(hall.said);
  const known = { guarantee: ai && !ai.wide ? ai.g : 0, mealPrice: ai?.p ?? 0 };
  const state = exampleState({ guarantee: known.guarantee || median.guarantee, mealPrice: known.mealPrice || median.mealPrice });
  const from = known.guarantee && known.mealPrice ? `AI가 말한 보증 ${num(known.guarantee)}명, 식대 ${won(known.mealPrice)}으로 시작합니다.`
    : known.guarantee ? `보증인원은 AI가 말한 ${num(known.guarantee)}명, 식대는 ${gw} 중간값으로 시작합니다.`
      : known.mealPrice ? `식대는 AI가 말한 ${won(known.mealPrice)}, 보증인원은 ${gw} 중간값으로 시작합니다.`
        : `${gw} 중간값으로 시작합니다. 이 홀의 숫자가 아닙니다.`;
  const own = Boolean(known.guarantee || known.mealPrice);
  const hint = own ? 'AI 답에 나온 숫자는 확인된 값이 아닙니다. 견적서를 받았다면 그 숫자로 바꾸세요.' : '';
  const counted = known.guarantee && known.mealPrice ? 'AI가 이 예식장에 대해 말한 숫자로 셌습니다.'
    : known.guarantee ? `보증인원은 AI가 말한 숫자, 식대는 ${gw} 중간값으로 셌습니다.`
      : known.mealPrice ? `식대는 AI가 말한 숫자, 보증인원은 ${gw} 중간값으로 셌습니다.` : '';
  const named = hall.appearances.flatMap((a) => a.answers);
  const k = named.filter((a) => a.flags.guarantee).length;
  const where = hall.appearances.map((a) => `“${a.text}”`).slice(0, 2).join(', ');
  const label = ctx.hallLabels.get(hall.slug) ?? hall.name;
  const title = words ? `${label} 보증인원과 식대, AI가 말한 숫자` : `${label} 계약 전에 물어볼 보증인원과 빈 의자값`;
  const description = words
    ? `AI가 ${label}에 대해 말한 숫자는 ${words}. 확인된 값이 아닙니다. 하객이 덜 오면 얼마를 내는지 계산하고, 전화해서 들은 보증인원과 식대를 적어 견줘 보세요.`
    : `AI가 ${where}에 ${label}의 이름을 댔습니다. 이번 주 그 답 ${named.length}편 가운데 보증인원을 말한 답은 ${k}편. 전화해서 들은 보증인원과 식대를 적고 빈 의자값을 계산해 보세요.`;
  const trail = region
    ? [{ text: '지역별', path: 'r/' }, { text: region.name, path: `r/${seg(region.slug)}/` }, { text: hall.name, path: `hall/${seg(hall.slug)}/` }]
    : [{ text: 'AI가 받은 질문', path: `c/${seg(ctx.leaf)}/` }, { text: hall.name, path: `hall/${seg(hall.slug)}/` }];
  const src = sourceLine(first.week_start, [{ href: links.entity(hall.slug), text: `GenRank.com ${hall.name} 페이지` }]);
  const quotes = (hall.said ?? []).filter((x) => x.quote).slice(0, 6);
  const others = named.filter((a) => a.flags.guarantee && a.snippets.guarantee).slice(0, 3);
  const row = { slug: hall.slug, name: hall.name, mentions: hall.mentions, models: Math.max(...hall.appearances.map((a) => a.models)), said: hall.said };
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>${esc(label)}에 전화하기 전에</h1>
<p class="lead">${words ? `AI가 말한 숫자는 ${esc(words)}입니다. ${differs(hall.said) ? 'AI마다 말한 숫자가 다릅니다.' : '확인된 값은 아닙니다.'}` : `AI가 ${esc(where)}에 이 이름을 댔습니다. 보증인원이나 식대를 숫자로 말한 답은 없었습니다.`}</p>
${src}
<p class="notice" role="note">이 페이지는 ${esc(hall.name)}의 가격이나 계약 조건을 조사한 것이 아닙니다. AI 답에 나온 말을 옮겼고, 틀릴 수 있습니다.</p>
</section>
<section class="wrap call" id="call" aria-labelledby="call-h">
<h2 id="call-h">들은 숫자를 적어 두세요</h2>
<p class="prose">전화해서 들은 보증인원과 식대를 적으면 아래에 넣은 하객 수로 빈 의자값을 계산합니다. 적은 숫자는 이 기기에만 남습니다.</p>
${hallList(ctx, [row], { linkPage: false, state })}
<p class="hint">한국소비자원이 조사한 ${esc(gw)} 중간값은 보증 ${num(median.guarantee)}명, 1인 식대 ${won(median.mealPrice)}입니다(${ctx.kca.monthLabel} 조회).</p>
${src}
${myHalls}
</section>
<section class="wrap">${calculator(ctx, { state, group, basis: null, pageKey: `hall:${hall.slug}`, lead: esc(from), hint, from: counted })}</section>
<section class="wrap" aria-labelledby="where-h">
<h2 id="where-h">AI가 한 말</h2>
${clashLine(ctx, hall.slug)}
${quotes.length ? `<ul class="rows said">${quotes.map((x) => `<li class="yes"><b>${esc(ctx.modelName(x.model_id))}</b><span>${esc(figureWords(x))}</span><q>${esc(x.quote)}</q><a class="ext" href="${links.question(x.question)}" rel="noopener">GenRank.com 질문 페이지에서 원문 보기</a></li>`).join('')}</ul>` : ''}
${!quotes.length && others.length ? `<p class="prose">이 이름이 나온 답에서 보증인원을 말한 문장입니다. 이 홀 이야기가 아닐 수 있습니다.</p><ul class="rows said">${others.map((a) => `<li class="yes"><b>${esc(a.model_name)}</b><q>${esc(a.snippets.guarantee)}</q></li>`).join('')}</ul>` : ''}
<h3>이 이름이 나온 질문</h3>
<ul class="rows where">${hall.appearances.map((a) => {
    const path = a.region ? `r/${seg(a.region.slug)}/` : `q/${seg(a.question)}/`;
    const who = a.named_by.map(ctx.modelName).join(', ');
    return `<li><a href="${href(ctx, path)}">“${esc(a.text)}”</a><span>4주 동안 ${num(a.mentions)}번${who ? `, ${esc(who)}` : ''}</span><a class="ext" href="${links.question(a.question)}" rel="noopener">GenRank.com 질문 페이지에서 원문 보기</a></li>`;
  }).join('')}</ul>
</section>
<div class="wrap">${asksBlock(ctx)}</div>`;
  const ogFile = `og/h/${hash(hall.slug)}.png`;
  return {
    path: `hall/${hall.slug}/`,
    html: shell(ctx, { title, description, path: `hall/${seg(hall.slug)}/`, ogImage: ogFile, body, jsonld: crumbsLd(ctx, trail) }),
    og: { file: ogFile, title: `${label}에\n전화하기 전에`, line: words ? `AI가 말한 숫자: ${words}` : '보증인원, 양가 합산, 남은 식권을 물어보세요', state },
  };
}

function questionPage(ctx, q) {
  const answers = q.answers.filter((a) => a.status === 'ok');
  const k = answers.filter((a) => a.flags.guarantee).length;
  const { state, basis, what } = groupStart(ctx, 'national');
  const pay = answers.filter((a) => a.flags.pay).length;
  const sum = recentOf(ctx, q.slug);
  const halls = shownHalls(q.halls, ctx.limits.listPerQuestion, ctx.limits.saidExtra);
  const asked = new Set(q.answers.map((a) => a.model_id)).size;
  const title = `“${q.text}” AI 답 ${answers.length}편은 빈 의자값을 알려 줬을까`;
  const description = `AI ${asked}곳에 “${q.text}”를 물은 답 ${answers.length}편 가운데 보증인원을 말한 답은 ${k}편, 하객이 덜 와도 낸다고 알려 준 답은 ${pay}편. 답마다 무엇을 말했는지와 이름이 나온 곳을 정리했습니다.`;
  const trail = [{ text: 'AI가 받은 질문', path: `c/${seg(ctx.leaf)}/` }, { text: q.text, path: `q/${seg(q.slug)}/` }];
  const src = sourceLine(q.week_start, [{ href: links.question(q.slug), text: 'GenRank.com에서 이 질문의 답 원문 보기' }]);
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>“${esc(q.text)}”에 AI는 빈 의자값을 알려 줬을까요</h1>
<p class="lead">${answers.length ? `AI ${asked}곳에 물었습니다. ${toldWords(answers.length, k, pay)}` : `AI ${asked}곳에 물었지만 이번 측정 주에는 글로 된 답이 없었습니다.`}</p>
${sum?.answers ? `<p class="prose">최근 ${ctx.recent.weeks.length}주 동안 이 질문의 답 ${num(sum.answers)}편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ${sum.flags.pay ? `${num(sum.flags.pay)}편입니다` : '한 편도 없습니다'}.</p>` : ''}
${src}
</section>
<section class="wrap" aria-labelledby="said-h">
<h2 id="said-h">답마다 말한 것</h2>
${saidList(q.answers)}
</section>
<section class="wrap call" id="call" aria-labelledby="call-h">
<h2 id="call-h">이 질문에 이름이 나온 곳</h2>
<p class="prose">AI가 이름을 댄 곳입니다. 가격이나 계약 조건을 조사한 목록이 아닙니다. 전화해서 들은 숫자를 적으면 아래 하객 수로 계산합니다.</p>
${hallList(ctx, halls, { state })}
${shownNote(q.hall_count, halls, ctx.limits.listPerQuestion)}
${src}
${myHalls}
</section>
<section class="wrap">${calculator(ctx, { state, basis, group: 'national', pageKey: `q:${q.slug}`, lead: `${esc(what)}으로 시작합니다.` })}</section>
<div class="wrap">${asksBlock(ctx)}</div>`;
  return {
    path: `q/${q.slug}/`,
    html: shell(ctx, { title, description, path: `q/${seg(q.slug)}/`, ogImage: `og/q-${hash(q.slug)}.png`, body, current: 'questions', jsonld: crumbsLd(ctx, trail) }),
    og: { file: `og/q-${hash(q.slug)}.png`, title: `“${q.text}”`, line: `AI 답 ${answers.length}편 중 덜 와도 낸다고 알려 준 답 ${pay}편`, state },
  };
}

function categoryPage(ctx) {
  const d = ctx.data;
  const qs = d?.questions ?? [];
  const t = d?.tally?.national;
  const catName = d?.category?.name_ko ?? '웨딩플래너 및 웨딩홀';
  const title = `AI가 받은 웨딩홀 질문 ${qs.length}개와 빈 의자값`;
  const description = t?.answers
    ? `GenRank.com ‘${catName}’ 분류에서 웨딩홀을 묻는 전국 질문 ${qs.length}개의 AI 답 ${num(t.answers)}편 가운데 보증인원을 말한 답은 ${num(t.flags.guarantee)}편, 하객이 덜 와도 낸다고 알려 준 답은 ${num(t.flags.pay)}편. 질문마다 어떤 답이 나왔는지 보세요.`
    : 'AI에게 웨딩홀을 묻는 질문마다 보증인원 이야기가 나왔는지 정리합니다.';
  const trail = [{ text: 'AI가 받은 질문', path: `c/${seg(ctx.leaf)}/` }];
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>AI가 받은 웨딩홀 질문 ${qs.length}개</h1>
<p class="lead">${t?.answers ? `전국 질문의 ${toldWords(t.answers, t.flags.guarantee, t.flags.pay)}` : '질문마다 AI 답에 보증인원이 나왔는지 정리합니다.'}</p>
${d ? sourceLine(d.week_start, [{ href: links.category(ctx.leaf), text: `GenRank.com ${catName} 분류 보기` }]) : ''}
${dataNotice(ctx)}
</section>
${t?.answers ? `<section class="wrap pair">${answersPicture(t)}${flagRows(t)}</section>` : ''}
${d ? `<section class="wrap" aria-labelledby="ai-h">
<h2 id="ai-h">AI마다 얼마나 말했나</h2>
<p class="prose">${ctx.recent.weeks.length > 1 ? `최근 ${ctx.recent.weeks.length}주 동안 ` : '이번 주에 '}전국 질문과 지역 질문에 나온 답을 AI별로 나눠 셌습니다. 새 측정 주가 나오면 달라집니다.</p>
${byModelTable(ctx)}
${sourceLine(ctx.recent.from, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류에서 AI별 답 보기' }], ctx.recent.weeks.length)}
</section>` : ''}
<section class="wrap" aria-labelledby="qs-h">
<h2 id="qs-h">전국 질문</h2>
${qs.length ? `<ul class="rows q-list">${qs.map((q) => {
    const a = q.answers.filter((x) => x.status === 'ok');
    const k = a.filter((x) => x.flags.guarantee).length;
    const p = a.filter((x) => x.flags.pay).length;
    return `<li><a href="${href(ctx, `q/${seg(q.slug)}/`)}">${esc(q.text)}</a><span>${toldWords(a.length, k, p)}</span><a class="ext" href="${links.question(q.slug)}" rel="noopener">GenRank.com 질문 페이지</a></li>`;
  }).join('')}</ul>` : '<p class="empty">질문 자료를 아직 받지 못했습니다.</p>'}
${d?.skipped_questions?.length ? `<p class="hint">같은 분류의 다른 질문 ${d.skipped_questions.length}개(${d.skipped_questions.map((s) => `“${esc(s)}”`).join(', ')})는 예식장 계약을 묻는 질문이 아니어서 세지 않았습니다.</p>` : ''}
</section>
<section class="wrap regions" aria-labelledby="rq-h">
<h2 id="rq-h">지역 질문 ${num(d?.regions?.length ?? 0)}개</h2>
<p class="prose">지역마다 “○○ 웨딩홀 추천해 줘”를 물은 답입니다. ${countsNote(ctx)}</p>
${regionLinks(ctx, { counts: true })}
</section>`;
  return {
    path: `c/${ctx.leaf}/`,
    html: shell(ctx, { title, description, path: `c/${seg(ctx.leaf)}/`, ogImage: 'og/questions.png', body, current: 'questions', jsonld: crumbsLd(ctx, trail) }),
    og: { file: 'og/questions.png', title: `AI가 받은\n웨딩홀 질문 ${qs.length}개`, line: t?.answers ? `답 ${num(t.answers)}편 중 덜 와도 낸다고 알려 준 답 ${num(t.flags.pay)}편` : '질문마다 보증인원이 나왔는지', state: groupStart(ctx, 'national').state },
  };
}

/** 지역 묶음마다 조사한 값과 AI가 말한 값. */
function groupTable(ctx) {
  const rows = Object.values(ctx.groups).map((n) => `<tr><th scope="row">${esc(n.name)}</th><td>${num(n.kca.guarantee)}</td><td>${n.ai ? `${num(n.ai.guarantee)}<br>(${num(n.ai.halls)}곳)` : '-'}</td><td>${num(n.kca.mealPrice)}</td><td>${n.ai ? `${num(n.ai.mealPrice)}<br>(${num(n.ai.priced)}곳)` : '-'}</td></tr>`).join('\n');
  return `<table class="plain nums"><thead><tr><th scope="col">지역 묶음</th><th scope="col">보증인원<wbr>(명) 조사</th><th scope="col">AI가 말함</th><th scope="col">1인 식대<wbr>(원) 조사</th><th scope="col">AI가 말함</th></tr></thead><tbody>
${rows}
</tbody></table>
<p class="hint">괄호 안은 그 숫자를 낸 예식장 수입니다. 측정 주 ${dateWords(ctx.data.week_start)}.</p>`;
}

function aboutPage(ctx) {
  const k = ctx.kca;
  const g = k.groups;
  const d = ctx.data;
  const title = '빈 의자값을 만든 방법과 한계';
  const description = '빈 의자값 계산식, AI 답에서 보증인원을 찾은 방법, GenRank.com과 한국소비자원 자료의 출처와 기준, 이 사이트가 알려 주지 못하는 것을 적었습니다.';
  const trail = [{ text: '만든 방법', path: 'about/' }];
  // 휴대폰에서도 옆으로 밀지 않고 보이게 지역 묶음을 줄로, 품목을 칸으로 둡니다.
  const row = (x) => `<tr><th scope="row">${esc(x.label).replaceAll('·', '·<wbr>')}</th><td>${num(x.min_guarantee)}</td><td>${num(Math.round(x.meal_per_person_manwon * 10000))}</td><td>${num(x.meal_total_manwon)}</td><td>${num(x.rental_manwon)}</td></tr>`;
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>만든 방법과 한계</h1>
<p class="lead">웨딩홀 계약서에 서명하기 전날, 하객이 덜 오면 내야 할 돈을 미리 세어 보려는 예비부부를 위해 만들었습니다.</p>
</section>
<section class="wrap doc">
<h2>계산하는 방법</h2>
<p>빈 의자값은 보증인원에서 올 하객을 뺀 수에 1인 식대를 곱한 값입니다. 하객이 보증인원보다 많으면 빈 의자값은 0원이고, 넘는 사람만큼 식대를 더 냅니다.</p>
<p>신랑 쪽과 신부 쪽을 따로 세는 계약(각보증)은 쪽마다 같은 계산을 해서 더합니다. 보증인원을 쪽마다 따로 적지 않았으면 반씩 나눕니다. 그래서 전체 하객이 보증인원을 넘어도 한쪽이 모자라면 그만큼 냅니다.</p>
<p>어린이 식대를 따로 받는 계약은 어린이 수에 어린이 식대를 곱해 더합니다.</p>
<p>봉사료, 부가세, 음주류, 답례품은 넣지 않았습니다. 계약서의 식대가 부가세를 뺀 값이면 실제로 내는 돈은 더 많습니다.</p>

<h2>AI 답을 읽은 방법</h2>
<p>GenRank.com은 매주 같은 질문을 ${modelNames(ctx)}에 묻고 답 원문과 이름이 나온 업체를 기록합니다. 이 사이트는 그 가운데 ‘${esc(d?.category?.name_ko ?? '웨딩플래너 및 웨딩홀')}’ 분류에서 웨딩홀이나 예식장을 묻는 전국 질문과 지역 질문의 답을 API로 받아 읽습니다.</p>
<p>답을 문장으로 나눈 뒤 정해 둔 낱말이 있는지 봅니다. 다른 AI에게 뜻을 풀게 하지 않으므로 누가 다시 세어도 같은 수가 나옵니다. 대신 “보증인원은 없습니다”라는 문장도 말한 답으로 셉니다.</p>
<table class="plain"><thead><tr><th scope="col">세는 말</th><th scope="col">찾는 낱말</th></tr></thead><tbody>
<tr><th scope="row">${FLAG_LABELS.guarantee}</th><td>보증인원, 최소 보증 인원, 지불보증, “보증 200명”처럼 보증 뒤에 인원수가 오는 말</td></tr>
<tr><th scope="row">${FLAG_LABELS.pay}</th><td>보증이나 하객을 말한 문장 안에 하객이 모자란다는 말(덜 오다, 적다, 안 오다, 하객 수와 무관하게, 보증인원이 더 많다)과 돈을 낸다는 말(내다, 부담, 손해, 지불, 차액)이 함께 있거나, 하객보다 많은 보증인원으로 금액을 셈한 말</td></tr>
<tr><th scope="row">${FLAG_LABELS.adjust}</th><td>인원 뒤 가까이에 조정, 조율, 협상, 변경, 유연, 줄이다, 낮추다</td></tr>
<tr><th scope="row">${FLAG_LABELS.sides}</th><td>각보증, 양가 뒤 가까이에 합산·따로·각각</td></tr>
<tr><th scope="row">${FLAG_LABELS.tickets}</th><td>식권 가까이에 남은, 미달, 정산, 환불, 대체, 답례품</td></tr>
<tr><th scope="row">${FLAG_LABELS.mealAmount}</th><td>식대·뷔페·식사·코스나 “1인당” 가까이에 “6만 원”처럼 금액이 있는 말</td></tr>
</tbody></table>
<p>‘덜 와도 낸다’에는 “하객이 적으면 부담이 된다”처럼 돌려 말한 답도 넣었습니다. “보증인원에 식대를 곱해 계산하라”거나 “하객이 적다면 보증인원을 확인하라”고만 한 답은 하객이 덜 왔을 때 돈을 낸다는 말이 없어 넣지 않았습니다.</p>
<p>규칙이 놓친 말투를 찾으려고 2026년 12월 네 주치 답에서 보증인원이 나온 문장 1,593개를 낱말 검색과 Claude로 훑었고, 빠진 말투를 규칙에 더했습니다.</p>
<p>답 원문은 이 사이트에 싣지 않습니다. 근거가 되는 짧은 문장(90자 이내)만 옮기고, 원문은 GenRank.com 질문 페이지로 잇습니다. 예식장도 질문마다 이름이 많이 나온 ${ctx.limits.listPerRegion}곳과 AI가 숫자를 말한 곳만 싣습니다.</p>
<h3>예식장마다 말한 숫자</h3>
<p>답이 예식장 이름 아래에 나눠 적은 덩어리나, 이름이 하나만 나온 문장에서 보증인원과 1인 식대를 읽습니다. 한 문장에 이름이 둘 이상이면 누구의 숫자인지 알 수 없어 버립니다. “100~400만 원”처럼 총액으로 보이는 금액도 버립니다.</p>
<p>AI마다 숫자가 다르면 가장 낮은 숫자로 계산합니다. 보증인원이 두 배 넘게 벌어지면 계산하지 않고 두 숫자를 그대로 보여 줍니다. 전화해서 들은 숫자를 적으면 그 숫자가 AI의 숫자를 대신합니다.</p>
<p>같은 주, 같은 질문에 답한 AI끼리 한 예식장의 1인 식대를 견줍니다. “7만 원대”는 79,999원까지로 보고, 두 AI가 말한 범위가 겹치면 같은 값으로 칩니다. 겹치지 않을 때만 다르다고 세고, 차이는 싼 쪽의 가장 큰 값에서 비싼 쪽의 가장 작은 값까지 잽니다.</p>
<p>AI가 이름을 댄 곳 목록에서는 동네 이름, 역 이름, ‘호텔’ 같은 일반 명사를 규칙으로 걸러 냅니다. 걸러 내지 못한 이름이나 잘못 걸러 낸 이름이 있을 수 있습니다.</p>
${d ? `<p>지금 보는 자료는 ${dateWords(d.week_start)}부터 한 주 동안 측정한 답입니다. 전국 질문 ${num(d.questions.length)}개와 지역 질문 ${num(d.regions.length)}개, 답 ${num(d.tally.all.answers)}편입니다. ${ctx.recent.weeks.length > 1 ? `홈의 집계와 AI별 표는 ${dateWords(ctx.recent.from)} 주부터 ${ctx.recent.weeks.length}주의 답 ${num(ctx.recent.total.answers)}편을 더했습니다. ` : ''}자료 옆마다 측정 주를 적어 둡니다.</p>` : '<p>아직 측정 자료를 받지 못했습니다.</p>'}
<p class="src"><strong>출처: GenRank.com</strong> <a href="${links.category(ctx.leaf)}" rel="noopener">GenRank.com 웨딩홀 분류</a> <a href="https://www.genrank.com/methodology" rel="noopener">측정 방법</a></p>

<h3>계산기의 처음 숫자</h3>
<p>계산기는 AI가 답에 적은 보증인원과 식대로 시작합니다. 예식장마다 숫자 하나(AI마다 다르면 가장 낮은 숫자)를 뽑아 지역 묶음별로 모으고, 작은 것부터 늘어놓아 가운데 값을 씁니다. 보증인원이 두 배 넘게 갈린 예식장은 보증인원에서 뺍니다. 숫자를 말한 예식장이 ${ENOUGH}곳보다 적은 묶음은 한국소비자원이 조사한 중간값으로 시작합니다. 계산기에서 두 가지를 바꿔 볼 수 있습니다.</p>
${ctx.data ? groupTable(ctx) : ''}

<h2>조사한 중간값의 출처</h2>
<p>AI가 말한 숫자와 견주는 값은 <a href="${esc(k.source.page_url)}" rel="noopener">한국소비자원 참가격 결혼서비스 통계</a>의 예식장 필수품목 ${k.basis}입니다. ${k.monthLabel} 조회 화면을 ${dateWords(k.source.read_at)}에 읽어 옮겨 적었습니다.</p>
<table class="plain nums"><thead><tr><th scope="col">지역 묶음</th><th scope="col">최소 보증인원<wbr>(명)</th><th scope="col">1인당 식대<wbr>(원)</th><th scope="col">식대 총액<wbr>(만 원)</th><th scope="col">대관료<wbr>(만 원)</th></tr></thead><tbody>
${[g.national, g.seoul, g.gyeongin, g.metro, g.other].map(row).join('\n')}
</tbody></table>
<p>${esc(k.membersNote)}</p>
<p>중간값은 조사에 들어온 계약의 가운데 값입니다. 특정 예식장의 가격이 아니므로, 견적서를 받았다면 그 숫자를 넣으세요.</p>

<h2>물어볼 세 가지의 근거</h2>
<p><a href="${esc(ctx.press.source.url)}" rel="noopener">${esc(ctx.press.source.publisher)} 보도자료 「${esc(ctx.press.source.title)}」</a>(${dateWords(ctx.press.source.date)}) ${ctx.press.facts.advice.page}쪽의 권고를 옮겨 적은 것입니다. 요지는 이렇습니다. ${esc(ctx.press.facts.advice.text)}는 것입니다.</p>
<p>계산기의 사례 단추 두 개도 같은 보도자료 ${ctx.press.cases.split.page}쪽의 피해 사례에서 사람 수를 가져왔습니다. 식대는 보도자료에 없어서 지금 넣어 둔 식대로 계산합니다.</p>

<h2>이 사이트가 알려 주지 못하는 것</h2>
<ul>
<li>특정 예식장의 실제 보증인원, 식대, 계약 조건. ‘AI가 말한 숫자’는 AI가 답에 적은 말이고 틀릴 수 있습니다. 전화해서 묻고 계약서로 확인해야 합니다.</li>
<li>AI가 이름을 댄 곳이 좋은 예식장인지. 이름이 나온 횟수만 셉니다.</li>
<li>다음 주의 AI 답. 같은 질문에도 답은 매주 달라집니다.</li>
</ul>

<h2>우리 집에 놓아 보기</h2>
<p>빈 의자를 실제 크기(높이 1.05m, 너비 47cm)로 셈해, 서 있는 자리에서 1.9m 앞부터 5.3m까지 둘러싸고 놓습니다. 휴대폰의 기울기 센서로 보는 쪽을 따라갑니다. 방의 크기나 가구를 재지는 않으므로 벽이나 가구와 겹쳐 놓이기도 합니다.</p>
<p>카메라 화면은 이 기기 안에서만 쓰고 저장하거나 보내지 않습니다. ‘사진으로 남기기’를 눌렀을 때만 사진 한 장을 만듭니다. 카메라가 없거나 허락하지 않으면 그림으로 그린 방에 놓습니다.</p>

<h2>빈 의자에 초대하기</h2>
<p>초대장 주소에는 신랑 쪽 손님인지 신부 쪽 손님인지와, 달력에 넣어 둔 예식 날짜만 담깁니다. 보증인원, 식대, 예식장 이름은 담지 않습니다. 받은 사람이 답장하면 앉을 사람 수와 답장마다 다른 표시가 주소에 담겨 돌아옵니다. 그 주소를 계산하던 브라우저에서 열면 하객 수에 더하고, 같은 답장을 두 번 열어도 한 번만 셉니다.</p>

<h2>내 숫자는 어디에 남나요</h2>
<p>넣은 하객 수, 들은 보증인원과 식대, 표시한 질문은 이 기기의 브라우저에만 저장됩니다. 서버로 보내지 않습니다. ‘보내기’를 누르거나 부모님께 하객 수를 여쭤볼 때는 숫자가 주소에 담겨, 받는 사람이 같은 계산을 볼 수 있습니다.</p>

<h2>만든 과정</h2>
<p>이 사이트는 Anthropic의 Claude Code(AI 코딩 도구)로 만들었습니다. 주제 조사와 제안, 코드, 화면, 문구를 AI가 썼습니다. 사람은 주제를 승인했고, 완성본을 보고 공개와 제출을 결정했습니다. 자료는 GenRank.com API와 위에 적은 공개 자료만 썼습니다.${ctx.site.repo ? ` 코드는 <a href="${esc(ctx.site.repo)}" rel="noopener">GitHub 저장소</a>에 있습니다.` : ''}</p>
</section>`;
  return {
    path: 'about/',
    html: shell(ctx, { title, description, path: 'about/', ogImage: 'og/about.png', body, current: 'about', jsonld: crumbsLd(ctx, trail) }),
    og: { file: 'og/about.png', title: '빈 의자값을\n만든 방법과 한계', line: 'GenRank.com과 한국소비자원 자료로 만들었습니다', state: groupStart(ctx, 'national').state },
  };
}

/** 부모님이 하객 수만 눌러 답장하는 화면. 누구에게 묻는지와 나머지 숫자는 주소에 담겨 옵니다. */
function askPage(ctx) {
  const state = groupStart(ctx, 'national').state;
  const title = '부모님께 하객 수 여쭤보기: 숫자만 눌러 답장';
  const description = '신랑 쪽이나 신부 쪽 부모님께 하객이 몇 분이나 오실지 여쭤보는 화면입니다. 숫자를 누르면 빈 의자값이 바로 바뀌고, 단추 하나로 답장을 보냅니다. 받은 사람의 계산기에는 그 숫자가 들어갑니다.';
  const trail = [{ text: '하객 수 여쭤보기', path: 'ask/' }];
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap askp" data-askp data-defaults='${esc(JSON.stringify(state))}'>
<h1><span data-out="askp-side">${sideName('b')}</span>에서는 <span class="nb">몇 분이나 오실까요</span></h1>
<p class="lead">예식장에 식사를 몇 사람분 부탁할지 정하려고 여쭙니다. 대강 세어 주셔도 됩니다.</p>
<div class="numbox numbox-l">
<button type="button" class="step" data-askp-step="-5" aria-label="5명 줄이기"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12"/></svg></button>
<input type="text" inputmode="numeric" autocomplete="off" value="${num(state.bride)}" data-askp-n aria-label="오실 하객 수">
<span class="unit" aria-hidden="true">명</span>
<button type="button" class="step" data-askp-step="5" aria-label="5명 늘리기"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12"/></svg></button>
</div>
<p class="askp-live" data-out="askp-live" role="status">${esc(askLive(emptyChairs(state)))}</p>
<button type="button" class="btn" data-act="reply">${num(state.bride)}명으로 답장하기</button>
<p class="status" data-out="askp-status" role="status" aria-live="polite"></p>
<p class="hint">누르면 이 숫자가 담긴 주소를 카카오톡이나 문자로 보낼 수 있습니다. 숫자는 그 주소에만 담기고 서버에는 남지 않습니다.</p>
</section>`;
  return {
    path: 'ask/',
    html: shell(ctx, { title, description, path: 'ask/', ogImage: 'og/ask.png', body, jsonld: crumbsLd(ctx, trail) }),
    og: { file: 'og/ask.png', title: '하객이 몇 분이나\n오실까요', line: '숫자만 눌러 답장해 주세요', state },
  };
}

/** 초대받은 사람이 앉을지 답하는 화면. 어느 쪽 손님인지와 예식 날짜만 주소에 담겨 옵니다. */
function seatPage(ctx) {
  const title = '자리를 하나 맡아 두었어요: 결혼식 초대장';
  const description = '올 수 있으면 ‘앉을게요’를 눌러 주세요. 단추 하나로 답장이 갑니다. 이름과 연락처는 묻지 않고, 앉을 사람 수는 답장 주소에만 담깁니다.';
  const trail = [{ text: '결혼식 초대장', path: 'seat/' }];
  const body = `<section class="hero wrap seat" data-seat>
<p class="notice" data-out="seat-try" role="note" hidden>받는 사람에게는 이렇게 보입니다. ‘앉을게요’를 누르면 그 답장을 열었을 때의 화면으로 넘어갑니다.</p>
<h1 data-out="seat-h">자리를 하나 맡아 두었어요</h1>
<p class="lead"><span data-out="seat-when" hidden></span> 식사도 준비되어 있으니 편하게 와서 앉아 주세요.</p>
<div class="seat-pic" data-out="seat-pic">${seatPicture({ n: 1 })}</div>
<fieldset class="seat-n"><legend>몇 분이 오시나요</legend>
<div class="seg">${[1, 2, 3, 4].map((n) => `<label><input type="radio" name="n" value="${n}"${n === 1 ? ' checked' : ''}><span>${n}명</span></label>`).join('')}</div>
</fieldset>
<div class="seat-acts"><button type="button" class="btn" data-act="sit">앉을게요</button><button type="button" class="btn btn-line" data-act="decline">이번엔 어려워요</button></div>
<p class="status" data-out="seat-status" role="status" aria-live="polite"></p>
<noscript><p class="notice">답장을 보내려면 자바스크립트를 켜 주세요. 초대한 분께 직접 답해 주셔도 됩니다.</p></noscript>
<p class="hint">누르면 답장을 카카오톡이나 문자로 보낼 수 있습니다. 이름과 연락처는 묻지 않고, 서버에 남는 것도 없습니다.</p>
<p class="seat-room"><button type="button" class="chip" data-seat-room><span data-label>이 의자를 내 방에 놓아 보기</span></button></p>
</section>`;
  return {
    path: 'seat/',
    html: shell(ctx, { title, description, path: 'seat/', ogImage: 'og/seat.png', body, jsonld: crumbsLd(ctx, trail), guest: true }),
    og: { file: 'og/seat.png', title: '자리를 하나\n맡아 두었어요', line: '올 수 있으면 눌러서 알려 주세요', picture: 'seat' },
  };
}

/** 시연 영상. 영상, 첫 그림, 장면 목록은 media/에 있고 scripts/film.mjs가 만듭니다. */
function filmPage(ctx) {
  const f = ctx.film;
  const total = Math.floor(f.seconds); // 재생기에 나오는 길이와 같게
  const length = [Math.floor(total / 60) && `${Math.floor(total / 60)}분`, total % 60 && `${total % 60}초`].filter(Boolean).join(' ');
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const file = 'demo-video/empty-chairs.mp4';
  const poster = 'demo-video/poster.jpg';
  const title = `빈 의자값 시연 영상: 휴대폰 화면에서 써 보는 ${length}`;
  const description = '하객이 덜 오면 내는 돈을 세고, 빈 의자를 방에 놓고, 부모님께 하객 수를 여쭤보고, AI가 이름을 댄 예식장을 견주는 모습을 휴대폰 크기 화면으로 처음부터 끝까지 보여 줍니다.';
  const trail = [{ text: '시연 영상', path: 'demo-video/' }];
  const body = `${crumbs(ctx, trail)}
<section class="hero wrap">
<h1>써 보는 영상</h1>
<p class="lead">휴대폰 크기 화면에서 단추를 누르고 숫자를 적는 모습을 ${length} 동안 보여 줍니다. 설명은 자막으로 나오고, 소리는 누르는 소리뿐입니다.</p>
</section>
<section class="wrap film" aria-labelledby="scenes-h">
<video controls playsinline preload="metadata" width="${Number(f.width)}" height="${Number(f.height)}" src="${href(ctx, file)}" poster="${href(ctx, poster)}" aria-label="빈 의자값 시연 영상"></video>
<div class="film-text">
<h2 id="scenes-h">영상에 나오는 장면</h2>
<ol class="scenes">${f.scenes.map((s) => `<li><time datetime="PT${Math.floor(s.at)}S">${clock(s.at)}</time><span>${esc(s.text)}</span></li>`).join('')}</ol>
<p class="hint">${dateWords(f.recorded_on)}에 사이트를 자동으로 눌러 가며 찍었습니다. AI 답의 집계와 예식장 이름은 그날 사이트에 나온 그대로입니다. 방은 카메라가 없는 컴퓨터에서 찍어 그림으로 나옵니다. 휴대폰에서는 카메라가 비추는 방에 놓입니다. ‘첫 번째 홀’과 ‘두 번째 홀’에 적는 숫자는 예시입니다.</p>
${sourceLine(f.week_from, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류 보기' }], f.weeks)}
<p class="actions"><a class="btn" href="${href(ctx)}">내 숫자로 계산해 보기</a></p>
</div>
</section>`;
  const { '@context': context, ...where } = crumbsLd(ctx, trail);
  const jsonld = {
    '@context': context,
    '@graph': [where, {
      '@type': 'VideoObject',
      name: title,
      description,
      inLanguage: 'ko',
      uploadDate: f.recorded_on,
      duration: `PT${total}S`,
      contentUrl: absUrl(ctx, file),
      thumbnailUrl: absUrl(ctx, poster),
    }],
  };
  return {
    path: 'demo-video/',
    html: shell(ctx, { title, description, path: 'demo-video/', ogImage: 'og/demo-video.png', body, jsonld }),
    og: { file: 'og/demo-video.png', title: '빈 의자값을\n써 보는 영상', line: `휴대폰 크기 화면, ${length}`, state: groupStart(ctx, 'national').state },
  };
}

function notFoundPage(ctx) {
  const body = `<section class="hero wrap">
<h1>이 주소에는 페이지가 없습니다</h1>
<p class="lead">주소가 바뀌었거나 이번 주 자료에서 빠진 페이지일 수 있습니다.</p>
<p class="actions"><a class="btn" href="${href(ctx)}">빈 의자값 계산하러 가기</a> <a class="btn btn-line" href="${href(ctx, 'r/')}">지역별로 보기</a></p>
</section>`;
  return {
    path: '404.html',
    raw: true,
    html: shell(ctx, { title: '페이지가 없습니다 | 빈 의자값', description: '찾는 페이지가 없습니다. 빈 의자값 계산기로 돌아가세요.', path: '', ogImage: 'og/home.png', body, noindex: true }),
    og: null,
  };
}

/** 페이지를 만들 홀을 고릅니다. 지역마다, 질문마다 이름이 많이 나온 곳과, 목록에 실린 곳 가운데 AI가 숫자를 말한 곳. */
export function pickHalls(dataset, index, limits) {
  const picked = new Set();
  const pick = (halls, pages, top) => {
    for (const h of halls.slice(0, pages)) picked.add(h.slug);
    for (const h of shownHalls(halls, top, limits.saidExtra)) if (h.said?.length) picked.add(h.slug);
  };
  for (const r of dataset?.regions ?? []) pick(r.question.halls, limits.pagesPerRegion, limits.listPerRegion);
  for (const q of dataset?.questions ?? []) pick(q.halls, limits.pagesPerQuestion, limits.listPerQuestion);
  return [...picked].map((slug) => index.get(slug)).filter(Boolean);
}

export function buildPages(ctx) {
  const pages = [homePage(ctx), regionsIndexPage(ctx), categoryPage(ctx), aboutPage(ctx), askPage(ctx), seatPage(ctx), notFoundPage(ctx)];
  for (const r of ctx.data?.regions ?? []) pages.push(regionPage(ctx, r));
  for (const q of ctx.data?.questions ?? []) pages.push(questionPage(ctx, q));
  for (const h of ctx.halls) pages.push(hallPage(ctx, h));
  if (ctx.film) pages.push(filmPage(ctx));
  return pages;
}
