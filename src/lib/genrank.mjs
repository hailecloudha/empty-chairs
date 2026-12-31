// GenRank.com 읽기 API(v2) 클라이언트. 서버(빌드)에서만 씁니다. 브라우저 코드에서 불러오지 마세요.
//
// - 키는 Authorization 머리말로만 보냅니다. 주소·저장 파일·오류 글에 넣지 않습니다.
// - 받은 응답은 cacheDir에 저장하고, 다음에는 ETag(If-None-Match)로 바뀌었는지만 묻습니다.
// - 분당 한도(429 RATE_LIMITED)는 알려 준 만큼 기다렸다가 한 번만 다시 묻습니다.
// - 하루·한 달 한도(429 QUOTA_EXCEEDED)는 다시 묻지 않고 바로 알립니다.
//
// 문서: https://www.genrank.com/api/v2/docs.md

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const API_BASE = 'https://www.genrank.com/api/v2';

export class GenRankError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', retryAfter = null } = {}) {
    super(message);
    this.name = 'GenRankError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cacheFile(dir, path, params) {
  const sorted = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  const hash = createHash('sha1').update(`${path}?${sorted}`).digest('hex').slice(0, 12);
  const safe = path.replace(/^\/+/, '').replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 60);
  return join(dir, `${safe}__${hash}.json`);
}

function readCache(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * @param {object} [options]
 * @param {string} [options.apiKey]       기본값은 환경변수 GENRANK_API_KEY
 * @param {string|null} [options.cacheDir] 응답을 저장할 폴더. 없으면 저장하지 않습니다.
 * @param {number} [options.minIntervalMs] 요청 사이 간격. 비워 두면 응답 머리말의 분당 한도에 맞춥니다.
 */
export function createClient({
  apiKey = process.env.GENRANK_API_KEY,
  fetchImpl = globalThis.fetch,
  cacheDir = null,
  language = 'ko',
  baseUrl = API_BASE,
  sleep = defaultSleep,
  minIntervalMs,
  timeoutMs = 25_000,
  log = () => {},
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const scrub = (text) => (key ? String(text).split(key).join('grk_***') : String(text));

  const state = {
    requests: 0,
    perMinute: null,
    minuteRemaining: null,
    dayLimit: null,
    dayRemaining: null,
    monthLimit: null,
    monthRemaining: null,
  };
  let nextAllowedAt = 0;

  const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

  function noteHeaders(headers) {
    const h = (name) => headers?.get?.(name) ?? null;
    state.perMinute = num(h('x-ratelimit-limit')) ?? state.perMinute;
    state.minuteRemaining = num(h('x-ratelimit-remaining'));
    state.dayLimit = num(h('x-quota-limit')) ?? state.dayLimit;
    state.dayRemaining = num(h('x-quota-remaining')) ?? state.dayRemaining;
    state.monthLimit = num(h('x-quota-month-limit')) ?? state.monthLimit;
    state.monthRemaining = num(h('x-quota-month-remaining')) ?? state.monthRemaining;

    // 다음 요청까지 둘 간격: 한도를 알면 그 한도에 맞추고, 모르면 가장 낮은 한도(분당 10회)로 봅니다.
    const gap = typeof minIntervalMs === 'number'
      ? minIntervalMs
      : Math.ceil(60_000 / (state.perMinute || 10)) + 150;
    nextAllowedAt = Date.now() + gap;
    const reset = num(h('x-ratelimit-reset'));
    if (state.minuteRemaining === 0 && reset && typeof minIntervalMs !== 'number') {
      nextAllowedAt = Math.max(nextAllowedAt, reset * 1000 + 500);
    }
  }

  async function send(url, headers) {
    const wait = nextAllowedAt - Date.now();
    if (wait > 0) await sleep(wait);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    state.requests += 1;
    try {
      return await fetchImpl(url, { headers, signal: controller?.signal });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new GenRankError(`GenRank.com 응답이 ${Math.round(timeoutMs / 1000)}초 안에 오지 않았습니다.`, { code: 'TIMEOUT' });
      }
      throw new GenRankError(`GenRank.com에 연결하지 못했습니다: ${scrub(err?.message ?? err)}`, { code: 'NETWORK' });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * @param {string} path  '/runs' 처럼 /api/v2 뒤에 오는 경로
   * @param {Record<string, string|number|undefined>} [params]
   * @param {{immutable?: boolean, scope?: string}} [opts]
   *   immutable: 지난 주처럼 바뀌지 않는 응답. 저장본이 있으면 다시 묻지 않습니다.
   *   scope: 저장 폴더 안의 하위 폴더 이름(주별로 나눌 때).
   */
  async function get(path, params = {}, opts = {}) {
    if (!key) {
      throw new GenRankError('GENRANK_API_KEY 환경변수가 비어 있습니다. https://www.genrank.com/api-key 에서 받은 키를 넣어 주세요.', { code: 'NO_KEY' });
    }
    const query = { language, ...params };
    for (const k of Object.keys(query)) if (query[k] == null || query[k] === '') delete query[k];

    const dir = cacheDir ? (opts.scope ? join(cacheDir, String(opts.scope)) : cacheDir) : null;
    const file = dir ? cacheFile(dir, path, query) : null;
    const cached = file && existsSync(file) ? readCache(file) : null;
    if (cached && opts.immutable) {
      return { data: cached.data, fromCache: true, stale: cached.stale ?? null, etag: cached.etag ?? null, status: 200 };
    }

    const url = new URL(baseUrl + path);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    let res = await send(url, headers);
    noteHeaders(res.headers);

    if (res.status === 429 || res.status === 503) {
      const body = await res.json().catch(() => null);
      const code = body?.code ?? (res.status === 503 ? 'UNAVAILABLE' : 'RATE_LIMITED');
      const retryAfter = num(body?.retry_after_seconds) ?? num(res.headers?.get?.('retry-after'));
      const canRetry = code !== 'QUOTA_EXCEEDED' && retryAfter != null && retryAfter <= 120;
      if (!canRetry) {
        throw new GenRankError(scrub(body?.error ?? `GenRank.com이 ${res.status}로 답했습니다.`), { status: res.status, code, retryAfter });
      }
      log(`한도에 걸려 ${retryAfter}초 기다립니다 (${code})`);
      await sleep(retryAfter * 1000);
      res = await send(url, headers);
      noteHeaders(res.headers);
    }

    if (res.status === 304 && cached) {
      return { data: cached.data, fromCache: true, stale: cached.stale ?? null, etag: cached.etag ?? null, status: 304 };
    }

    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new GenRankError(scrub(body?.error ?? `GenRank.com이 ${res.status}로 답했습니다.`), {
        status: res.status,
        code: body?.code ?? `HTTP_${res.status}`,
        retryAfter: num(body?.retry_after_seconds),
      });
    }

    let data;
    try {
      data = await res.json();
    } catch {
      throw new GenRankError('GenRank.com 응답을 읽지 못했습니다(JSON이 아님).', { status: res.status, code: 'BAD_BODY' });
    }
    const etag = res.headers?.get?.('etag') ?? null;
    const stale = res.headers?.get?.('x-genrank-stale') ?? null;
    if (file) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, JSON.stringify({ path, params: query, etag, stale, saved_at: new Date().toISOString(), data }));
    }
    return { data, fromCache: false, stale, etag, status: res.status };
  }

  return {
    get,
    quota: () => ({ ...state }),
    hasKey: () => Boolean(key),
  };
}
