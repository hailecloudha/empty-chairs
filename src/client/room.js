// '우리 집에 놓아 보기' 화면. 휴대폰 뒤쪽 카메라가 비추는 방에 빈 의자를 하나씩 놓고, 휴대폰을 돌리면 둘러봅니다.
// 카메라 화면은 이 기기 안에서만 그리고 어디로도 보내지 않습니다. 사진은 '사진으로 남기기'를 눌렀을 때만 만듭니다.
// 카메라가 없거나 허락하지 않으면 그림 방에 놓고, 기울기 센서가 없으면 손가락이나 마우스, 화살표 키로 둘러봅니다.

import { won } from '../lib/calc.mjs';
import { inApp, roomWords } from '../lib/words.mjs';
import { qrSvg } from '../lib/qr.mjs';
import { AROUND_MAX, INKS, aroundMe, blended, chairFaces, deviceFacing, drawnRoom, dropTimes, facing, headingOf, project, projectFace, turned } from '../lib/room.mjs';

const EYE = 1.5;
// 의자 하나가 떨어져 자리를 잡는 시간과, 그 위에 한 명 식대가 떠 있는 시간(밀리초)
const FALL = 420;
const TAG = 900;
// 기울기를 묻는 창에 답이 없으면 이만큼(밀리초)만 기다리고 카메라를 묻습니다.
const TILT_WAIT = 8000;
// 휴대폰 뒤쪽 카메라의 긴 쪽 화각은 대개 65도 안팎입니다.
const HALF_VIEW = Math.tan((33 * Math.PI) / 180);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

const WORDS = {
  ask: '카메라를 켜도 되는지 물으면 “허용”을 눌러 주세요. 화면은 이 휴대폰 밖으로 나가지 않습니다.',
  camera: '휴대폰을 천천히 돌려 둘러보세요.',
  drag: '화면을 밀어 둘러보세요.',
  noCamera: '카메라를 켜지 못해 그림 방에 놓았습니다. 화면을 밀어 둘러보세요.',
  noCameraInApp: '카메라를 켜지 못해 그림 방에 놓았습니다. 크롬이나 사파리로 열면 내 방에 놓아 볼 수 있습니다.',
  desk: '마우스로 밀거나 화살표 키를 눌러 둘러보세요. 휴대폰으로 열면 카메라로 내 방에 놓아 볼 수 있습니다.',
  scan: '휴대폰으로 찍어 열면 카메라가 비추는 내 방에 놓입니다.',
};

/**
 * @param {{choices:{label?:string, count:number, price?:number, head?:string, tag?:string}[], link:string, site:string, calm:boolean, back?:HTMLElement}} opts
 *   choices 번갈아 놓아 볼 경우들(이름, 빈 의자 수, 한 명 식대). 하나면 고르는 단추를 두지 않습니다.
 *           초대장에서 열면 식대 대신 head(위에 적을 말)와 tag(의자가 놓일 때 떠오르는 말)를 줍니다.
 *   link 같은 화면을 휴대폰에서 열 주소(컴퓨터에서 QR 코드로 보여 줍니다), site 사진 아래에 적을 주소, calm 움직임을 줄여 달라고 설정한 기기인지, tilt 아이폰에서 기울기를 물은 답(Promise), back 닫은 뒤 초점을 돌려줄 단추
 */
export function openRoom({ choices, link, site, calm, tilt, back }) {
  // 의자를 놓는 차례는 수가 달라도 같아서, 가장 많은 경우의 자리를 잡아 두고 앞에서부터 필요한 만큼 놓습니다.
  const most = Math.max(...choices.map((c) => c.count));
  const spots = aroundMe(most).map((s, i) => ({ ...s, i })).sort((a, b) => b.r - a.r);
  let pick = choices.find((c) => c.count > 0) ?? choices[0];
  const drawnOf = (c) => Math.min(c.count, spots.length);
  let times = Array(spots.length).fill(Infinity);
  let quietAt = 0; // 마지막 의자가 자리를 잡고 식대 글자까지 사라지는 시각
  const handheld = matchMedia('(pointer: coarse)').matches;

  const video = make('video', { muted: true, playsInline: true });
  const canvas = make('canvas', { tabIndex: 0 });
  canvas.setAttribute('role', 'img');
  const head = make('span');
  const sum = make('strong');
  const title = make('p', { id: 'room-h', className: 'room-head' }, head, ' ', sum);
  const say = make('p', { className: 'room-say' });
  say.setAttribute('role', 'status');
  const close = make('button', { type: 'button', className: 'room-x' });
  close.setAttribute('aria-label', '닫기');
  close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16"/></svg>';
  const snap = make('button', { type: 'button', className: 'btn', textContent: '사진으로 남기기' });
  const again = make('button', { type: 'button', className: 'btn btn-line', textContent: '다시 놓기' });
  const picks = choices.length > 1 ? choices.map((c) => {
    const btn = make('button', { type: 'button', className: 'room-pick' }, make('span', { textContent: c.label }), ' ', make('b', { textContent: `${won(c.count).slice(0, -1)}개` }));
    btn.addEventListener('click', () => {
      choose(c);
      swapped = true;
      if (!say.classList.contains('gone')) tell(basic);
    });
    return btn;
  }) : [];
  const group = make('div', { className: 'room-picks' }, ...picks);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', '보증인원');
  const scan = make('figure', { className: 'room-qr', innerHTML: handheld ? '' : qrSvg(link) });
  const box = make('dialog', { className: 'room', tabIndex: -1 }, video, canvas, make('div', { className: 'room-top' }, title, close), make('div', { className: 'room-low' }, say, ...(picks.length ? [group] : []), make('div', { className: 'room-acts' }, snap, again)));
  if (scan.firstChild) {
    scan.append(make('figcaption', { textContent: WORDS.scan }));
    box.append(scan);
  }
  box.setAttribute('aria-labelledby', 'room-h');
  document.body.append(box);
  box.showModal();
  box.focus({ preventScroll: true });

  let mode = '';
  let basic = ''; // 둘러보는 법. 두 경우를 한 번 바꿔 보고 나면 이 말만 남깁니다.
  let swapped = false;
  let stream = null;
  let raf = 0;
  let due = false; // 다음 화면에서 놓을 차례를 정할 의자가 있는지
  let landed = -1;
  let gyro = null;
  let front = 0;
  const hand = { yaw: 0, pitch: handheld ? -0.18 : -0.24 };
  let view = facing(hand.yaw, hand.pitch);

  /* ----- 보는 방향 ----- */

  const onTilt = (e) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const now = deviceFacing(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    if (!gyro) front = headingOf(now);
    gyro = now;
  };
  window.addEventListener('deviceorientation', onTilt);

  let grip = null;
  const turnBy = (dx, dy) => {
    hand.yaw -= dx;
    hand.pitch = clamp(hand.pitch + dy, -1.1, 0.8);
  };
  canvas.addEventListener('pointerdown', (e) => { grip = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const k = 1.4 / Math.max(innerWidth, innerHeight);
    turnBy((e.clientX - grip[0]) * k, (e.clientY - grip[1]) * k);
    grip = [e.clientX, e.clientY];
  });
  for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { grip = null; });
  box.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [0.14, 0], ArrowRight: [-0.14, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (!step) return;
    e.preventDefault();
    turnBy(...step);
  });

  // 안내 글은 적힌 대로 둘러보고 나면(20도 넘게) 물러나 의자를 가리지 않습니다.
  let toldAt = null; // { heading, time } 안내를 띄웠을 때 보던 쪽과 시각
  function tell(text) {
    say.textContent = text;
    say.classList.remove('gone');
    toldAt = null;
  }
  function guide(words) {
    basic = most > AROUND_MAX ? `${words} 한 번에 ${AROUND_MAX}개까지만 그립니다.` : words;
    tell(picks.length && !swapped ? `${basic} 아래에서 두 경우를 바꿔 보세요.` : basic);
  }

  function look(now) {
    const target = gyro ? turned(gyro, front - hand.yaw) : facing(hand.yaw, hand.pitch);
    view = blended(view, target, gyro ? 0.35 : calm ? 1 : 0.4);
    const heading = headingOf(view);
    toldAt ??= { heading, time: now };
    const away = Math.abs(Math.atan2(Math.sin(heading - toldAt.heading), Math.cos(heading - toldAt.heading)));
    if (away > 0.35 && now - toldAt.time > 1500) say.classList.add('gone');
  }

  /* ----- 그리기 ----- */

  function cover(W, H) {
    const [vw, vh] = [video.videoWidth || W, video.videoHeight || H];
    const scale = Math.max(W / vw, H / vh);
    return { scale, vw, vh, long: Math.max(vw, vh) * scale };
  }

  const drawn = drawnRoom(Math.max(3.4, (spots[0]?.r ?? 0) + 0.8));
  function trace(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }

  function paint(ctx, W, H, now) {
    const long = mode === 'camera' ? cover(W, H).long : Math.max(W, H) * 1.05;
    const cam = { ...view, eye: EYE, focal: long / 2 / HALF_VIEW, cx: W / 2, cy: H / 2 };
    ctx.lineJoin = 'round';
    if (mode !== 'camera') {
      for (const f of drawn) {
        const points = projectFace(f.at, cam);
        if (!points) continue;
        trace(ctx, points);
        ctx.fillStyle = f.fill;
        ctx.fill();
        if (f.line) { ctx.strokeStyle = f.line; ctx.lineWidth = 2; ctx.stroke(); }
      }
    }
    for (const spot of spots) {
      const t = calm && times[spot.i] < Infinity ? FALL : now - times[spot.i];
      if (!(t > 0)) continue;
      // 화면 밖에 있는 의자는 건너뜁니다.
      const mid = project([spot.x, 0.6, spot.z], cam);
      const reach = cam.focal / spot.r;
      if (!mid || mid[0] < -reach || mid[0] > W + reach || mid[1] < -2 * reach || mid[1] > H + 2 * reach) continue;
      const k = clamp(t / FALL, 0, 1);
      // 1.4m 위에서 떨어져 한 번 살짝 튑니다.
      const lift = k < 0.72 ? 1.4 * (1 - (k / 0.72) ** 2) : 0.09 * Math.sin(((k - 0.72) / 0.28) * Math.PI);
      const faces = chairFaces(spot, cam, lift);
      if (!faces) continue;
      ctx.globalAlpha = clamp(t / 90, 0, 1);
      const line = clamp((cam.focal * 0.012) / spot.r, 0.8, 5);
      for (const { ink, shapes } of faces) {
        for (const points of shapes) {
          trace(ctx, points);
          ctx.fillStyle = INKS[ink].fill;
          ctx.fill();
          if (INKS[ink].line) { ctx.strokeStyle = INKS[ink].line; ctx.lineWidth = line; ctx.stroke(); }
        }
      }
    }
    // 의자가 놓일 때마다 한 명 식대가 떠올랐다가 사라집니다.
    if (!calm && now < quietAt) {
      const { tag } = roomWords(pick, pick.count);
      const tagEvery = Math.ceil(drawnOf(pick) / 45);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const spot of spots) {
        const t = (now - times[spot.i] - FALL * 0.72) / TAG;
        if (!(t > 0) || t >= 1 || spot.i % tagEvery) continue;
        const at = project([spot.x, 1.2 + 0.3 * t, spot.z], cam);
        if (!at) continue;
        ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
        ctx.font = `400 ${clamp((cam.focal * 0.1) / spot.r, 15, 30)}px Jua`;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 6;
        ctx.strokeText(tag, ...at);
        ctx.fillStyle = '#B4304E';
        ctx.fillText(tag, ...at);
      }
      ctx.textAlign = 'start';
    }
    ctx.globalAlpha = 1;
  }

  // 그림에 다 그리지 못하는 수여도 숫자는 끝까지 셉니다.
  function countUp(now) {
    const { count } = pick;
    const all = drawnOf(pick);
    const done = calm ? all : times.filter((t) => now - t >= FALL * 0.72).length;
    const n = done >= all ? count : Math.round((done / all) * count);
    if (n === landed) return;
    landed = n;
    const words = roomWords(pick, n);
    head.textContent = words.head;
    sum.textContent = words.sum;
    if (n === count) {
      canvas.setAttribute('aria-label', words.alt);
      snap.disabled = false;
    }
  }

  // 아직 놓지 않은 의자를 차례로 떨어뜨립니다. 많을수록 빨리 놓아 3초 안팎에 끝냅니다.
  function place(now) {
    const waiting = times.slice(0, drawnOf(pick)).filter((t) => t === Infinity).length;
    const gap = Math.min(130, 2800 / Math.max(1, waiting));
    times = dropTimes(times, drawnOf(pick), now, { wait: 250, gap });
    quietAt = now + 250 + waiting * gap + FALL + TAG;
    due = false;
  }

  function frame(now) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const [W, H] = [box.clientWidth, box.clientHeight];
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    look(now);
    if (mode) {
      if (due) place(now);
      paint(ctx, W, H, now);
      countUp(now);
    }
    raf = requestAnimationFrame(frame);
  }

  /** 고른 경우만큼 의자를 놓습니다. fresh면 다 치우고 처음부터 놓습니다. */
  function choose(next, fresh = false) {
    pick = next;
    picks.forEach((btn, i) => btn.setAttribute('aria-pressed', String(choices[i] === pick)));
    if (fresh) times.fill(Infinity);
    due = true;
    landed = -1;
    snap.disabled = true;
    canvas.setAttribute('aria-label', '방에 의자를 하나씩 놓는 중입니다.');
    if (!fresh) return;
    const words = roomWords(pick, 0);
    head.textContent = words.head;
    sum.textContent = words.sum;
  }

  /* ----- 카메라 ----- */

  function cameraOff() {
    for (const t of stream?.getTracks() ?? []) t.stop();
    stream = null;
  }

  async function start() {
    choose(pick, true);
    raf = requestAnimationFrame(frame);
    if (!handheld) {
      mode = 'drawn';
      guide(WORDS.desk);
      return;
    }
    tell(WORDS.ask);
    try {
      // 허락을 묻는 창이 겹쳐 뜨지 않게 기울기를 물은 다음에 카메라를 묻습니다.
      await Promise.race([tilt, new Promise((go) => { setTimeout(go, TILT_WAIT); })]);
      if (!box.open) return;
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!box.open) { for (const t of got.getTracks()) t.stop(); return; }
      stream = got;
      video.srcObject = stream;
      await video.play();
      mode = 'camera';
      box.classList.add('live');
      guide(gyro ? WORDS.camera : WORDS.drag);
      // 센서 값이 조금 늦게 들어오는 기기가 있어 한 번 더 봅니다.
      setTimeout(() => { if (gyro) guide(WORDS.camera); }, 900);
    } catch {
      cameraOff();
      if (!box.open) return;
      mode = 'drawn';
      guide(inApp(navigator.userAgent) ? WORDS.noCameraInApp : WORDS.noCamera);
    }
  }

  /* ----- 사진 ----- */

  async function photo() {
    const [W, H] = [box.clientWidth, box.clientHeight];
    const k = 1080 / W;
    const shot = make('canvas', { width: 1080, height: Math.round(H * k) });
    const ctx = shot.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (mode === 'camera') {
      const c = cover(W, H);
      ctx.drawImage(video, (W - c.vw * c.scale) / 2, (H - c.vh * c.scale) / 2, c.vw * c.scale, c.vh * c.scale);
    }
    paint(ctx, W, H, Infinity);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const top = shot.height - 190;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(40, top, 1000, 150, 48);
    else ctx.rect(40, top, 1000, 150);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#45262E';
    ctx.font = '400 58px Jua';
    ctx.fillText(head.textContent, 86, top + 56);
    ctx.font = '700 28px NSRound';
    ctx.fillText(site, 86, top + 112);
    ctx.fillStyle = '#B4304E';
    ctx.textAlign = 'right';
    ctx.font = '400 76px Jua';
    ctx.fillText(sum.textContent, 994, top + 78);
    return new Promise((done) => { shot.toBlob(done, 'image/jpeg', 0.9); });
  }

  snap.addEventListener('click', async () => {
    const blob = await photo();
    if (!blob) return;
    const file = new File([blob], `${roomWords(pick, pick.count).head.replaceAll(' ', '-')}.jpg`, { type: 'image/jpeg' });
    if (handheld && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    const a = make('a', { href: URL.createObjectURL(blob), download: file.name });
    box.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    tell('사진을 이 기기에 저장했습니다.');
  });
  again.addEventListener('click', () => choose(pick, true));
  close.addEventListener('click', () => box.close());
  // 다른 앱으로 넘어가면 카메라를 끄고 닫습니다. 카메라를 묻는 동안에는 그 창이 화면을 가릴 수 있어 그대로 둡니다.
  const onHide = () => { if (document.hidden && mode) box.close(); };
  document.addEventListener('visibilitychange', onHide);
  box.addEventListener('close', () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', onTilt);
    document.removeEventListener('visibilitychange', onHide);
    cameraOff();
    box.remove();
    back?.focus({ preventScroll: true });
  });
  start();
}
