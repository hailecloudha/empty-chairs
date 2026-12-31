// 빈 의자를 거실에 놓아 보는 그림(빌드·브라우저)과 카메라 화면(브라우저)이 함께 쓰는 계산입니다. DOM을 쓰지 않습니다.
// 길이는 미터입니다. 보는 사람의 발이 원점이고 x는 오른쪽, y는 위, z는 보는 사람의 뒤쪽이 +입니다(앞은 -z).

import { PALETTE } from './seatmap.mjs';

/* ---------- 의자 ----------
   등받이가 둥근 예식장 의자. 앉는 쪽(+z)이 보는 사람을 향합니다. 뒤에 있는 면부터 차례로 그립니다. */

const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2));
const box = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];

export const CHAIR = Object.freeze([
  { ink: 'shadow', at: [ring(32, (t) => [Math.cos(t) * 0.3, 0, Math.sin(t) * 0.27])] },
  { ink: 'leg', at: [box(-0.19, 0, -0.155, 0.45, -0.19), box(0.155, 0, 0.19, 0.45, -0.19), box(-0.13, 0.45, -0.1, 0.62, -0.2), box(0.1, 0.45, 0.13, 0.62, -0.2)] },
  { ink: 'white', at: [ring(32, (t) => [Math.cos(t) * 0.215, 0.81 + Math.sin(t) * 0.24, -0.215])] },
  { ink: 'pad', at: [ring(28, (t) => [Math.cos(t) * 0.15, 0.81 + Math.sin(t) * 0.17, -0.205])] },
  { ink: 'leg', at: [box(-0.215, 0, -0.175, 0.44, 0.19), box(0.175, 0, 0.215, 0.44, 0.19)] },
  { ink: 'white', at: [[[-0.2, 0.49, -0.2], [0.2, 0.49, -0.2], [0.235, 0.49, 0.1], [0.225, 0.49, 0.19], [0.15, 0.49, 0.225], [-0.15, 0.49, 0.225], [-0.225, 0.49, 0.19], [-0.235, 0.49, 0.1]]] },
  { ink: 'pad', at: [box(-0.225, 0.415, 0.225, 0.49, 0.21)] },
]);

/** 면마다 칠하는 색. 예식장 배치도의 빈 의자와 같은 흰 바탕, 붉은 테두리입니다. */
export const INKS = Object.freeze({
  shadow: { fill: 'rgba(69,38,46,.16)', line: '' },
  leg: { fill: PALETTE.emptyStroke, line: '' },
  white: { fill: '#FFFFFF', line: PALETTE.emptyStroke },
  pad: { fill: '#FBD9E0', line: PALETTE.emptyStroke },
});

/* ---------- 의자를 놓는 자리 ---------- */

/** 그림 속 거실. 가로 4.2m, 세로 5m에 가로 66cm, 앞뒤 80cm 간격으로 여섯 개씩 여섯 줄을 놓습니다. */
export const LIVING = Object.freeze({ width: 4.2, depth: 5, height: 2.4, cols: 6, rows: 6, dx: 0.66, dz: 0.8, front: 2.05 });
export const LIVING_FITS = LIVING.cols * LIVING.rows;

/** 거실에 놓을 자리. 먼 의자부터 돌려주므로 그대로 그리면 됩니다. 한 줄에 다 차지 않으면 뒷줄이 모자랍니다. */
export function inLiving(n) {
  const shown = Math.min(Math.max(0, Math.floor(n)), LIVING_FITS);
  const rows = Math.ceil(shown / LIVING.cols);
  const first = LIVING.front + 0.5 + ((LIVING.rows - rows) * LIVING.dz) / 2;
  const spots = [];
  for (let i = 0; i < shown; i += 1) {
    const row = Math.floor(i / LIVING.cols);
    const inRow = Math.min(LIVING.cols, shown - row * LIVING.cols);
    const col = i % LIVING.cols;
    spots.push({ x: (col - (inRow - 1) / 2) * LIVING.dx, z: -(first + row * LIVING.dz), turn: 0 });
  }
  return spots.reverse();
}

/** 카메라 화면에 한 번에 그리는 의자 수의 한도. */
export const AROUND_MAX = 160;

/**
 * 서 있는 사람을 둘러싸고 놓을 자리. 바로 앞부터 채우고 옆과 뒤로 돌아갑니다. 의자는 모두 가운데를 봅니다.
 * 가장 가까운 줄은 1.9m, 가장 먼 줄은 5.3m, 줄 사이는 85cm, 옆 의자와는 64cm입니다.
 */
export function aroundMe(n) {
  const spots = [];
  for (let k = 0; k < 5; k += 1) {
    const r = 1.9 + k * 0.85;
    const seats = Math.floor((Math.PI * 2 * r) / 0.64);
    const step = (Math.PI * 2) / seats;
    for (let i = 0; i < seats; i += 1) {
      const half = k % 2 ? 0.5 : 0;
      const turn = ((i + half) * step + Math.PI) % (Math.PI * 2) - Math.PI;
      spots.push({ x: Math.sin(turn) * r, z: -Math.cos(turn) * r, turn, r, order: r + Math.abs(turn) * 1.6 });
    }
  }
  return spots.sort((a, b) => a.order - b.order || a.turn - b.turn).slice(0, Math.min(Math.max(0, Math.floor(n)), AROUND_MAX));
}

/* ---------- 보는 방향 ---------- */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/** 고개를 오른쪽으로 yaw, 위로 pitch만큼(라디안) 돌린 방향. right·up·front는 길이 1인 화살표입니다. */
export function facing(yaw, pitch) {
  const front = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  return { right, up: cross(right, front), front };
}

/**
 * 휴대폰 기울기 센서 값(도)에서 뒤쪽 카메라가 보는 방향을 구합니다.
 * 센서의 동·북·위를 이 파일의 오른쪽·앞·위로 바꿉니다. 처음 보던 쪽을 앞으로 삼는 일은 turned()가 합니다.
 * 계산은 W3C Device Orientation 문서의 회전 순서(Z-X'-Y'')를 따릅니다.
 */
export function deviceFacing(alpha, beta, gamma, screenAngle = 0) {
  const d = Math.PI / 180;
  const [a, b, g, s] = [alpha * d, beta * d, gamma * d, screenAngle * d];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  // 기기 좌표의 x, y, z축이 동·북·위 좌표에서 가리키는 쪽
  const X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
  const Y = [-sa * cb, ca * cb, sb];
  const Z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
  const mix = (p, q) => [0, 1, 2].map((i) => X[i] * p + Y[i] * q);
  const world = ([e, n, u]) => [e, u, -n];
  return { right: world(mix(Math.cos(s), -Math.sin(s))), up: world(mix(Math.sin(s), Math.cos(s))), front: world(Z.map((v) => -v)) };
}

/** 지금 보는 쪽이 앞(-z)에서 오른쪽으로 몇 라디안 돌아가 있는지. 바닥이나 천장을 보고 있으면 화면 위쪽으로 정합니다. */
export function headingOf({ front, up }) {
  const flat = Math.hypot(front[0], front[2]);
  const v = flat > 0.25 ? front : up.map((x) => x * (front[1] < 0 ? 1 : -1));
  return Math.atan2(v[0], -v[2]);
}

/** 방향 전체를 세로축으로 돌려, heading 쪽을 앞으로 삼습니다. */
export function turned(view, heading) {
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const spin = ([x, y, z]) => [x * c + z * s, y, z * c - x * s];
  return { right: spin(view.right), up: spin(view.up), front: spin(view.front) };
}

/** 손떨림을 줄이려고 앞의 방향과 섞습니다. t가 1이면 새 방향 그대로입니다. */
export function blended(from, to, t) {
  const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * t);
  const front = unit(mix(from.front, to.front));
  const right = unit(cross(front, mix(from.up, to.up)));
  return { right, up: cross(right, front), front };
}

/**
 * 한 점이 화면 어디에 오는지. 카메라보다 뒤이거나 너무 가까우면 null입니다.
 * @param {number[]} p
 * @param {{right:number[], up:number[], front:number[], eye:number, focal:number, cx:number, cy:number}} cam
 */
export function project([x, y, z], cam) {
  const h = y - cam.eye;
  const depth = x * cam.front[0] + h * cam.front[1] + z * cam.front[2];
  if (depth < 0.2) return null;
  const k = cam.focal / depth;
  return [
    cam.cx + (x * cam.right[0] + h * cam.right[1] + z * cam.right[2]) * k,
    cam.cy - (x * cam.up[0] + h * cam.up[1] + z * cam.up[2]) * k,
  ];
}

/** 카메라 뒤로 넘어가는 벽과 바닥을 화면 앞쪽만 남겨 자른 뒤 화면 좌표로 바꿉니다. 모두 뒤에 있으면 null입니다. */
export function projectFace(points, cam) {
  const depth = ([x, y, z]) => x * cam.front[0] + (y - cam.eye) * cam.front[1] + z * cam.front[2] - 0.21;
  const out = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const [da, db] = [depth(a), depth(b)];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) out.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db)));
  });
  return out.length < 3 ? null : out.map((q) => project(q, cam));
}

/**
 * 의자 하나를 화면 좌표의 면으로 바꿉니다. lift는 바닥에서 떠 있는 높이입니다(그림자는 바닥에 남습니다).
 * @returns {{ink:string, shapes:number[][][]}[]|null} 화면에 걸치지 않으면 null
 */
export function chairFaces(spot, cam, lift = 0) {
  const [c, s] = [Math.cos(spot.turn), Math.sin(spot.turn)];
  const out = [];
  for (const face of CHAIR) {
    const shapes = [];
    for (const shape of face.at) {
      const points = [];
      for (const [x, y, z] of shape) {
        const q = project([spot.x + x * c - z * s, face.ink === 'shadow' ? 0 : y + lift, spot.z + x * s + z * c], cam);
        if (!q) return null;
        points.push(q);
      }
      shapes.push(points);
    }
    out.push({ ink: face.ink, shapes });
  }
  return out;
}

/* ---------- 거실 그림(SVG) ---------- */

const r1 = (n) => Math.round(n * 10) / 10;
const pathOf = (shapes) => shapes.map((pts) => `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`).join('');

const ROOM = Object.freeze({ wall: '#FBE3E8', side: '#F6D3DB', ceiling: '#FFF7F8', floor: '#CBE0D6', rug: '#E4F0EA', trim: '#FFFFFF', dark: '#45262E', wood: '#E0A9B5', sky: '#FFFFFF', leaf: PALETTE.groom });

// 벽에 건 그림: 신랑 쪽과 신부 쪽 색의 반지 두 개. 숫자는 미터이고, at은 그림 가운데에서 옆으로 떨어진 거리입니다.
const RINGS = Object.freeze([{ at: -0.095, color: PALETTE.groom }, { at: 0.095, color: PALETTE.bride }]);
const RING = Object.freeze({ outer: 0.17, inner: 0.125 });

/** 가운데가 빈 고리 하나를 이어진 점으로. 바깥을 한 바퀴 돌고, 안쪽을 거꾸로 돌아옵니다. */
function band([x, y, z]) {
  const [outer, inner] = [RING.outer, RING.inner].map((r) => ring(32, (t) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]));
  return [...outer, outer[0], inner[0], ...inner.reverse()];
}

/** 거실 그림의 카메라. 문간에 서서 살짝 내려다봅니다. */
export function livingCamera(W) {
  return { ...facing(0, -0.24), eye: 1.7, focal: W * 0.64, cx: W / 2, cy: W * 0.295 };
}

function livingWalls(cam, W, H) {
  const { width, depth, height, front } = LIVING;
  const [L, R, near, far] = [-width / 2, width / 2, -0.75, -(front + depth)];
  const p = (...pts) => pathOf([pts.map((q) => project(q, cam))]);
  const flat = (x0, y0, x1, y1, z = far) => p([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
  const fill = (d, color, extra = '') => `<path d="${d}" fill="${color}"${extra}/>`;
  const line = ` stroke="${ROOM.dark}" stroke-width="1.4" stroke-linejoin="round"`;
  const rug = ring(48, (t) => project([Math.cos(t) * 1.75, 0, -(front + depth / 2) + Math.sin(t) * 1.7], cam));
  return [
    `<rect width="${W}" height="${H}" fill="${ROOM.floor}"/>`,
    fill(p([L, height, near], [R, height, near], [R, height, far], [L, height, far]), ROOM.ceiling),
    fill(p([L, 0, near], [L, height, near], [L, height, far], [L, 0, far]), ROOM.side),
    fill(p([R, 0, near], [R, height, near], [R, height, far], [R, 0, far]), ROOM.side),
    fill(flat(L, 0, R, height), ROOM.wall),
    fill(flat(L, 0, R, 0.1), ROOM.trim),
    // 창문
    fill(flat(-1.75, 0.95, -0.55, 2.05), ROOM.trim, line),
    fill(flat(-1.68, 1.02, -1.18, 1.98) + flat(-1.12, 1.02, -0.62, 1.98), '#DDEEE7'),
    // 액자
    fill(flat(0.05, 1.3, 0.75, 1.95), ROOM.trim, line),
    ...RINGS.map(({ at, color }) => {
      const [x, y] = project([0.4 + at, 1.62, far], cam);
      const size = cam.focal / (front + depth);
      return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1((size * (RING.outer + RING.inner)) / 2)}" fill="none" stroke="${color}" stroke-width="${r1(size * (RING.outer - RING.inner))}"/>`;
    }),
    // 낮은 장과 화분
    fill(flat(-0.6, 0, 1.15, 0.42, far + 0.35), ROOM.wood, line),
    fill(flat(0.27, 0.04, 0.29, 0.38, far + 0.35), ROOM.dark),
    fill(flat(1.52, 0, 1.86, 0.36, far + 0.3), ROOM.trim, line),
    ...[[-0.16, 0.62], [0.16, 0.66], [0, 0.86]].map(([dx, y]) => {
      const [x, cy] = project([1.69 + dx, y, far + 0.3], cam);
      return `<ellipse cx="${r1(x)}" cy="${r1(cy)}" rx="${r1((cam.focal / 6.75) * 0.13)}" ry="${r1((cam.focal / 6.75) * 0.26)}" fill="${ROOM.leaf}"${line}/>`;
    }),
    fill(pathOf([rug]), ROOM.rug),
  ].join('');
}

/** 의자 하나를 SVG 글로. 둥근 면은 타원으로, 다리는 선으로 바꿔 글을 짧게 만듭니다. */
export function chairSvg(spot, cam) {
  const faces = chairFaces(spot, cam);
  if (!faces) return '';
  const mid = (p, q) => `${r1((p[0] + q[0]) / 2)} ${r1((p[1] + q[1]) / 2)}`;
  return faces.map(({ ink, shapes }) => {
    if (ink === 'leg') return `<path d="${shapes.map(([a, b, c, d]) => `M${mid(a, b)}L${mid(c, d)}`).join('')}" stroke-width="${r1(Math.abs(shapes[0][1][0] - shapes[0][0][0]))}"/>`;
    const fill = INKS[ink].fill;
    if (shapes[0].length < 12) return `<path d="${pathOf(shapes)}" fill="${fill}"/>`;
    const [xs, ys] = [0, 1].map((i) => shapes[0].map((q) => q[i]));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return `<ellipse cx="${r1((x0 + x1) / 2)}" cy="${r1((y0 + y1) / 2)}" rx="${r1((x1 - x0) / 2)}" ry="${r1((y1 - y0) / 2)}" fill="${fill}"${INKS[ink].line ? '' : ' stroke="none"'}/>`;
  }).join('');
}

/**
 * 거실에 빈 의자를 놓은 그림. 색을 속성으로 직접 넣어 CSS 없이도(공유 그림에서도) 같은 모습입니다.
 * @param {number} n 빈 의자 수. 거실에 들어가는 만큼만 그립니다.
 */
export function livingSvg(n, { W = 360, H = 222 } = {}) {
  const cam = livingCamera(W);
  const chairs = inLiving(n).map((spot) => `<g class="rc" stroke-width="${r1((cam.focal * 0.022) / -spot.z)}">${chairSvg(spot, cam)}</g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${livingWords(n).alt}">${livingWalls(cam, W, H)}<g fill="none" stroke="${PALETTE.emptyStroke}" stroke-linejoin="round">${chairs}</g></svg>`;
}

/**
 * 초대장에 그리는 의자. 등받이에 걸린 종이에 빈 의자면 '비어 있어요', 앉기로 했으면 '내 자리'라고 적혀 있습니다.
 * @param {{n?: number, taken?: boolean, side?: 'g'|'b', W?: number, H?: number}} opts n은 의자 수(1~4), side는 어느 쪽 손님인지
 */
export function seatPicture({ n = 1, taken = false, side = 'b', W = 360, H = 270 } = {}) {
  const span = (n - 1) * LIVING.dx + 0.6;
  const focal = Math.min(W * 2.4, H * 1.95);
  // 의자가 여럿이면 뒤로 물러나 모두 담습니다.
  const away = Math.max(2.75, (focal * span) / (W * 0.92));
  const cam = { ...facing(0, -0.16), eye: 1.12, focal, cx: W / 2, cy: H * 0.42 };
  const far = -(away + 1.5);
  const [, floorY] = project([0, 0, far], cam);
  const [, trimY] = project([0, 0.1, far], cam);
  const rug = ring(48, (t) => project([Math.cos(t) * (span / 2 + 0.36), 0, -away + Math.sin(t) * 0.42], cam));
  const size = cam.focal / away;
  // 의자가 여럿이면 작게 그려지므로 짧은 말을 크게 적습니다.
  const many = n > 1;
  const words = taken ? (many ? '우리 자리' : '내 자리') : many ? '빈 자리' : '비어 있어요';
  const font = taken ? 0.084 : many ? 0.105 : 0.066;
  const chairs = Array.from({ length: n }, (_, i) => {
    const spot = { x: (i - (n - 1) / 2) * LIVING.dx, z: -away, turn: 0 };
    const [x, y] = project([spot.x, 0.8, -away - 0.2], cam);
    const [w, h] = [size * (many ? 0.42 : 0.36), size * 0.15];
    const seat = chairSvg(spot, cam);
    const paper = `<g stroke="${PALETTE.emptyStroke}" stroke-width="${r1(size * 0.008)}"><rect x="${r1(x - w / 2)}" y="${r1(y - h / 2)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(size * 0.03)}" fill="#FFFFFF"/><text x="${r1(x)}" y="${r1(y + size * font * 0.36)}" text-anchor="middle" font-family="Jua" font-size="${r1(size * font)}" fill="${PALETTE.emptyStroke}" stroke="none">${words}</text></g>`;
    return `<g class="rc" stroke-width="${r1(size * 0.014)}">${taken ? seat.replaceAll(INKS.pad.fill, side === 'g' ? PALETTE.groom : PALETTE.bride) : seat}${paper}</g>`;
  }).join('');
  const alt = taken ? `방석에 색이 들어간 의자 ${n}개. ‘${words}’라고 적혀 있습니다.` : `빈 의자 ${n}개. ‘${words}’라고 적힌 종이가 걸려 있습니다.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${alt}"><rect width="${W}" height="${H}" fill="${ROOM.wall}"/><rect y="${r1(trimY)}" width="${W}" height="${r1(floorY - trimY)}" fill="${ROOM.trim}"/><rect y="${r1(floorY)}" width="${W}" height="${r1(H - floorY)}" fill="${ROOM.floor}"/><path d="${pathOf([rug])}" fill="${ROOM.rug}"/><g fill="none" stroke="${PALETTE.emptyStroke}" stroke-linejoin="round">${chairs}</g></svg>`;
}

/** 거실 그림 아래에 적을 말. */
export function livingWords(n) {
  const size = `가로 ${LIVING.width}m, 세로 ${LIVING.depth}m 거실`;
  if (n <= 0) return { alt: `${size} 그림. 빈 의자가 없습니다.`, text: '빈 의자가 없어 거실이 그대로입니다.' };
  if (n <= LIVING_FITS) return { alt: `${size}에 빈 의자 ${n}개를 놓은 그림`, text: `${size}에 빈 의자 ${n}개를 놓은 그림입니다. 이 거실에는 ${LIVING_FITS}개까지 들어갑니다.` };
  return { alt: `${size}이 빈 의자 ${LIVING_FITS}개로 꽉 찬 그림. ${n - LIVING_FITS}개는 들어가지 못했습니다.`, text: `${size}에는 ${LIVING_FITS}개까지 들어갑니다. 나머지 ${n - LIVING_FITS}개는 들어가지 못했습니다.` };
}

/** 카메라 없이 둘러보는 그림 방의 벽, 바닥, 천장, 창문. 사람이 가운데 서 있고 벽은 half미터 떨어져 있습니다. */
export function drawnRoom(half) {
  const H = LIVING.height + 0.2;
  const h = half;
  const wall = (y0, y1, a, b) => [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]];
  const back = (x0, y0, x1, y1) => wall(y0, y1, [x0, -h + 0.01], [x1, -h + 0.01]);
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  return [
    { fill: ROOM.floor, at: corners.map(([x, z]) => [x, 0, z]) },
    { fill: ROOM.ceiling, at: corners.map(([x, z]) => [x, H, z]) },
    ...corners.map((a, i) => ({ fill: i % 2 ? ROOM.side : ROOM.wall, at: wall(0, H, a, corners[(i + 1) % 4]) })),
    ...corners.map((a, i) => ({ fill: ROOM.trim, at: wall(0, 0.1, a, corners[(i + 1) % 4]) })),
    { fill: ROOM.trim, line: ROOM.dark, at: back(-1.5, 0.95, 0.1, 2.1) },
    { fill: '#DDEEE7', at: back(-1.42, 1.03, -0.74, 2.02) },
    { fill: '#DDEEE7', at: back(-0.66, 1.03, 0.02, 2.02) },
    { fill: ROOM.trim, line: ROOM.dark, at: back(0.75, 1.3, 1.5, 2) },
    ...RINGS.map(({ at, color }) => ({ fill: color, at: band([1.125 + at, 1.65, -h + 0.02]) })),
    { fill: ROOM.wood, line: ROOM.dark, at: wall(0, 2.05, [h - 0.01, 0.4], [h - 0.01, 1.35]) },
    { fill: ROOM.wood, line: ROOM.dark, at: wall(0, 0.5, [-h + 0.02, 1.2], [-h + 0.02, -0.8]) },
  ];
}

/**
 * 의자마다 떨어지기 시작하는 시각. 이미 놓인 의자의 시각은 그대로 두고, 더 놓을 의자만 wait 뒤부터 gap마다 하나씩
 * 떨어뜨립니다. count보다 뒤에 있는 의자는 Infinity라 그리지 않습니다.
 */
export function dropTimes(times, count, now, { wait, gap }) {
  let k = 0;
  return times.map((t, i) => {
    if (i >= count) return Infinity;
    if (t < Infinity) return t;
    k += 1;
    return now + wait + (k - 1) * gap;
  });
}
