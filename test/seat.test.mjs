import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyChairs } from '../src/lib/calc.mjs';
import { inviteFrom, inviteQuery, inviteText, inviteWords, replyFrom, replyQuery, seatHead, seatLines, seatReplyText, takeSeat, weddingWords } from '../src/lib/seat.mjs';
import { satWords } from '../src/lib/words.mjs';

const state = { groom: 85, bride: 95, guarantee: 200, mealPrice: 67000, split: false };
const read = (query) => new URLSearchParams(query);

test('초대장 주소에는 어느 쪽 손님인지와 날짜만 담고, 보증인원과 식대는 담지 않는다', () => {
  assert.equal(inviteQuery({ side: 'g', date: '2027-05-16' }), 's=g&d=2027-05-16');
  assert.equal(inviteQuery({ side: 'b' }), 's=b');
  assert.equal(inviteQuery({ side: 'b', date: '내년 봄' }), 's=b');
  assert.deepEqual(inviteFrom(read('s=g&d=2027-05-16')), { side: 'g', date: '2027-05-16' });
  assert.deepEqual(inviteFrom(read('d=2027-13-99')), { side: 'b', date: '' });
});

test('답장 주소를 읽고, 모양이 틀리면 답장이 아닌 것으로 본다', () => {
  const query = replyQuery({ side: 'g', n: 2, id: 'k3f9a2' });
  assert.equal(query, 'sit=2&s=g&r=k3f9a2');
  assert.deepEqual(replyFrom(read(query)), { side: 'g', n: 2, id: 'k3f9a2' });
  for (const bad of ['', 'sit=2&s=g', 'sit=0&s=g&r=k3f9a2', 'sit=999&s=g&r=k3f9a2', 'sit=2&s=x&r=k3f9a2', 'sit=2&s=g&r=<b>', 'sit=두명&s=g&r=k3f9a2']) {
    assert.equal(replyFrom(read(bad)), null, bad);
  }
});

test('답장을 열면 그쪽 하객이 늘고 빈 의자와 그 값이 준다', () => {
  const got = takeSeat(state, {}, { side: 'g', n: 2, id: 'k3f9a2' });
  assert.equal(got.state.groom, 87);
  assert.equal(got.state.bride, 95);
  assert.equal(got.added, 2);
  assert.equal(got.before.emptySeats, 20);
  assert.equal(got.after.emptySeats, 18);
  assert.equal(got.after.emptyCost, 1206000);
  assert.deepEqual(got.taken, { k3f9a2: { s: 'g', n: 2 } });
});

test('같은 답장을 다시 열어도 두 번 세지 않고, 사람 수를 고쳐 보낸 답장이면 달라진 만큼만 고친다', () => {
  const first = takeSeat(state, {}, { side: 'g', n: 1, id: 'k3f9a2' });
  const twice = takeSeat(first.state, first.taken, { side: 'g', n: 1, id: 'k3f9a2' });
  assert.equal(twice.state.groom, 86);
  assert.equal(twice.added, 0);
  const more = takeSeat(first.state, first.taken, { side: 'g', n: 3, id: 'k3f9a2' });
  assert.equal(more.state.groom, 88);
  assert.equal(more.added, 2);
  assert.deepEqual(more.taken, { k3f9a2: { s: 'g', n: 3 } });
  const other = takeSeat(first.state, first.taken, { side: 'b', n: 1, id: 'zz11yy' });
  assert.deepEqual([other.state.groom, other.state.bride], [86, 96]);
  assert.equal(Object.keys(other.taken).length, 2);
});

test('답장을 연 사람에게 의자와 값이 얼마나 줄었는지 알린다', () => {
  const say = (reply, from = state, known = true) => {
    const got = takeSeat(from, {}, reply);
    return seatLines({ reply, ...got, known }).join(' ');
  };
  assert.equal(say({ side: 'g', n: 2, id: 'k3f9a2' }), '신랑 쪽 손님 2명이 앉겠다고 답했습니다. 빈 의자가 20개에서 18개로, 1,340,000원에서 1,206,000원으로 줄었습니다.');
  assert.match(say({ side: 'b', n: 5, id: 'k3f9a2' }, { ...state, bride: 110 }), /신부 쪽 손님 5명이 앉겠다고 답했습니다\. 남은 빈 의자 5개를 모두 채워 빈 의자값 335,000원이 없어졌습니다\./);
  assert.match(say({ side: 'b', n: 1, id: 'k3f9a2' }, { ...state, bride: 130 }), /보증인원을 이미 채워 빈 의자는 없습니다\. 하객 수에 1명을 더했습니다\./);
  assert.match(say({ side: 'g', n: 1, id: 'k3f9a2' }, state, false), /이 브라우저에는 적어 둔 숫자가 없어 예시 숫자에 더했습니다\./);
  const first = takeSeat(state, {}, { side: 'g', n: 1, id: 'k3f9a2' });
  const again = takeSeat(first.state, first.taken, { side: 'g', n: 1, id: 'k3f9a2' });
  assert.deepEqual(seatLines({ reply: { side: 'g', n: 1, id: 'k3f9a2' }, ...again, known: true }), ['이미 넣은 답장입니다. 빈 의자는 그대로 19개입니다.']);
});

test('초대하는 곳은 한 명이 앉을 때 얼마가 줄어드는지, 줄지 않는 때는 왜인지 말한다', () => {
  const words = (more = {}) => inviteWords(emptyChairs({ groom: 85, bride: 95, guarantee: 200, mealPrice: 67000, split: false, ...more }));
  assert.equal(words(), '이미 식대를 내기로 한 자리라, 한 명이 와서 앉을 때마다 빈 의자값이 67,000원씩 줄어듭니다.');
  assert.equal(words({ split: true }), words(), '양쪽 모두 모자라면 누가 와도 줄어듭니다');
  assert.equal(words({ split: true, bride: 120 }), '양가를 따로 세는 계약이라 신랑 쪽 손님이 와야 빈 의자가 찹니다. 한 명이 앉을 때마다 67,000원씩 줄어듭니다.');
  assert.equal(words({ split: true, groom: 100 }), '양가를 따로 세는 계약이라 신부 쪽 손님이 와야 빈 의자가 찹니다. 한 명이 앉을 때마다 67,000원씩 줄어듭니다.');
  assert.equal(words({ bride: 130 }), '지금 숫자로는 빈 의자가 없습니다. 손님이 더 오면 한 명마다 식대를 67,000원씩 더 냅니다.');
});

test('답장을 연 화면의 제목은 의자가 몇 개 찼는지 말한다', () => {
  const head = (reply, from = state, taken = {}) => seatHead({ reply, ...takeSeat(from, taken, reply) });
  assert.equal(head({ side: 'g', n: 2, id: 'k3f9a2' }), '빈 의자 2개가 찼습니다');
  assert.equal(head({ side: 'b', n: 5, id: 'k3f9a2' }, { ...state, bride: 113 }), '빈 의자 2개가 찼습니다');
  assert.equal(head({ side: 'b', n: 3, id: 'k3f9a2' }, { ...state, bride: 130 }), '손님 3명이 더 옵니다');
  assert.equal(head({ side: 'g', n: 1, id: 'k3f9a2' }, state, { k3f9a2: { s: 'g', n: 1 } }), '이미 넣은 답장입니다');
});

test('양가를 따로 세는 계약에서는 초대한 쪽의 빈 의자만 준다', () => {
  const split = { ...state, split: true, groom: 85, bride: 120 };
  assert.equal(takeSeat(split, {}, { side: 'g', n: 1, id: 'k3f9a2' }).after.emptySeats, 14);
  assert.equal(takeSeat(split, {}, { side: 'b', n: 1, id: 'k3f9a2' }).after.emptySeats, 15);
});

test('지금까지 받은 답장을 센다', () => {
  assert.equal(satWords({}), '아직 온 답장이 없습니다.');
  assert.equal(satWords({ a1b2c3: { s: 'g', n: 2 }, d4e5f6: { s: 'b', n: 1 } }), '지금까지 답장 2통으로 3명이 앉기로 했습니다.');
});

test('주고받는 글에는 주소와 할 일이 있고, 값은 없다', () => {
  const invite = inviteText('https://example.com/seat/?s=g');
  assert.match(invite, /‘앉을게요’를 눌러 주세요\.\nhttps:\/\/example\.com\/seat\/\?s=g$/);
  assert.doesNotMatch(invite, /\d+원|밥값|보증/);
  assert.match(seatReplyText(1, 'https://example.com/?sit=1'), /^앉을게요! .*\nhttps:\/\/example\.com\/\?sit=1$/);
  assert.match(seatReplyText(3, 'u'), /3명/);
});

test('날짜는 요일까지 읽어 준다', () => {
  assert.equal(weddingWords('2027-05-16'), '예식은 2027년 5월 16일 일요일입니다.');
  assert.equal(weddingWords(''), '');
});

test('빈 의자가 없으면 초대하지 않아도 된다', () => {
  assert.equal(emptyChairs({ ...state, bride: 130 }).emptySeats, 0);
});
