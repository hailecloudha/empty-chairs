// 브라우저에서 도는 부분: 계산기, 전화해서 적어 두는 표, 질문 복사·보내기, 달력 파일.
// 숫자는 이 기기(localStorage)에만 저장하고 서버로 보내지 않습니다.

import { countedWords, gapWords, startWords } from '../lib/basis.mjs';
import { emptyChairs, parseState, toQuery, won, clean } from '../lib/calc.mjs';
import { fitDots, gapFigures, gapNote, moreWords, roomChoices } from '../lib/gap.mjs';
import { seatPlan, seatSvg } from '../lib/seatmap.mjs';
import { procession, emptySoFar } from '../lib/procession.mjs';
import { livingSvg, livingWords } from '../lib/room.mjs';
import { figureWords, fitWords, hallWords, mergeSaid } from '../lib/said.mjs';
import { resultWords, asksText, askAgain, askLive, askText, backLines, replyText, shareText, sideName, icsFor, moneyEm, showNote, showStart, toldWords } from '../lib/words.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const config = JSON.parse($('#ec-config')?.textContent || '{}');
const comma = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const digits = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;

// 저장할 수 없는 브라우저(사생활 보호 모드 등)에서는 이 창이 열려 있는 동안만 기억합니다.
const memory = new Map();
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// 저장된 값이 기대한 모양(묶음이면 묶음, 글자면 글자)일 때만 씁니다. 아니면 없는 것으로 봅니다.
const fits = (v, fallback) => (fallback === null || isRecord(fallback) ? isRecord(v) : typeof v === typeof fallback);
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(`ec:${key}`);
      if (raw != null) {
        const v = JSON.parse(raw);
        if (fits(v, fallback)) return v;
      }
    } catch {
      /* 아래 메모리 값을 씁니다. */
    }
    return memory.has(key) ? memory.get(key) : fallback;
  },
  set(key, value) {
    memory.set(key, value);
    try {
      localStorage.setItem(`ec:${key}`, JSON.stringify(value));
    } catch {
      /* 메모리에만 둡니다. */
    }
  },
};
// 적어 둔 홀 가운데 모양이 맞는 것만 돌려줍니다.
function readHalls() {
  const all = store.get('halls', {});
  for (const [slug, v] of Object.entries(all)) if (!isRecord(v)) delete all[slug];
  return all;
}
// 저장된 묶음에서 숫자인 칸만 골라냅니다.
const numbersOf = (obj, keys) => Object.fromEntries(keys.filter((k) => typeof obj?.[k] === 'number' && Number.isFinite(obj[k])).map((k) => [k, obj[k]]));
const flagOf = (obj, key) => (typeof obj?.[key] === 'boolean' ? { [key]: obj[key] } : {});
const entityUrl = (slug) => `https://www.genrank.com/ko-kr/e/${encodeURIComponent(slug)}`;

/* ---------- 계산기 ---------- */

const form = $('#calc');
const sheet = $('#result');
let state = null;
const listeners = [];
const groupOf = (key) => config.groups?.[key] ?? null;
// 보증인원과 식대를 어디서 가져왔는지: 지역 묶음과, AI가 말한 숫자(ai)인지 소비자원 조사(kca)인지.
// 한 예식장의 숫자로 시작한 페이지에서는 basis가 빈 글입니다. wanted는 사용자가 마지막으로 고른 쪽입니다.
const start = { group: form?.dataset.group ?? '', basis: form?.dataset.basis ?? '', wanted: form?.dataset.basis || 'kca' };

function readForm() {
  const f = form.elements;
  return clean({
    groom: digits(f.groom.value),
    bride: digits(f.bride.value),
    guarantee: digits(f.guarantee.value),
    mealPrice: digits(f.mealPrice.value),
    split: f.mode.value === 's',
    kids: digits(f.kids.value),
    kidPrice: digits(f.kidPrice.value),
    kidsSeparate: f.kidsSeparate.checked,
  });
}

function writeForm(s) {
  const f = form.elements;
  f.groom.value = comma(s.groom);
  f.bride.value = comma(s.bride);
  f.guarantee.value = comma(s.guarantee);
  f.mealPrice.value = comma(s.mealPrice);
  f.mode.value = s.split ? 's' : 'c';
  f.kids.value = comma(s.kids);
  f.kidPrice.value = comma(s.kidPrice);
  f.kidsSeparate.checked = Boolean(s.kidsSeparate);
  if (s.kids > 0 || s.kidsSeparate) $('.kids', form).open = true;
  f.group.value = start.group;
  const ai = $('input[name="basis"][value="ai"]', form);
  if (ai) {
    ai.disabled = !groupOf(start.group)?.ai;
    f.basis.value = start.basis;
  }
}

function out(name, root = document) {
  return $(`[data-out="${name}"]`, root);
}

function render(announce = true) {
  endShow();
  const r = emptyChairs(state);
  const w = resultWords(r);
  const plan = seatPlan(state);
  sheet.dataset.tone = w.tone;
  const text = $('.r-text', sheet);
  if (!announce) text.setAttribute('aria-live', 'off');
  out('headline').textContent = w.headline;
  out('money').textContent = w.money;
  out('money').style.setProperty('--em', moneyEm(w.money));
  const how = out('how');
  how.textContent = w.how;
  how.classList.remove('is-note');
  how.style.minHeight = '';
  out('map').innerHTML = seatSvg(plan);
  out('lg').textContent = comma(plan.counts.groom);
  out('lb').textContent = comma(plan.counts.bride);
  out('le').textContent = comma(plan.counts.empty);
  const unit = out('unit');
  unit.hidden = plan.unit <= 1;
  unit.textContent = `그림에서는 의자 하나가 ${plan.unit}명입니다.`;
  const list = out('whatif');
  list.replaceChildren(...w.whatif.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
  const from = out('from');
  const first = JSON.parse(form.dataset.defaults);
  const untouched = start.group === form.dataset.group && start.basis === form.dataset.basis && state.guarantee === first.guarantee && state.mealPrice === first.mealPrice;
  const counted = countedWords(state, start.basis || 'kca', groupOf(start.group), config.kcaMonth);
  // 저장해 둔 가운데 값이 새 측정 주에 바뀌었으면, 지금의 가운데 값도 직접 넣은 숫자도 아닙니다.
  const kept = start.kept && counted.startsWith('직접') && state.guarantee === start.kept.guarantee && state.mealPrice === start.kept.mealPrice;
  from.textContent = untouched ? from.dataset.first : kept ? '지난번에 저장해 둔 숫자로 셌습니다.' : counted;
  const fromLink = $('a', from.parentElement);
  if (fromLink) fromLink.hidden = !from.textContent.includes('AI가');
  out('dock-head').textContent = w.headline;
  out('dock-money').textContent = w.money;
  if (!announce) requestAnimationFrame(() => text.setAttribute('aria-live', 'polite'));
  const kidsAsk = $('[data-kids-ask]');
  if (kidsAsk) kidsAsk.hidden = !(state.kids > 0 || state.kidsSeparate);
  for (const fn of listeners) fn(state, r);
}

// 숫자는 바로 이 기기에 저장합니다. 주소는 브라우저가 잦은 변경을 막으므로 조금 모았다가 바꿉니다.
let urlTimer = 0;
function remember() {
  store.set('guests', { groom: state.groom, bride: state.bride, kids: state.kids, kidPrice: state.kidPrice, kidsSeparate: state.kidsSeparate });
  store.set(`calc:${form.dataset.page}`, { guarantee: state.guarantee, mealPrice: state.mealPrice, split: state.split, group: start.group, basis: start.basis });
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const url = new URL(location.href);
    url.search = toQuery(state);
    history.replaceState(null, '', url);
  }, 400);
}

function update({ fromForm = true, announce = true } = {}) {
  if (fromForm) state = readForm();
  render(announce);
  remember();
}

/** 고른 지역 묶음의 가운데 값을 보증인원과 식대에 넣고, 어디서 가져온 숫자인지 알립니다. */
function fillStart() {
  const numbers = groupOf(start.group);
  if (!numbers) return;
  start.basis = start.wanted === 'ai' && numbers.ai ? 'ai' : 'kca';
  const { guarantee, mealPrice } = numbers[start.basis];
  state = clean({ ...readForm(), guarantee, mealPrice });
  writeForm(state);
  const short = start.wanted === 'ai' && !numbers.ai ? '이 묶음은 AI가 숫자를 말한 예식장이 모자랍니다. ' : '';
  out('start-hint').textContent = short + startWords(start.basis, numbers, config.kcaMonth, true);
  update({ fromForm: false });
}

function initCalculator() {
  const defaults = JSON.parse(form.dataset.defaults);
  const params = new URLSearchParams(location.search);
  const hasQuery = ['b', 'g', 'q', 'p'].some((k) => params.has(k));
  const guests = store.get('guests', null);
  // 부모님 답장(?from=b&b=100)에는 한쪽 하객 수만 담겨 있습니다. 나머지는 이 기기에 저장된 숫자를 그대로 씁니다.
  const from = ['g', 'b'].find((side) => params.get('from') === side && params.has(side));
  const saved = store.get(`calc:${form.dataset.page}`, null);
  if (hasQuery && !from) {
    state = parseState(params, defaults);
  } else {
    state = clean({
      ...defaults,
      ...numbersOf(guests, ['groom', 'bride', 'kids', 'kidPrice']),
      ...flagOf(guests, 'kidsSeparate'),
      ...numbersOf(saved, ['guarantee', 'mealPrice']),
      ...flagOf(saved, 'split'),
    });
    if (from) state = clean({ ...state, [from === 'g' ? 'groom' : 'bride']: digits(params.get(from)) });
  }
  // 지난번에 고른 지역 묶음은 그때 숫자가 그대로일 때만 되살립니다.
  if (saved?.guarantee === state.guarantee && saved?.mealPrice === state.mealPrice && groupOf(saved.group)) {
    start.group = saved.group;
    if (['ai', 'kca'].includes(saved.basis)) start.basis = saved.basis;
    if (start.basis) start.wanted = start.basis;
    start.kept = saved;
  }
  writeForm(state);
  render(false);
  initBack(from ? { side: from, n: from === 'g' ? state.groom : state.bride, known: Boolean(guests) } : null, guests);
  if (from) remember();

  form.addEventListener('input', (e) => {
    if (['group', 'basis'].includes(e.target.name)) return;
    update();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'group' || e.target.name === 'basis') {
      start.group = form.elements.group.value;
      if (e.target.name === 'basis') start.wanted = e.target.value;
      fillStart();
      pickGap(start.group);
      return;
    }
    if (e.target.matches('input[type="text"]')) e.target.value = comma(digits(e.target.value));
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('click', (e) => {
    const step = e.target.closest('.step');
    if (step) {
      const input = document.getElementById(step.dataset.for);
      input.value = comma(Math.max(0, digits(input.value) + Number(step.dataset.step)));
      update();
      return;
    }
    const chip = e.target.closest('[data-case]');
    if (!chip) return;
    const c = config.cases ?? {};
    const price = digits(form.elements.mealPrice.value) || defaults.mealPrice;
    const note = out('case-note');
    let said = '';
    if (chip.dataset.case === 'split' && c.split) {
      state = clean({ ...state, groom: c.split.groom, bride: c.split.bride, guarantee: c.split.groom_guarantee + c.split.bride_guarantee, mealPrice: price, split: true, kids: 0, kidsSeparate: false });
      said = `소비자원 보도자료 ${c.split.page}쪽 사례의 사람 수를 넣었습니다. 식대는 보도자료에 없어 지금 넣어 둔 ${won(price)}으로 계산합니다.`;
    } else if (chip.dataset.case === 'kids' && c.kids) {
      const half = Math.floor(c.kids.adults / 2);
      const kidPrice = state.kidPrice || Math.round(price / 2 / 1000) * 1000;
      state = clean({ ...state, groom: half, bride: c.kids.adults - half, guarantee: c.kids.guarantee, mealPrice: price, split: false, kids: c.kids.kids, kidPrice, kidsSeparate: true });
      said = `소비자원 보도자료 ${c.kids.page}쪽 사례의 사람 수를 넣었습니다. 식대는 보도자료에 없어 어른 ${won(price)}, 어린이 ${won(kidPrice)}으로 넣었습니다. 견적서 숫자로 바꿔 보세요.`;
    } else {
      state = clean(defaults);
      Object.assign(start, { group: form.dataset.group, basis: form.dataset.basis, wanted: form.dataset.basis || 'kca' });
      out('start-hint').textContent = out('start-hint').dataset.first;
    }
    if (note) {
      note.hidden = !said;
      note.textContent = said;
    }
    writeForm(state);
    update({ fromForm: false });
    sheet.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

function todayYmd() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** 다시 온 사람에게 지난번 계산, 남은 날, 새로 받은 답을 맨 위에 적어 줍니다. */
function initBack(reply, guests) {
  const box = $('[data-back]');
  if (!box) return;
  const today = todayYmd();
  const lines = backLines({
    today,
    seen: store.get('seen', null),
    reply,
    result: guests ? emptyChairs(state) : null,
    wedding: store.get('wedding', null),
    week: config.week,
    told: config.told,
    said: groupOf(start.group)?.ai ? { key: start.group, name: groupOf(start.group).name, guarantee: groupOf(start.group).ai.guarantee } : null,
  });
  box.hidden = !lines.length;
  box.replaceChildren(...lines.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
  const said = Object.fromEntries(Object.entries(config.groups ?? {}).filter(([, n]) => n.ai).map(([key, n]) => [key, n.ai.guarantee]));
  store.set('seen', { at: today, week: config.week, ...config.told, said });
}

/* ---------- 예식 날 미리 보기 ----------
   보증인원만큼 빈 의자를 놓고 하객을 들여보냅니다. 한 명이 앉을 때마다 빈 의자값이 줄다가
   더 줄지 않는 곳에서 멈춥니다. 움직임을 줄여 달라고 설정한 기기에서는 하객이 걸어 다니지 않고
   의자가 제자리에서 하나씩 채워집니다. */

let show = null;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function endShow() {
  if (!show) return;
  const { raf, running, clock } = show;
  show = null;
  cancelAnimationFrame(raf);
  clock.onfinish = null;
  clock.cancel();
  for (const a of running) a.cancel();
  $('.r-text', sheet).setAttribute('aria-live', 'polite');
  $('[data-show]').textContent = '다시 보기';
}

/** 금액 아래 설명을 다른 말로 바꿉니다. 높이를 그대로 두어 좌석 그림이 밀리지 않습니다. */
function tell(text, strong = true) {
  const how = out('how');
  how.style.minHeight = `${how.offsetHeight}px`;
  how.classList.toggle('is-note', strong);
  how.textContent = text;
}

function playShow() {
  const plan = seatPlan(state);
  const { steps, total } = procession(plan);
  if (!steps.length) {
    tell('올 것 같은 하객 수를 먼저 적어 주세요.');
    return;
  }
  const quiet = calm();
  // 금액과 좌석이 한 화면에 들어오도록 결과 종이를 위로 올린 뒤 시작합니다.
  const away = sheet.getBoundingClientRect().top < 0 || $('.seatmap', sheet).getBoundingClientRect().bottom > innerHeight;
  if (away) sheet.scrollIntoView({ block: 'start', behavior: quiet ? 'instant' : 'smooth' });
  const lead = away && !quiet ? 500 : 300;

  const map = out('map');
  map.innerHTML = seatSvg(plan, { under: true });
  const chairs = $$('.ch', map);
  const running = steps.map((s) => (quiet
    ? chairs[s.chair].animate([{ opacity: 0 }, { opacity: 1 }], { delay: lead + s.delay + s.duration - 200, duration: 200, fill: 'backwards' })
    : chairs[s.chair].animate([
      { transform: `translate(${s.from.x}px, ${s.from.y}px)` },
      { transform: `translate(${s.turn.x}px, ${s.turn.y}px)`, offset: 0.7 },
      { transform: 'translate(0, 0)' },
    ], { delay: lead + s.delay, duration: s.duration, easing: 'ease-out', fill: 'backwards' })));
  // 다 앉고 나면 남은 의자가 차례로 튀어 올라 눈에 들어옵니다.
  const left = chairs.filter((c) => c.classList.contains('e'));
  const seatedAt = lead + total;
  if (!quiet) {
    left.forEach((c, i) => running.push(c.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.9)', offset: 0.35 }, { transform: 'scale(1)' }],
      { delay: seatedAt + (700 * i) / left.length, duration: 420, easing: 'ease-out' },
    )));
  }
  const clock = map.animate([{ opacity: 1 }, { opacity: 1 }], seatedAt + (left.length && !quiet ? 1150 : 200));

  const arrivals = steps.map((s) => ({ at: lead + s.delay + s.duration, mark: s.mark }));
  const { groom, bride, mealPrice } = plan.result.input;
  const seated = { g: 0, b: 0 };
  let next = 0;
  let shown = -1;
  // 줄어드는 숫자를 화면 낭독기가 하나하나 읽지 않게 하고, 끝난 뒤의 결과만 알립니다.
  $('.r-text', sheet).setAttribute('aria-live', 'off');
  tell(showStart(plan.result), false);
  const tick = () => {
    if (!show) return;
    while (next < arrivals.length && arrivals[next].at <= (clock.currentTime ?? 0)) {
      seated[arrivals[next].mark] += 1;
      next += 1;
    }
    const all = next === arrivals.length;
    const empty = emptySoFar(plan, all ? groom : Math.min(groom, seated.g * plan.unit), all ? bride : Math.min(bride, seated.b * plan.unit));
    if (empty !== shown) {
      // 숫자가 줄어도 글자 크기가 출렁이지 않게, 처음 금액의 폭에 맞춘 크기를 끝까지 씁니다.
      if (shown < 0) out('money').style.setProperty('--em', moneyEm(won(empty * mealPrice)));
      out('headline').textContent = `빈 의자 ${comma(empty)}개`;
      out('money').textContent = won(empty * mealPrice);
      shown = empty;
    }
    show.raf = requestAnimationFrame(tick);
  };
  show = { raf: 0, running, clock };
  $('[data-show]').textContent = '건너뛰기';
  clock.onfinish = () => {
    render();
    tell(showNote(emptyChairs(state)));
  };
  tick();
}

function initShow() {
  const btn = $('[data-show]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (show) show.clock.finish();
    else playShow();
  });
}

/* ---------- 우리 집에 놓아 보기 ----------
   카메라 화면을 다루는 코드는 단추를 눌렀을 때만 받습니다(room.js). */

function paintLiving(_, r) {
  for (const btn of $$('[data-room]')) btn.hidden = r.emptySeats === 0;
  const box = $('[data-living]');
  if (!box) return;
  out('living', box).innerHTML = livingSvg(r.emptySeats);
  out('living-say', box).textContent = livingWords(r.emptySeats).text;
}

/** 내 숫자로 놓기. 홈에서는 AI가 말한 보증인원이면 몇 개가 되는지도 바꿔 가며 볼 수 있습니다. */
function ownChoices() {
  const r = emptyChairs(state);
  const mine = { label: `지금 넣은 ${comma(r.totalGuarantee)}명`, count: r.emptySeats, price: state.mealPrice };
  const more = out('more');
  if (!more || more.parentElement.hidden) return [mine];
  const numbers = groupOf(more.dataset.group);
  const ai = roomChoices(state, numbers).at(-1);
  return [mine, { ...ai, label: `${numbers.name}, ${ai.label}` }];
}

function initRoom() {
  const bind = (btn, choicesOf) => {
    const label = $('[data-label]', btn);
    const name = label.textContent;
    btn.addEventListener('click', async () => {
      // 아이폰은 누른 바로 그 순간에만 기울기 센서를 켜도 되는지 물을 수 있습니다.
      if (matchMedia('(pointer: coarse)').matches) window.DeviceOrientationEvent?.requestPermission?.().catch(() => {});
      btn.disabled = true;
      label.textContent = '의자를 옮기는 중';
      try {
        const { openRoom } = await import(`${config.base}${config.room}`);
        openRoom({ choices: choicesOf(), site: config.url.replace(/^https?:\/\//, ''), calm: calm(), back: btn });
        label.textContent = name;
      } catch {
        label.textContent = '불러오지 못했습니다. 다시 누르기';
      }
      btn.disabled = false;
    });
  };
  for (const btn of $$('[data-room]')) bind(btn, ownChoices);
  for (const btn of $$('[data-gap-room]')) bind(btn, () => roomChoices(state, groupOf(gapKey())));
}

/* ---------- AI가 말한 보증인원과 조사한 보증인원 견주기 ---------- */

const gapBox = $('[data-gap]');
const gapKey = () => $('input[name="gap-group"]:checked', gapBox).value;

/** 계산기에서 고른 지역 묶음을 견주는 그림에서도 고릅니다. */
function pickGap(key) {
  const radio = gapBox && $(`input[name="gap-group"][value="${CSS.escape(key)}"]`, gapBox);
  if (!radio) return;
  radio.checked = true;
  paintGap();
}

function paintGap() {
  const more = out('more');
  if (more) {
    const numbers = groupOf(more.dataset.group);
    // 이미 그 숫자로 세고 있으면 같은 말을 되풀이하지 않습니다.
    more.parentElement.hidden = state.guarantee === numbers.ai.guarantee && state.mealPrice === numbers.ai.mealPrice;
    more.textContent = moreWords(state, numbers);
  }
  if (!gapBox) return;
  const numbers = groupOf(gapKey());
  out('gap-say', gapBox).textContent = gapWords(state, numbers);
  out('gap', gapBox).innerHTML = gapFigures(state, numbers);
  out('gap-note', gapBox).textContent = gapNote(numbers, numbers.history);
  $('[data-gap-room]', gapBox).hidden = !roomChoices(state, numbers).some((c) => c.count);
  const list = JSON.parse($('[data-fit]', gapBox).dataset.lists)[gapKey()];
  out('fit', gapBox).textContent = fitWords(list, state);
  out('fit-rows', gapBox).innerHTML = fitDots(list, state);
}

function initGap() {
  if (!gapBox) return;
  gapBox.addEventListener('change', (e) => {
    if (e.target.name === 'gap-group') paintGap();
  });
  $('[data-gap-use]', gapBox).addEventListener('click', () => {
    Object.assign(start, { group: gapKey(), wanted: 'ai' });
    fillStart();
    sheet.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  });
}

/* ---------- 전화해서 적어 두는 표 ---------- */

function hallResult(saved) {
  if (!saved?.g || !saved?.p) return null;
  return emptyChairs({ ...state, guarantee: saved.g, mealPrice: saved.p });
}

function paintHallRow(row) {
  const all = readHalls();
  const saved = all[row.dataset.hall];
  const outEl = out('hall', row);
  const ai = row.dataset.ai ? JSON.parse(row.dataset.ai) : null;
  for (const input of $$('input[data-k]', row)) {
    if (document.activeElement !== input) input.value = saved?.[input.dataset.k] ? comma(saved[input.dataset.k]) : '';
  }
  const w = hallWords(ai, saved, state);
  row.className = row.className.replace(/\btone-\w+/, `tone-${w.tone}`);
  const words = [w.lead, w.main, w.note].filter(Boolean).join(' ');
  if (outEl.dataset.words === words) return;
  outEl.dataset.words = words;
  const part = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  outEl.replaceChildren(...[w.lead && part('span', w.lead), w.main && part('strong', w.main), w.note && part('span', w.note)].filter(Boolean).flatMap((e, i) => (i ? [' ', e] : [e])));
}

function paintAllHalls() {
  for (const row of $$('.hall-row')) paintHallRow(row);
  paintMine();
}

const isTyped = (slug) => slug.startsWith('my:');

function paintMine() {
  const all = readHalls();
  const box = $('[data-my-halls]');
  if (box) {
    const onPage = new Set($$('[data-hall-list] .hall-row').map((r) => r.dataset.hall));
    const rows = Object.entries(all).filter(([slug, v]) => !onPage.has(slug) && (isTyped(slug) || v.g || v.p));
    box.hidden = rows.length === 0;
    const list = $('[data-my-list]', box);
    const keep = new Set(rows.map(([slug]) => slug));
    for (const li of $$('.hall-row', list)) if (!keep.has(li.dataset.hall)) li.remove();
    for (const [slug, v] of rows) {
      if ($(`.hall-row[data-hall="${CSS.escape(slug)}"]`, list)) continue;
      list.append(buildHallRow({
        slug,
        name: v.name ?? slug.replace(/^my:/, ''),
        removable: true,
        meta: isTyped(slug) ? '직접 적어 넣은 홀' : 'AI가 이름을 댄 곳',
        genrank: isTyped(slug) ? '' : entityUrl(slug),
      }));
    }
    for (const row of $$('.hall-row', list)) paintHallRow(row);
  }
  paintSummary(all);
}

// 숫자를 적어 둔 홀이 둘 이상이면 식대 합계가 가장 적은 곳을 알려 줍니다.
function paintSummary(all) {
  const el = out('hall-sum');
  if (!el) return;
  const done = Object.entries(all)
    .map(([slug, v]) => ({ name: v.name ?? slug.replace(/^my:/, ''), r: hallResult(v) }))
    .filter((x) => x.r)
    .sort((a, b) => a.r.mealTotal - b.r.mealTotal);
  if (done.length < 2) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  const low = done[0];
  const high = done.at(-1);
  el.hidden = false;
  el.textContent = low.r.mealTotal === high.r.mealTotal
    ? `숫자를 적어 둔 ${done.length}곳의 식대 합계가 ${won(low.r.mealTotal)}으로 같습니다.`
    : `숫자를 적어 둔 ${done.length}곳 가운데 식대 합계가 가장 적은 곳은 ${low.name}, ${won(low.r.mealTotal)}입니다. 가장 많은 ${high.name}보다 ${won(high.r.mealTotal - low.r.mealTotal)} 적습니다.`;
}

function buildHallRow({ slug, name, meta = '', link = '', genrank = '', figures = [], removable = false }) {
  const li = document.createElement('li');
  li.className = `hall-row tone-none${isTyped(slug) ? ' typed' : ''}`;
  li.dataset.hall = slug;
  li.dataset.hallName = name;
  if (figures.length) li.dataset.ai = JSON.stringify(mergeSaid(figures));
  const id = `m-${Math.random().toString(36).slice(2, 8)}`;
  const head = document.createElement('div');
  head.className = 'hall-id';
  const title = document.createElement(link ? 'a' : 'span');
  title.className = 'hall-name';
  title.textContent = name;
  if (link) title.href = link;
  head.append(title);
  if (meta || genrank) {
    const m = document.createElement('span');
    m.className = 'hall-meta';
    m.textContent = meta ? `${meta} ` : '';
    if (genrank) {
      const a = Object.assign(document.createElement('a'), { href: genrank, rel: 'noopener', textContent: 'GenRank.com에서 보기' });
      m.append(a);
    }
    head.append(m);
  }
  head.append(Object.assign(document.createElement('a'), { className: 'hall-tel', href: `https://map.naver.com/p/search/${encodeURIComponent(name)}`, rel: 'noopener', textContent: '네이버 지도에서 전화번호 찾기' }));
  if (figures.length) {
    const span = (className, textContent) => Object.assign(document.createElement('span'), { className, textContent });
    const box = span('hall-ai', '');
    box.append(span('hall-ai-h', 'AI가 말한 숫자'));
    for (const f of figures) {
      const fig = span('fig', '');
      fig.append(Object.assign(document.createElement('b'), { textContent: f.ai }), ` ${figureWords(f)}`);
      box.append(fig);
    }
    head.append(box);
  }
  if (removable) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'link-btn', textContent: '지우기' });
    b.dataset.removeHall = slug;
    b.setAttribute('aria-label', `${name} 지우기`);
    head.append(b);
  }
  const inputs = document.createElement('div');
  inputs.className = 'hall-inputs';
  inputs.innerHTML = `<label for="${id}-g">들은 보증인원</label><span class="numbox numbox-s"><input id="${id}-g" type="text" inputmode="numeric" autocomplete="off" data-k="g" placeholder="예: 200"><span class="unit">명</span></span>
<label for="${id}-p">들은 식대</label><span class="numbox numbox-s"><input id="${id}-p" type="text" inputmode="numeric" autocomplete="off" data-k="p" placeholder="예: 68,000"><span class="unit">원</span></span>`;
  const p = document.createElement('p');
  p.className = 'hall-out';
  p.dataset.out = 'hall';
  li.append(head, inputs, p);
  return li;
}

function initHalls() {
  document.addEventListener('input', (e) => {
    const input = e.target.closest('.hall-row input[data-k]');
    if (!input) return;
    const row = input.closest('.hall-row');
    const all = readHalls();
    const cur = all[row.dataset.hall] ?? { name: row.dataset.hallName };
    cur[input.dataset.k] = digits(input.value);
    cur.name = row.dataset.hallName;
    all[row.dataset.hall] = cur;
    store.set('halls', all);
    for (const twin of $$(`.hall-row[data-hall="${CSS.escape(row.dataset.hall)}"]`)) paintHallRow(twin);
    paintSummary(all);
  });
  // 하객 수를 바꾸면 모든 줄이 한꺼번에 바뀝니다. 화면 낭독기에는 지금 숫자를 적고 있는 줄만 알립니다.
  document.addEventListener('focusin', (e) => {
    const row = e.target.closest?.('.hall-row');
    if (row && e.target.matches('input[data-k]')) out('hall', row).setAttribute('aria-live', 'polite');
  });
  document.addEventListener('focusout', (e) => {
    const input = e.target.closest?.('.hall-row input[data-k]');
    if (!input) return;
    if (input.value) input.value = comma(digits(input.value));
    out('hall', input.closest('.hall-row')).removeAttribute('aria-live');
  });
  document.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove-hall]');
    if (!rm) return;
    const all = readHalls();
    delete all[rm.dataset.removeHall];
    store.set('halls', all);
    paintAllHalls();
  });
  for (const f of $$('[data-add-hall]')) {
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = f.elements.name.value.trim().slice(0, 40);
      if (!name) {
        f.elements.name.focus();
        return;
      }
      const slug = `my:${name}`;
      const all = readHalls();
      all[slug] = all[slug] ?? { name };
      store.set('halls', all);
      f.reset();
      paintMine();
      const row = $(`.hall-row[data-hall="${CSS.escape(slug)}"]`);
      if (row) $('input[data-k="g"]', row)?.focus();
    });
  }
  listeners.push(paintAllHalls);
  paintAllHalls();
}

/* ---------- AI가 말한 보증인원과 내 하객 수 견주기, AI에게 다시 물을 글 ---------- */

function paintAgain() {
  const box = $('[data-again]');
  if (box) out('again', box).textContent = askAgain(emptyChairs(state), box.dataset.where);
}

/* ---------- 지역을 골라 이름이 나온 곳 불러오기 ---------- */

function initRegionPicker() {
  const pick = $('[data-region-pick]');
  const box = $('[data-region-out]');
  if (!pick || !box) return;
  const idle = [...box.childNodes];
  let token = 0;

  const say = (text, cls = 'loading') => {
    box.replaceChildren(Object.assign(document.createElement('p'), { className: cls, textContent: text }));
  };

  async function load(slug) {
    const mine = (token += 1);
    if (!slug) {
      box.replaceChildren(...idle);
      return;
    }
    say('이름이 나온 곳을 불러오는 중입니다.');
    const slow = setTimeout(() => { if (mine === token) say('평소보다 오래 걸립니다. 조금만 기다려 주세요.'); }, 4000);
    const ctrl = new AbortController();
    const giveUp = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(`${config.base}data/r/${encodeURIComponent(slug)}.json`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (mine !== token) return;
      const frag = document.createDocumentFragment();
      const lead = document.createElement('p');
      lead.className = 'region-lead';
      lead.textContent = data.answers ? `“${data.question.text}”라고 물었습니다. ${toldWords(data.answers, data.said, data.pay)} ` : `“${data.question.text}”라고 물었지만 이번 측정 주에는 글로 된 답이 없었습니다. `;
      lead.append(Object.assign(document.createElement('a'), { href: `${config.base}r/${encodeURIComponent(slug)}/`, textContent: `${data.name} 페이지에서 답마다 보기` }));
      frag.append(lead);
      if (!data.halls.length) {
        frag.append(Object.assign(document.createElement('p'), { className: 'empty', textContent: '이 질문의 AI 답에는 웨딩홀 이름이 나오지 않았습니다. 알아보는 홀이 있다면 아래에 직접 적어 넣으세요.' }));
      } else {
        const ul = document.createElement('ul');
        ul.className = 'rows hall-list';
        ul.dataset.hallList = '';
        for (const h of data.halls) {
          ul.append(buildHallRow({
            slug: h.slug,
            name: h.name,
            meta: `AI ${h.models}곳이 이름을 댐, 4주 동안 ${comma(h.mentions)}번`,
            link: h.page ? `${config.base}hall/${encodeURIComponent(h.slug)}/` : '',
            genrank: entityUrl(h.slug),
            figures: h.figures,
          }));
        }
        frag.append(ul);
      }
      const src = document.createElement('p');
      src.className = 'src';
      const [y, m, d] = String(data.week_start).split('-').map(Number);
      const week = y && m && d ? `${y}년 ${m}월 ${d}일` : data.week_start;
      src.append(Object.assign(document.createElement('strong'), { textContent: '출처: GenRank.com' }), ' ', Object.assign(document.createElement('span'), { className: 'nb', textContent: `측정 주 ${week}` }), ' ');
      src.append(Object.assign(document.createElement('a'), { href: `https://www.genrank.com/ko-kr/q/${encodeURIComponent(data.question.slug)}`, rel: 'noopener', textContent: 'GenRank.com에서 이 질문의 답 원문 보기' }));
      frag.append(src);
      box.replaceChildren(frag);
      store.set('region', slug);
      const again = $('[data-again]');
      if (again) again.dataset.where = data.name;
      paintAgain();
      const now = groupOf(start.group)?.[start.basis];
      const untouched = now && state.guarantee === now.guarantee && state.mealPrice === now.mealPrice;
      if (untouched && form.dataset.page === 'home' && start.group !== data.group && groupOf(data.group)) {
        start.group = data.group;
        fillStart();
        pickGap(start.group);
      }
      paintAllHalls();
    } catch (err) {
      if (mine !== token) return;
      const p = Object.assign(document.createElement('p'), { className: 'error', textContent: err?.name === 'AbortError' ? '15초 안에 받지 못했습니다. 연결을 확인하고 다시 시도해 주세요. ' : '이 지역 자료를 불러오지 못했습니다. ' });
      const retry = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-line', textContent: '다시 불러오기' });
      retry.addEventListener('click', () => load(slug));
      p.append(retry);
      box.replaceChildren(p);
    } finally {
      clearTimeout(slow);
      clearTimeout(giveUp);
    }
  }

  pick.addEventListener('change', () => load(pick.value));
  for (const chip of $$('[data-region]')) {
    chip.addEventListener('click', () => {
      pick.value = chip.dataset.region;
      load(pick.value);
    });
  }
  const last = store.get('region', '');
  if (last && pick.querySelector(`option[value="${CSS.escape(last)}"]`)) {
    pick.value = last;
    load(last);
  }
}

/* ---------- 물어볼 질문: 표시, 복사, 보내기, 달력 ---------- */

function initAsks() {
  const asked = store.get('asks', {});
  for (const box of $$('[data-ask]')) {
    box.checked = Boolean(asked[box.dataset.ask]);
    box.addEventListener('change', () => {
      const cur = store.get('asks', {});
      cur[box.dataset.ask] = box.checked;
      store.set('asks', cur);
    });
  }
  const tell = (text, status = out('status')) => {
    if (!status) return;
    status.textContent = '';
    requestAnimationFrame(() => { status.textContent = text; });
  };
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
      return ok;
    }
  };
  const shareUrl = () => {
    const url = new URL(location.href);
    url.search = state ? toQuery(state) : '';
    url.hash = '';
    return url.toString();
  };
  // 휴대폰의 보내기 창을 띄우고, 보내기 창이 없는 브라우저에서는 글을 복사합니다.
  const send = async (text, copied, status) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: '빈 의자값', text });
        tell('보냈습니다.', status);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    tell((await copy(text)) ? copied : '복사하지 못했습니다. 주소창의 주소를 직접 복사해 주세요.', status);
  };
  const pageUrl = (path, query) => `${new URL(config.base + path, location.href)}?${query}`;
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'ask') {
      const { side } = btn.dataset;
      const status = out('ask-status');
      status.hidden = false;
      await send(askText(side, pageUrl('ask/', `s=${side}&${toQuery(state)}`)), `${sideName(side)} 부모님께 보낼 글을 복사했습니다. 대화창에 붙여 넣으세요.`, status);
    }
    if (btn.dataset.act === 'reply') {
      const { side, n } = askp();
      await send(replyText(side, n, pageUrl('', `from=${side}&${side}=${n}`)), '답장을 복사했습니다. 대화창에 붙여 넣어 보내 주세요.', out('askp-status'));
    }
    if (btn.dataset.act === 'copy') {
      const ok = await copy(asksText({ kids: state?.kids > 0 }));
      tell(ok ? '질문을 복사했습니다. 메모나 대화창에 붙여 넣으세요.' : '복사하지 못했습니다. 질문을 길게 눌러 직접 복사해 주세요.');
    }
    if (btn.dataset.act === 'copy-again') {
      const ok = await copy(out('again').textContent);
      tell(ok ? '복사했습니다. AI 대화창에 붙여 넣으세요.' : '복사하지 못했습니다. 글을 길게 눌러 직접 복사해 주세요.', out('again-status'));
    }
    if (btn.dataset.act === 'share') {
      await send(shareText(emptyChairs(state), shareUrl()), '계산 결과와 질문, 같은 숫자가 열리는 주소를 복사했습니다.');
    }
  });
  for (const f of $$('[data-remind]')) {
    const saved = store.get('wedding', null);
    if (saved?.weddingDate) f.elements.weddingDate.value = saved.weddingDate;
    if (saved?.daysBefore) f.elements.daysBefore.value = saved.daysBefore;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const weddingDate = f.elements.weddingDate.value;
      const daysBefore = digits(f.elements.daysBefore.value) || 14;
      const ics = icsFor({ weddingDate, daysBefore, url: shareUrl(), today: todayYmd() });
      if (!ics) {
        tell('예식 날짜를 먼저 골라 주세요.');
        f.elements.weddingDate.focus();
        return;
      }
      store.set('wedding', { weddingDate, daysBefore });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: '보증인원-확정.ics' });
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      const both = ics.includes('UID:recount');
      tell(`${both ? `예식 ${daysBefore + 14}일 전과 ${daysBefore}일 전` : `예식 ${daysBefore}일 전`} 아침에 알림이 가도록 달력 파일을 만들었습니다. 열어서 달력에 넣으세요.`);
    });
  }
}

/* ---------- 부모님이 하객 수를 답장하는 화면 ---------- */

const askBox = $('[data-askp]');

/** 지금 묻는 쪽, 고른 하객 수, 그 수로 한 계산. */
function askp() {
  const params = new URLSearchParams(location.search);
  const side = params.get('s') === 'g' ? 'g' : 'b';
  const given = parseState(params, JSON.parse(askBox.dataset.defaults));
  const key = side === 'g' ? 'groom' : 'bride';
  const input = $('[data-askp-n]', askBox);
  const n = input.dataset.touched ? clean({ [key]: digits(input.value) })[key] : given[key];
  return { side, n, result: emptyChairs({ ...given, [key]: n }) };
}

function initAskPage() {
  const input = $('[data-askp-n]', askBox);
  const paint = () => {
    const { side, n, result } = askp();
    out('askp-side').textContent = sideName(side);
    if (document.activeElement !== input) input.value = comma(n);
    out('askp-live').textContent = askLive(result);
    $('[data-act="reply"]', askBox).textContent = `${comma(n)}명으로 답장하기`;
  };
  input.addEventListener('input', () => { input.dataset.touched = '1'; paint(); });
  input.addEventListener('blur', paint);
  for (const b of $$('[data-askp-step]', askBox)) {
    b.addEventListener('click', () => {
      input.value = comma(Math.max(0, askp().n + Number(b.dataset.askpStep)));
      input.dataset.touched = '1';
      paint();
    });
  }
  paint();
}

if (askBox) initAskPage();
if (form && sheet) {
  initCalculator();
  initShow();
  initRoom();
  initGap();
  listeners.push(paintGap, paintAgain, paintLiving);
  paintLiving(state, emptyChairs(state));
  paintGap();
  paintAgain();
  initHalls();
  initRegionPicker();
}
initAsks();
document.documentElement.classList.add('js');
