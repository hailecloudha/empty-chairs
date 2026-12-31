// 배포한 사이트의 페이지들이 밖에서 열었을 때 온전한지 봅니다. 여는 일은 scripts/live.mjs가 합니다.

const PARTS = [
  ['제목', /<title>([^<]*)<\/title>/],
  ['설명', /<meta name="description" content="([^"]*)"/],
  ['공유 그림', /<meta property="og:image" content="([^"]*)"/],
];
const pick = (html, re) => re.exec(html)?.[1].trim() ?? '';

/** 사이트맵에 적힌 주소들 */
export const addressesIn = (sitemap) => [...String(sitemap).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

/** 연 페이지 [{ url, status, html }]에서 어긋난 것을 한 줄씩 적습니다. 온전하면 빈 배열입니다. */
export function siteProblems(pages) {
  const found = [];
  const first = new Map();
  for (const { url, status, html } of pages) {
    if (status !== 200) {
      found.push(typeof status === 'number' ? `${url}: ${status}번으로 답했습니다` : `${url}: 열지 못했습니다(${status})`);
      continue;
    }
    for (const [what, re] of PARTS) {
      const value = pick(html, re);
      const key = `${what} ${value}`;
      if (!value) found.push(`${url}: ${what}이 없습니다`);
      else if (first.has(key)) found.push(`${url}: ${what}이 ${first.get(key)} 와 같습니다`);
      else first.set(key, url);
    }
    const canonical = pick(html, /<link rel="canonical" href="([^"]*)"/);
    if (canonical !== url) found.push(`${url}: 대표 주소가 ${canonical || '(빈칸)'} 로 적혀 있습니다`);
    if (!html.includes('출처: GenRank.com')) found.push(`${url}: 출처가 없습니다`);
  }
  return found;
}
