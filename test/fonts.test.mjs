// 웹 글꼴을 줄이는 시험. 휴대폰이 받는 글꼴이 가볍고, 화면에 나올 글자가 빠짐없이 들어 있는지 봅니다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FONT_SOURCES, webFont } from '../scripts/lib/fonts.mjs';

const CHARS = '빈의자값을우리집에놓아봅니다 0123456789,원AI%';

/** 글꼴 파일에 든 표 이름 → 그 표의 자리 */
function tablesOf(font) {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  return new Map(Array.from({ length: v.getUint16(4) }, (_, i) => {
    const at = 12 + i * 16;
    return [String.fromCharCode(...font.subarray(at, at + 4)), { at: v.getUint32(at + 8), size: v.getUint32(at + 12) }];
  }));
}
/** 글자를 다른 모양으로 바꾸는 규칙(GSUB)의 수 */
function swapsIn(font) {
  const table = tablesOf(font).get('GSUB');
  if (!table) return 0;
  const v = new DataView(font.buffer, font.byteOffset + table.at, table.size);
  const rules = v.getUint16(8);
  return rules ? v.getUint16(rules) : 0;
}

for (const [key, rel] of Object.entries(FONT_SOURCES)) {
  test(`${key} 글꼴에는 쓰지 않는 다른 모양 글자가 없다`, async () => {
    assert.equal(swapsIn(await webFont(await readFile(new URL(`../${rel}`, import.meta.url)), CHARS, 'truetype')), 0);
  });

  test(`${key} 글꼴에는 옛 화면용 모양 보정 명령이 없다`, async () => {
    const tables = tablesOf(await webFont(await readFile(new URL(`../${rel}`, import.meta.url)), CHARS, 'truetype'));
    assert.deepEqual(['fpgm', 'prep', 'cvt '].filter((t) => tables.has(t)), []);
    assert.ok(tables.has('GPOS'), '글자 사이를 맞추는 표는 남긴다');
  });
}

test('따로 적지 않으면 브라우저가 받는 woff2로 만든다', async () => {
  const font = await webFont(await readFile(new URL(`../${FONT_SOURCES.r}`, import.meta.url)), CHARS);
  assert.equal(font.subarray(0, 4).toString('latin1'), 'wOF2');
});
