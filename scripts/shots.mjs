#!/usr/bin/env node
// 만든 사이트를 진짜 브라우저(Edge 또는 Chrome, 화면 없이)로 열어 눌러 보고 사진을 찍습니다.
// 따로 설치할 것 없이 Node에 들어 있는 WebSocket으로 브라우저를 직접 조종합니다.
//
//   node scripts/serve.mjs --dir dist-demo            (다른 창에서 먼저 실행)
//   node scripts/shots.mjs --url http://localhost:4173 --out shots
//
// 하는 일: ① 계산기·사례 단추·지역 고르기·홀 적어 두기를 실제로 눌러 결과를 확인하고
//          ② 좁은 화면(360px)에서 옆으로 넘치는 곳이 없는지 보고 ③ 화면 사진을 저장합니다.
// 하나라도 어긋나면 마지막에 목록을 보여 주고 종료 코드 1로 끝납니다.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, sleep } from './lib/browser.mjs';
import { qrSvg } from '../src/lib/qr.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const base = option('url', 'http://localhost:4173').replace(/\/+$/, '');
const outDir = path.resolve(option('out', 'shots'));
const only = option('only', '');
// 점검은 묶음으로 나눠 함께 돌릴 수 있습니다. --part 에 쉼표로 적고, 적지 않으면 모두 합니다.
//   calc(계산기), room(방에 놓아 보기), people(묻고 초대하기), lists(지역, 홀, 저장), layout(화면 모양)
//   click 은 layout 을 뺀 네 가지입니다.
const CLICK = ['calc', 'room', 'people', 'lists'];
const chosenParts = option('part', '').split(',').filter(Boolean);
const doing = (name) => (!only || only === 'check') && (!chosenParts.length || chosenParts.includes(name) || (CLICK.includes(name) && chosenParts.includes('click')));

async function main() {
  await mkdir(outDir, { recursive: true });
  // 진짜 카메라 대신 브라우저에 들어 있는 시험용 영상을 씁니다. 손가락으로 쓰는 기기로 바꿔 열 때만 켜집니다.
  const browser = await launch({ flags: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const problems = [];
  const notes = [];
  const pageErrors = [];
  try {
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => browser.send(method, params, sessionId);
    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Log.enable');
    await cdp('DOM.enable');
    await cdp('CSS.enable');
    browser.on((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text ?? '오류');
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') pageErrors.push(`${msg.params.entry.text} ${msg.params.entry.url ?? ''}`);
    });

    const js = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const size = (width, height, scale = 2) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 700 });
    const open = async (p) => {
      const loaded = new Promise((resolve) => {
        const off = (msg) => { if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') resolve(); };
        browser.on(off);
      });
      await cdp('Page.navigate', { url: `${base}${p}` });
      await Promise.race([loaded, sleep(8000)]);
      await js('document.fonts.ready.then(() => true)');
      await sleep(150);
    };
    const shot = async (name, selector = null) => {
      let params = { format: 'png' };
      if (selector) {
        const box = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.max(0, r.left + scrollX - 12), y: Math.max(0, r.top + scrollY - 12), width: Math.min(r.width + 24, innerWidth), height: r.height + 24 }; })()`);
        if (!box) {
          problems.push(`사진 ${name}: ${selector} 가 화면에 없습니다.`);
          return;
        }
        params = { format: 'png', clip: { ...box, scale: 1 }, captureBeyondViewport: true };
      }
      const { data } = await cdp('Page.captureScreenshot', params);
      await writeFile(path.join(outDir, `${name}.png`), Buffer.from(data, 'base64'));
    };
    /** 글꼴 파일에 없는 글자는 기기 글꼴로 나와 모양이 튑니다. 글자마다 실제로 쓰인 글꼴을 물어봅니다. */
    const strayLetters = async (within = 'body') => {
      const texts = await js(`(() => { let n = 0; const list = []; for (const e of document.querySelectorAll('${within}, ${within} *')) { e.removeAttribute('data-ft'); if (e.closest('script, style, noscript, select, input, svg, .typed')) continue; const own = [...e.childNodes].filter((c) => c.nodeType === 3 && c.data.trim()).map((c) => c.data.trim()).join(' '); const r = e.getBoundingClientRect(); if (!own || !r.width || !r.height) continue; e.setAttribute('data-ft', n); list.push(own.slice(0, 40)); n += 1; } return list; })()`);
      const { root } = await cdp('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-ft]' });
      const stray = [];
      for (const [i, nodeId] of nodeIds.entries()) {
        const { fonts } = await cdp('CSS.getPlatformFontsForNode', { nodeId });
        const other = fonts.filter((f) => !f.isCustomFont);
        if (other.length) stray.push(`"${texts[i]}" ${other.map((f) => `${f.familyName} ${f.glyphCount}자`).join(', ')}`);
      }
      return stray.slice(0, 5).join(' | ');
    };
    const expect = async (label, expression, wanted) => {
      const got = await js(expression);
      const ok = wanted instanceof RegExp ? wanted.test(String(got)) : got === wanted;
      if (!ok) problems.push(`${label}: 기대 ${wanted} / 실제 ${JSON.stringify(got)}`);
      else notes.push(`확인: ${label}`);
    };
    // 입력 칸에 사람이 치듯 값을 넣습니다.
    const type = (selector, value) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.value = ${JSON.stringify(String(value))}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const click = (selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.click(); return true; })()`);
    const text = (selector) => `(document.querySelector(${JSON.stringify(selector)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`;

    const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
    // 사이트가 하위 경로(/empty-chairs/ 같은) 아래에 있어도 되도록, 그 경로를 뗀 주소로 다룹니다.
    const basePath = new URL(base).pathname.replace(/\/+$/, '');
    const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
      const p = new URL(m[1]).pathname;
      return basePath && p.startsWith(basePath) ? p.slice(basePath.length) : p;
    });
    const first = (prefix) => paths.find((p) => p.startsWith(prefix) && p !== prefix);
    // --region 과 --hall 로 찍어 볼 지역과 홀을 고를 수 있습니다.
    const chosen = (prefix, name) => paths.find((p) => name && p === `${prefix}${encodeURIComponent(name)}/`) ?? first(prefix);
    const regionPath = chosen('/r/', option('region', ''));
    const hallPath = chosen('/hall/', option('hall', ''));
    const questionPath = first('/q/');
    const categoryPath = first('/c/') ?? paths.find((p) => p.startsWith('/c/'));
    const hasData = Boolean(regionPath);
    notes.push(`페이지 ${paths.length}개${hasData ? '' : ' (측정 자료 없이 만든 사이트)'}`);

    // ---------- 1. 눌러 보기 (휴대폰 크기) ----------
    if (CLICK.some(doing)) {
      await size(390, 844);
      await open('/');
      await js('localStorage.clear()');
      await open('/');
      // 처음 숫자는 이번 주 AI 답에서 나온 값이라 자료마다 다릅니다. 페이지에 적힌 숫자로 직접 셈해 견줍니다.
      const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const begin = JSON.parse(await js(`document.querySelector('#calc').dataset.defaults`));
      const groups = await js(`JSON.parse(document.querySelector('#ec-config').textContent).groups`);
      const came = begin.groom + begin.bride;
      const firstHead = `빈 의자 ${begin.guarantee - came}개`;
      const firstMoney = `${comma((begin.guarantee - came) * begin.mealPrice)}원`;
      const values = `[document.querySelector('#f-guarantee').value, document.querySelector('#f-price').value].join(' ')`;
      const both = (n) => `${comma(n.guarantee)} ${comma(n.mealPrice)}`;
      const known = '/?b=95&g=85&q=200&p=60000';
      // 움직임을 줄이도록 설정한 컴퓨터에서 돌려도 같은 것을 보도록, 움직임 설정을 정해 두고 시작합니다.
      const motion = (value) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
      await motion('no-preference');
      // QR 코드에 지금 주소가 그대로 들어 있는지 봅니다.
      const sameCode = async (name) => {
        const [link, drawn] = await js(`[location.href, document.querySelector('.room-qr path')?.getAttribute('d') ?? '']`);
        await expect(name, JSON.stringify(drawn !== '' && qrSvg(link).includes(`d="${drawn}"`)), true);
      };
      const startOver = async (at = known) => {
        await js('localStorage.clear()');
        await open(at);
      };

      if (doing('calc')) {
        await expect('처음 화면에 기본 예시가 계산돼 있다', text('[data-out="headline"]'), firstHead);
        await expect('처음 금액', text('[data-out="money"]'), firstMoney);
        if (groups.national.ai) {
          await expect('처음 숫자는 AI가 말한 예식장의 가운데 값이다', values, both(groups.national.ai));
          await expect('금액 아래에 AI가 말한 몇 곳에서 낸 값인지 적는다', text('[data-out="from"]'), `AI가 말한 전국 예식장의 가운데 값(보증인원 ${groups.national.ai.halls}곳, 식대 ${groups.national.ai.priced}곳)으로 셌습니다.`);
          await click('input[name="basis"][value="kca"]');
          await expect('소비자원 조사로 바꾸면 그 숫자로 센다', values, both(groups.national.kca));
          await expect('바꾼 숫자의 출처를 적는다', text('[data-out="from"]'), /^한국소비자원이 조사한 전국 중간값\(.+\)으로 셌습니다\.$/);
          await js(`(() => { const s = document.querySelector('#f-group'); s.value = 'seoul'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
          await expect('지역 묶음을 바꾸면 고른 출처의 그 묶음 숫자로 센다', values, both(groups.seoul.kca));
          await click('input[name="basis"][value="ai"]');
          await expect('다시 AI가 말한 숫자로 바꾼다', values, both(groups.seoul.ai));
          await open('/');
          await expect('고른 지역 묶음과 출처가 다시 열어도 남는다', `document.querySelector('#f-group').value + ' ' + document.querySelector('input[name="basis"]:checked').value`, 'seoul ai');
          await type('#f-guarantee', 333);
          await expect('숫자를 직접 넣으면 그렇게 적는다', text('[data-out="from"]'), '직접 넣은 숫자로 셌습니다.');
          await click('[data-case="reset"]');
        } else {
          await expect('AI가 말한 숫자가 모자라면 조사한 중간값으로 시작한다', values, both(groups.national.kca));
        }

        await open(known);
        await type('#f-groom', 60);
        await expect('신랑 쪽을 60명으로 바꾸면 빈 의자 45개', text('[data-out="headline"]'), '빈 의자 45개');
        await expect('금액이 따라 바뀐다', text('[data-out="money"]'), '2,700,000원');
        await sleep(600);
        await expect('주소에 숫자가 실린다', 'location.search', /g=60/);

        await click('.step[data-for="f-guarantee"][data-step="-10"]');
        await expect('보증인원 −10 단추', 'document.querySelector("#f-guarantee").value', '190');

        await click('[data-case="split"]');
        await expect('각보증 사례: 빈 의자 26개', text('[data-out="headline"]'), '빈 의자 26개');
        await expect('각보증 사례 안내가 뜬다', text('[data-out="case-note"]'), /9쪽 사례/);
        await click('[data-case="kids"]');
        await expect('어린이 사례: 빈 의자 20개', text('[data-out="headline"]'), '빈 의자 20개');
        await expect('어린이 질문이 나타난다', 'document.querySelector("[data-kids-ask]").hidden', false);
        await click('[data-case="reset"]');
        await expect('처음 숫자로 돌아온다', text('[data-out="money"]'), firstMoney);
        await open(known);

        // 예식 날 미리 보기: 빈 의자 200개에서 줄기 시작해 계산 결과와 같은 20개에서 멈춰야 합니다.
        const moving = 'document.getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.transform && k.transform !== "none"))';
        await motion('no-preference');
        const seatsNow = 'Number((document.querySelector("[data-out=headline]").textContent.match(/[\\d,]+/) ?? ["0"])[0].replace(/,/g, ""))';
        await click('[data-show]');
        await sleep(250);
        await expect('장면이 시작되면 모든 의자가 비어 있다', seatsNow, 200);
        await expect('도는 동안에는 건너뛸 수 있다', text('[data-show]'), '건너뛰기');
        await expect('하객이 걸어 들어온다', moving, true);
        await sleep(2000);
        const midway = await js(seatsNow);
        if (!(midway > 20 && midway < 200)) problems.push(`하객이 들어오는 중간에 빈 의자가 줄고 있어야 합니다: ${midway}개`);
        else notes.push(`확인: 하객이 들어오는 동안 빈 의자가 준다(중간에 ${midway}개)`);
        await sleep(3900);
        await expect('다 앉으면 계산 결과에서 멈춘다', text('[data-out="money"]'), '1,200,000원');
        await expect('끝나면 남은 값을 말한다', text('[data-out="how"]'), '하객 180명이 모두 앉아도 이 돈은 그대로 냅니다.');
        await expect('끝에 하는 말이 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('#result')), '');
        await expect('끝난 그림은 계산기 그림과 같다', 'document.querySelectorAll("[data-out=map] .under").length + " " + document.querySelectorAll("[data-out=map] .ch.e").length', '0 20');
        await click('[data-show]');
        await sleep(400);
        await click('[data-show]');
        await sleep(200);
        await expect('건너뛰면 바로 결과가 나온다', text('[data-out="headline"]'), '빈 의자 20개');
        await click('[data-show]');
        await sleep(600);
        await type('#f-groom', 60);
        await expect('도는 중에 숫자를 바꾸면 장면을 멈추고 새로 계산한다', text('[data-out="headline"]'), '빈 의자 45개');
        await expect('장면을 멈춘 뒤에는 화면 낭독기 알림이 다시 켜진다', `document.querySelector('.r-text').getAttribute('aria-live')`, 'polite');
        await expect('숫자를 바꾸면 설명이 새 계산으로 바뀐다', text('[data-out="how"]'), '보증인원 200명보다 45명 적습니다. 한 명에 60,000원씩 냅니다.');
        await type('#f-groom', 0);
        await type('#f-bride', 0);
        await click('[data-show]');
        await expect('하객이 0명이면 먼저 적어 달라고 한다', text('[data-out="how"]'), /하객 수를 먼저/);
        await motion('reduce');
        await open(known);
        await click('[data-show]');
        await sleep(250);
        await expect('움직임을 줄인 기기에서도 빈 의자 200개에서 시작한다', seatsNow, 200);
        await expect('움직임을 줄인 기기에서는 걸어 다니지 않는다', moving, false);
        await click('[data-show]');
        await sleep(200);
        await expect('움직임을 줄인 기기에서도 끝에 한 줄로 말한다', text('[data-out="how"]'), /이 돈은 그대로 냅니다/);
        await motion('no-preference');
        // 휴대폰에서 브라우저 막대를 뺀 높이(664px)에 금액과 좌석이 함께 들어와야 남는 의자가 보입니다.
        const banner = await js(`document.querySelector('.demo-banner')?.offsetHeight ?? 0`);
        for (const [w, h] of [[390, 664], [360, 640]]) {
          await size(w, h + banner);
          await open(known);
          await click('[data-show]');
          await sleep(900);
          const where = `(() => { const a = document.querySelector('[data-out="headline"]').getBoundingClientRect().top; const b = document.querySelector('.seatmap svg').getBoundingClientRect(); return { fits: a >= ${banner} && b.bottom <= innerHeight, top: Math.round(b.top), text: Math.round(a) + '~' + Math.round(b.bottom) + '/' + innerHeight }; })()`;
          const during = await js(where);
          if (!during.fits) problems.push(`${w}x${h} 화면에서 금액과 좌석이 한 화면에 들어오지 않습니다: ${during.text}`);
          else notes.push(`확인: ${w}x${h} 화면에 금액과 좌석이 함께 들어온다(${during.text})`);
          await click('[data-show]');
          await sleep(250);
          await expect(`${w}x${h} 화면에서 끝날 때 좌석 그림이 움직이지 않는다`, `${where}.top`, during.top);
        }
        await size(390, 844);
      }

      // 우리 집에 놓아 보기: 마우스로 쓰는 기기에서는 그림으로 그린 방이 열립니다.
      if (doing('room')) {
        await startOver();
        const roomText = text('.room-head');
        await click('[data-room]');
        await sleep(3600);
        await expect('빈 의자가 방에 모두 놓이면 수와 금액을 말한다', roomText, /빈 의자 20개.*1,200,000원/);
        await expect('방 화면의 단추가 화면 안에 있고 누르기 좋은 크기다', `[...document.querySelectorAll('.room button')].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth; }).map((b) => b.textContent).join(', ')`, '');
        await expect('방 화면의 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.room')), '');
        const seen = () => js(`(() => { const c = document.querySelector('.room canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 997) h = (h * 31 + d[i]) | 0; return h; })()`);
        const before = await seen();
        const hintShown = `document.querySelector('.room-say').textContent.includes('둘러보세요') + ' ' + getComputedStyle(document.querySelector('.room-say')).opacity`;
        await expect('방 화면이 열리면 둘러보는 법을 적어 둔다', hintShown, 'true 1');
        await js(`(() => { const c = document.querySelector('.room canvas'); for (let i = 0; i < 5; i += 1) c.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return true; })()`);
        await sleep(600);
        if ((await seen()) === before) problems.push('방 화면에서 화살표 키를 눌러도 보는 쪽이 바뀌지 않습니다.');
        else notes.push('확인: 방 화면에서 화살표 키로 둘러볼 수 있다');
        await expect('둘러보면 안내 글이 물러나 의자를 가리지 않는다', hintShown, 'true 0');
        await click('.room-x');
        await sleep(250);
        await expect('방 화면을 닫으면 사라지고 단추로 돌아온다', `document.querySelectorAll('.room').length + ' ' + document.activeElement.hasAttribute('data-room')`, '0 true');

        // 컴퓨터에서 열면 휴대폰으로 찍어 같은 숫자로 여는 QR 코드가 나옵니다.
        const codeSeen = `(() => { const q = document.querySelector('.room-qr'); return q ? getComputedStyle(q).display !== 'none' : false; })()`;
        await size(1280, 800, 1);
        await open(known);
        await type('#f-groom', 70);
        await sleep(600);
        await click('[data-room]');
        await sleep(1500);
        await expect('컴퓨터 화면에는 휴대폰으로 여는 QR 코드가 보인다', codeSeen, true);
        await sameCode('QR 코드에는 지금 넣은 숫자가 담긴 주소가 들어 있다');
        await expect('QR 코드가 화면 안에 있고 단추와 겹치지 않는다', `(() => { const q = document.querySelector('.room-qr')?.getBoundingClientRect(); if (!q) return false; const over = [...document.querySelectorAll('.room button, .room-say, .room-head')].some((e) => { const r = e.getBoundingClientRect(); return r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; }); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.width >= 150 && !over; })()`, true);
        await expect('QR 코드 화면의 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.room')), '');
        await click('.room-x');
        await size(390, 844);
        await sleep(250);
        await open(known);
        await click('[data-room]');
        await sleep(900);
        await expect('좁은 화면에는 QR 코드를 띄우지 않는다', codeSeen, false);
        await click('.room-x');
        await sleep(250);

        // 휴대폰에서는 카메라가 비추는 방에 놓고, 카메라를 켜지 못하면 알리고 그림 방에 놓습니다.
        await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        await open(known);
        await click('[data-room]');
        await sleep(4200);
        const live = `(() => { const b = document.querySelector('.room'); const v = b.querySelector('video'); return b.classList.contains('live') && v.videoWidth > 0 && !v.paused; })()`;
        await expect('휴대폰에서는 카메라가 비추는 화면 위에 의자를 놓는다', live, true);
        await expect('카메라 화면에서도 의자를 모두 놓고 금액을 말한다', text('.room-head'), /빈 의자 20개.*1,200,000원/);
        await expect('카메라 화면에는 QR 코드가 없다', `document.querySelectorAll('.room-qr').length`, 0);
        await js(`window.__stream = document.querySelector('.room video').srcObject; true`);
        await click('.room-x');
        await sleep(250);
        await expect('화면을 닫으면 카메라를 끈다', `window.__stream.getTracks().every((t) => t.readyState === 'ended')`, true);
        await js(`navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); true`);
        await click('[data-room]');
        await sleep(4200);
        await expect('카메라를 켜지 못하면 알리고 그림 방에 의자를 놓는다', `${text('.room-say')} + ' / ' + ${text('.room-head')}`, /카메라를 켜지 못해 그림 방에 놓았습니다.*빈 의자 20개.*1,200,000원/);
        await click('.room-x');
        await sleep(250);

        // 실제 휴대폰에서만 생기는 일을 흉내 냅니다. 허락을 묻는 창은 하나씩 뜨고, 그동안 화면이 가려져도 닫히지 않아야 합니다.
        const rooms = `document.querySelectorAll('.room').length`;
        const cameraOff = `window.__stream.getTracks().every((t) => t.readyState === 'ended')`;
        const hide = `(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`;
        const watchCamera = `const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.asked = 0; navigator.mediaDevices.getUserMedia = async (c) => { window.asked += 1; return (window.__stream = await get(c)); };`;
        const refuse = `navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'));`;
        const enter = async (setup, ms = 800) => { await open(known); await js(`(() => { ${setup} return true; })()`); await click('[data-room]'); await sleep(ms); };
        await enter(`${watchCamera} DeviceOrientationEvent.requestPermission = () => new Promise((ok) => { window.allowTilt = () => ok('granted'); });`);
        const early = await js('window.asked');
        await js('window.allowTilt(); true');
        await sleep(600);
        await expect('아이폰에서는 기울기를 물은 다음에 카메라를 묻는다', `'${early} ' + window.asked`, '0 1');
        await js(hide);
        await sleep(250);
        await expect('다른 앱으로 넘어가면 카메라를 끄고 닫는다', `${rooms} + ' ' + ${cameraOff}`, '0 true');
        await enter(`${watchCamera} DeviceOrientationEvent.requestPermission = () => new Promise(() => {}); const later = window.setTimeout; window.setTimeout = (f, ms, ...a) => later(f, ms / 20, ...a);`, 1200);
        await expect('기울기 물음에 답이 없으면 카메라라도 묻는다', 'window.asked', 1);
        await enter(`navigator.mediaDevices.getUserMedia = () => new Promise(() => {});`);
        await js(hide);
        await sleep(250);
        await expect('허락을 묻는 창에 화면이 가려져도 닫지 않는다', rooms, 1);
        await enter(`${watchCamera} HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('', 'NotAllowedError'));`);
        await expect('카메라 화면을 틀지 못하면 카메라를 끄고 그림 방에 놓는다', `${cameraOff} + ' ' + ${text('.room-say')}`, /^true 카메라를 켜지 못해 그림 방에 놓았습니다/);
        await size(360, 640);
        await enter(`${refuse} Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410440' });`);
        await expect('카카오톡 안에서 카메라가 막히면 크롬이나 사파리로 열라고 한다', text('.room-say'), /그림 방에 놓았습니다.*크롬이나 사파리로 열면/);
        await expect('긴 안내가 떠도 단추가 화면 안에 있다', `[...document.querySelectorAll('.room button')].filter((b) => { const r = b.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth; }).length`, 0);
        await size(390, 844);
        await click('.room-x');
        await sleep(250);
        await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
        await open(known);

        if (hasData) {
          // 조사한 보증인원과 AI가 말한 보증인원 견주기
          const key = await js(`document.querySelector('input[name="gap-group"]:checked').value`);
          const n = groups[key];
          const chairs = (x) => Math.max(0, x.guarantee - 180);
          const side = (s) => text(`[data-side="${s}"] p`);
          const line = (x) => (chairs(x) ? `빈 의자 ${comma(chairs(x))}개 ${comma(chairs(x) * x.mealPrice)}원` : '빈 의자 없음');
          await expect('같은 하객을 조사한 보증인원에 앉힌다', side('kca'), line(n.kca));
          await expect('같은 하객을 AI가 말한 보증인원에 앉힌다', side('ai'), line(n.ai));
          await click('[data-gap-room]');
          await sleep(300);
          await expect('방에서 두 경우를 고를 수 있다', `document.querySelectorAll('.room-pick').length`, 2);
          for (const [i, x] of [[2, n.ai], [1, n.kca], [2, n.ai]]) {
            await click(`.room-pick:nth-child(${i})`);
            await sleep(3700);
            await expect(`방에서 ${comma(x.guarantee)}명으로 계약한 경우로 바꾸면 의자와 금액이 바뀐다`, text('.room-head'), `빈 의자 ${comma(chairs(x))}개 ${comma(chairs(x) * x.mealPrice)}원`);
          }
          await expect('두 경우를 바꿔 보고 나면 바꿔 보라는 말은 빠진다', `/두 경우를 바꿔/.test(document.querySelector('.room-say').textContent)`, false);
          await expect('두 경우를 고르는 단추도 화면 안에 있고 누르기 좋은 크기다', `[...document.querySelectorAll('.room button')].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth; }).map((b) => b.textContent).join(', ')`, '');
          await expect('두 경우를 고르는 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.room')), '');
          await click('.room-x');
          await sleep(250);
          await click('input[name="gap-group"][value="national"]');
          await expect('다른 지역 묶음을 고르면 그 묶음의 숫자로 바뀐다', side('ai'), line(groups.national.ai));
          await click('[data-gap-use]');
          await expect('AI가 말한 숫자로 계산하면 계산기의 숫자가 바뀐다', values, both(groups.national.ai));
          await expect('하객 수는 그대로 둔다', `document.querySelector('#f-groom').value + ' ' + document.querySelector('#f-bride').value`, '85 95');
        }
      }

      // 부모님께 여쭤보고 답장 받기. 보내기 창 대신 보낼 글을 붙잡아 둡니다.
      if (doing('people')) {
        await startOver();
        const catchShare = `Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.sent = d.text; return Promise.resolve(); } }); true`;
        const sentPath = async () => { const url = new URL((await js('window.sent')).split('\n').at(-1)); const p = url.pathname.startsWith(basePath) ? url.pathname.slice(basePath.length) : url.pathname; return p + url.search; };
        await type('#f-groom', 60);
        await js(catchShare);
        await click('[data-act="ask"][data-side="b"]');
        await sleep(150);
        await expect('신부 쪽에 여쭤보는 글을 보낸다', 'window.sent', /신부 쪽에서는 몇 분이나/);
        const askLink = await sentPath();
        await open(askLink);
        await expect('여쭤보는 화면은 누구에게 묻는지 말한다', text('h1'), /신부 쪽에서는 몇 분이나/);
        await expect('여쭤보는 화면은 보낸 숫자에서 시작한다', text('[data-act="reply"]'), '95명으로 답장하기');
        await click('[data-askp-step="5"]');
        await expect('숫자를 누르면 빈 의자값이 바뀐다', text('[data-out="askp-live"]'), /160명입니다.*40명의 식대 2,400,000원/);
        await type('[data-askp-n]', 120);
        await js(catchShare);
        await click('[data-act="reply"]');
        await sleep(150);
        await expect('답장에 고른 숫자가 들어간다', 'window.sent', /신부 쪽 하객은 120명쯤/);
        await open(await sentPath());
        await expect('답장을 열면 물어본 쪽 숫자만 바뀐다', `document.querySelector('#f-groom').value + ' ' + document.querySelector('#f-bride').value`, '60 120');
        await expect('답장을 넣었다고 알려 준다', text('[data-back]'), /신부 쪽 하객 120명이라는 답장/);
        await expect('답장 화면의 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.hero')), '');

        // 빈 의자에 초대하고, 받은 사람이 답장하고, 그 답장을 엽니다. 여기까지 신랑 쪽 60명, 신부 쪽 120명입니다.
        const guestsNow = `document.querySelector('#f-groom').value + ' ' + document.querySelector('#f-bride').value`;
        await js(catchShare);
        await click('[data-act="invite"][data-side="g"]');
        await sleep(150);
        await expect('초대하는 글을 보낸다', 'window.sent', /자리를 하나 맡아 두었어요/);
        await expect('초대하는 글과 주소에 돈과 보증인원이 없다', `/원|보증|[?&][gbqp]=/.test(window.sent)`, false);
        await open(await sentPath());
        await expect('초대장은 자리를 맡아 두었다고 말한다', text('h1'), '자리를 하나 맡아 두었어요');
        await expect('초대장에는 메뉴가 없다', `document.querySelectorAll('nav').length`, 0);
        await click('input[name="n"][value="2"]');
        await expect('두 명을 고르면 의자가 두 개가 된다', `document.querySelectorAll('.seat-pic .rc').length + ' ' + ${text('[data-act="sit"]')}`, '2 2명 앉을게요');
        await click('[data-seat-room]');
        await sleep(1800);
        await expect('초대받은 사람도 방에 의자를 놓아 볼 수 있고, 돈 이야기는 없다', text('.room-head'), '우리 자리');
        await sameCode('초대장에서 여는 QR 코드에는 초대장 주소가 들어 있다');
        await click('.room-x');
        await sleep(250);
        // 보내기 창도 복사도 막힌 앱 안에서는 보낼 글을 그대로 보여 줍니다.
        const byHand = `document.querySelector('.by-hand')?.value ?? ''`;
        await js(`(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('막힘')) } }); document.execCommand = () => false; return true; })()`);
        await click('[data-act="sit"]');
        await sleep(250);
        await expect('복사도 막히면 답장할 글과 주소를 그대로 보여 준다', byHand, /^앉을게요! 2명 갈게요[^]*https?:\/\/\S+sit=2/);
        await expect('그 글을 길게 눌러 복사하라고 한다', text('main'), /아래 글을 길게 눌러 복사/);
        await expect('보내지 못했으면 아직 앉은 것으로 치지 않는다', text('h1'), '자리를 2개 맡아 두었어요');
        await expect('보여 준 글도 사이트 글꼴이고 16px보다 작지 않다', `(() => { const [a, b] = ['.by-hand', 'main'].map((q) => getComputedStyle(document.querySelector(q))); return a.fontFamily === b.fontFamily && parseFloat(a.fontSize) >= 16; })()`, true);
        await expect('보여 준 글이 옆으로 넘치지 않는다', `document.documentElement.scrollWidth <= innerWidth`, true);
        await js(catchShare);
        await click('[data-act="decline"]');
        await sleep(150);
        await expect('못 온다는 답장도 보낼 수 있다', 'window.sent', /이번엔 가기 어려워요/);
        await expect('보내고 나면 보여 준 글을 치운다', byHand, '');
        await click('[data-act="sit"]');
        await sleep(200);
        await expect('앉겠다는 답장을 보낸다', 'window.sent', /^앉을게요! 2명 갈게요/);
        await expect('답장하면 의자가 내 자리로 바뀐다', `${text('h1')} + ' ' + ${text('.seat-pic .rc text')}`, '이제 우리 자리예요 우리 자리');
        await expect('초대장의 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('main')), '');
        const sitLink = await sentPath();
        // 의자 줄이 바뀔 때마다 남은 의자 수를 적어 두게 하고 엽니다. 느린 컴퓨터에서도 같은 결과가 나옵니다.
        const log = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chairLog = []; new MutationObserver(() => { const n = document.querySelectorAll('.r-chairs .c').length; if (n && n !== window.chairLog.at(-1)) window.chairLog.push(n); }).observe(document, { childList: true, subtree: true });` });
        await open(sitLink);
        await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: log.identifier });
        await expect('답장을 열면 의자가 몇 개 찼는지 말한다', text('h1'), '빈 의자 2개가 찼습니다');
        await sleep(2600);
        await expect('빈 의자 줄에서 의자가 하나씩 사라진다', `window.chairLog.join(' ')`, /(?:^| )20 19 18$/);
        await expect('의자 줄과 수가 답장만큼 줄어서 멈춘다', `document.querySelectorAll('.r-chairs .c').length + ' ' + ${text('[data-out="headline"]')}`, '18 빈 의자 18개');
        await expect('답장한 쪽 하객만 늘어난다', guestsNow, '62 120');
        await expect('답장을 연 화면의 글자가 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.hero')), '');
        await open(sitLink);
        await expect('같은 답장을 다시 열면 두 번 세지 않는다', `${text('h1')} + ' ' + ${guestsNow}`, '이미 넣은 답장입니다 62 120');
        await open(sitLink.replace('sit=2', 'sit=3'));
        await expect('사람 수를 고쳐 보낸 답장은 달라진 만큼만 고친다', `${text('h1')} + ' ' + ${guestsNow}`, '빈 의자 1개가 찼습니다 63 120');
        await expect('지금까지 받은 답장을 센다', text('[data-out="sat"]'), '지금까지 답장 1통으로 3명이 앉기로 했습니다.');
        await js('localStorage.clear()');
        await open(sitLink);
        await sleep(700);
        await expect('적어 둔 숫자가 없는 브라우저에서는 주소를 그대로 두고, 계산하던 브라우저에서 열라고 한다', `location.search.includes('sit=2') + ' ' + localStorage.length + ' ' + document.querySelector('.hero .hint').textContent.includes('계산하던 브라우저')`, 'true 0 true');
        await open('/seat/?s=b&try=1');
        await click('[data-act="sit"]');
        await sleep(2200);
        await expect('받는 사람 화면을 먼저 볼 때는 답장을 열었을 때의 화면으로 넘어가고 저장하지 않는다', `${text('h1')} + ' ' + location.search + localStorage.getItem('ec:seats')`, '빈 의자 1개가 찼습니다 null');
        if (regionPath) {
          await open(regionPath);
          await type('#f-guarantee', 300);
          await js(`document.querySelector('[data-invite-link]').click()`);
          await sleep(1200);
          await expect('다른 페이지에서 초대하러 가면 숫자를 홈으로 가져간다', `location.hash + ' ' + document.querySelector('#f-guarantee').value`, '#invite 300');
        }
      }

      if (doing('lists')) {
        await startOver('/?b=120&g=60&q=200&p=60000');
        await type('#f-groom', 60);

        // 다시 온 사람: 며칠 뒤 새 측정 주가 나온 것처럼 저장된 날짜를 옛날로 바꿉니다.
        await js(`(() => { localStorage.setItem('ec:seen', JSON.stringify({ at: '2020-01-01', week: '2020-01-05', answers: 10, pay: 0 })); const d = new Date(Date.now() + 30 * 864e5); const ymd = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); localStorage.setItem('ec:wedding', JSON.stringify({ weddingDate: ymd, daysBefore: 10 })); return true; })()`);
        await open('/');
        await expect('다시 오면 지난 계산과 남은 날을 알려 준다', text('[data-back]'), /지난번에 넣은 숫자로는 빈 의자 20개.*알리는 날까지 20일 남았습니다/);
        if (hasData) await expect('새 측정 주가 나왔으면 알려 준다', text('[data-back]'), /AI 답을 새로 받았습니다/);
        await expect('다시 왔을 때 알려 주는 글이 사이트 글꼴로 나온다', JSON.stringify(await strayLetters('.back')), '');
        await open('/');
        await expect('같은 날 다시 열면 되풀이하지 않는다', 'document.querySelector("[data-back]").hidden', true);
        await js('localStorage.clear()');
        await open(known);

        await type('#f-guarantee', 150);
        await expect('하객이 보증인원보다 많으면 빈 의자 없음', text('[data-out="headline"]'), '빈 의자 없음');
        await expect('빈 의자가 없으면 초록색 상태', 'document.querySelector("#result").dataset.tone', 'ok');
        await type('#f-guarantee', 0);
        await expect('보증인원이 0이면 안내 문구', text('[data-out="headline"]'), '보증인원을 넣어 주세요');
        await click('[data-case="reset"]');

        await click('[data-ask="adjust"]');
        await open('/');
        await expect('물어본 질문 표시가 다시 열어도 남는다', 'document.querySelector("[data-ask=adjust]").checked', true);

        await click('[data-act="copy"]');
        await sleep(300);
        await expect('질문 복사 뒤 알림', text('[data-out="status"]'), /복사/);

        await js('document.querySelector("[data-remind] [name=weddingDate]").value = "2027-05-15"');
        await js('document.querySelector("[data-remind]").requestSubmit()');
        await sleep(300);
        await expect('달력 파일 알림', text('[data-out="status"]'), /달력 파일/);

        if (hasData) {
          await open(known);
          const slug = decodeURIComponent(regionPath.split('/')[2]);
          await js(`(() => { const s = document.querySelector('[data-region-pick]'); s.value = ${JSON.stringify(slug)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
          await sleep(900);
          await expect('지역을 고르면 이름이 나온 곳이 뜬다', 'document.querySelectorAll("[data-region-out] .hall-row").length > 0', true);
          await expect('홀마다 전화번호를 찾는 지도 링크가 있다', `[...document.querySelectorAll('[data-region-out] .hall-row')].every((r) => r.querySelector('a.hall-tel')?.href.startsWith('https://map.naver.com/p/search/'))`, true);
          await expect('지역 목록 옆에 출처가 있다', text('[data-region-out] .src'), /출처: GenRank\.com/);
          const rows = await js('document.querySelectorAll("[data-region-out] .hall-row").length');
          if (rows >= 2) {
            await type('[data-region-out] .hall-row:nth-child(1) input[data-k="g"]', 250);
            await type('[data-region-out] .hall-row:nth-child(1) input[data-k="p"]', 70000);
            await expect('홀에 숫자를 적으면 계산된다', text('[data-region-out] .hall-row:nth-child(1) [data-out="hall"]'), /빈 의자 70개, 4,900,000원/);
            await type('[data-region-out] .hall-row:nth-child(2) input[data-k="g"]', 180);
            await type('[data-region-out] .hall-row:nth-child(2) input[data-k="p"]', 75000);
            await expect('두 곳을 적으면 가장 싼 곳을 알려 준다', text('[data-out="hall-sum"]'), /식대 합계가 가장 적은 곳은/);
          }
        }
        if (hasData) {
          // AI가 말한 보증인원과 내 하객 수 견주기. 앞에서 적은 숫자는 비우고 시작합니다.
          await js('localStorage.clear()');
          await open('/');
          await expect(`견주는 그림이 하객 ${came}명으로 시작한다`, text('[data-out="fit"]'), new RegExp(`^하객이 ${came}명이면 \\d+곳`));
          const wouldBeEmpty = (guests) => js(`(() => { const all = [...document.querySelectorAll('[data-fit] i[data-g]')]; return all.filter((d) => Number(d.dataset.g) > ${guests}).length === all.filter((d) => d.classList.contains('e')).length; })()`);
          if (!(await wouldBeEmpty(came))) problems.push(`견주는 그림의 빈 의자 수가 하객 ${came}명과 맞지 않습니다.`);
          await type('#f-groom', 160);
          const now = 160 + begin.bride;
          await expect('하객 수를 바꾸면 견주는 말도 바뀐다', text('[data-out="fit"]'), new RegExp(`^하객이 ${now}명이면`));
          if (!(await wouldBeEmpty(now))) problems.push(`견주는 그림이 하객 ${now}명으로 바뀌지 않았습니다.`);
          else notes.push('확인: 견주는 그림의 의자가 하객 수를 따라 바뀐다');
          await expect('AI에게 다시 물을 글에 하객 수가 들어간다', text('[data-out="again"]'), new RegExp(`올 하객은 ${now}명쯤이야`));
          await click('[data-act="copy-again"]');
          await sleep(300);
          await expect('다시 물을 글을 복사하면 알려 준다', text('[data-out="again-status"]'), /복사/);
          await click('[data-case="reset"]');

          // 지역 단추와 AI가 말한 숫자
          const quick = await js('document.querySelector("[data-region]")?.dataset.region ?? ""');
          if (quick) {
            await click('[data-region]');
            await sleep(900);
            await expect('지역 단추를 누르면 고르기 칸도 바뀐다', 'document.querySelector("[data-region-pick]").value', quick);
            const its = await js(`fetch('data/r/${quick}.json').then((r) => r.json()).then((j) => j.group)`);
            await expect('숫자를 고치지 않았으면 계산기도 그 지역 묶음으로 바뀐다', `document.querySelector('#f-group').value + ' ' + ${values}`, `${its} ${both(groups[its].ai ?? groups[its].kca)}`);
            await expect('AI가 말한 숫자가 AI 이름과 함께 보인다', text('[data-region-out] .hall-ai'), /^AI가 말한 숫자.+(?:보증|식대) /);
            const row = '[data-region-out] .hall-row[data-ai]';
            await expect('전화하기 전에는 AI 숫자로 계산하거나 물어보라고 한다', text(`${row} [data-out="hall"]`), /이 숫자가 맞다면 하객|전화로 물어/);
            await type(`${row} input[data-k="g"]`, 400);
            await type(`${row} input[data-k="p"]`, 99000);
            await expect('들은 숫자를 적으면 그 숫자로 다시 계산한다', text(`${row} [data-out="hall"]`), new RegExp(`^하객 ${came}명이면 빈 의자 ${400 - came}개, ${comma((400 - came) * 99000)}원 식대 합계 39,600,000원\\.`));
            await expect('다시 물을 글에 고른 지역이 들어간다', `document.querySelector('[data-out="again"]').textContent.startsWith(document.querySelector('[data-region-pick]').selectedOptions[0].textContent)`, true);
            await type(`${row} input[data-k="g"]`, 0);
            await type(`${row} input[data-k="p"]`, 0);
          }
        }
        // 지역 자료가 늦거나, 오지 않거나, 비었을 때. 받는 함수를 바꿔 끼우고, 기다리는 시간은 20배 빨리 가게 합니다.
        if (hasData) {
          const slug = decodeURIComponent(regionPath.split('/')[2]);
          const pickIt = `(() => { const s = document.querySelector('[data-region-pick]'); s.value = ${JSON.stringify(slug)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`;
          const box = text('[data-region-out]');
          await js('localStorage.clear()');
          await open('/');
          await js(`(() => { const [later, get] = [window.setTimeout, window.fetch]; window.quick = () => { window.setTimeout = (f, ms, ...a) => later(f, ms / 20, ...a); }; window.back = () => { window.setTimeout = later; window.fetch = get; }; window.quick(); window.fetch = (_, { signal }) => new Promise((ok, no) => signal.addEventListener('abort', () => no(new DOMException('', 'AbortError')))); return true; })()`);
          // 빨리 돌리면 첫 글은 0.2초만 떠 있습니다. 컴퓨터가 바빠도 놓치지 않게 나온 글을 차례대로 적어 둡니다.
          await js(`(() => { window.said = []; new MutationObserver(() => { const t = ${box}; if (t && t !== window.said.at(-1)) window.said.push(t); }).observe(document.querySelector('[data-region-out]'), { childList: true, subtree: true, characterData: true }); return true; })()`);
          await js(pickIt);
          await sleep(1030);
          await expect('자료를 기다리는 동안 불러오는 중이라고 한다', 'window.said[0] ?? ""', /불러오는 중/);
          await expect('4초가 넘으면 오래 걸린다고 한다', 'window.said[1] ?? ""', /평소보다 오래 걸립니다/);
          await expect('15초 안에 못 받으면 그만두고 다시 부르는 단추를 준다', box, /15초 안에 받지 못했습니다.*다시 불러오기/);
          await js(`window.fetch = () => Promise.resolve(new Response('', { status: 503 })); true`);
          await click('[data-retry]');
          await sleep(100);
          await expect('서버가 오류를 돌려주면 받지 못했다고 한다', box, /불러오지 못했습니다.*다시 불러오기/);
          await js(`(() => { window.back(); const get = window.fetch; window.fetch = async (...a) => { const j = await (await get(...a)).json(); return Response.json({ ...j, halls: [] }); }; return true; })()`);
          await click('[data-retry]');
          await sleep(500);
          await expect('이름이 하나도 없는 지역이면 직접 적으라고 한다', box, /웨딩홀 이름이 나오지 않았습니다.*직접 적어 넣으세요.*출처: GenRank\.com/);
          await js('window.back(); true');
          await js(pickIt);
          await sleep(700);
          await expect('다시 부르면 이름이 나온 곳이 뜬다', 'document.querySelectorAll("[data-region-out] .hall-row").length > 0', true);
        }
        await type('#add-hall-name', '우리 동네 홀');
        await js('document.querySelector("[data-add-hall]").requestSubmit()');
        await expect('직접 적어 넣은 홀이 목록에 생긴다', 'document.querySelectorAll("[data-my-list] .hall-row").length >= 1', true);
        await open('/');
        await sleep(900);
        await expect('적어 넣은 홀이 다시 열어도 남는다', text('[data-my-list]'), /우리 동네 홀/);

        // 이 기기에 저장된 값이 깨져 있어도 계산기가 멈추지 않아야 합니다.
        const broken = {
          guests: '"글자"',
          'calc:home': JSON.stringify({ guarantee: 'x', mealPrice: null, split: 'yes', group: '"]' }),
          halls: JSON.stringify({ a: null, b: '글자', 'my:좋은홀': { name: '좋은홀', g: 200, p: 60000 } }),
          asks: '[1,2]',
          region: '{"a":1}',
          wedding: '7',
        };
        await js(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(broken)})) localStorage.setItem('ec:' + k, v); return true; })()`);
        await open('/');
        await sleep(400);
        await expect('저장된 값이 깨져 있어도 기본 예시로 열린다', text('[data-out="headline"]'), firstHead);
        await expect('깨진 값 사이의 멀쩡한 홀은 남는다', text('[data-my-list]'), /좋은홀/);
        await click('[data-ask="adjust"]');
        await expect('깨진 표시 기록 위에도 새로 표시할 수 있다', 'JSON.parse(localStorage.getItem("ec:asks")).adjust', true);
        await js(`localStorage.setItem('ec:halls', 'null')`);
        await open('/');
        await sleep(400);
        await expect('홀 기록이 비어 있어도 계산기가 열린다', text('[data-out="money"]'), firstMoney);
        await js('localStorage.clear()');

        await open('/?b=40&g=30&q=100&p=50000&m=s');
        await expect('주소의 숫자로 열린다(따로 세기)', text('[data-out="headline"]'), '빈 의자 30개');
        // 금액이 길어져도 '원'이 다음 줄로 떨어지지 않아야 합니다.
        for (const width of [360, 390]) {
          await size(width, 844);
          for (const [query, money] of [['b=95&g=60&q=200&p=60000', '2,700,000원'], ['b=100&g=80&q=400&p=88000', '19,360,000원'], ['b=0&g=0&q=900&p=250000', '225,000,000원']]) {
            await open(`/?${query}&m=c`);
            await expect(`${width}px 화면에서 ${money}이 한 줄에 들어간다`, `(() => { const e = document.querySelector('[data-out="money"]'); const r = document.createRange(); r.selectNodeContents(e); const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top))); return e.textContent + ' ' + tops.size + '줄' + (e.scrollWidth > e.clientWidth + 1 ? ' 넘침' : ''); })()`, `${money} 1줄`);
          }
        }
        await size(390, 844);
        if (hallPath) {
          await open(hallPath);
          await js('localStorage.clear()');
          await open(hallPath);
          const firstHint = await js(`document.querySelector('[data-out="start-hint"]').textContent`);
          await js(`(() => { const s = document.querySelector('#f-group'); s.value = s.value === 'seoul' ? 'other' : 'seoul'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
          await expect('홀 페이지에서 지역 묶음을 바꾸면 출처 문장이 바뀐다', text('[data-out="start-hint"]'), /바꿨습니다/);
          await click('[data-case="reset"]');
          await expect('처음 숫자로 돌리면 처음 출처 문장도 돌아온다', `document.querySelector('[data-out="start-hint"]').textContent`, firstHint);
          await js('localStorage.clear()');
        }
        if (first('/demo-video')) {
          await open('/demo-video/');
          await expect('시연 영상을 재생할 수 있다', `(() => { const v = document.querySelector('.film video'); return v.readyState >= 1 && v.videoWidth === v.width && v.duration > 30; })()`, true);
          await expect('장면을 적은 때가 영상 길이 안에 있다', `[...document.querySelectorAll('.scenes time')].every((t) => parseInt(t.dateTime.slice(2), 10) < document.querySelector('.film video').duration)`, true);
        }
        await open('/no-such-page/');
        await expect('없는 주소는 안내 페이지', text('h1'), /페이지가 없습니다/);
      }
    }

    // ---------- 2. 좁은 화면에서 옆으로 넘치지 않는지 ----------
    const kinds = [['홈', '/'], ['지역 목록', '/r/'], ['지역', regionPath], ['홀', hallPath], ['질문', questionPath], ['질문 목록', categoryPath], ['만든 방법', '/about/'], ['여쭤보기', '/ask/'], ['초대장', '/seat/'], ['시연 영상', first('/demo-video')]].filter(([, p]) => p);
    if (doing('layout')) {
      // 첫 화면에 금액과 단추 두 개가 다 들어와야 무엇을 하는 곳인지 바로 압니다(브라우저 막대를 뺀 높이).
      for (const [w, h] of [[390, 664], [360, 640]]) {
        await size(w, h);
        await open('/');
        await js('localStorage.clear()');
        await open('/');
        // 시험용 미리보기의 '가짜 자료' 띠는 진짜 사이트에 없으므로 그 높이를 뺍니다.
        const end = await js(`Math.round(document.querySelector('.r-acts').getBoundingClientRect().bottom - (document.querySelector('.demo-banner')?.offsetHeight ?? 0))`);
        if (end > h - 6) problems.push(`홈 첫 화면(${w}×${h})에서 단추가 ${end}px까지 내려와 아래가 잘립니다`);
        else notes.push(`확인: 홈 첫 화면(${w}×${h})에 금액과 단추 두 개가 들어온다(${end}px)`);
      }
      for (const [w, h] of [[390, 664], [360, 640]]) {
        await size(w, h);
        await open('/seat/?s=g&d=2027-05-15');
        const end = await js(`Math.round(document.querySelector('.seat-acts').getBoundingClientRect().bottom - (document.querySelector('.demo-banner')?.offsetHeight ?? 0))`);
        if (end > h - 6) problems.push(`초대장 첫 화면(${w}×${h})에서 답장 단추가 ${end}px까지 내려와 아래가 잘립니다`);
        else notes.push(`확인: 초대장 첫 화면(${w}×${h})에 의자와 답장 단추가 들어온다(${end}px)`);
        const top = await js(`Math.round(document.querySelector('.seat h1').getBoundingClientRect().top - (document.querySelector('.demo-banner')?.offsetHeight ?? 0))`);
        if (top < 16) problems.push(`초대장(${w}×${h})의 제목이 화면 맨 위에 붙어 있습니다(${top}px)`);
        else notes.push(`확인: 초대장(${w}×${h})의 제목 위에 여백이 있다(${top}px)`);
      }
      await size(360, 740);
      for (const [label, p] of kinds) {
        await open(p);
        const over = await js('document.documentElement.scrollWidth - window.innerWidth');
        if (over > 1) {
          const who = await js('[...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map((e) => e.tagName + "." + e.className).join(", ")');
          problems.push(`${label} 페이지가 360px 화면에서 ${over}px 넘칩니다: ${who}`);
        } else notes.push(`확인: ${label} 페이지는 360px 화면에서 넘치지 않는다`);
        // 손가락으로 누르기 좋은 높이(44px)와 읽히는 글자 크기(16px). 문장 속 링크는 글자 모양 그대로 둡니다.
        const small = await js(`(() => {
          const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
          const reach = (e) => e.getBoundingClientRect().height - 2 * Math.min(0, parseFloat(getComputedStyle(e, '::after').top) || 0);
          const low = [...document.querySelectorAll('button, select, summary, input, a')].filter(seen)
            .filter((e) => !(e.tagName === 'A' && getComputedStyle(e).display === 'inline'))
            .map((e) => (e.matches('input[type=checkbox], input[type=radio]') && e.closest('label')) || e)
            .filter((e) => reach(e) < 43.5)
            .map((e) => '누르는 곳 "' + (e.textContent.trim() || e.id).slice(0, 18) + '" ' + Math.round(reach(e)) + 'px');
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const tiny = [];
          while (walk.nextNode()) {
            const e = walk.currentNode.parentElement;
            const px = parseFloat(getComputedStyle(e).fontSize);
            if (walk.currentNode.textContent.trim() && px < 16 && seen(e) && !e.closest('svg, script, style, noscript')) tiny.push('글자 "' + walk.currentNode.textContent.trim().slice(0, 18) + '" ' + px + 'px');
          }
          return [...new Set([...low, ...tiny])].slice(0, 6).join(', ');
        })()`);
        await expect(`${label}: 모든 글자가 사이트 글꼴로 나온다`, JSON.stringify(await strayLetters()), '');
        await expect(`${label}: 누르는 곳은 44px, 글자는 16px 이상이다`, JSON.stringify(small), '');
        // 낱말이 중간에서 끊기거나, 옆으로 밀어야 보이는 칸이 있거나, 제목이 위 칸에 붙어 있으면 적습니다.
        await expect(`${label}: 낱말이 끊기거나 잘리거나 붙은 곳이 없다`, `(() => {
          const out = new Set();
          const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const n = walk.currentNode;
            const e = n.parentElement;
            if (!n.data.trim() || !seen(e) || e.closest('svg, script, style, noscript, select, .sr-only')) continue;
            for (const m of n.data.matchAll(/[가-힣A-Za-z0-9,.]{2,}/g)) {
              const range = document.createRange();
              range.setStart(n, m.index);
              range.setEnd(n, m.index + m[0].length);
              if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) out.add('끊긴 낱말 ' + m[0]);
            }
          }
          for (const e of document.querySelectorAll('main *')) if (seen(e) && e.scrollWidth > e.clientWidth + 1 && /auto|scroll|hidden/.test(getComputedStyle(e).overflowX) && !e.matches('input, .sr-only')) out.add('잘린 칸 ' + e.tagName + '.' + e.className);
          for (const h of document.querySelectorAll('main h2, main h3')) {
            const prev = h.previousElementSibling;
            if (prev && seen(h) && seen(prev) && h.getBoundingClientRect().top - prev.getBoundingClientRect().bottom < 16) out.add('붙은 제목 ' + h.textContent.slice(0, 16));
          }
          return [...out].slice(0, 6).join(' | ');
        })()`, '');
        await expect(`${label}: 현재 위치 줄이 머리 바로 아래에 있다`, `(() => { const c = document.querySelector('main > .crumbs'); const gap = c ? c.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom : 0; return gap <= 16 ? '' : Math.round(gap) + 'px 떨어짐'; })()`, '');
        await expect(`${label}: 제목·설명·공유 그림이 있다`, '[document.title.length > 5, (document.querySelector("meta[name=description]")?.content ?? "").length > 30, Boolean(document.querySelector("meta[property=\\"og:image\\"]")?.content)].every(Boolean)', true);
        if (label !== '초대장') await expect(`${label}: 화면에 '출처: GenRank.com'이 있다`, 'document.body.innerText.includes("출처: GenRank.com")', true);
      }
    }

    // ---------- 2-2. 넓은 화면에서 제목과 본문의 왼쪽 끝이 한 줄로 맞는지 ----------
    if (doing('layout')) {
      await size(1280, 900, 1);
      for (const [label, p] of kinds.filter(([l]) => l !== '초대장')) {
        await open(p);
        await expect(`${label}: 넓은 화면에서 제목의 왼쪽 끝이 모두 같다`, `(() => {
          const left = Math.round(document.querySelector('.brand').getBoundingClientRect().left);
          return [...document.querySelectorAll('main h1, main h2')].filter((h) => !h.closest('.tool, .sr-only') && h.getBoundingClientRect().width > 1).filter((h) => Math.abs(h.getBoundingClientRect().left - left) > 1).map((h) => h.textContent.slice(0, 14)).slice(0, 3).join(' | ');
        })()`, '');
      }
    }

    // ---------- 2-1. 긴 페이지를 위에서 아래까지 잘라 찍기 (만드는 사람이 훑어볼 때) ----------
    if (only === 'slices') {
      await open('/');
      await js('localStorage.clear()');
      const widths = [[390, 'm'], [1280, 'd']];
      for (const [w, tag] of widths) {
        await size(w, 900, 1);
        for (const [label, p] of kinds) {
          await open(p);
          const total = await js('document.documentElement.scrollHeight');
          const step = w < 700 ? 2200 : 1500;
          for (let y = 0, i = 1; y < total; y += step, i += 1) {
            const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y, width: w, height: Math.min(step, total - y), scale: 1 } });
            const key = ['home', 'regions', 'region', 'hall', 'question', 'questions', 'about', 'ask', 'seat'][['홈', '지역 목록', '지역', '홀', '질문', '질문 목록', '만든 방법', '여쭤보기', '초대장'].indexOf(label)];
            await writeFile(path.join(outDir, `${tag}-${key}-${String(i).padStart(2, '0')}.png`), Buffer.from(data, 'base64'));
          }
        }
      }
    }

    // ---------- 2-2. 다른 사람에게 보여 줄 사진: 휴대폰 한 화면씩 ----------
    if (only === 'send') {
      await open('/');
      await js('localStorage.clear()');
      await size(390, 844, 2);
      await open('/');
      const view = async (name, selector = null, { bottom = false, offset = 0 } = {}) => {
        if (selector) {
          const ok = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; const banner = document.querySelector('.demo-banner'); const top = banner ? banner.getBoundingClientRect().height : 0; const r = e.getBoundingClientRect(); const y = ${bottom} ? r.bottom + scrollY - innerHeight + 24 : r.top + scrollY - top - 16 + ${offset}; scrollTo(0, Math.max(0, y)); return true; })()`);
          if (!ok) {
            problems.push(`사진 ${name}: ${selector} 가 화면에 없습니다.`);
            return;
          }
          await sleep(250);
        }
        const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
        await writeFile(path.join(outDir, `${name}.png`), Buffer.from(data, 'base64'));
      };
      await view('1-first-screen');
      await view('2-seat-map', '#result');
      await view('3-my-numbers', '#calc');
      await view('4-ai-answers', '.band');
      await view('5-three-questions', '.asks');
      if (hasData) {
        const slug = decodeURIComponent(regionPath.split('/')[2]);
        await js(`(() => { const s = document.querySelector('[data-region-pick]'); s.value = ${JSON.stringify(slug)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
        await sleep(900);
        await type('[data-region-out] .hall-row:nth-child(1) input[data-k="g"]', 250);
        await type('[data-region-out] .hall-row:nth-child(1) input[data-k="p"]', 70000);
        await type('[data-region-out] .hall-row:nth-child(2) input[data-k="g"]', 180);
        await type('[data-region-out] .hall-row:nth-child(2) input[data-k="p"]', 75000);
        await js('document.activeElement.blur()');
        await view('6-call-sheet', '#call');
        await view('7-two-halls', '[data-region-out] .hall-list');
        await view('8-cheapest', '[data-out="hall-sum"]', { bottom: true });
        await open(regionPath);
        await view('9-region-page');
      }
      await js('localStorage.clear()');
      await size(1280, 800, 1.5);
      await open('/');
      await view('10-desktop');
    }

    // ---------- 3. 사진 ----------
    if (!only || only === 'shots') {
      await js('localStorage.clear()');
      await size(390, 844);
      await open('/');
      await shot('m-home-1-first-screen');
      await shot('m-home-2-result', '#result');
      await shot('m-home-3-inputs', '#calc');
      await shot('m-home-4-ai-answers', '.band');
      await shot('m-home-5-ask', '.asks');
      if (hasData) {
        const slug = decodeURIComponent(regionPath.split('/')[2]);
        await js(`(() => { const s = document.querySelector('[data-region-pick]'); s.value = ${JSON.stringify(slug)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
        await sleep(900);
        await type('[data-region-out] .hall-row:nth-child(1) input[data-k="g"]', 250);
        await type('[data-region-out] .hall-row:nth-child(1) input[data-k="p"]', 70000);
        await type('[data-region-out] .hall-row:nth-child(2) input[data-k="g"]', 180);
        await type('[data-region-out] .hall-row:nth-child(2) input[data-k="p"]', 75000);
        await js('document.activeElement.blur()');
      }
      await shot('m-home-6-call-sheet', '#call');
      for (const [label, p] of kinds.slice(1)) {
        await open(p);
        await shot(`m-${['regions', 'region', 'hall', 'question', 'questions', 'about'][kinds.slice(1).findIndex(([l]) => l === label)]}`, 'main');
      }
      await js('localStorage.clear()');
      await size(1280, 900, 1.5);
      await open('/');
      await shot('d-home-1-first-screen');
      await shot('d-home-2-calculator', '.tool');
      await shot('d-home-3-ai-answers', '.band');
      if (regionPath) {
        await open(regionPath);
        await shot('d-region', 'main');
      }
    }
  } finally {
    await browser.close();
  }

  // 없는 주소를 일부러 열어 본 것은 오류로 세지 않습니다.
  for (const e of [...new Set(pageErrors)].filter((x) => !x.includes('/no-such-page/'))) problems.push(`페이지 오류: ${e}`);
  console.log(notes.join('\n'));
  if (problems.length) {
    console.log(`\n어긋난 것 ${problems.length}개:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(`\n모두 맞았습니다. 사진은 ${outDir} 에 있습니다.`);
  }
}

main().catch((err) => {
  console.error(`실행하지 못했습니다: ${err.message}`);
  process.exitCode = 1;
});
