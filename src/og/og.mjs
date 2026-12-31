// 페이지마다 공유용 그림(og:image, 1200×630 PNG)을 만듭니다.
// 왼쪽에 제목과 한 줄, 오른쪽에 그 페이지 예시 숫자로 그린 좌석 배치도를 둡니다. 홈은 빈 의자를 거실에 놓은 그림이고,
// 초대장은 의자 하나만 크게 그리고 사이트 이름과 출처를 적지 않습니다.

import { Resvg } from '@resvg/resvg-js';
import { livingSvg, seatPicture } from '../lib/room.mjs';
import { seatPlan, seatSvg, PALETTE } from '../lib/seatmap.mjs';

const W = 1200;
const H = 630;
const INK = '#45262E';
const INK2 = '#6F4A55';
const ROSE = '#B4304E';
const PAPER = '#FFF3F5';
const LINE = '#EFC6CE';

// 100px 기준 글자 폭(실제 글꼴로 재서 얻은 값에 여유를 조금 둠)
const WIDTHS = {
  display: { hangul: 0.86, digit: 0.58, lower: 0.46, upper: 0.58, space: 0.3, punct: 0.34, other: 0.7 },
  body: { hangul: 0.93, digit: 0.62, lower: 0.52, upper: 0.62, space: 0.32, punct: 0.4, other: 0.8 },
};

function charWidth(ch, kind) {
  const w = WIDTHS[kind];
  const c = ch.codePointAt(0);
  if (ch === ' ') return w.space;
  if (c >= 0xac00 && c <= 0xd7a3) return w.hangul;
  if (c >= 0x30 && c <= 0x39) return w.digit;
  if (c >= 0x61 && c <= 0x7a) return w.lower;
  if (c >= 0x41 && c <= 0x5a) return w.upper;
  if (/[.,:;!?'"“”‘’()\-·]/.test(ch)) return w.punct;
  return c > 0x2e80 ? 1 : w.other;
}

export const textWidth = (text, size, kind = 'display') => [...text].reduce((sum, ch) => sum + charWidth(ch, kind), 0) * size;

/** 낱말 단위로 줄을 나눕니다. 한 낱말이 한 줄보다 길면 글자 단위로 자릅니다. */
export function wrap(text, size, maxWidth, kind = 'display') {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, kind) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      let rest = word;
      while (textWidth(rest, size, kind) > maxWidth) {
        let cut = 1;
        const chars = [...rest];
        while (cut < chars.length && textWidth(chars.slice(0, cut + 1).join(''), size, kind) <= maxWidth) cut += 1;
        lines.push(chars.slice(0, cut).join(''));
        rest = chars.slice(cut).join('');
      }
      line = rest;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** 줄 수가 넘치지 않는 가장 큰 글자 크기를 고릅니다. */
export function fit(text, { sizes, maxWidth, maxLines, kind = 'display' }) {
  for (const size of sizes) {
    const lines = wrap(text, size, maxWidth, kind);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes.at(-1);
  const lines = wrap(text, size, maxWidth, kind).slice(0, maxLines);
  const last = [...lines[maxLines - 1]];
  while (last.length > 1 && textWidth(`${last.join('')}…`, size, kind) > maxWidth) last.pop();
  lines[maxLines - 1] = `${last.join('')}…`;
  return { size, lines };
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function mark(x, y, s) {
  const dots = Array.from({ length: 10 }, (_, k) => {
    const a = ((-90 + k * 36) * Math.PI) / 180;
    const cx = (x + s / 2 + Math.cos(a) * s * 0.36).toFixed(1);
    const cy = (y + s / 2 + Math.sin(a) * s * 0.36).toFixed(1);
    return k >= 7
      ? `<circle cx="${cx}" cy="${cy}" r="${(s * 0.068).toFixed(1)}" fill="#fff" stroke="${ROSE}" stroke-width="2" stroke-dasharray="3 2.4"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${(s * 0.08).toFixed(1)}" fill="${k % 2 ? PALETTE.groom : PALETTE.bride}"/>`;
  }).join('');
  return `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${(s * 0.21).toFixed(1)}" fill="#fff" stroke="${LINE}" stroke-width="2.4"/>${dots}`;
}

/**
 * @param {{title: string, line?: string, state?: object, picture?: 'living'|'seat'}} og picture를 적지 않으면 좌석 배치도
 * @returns {string} SVG 글
 */
export function ogSvg({ title, line = '', state, picture }) {
  const left = 76;
  const textMax = 560;
  const invite = picture === 'seat';
  // 제목과 한 줄이 들어갈 자리: 위 150px부터 372px 높이. 그 아래는 출처 줄 자리입니다.
  const AVAIL = 372;
  const GAP = 26;
  const heightOf = (tt, ll) => tt.lines.length * tt.size * 1.2 + (ll.lines.length ? GAP + ll.lines.length * ll.size * 1.4 : 0);
  const none = { size: 0, lines: [] };

  // 글자가 잘리지 않고 자리에 들어가는 가장 큰 크기를 고릅니다. 줄을 정해 준 제목은 충분히 큰 동안 그 줄대로 둡니다.
  let t = null;
  let l = none;
  const given = title.split('\n').length;
  const sizes = [84, 76, 68, 62, 56, 50, 46, 42];
  search:
  for (const [ts, most] of [...(given > 1 ? sizes.slice(0, 4).map((v) => [v, given]) : []), ...sizes.map((v) => [v, 3])]) {
    const tl = wrap(title, ts, textMax);
    if (tl.length > most) continue;
    for (const ls of line ? [36, 32, 29] : [0]) {
      const ll = line ? wrap(line, ls, textMax, 'body') : [];
      if (ll.length > 2) continue;
      const cand = [{ size: ts, lines: tl }, line ? { size: ls, lines: ll } : none];
      if (heightOf(...cand) <= AVAIL) {
        [t, l] = cand;
        break search;
      }
    }
  }
  if (!t) {
    // 아주 긴 제목: 가장 작은 크기에서 말줄임표로 자릅니다.
    t = fit(title, { sizes: [42], maxWidth: textMax, maxLines: 3 });
    l = line ? fit(line, { sizes: [29], maxWidth: textMax, maxLines: 2, kind: 'body' }) : none;
  }

  const titleLh = t.size * 1.2;
  const lineLh = l.size * 1.4;
  const blockH = heightOf(t, l);
  const top = 150 + Math.max(0, (AVAIL - blockH) / 2);

  const parts = [];
  parts.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  if (!invite) {
    parts.push(mark(left - 6, 50, 64));
    parts.push(`<text x="${left + 68}" y="96" font-family="Jua" font-size="40" fill="${INK}">빈 의자값</text>`);
  }

  t.lines.forEach((s, i) => {
    parts.push(`<text x="${left}" y="${(top + t.size * 0.86 + i * titleLh).toFixed(1)}" font-family="Jua" font-size="${t.size}" fill="${INK}">${esc(s)}</text>`);
  });
  const lineTop = top + t.lines.length * titleLh + GAP;
  l.lines.forEach((s, i) => {
    parts.push(`<text x="${left}" y="${(lineTop + l.size * 0.86 + i * lineLh).toFixed(1)}" font-family="NanumSquareRound" font-weight="800" font-size="${l.size}" fill="${ROSE}">${esc(s)}</text>`);
  });
  if (!invite) parts.push(`<text x="${left}" y="572" font-family="NanumSquareRound" font-weight="800" font-size="26" fill="${INK2}">출처: GenRank.com, 한국소비자원 참가격</text>`);

  // 오른쪽: 좌석 배치도 한 장, 또는 빈 의자를 놓은 거실
  const living = picture === 'living';
  const sheet = living ? { x: 640, y: 60, w: 500, h: 510 } : { x: 700, y: 60, w: 424, h: 510 };
  const frame = `x="${sheet.x}" y="${sheet.y}" width="${sheet.w}" height="${sheet.h}" rx="40"`;
  const place = (svg, box, fitting) => {
    const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    return `<clipPath id="sheet"><rect ${frame}/></clipPath><rect ${frame} fill="#fff"/><g clip-path="url(#sheet)"><svg x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid ${fitting}">${svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg></g><rect ${frame} fill="none" stroke="${LINE}" stroke-width="3"/>`;
  };
  if (invite) {
    parts.push(place(seatPicture({ W: 424, H: 510 }), sheet, 'slice'));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
  }
  const plan = seatPlan(state);
  const empty = plan.counts.empty;
  const map = living ? livingSvg(empty, { W: 360, H: 238 }) : seatSvg(plan);
  const box = living ? { ...sheet, h: sheet.h - 92 } : { x: sheet.x + 28, y: sheet.y + 26, w: sheet.w - 56, h: sheet.h - 118 };
  parts.push(place(map, box, living ? 'slice' : 'meet'));
  const caption = empty > 0 ? `빈 의자 ${empty}개` : '빈 의자 없음';
  const cw = textWidth(caption, 40) + 38;
  const cx = sheet.x + sheet.w / 2;
  parts.push(`<circle cx="${(cx - cw / 2 + 12).toFixed(1)}" cy="${sheet.y + sheet.h - 50}" r="11" fill="#fff" stroke="${ROSE}" stroke-width="3" stroke-dasharray="5 4"/>`);
  parts.push(`<text x="${(cx - cw / 2 + 38).toFixed(1)}" y="${sheet.y + sheet.h - 36}" font-family="Jua" font-size="40" fill="${ROSE}">${esc(caption)}</text>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

/**
 * @param {{title: string, line?: string, state?: object, picture?: 'living'|'seat'}} og picture를 적지 않으면 좌석 배치도
 * @param {{fontFiles: string[]}} opts  주아 TTF와 나눔스퀘어라운드 ExtraBold TTF 경로
 * @returns {Buffer} PNG
 */
export function renderOg(og, { fontFiles }) {
  const resvg = new Resvg(ogSvg(og), {
    font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Jua' },
    fitTo: { mode: 'width', value: W },
    background: PAPER,
  });
  return resvg.render().asPng();
}
