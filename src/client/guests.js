// 부부가 아닌 사람이 여는 두 화면: 부모님이 하객 수를 답장하는 ask/, 초대받은 사람이 앉을지 답하는 seat/.

import { $, $$, bindRoom, comma, digits, out, store } from './base.js';
import { pageUrl, send, tell } from './send.js';
import { clean, emptyChairs, parseState } from '../lib/calc.mjs';
import { seatPicture } from '../lib/room.mjs';
import { declineText, inviteFrom, inviteQuery, replyQuery, seatReplyText, weddingWords } from '../lib/seat.mjs';
import { askLive, replyText, sideName } from '../lib/words.mjs';

/* ---------- 부모님이 하객 수를 답장하는 화면 ---------- */

function initAskPage(box) {
  const params = new URLSearchParams(location.search);
  const side = params.get('s') === 'g' ? 'g' : 'b';
  const given = parseState(params, JSON.parse(box.dataset.defaults));
  const key = side === 'g' ? 'groom' : 'bride';
  const input = $('[data-askp-n]', box);
  const button = $('[data-act="reply"]', box);
  let n = given[key];
  const paint = () => {
    out('askp-side').textContent = sideName(side);
    if (document.activeElement !== input) input.value = comma(n);
    out('askp-live').textContent = askLive(emptyChairs({ ...given, [key]: n }));
    button.textContent = `${comma(n)}명으로 답장하기`;
  };
  const set = (value) => { n = clean({ [key]: Math.max(0, value) })[key]; };
  input.addEventListener('input', () => { set(digits(input.value)); paint(); });
  input.addEventListener('blur', paint);
  for (const b of $$('[data-askp-step]', box)) {
    b.addEventListener('click', () => {
      set(n + Number(b.dataset.askpStep));
      input.value = comma(n);
      paint();
    });
  }
  button.addEventListener('click', () => send(replyText(side, n, pageUrl('', `from=${side}&${side}=${n}`)), '답장을 복사했습니다. 대화창에 붙여 넣어 보내 주세요.', out('askp-status')));
  paint();
}

/* ---------- 초대받은 사람이 앉을지 답하는 화면 ---------- */

/** 이 기기에서 보내는 답장마다 붙이는 표시. 사람 수를 고쳐 다시 보내도 같은 답장으로 셉니다. */
function replyId() {
  const kept = store.get('sit', '');
  if (/^[a-z0-9]{4,16}$/.test(kept)) return kept;
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('');
  store.set('sit', id);
  return id;
}

function initSeatPage(box) {
  const params = new URLSearchParams(location.search);
  const { side, date } = inviteFrom(params);
  // 초대하는 사람이 받는 화면을 먼저 볼 때는 답장을 보내지 않고, 답장을 열었을 때의 화면으로 바로 넘어갑니다.
  const trial = params.get('try') === '1';
  const status = out('seat-status');
  const count = () => Number($('input[name="n"]:checked', box).value);
  let taken = false;
  const paint = () => {
    const n = count();
    out('seat-pic').innerHTML = seatPicture({ n, taken, side });
    out('seat-h').textContent = taken ? `이제 ${n > 1 ? '우리' : '내'} 자리예요` : `자리를 ${n > 1 ? `${n}개` : '하나'} 맡아 두었어요`;
    $('[data-act="sit"]', box).textContent = n > 1 ? `${n}명 앉을게요` : '앉을게요';
  };
  const when = out('seat-when');
  when.textContent = weddingWords(date);
  when.hidden = !date;
  out('seat-try').hidden = !trial;

  box.addEventListener('change', () => { taken = false; paint(); });
  $('[data-act="sit"]', box).addEventListener('click', async () => {
    const n = count();
    const query = replyQuery({ side, n, id: replyId() });
    if (trial) {
      taken = true;
      paint();
      setTimeout(() => location.assign(pageUrl('', `${query}&try=1`)), 900);
      return;
    }
    if (!(await send(seatReplyText(n, pageUrl('', query)), '답장을 복사했습니다. 초대한 분과의 대화창에 붙여 넣어 보내 주세요.', status))) return;
    taken = true;
    paint();
  });
  $('[data-act="decline"]', box).addEventListener('click', () => {
    if (trial) tell(`“${declineText}”라는 글을 보내는 단추입니다. 빈 의자 수는 바뀌지 않습니다.`, status);
    else send(declineText, '답장을 복사했습니다. 초대한 분과의 대화창에 붙여 넣어 보내 주세요.', status);
  });
  const seats = () => [{ count: count(), head: count() > 1 ? '우리 자리' : '내 자리', tag: '여기 앉을게요' }];
  bindRoom($('[data-seat-room]', box), seats, () => pageUrl('seat/', inviteQuery({ side, date })));
  paint();
}

export function initGuestPages() {
  const ask = $('[data-askp]');
  const seat = $('[data-seat]');
  if (ask) initAskPage(ask);
  if (seat) initSeatPage(seat);
}
