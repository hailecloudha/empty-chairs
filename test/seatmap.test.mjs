import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chairStack, seatPlan, seatSvg, seatLayout } from '../src/lib/seatmap.mjs';

const count = (seats, s) => seats.filter((x) => x === s).length;
const base = { bride: 80, groom: 70, guarantee: 200, mealPrice: 60000 };

test('보증인원만큼 의자를 놓고 양쪽에 하객을 앞에서부터 앉힌다', () => {
  const p = seatPlan(base);
  assert.equal(p.unit, 1);
  assert.equal(p.left.seats.length, 100);
  assert.equal(p.right.seats.length, 100);
  assert.deepEqual(p.left.seats.slice(0, 70), Array(70).fill('g'));
  assert.equal(count(p.left.seats, 'e'), 30);
  assert.equal(count(p.right.seats, 'b'), 80);
  assert.equal(count(p.right.seats, 'e'), 20);
  assert.deepEqual(p.counts, { groom: 70, bride: 80, empty: 50 });
});

test('합쳐 세면 넘치는 쪽 하객이 건너편 빈 의자를 채운다', () => {
  const p = seatPlan({ ...base, bride: 130, groom: 70 });
  assert.equal(count(p.left.seats, 'g'), 70);
  assert.equal(count(p.left.seats, 'b'), 30);
  assert.equal(count(p.right.seats, 'b'), 100);
  assert.equal(p.counts.empty, 0);
});

test('따로 세면 넘치는 쪽은 의자를 더 놓고 모자란 쪽 빈 의자는 그대로 남는다', () => {
  const p = seatPlan({ ...base, bride: 130, groom: 70, split: true });
  assert.equal(p.left.seats.length, 100);
  assert.equal(count(p.left.seats, 'e'), 30);
  assert.equal(p.right.seats.length, 130);
  assert.equal(count(p.right.seats, 'b'), 130);
  assert.equal(p.counts.empty, 30);
});

test('하객이 보증인원을 넘으면 온 사람만큼 의자를 놓는다', () => {
  const p = seatPlan({ ...base, bride: 120, groom: 110 });
  assert.equal(p.left.seats.length + p.right.seats.length, 230);
  assert.equal(p.counts.empty, 0);
  assert.equal(count(p.left.seats, 'g') + count(p.right.seats, 'g'), 110);
  assert.equal(count(p.left.seats, 'b') + count(p.right.seats, 'b'), 120);
});

test('사람이 많으면 의자 하나가 여러 명을 뜻하게 줄여 그린다', () => {
  const p = seatPlan({ bride: 300, groom: 300, guarantee: 1000, mealPrice: 60000 });
  assert.ok(p.unit > 1);
  const chairs = p.left.seats.length + p.right.seats.length;
  assert.ok(chairs <= 320, `의자 ${chairs}개`);
  assert.equal(p.counts.empty, 400, '글에 쓰는 숫자는 줄이지 않는다');
  const drawnEmpty = count(p.left.seats, 'e') + count(p.right.seats, 'e');
  assert.ok(Math.abs(drawnEmpty * p.unit - 400) <= p.unit * 2);
});

test('아무도 없고 보증인원도 0이면 빈 배치도를 준다', () => {
  const p = seatPlan({ bride: 0, groom: 0, guarantee: 0, mealPrice: 0 });
  assert.equal(p.left.seats.length + p.right.seats.length, 0);
  const svg = seatSvg(p);
  assert.match(svg, /^<svg /);
  assert.match(svg, /<\/svg>$/);
});

test('그림에 빈 의자 수만큼 빈 의자 표시가 들어간다', () => {
  const svg = seatSvg(seatPlan(base));
  assert.equal((svg.match(/class="ch e"/g) ?? []).length, 50);
  assert.equal((svg.match(/class="ch g"/g) ?? []).length, 70);
  assert.equal((svg.match(/class="ch b"/g) ?? []).length, 80);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="[^"]*빈 의자 50개[^"]*"/);
  assert.ok(!svg.includes('NaN'));
});

test('보증인원이 많아도 좌석 그림이 세로로 길어지지 않아 휴대폰 한 화면에 들어온다', () => {
  for (const guarantee of [50, 100, 200, 240, 250, 300, 420, 600, 1000]) {
    const { W, H } = seatLayout(seatPlan({ ...base, bride: 10, groom: 10, guarantee }));
    assert.ok(H / W <= 1.2, `${guarantee}명: 가로 ${W}, 세로 ${H}`);
  }
});

test('하객 수와 보증인원을 의자 쌓기로 그리면 한 줄은 열 명이고 빈 의자가 위에 모인다', () => {
  const rows = (svg, kind) => [...(new RegExp(`<path class="${kind}" d="([^"]*)"`).exec(svg)?.[1] ?? '').matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)/g)]
    .map((m) => ({ y: Number(m[2]), n: Math.round((Number(m[3]) - 0.1) / 14) + 1 }));
  const count = (list) => list.reduce((n, r) => n + r.n, 0);
  const svg = chairStack(183, 250);
  const [full, left] = [rows(svg, 'full'), rows(svg, 'left')];
  assert.equal(count(full), 183);
  assert.equal(count(left), 67);
  assert.ok(Math.max(...left.map((r) => r.y)) <= Math.min(...full.map((r) => r.y)), '빈 의자는 앉은 의자보다 위에 있다');
  assert.match(svg, /viewBox="0 0 140 350"/);
  assert.match(svg, /aria-label="의자 250개 가운데 183개에 하객이 앉고 67개가 비어 있는 그림"/);
  const over = chairStack(300, 200);
  assert.equal(count(rows(over, 'full')), 200);
  assert.equal(count(rows(over, 'left')), 0);
});
