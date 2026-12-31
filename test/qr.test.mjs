// 컴퓨터에서 보던 화면을 휴대폰으로 옮겨 여는 QR 코드.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { errorWords, qrModules, qrSvg } from '../src/lib/qr.mjs';

// 다른 도구(OpenCV 5.0의 QRCodeEncoder, 오류 정정 L)로 만든 정답입니다.
const answers = JSON.parse(await readFile(new URL('./fixtures/qr.json', import.meta.url), 'utf8'));

/** 두 칸을 읽어 어느 무늬(0~7)를 씌웠는지 압니다. */
const maskOf = (rows) => [2, 3, 4].reduce((m, x) => m * 2 + Number(rows[8][x]), 0) ^ 0b101;

test('오류 정정 코드워드가 표준 예제와 같다', () => {
  // QR 표준 설명에 흔히 쓰는 HELLO WORLD(1-M) 예제입니다.
  assert.deepEqual(errorWords([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

// 자료를 다 채우고 남는 일곱 칸(왼쪽 두 줄의 끝)은 뜻이 없어 읽는 쪽이 건너뜁니다. 도구마다 채우는 값이 달라 견주지 않습니다.
const shown = (rows) => rows.map((row, y) => [...row].map((v, x) => (x < 2 && y > rows.length - 13 && y < rows.length - 8 ? '·' : v)).join(''));

test('같은 무늬를 씌우면 다른 도구가 만든 QR과 같다', () => {
  assert.equal(Object.keys(answers).length, 3);
  for (const [text, rows] of Object.entries(answers)) {
    assert.deepEqual(shown(qrModules(text, maskOf(rows)).map((r) => r.join(''))), shown(rows), text);
  }
});

test('길이에 맞춰 가장 작은 크기를 고르고, 담지 못하면 만들지 않는다', () => {
  for (const [n, size] of [[17, 21], [18, 25], [53, 29], [54, 33], [106, 37], [107, 41], [134, 41]]) assert.equal(qrModules('a'.repeat(n)).length, size, `${n}자`);
  assert.equal(qrModules('a'.repeat(135)), null);
  assert.equal(qrSvg('a'.repeat(135)), '');
});

test('그림에는 둘레에 네 칸을 비워 둔다', () => {
  const svg = qrSvg('https://example.com/empty-chairs/');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 37 37"/); // 29칸 + 양쪽 네 칸
  assert.match(svg, /M4 4h7v1h-7z/); // 왼쪽 위 큰 네모의 윗변
  assert.match(svg, /aria-label="이 화면을 휴대폰에서 여는 QR 코드"/);
});
