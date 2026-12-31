import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient, GenRankError } from '../src/lib/genrank.mjs';

const KEY = 'grk_test_only_not_a_real_key';

function reply(status, body, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function stub(replies) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    const next = replies.shift();
    if (!next) throw new Error('더 준비한 응답이 없습니다');
    return next;
  };
  return { calls, fetchImpl };
}

const quiet = { sleep: async () => {}, minIntervalMs: 0 };

test('키를 Authorization 머리말에 싣고 language=ko로 묻는다', async () => {
  const { calls, fetchImpl } = stub([reply(200, { runs: [] }, { etag: '"a1"' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  const res = await client.get('/runs', { weeks: 4 });
  assert.deepEqual(res.data, { runs: [] });
  assert.equal(calls[0].headers.Authorization, `Bearer ${KEY}`);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://www.genrank.com/api/v2/runs');
  assert.equal(url.searchParams.get('language'), 'ko');
  assert.equal(url.searchParams.get('weeks'), '4');
  assert.ok(!calls[0].url.includes(KEY), '키는 주소에 넣지 않는다');
});

test('키가 없으면 묻지 않고 바로 알린다', async () => {
  const { calls, fetchImpl } = stub([]);
  const client = createClient({ apiKey: '', fetchImpl, ...quiet });
  await assert.rejects(() => client.get('/runs'), (e) => e instanceof GenRankError && e.code === 'NO_KEY');
  assert.equal(calls.length, 0);
});

test('받은 응답을 저장해 두고, 바뀌지 않았으면(304) 저장본을 쓴다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'grk-'));
  const { calls, fetchImpl } = stub([
    reply(200, { regions: [{ slug: 'seoul' }] }, { etag: '"v1"' }),
    reply(304, null),
  ]);
  const client = createClient({ apiKey: KEY, fetchImpl, cacheDir: dir, ...quiet });
  const first = await client.get('/regions');
  assert.equal(first.fromCache, false);
  const second = await client.get('/regions');
  assert.equal(calls[1].headers['If-None-Match'], '"v1"');
  assert.equal(second.fromCache, true);
  assert.deepEqual(second.data, { regions: [{ slug: 'seoul' }] });
  for (const f of readdirSync(dir)) {
    assert.ok(!readFileSync(join(dir, f), 'utf8').includes(KEY), '저장 파일에 키가 남으면 안 된다');
  }
});

test('지난 주처럼 바뀌지 않는 응답은 저장본이 있으면 다시 묻지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'grk-'));
  const { calls, fetchImpl } = stub([reply(200, { week_start: '2026-12-13' }, { etag: '"w"' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, cacheDir: dir, ...quiet });
  await client.get('/questions/x/results', { week: '2026-12-13' }, { immutable: true });
  const again = await client.get('/questions/x/results', { week: '2026-12-13' }, { immutable: true });
  assert.equal(calls.length, 1);
  assert.equal(again.fromCache, true);
});

test('분당 한도에 걸리면 알려 준 만큼 기다렸다가 한 번 더 묻는다', async () => {
  const waits = [];
  const { calls, fetchImpl } = stub([
    reply(429, { error: 'Too many', code: 'RATE_LIMITED', retry_after_seconds: 23 }, { 'retry-after': '23' }),
    reply(200, { ok: true }),
  ]);
  const client = createClient({ apiKey: KEY, fetchImpl, minIntervalMs: 0, sleep: async (ms) => { waits.push(ms); } });
  const res = await client.get('/models');
  assert.deepEqual(res.data, { ok: true });
  assert.equal(calls.length, 2);
  assert.ok(waits.includes(23_000));
});

test('하루 한도를 다 쓰면 다시 묻지 않고 알린다', async () => {
  const { calls, fetchImpl } = stub([
    reply(429, { error: 'Quota', code: 'QUOTA_EXCEEDED', retry_after_seconds: 40000 }),
  ]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  await assert.rejects(() => client.get('/models'), (e) => e.code === 'QUOTA_EXCEEDED' && e.status === 429 && e.retryAfter === 40000);
  assert.equal(calls.length, 1);
});

test('오류 응답의 code를 그대로 전한다', async () => {
  const { fetchImpl } = stub([reply(404, { error: 'No such question', code: 'NOT_FOUND' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  await assert.rejects(() => client.get('/questions/nope/results'), (e) => e.status === 404 && e.code === 'NOT_FOUND');
});

test('오류 글에 키가 섞여 나오지 않는다', async () => {
  const { fetchImpl } = stub([reply(401, { error: `bad key ${KEY}`, code: 'UNAUTHORIZED' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  await assert.rejects(() => client.get('/runs'), (e) => !e.message.includes(KEY) && e.code === 'UNAUTHORIZED');
});

test('늦은 답 대신 온 지난 계산본이면 그 시각을 알려 준다', async () => {
  const { fetchImpl } = stub([reply(200, { x: 1 }, { 'x-genrank-stale': '2026-12-28T01:00:00Z' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  const res = await client.get('/categories/services-events-wedding/questions');
  assert.equal(res.stale, '2026-12-28T01:00:00Z');
});

test('연결이 끊기면 NETWORK 오류로 알린다', async () => {
  const client = createClient({ apiKey: KEY, fetchImpl: async () => { throw new TypeError('fetch failed'); }, ...quiet });
  await assert.rejects(() => client.get('/runs'), (e) => e instanceof GenRankError && e.code === 'NETWORK');
});

test('남은 하루 한도를 기억한다', async () => {
  const { fetchImpl } = stub([reply(200, {}, { 'x-quota-remaining': '871', 'x-ratelimit-limit': '30' })]);
  const client = createClient({ apiKey: KEY, fetchImpl, ...quiet });
  await client.get('/runs');
  assert.equal(client.quota().dayRemaining, 871);
  assert.equal(client.quota().perMinute, 30);
  assert.equal(client.quota().requests, 1);
});
