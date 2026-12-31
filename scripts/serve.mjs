#!/usr/bin/env node
// 만든 사이트를 이 컴퓨터에서 열어 보는 작은 서버입니다. 배포에는 쓰지 않습니다.
//
//   node scripts/serve.mjs                    dist/ 를 http://localhost:4173 에서 엽니다.
//   node scripts/serve.mjs --dir dist-demo    시험용 가짜 자료로 만든 것을 엽니다.
//   node scripts/serve.mjs --base /empty-chairs/   그 경로 아래에 있는 것처럼 엽니다.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const dir = path.resolve(root, option('dir', 'dist'));
const port = Number(option('port', process.env.PORT || 4173));
let base = option('base', process.env.SITE_BASE || '/');
if (!base.startsWith('/')) base = `/${base}`;
if (!base.endsWith('/')) base = `${base}/`;
// 시험할 때 지역 자료를 일부러 늦게 보내 '불러오는 중' 화면을 볼 수 있습니다.
const delayJson = Number(option('delay-json', 0));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.jpg': 'image/jpeg',
};

async function resolveFile(urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (!rel.startsWith(base)) return null;
  rel = rel.slice(base.length);
  const file = path.resolve(dir, ...rel.split('/'));
  if (file !== dir && !file.startsWith(dir + path.sep)) return null;
  try {
    const s = await stat(file);
    if (s.isDirectory()) {
      const index = path.join(file, 'index.html');
      await stat(index);
      return rel === '' || rel.endsWith('/') ? index : { redirect: `${urlPath}/` };
    }
    return file;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (base !== '/' && url.pathname === '/') {
    res.writeHead(302, { location: base });
    res.end();
    return;
  }
  const found = await resolveFile(url.pathname);
  if (found?.redirect) {
    res.writeHead(301, { location: found.redirect + url.search });
    res.end();
    return;
  }
  if (!found) {
    const body = await readFile(path.join(dir, '404.html')).catch(() => Buffer.from('404'));
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    res.end(body);
    return;
  }
  const ext = path.extname(found).toLowerCase();
  if (delayJson && ext === '.json') await new Promise((r) => setTimeout(r, delayJson));
  const body = await readFile(found);
  res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(port, () => {
  console.log(`${path.relative(root, dir)}/ 를 http://localhost:${port}${base} 에서 엽니다. 끝내려면 Ctrl+C.`);
});
