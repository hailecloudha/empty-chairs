// 글을 카카오톡이나 문자로 보내거나 복사합니다. 서버를 거치지 않고, 휴대폰의 보내기 창을 그대로 씁니다.

import { config } from './base.js';

/** 단추 아래 안내 글. 같은 글을 다시 써도 화면 낭독기가 읽도록 한 번 비웠다가 씁니다. */
export function tell(text, status) {
  if (!status) return;
  status.hidden = false;
  status.textContent = '';
  requestAnimationFrame(() => { status.textContent = text; });
}

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

/** 복사도 막힌 앱 안에서는 보낼 글을 안내 글 아래에 그대로 보여 줍니다. 글이 없으면 보여 준 것을 치웁니다. */
function byHand(text, status) {
  status?.parentNode.querySelector('.by-hand')?.remove();
  if (!status || !text) return;
  const box = Object.assign(document.createElement('textarea'), { className: 'by-hand', value: text, readOnly: true, rows: 5 });
  box.setAttribute('aria-label', '보낼 글');
  status.after(box);
}

/** 보내기 창을 띄우고, 보내기 창이 없는 브라우저에서는 글을 복사합니다. 보냈거나 복사했으면 true입니다. */
export async function send(text, copied, status) {
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, text });
      tell('보냈습니다.', status);
      byHand('', status);
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }
  const ok = await copy(text);
  tell(ok ? copied : '복사가 막혀 있습니다. 아래 글을 길게 눌러 복사한 뒤 대화창에 붙여 넣어 주세요.', status);
  byHand(ok ? '' : text, status);
  return ok;
}

/** 이 사이트 안의 주소. pageUrl('ask/', 's=g') → https://…/ask/?s=g */
export const pageUrl = (path, query = '') => `${new URL(config.base + path, location.href)}${query ? `?${query}` : ''}`;
