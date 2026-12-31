// 빈 의자를 방에 놓는 계산: 자리 배치, 보는 방향, 화면에 그리는 위치.

import test from 'node:test';
import assert from 'node:assert/strict';
import { AROUND_MAX, LIVING, LIVING_FITS, aroundMe, blended, chairFaces, deviceFacing, drawnRoom, dropTimes, facing, headingOf, inLiving, livingSvg, livingWords, project, projectFace, turned } from '../src/lib/room.mjs';
import { PALETTE } from '../src/lib/seatmap.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} 와 ${b}`);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const deg = Math.PI / 180;
const cam = (view) => ({ ...view, eye: 1, focal: 500, cx: 200, cy: 300 });
const AHEAD = [0, 1, -3]; // 눈높이로 3m 앞

test('둘러싸고 놓는 의자는 서로 겹치지 않고 바로 앞부터 놓인다', () => {
  for (const n of [1, 7, 45, AROUND_MAX]) {
    const spots = aroundMe(n);
    assert.equal(spots.length, n);
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) assert.ok(gap(spots[i], spots[j]) > 0.47, `${i}번과 ${j}번이 겹칩니다`);
    for (const s of spots) {
      const far = Math.hypot(s.x, s.z);
      assert.ok(far >= 1.89 && far <= 5.31, `거리 ${far}`);
    }
  }
  const [first] = aroundMe(1);
  near(first.x, 0, 0.35, '첫 의자의 가로 자리');
  assert.ok(first.z < 0, '첫 의자는 앞에 있습니다');
  assert.equal(aroundMe(AROUND_MAX + 50).length, AROUND_MAX);
  assert.deepEqual(aroundMe(0), []);
});

test('거실 그림에는 방에 들어가는 만큼만 놓는다', () => {
  const all = inLiving(1000);
  assert.equal(all.length, LIVING_FITS);
  for (const s of all) assert.ok(Math.abs(s.x) + 0.24 <= LIVING.width / 2 && -s.z > LIVING.front && -s.z < LIVING.front + LIVING.depth, JSON.stringify(s));
  assert.equal(inLiving(5).length, 5);
  assert.ok(all[0].z < all.at(-1).z, '먼 의자부터 그립니다');
});

test('보는 방향: 오른쪽으로 돌면 앞에 있던 것이 왼쪽으로, 고개를 숙이면 위로 간다', () => {
  const [x, y] = project(AHEAD, cam(facing(0, 0)));
  near(x, 200, 1e-6, '정면의 가로');
  near(y, 300, 1e-6, '정면의 세로');
  assert.ok(project(AHEAD, cam(facing(20 * deg, 0)))[0] < 200);
  assert.ok(project(AHEAD, cam(facing(0, -20 * deg)))[1] < 300);
  assert.equal(project([0, 1, 3], cam(facing(0, 0))), null, '뒤에 있는 것은 그리지 않습니다');
});

test('휴대폰을 세워 들면 정면을 보고, 돌린 만큼 따라간다', () => {
  const upright = deviceFacing(0, 90, 0);
  near(headingOf(upright), 0, 1e-6, '세워 든 방향');
  const [x, y] = project(AHEAD, cam(upright));
  near(x, 200, 1e-3, '정면의 가로');
  near(y, 300, 1e-3, '정면의 세로');
  // alpha는 왼쪽으로 돌면 커집니다. 처음 방향을 빼면 다시 정면입니다.
  const left = deviceFacing(30, 90, 0);
  near(headingOf(left), -30 * deg, 1e-6, '왼쪽으로 돌린 방향');
  near(project(AHEAD, cam(turned(left, headingOf(left))))[0], 200, 1e-3, '처음 방향을 뺀 정면');
  // 화면을 옆으로 눕혀 들어도 앞은 그대로 앞입니다.
  near(headingOf(deviceFacing(90, 0, -90, 90)), headingOf(deviceFacing(90, 0, -90, 0)), 1e-6, '눕혀 든 방향');
  near(headingOf(blended(facing(0, 0), facing(40 * deg, 0), 0.5)), 20 * deg, 0.02, '두 방향의 가운데');
});

test('화면 앞을 지나는 바닥과 벽은 잘라서 그린다', () => {
  const view = cam(facing(0, 0));
  const floor = [[-1, 0, 1], [1, 0, 1], [1, 0, -3], [-1, 0, -3]];
  const cut = projectFace(floor, view);
  assert.ok(cut?.length >= 4 && cut.flat().every(Number.isFinite), JSON.stringify(cut));
  assert.equal(projectFace(floor.map(([x, y]) => [x, y, 2]), view), null, '모두 뒤에 있는 면은 그리지 않습니다');
});

test('떨어지는 동안에도 의자의 그림자는 바닥에 있다', () => {
  const [spot] = aroundMe(1);
  const view = cam(facing(0, 0));
  const down = chairFaces(spot, view, 0);
  const up = chairFaces(spot, view, 1.5);
  const part = (faces, ink) => faces.find((f) => f.ink === ink).shapes;
  assert.deepEqual(part(up, 'shadow'), part(down, 'shadow'));
  assert.ok(part(up, 'white')[0][0][1] < part(down, 'white')[0][0][1], '떠 있는 의자는 더 위에 그립니다');
  assert.equal(chairFaces({ x: 0, z: 2, turn: 0 }, view), null, '뒤에 있는 의자는 그리지 않습니다');
});

test('거실 그림과 설명은 의자 수에 맞게 바뀐다', () => {
  const svg = livingSvg(LIVING_FITS + 100);
  assert.ok(svg.startsWith('<svg') && svg.length < 40_000, `${svg.length}자`);
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
  assert.ok(livingSvg(3).length < svg.length);
  const words = [0, 1, 10, LIVING_FITS, LIVING_FITS + 1, 200].map(livingWords);
  for (const w of words) assert.ok(w.alt.length > 5 && w.text.length > 10 && !/NaN|undefined/.test(w.alt + w.text));
  assert.notEqual(words[0].text, words[2].text);
  assert.notEqual(words[2].text, words[5].text);
  assert.ok(words[5].text.includes(`${200 - LIVING_FITS}개는 들어가지 못했습니다`));
});

test('의자 수를 바꾸면 놓인 의자는 그대로 두고, 더 놓을 의자만 차례로 떨어진다', () => {
  const none = Array(5).fill(Infinity);
  const two = dropTimes(none, 2, 1000, { wait: 250, gap: 100 });
  assert.deepEqual(two, [1250, 1350, Infinity, Infinity, Infinity]);
  const five = dropTimes(two, 5, 9000, { wait: 250, gap: 100 });
  assert.deepEqual(five, [1250, 1350, 9250, 9350, 9450]);
  assert.deepEqual(dropTimes(five, 2, 12000, { wait: 250, gap: 100 }), two, '줄이면 남는 의자는 치운다');
  assert.deepEqual(none, Array(5).fill(Infinity), '받은 목록을 고치지 않는다');
});

test('벽에 건 그림은 신랑 쪽과 신부 쪽 색의 반지 두 개다', () => {
  // 흰 바탕에 색을 채운 동그라미 하나는 깃발처럼 보입니다.
  const sides = [PALETTE.groom, PALETTE.bride];
  const rings = drawnRoom(4).filter((f) => sides.includes(f.fill));
  assert.deepEqual(rings.map((f) => f.fill), sides);
  for (const { at } of rings) {
    const [x, y] = [0, 1].map((k) => (Math.min(...at.map((q) => q[k])) + Math.max(...at.map((q) => q[k]))) / 2);
    const far = at.map((q) => Math.hypot(q[0] - x, q[1] - y));
    assert.ok(Math.min(...far) > 0.5 * Math.max(...far), '반지 가운데가 비어 있습니다');
    assert.ok(far.some((d) => d < 0.9 * Math.max(...far)), '안쪽 테두리가 있습니다');
  }
  const svg = livingSvg(3);
  for (const color of sides) assert.match(svg, new RegExp(`<circle [^>]*fill="none" stroke="${color}"`));
  assert.doesNotMatch(svg, new RegExp(`<circle [^>]*fill="(${sides.join('|')})"`));
});
