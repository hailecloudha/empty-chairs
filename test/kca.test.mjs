import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kcaFrom, groupOf, defaultsFor } from '../src/lib/kca.mjs';

const raw = JSON.parse(readFileSync(new URL('../data/kca/wedding-hall-2026-10.json', import.meta.url), 'utf8'));
const kca = kcaFrom(raw);

test('시·도 이름으로 소비자원 묶음을 찾는다', () => {
  assert.equal(groupOf('서울 강남구', kca), 'seoul');
  assert.equal(groupOf('서울특별시', kca), 'seoul');
  assert.equal(groupOf('경기 성남시', kca), 'gyeongin');
  assert.equal(groupOf('경기 광주시', kca), 'gyeongin', '경기도 광주시는 경인');
  assert.equal(groupOf('인천 부평구', kca), 'gyeongin');
  assert.equal(groupOf('부산 해운대구', kca), 'metro');
  assert.equal(groupOf('광주 서구', kca), 'metro');
  assert.equal(groupOf('전남 여수시', kca), 'metro');
  assert.equal(groupOf('전북 전주시', kca), 'other');
  assert.equal(groupOf('제주', kca), 'other');
  assert.equal(groupOf('', kca), 'national');
  assert.equal(groupOf(undefined, kca), 'national');
});

test('묶음의 중간값을 계산기 처음 숫자로 바꾼다', () => {
  assert.deepEqual(defaultsFor('national', kca), { guarantee: 200, mealPrice: 60000, label: '전국' });
  assert.deepEqual(defaultsFor('seoul', kca), { guarantee: 200, mealPrice: 80000, label: '서울' });
  assert.deepEqual(defaultsFor('gyeongin', kca), { guarantee: 200, mealPrice: 63000, label: '경인' });
  assert.deepEqual(defaultsFor('metro', kca), { guarantee: 150, mealPrice: 53000, label: '4대 광역시·통합특별시' });
  assert.equal(defaultsFor('nope', kca).label, '전국');
});

test('출처와 조회 기준을 함께 들고 다닌다', () => {
  assert.equal(kca.month, '2026-10');
  assert.equal(kca.monthLabel, '2026년 10월');
  assert.match(kca.source.page_url, /^https:\/\/www\.price\.go\.kr\//);
  assert.equal(kca.basis, '중간값');
});
