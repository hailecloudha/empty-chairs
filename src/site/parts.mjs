// 여러 페이지가 함께 쓰는 화면 부품. 모두 HTML 글을 돌려주는 함수입니다.

import { countedWords, gapWords, startWords } from '../lib/basis.mjs';
import { emptyChairs, won } from '../lib/calc.mjs';
import { chairStrip } from '../lib/chairs.mjs';
import { fitDots, gapFigures, gapNote, moreWords } from '../lib/gap.mjs';
import { seatPlan, seatSvg, PALETTE } from '../lib/seatmap.mjs';
import { resultWords, ASKS, ASK_KIDS, askAgain, moneyEm, satWords } from '../lib/words.mjs';
import { FLAG_LABELS, QUOTE_ORDER } from '../lib/mentions.mjs';
import { livingSvg, livingWords, seatPicture } from '../lib/room.mjs';
import { figureWords, fitWords, hallWords, mergeSaid, priceTop, priceWords } from '../lib/said.mjs';
import { inviteWords } from '../lib/seat.mjs';

export const GENRANK = 'https://www.genrank.com';

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const num = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const seg = (s) => encodeURIComponent(String(s));
const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

/** '2026-12-27' → '2026년 12월 27일' */
export function dateWords(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd ?? ''));
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : '';
}

export const links = {
  category: (key) => `${GENRANK}/ko-kr/c/${seg(key)}`,
  regionCategory: (key, region) => `${GENRANK}/ko-kr/c/${seg(key)}/r/${seg(region)}`,
  question: (slug) => `${GENRANK}/ko-kr/q/${seg(slug)}`,
  entity: (slug) => `${GENRANK}/ko-kr/e/${seg(slug)}`,
  map: (name) => `https://map.naver.com/p/search/${seg(name)}`,
};

/** 사이트 안 주소. path는 'r/seoul-guro/' 같은 모양. */
export const href = (ctx, path = '') => ctx.site.base + path;
export const absUrl = (ctx, path = '') => `${ctx.site.url}/${path}`;

const MARK = `<svg class="mark" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="8.5" fill="#fff" stroke="${PALETTE.tableStroke}" stroke-width="1.6"/>${
  Array.from({ length: 10 }, (_, k) => {
    const a = ((-90 + k * 36) * Math.PI) / 180;
    const x = (20 + Math.cos(a) * 14.5).toFixed(1);
    const y = (20 + Math.sin(a) * 14.5).toFixed(1);
    return k >= 7
      ? `<circle cx="${x}" cy="${y}" r="2.7" fill="#fff" stroke="${PALETTE.emptyStroke}" stroke-width="1.2" stroke-dasharray="1.6 1.2"/>`
      : `<circle cx="${x}" cy="${y}" r="3.2" fill="${k % 2 ? PALETTE.groom : PALETTE.bride}"/>`;
  }).join('')}</svg>`;

export function header(ctx, current = '') {
  const item = (key, path, text) => `<a href="${href(ctx, path)}"${current === key ? ' aria-current="page"' : ''}>${text}</a>`;
  return `<header class="top"><div class="wrap top-in">
<a class="brand" href="${href(ctx)}">${MARK}<span>빈 의자값</span></a>
<nav aria-label="주요 메뉴">${item('regions', 'r/', '지역별')}${item('questions', `c/${seg(ctx.leaf)}/`, '질문별')}${item('about', 'about/', '만든 방법')}</nav>
</div></header>`;
}

export function footer(ctx) {
  const week = ctx.data?.week_start;
  return `<footer class="foot"><div class="wrap">
<p><strong>출처: GenRank.com</strong> AI 여섯 곳의 답을 매주 측정한 자료를 API로 받아 씁니다.${week ? ` 지금 보는 자료의 측정 주는 ${dateWords(week)}부터 한 주입니다.` : ''} <a href="${links.category(ctx.leaf)}" rel="noopener">GenRank.com 웨딩홀 분류 보기</a></p>
<p>가격 중간값은 <a href="${esc(ctx.kca.source.page_url)}" rel="noopener">한국소비자원 참가격</a>의 ${ctx.kca.monthLabel} 조회 숫자입니다. 특정 예식장의 가격이 아닙니다.</p>
<p class="foot-links"><a href="${href(ctx, 'about/')}">계산 방법과 한계</a>${ctx.film ? `<a href="${href(ctx, 'demo-video/')}">시연 영상</a>` : ''}${ctx.site.repo ? `<a href="${esc(ctx.site.repo)}" rel="noopener">코드 보기(GitHub)</a>` : ''}</p>
</div></footer>`;
}

/** 초대받은 사람이 보는 화면의 꼬리말. 계산이나 가격 이야기는 두지 않습니다. 출처는 어느 페이지에나 적습니다. */
const guestFooter = (ctx) => `<footer class="foot"><div class="wrap">
<p>결혼을 준비하고 있다면 <a href="${href(ctx)}#invite">나도 이런 초대장 보내기</a></p>
<p>이 사이트가 쓰는 웨딩홀 자료의 <strong>출처: GenRank.com</strong></p>
</div></footer>`;

/**
 * 문서 틀. 페이지마다 제목·설명·공유 그림 주소를 따로 받습니다. guest는 초대받은 사람이 보는 화면입니다.
 */
export function shell(ctx, { title, description, path = '', ogImage, body, current = '', jsonld = null, noindex = false, guest = false }) {
  const canonical = absUrl(ctx, path);
  const og = absUrl(ctx, ogImage ?? 'og/home.png');
  const a = ctx.assets;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex || ctx.demo ? '<meta name="robots" content="noindex">\n' : ''}<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="빈 의자값">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FFF3F5">
<link rel="icon" href="${href(ctx, 'favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="${href(ctx, a.fontDisplay)}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${href(ctx, a.fontBody)}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${href(ctx, a.css)}">
<noscript><style>[data-show],[data-room],[data-gap-room],[data-gap-use],[data-seat-room]{visibility:hidden}</style></noscript>
<script type="module" src="${href(ctx, a.app)}"></script>
${jsonld ? `<script type="application/ld+json">${jsonForScript(jsonld)}</script>\n` : ''}</head>
<body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
${ctx.demo ? '<p class="demo-banner" role="note">시험용 가짜 자료로 만든 미리보기입니다. 홀 이름과 AI 답 숫자는 실제가 아닙니다.</p>' : ''}
${guest ? '' : header(ctx, current)}
<main id="main">
${body}
</main>
${guest ? guestFooter(ctx) : footer(ctx)}
<script type="application/json" id="ec-config">${jsonForScript(clientConfig(ctx))}</script>
</body>
</html>
`;
}

function clientConfig(ctx) {
  return {
    base: ctx.site.base,
    url: ctx.site.url,
    room: ctx.assets.room,
    week: ctx.data?.week_start ?? null,
    kcaMonth: ctx.kca.monthLabel,
    // 지역 묶음마다 조사한 숫자(kca)와 AI가 말한 숫자(ai), 주마다 AI가 말한 보증인원(history)
    groups: ctx.groups,
    cases: ctx.press.cases,
    hasData: Boolean(ctx.data),
    told: ctx.data ? { answers: ctx.data.tally.all.answers, pay: ctx.data.tally.all.flags.pay } : null,
  };
}

export function crumbs(ctx, trail) {
  const items = [{ text: '빈 의자값', path: '' }, ...trail];
  return `<nav class="crumbs wrap" aria-label="현재 위치"><ol>${items.map((t, i) => (i === items.length - 1
    ? `<li aria-current="page">${esc(t.text)}</li>`
    : `<li><a href="${href(ctx, t.path)}">${esc(t.text)}</a></li>`)).join('')}</ol></nav>`;
}

export function crumbsLd(ctx, trail) {
  const items = [{ text: '빈 의자값', path: '' }, ...trail];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.text, item: absUrl(ctx, t.path) })),
  };
}

/** "출처: GenRank.com 측정 주 …" 한 줄. 자료 옆에 GenRank 상세 링크를 붙입니다. 여러 주를 더한 숫자 옆에는 weeks에 몇 주인지 적습니다. */
export function sourceLine(week, linkList = [], weeks = 1) {
  const parts = [`<strong>출처: GenRank.com</strong>`];
  if (week) parts.push(`<span class="nb">측정 주 <time datetime="${esc(week)}">${dateWords(week)}</time>${weeks > 1 ? `부터 ${weeks}주` : ''}</span>`);
  const as = linkList.filter(Boolean).map((l) => `<a href="${esc(l.href)}" rel="noopener">${esc(l.text)}</a>`);
  return `<p class="src">${parts.join(' ')}${as.length ? ` ${as.join(' ')}` : ''}</p>`;
}

/** 홈 첫머리에 두는 짧은 출처 줄. 측정 주를 모두 적은 줄은 아래 집계 옆에 있습니다. */
export function shortSource(ctx) {
  const { from, weeks } = ctx.recent;
  const [, m, d] = from.split('-').map(Number);
  return `<p class="src"><a href="${links.category(ctx.leaf)}" rel="noopener"><strong>출처: GenRank.com</strong> 웨딩홀 분류</a> <time class="nb" datetime="${esc(from)}">${weeks.length > 1 ? `최근 ${weeks.length}주` : `${m}월 ${d}일 주`}</time></p>`;
}

function field({ id, name, label, value, unit, step, hint = '' }) {
  return `<div class="field">
<label for="${id}">${label}</label>
<div class="numbox">
<button type="button" class="step" data-for="${id}" data-step="-${step}" aria-label="${label} ${num(step)}${unit} 줄이기"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12"/></svg></button>
<input id="${id}" name="${name}" type="text" inputmode="numeric" autocomplete="off" value="${num(value)}"${hint ? ` aria-describedby="${id}-hint"` : ''}>
<span class="unit" aria-hidden="true">${unit}</span>
<button type="button" class="step" data-for="${id}" data-step="${step}" aria-label="${label} ${num(step)}${unit} 늘리기"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12"/></svg></button>
</div>${hint ? `<p class="hint" id="${id}-hint">${hint}</p>` : ''}
</div>`;
}

/** 빈 의자를 우리 집에 놓아 보는 단추. 그림은 놓이는 의자와 같은 모양입니다. */
function roomButton(count, { data = 'data-room', text = '우리 집에 놓아 보기' } = {}) {
  return `<button type="button" class="btn" ${data}${count > 0 ? '' : ' hidden'}><svg class="b-chair" viewBox="0 0 24 34" aria-hidden="true"><ellipse cx="12" cy="8.5" rx="7" ry="7.5"/><path d="M8.5 15.5v4M15.5 15.5v4M3.5 20h17l1 4h-19zM5 24v9M19 24v9"/></svg><span data-label>${text}</span></button>`;
}

/**
 * 계산 결과 판. 처음 HTML에 기본 예시가 들어가고, 브라우저에서 같은 자리를 고쳐 씁니다.
 * from은 무엇으로 센 값인지, more는 AI가 말한 보증인원이면 어떻게 되는지 알리는 한 줄(HTML), invite는 초대하는 곳의 주소입니다.
 */
export function resultSheet(state, { from = '', more = '', invite = '#invite' } = {}) {
  const r = emptyChairs(state);
  const w = resultWords(r);
  const plan = seatPlan(state);
  return `<section class="sheet" id="result" data-tone="${w.tone}" aria-labelledby="result-h">
<h2 id="result-h" class="sr-only">계산 결과</h2>
<div class="r-text" aria-live="polite" aria-atomic="true">
<p class="r-head" data-out="headline">${esc(w.headline)}</p>
<p class="r-money" data-out="money" style="--em:${moneyEm(w.money)}">${esc(w.money)}</p>
<div class="r-chairs" data-out="chairs">${chairStrip(r.emptySeats)}</div>
<p class="r-how" data-out="how">${esc(w.how)}</p>
</div>
<div class="r-acts">${roomButton(r.emptySeats)}<a class="btn btn-line" href="${esc(invite)}" data-invite-link${r.emptySeats ? '' : ' hidden'}>이 의자에 초대하기</a></div>
<div class="hall">
<div class="hall-labels" aria-hidden="true"><span>신랑 쪽</span><span>신부 쪽</span></div>
<div class="seatmap" data-out="map">${seatSvg(plan)}</div>
<ul class="legend">
<li><i class="dot g"></i>신랑 쪽 하객 <b data-out="lg">${num(plan.counts.groom)}</b>명</li>
<li><i class="dot b"></i>신부 쪽 하객 <b data-out="lb">${num(plan.counts.bride)}</b>명</li>
<li><i class="dot e"></i>빈 의자 <b data-out="le">${num(plan.counts.empty)}</b>개</li>
</ul>
<p class="unit-note" data-out="unit"${plan.unit > 1 ? '' : ' hidden'}>그림에서는 의자 하나가 ${plan.unit}명입니다.</p>
<button type="button" class="chip" data-show>예식 날 미리 보기</button>
</div>
${from}
${more}
<ul class="whatif" data-out="whatif">${w.whatif.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
</section>`;
}

/**
 * 계산기.
 * @param {object} ctx
 * @param {{state: object, group?: string, pageKey: string, lead?: string, basis?: 'ai'|'kca'|null, from?: string, hint?: string, more?: string}} opts
 *   state는 처음 보여 줄 숫자, group은 지역 묶음, basis는 그 숫자를 어디서 가져왔는지입니다.
 *   한 예식장 이야기처럼 묶음의 가운데 값이 아닌 숫자로 시작하면 basis를 null로 두고 from(금액 아래)과 hint(입력 칸 아래)에 출처를 적습니다.
 *   more는 결과 판에 더 넣을 한 줄(HTML)
 */
export function calculator(ctx, { state, group = 'national', pageKey, lead = '', basis = 'kca', from = '', hint = '', more = '' }) {
  const numbers = ctx.groups[group];
  const month = ctx.kca.monthLabel;
  const firstHint = hint || startWords(basis ?? 'kca', numbers, month);
  const firstFrom = from || countedWords(state, basis ?? 'kca', numbers, month);
  const kca = ctx.kca;
  const options = Object.entries(kca.groups).map(([key, v]) => {
    const label = key === 'gyeongin' ? '경기·인천' : key === 'metro' ? '부산·대구·대전·울산·전남광주' : key === 'other' ? '그 밖의 지역' : v.label;
    return `<option value="${key}"${key === group ? ' selected' : ''}>${label}</option>`;
  }).join('');
  const source = ctx.data ? ` <a href="${links.category(ctx.leaf)}" rel="noopener">GenRank.com 웨딩홀 분류에서 AI 답 보기</a>` : '';
  const fromLine = `<p class="r-from"><span data-out="from" data-first="${esc(firstFrom)}">${esc(firstFrom)}</span>${source}</p>`;
  // AI가 말한 숫자가 모자란 묶음에서는 고를 것이 없어 단추를 두지 않습니다.
  const choose = basis === 'ai' ? `<div class="seg" role="radiogroup" aria-label="어디서 가져온 숫자로 셀지">
<label><input type="radio" name="basis" value="ai" checked><span>AI가 말한 숫자</span></label>
<label><input type="radio" name="basis" value="kca"><span>소비자원 조사</span></label>
</div>
` : '';
  const c = ctx.press.cases;
  return `<div class="tool" data-tool>
${resultSheet(state, { from: fromLine, more, invite: pageKey === 'home' ? '#invite' : `${href(ctx)}#invite` })}
<form class="calc" id="calc" data-page="${esc(pageKey)}" data-group="${esc(group)}" data-basis="${basis ?? ''}" data-defaults='${esc(JSON.stringify(state))}' novalidate>
${lead ? `<p class="calc-lead">${lead}</p>` : ''}
<fieldset>
<legend>올 것 같은 하객</legend>
${field({ id: 'f-groom', name: 'groom', label: '신랑 쪽', value: state.groom, unit: '명', step: 10 })}
${field({ id: 'f-bride', name: 'bride', label: '신부 쪽', value: state.bride, unit: '명', step: 10 })}
<div class="askside">
<p class="hint">아직 모르면 부모님께 여쭤보세요. 숫자만 눌러 답장하는 주소를 보냅니다.</p>
<button type="button" class="chip" data-act="ask" data-side="g">신랑 쪽에 여쭤보기</button>
<button type="button" class="chip" data-act="ask" data-side="b">신부 쪽에 여쭤보기</button>
<p class="status" data-out="ask-status" role="status" aria-live="polite" hidden></p>
</div>
</fieldset>
<fieldset>
<legend>계약서에 적힌 숫자</legend>
${field({ id: 'f-guarantee', name: 'guarantee', label: '보증인원', value: state.guarantee, unit: '명', step: 10 })}
${field({ id: 'f-price', name: 'mealPrice', label: '1인 식대', value: state.mealPrice, unit: '원', step: 1000 })}
<div class="start">
<p class="start-h">견적서가 아직 없다면</p>
${choose}<div class="field field-select">
<label for="f-group">지역 묶음</label>
<select id="f-group" name="group">${options}</select>
</div>
<p class="hint" data-out="start-hint" data-first="${esc(firstHint)}" role="status">${esc(firstHint)}</p>
</div>
</fieldset>
<fieldset>
<legend>보증인원 세는 방식</legend>
<div class="seg">
<label><input type="radio" name="mode" value="c"${state.split ? '' : ' checked'}><span>양가를 합쳐서</span></label>
<label><input type="radio" name="mode" value="s"${state.split ? ' checked' : ''}><span>신랑·신부 쪽 따로</span></label>
</div>
<p class="hint">따로 세는 계약을 ‘각보증’이라고 부릅니다. 모르겠다면 그대로 두고, 아래 둘째 질문으로 예식장에 물어보세요.</p>
</fieldset>
<details class="kids"${state.kids > 0 || state.kidsSeparate ? ' open' : ''}>
<summary>어린이 식대를 따로 받는 곳이라면</summary>
${field({ id: 'f-kids', name: 'kids', label: '어린이', value: state.kids, unit: '명', step: 1 })}
${field({ id: 'f-kidprice', name: 'kidPrice', label: '어린이 식대', value: state.kidPrice, unit: '원', step: 1000 })}
<label class="check"><input type="checkbox" name="kidsSeparate"${state.kidsSeparate ? ' checked' : ''}><span>어린이는 보증인원에 넣지 않고 따로 청구한다</span></label>
</details>
<div class="cases">
<p>소비자원 보도자료에 나온 사례로 바꿔 보기</p>
<button type="button" class="chip" data-case="split"><span class="nb">신부 쪽 ${c.split.bride}명,</span> <span class="nb">신랑 쪽 ${c.split.groom}명,</span> <span class="nb">따로 ${c.split.groom_guarantee}명씩 보증</span></button>
<button type="button" class="chip" data-case="kids">보증 ${c.kids.guarantee}명에 어른 ${c.kids.adults}명, 어린이 ${c.kids.kids}명</button>
<button type="button" class="chip chip-quiet" data-case="reset">처음 숫자로</button>
<p class="hint" data-out="case-note" role="status" hidden></p>
</div>
<div class="dock" aria-hidden="true"><span data-out="dock-head">${esc(resultWords(emptyChairs(state)).headline)}</span><strong data-out="dock-money">${esc(won(emptyChairs(state).emptyCost))}</strong></div>
<noscript><p class="notice">숫자를 바꿔 계산하려면 자바스크립트를 켜 주세요. 위 결과는 처음 숫자로 계산한 예시입니다.</p></noscript>
</form>
</div>`;
}

/** 빈 의자를 거실에 놓은 그림. 계산기의 숫자를 바꾸면 의자 수도 바뀝니다. */
export function livingBlock(state) {
  const n = emptyChairs(state).emptySeats;
  return `<section class="wrap living" aria-labelledby="living-h" data-living>
<div class="living-text">
<h2 id="living-h">이 의자를 우리 거실에 놓으면</h2>
<p class="prose" data-out="living-say">${esc(livingWords(n).text)}</p>
${roomButton(n)}
<p class="hint">휴대폰으로 누르면 카메라가 비추는 방에 의자가 하나씩 놓이고, 휴대폰을 돌리면 둘러볼 수 있습니다. 카메라 화면은 휴대폰 밖으로 나가지 않습니다.</p>
</div>
<div class="living-pic" data-out="living">${livingSvg(n)}</div>
</section>`;
}

/** 빈 의자에 사람을 초대하는 곳. 받은 사람이 ‘앉을게요’로 답장하면 그 의자가 찹니다(src/lib/seat.mjs). */
export function inviteBlock(ctx, state) {
  return `<section class="wrap invite" id="invite" aria-labelledby="invite-h" data-invite>
<h2 id="invite-h">빈 의자에 사람을 초대하세요</h2>
<div class="invite-pic">${seatPicture({ n: 1 })}</div>
<div class="invite-text">
<p class="prose">청첩장을 건네기 망설였던 사람에게 자리를 하나 맡아 두었다고 보내 보세요. <span data-out="invite-say">${esc(inviteWords(emptyChairs(state)))}</span></p>
<ol class="steps">
<li>초대장을 카카오톡이나 문자로 보냅니다. 보증인원과 식대는 적히지 않습니다.</li>
<li>받은 사람이 ‘앉을게요’를 눌러 답장합니다.</li>
<li>그 답장을 열면 의자가 차고 금액이 줄어듭니다.</li>
</ol>
<div class="actions">
<button type="button" class="btn" data-act="invite" data-side="g">신랑 쪽 손님 초대하기</button>
<button type="button" class="btn" data-act="invite" data-side="b">신부 쪽 손님 초대하기</button>
</div>
<p class="status" data-out="invite-status" role="status" aria-live="polite"></p>
<p class="sat"><span data-out="sat">${satWords({})}</span> <a href="${esc(`${href(ctx, 'seat/')}?s=g&try=1`)}">받는 사람 화면 먼저 보기</a></p>
</div>
</section>`;
}

/** 서명 전에 물어볼 세 가지. */
export function asksBlock(ctx, { heading = '서명하기 전에 물어볼 세 가지', level = 2 } = {}) {
  const a = ctx.press.facts.advice;
  const t = ctx.data?.tally?.all;
  const topic = { adjust: '보증인원 조정', sides: '양가 합산', tickets: '남은 식권' };
  const told = (key) => (t?.answers ? `<span class="ask-said">${topic[key]}을 말한 AI 답은 ${num(t.answers)}편 중 ${num(t.flags[key])}편</span>` : '');
  const src = ctx.press.source;
  const H = `h${level}`;
  return `<section class="asks" aria-labelledby="asks-h">
<${H} id="asks-h">${esc(heading)}</${H}>
<p class="prose">한국소비자원이 계약 전에 확인하고 계약서에 적어 두라고 권한 세 가지입니다. 물어본 것에 표시해 두면 이 기기에 남습니다.</p>
<ul class="rows ask-list">
${ASKS.map((q) => `<li><label class="ask"><input type="checkbox" data-ask="${q.id}"><span class="ask-q">${esc(q.q)}</span><span class="ask-why">${esc(q.why)}</span>${told(q.id)}</label></li>`).join('\n')}
<li data-kids-ask hidden><label class="ask"><input type="checkbox" data-ask="${ASK_KIDS.id}"><span class="ask-q">${esc(ASK_KIDS.q)}</span><span class="ask-why">${esc(ASK_KIDS.why)}</span></label></li>
</ul>
<div class="actions">
<button type="button" class="btn" data-act="share">내 계산과 질문 보내기</button>
<button type="button" class="btn btn-line" data-act="copy">질문만 복사하기</button>
</div>
<p class="status" data-out="status" role="status" aria-live="polite"></p>
<form class="remind" data-remind novalidate>
<p class="remind-h">하객을 다시 세는 날과 보증인원을 확정하는 날을 달력에 넣어 두기</p>
<div class="remind-row">
<label>예식 날짜 <input type="date" name="weddingDate"></label>
<label>확정 마감 <span class="numbox numbox-s"><input type="text" inputmode="numeric" name="daysBefore" value="14" aria-label="예식 며칠 전"><span class="unit">일 전</span></span></label>
<button type="submit" class="btn btn-line">달력 파일 받기</button>
</div>
<p class="hint">확정하는 날과 그 2주 전에 알림이 가고, 알림 속 주소를 열면 적어 둔 숫자가 그대로 나옵니다. 마감일은 예식장마다 다르니 첫째 질문의 답을 듣고 날짜 수를 고치세요.</p>
<p class="hint">같은 기기로 홈에 다시 오면 지난번 계산, 확정하는 날까지 남은 날, 그사이 달라진 AI 답을 맨 위에 적어 드립니다.</p>
</form>
<p class="cite">근거: <a href="${esc(src.url)}" rel="noopener">${esc(src.publisher)} 보도자료 「${esc(src.title)}」</a> ${dateWords(src.date)}, ${a.page}쪽.</p>
</section>`;
}

/**
 * 답을 의자로 그린 그림. 진한 의자는 "덜 와도 낸다"고 알려 준 답, 연한 의자는 보증인원만 말한 답,
 * 빈 의자는 둘 다 말하지 않은 답입니다.
 */
export function answersPicture(tally) {
  const total = tally?.answers ?? 0;
  if (!total) return '';
  const pay = tally.flags?.pay ?? 0;
  const { only = 0, silent: none = 0 } = tally;
  const unit = total > 480 ? Math.ceil(total / 480) : 1;
  const dots = Math.ceil(total / unit);
  const share = (n) => (n > 0 ? Math.max(1, Math.round(n / unit)) : 0);
  const cols = Math.min(dots, 25);
  const rows = Math.ceil(dots / cols);
  const cell = 16;
  const parts = [];
  for (let i = 0; i < dots; i += 1) {
    const x = (i % cols) * cell + cell / 2;
    const y = Math.floor(i / cols) * cell + cell / 2;
    if (i < share(pay)) parts.push(`<circle cx="${x}" cy="${y}" r="6.2" fill="${PALETTE.emptyStroke}"/>`);
    else if (i < share(pay) + share(only)) parts.push(`<circle cx="${x}" cy="${y}" r="5" fill="${PALETTE.bride}"/>`);
    else parts.push(`<circle cx="${x}" cy="${y}" r="4.6" fill="#fff" stroke="${PALETTE.emptyStroke}" stroke-width="1.3" stroke-dasharray="2 1.6"/>`);
  }
  const label = `AI 답 ${num(total)}편 가운데 하객이 덜 와도 낸다고 알려 준 답 ${num(pay)}편, 보증인원만 말한 답 ${num(only)}편, 둘 다 말하지 않은 답 ${num(none)}편`;
  return `<figure class="answers-pic">
<svg viewBox="0 0 ${cols * cell} ${rows * cell}" role="img" aria-label="${esc(label)}" style="max-width:${cols * 22}px">${parts.join('')}</svg>
<figcaption>의자 하나가 AI 답 ${unit > 1 ? `${unit}편` : '한 편'}입니다.
<ul class="key">
<li><i class="dot pay"></i>${KEY.pay.text} <b>${num(pay)}편</b></li>
<li><i class="dot only"></i>${KEY.only.text} <b>${num(only)}편</b></li>
<li><i class="dot none"></i>${KEY.none.text} <b>${num(none)}편</b></li>
</ul></figcaption>
</figure>`;
}

const KEY = {
  pay: { cls: 'pay', text: '덜 와도 낸다고 알려 준 답' },
  only: { cls: 'only', text: '보증인원만 말한 답' },
  none: { cls: 'none', text: '둘 다 말하지 않은 답' },
};

/** 답을 한 주에 한 묶음씩, 답 한 편을 의자 하나로 그립니다. 의자가 천 개를 넘어 점선 한 줄로 여러 개를 한꺼번에 그립니다. */
export function weeksPicture({ weeks, total }) {
  const cols = 50;
  const cell = 16;
  // from번째부터 count개의 의자를 줄마다 한 획씩 잇습니다. 길이 0인 점선의 둥근 끝이 의자가 됩니다.
  const run = (from, count) => {
    let d = '';
    for (let i = from; i < from + count;) {
      const col = i % cols;
      const n = Math.min(cols - col, from + count - i);
      d += `M${col * cell + 8} ${Math.floor(i / cols) * cell + 8}h${(n - 1) * cell + 0.1}`;
      i += n;
    }
    return d;
  };
  const dots = (d, color, width) => (d ? `<path d="${d}" stroke="${color}" stroke-width="${width}"/>` : '');
  const block = (w) => {
    const pay = w.flags.pay;
    const none = run(pay + w.only, w.silent);
    const [, m, day] = w.week_start.split('-').map(Number);
    return `<li><span class="w-l">${m}월 ${day}일 주</span><svg viewBox="0 0 ${cols * cell} ${Math.ceil(w.answers / cols) * cell}" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-dasharray="0 ${cell}">${dots(run(pay, w.only), PALETTE.bride, 10)}${dots(none, PALETTE.emptyStroke, 10)}${dots(none, '#fff', 7)}${dots(run(0, pay), PALETTE.emptyStroke, 15)}</g></svg><span class="w-n">${num(pay)}편</span></li>`;
  };
  const row = (k, n) => `<li><i class="dot ${KEY[k].cls}"></i>${KEY[k].text} <b>${num(n)}편</b></li>`;
  return `<figure class="answers-pic weeks-pic">
<ul class="weeks">${weeks.map(block).join('')}</ul>
<figcaption>의자 하나가 AI 답 한 편입니다. 오른쪽 수는 그 주에 덜 와도 낸다고 알려 준 답입니다.
<ul class="key">${row('pay', total.flags.pay)}${row('only', total.only)}${row('none', total.silent)}</ul></figcaption>
</figure>`;
}

/** 두 AI가 말한 식대를 한 자 위에 놓은 그림. from과 to는 자의 양 끝(원)입니다. */
function priceBar({ low, high }, [from, to]) {
  const x = (won) => Math.round(((won - from) / (to - from)) * 304) + 8;
  const [a, b] = [[Math.min(...low.price), priceTop(low)], [Math.min(...high.price), priceTop(high)]];
  const dot = ([p, q], color) => `<path d="M${x(p)} 11H${x(q) + 0.1}" stroke="${color}" stroke-width="16"/>`;
  return `<svg viewBox="0 0 320 22" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="M8 11H312" stroke="${PALETTE.tableStroke}" stroke-width="2" stroke-dasharray="0 7"/><path d="M${x(a[1])} 11H${x(b[0])}" stroke="${PALETTE.emptyStroke}" stroke-width="3"/>${dot(a, PALETTE.bride)}${dot(b, PALETTE.emptyStroke)}</g></svg>`;
}

/** heads명이 먹을 때 두 AI의 말이 적어도 얼마나 벌어지는지. "3만 원대"처럼 어림으로 말한 값은 그 끝에서부터 잽니다. */
const leastGap = (r, heads) => won(Math.floor(r.gap / 1000) * 1000 * heads);
const weekWords = (ymd) => ymd.split('-').slice(1).map(Number).join('월 ') + '일 주';

/** 예식장 페이지에 적는 한 줄: 어느 주에 어느 AI가 얼마라고 했는지. 다르게 말한 적이 없으면 빈 글입니다. */
export function clashLine(ctx, slug, heads = 200) {
  const r = ctx.recent?.clash?.rows.find((x) => x.slug === slug);
  if (!r) return '';
  const said = [r.low, r.high].map((s) => `${esc(ctx.modelName(s.model_id))} ${esc(priceWords(s))}`).join(', ');
  return `<p class="prose">${weekWords(r.week_start)}에는 같은 질문에 AI마다 다른 식대를 말했습니다. ${said}. ${num(heads)}명이면 적어도 ${leastGap(r, heads)} 차이입니다.</p>`;
}

/**
 * 같은 질문에 답한 AI끼리 한 예식장의 1인 식대를 다르게 말한 곳. 크게 벌어진 곳부터 보여 줍니다.
 * @param {(slug: string) => string} textOf 질문 이름을 받아 질문 글을 돌려주는 함수
 */
export function clashSection(ctx, textOf, { top = 4, heads = 200 } = {}) {
  const { clash, weeks, from } = ctx.recent ?? {};
  if (!clash?.count) return '';
  const rows = clash.rows.slice(0, top);
  const ends = rows.flatMap((r) => [...r.low.price, priceTop(r.high)]);
  const ruler = [Math.floor(Math.min(...ends) / 10_000) * 10_000, Math.ceil(Math.max(...ends) / 10_000) * 10_000];
  const side = (s, cls) => `<span class="${cls}"><b>${esc(priceWords(s))}</b> ${esc(ctx.modelName(s.model_id))}</span>`;
  const item = (r) => {
    const name = ctx.hallPages.has(r.slug) ? `<a class="hall-name" href="${href(ctx, `hall/${encodeURIComponent(r.slug)}/`)}">${esc(r.name)}</a>` : `<b class="hall-name">${esc(r.name)}</b>`;
    return `<li>${name}<span class="cl-gap">${num(heads)}명이면 적어도 <strong>${leastGap(r, heads)}</strong> 차이</span>${priceBar(r, ruler)}<span class="cl-two">${side(r.low, 'cl-low')}${side(r.high, 'cl-high')}</span><span class="cl-src">${weekWords(r.week_start)} <a class="ext" href="${links.question(r.question)}" rel="noopener">GenRank.com 질문 ‘${esc(textOf(r.question))}’</a> <a class="ext" href="${links.entity(r.slug)}" rel="noopener">GenRank.com ${esc(r.name)} 페이지</a></span></li>`;
  };
  return `<section class="wrap clash" aria-labelledby="clash-h">
<h2 id="clash-h">같은 예식장인데 AI마다 밥값이 다릅니다</h2>
<p class="prose">${weeks.length > 1 ? `최근 ${weeks.length}주 동안` : '이번 주에'} 같은 질문에 답한 AI 둘 이상이 한 예식장의 1인 식대를 말한 일이 ${num(clash.compared)}번 있었고, 그중 ${num(clash.count)}번은 금액이 서로 맞지 않았습니다. 많이 벌어진 곳부터 ${num(rows.length)}곳입니다.</p>
<ul class="rows clash-list">${rows.map(item).join('\n')}</ul>
<p class="prose">AI 답에 적힌 말을 견준 것이고 확인된 값이 아닙니다. 홀이나 요일, 할인 조건이 달라서일 수도 있습니다. 그래서 <a href="#call">전화로 물어 적어 두는 표</a>를 만들었습니다.</p>
${sourceLine(from, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류 보기' }], weeks.length)}
</section>`;
}

/** 지역 자료를 불러오는 동안과 받지 못했을 때 보여 줄 글. 브라우저가 이 글을 그대로 꺼내 씁니다(src/client/regions.js). */
const retry = '<button type="button" class="btn btn-line" data-retry>다시 불러오기</button>';
export const loadingWords = `<template data-say="loading"><p class="loading">이름이 나온 곳을 불러오는 중입니다.</p></template>
<template data-say="slow"><p class="loading">평소보다 오래 걸립니다. 조금만 기다려 주세요.</p></template>
<template data-say="timeout"><p class="error">15초 안에 받지 못했습니다. 연결을 확인하고 다시 시도해 주세요. ${retry}</p></template>
<template data-say="failed"><p class="error">이 지역 자료를 불러오지 못했습니다. ${retry}</p></template>
<template data-say="empty"><p class="empty">이 질문의 AI 답에는 웨딩홀 이름이 나오지 않았습니다. 알아보는 홀이 있다면 아래에 직접 적어 넣으세요.</p></template>`;

/** 답 한 편이 무엇을 말했는지 한 문장으로. */
export function saidSentence(answer) {
  if (answer.status !== 'ok') return { text: '이번 주에는 답이 없었습니다.', quote: '' };
  const f = answer.flags ?? {};
  const bits = [];
  if (f.pay) bits.push('하객이 덜 와도 낸다고 알려 줬습니다.');
  else bits.push(f.guarantee ? '보증인원을 말했지만, 덜 와도 낸다는 말은 없었습니다.' : '보증인원 이야기는 없었습니다.');
  if (f.adjust) bits.push('보증인원 조정 이야기를 했습니다.');
  if (f.sides) bits.push('양가를 합쳐 세는지 말했습니다.');
  if (f.tickets) bits.push('식권 이야기를 했습니다.');
  if (answer.priced) bits.push(`예식장 ${answer.priced}곳의 숫자를 적었습니다.`);
  else if (f.mealAmount) bits.push('식대는 금액까지 말했습니다.');
  else if (f.meal) bits.push('식대는 금액 없이 말했습니다.');
  const s = answer.snippets ?? {};
  return { text: bits.join(' '), quote: s[QUOTE_ORDER.find((k) => s[k])] ?? '' };
}

const toneOf = (flags) => (flags?.pay ? 'pay' : flags?.guarantee ? 'yes' : 'no');

export function saidList(answers = []) {
  if (!answers.length) return '<p class="empty">이 질문의 답을 아직 받지 못했습니다.</p>';
  return `<ul class="rows said">${answers.map((a) => {
    const s = saidSentence(a);
    return `<li class="${toneOf(a.flags)}"><b>${esc(a.model_name ?? a.model_id)}</b><span>${esc(s.text)}</span>${s.quote ? `<q>${esc(s.quote)}</q>` : ''}</li>`;
  }).join('')}</ul>`;
}

/** 예식장에 대해 AI마다 말한 숫자. "Claude Haiku 5.5: 보증 250명, 식대 66,000원" */
export function saidFigures(ctx, said = []) {
  return said.map((s) => `<span class="fig"><b>${esc(ctx.modelName(s.model_id))}</b> ${esc(figureWords(s))}</span>`).join('');
}

/** 브라우저가 계산에 쓸 숫자 묶음. */
export const aiData = (said) => {
  const m = mergeSaid(said);
  return m ? JSON.stringify(m) : '';
};

/**
 * 전화해서 적어 두는 표의 한 줄. AI가 말한 숫자가 있으면 그 숫자로 먼저 계산해 둡니다.
 * 숫자 칸은 브라우저에서 이 기기에 저장합니다.
 */
export function hallRow(ctx, h, { linkPage = true, state = null } = {}) {
  const name = linkPage && ctx.hallPages.has(h.slug)
    ? `<a class="hall-name" href="${href(ctx, `hall/${seg(h.slug)}/`)}">${esc(h.name)}</a>`
    : `<span class="hall-name">${esc(h.name)}</span>`;
  const meta = h.mentions != null
    ? `<span class="hall-meta">AI ${h.models}곳이 이름을 댐, 4주 동안 ${num(h.mentions)}번 <a href="${links.entity(h.slug)}" rel="noopener">GenRank.com 페이지</a></span><a class="hall-tel" href="${esc(links.map(h.name))}" rel="noopener">네이버 지도에서 전화번호 찾기</a>`
    : '';
  const said = h.said ?? [];
  const w = state ? hallWords(mergeSaid(said), null, state) : { tone: 'none' };
  const id = `h-${h.slug.replace(/[^\w가-힣-]/g, '')}`;
  return `<li class="hall-row tone-${w.tone}" data-hall="${esc(h.slug)}" data-hall-name="${esc(h.name)}"${said.length ? ` data-ai="${esc(aiData(said))}"` : ''}>
<div class="hall-id">${name}${meta}${said.length ? `<span class="hall-ai"><span class="hall-ai-h">AI가 말한 숫자</span>${saidFigures(ctx, said)}</span>` : ''}</div>
<div class="hall-inputs">
<label for="${id}-g">들은 보증인원</label><span class="numbox numbox-s"><input id="${id}-g" type="text" inputmode="numeric" autocomplete="off" data-k="g" placeholder="예: 200"><span class="unit">명</span></span>
<label for="${id}-p">들은 식대</label><span class="numbox numbox-s"><input id="${id}-p" type="text" inputmode="numeric" autocomplete="off" data-k="p" placeholder="예: 68,000"><span class="unit">원</span></span>
</div>
<p class="hall-out" data-out="hall">${w.lead ? `<span>${esc(w.lead)}</span>` : ''}${w.main ? ` <strong>${esc(w.main)}</strong>` : ''}</p>
</li>`;
}

export function hallList(ctx, halls, opts) {
  if (!halls?.length) return '<p class="empty">이 질문의 AI 답에는 웨딩홀 이름이 나오지 않았습니다. 알아보는 홀이 있다면 아래에 직접 적어 넣으세요.</p>';
  return `<ul class="rows hall-list" data-hall-list>${halls.map((h) => hallRow(ctx, h, opts)).join('\n')}</ul>`;
}

/** 목록에 실을 홀: 이름이 많이 나온 곳부터 top곳, 그리고 그 뒤에서 AI가 숫자를 말한 곳을 extra곳까지. */
export function shownHalls(halls = [], top = 8, extra = 0) {
  return [...halls.slice(0, top), ...halls.slice(top).filter((h) => h.said?.length).slice(0, extra)];
}

/** 어떤 곳을 골라 실었는지 알리는 한 줄. total은 이름이 나온 곳이 모두 몇 곳인지. */
export function shownNote(total, shown, top) {
  if (total <= shown.length) return '';
  const extra = shown.length - Math.min(top, total);
  return `<p class="hint">이름이 많이 나온 순서로 ${num(shown.length - extra)}곳${extra ? `과, AI가 숫자를 말한 ${num(extra)}곳을` : '만'} 실었습니다. 나머지는 GenRank.com에서 볼 수 있습니다.</p>`;
}

/** 계산 결과 바로 아래에 두는 한 줄. AI가 말한 보증인원이면 어떻게 되는지 말하고 견주는 그림으로 잇습니다. */
export function moreLine(ctx, state) {
  if (!ctx.widest) return '';
  const { key } = ctx.widest;
  return `<p class="r-more"><a href="#gap-h" data-out="more" data-group="${key}">${esc(moreWords(state, ctx.groups[key]))}</a></p>`;
}

/**
 * 같은 하객을 조사한 보증인원과 AI가 말한 보증인원에 앉혀 견주기. 의자 하나가 한 명입니다.
 * 그 아래에는 AI가 숫자를 말한 예식장마다 의자 하나를 놓고 내 하객 수를 대 봅니다.
 */
export function gapSection(ctx, state) {
  const keys = Object.keys(ctx.groups).filter((key) => ctx.groups[key].ai);
  if (!keys.length) return '';
  const key = ctx.widest?.key ?? keys[0];
  const numbers = ctx.groups[key];
  const heading = ctx.widest
    ? `${numbers.name}에서는 AI가 말한 보증인원이 조사보다 ${num(ctx.widest.more)}명 많습니다`
    : 'AI가 말한 보증인원과 조사한 보증인원을 견주면';
  const lists = Object.fromEntries(keys.map((k) => [k, ctx.guarantees[k]]));
  return `<section class="wrap gap" aria-labelledby="gap-h" data-gap>
<h2 id="gap-h">${esc(heading)}</h2>
<p class="prose">두 보증인원에 같은 하객을 앉혀 봤습니다. 의자 하나가 한 명이고, 위에 넣은 하객 수를 바꾸면 그림도 바뀝니다.</p>
<div class="picks" role="radiogroup" aria-label="지역 묶음">${keys.map((k) => `<label><input type="radio" name="gap-group" value="${k}"${k === key ? ' checked' : ''}><span>${esc(ctx.groups[k].name)}</span></label>`).join('')}</div>
<p class="gap-say" data-out="gap-say" role="status">${esc(gapWords(state, numbers))}</p>
<div class="gap-pics" data-out="gap">${gapFigures(state, numbers)}</div>
<div class="actions">${roomButton(1, { data: 'data-gap-room', text: '두 경우를 우리 집에 놓아 보기' })}<button type="button" class="btn btn-line" data-gap-use>AI가 말한 숫자로 계산하기</button></div>
<p class="prose"><span data-out="gap-note">${esc(gapNote(numbers, numbers.history))}</span> AI 답에 나온 숫자이고 확인된 값이 아닙니다. AI가 큰 예식장을 주로 말했을 수도, 틀렸을 수도 있습니다. 조사한 값은 <a href="${esc(ctx.kca.source.page_url)}" rel="noopener">한국소비자원 참가격</a>의 중간값입니다(${ctx.kca.monthLabel} 조회).</p>
${sourceLine(ctx.data.week_start, [{ href: links.category(ctx.leaf), text: 'GenRank.com 웨딩홀 분류 보기' }])}
<h3 id="fit-h">AI가 숫자를 말한 예식장마다 내 하객을 대 보면</h3>
<div class="fit" data-fit data-lists='${esc(JSON.stringify(lists))}'>
<p class="fit-now" data-out="fit" role="status">${esc(fitWords(ctx.guarantees[key], state))}</p>
<ul class="fit-rows" data-out="fit-rows">${fitDots(ctx.guarantees[key], state)}</ul>
<ul class="key key-row"><li><i class="dot e"></i>빈 의자가 생기는 곳</li><li><i class="dot b"></i>하객이 다 채우는 곳</li></ul>
</div>
</section>`;
}

/** AI에게 다시 물을 때 쓸 질문. 하객 수와 지역은 화면의 값으로 채웁니다. */
export function againBlock(state, where = '', { fold = false } = {}) {
  const inner = `<p class="prose">이번 답에 잘 나오지 않은 것을 콕 집어 묻는 글입니다. 하객 수는 위에 넣은 숫자입니다.</p>
<blockquote data-out="again">${esc(askAgain(emptyChairs(state), where))}</blockquote>
<div class="actions"><button type="button" class="btn btn-line" data-act="copy-again">이 질문 복사하기</button></div>
<p class="status" data-out="again-status" role="status" aria-live="polite"></p>`;
  return fold
    ? `<details class="again more" data-again data-where="${esc(where)}"><summary>AI에게 다시 물을 때 쓸 질문</summary>
${inner}
</details>`
    : `<div class="again" data-again data-where="${esc(where)}">
<h3>AI에게 다시 묻는다면</h3>
${inner}
</div>`;
}

/** 다른 페이지에서 적어 둔 홀, 직접 적어 넣은 홀, 그리고 가장 싼 곳을 알려 주는 한 줄. */
export const myHalls = `<p class="hall-sum" data-out="hall-sum" role="status" hidden></p>
<div class="mine" data-my-halls hidden>
<h3>내가 적어 둔 다른 홀</h3>
<ul class="rows hall-list" data-my-list></ul>
</div>
<form class="add-hall" data-add-hall novalidate>
<label for="add-hall-name">목록에 없는 홀 적어 넣기</label>
<div class="add-row"><input id="add-hall-name" type="text" name="name" maxlength="40" placeholder="홀 이름" autocomplete="off"><button type="submit" class="btn btn-line">넣기</button></div>
</form>`;

/** 자료가 없거나 덜 받았을 때의 안내. */
export function dataNotice(ctx) {
  if (!ctx.data) {
    return '<p class="notice" role="note">이번 주 AI 답 자료를 아직 받지 못했습니다. 계산기와 물어볼 질문은 그대로 쓸 수 있습니다.</p>';
  }
  if (ctx.data.fetch?.incomplete) {
    return `<p class="notice" role="note">일부 지역은 이번 주 자료를 아직 받지 못해 지난 측정 주의 자료를 보여 줍니다. 페이지마다 적힌 측정 주를 확인하세요.</p>`;
  }
  if (ctx.staleDays != null && ctx.staleDays > 10) {
    return `<p class="notice" role="note">자료를 마지막으로 받은 지 ${ctx.staleDays}일이 지났습니다. 그 뒤의 AI 답은 다를 수 있습니다.</p>`;
  }
  return '';
}
