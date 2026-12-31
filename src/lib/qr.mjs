// 주소를 QR 코드로 바꿉니다. 컴퓨터에서 보던 화면을 같은 숫자 그대로 휴대폰에서 열 때 씁니다.
// 숫자가 사람마다 달라 브라우저에서 만들고, 주소는 어디로도 보내지 않습니다.
// 바이트 방식, 오류 정정 L, 1~6판만 다룹니다(134바이트까지). 더 길면 null입니다.

// 판마다 [자료 코드워드, 묶음 수, 묶음마다 오류 정정 코드워드]
const VERSIONS = [[19, 1, 7], [34, 1, 10], [55, 1, 15], [80, 1, 20], [108, 1, 26], [136, 2, 18]];
const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

/* ---------- 오류 정정 ---------- */

const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x > 255) x ^= 0x11d;
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** 자료 코드워드에 붙일 오류 정정 코드워드(리드·솔로몬 나머지). */
export function errorWords(data, count) {
  let by = [1];
  for (let i = 0; i < count; i += 1) {
    const next = [...by, 0];
    by.forEach((c, k) => { next[k + 1] ^= times(c, EXP[i]); });
    by = next;
  }
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const lead = rest[i];
    by.forEach((c, k) => { rest[i + k] ^= times(c, lead); });
  }
  return rest.slice(data.length);
}

/* ---------- 글을 코드워드로 ---------- */

function wordsOf(bytes, [room, blocks, extra]) {
  const bits = [0, 1, 0, 0];
  const push = (value, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((value >> i) & 1); };
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  while (bits.length < room * 8 && (bits.length % 8 || bits.length < 12 + bytes.length * 8 + 4)) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((v, b) => v * 2 + b, 0));
  for (let i = 0; data.length < room; i += 1) data.push(i % 2 ? 0x11 : 0xec);
  const size = room / blocks;
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size));
  const weave = (lists) => lists[0].flatMap((_, i) => lists.map((l) => l[i]));
  return [...weave(parts), ...weave(parts.map((p) => errorWords(p, extra)))];
}

/* ---------- 칸 채우기 ---------- */

/** 자리를 찾는 네모, 눈금, 맞춤 네모. 자료가 들어갈 칸은 null로 둡니다. */
function frameOf(version) {
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (x, y, v) => { if (grid[y]?.[x] !== undefined) grid[y][x] = Number(v); };
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) {
      const far = Math.max(Math.abs(x), Math.abs(y));
      set(cx + x, cy + y, far !== 2 && far !== 4);
    }
  }
  if (version > 1) {
    for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) set(size - 7 + x, size - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  for (let i = 8; i < size - 8; i += 1) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  return grid;
}

/** 무늬 번호와 오류 정정 단계를 적는 자리. 두 군데에 똑같이 적습니다. */
function markMask(grid, mask) {
  const size = grid.length;
  const data = 0b01000 | mask;
  let rest = data << 10;
  for (let i = 14; i >= 10; i -= 1) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
  const bits = ((data << 10) | rest) ^ 0x5412;
  for (let i = 0; i < 15; i += 1) {
    const v = (bits >> i) & 1;
    // 왼쪽 위 네모 둘레
    if (i < 6) grid[i][8] = v;
    else if (i < 8) grid[i + 1][8] = v;
    else if (i === 8) grid[8][7] = v;
    else grid[8][14 - i] = v;
    // 오른쪽 위와 왼쪽 아래
    if (i < 8) grid[8][size - 1 - i] = v;
    else grid[size - 15 + i][8] = v;
  }
  grid[size - 8][8] = 1;
}

/** 읽기 어려운 모양(긴 줄, 큰 덩어리, 찾는 네모와 닮은 줄, 치우친 비율)이 많을수록 큰 수. */
function penalty(grid) {
  const size = grid.length;
  let sum = 0;
  for (const lines of [grid, grid.map((_, x) => grid.map((row) => row[x]))]) {
    for (const line of lines) {
      const text = line.join('');
      for (const run of text.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
      for (let i = 0; i + 11 <= size; i += 1) if (['10111010000', '00001011101'].includes(text.slice(i, i + 11))) sum += 40;
    }
  }
  for (let y = 1; y < size; y += 1) for (let x = 1; x < size; x += 1) {
    const v = grid[y][x];
    if (v === grid[y - 1][x] && v === grid[y][x - 1] && v === grid[y - 1][x - 1]) sum += 3;
  }
  const dark = grid.flat().filter(Boolean).length / (size * size);
  return sum + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}

/**
 * QR 코드의 칸(1이 검은 칸). 담지 못할 만큼 길면 null입니다.
 * @param {string} text
 * @param {number} [mask] 씌울 무늬(0~7). 정하지 않으면 가장 읽기 쉬운 것을 고릅니다.
 */
export function qrModules(text, mask) {
  const bytes = [...new TextEncoder().encode(text)];
  const at = VERSIONS.findIndex(([room]) => bytes.length <= room - 2);
  if (at < 0) return null;
  const words = wordsOf(bytes, VERSIONS[at]);
  const frame = frameOf(at + 1);
  markMask(frame, 0);
  const size = frame.length;
  const draw = (m) => {
    const grid = frame.map((row) => [...row]);
    let i = 0;
    // 오른쪽 아래에서 두 줄씩 위아래로 오가며 채웁니다. 눈금이 있는 여섯째 줄은 건너뜁니다.
    for (let right = size - 1, up = true; right > 0; right -= right === 8 ? 3 : 2, up = !up) {
      for (let k = 0; k < size; k += 1) {
        const y = up ? size - 1 - k : k;
        for (const x of [right, right - 1]) {
          if (frame[y][x] !== null) continue;
          const bit = ((words[i >> 3] ?? 0) >> (7 - (i & 7))) & 1;
          grid[y][x] = MASKS[m](x, y) === 0 ? bit ^ 1 : bit;
          i += 1;
        }
      }
    }
    markMask(grid, m);
    return grid;
  };
  if (mask !== undefined) return draw(mask);
  return MASKS.map((_, m) => draw(m)).reduce((best, grid) => (penalty(grid) < penalty(best) ? grid : best));
}

/** QR 코드 그림. 둘레에 네 칸을 비워 둡니다. 담지 못하면 빈 글자입니다. */
export function qrSvg(text) {
  const grid = qrModules(text);
  if (!grid) return '';
  const size = grid.length + 8;
  const path = grid.map((row, y) => [...row.join('').matchAll(/1+/g)].map((run) => `M${run.index + 4} ${y + 4}h${run[0].length}v1h-${run[0].length}z`).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="이 화면을 휴대폰에서 여는 QR 코드" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#45262E"/></svg>`;
}
