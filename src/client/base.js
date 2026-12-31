// 브라우저 코드가 함께 쓰는 작은 도구: 요소 찾기, 숫자 모양, 이 기기에만 남기는 저장소.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const out = (name, root = document) => $(`[data-out="${name}"]`, root);
export const config = JSON.parse($('#ec-config')?.textContent || '{}');
export const comma = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const digits = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

export function todayYmd() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

// 저장할 수 없는 브라우저(사생활 보호 모드 등)에서는 이 창이 열려 있는 동안만 기억합니다.
const memory = new Map();
export const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// 저장된 값이 기대한 모양(묶음이면 묶음, 글자면 글자)일 때만 씁니다. 아니면 없는 것으로 봅니다.
const fits = (v, fallback) => (fallback === null || isRecord(fallback) ? isRecord(v) : typeof v === typeof fallback);
export const store = {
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

/** '우리 집에 놓아 보기' 화면을 엽니다. 카메라를 다루는 코드(room.js)는 이때 받습니다. linkOf는 같은 화면을 휴대폰에서 열 주소입니다. */
export function bindRoom(btn, choicesOf, linkOf) {
  const label = $('[data-label]', btn);
  const name = label.textContent;
  btn.addEventListener('click', async () => {
    // 아이폰은 누른 바로 그 순간에만 기울기 센서를 켜도 되는지 물을 수 있습니다. 답이 오면 room.js가 카메라를 묻습니다.
    const tilt = matchMedia('(pointer: coarse)').matches ? window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}) : undefined;
    btn.disabled = true;
    label.textContent = '의자를 옮기는 중';
    try {
      const { openRoom } = await import(`${config.base}${config.room}`);
      openRoom({ choices: choicesOf(), link: linkOf(), site: config.url.replace(/^https?:\/\//, ''), calm: calm(), tilt, back: btn });
      label.textContent = name;
    } catch {
      label.textContent = '불러오지 못했습니다. 다시 누르기';
    }
    btn.disabled = false;
  });
}
