#!/usr/bin/env node
// 시연 영상을 만듭니다. 사이트를 휴대폰 크기로 열어 실제로 누르고 적는 장면을 한 장씩 찍고,
// ffmpeg로 세로 영상(1080×1920)에 묶어 위쪽에 한국어 자막을 얹습니다.
//
//   node scripts/serve.mjs --dir dist                         (다른 창에서 먼저 실행)
//   node scripts/film.mjs --url http://localhost:4173 --out film/demo.mp4 --region seoul-mapo --web media
//
// --web 폴더에는 사이트에 함께 올릴 작은 영상, 첫 그림, 장면 목록을 둡니다. 사이트의 /demo-video/ 화면이 이것으로 만들어집니다.
//
// 화면에 나오는 AI 답과 숫자는 사이트가 받은 자료 그대로입니다. 홀끼리 비교하는 장면은 진짜 홀에
// 지어낸 가격을 붙이지 않으려고 '첫 번째 홀', '두 번째 홀'이라는 이름과 예시 숫자를 씁니다.
// 자막은 화면에서 읽은 숫자로 만들므로 자료가 바뀌면 다시 찍기만 하면 됩니다.
//
// '우리 집에 놓아 보기' 장면은 카메라가 없는 컴퓨터에서 열리는 그림 방으로 찍습니다. 방을 찍은 영상을 y4m 파일로
// 바꿔 --camera 뒤에 적으면 휴대폰에서처럼 그 방에 의자를 놓습니다.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './lib/browser.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const base = option('url', 'http://localhost:4173').replace(/\/+$/, '');
const outFile = path.resolve(option('out', 'film/demo.mp4'));
const wantedRegion = option('region', 'seoul-mapo');
const camera = option('camera', '');
const web = option('web', '');

const FPS = 30;
const VIDEO = { w: 1080, h: 1920 };
const PHONE = { w: 390, h: 720, scale: 2.2, x: 111, y: 336 };
// 이만큼 크게 찍어 줄입니다. 글꼴 가장자리를 다듬지 않도록 설정한 컴퓨터에서도 글자가 계단처럼 나오지 않습니다.
const FINE = 2;
const COLORS = { back: '#F9D3DC', ink: '#45262E' };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const comma = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const quote = (v) => JSON.stringify(v);

function ffmpeg(argv, { input = false } = {}) {
  const child = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...argv], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    child.on('error', () => reject(new Error('ffmpeg를 실행하지 못했습니다. 먼저 설치해 주세요.')));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg가 ${code}번으로 끝났습니다.`))));
  });
  return { child, done };
}

/** 누르는 소리와 글자 치는 소리만 담은 짧은 WAV. 음악은 쓰지 않습니다. */
function tapsToWav(taps, seconds) {
  const rate = 44100;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  for (const { at, kind } of taps) {
    const [from, to, length, gain] = kind === 'key' ? [1500, 1100, 0.018, 0.10] : [760, 420, 0.055, 0.32];
    const start = Math.round(at * rate);
    const n = Math.round(length * rate);
    let phase = 0;
    for (let i = 0; i < n * 3 && start + i < samples.length; i += 1) {
      const t = i / n;
      phase += (2 * Math.PI * (from + (to - from) * Math.min(1, t))) / rate;
      samples[start + i] += Math.sin(phase) * gain * Math.exp(-3.2 * t) * Math.min(1, i / 40);
    }
  }
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

async function captionFont() {
  const dir = path.join(root, 'node_modules', '@expo-google-fonts', 'jua');
  const names = await readdir(dir, { recursive: true });
  const file = names.find((n) => n.endsWith('.ttf'));
  if (!file) throw new Error('자막에 쓸 주아 글꼴을 찾지 못했습니다. npm ci를 먼저 실행해 주세요.');
  return (await readFile(path.join(dir, file))).toString('base64');
}

async function main() {
  await mkdir(path.dirname(outFile), { recursive: true });
  const work = await mkdtemp(path.join(os.tmpdir(), 'empty-chairs-film-'));
  const browser = await launch({ flags: camera ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${path.resolve(camera)}`] : [] });
  const captions = [];
  const taps = [];
  let frames = 0;
  const began = performance.now();
  const now = () => frames / FPS;

  try {
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => browser.send(method, params, sessionId);
    await cdp('Page.enable');
    await cdp('Runtime.enable');
    const js = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };

    const screenFile = path.join(work, 'screen.mkv');
    const encoder = ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=${Math.round(PHONE.w * PHONE.scale)}:${Math.round(PHONE.h * PHONE.scale)}:flags=area`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '8', '-pix_fmt', 'yuv420p', screenFile], { input: true });
    encoder.done.catch(() => {});
    // 어디서든 5초 넘게 답이 없으면 멈춘 자리를 알리고 끝냅니다.
    const within = async (promise, what) => {
      let timer;
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${now().toFixed(1)}초 장면에서 ${what} 5초 넘게 걸려 멈췄습니다.`)), 5000); });
      try { return await Promise.race([promise, late]); } finally { clearTimeout(timer); }
    };
    const grab = async () => Buffer.from((await within(cdp('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true }), '화면 찍기가')).data, 'base64');
    const push = async (picture, count = 1) => {
      for (let i = 0; i < count; i += 1) {
        if (!encoder.child.stdin.write(picture)) await within(once(encoder.child.stdin, 'drain'), 'ffmpeg로 넘기기가');
        frames += 1;
      }
    };
    const hold = async (seconds) => push(await grab(), Math.max(1, Math.round(seconds * FPS)));

    // 자막은 다음 자막이 나올 때까지 떠 있습니다.
    const say = (text) => {
      if (captions.length) captions.at(-1).end = now();
      captions.push({ start: now(), end: null, text });
      console.log(`${((performance.now() - began) / 1000).toFixed(0).padStart(4)}초 지남, 영상 ${now().toFixed(1)}초: ${text.replace('\n', ' / ')}`);
    };

    const finger = { x: PHONE.w * 0.72, y: PHONE.h * 0.8, shown: false };
    const paintFinger = (down = false) => js(`window.__finger(${finger.x}, ${finger.y}, ${down}, ${finger.shown})`);
    const open = async (p) => {
      let loaded = false;
      browser.on((msg) => { if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') loaded = true; });
      await cdp('Page.navigate', { url: `${base}${p}` });
      for (let i = 0; i < 160 && !loaded; i += 1) await sleep(50);
      if (!loaded) throw new Error(`${p} 를 열지 못했습니다. 사이트가 ${base} 에서 돌고 있는지 확인해 주세요.`);
      await js('document.fonts.ready.then(() => true)');
      // 움직임은 이 도구가 한 장씩 만듭니다. 사이트의 부드러운 스크롤은 끕니다.
      await js(`(() => {
        const style = document.createElement('style');
        style.textContent = 'html{scroll-behavior:auto!important}*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}';
        document.head.append(style);
        const dot = document.createElement('div');
        dot.setAttribute('aria-hidden', 'true');
        dot.style.cssText = 'position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(69,38,46,.34);border:3px solid rgba(255,255,255,.92);box-shadow:0 0 0 1.5px rgba(69,38,46,.45);z-index:2147483647;pointer-events:none;display:none';
        document.body.append(dot);
        Element.prototype.scrollIntoView = () => {};
        // 운영체제의 보내기 창은 찍을 수 없어, 보내기 창이 없는 브라우저처럼 복사로 넘어가게 합니다.
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true });
        window.__finger = (x, y, down, shown) => { const home = document.querySelector('dialog[open]') ?? document.body; if (dot.parentNode !== home) home.append(dot); dot.style.display = shown ? 'block' : 'none'; dot.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (down ? 0.78 : 1) + ')'; return true; };
        return true;
      })()`);
      await paintFinger();
      await sleep(120);
    };
    const bannerHeight = () => js(`document.querySelector('.demo-banner')?.getBoundingClientRect().height ?? 0`);
    /** 어떤 부분이 화면 위에서 at(0~1) 높이에 오도록 부드럽게 내려갑니다. */
    const scrollTo = async (selector, seconds, { at = 0.06, extra = 0 } = {}) => {
      const from = await js('scrollY');
      const banner = await bannerHeight();
      const to = await js(`(() => { const e = document.querySelector(${quote(selector)}); if (!e) return null; const max = document.documentElement.scrollHeight - innerHeight; return Math.min(max, Math.max(0, e.getBoundingClientRect().top + scrollY - ${banner} - (innerHeight - ${banner}) * ${at} + ${extra})); })()`);
      if (to === null) throw new Error(`${selector} 가 화면에 없습니다.`);
      const count = Math.max(1, Math.round(seconds * FPS));
      for (let i = 1; i <= count; i += 1) {
        await js(`scrollTo(0, ${from + (to - from) * ease(i / count)})`);
        await push(await grab());
      }
    };
    const glide = async (distance, seconds) => {
      const from = await js('scrollY');
      const count = Math.round(seconds * FPS);
      for (let i = 1; i <= count; i += 1) {
        await js(`scrollTo(0, ${from + (distance * i) / count})`);
        await push(await grab());
      }
    };
    const middle = async (selector) => {
      const box = await js(`(() => { const e = document.querySelector(${quote(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (!box) throw new Error(`${selector} 가 화면에 없습니다.`);
      if (box.y < 40 || box.y > PHONE.h - 10) throw new Error(`${selector} 가 화면 밖(${Math.round(box.y)}px)이라 누를 수 없습니다.`);
      return box;
    };
    const tap = async (selector, { move = 0.45, after = 0.3 } = {}) => {
      const to = await middle(selector);
      const from = { x: finger.x, y: finger.y };
      finger.shown = true;
      const count = Math.round(move * FPS);
      for (let i = 1; i <= count; i += 1) {
        const k = ease(i / count);
        finger.x = from.x + (to.x - from.x) * k;
        finger.y = from.y + (to.y - from.y) * k;
        await paintFinger();
        await push(await grab());
      }
      await paintFinger(true);
      taps.push({ at: now(), kind: 'tap' });
      await push(await grab(), 3);
      const point = { x: to.x, y: to.y, button: 'left', clickCount: 1 };
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point });
      await sleep(60);
      await paintFinger();
      await hold(after);
    };
    const hideFinger = async () => { finger.shown = false; await paintFinger(); };
    // 글자를 치는 동안에는 손가락 표시를 치워 숫자를 가리지 않습니다.
    const write = async (selector, value, { every = 4, after = 0.35 } = {}) => {
      await hideFinger();
      await js(`(() => { const e = document.querySelector(${quote(selector)}); e.focus(); e.value = ''; return true; })()`);
      for (const ch of [...String(value)]) {
        await js(`(() => { const e = document.querySelector(${quote(selector)}); e.value += ${quote(ch)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
        taps.push({ at: now(), kind: 'key' });
        await push(await grab(), every);
      }
      await js(`(() => { const e = document.querySelector(${quote(selector)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await hold(after);
    };

    /** 하객 입장 장면을 처음에 멈춰 세우고, 장면의 길이(밀리초)를 돌려줍니다. */
    const freeze = () => js(`(() => { window.__scene = document.getAnimations(); for (const a of window.__scene) { a.pause(); a.currentTime = 0; } return Math.max(...window.__scene.map((a) => a.effect.getComputedTiming().endTime)); })()`);
    /** 멈춰 세운 장면을 영상 한 장마다 1/30초씩 돌리며 찍습니다. */
    const playScene = async () => {
      const length = await freeze();
      for (let i = 1; (i * 1000) / FPS < length; i += 1) {
        await js(`(async () => { for (const a of window.__scene) a.currentTime = ${(i * 1000) / FPS}; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; })()`);
        await push(await grab());
      }
      await js(`(async () => { document.querySelector('[data-show]').click(); await new Promise((r) => setTimeout(r, 120)); return true; })()`);
    };

    // 답장을 열면 950밀리초 뒤에 의자가 빠지기 시작합니다(app.js의 SEAT_WAIT). 그 시작을 붙잡아 두었다가 부릅니다.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{ const later = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => { if (ms !== 950) return later(fn, ms, ...rest); window.__seat = () => fn(...rest); return 0; }; }` });
    /** 답장으로 의자가 차는 장면. 의자가 하나 빠질 때마다 움직임을 세워 놓고 1/30초씩 돌리며 찍습니다. */
    const playSeats = async (count) => {
      await js('window.__seat(); true');
      for (let k = 0; k < count; k += 1) {
        const length = await js(`(async () => { for (let i = 0; i < 40 && !document.getAnimations().length; i += 1) await new Promise((r) => setTimeout(r, 10)); [window.__leaving] = document.getAnimations(); window.__leaving.pause(); return window.__leaving.effect.getComputedTiming().endTime; })()`);
        taps.push({ at: now(), kind: 'tap' });
        for (let i = 1; (i * 1000) / FPS < length; i += 1) {
          await js(`(async () => { window.__leaving.currentTime = ${(i * 1000) / FPS}; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; })()`);
          await push(await grab());
        }
        await js(`(async () => { window.__leaving.finish(); await new Promise((r) => setTimeout(r, 60)); return true; })()`);
      }
    };

    /** 방에 의자를 놓는 화면. 화면이 다시 그려지는 시계를 붙잡아 영상 한 장마다 1/30초씩 돌립니다. */
    const roomClock = () => js(`(() => {
      const waiting = new Map();
      let id = 0;
      let at = performance.now();
      window.requestAnimationFrame = (fn) => { id += 1; waiting.set(id, fn); return id; };
      window.cancelAnimationFrame = (n) => waiting.delete(n);
      window.__tick = () => { at += ${1000 / FPS}; const now = [...waiting.values()]; waiting.clear(); for (const fn of now) fn(at); return true; };
      return true;
    })()`);
    const roll = async (seconds, each = null) => {
      const count = Math.round(seconds * FPS);
      for (let i = 1; i <= count; i += 1) {
        await each?.(i / count);
        await js('window.__tick()');
        await push(await grab());
      }
    };
    /** 손가락으로 화면을 밀어 둘러봅니다. dx가 음수면 오른쪽을 봅니다. */
    const swipe = async (dx, dy, seconds) => {
      const from = { x: PHONE.w / 2 - dx / 2, y: PHONE.h * 0.62 - dy / 2 };
      Object.assign(finger, from, { shown: true });
      await paintFinger(true);
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', clickCount: 1 });
      await roll(seconds, async (t) => {
        finger.x = from.x + dx * ease(t);
        finger.y = from.y + dy * ease(t);
        await paintFinger(true);
        await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: finger.x, y: finger.y, button: 'left', buttons: 1 });
      });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: finger.x, y: finger.y, button: 'left', clickCount: 1 });
      finger.shown = false;
      await paintFinger();
    };

    // ---------- 찍기 ----------
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await cdp('Emulation.setDeviceMetricsOverride', { width: PHONE.w, height: PHONE.h, deviceScaleFactor: PHONE.scale * FINE, mobile: true });
    if (camera) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await open('/');
    await js('localStorage.clear()');
    await open('/');

    const shown = await js(`({ from: document.querySelector('.hero .src time')?.dateTime ?? null, weeks: document.querySelectorAll('.weeks li').length || 1 })`);
    const result = () => js(`[document.querySelector('[data-out="headline"]').textContent, document.querySelector('[data-out="money"]').textContent]`);
    const first = await result();
    say(`하객이 덜 오면 웨딩홀에\n${first[0]} 값을 냅니다`);
    await hold(2.4);

    say('그 빈 의자를\n우리 집에 놓아 봅니다');
    await roomClock();
    await tap('[data-room]', { after: 0 });
    for (let i = 0; i < 100 && !(await js(`Boolean(document.querySelector('.room-head')?.textContent.trim())`)); i += 1) await sleep(50);
    if (camera) await sleep(600);
    await hideFinger();
    await roll(4.3);
    let poster = now() - 0.4;
    const other = await js(`(() => { const b = document.querySelector('.room-pick:nth-child(2)'); return b ? [...b.children].map((e) => e.textContent.trim()) : null; })()`);
    if (other) {
      say(`${other[0]}으로 계약하면\n빈 의자가 ${other[1]}입니다`);
      await tap('.room-pick:nth-child(2)', { after: 0 });
      await hideFinger();
      await roll(4.2);
      poster = now() - 0.4;
    }
    say(camera ? '휴대폰을 돌리면\n의자에 둘러싸입니다' : '휴대폰에서는 카메라가 비추는\n진짜 방에 놓입니다');
    await swipe(-300, 0, 1.7);
    await roll(0.9);
    await tap('.room-x', { move: 0.35, after: 0.2 });
    await hideFinger();
    await open('/');

    // 초대장과 답장은 주소로 오갑니다. 보내기 창 대신 복사된 글에서 주소를 꺼내 엽니다.
    const linkIn = async () => { const url = new URL((await js('window.__copied')).split('\n').at(-1)); return url.pathname.slice(new URL(base).pathname.replace(/\/+$/, '').length) + url.search; };
    say('이미 식대를 내기로 한 자리이니\n사람을 초대합니다');
    await js(`document.querySelector('[data-invite-link]').addEventListener('click', (e) => e.preventDefault()); true`);
    await tap('[data-invite-link]', { after: 0.15 });
    await scrollTo('#invite-h', 1.2, { at: 0.04 });
    await hold(1.5);
    await scrollTo('[data-act="invite"][data-side="b"]', 0.8, { at: 0.5 });
    await tap('[data-act="invite"][data-side="b"]', { after: 1.2 });
    await hideFinger();
    await open(await linkIn());
    say('받은 사람은 몇 명인지 고르고\n‘앉을게요’를 누릅니다');
    await hold(1.6);
    await tap('.seat-n label:nth-child(2)', { after: 0.7 });
    await tap('[data-act="sit"]', { after: 1.3 });
    await hideFinger();
    await open(await linkIn());
    say('그 답장을 열면 의자가 차고\n금액이 줄어듭니다');
    await hold(0.9);
    await playSeats(2);
    await hold(1.9);

    const start = await js(`Object.fromEntries(['guarantee', 'groom', 'bride'].map((k) => [k, Number(document.querySelector('#f-' + k).value.replace(/,/g, ''))]))`);
    say(`${comma(start.guarantee)}명으로 계약한 예식 날,\n하객 ${comma(start.groom + start.bride)}명이 들어옵니다`);
    await scrollTo('[data-show]', 1.0, { at: 0.72 });
    await tap('[data-show]', { after: 0.02 });
    await hideFinger();
    await freeze();
    await scrollTo('#result', 0.7, { at: 0.012 });
    await playScene();
    const seats = await result();
    say(`다 앉아도 ${seats[1]}은\n그대로 냅니다`);
    await hold(2.4);

    const numbersIn = async (selector, pattern) => (await js(`document.querySelector(${quote(selector)})?.textContent ?? ''`)).match(pattern);
    const gapTitle = await numbersIn('#gap-h', /^(.+보증인원이) (.+)$/);
    if (gapTitle) {
      say(`${gapTitle[1]}\n${gapTitle[2]}`);
      await scrollTo('#gap-h', 1.6, { at: 0.03 });
      await hold(1.2);
      await scrollTo('.gap-pics', 1.0, { at: 0.03 });
      await hold(3.4);
    }

    const fact = await numbersIn('#fact-h', /답 ([\d,]+)편 가운데 하객이 덜 와도 낸다고 알려 준 답은 ([\d,]+)편/);
    if (fact) {
      say(`웨딩홀을 물은 AI 답 ${fact[1]}편 중\n덜 와도 낸다고 알려 준 답은 ${fact[2]}편`);
      await scrollTo('.band', 1.8, { at: 0.02, extra: 40 });
      await hold(2.0);
      await scrollTo('.weeks', 1.2, { at: 0.03 });
      await hold(2.4);
      say('어느 AI가 언제 뭐라고 했는지\n문장 그대로 볼 수 있습니다');
      await scrollTo('.told', 1.5, { at: 0.03 });
      await hold(2.6);
    }

    const clash = await numbersIn('.clash-list .cl-gap', /([\d,]+)명이면 적어도 ([\d,]+원) 차이/);
    if (clash) {
      say(`같은 예식장도 AI마다 밥값이 다릅니다\n${clash[1]}명이면 적어도 ${clash[2]} 차이`);
      await scrollTo('#clash-h', 1.6, { at: 0.03 });
      await hold(3.8);
    }

    const regions = await js(`[...(document.querySelector('[data-region-pick]')?.options ?? [])].map((o) => o.value).filter(Boolean)`);
    const region = regions.includes(wantedRegion) ? wantedRegion : regions[0];
    if (region) {
      say('지역을 고르면 AI가 이름을 댄 곳과\n그때 말한 숫자가 나옵니다');
      await scrollTo('#region-pick', 1.4, { at: 0.3 });
      const chip = `[data-region="${region}"]`;
      if (await js(`Boolean(document.querySelector(${quote(chip)}))`)) await tap(chip, { after: 0.1 });
      else {
        await tap('#region-pick', { after: 0.15 });
        await js(`(() => { const s = document.querySelector('[data-region-pick]'); s.blur(); s.value = ${quote(region)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      }
      for (let i = 0; i < 100 && !(await js(`Boolean(document.querySelector('[data-region-out] .src'))`)); i += 1) await sleep(50);
      await hideFinger();
      await hold(0.4);
      const told = '[data-region-out] .hall-row.tone-ai';
      const seen = await js(`Boolean(document.querySelector(${quote(told)}))`);
      await scrollTo(seen ? told : '[data-region-out]', 1.0, { at: 0.03 });
      await hold(3.2);
    }

    // 진짜 홀 이름에 지어낸 가격을 붙이지 않습니다.
    const halls = [['첫 번째 홀', 250, 70000], ['두 번째 홀', 180, 75000]];
    say('확인된 숫자는 아니니 전화해서 듣고\n적어 두면 비교됩니다 (예시 숫자)');
    await scrollTo('.add-hall', 1.4, { at: 0.55 });
    for (const [i, [name, guarantee, price]] of halls.entries()) {
      await tap('#add-hall-name', { move: 0.3, after: 0.05 });
      await write('#add-hall-name', name, { every: 2, after: 0.05 });
      await tap('.add-hall button', { move: 0.3, after: 0.1 });
      await hideFinger();
      const row = `[data-my-list] .hall-row:nth-child(${i + 1})`;
      await scrollTo(row, 0.6, { at: 0.12 });
      await tap(`${row} input[data-k="g"]`, { move: 0.25, after: 0.03 });
      await write(`${row} input[data-k="g"]`, guarantee, { every: 4, after: 0.1 });
      await tap(`${row} input[data-k="p"]`, { move: 0.25, after: 0.03 });
      await write(`${row} input[data-k="p"]`, price, { every: 3, after: 0.7 });
      if (i === 0) await scrollTo('.add-hall', 0.6, { at: 0.55 });
    }
    await js('document.activeElement.blur()');
    const cheaper = await js(`document.querySelector('[data-out="hall-sum"]').textContent`);
    const gap = cheaper.match(/보다 ([\d,]+)원 적습니다/);
    const winner = cheaper.match(/가장 적은 곳은 ([^,]+),/)?.[1];
    if (!gap || winner !== halls[1][0]) throw new Error(`비교 문장이 예상과 다릅니다: ${cheaper}`);
    say(`한 끼는 ${comma(halls[1][2] - halls[0][2])}원 더 비싼 홀이\n합계는 ${comma(Number(gap[1].replace(/,/g, '')) / 10000)}만 원 적습니다`);
    await scrollTo('[data-out="hall-sum"]', 0.9, { at: 0.06 });
    await hold(3.6);

    say('서명하기 전에 물어볼 세 가지를\n내 계산과 함께 보냅니다');
    await scrollTo('#asks-h', 1.6, { at: 0.03 });
    await hold(0.8);
    await scrollTo('.ask-list', 0.7, { at: 0.04 });
    await tap('.ask-list li:nth-child(1) input', { after: 0.4 });
    await scrollTo('[data-act="share"]', 0.8, { at: 0.45 });
    await tap('[data-act="share"]', { after: 1.8 });
    await hideFinger();

    if (region) {
      await open(`/r/${encodeURIComponent(region)}/`);
      say(`지역 ${regions.length}곳마다 AI 여섯 곳이\n무슨 말을 했는지 따로 있습니다`);
      await hold(1.4);
      await scrollTo('#said-h', 1.6, { at: 0.03 });
      await glide(300, 2.6);
      await hold(0.8);
    }

    await js('localStorage.clear()');
    await open('/');
    say('빈 의자값\n출처: GenRank.com, 한국소비자원');
    await hold(3.4);
    captions.at(-1).end = now();
    encoder.child.stdin.end();
    await encoder.done;
    const seconds = now();

    // ---------- 자막과 테두리 그리기 ----------
    const font = await captionFont();
    const page = async (html, width, height, name, { mayBeWide = false } = {}) => {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: FINE, mobile: false });
      await cdp('Page.navigate', { url: 'about:blank' });
      await sleep(80);
      const { frameTree } = await cdp('Page.getFrameTree');
      await cdp('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Cap;src:url(data:font/ttf;base64,${font})}*{margin:0;box-sizing:border-box}html,body{background:transparent;width:${width}px;height:${height}px;overflow:hidden}</style>${html}` });
      await js(`document.fonts.load('40px Cap', '가').then(() => document.fonts.ready).then(() => true)`);
      await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      const tooWide = await js(`(() => { const e = document.querySelector('.cap'); return e ? e.scrollWidth > e.clientWidth + 1 : false; })()`);
      if (tooWide && mayBeWide) return null;
      if (tooWide) throw new Error(`자막이 화면보다 넓습니다: ${name}`);
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
      const [large, file] = [path.join(work, `${name}-large.png`), path.join(work, `${name}.png`)];
      await writeFile(large, Buffer.from(data, 'base64'));
      await ffmpeg(['-i', large, '-vf', `premultiply=inplace=1,scale=${width}:${height}:flags=area,unpremultiply=inplace=1`, file]).done;
      return file;
    };
    const { w, h } = VIDEO;
    const pw = PHONE.w * PHONE.scale;
    const ph = PHONE.h * PHONE.scale;
    const hole = `M${PHONE.x},${PHONE.y + ph}V${PHONE.y + 46}a46,46 0 0 1 46,-46H${PHONE.x + pw - 46}a46,46 0 0 1 46,46V${PHONE.y + ph}`;
    const border = await page(`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path fill="${COLORS.back}" fill-rule="evenodd" d="M0,0H${w}V${h}H0Z ${hole}Z"/><path fill="none" stroke="${COLORS.ink}" stroke-width="8" d="${hole}"/></svg>`, w, h, 'border');
    const pictures = [];
    for (const [i, c] of captions.entries()) {
      const text = c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      let picture = null;
      for (const size of [60, 57, 54, 51]) {
        picture ??= await page(`<div class="cap" style="position:absolute;inset:0 24px;display:grid;place-content:center;text-align:center;white-space:pre;font:${size}px/1.32 Cap;color:${COLORS.ink}">${text}</div>`, w, 250, `cap-${i}`, { mayBeWide: size > 51 });
      }
      pictures.push(picture);
    }

    // ---------- 묶기 ----------
    const wav = path.join(work, 'taps.wav');
    await writeFile(wav, tapsToWav(taps, seconds));
    const inputs = ['-i', screenFile, '-i', border];
    for (const file of pictures) inputs.push('-loop', '1', '-framerate', String(FPS), '-t', seconds.toFixed(3), '-i', file);
    inputs.push('-i', wav);
    const steps = [
      `color=c=${COLORS.back.replace('#', '0x')}:s=${w}x${h}:r=${FPS}:d=${seconds.toFixed(3)}[bg]`,
      `[bg][0:v]overlay=${PHONE.x}:${PHONE.y}[a]`,
      '[a][1:v]overlay=0:0[v0]',
    ];
    captions.forEach((c, i) => {
      steps.push(`[${i + 2}:v]format=rgba,fade=t=in:st=${c.start.toFixed(3)}:d=0.2:alpha=1,fade=t=out:st=${Math.max(c.start, c.end - 0.2).toFixed(3)}:d=0.2:alpha=1[c${i}]`);
      steps.push(`[v${i}][c${i}]overlay=0:74:enable='between(t,${c.start.toFixed(3)},${c.end.toFixed(3)})'[v${i + 1}]`);
    });
    await ffmpeg([...inputs, '-filter_complex', steps.join(';'), '-map', `[v${captions.length}]`, '-map', `${pictures.length + 2}:a`, '-t', seconds.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outFile]).done;

    console.log(`시연 영상 ${seconds.toFixed(1)}초를 ${outFile} 에 저장했습니다.`);

    if (web) {
      const kept = (ext) => path.join(path.resolve(web), `demo-video.${ext}`);
      await mkdir(path.resolve(web), { recursive: true });
      // 첫 그림은 의자가 방에 다 놓인 순간입니다.
      await Promise.all([
        ffmpeg(['-i', outFile, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', kept('mp4')]).done,
        ffmpeg(['-ss', Math.max(0, poster).toFixed(2), '-i', outFile, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', kept('jpg')]).done,
      ]);
      await writeFile(kept('json'), `${JSON.stringify({
        recorded_on: new Date().toLocaleDateString('sv-SE'),
        week_from: shown.from,
        weeks: shown.weeks,
        seconds: Number(seconds.toFixed(1)),
        width: w,
        height: h,
        // 두 줄로 나눈 자막을 한 줄로 잇습니다. 문장이 끝난 뒤의 둘째 줄은 앞말과 섞이지 않게 나눕니다.
        scenes: captions.map((c) => ({ at: Number(c.start.toFixed(1)), text: c.text.replace(/(니다)\n/, '$1: ').replace(/\n(출처)/, '. $1').replace(/\s*\n\s*/g, ' ') })),
      }, null, 2)}\n`);
      console.log(`사이트에 둘 영상과 장면 목록을 ${web}/ 에 저장했습니다.`);
    }
  } finally {
    await browser.close();
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(`시연 영상을 만들지 못했습니다: ${err.message}`);
  process.exitCode = 1;
});
