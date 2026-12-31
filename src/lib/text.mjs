// AI 답 원문을 문장으로 나누고, 화면에 옮길 짧은 대목을 자르는 도구.
// 답에는 굵은 글씨 표시(**), 제목(#), 링크, 각주 번호([1]), 표(|)가 섞여 있어 먼저 걷어 냅니다.

export const QUOTE_MAX = 90;

/** 줄머리의 "- ", "* ", "1. " 표시. */
export const BULLET = /^(\s*)(?:[-*•※]|\d{1,2}[.)])\s+/;

/** 표시를 걷어 낸 한 줄. 표의 칸은 " / "로 잇습니다. */
export function plain(line) {
  return String(line ?? '')
    .replace(/\\([~*_|[\]()#.-])/g, '$1')
    .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '') // ([출처](주소))는 통째로
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // [글자](주소)는 글자만
    .replace(/\s*\[\d{1,2}\]/g, '')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(BULLET, '')
    .replace(/^\s*\||\|\s*$/g, '')
    .replace(/\s*\|\s*/g, ' / ')
    .replace(/\s*•\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 문장 단위로 나눕니다. "4.5만 원"의 소수점이나 "1. 이름"의 번호에서는 자르지 않습니다. */
export function sentencesOf(text) {
  return String(text ?? '')
    .split('\n')
    .map(plain)
    .flatMap((line) => line.split(/(?<=[^\d\s][.!?])\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 문장이 길면 at 자리의 말이 보이도록 QUOTE_MAX자 안으로 자릅니다. 낱말 가운데서는 자르지 않습니다. */
export function clip(sentence, at = 0, length = 0) {
  const s = String(sentence ?? '');
  if (s.length <= QUOTE_MAX) return s;
  const room = QUOTE_MAX - 2;
  let from = Math.max(0, Math.min(at - Math.floor((room - length) / 2), s.length - room));
  let to = Math.min(s.length, from + room);
  if (from > 0) {
    const gap = s.indexOf(' ', from);
    if (gap !== -1 && gap < at && gap - from <= 12) from = gap + 1;
  }
  if (to < s.length) {
    const gap = s.lastIndexOf(' ', to);
    if (gap > at + length && to - gap <= 12) to = gap;
  }
  return `${from > 0 ? '…' : ''}${s.slice(from, to).trim()}${to < s.length ? '…' : ''}`;
}
