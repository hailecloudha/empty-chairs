// 지역을 고르면 그 지역 자료(data/r/<지역>.json)를 받아 옵니다. GenRank.com 응답에서 미리 뽑아 둔 파일이라 키가 필요 없습니다.
// 불러오는 중, 4초 넘게 걸릴 때, 15초 안에 못 받았을 때, 받지 못했을 때, 비었을 때 보여 줄 글은
// 처음 HTML의 <template data-say="…">에 있습니다(src/site/parts.mjs의 loadingWords).

import { $, $$, comma, config, make, store } from './base.js';
import { toldWords } from '../lib/words.mjs';

const SLOW = 4000;
const GIVE_UP = 15000;

/** 처음 HTML에 넣어 둔 안내 글을 꺼냅니다. */
const words = (name) => $(`template[data-say="${name}"]`).content.cloneNode(true);

const weekWords = (ymd) => {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return y && m && d ? `${y}년 ${m}월 ${d}일` : ymd;
};

/** 받은 자료를 화면에 놓을 조각으로 바꿉니다. buildRow는 전화 기록표의 한 줄을 만드는 함수(app.js)입니다. */
function regionView(data, buildRow) {
  const asked = `“${data.question.text}”라고 물었`;
  const lead = make('p', { className: 'region-lead' },
    data.answers ? `${asked}습니다. ${toldWords(data.answers, data.said, data.pay)} ` : `${asked}지만 이번 측정 주에는 글로 된 답이 없었습니다. `,
    make('a', { href: `${config.base}r/${encodeURIComponent(data.slug)}/`, textContent: `${data.name} 페이지에서 답마다 보기` }));
  const list = make('ul', { className: 'rows hall-list' }, ...data.halls.map((h) => buildRow({
    slug: h.slug,
    name: h.name,
    meta: `AI ${h.models}곳이 이름을 댐, 4주 동안 ${comma(h.mentions)}번`,
    link: h.page ? `${config.base}hall/${encodeURIComponent(h.slug)}/` : '',
    genrank: `https://www.genrank.com/ko-kr/e/${encodeURIComponent(h.slug)}`,
    figures: h.figures,
  })));
  list.dataset.hallList = '';
  const source = make('p', { className: 'src' },
    make('strong', { textContent: '출처: GenRank.com' }), ' ',
    make('span', { className: 'nb', textContent: `측정 주 ${weekWords(data.week_start)}` }), ' ',
    make('a', { href: `https://www.genrank.com/ko-kr/q/${encodeURIComponent(data.question.slug)}`, rel: 'noopener', textContent: `GenRank.com 질문 ‘${data.question.text}’ 답 원문 보기` }));
  return [lead, data.halls.length ? list : words('empty'), source];
}

/**
 * @param {{buildRow: (hall: object) => HTMLElement, onRegion: (data: object) => void}} opts
 *   onRegion은 자료를 받은 뒤 계산기와 다시 물을 질문을 그 지역에 맞추는 함수
 */
export function initRegionPicker({ buildRow, onRegion }) {
  const pick = $('[data-region-pick]');
  const box = $('[data-region-out]');
  if (!pick || !box) return;
  const idle = [...box.childNodes];
  let turn = 0;

  async function load(slug) {
    const mine = (turn += 1);
    const show = (...nodes) => { if (mine === turn) box.replaceChildren(...nodes); };
    const failed = (name) => {
      show(words(name));
      $('[data-retry]', box)?.addEventListener('click', () => load(slug));
    };
    if (!slug) {
      show(...idle);
      return;
    }
    show(words('loading'));
    const slow = setTimeout(() => show(words('slow')), SLOW);
    const stop = new AbortController();
    const giveUp = setTimeout(() => stop.abort(), GIVE_UP);
    try {
      const res = await fetch(`${config.base}data/r/${encodeURIComponent(slug)}.json`, { signal: stop.signal });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (mine !== turn) return;
      show(...regionView(data, buildRow));
      store.set('region', slug);
      onRegion(data);
    } catch (err) {
      if (mine === turn) failed(err?.name === 'AbortError' ? 'timeout' : 'failed');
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
