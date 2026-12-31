// 이 PC에 깔린 Edge나 Chrome을 화면 없이 띄워 직접 조종합니다. shots.mjs와 film.mjs가 같이 씁니다.
// 따로 설치할 것 없이 Node에 들어 있는 WebSocket만 씁니다.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

// 계정 로그인, 동기화, 확장 프로그램, 뒤에서 도는 통신을 끕니다. Edge는 새 프로필에 윈도우 계정을
// 자동으로 넣고 안내 창을 띄우는데, 그 창이 뜨면 새 탭이 열리지 않아 점검이 멈춥니다.
const FLAGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
  '--disable-sync', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--no-service-autorun',
  '--disable-features=msImplicitSignin,msForceBrowserSignIn',
];
// 명령 하나에 이만큼 답이 없으면 멈춘 것으로 봅니다.
const PATIENCE = 30_000;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {{flags?: string[]}} [options] flags는 브라우저에 더 넘길 실행 옵션(가짜 카메라 등) */
export async function launch({ flags = [] } = {}) {
  const exe = CANDIDATES.find((p) => existsSync(p));
  if (!exe) throw new Error('Edge나 Chrome을 찾지 못했습니다. BROWSER_PATH 환경 변수로 실행 파일 위치를 알려 주세요.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'empty-chairs-shots-'));
  const child = spawn(exe, [...FLAGS, ...flags, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let port = null;
  for (let i = 0; i < 100 && !port; i += 1) {
    await sleep(100);
    try {
      port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
    } catch { /* 아직 안 떴음 */ }
  }
  if (!port) {
    child.kill();
    throw new Error('브라우저가 뜨지 않았습니다.');
  }
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('브라우저에 연결하지 못했습니다.')); });
  let seq = 0;
  const waiting = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject, timer } = waiting.get(msg.id);
      waiting.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  };
  ws.onclose = () => {
    for (const { reject, timer } of waiting.values()) {
      clearTimeout(timer);
      reject(new Error('브라우저와 연결이 끊겼습니다.'));
    }
    waiting.clear();
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    seq += 1;
    const id = seq;
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error(`브라우저가 ${PATIENCE / 1000}초 동안 답하지 않았습니다(${method}).`));
    }, PATIENCE);
    waiting.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const close = async () => {
    const gone = new Promise((done) => { if (child.exitCode !== null || child.signalCode !== null) done(); else child.once('exit', done); });
    await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
    await Promise.race([gone, sleep(5000)]);
    try { child.kill(); } catch { /* 이미 끝남 */ }
    // 막 꺼진 브라우저의 파일은 잠깐 잠겨 있습니다. 임시 폴더가 남지 않게 풀릴 때까지 다시 지웁니다.
    for (let i = 0; i < 20; i += 1) {
      try { await rm(profile, { recursive: true, force: true }); return; } catch { await sleep(250); }
    }
  };
  return { send, close, on: (fn) => listeners.push(fn) };
}
