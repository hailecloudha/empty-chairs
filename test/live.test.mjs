import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressesIn, siteProblems } from '../src/lib/live.mjs';

const HOME = 'https://example.github.io/empty-chairs/';
const page = (url, name, more = {}) => ({
  url,
  status: 200,
  html: `<title>${name}</title><meta name="description" content="${name} 설명"><link rel="canonical" href="${url}"><meta property="og:image" content="${url}og.png"><p>출처: GenRank.com</p>`,
  ...more,
});

test('사이트맵에 적힌 주소를 차례대로 읽는다', () => {
  const xml = `<urlset><url><loc>${HOME}</loc></url><url><loc>${HOME}r/a%EB%82%98/</loc><lastmod>2026-12-27</lastmod></url></urlset>`;
  assert.deepEqual(addressesIn(xml), [HOME, `${HOME}r/a%EB%82%98/`]);
});

test('모든 주소가 열리고 제목과 설명과 그림이 저마다 다르면 어긋난 것이 없다', () => {
  assert.deepEqual(siteProblems([page(HOME, '홈'), page(`${HOME}about/`, '만든 방법')]), []);
});

test('열리지 않는 주소를 상태 번호와 함께 알린다', () => {
  assert.deepEqual(siteProblems([page(HOME, '홈'), page(`${HOME}about/`, '만든 방법', { status: 404 })]), [`${HOME}about/: 404번으로 답했습니다`]);
});

test('답이 오지 않은 주소는 까닭을 적는다', () => {
  assert.deepEqual(siteProblems([page(HOME, '홈', { status: '시간 초과', html: '' })]), [`${HOME}: 열지 못했습니다(시간 초과)`]);
});

test('제목이 같은 두 페이지를 함께 알린다', () => {
  const twin = page(`${HOME}about/`, '만든 방법');
  twin.html = twin.html.replace('<title>만든 방법', '<title>홈');
  assert.deepEqual(siteProblems([page(HOME, '홈'), twin]), [`${HOME}about/: 제목이 ${HOME} 와 같습니다`]);
});

test('설명이나 공유 그림이 없으면 무엇이 없는지 알린다', () => {
  const bare = page(HOME, '홈');
  bare.html = bare.html.replace(/<meta name="description"[^>]*>/, '').replace(/<meta property="og:image"[^>]*>/, '');
  assert.deepEqual(siteProblems([bare]), [`${HOME}: 설명이 없습니다`, `${HOME}: 공유 그림이 없습니다`]);
});

test('대표 주소가 다르거나 출처가 없으면 알린다', () => {
  const wrong = page(HOME, '홈');
  wrong.html = wrong.html.replace(`rel="canonical" href="${HOME}"`, 'rel="canonical" href="http://localhost:4173/"').replace('출처: GenRank.com', '');
  assert.deepEqual(siteProblems([wrong]), [`${HOME}: 대표 주소가 http://localhost:4173/ 로 적혀 있습니다`, `${HOME}: 출처가 없습니다`]);
});
