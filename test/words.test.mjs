import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyChairs } from '../src/lib/calc.mjs';
import { resultWords, ASKS, askLive, asksText, askText, backLines, daysBetween, replyText, inApp, roomWords, shareText, icsFor, moneyEm, showNote, showStart } from '../src/lib/words.mjs';

const base = { bride: 80, groom: 70, guarantee: 200, mealPrice: 60000 };
const words = (input) => resultWords(emptyChairs(input));

test('빈 의자가 있으면 개수와 값을 먼저 말한다', () => {
  const w = words(base);
  assert.equal(w.tone, 'empty');
  assert.equal(w.headline, '빈 의자 50개');
  assert.equal(w.money, '3,000,000원');
  assert.equal(w.how, '보증인원 200명보다 50명 적습니다. 한 명에 60,000원씩 냅니다.');
  assert.ok(w.whatif.some((s) => s.includes('열 명 중 한 명') && s.includes('3,900,000원')));
  assert.ok(w.whatif.some((s) => s.includes('10명') && s.includes('600,000원')));
  assert.ok(w.whatif.some((s) => s.includes('12,000,000원')), '식대 합계');
});

test('하객이 보증인원을 넘으면 빈 의자가 없다고 말하고 넘는 식대를 알려 준다', () => {
  const w = words({ ...base, bride: 120, groom: 110 });
  assert.equal(w.tone, 'ok');
  assert.equal(w.headline, '빈 의자 없음');
  assert.equal(w.money, '0원');
  assert.match(w.how, /30명/);
  assert.match(w.how, /1,800,000원/);
  assert.ok(w.whatif.some((s) => s.includes('열 명 중 한 명') && s.includes('1,380,000원')), '0.9배면 108+99=207명이라 빈 의자는 없고 식대만 23명분 준다');
});

test('따로 세는 계약이면 쪽마다 풀어 말하고 합쳐 셀 때와의 차이를 알려 준다', () => {
  const w = words({ ...base, bride: 130, groom: 70, split: true });
  assert.equal(w.headline, '빈 의자 30개');
  assert.equal(w.money, '1,800,000원');
  assert.match(w.how, /신랑 쪽/);
  assert.match(w.how, /30개/);
  assert.ok(w.whatif.some((s) => s.includes('합쳐서') && s.includes('1,800,000원')));
});

test('보증인원이 0이면 넣어 달라고 한다', () => {
  const w = words({ ...base, guarantee: 0 });
  assert.equal(w.tone, 'idle');
  assert.match(w.headline, /보증인원/);
  assert.deepEqual(w.whatif, []);
});

test('어린이 식대를 따로 받으면 그 돈을 알려 준다', () => {
  const w = words({ ...base, kids: 10, kidPrice: 30000, kidsSeparate: true });
  assert.ok(w.whatif.some((s) => s.includes('어린이 10명') && s.includes('300,000원')));
});

test('물어볼 질문은 세 가지이고 복사할 글로 만들 수 있다', () => {
  assert.equal(ASKS.length, 3);
  const t = asksText();
  for (const a of ASKS) assert.ok(t.includes(a.q));
  assert.match(t, /^웨딩홀 계약 전에 물어볼 것/);
  const s = shareText(emptyChairs(base), 'https://example.test/?b=80');
  assert.match(s, /빈 의자 50개/);
  assert.match(s, /3,000,000원/);
  assert.ok(s.endsWith('https://example.test/?b=80'));
});

test('보증인원 확정 날을 달력 파일로 만든다', () => {
  const ics = icsFor({ weddingDate: '2027-05-15', daysBefore: 14, url: 'https://example.test/' });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270501\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270502\r\n/);
  assert.match(ics, /SUMMARY:웨딩홀 보증인원 확정/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal(icsFor({ weddingDate: 'nope', daysBefore: 14 }), null);
});

test('금액 글자의 폭은 길이에 맞게 늘어난다', () => {
  assert.equal(moneyEm('0원'), 1.47);
  assert.equal(moneyEm('2,700,000원'), 5.59);
  assert.ok(moneyEm('225,000,000원') > moneyEm('19,360,000원'));
});

test('하객이 들어오기 전에는 몇 명으로 계약했고 몇 명이 오는지 말한다', () => {
  assert.equal(showStart(emptyChairs(base)), '보증인원 200명으로 계약했습니다. 하객 150명이 들어옵니다.');
  assert.equal(showStart(emptyChairs({ ...base, bride: 700, groom: 600, guarantee: 1500 })), '보증인원 1,500명으로 계약했습니다. 하객 1,300명이 들어옵니다.');
});

test('하객이 다 앉은 뒤에 남은 값을 말한다', () => {
  assert.equal(showNote(emptyChairs(base)), '하객 150명이 모두 앉아도 이 돈은 그대로 냅니다.');
  assert.equal(showNote(emptyChairs({ ...base, bride: 130, groom: 70, split: true })), '하객 200명이 모두 앉아도 이 돈은 그대로 냅니다.');
  assert.equal(showNote(emptyChairs({ ...base, bride: 120 , groom: 90 })), '하객 210명이 보증인원을 채웠습니다. 빈 의자값은 없습니다.');
});

test('하객이 보증인원을 넘을 것 같으면, 미리 올려도 식대가 줄지 않는다고 알려 준다', () => {
  const state = { bride: 150, groom: 120, guarantee: 250, mealPrice: 60000 };
  const tip = resultWords(emptyChairs(state)).whatif.find((s) => s.includes('올려도'));
  assert.ok(tip, '올리기 전에 볼 말이 있어야 한다');
  assert.ok(tip.includes('270명으로') && tip.includes('물어보세요'), tip);
  // 말한 그대로인지 계산으로 확인: 다 오면 같은 값, 덜 오면 올린 쪽이 더 냄
  const asIs = (bride) => emptyChairs({ ...state, bride }).mealTotal; const raised = (bride) => emptyChairs({ ...state, bride, guarantee: 270 }).mealTotal;
  assert.equal(raised(150), asIs(150));
  assert.ok(raised(140) > asIs(140));
});

test('올리라는 말로 읽힐 수 있는 곳에는 그 말을 넣지 않는다', () => {
  for (const state of [{ bride: 95, groom: 85, guarantee: 200, mealPrice: 60000 }, { bride: 100, groom: 100, guarantee: 200, mealPrice: 60000 }, { bride: 150, groom: 120, guarantee: 250, mealPrice: 60000, split: true }, { bride: 150, groom: 120, guarantee: 250, mealPrice: 0 }]) {
    assert.ok(!resultWords(emptyChairs(state)).whatif.some((s) => s.includes('올려도')), JSON.stringify(state));
  }
});

test('부모님께 보내는 글과 답장에는 쪽, 숫자, 주소가 들어간다', () => {
  const ask = askText('b', 'https://example.test/ask/?s=b');
  assert.ok(ask.includes('신부 쪽') && ask.endsWith('https://example.test/ask/?s=b'));
  const reply = replyText('g', 1200, 'https://example.test/?from=g&g=1200');
  assert.ok(reply.startsWith('신랑 쪽 하객은 1,200명쯤') && reply.endsWith('g=1200'));
});

test('부모님이 숫자를 고르는 동안 양가를 더한 수와 내는 돈을 말한다', () => {
  assert.equal(askLive(emptyChairs(base)), '양가를 더하면 150명입니다. 예식장에 약속한 200명보다 적어서, 오지 않은 50명의 식대 3,000,000원도 냅니다.');
  assert.equal(askLive(emptyChairs({ ...base, bride: 130 })), '양가를 더하면 200명입니다. 예식장에 약속한 200명을 채웠습니다.');
  const each = askLive(emptyChairs({ bride: 130, groom: 70, split: true, groomGuarantee: 100, brideGuarantee: 100, guarantee: 200, mealPrice: 60000 }));
  assert.ok(each.includes('양가를 따로 세는 계약이라') && each.includes('30명'), each);
});

test('날 수는 시간대와 상관없이 날짜로만 센다', () => {
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2027-03-01', '2027-02-28'), -1);
  assert.equal(daysBetween('2026-12-31', ''), null);
  assert.equal(daysBetween(undefined, '2027-01-01'), null);
});

test('다시 온 사람에게 지난 계산, 남은 날, 새로 받은 답을 말한다', () => {
  const result = emptyChairs(base);
  const told = { answers: 402, pay: 5 };
  const seen = { at: '2026-12-28', week: '2026-12-20', answers: 400, pay: 2 };
  const all = backLines({ today: '2027-01-05', seen, result, wedding: { weddingDate: '2027-02-14', daysBefore: 7 }, week: '2026-12-27', told });
  assert.deepEqual(all, [
    '지난번에 넣은 숫자로는 빈 의자 50개, 3,000,000원입니다.',
    '예식장에 마지막 인원을 알리는 날까지 33일 남았습니다.',
    '지난번에 보신 뒤 AI 답을 새로 받았습니다. 이번 주 402편 가운데 덜 와도 낸다고 알려 준 답은 5편입니다(그때는 400편 가운데 2편).',
  ]);
  // 처음 왔거나 같은 날 다시 열면 말하지 않습니다.
  assert.deepEqual(backLines({ today: '2027-01-05', seen: null, result, week: '2026-12-27', told }), []);
  assert.deepEqual(backLines({ today: '2026-12-28', seen, result, week: '2026-12-27', told }), []);
  // 알리는 날 당일, 지난 뒤, 예식이 끝난 뒤
  const on = (today) => backLines({ today, seen, wedding: { weddingDate: '2027-02-14', daysBefore: 7 } });
  assert.deepEqual(on('2027-02-07'), ['오늘은 예식장에 마지막 인원을 알리는 날입니다.']);
  assert.deepEqual(on('2027-02-10'), ['예식까지 4일 남았습니다. 예식장에 마지막 인원을 알리는 날은 지났습니다.']);
  assert.deepEqual(on('2027-03-01'), []);
});

test('다시 온 사람에게 초대에 답한 사람이 몇 명인지 말하고, 아무도 없으면 말하지 않는다', () => {
  const seen = { at: '2026-12-28', week: '2026-12-27' };
  const on = (seats) => backLines({ today: '2027-01-05', seen, seats });
  assert.deepEqual(on({ k3f9a2: { s: 'g', n: 2 }, p0q1z8: { s: 'b', n: 1 } }), ['지금까지 답장 2통으로 3명이 앉기로 했습니다.']);
  assert.deepEqual(on({}), []);
  assert.deepEqual(backLines({ today: '2027-01-05', seen }), []);
});

test('방에 놓는 의자의 말은 빈 의자면 수와 값, 초대장의 의자면 자리 이름만이다', () => {
  assert.deepEqual(roomWords({ count: 20, price: 67000 }, 3), { head: '빈 의자 3개', sum: '201,000원', tag: '67,000원', alt: '방에 빈 의자 20개를 놓은 화면. 1,340,000원' });
  assert.deepEqual(roomWords({ count: 2, head: '우리 자리', tag: '여기 앉을게요' }, 1), { head: '우리 자리', sum: '', tag: '여기 앉을게요', alt: '방에 의자 2개를 놓은 화면. 우리 자리' });
});

test('답장으로 받은 숫자는 어느 쪽 몇 명인지 알린다', () => {
  const lines = (known) => backLines({ today: '2027-01-05', seen: null, reply: { side: 'b', n: 100, known }, result: emptyChairs(base) });
  assert.deepEqual(lines(true), ['신부 쪽 하객 100명이라는 답장을 넣었습니다. 나머지는 이 기기에 적어 둔 숫자입니다.']);
  assert.ok(lines(false)[0].includes('예시 숫자'));
});

test('달력 파일에는 하객을 다시 세는 날과 확정하는 날이 들어가고, 그날 아침에 적어 둔 숫자로 가는 주소와 함께 알린다', () => {
  const url = 'https://example.test/?b=95&g=85&q=200&p=60000';
  const ics = icsFor({ weddingDate: '2027-05-15', daysBefore: 14, url, today: '2027-01-01' });
  const events = ics.split('BEGIN:VEVENT').slice(1);
  assert.equal(events.length, 2);
  assert.match(events[0], /DTSTART;VALUE=DATE:20270417\r\n[\s\S]*SUMMARY:하객 수 다시 세어 보기 \(예식 28일 전\)/);
  assert.match(events[1], /DTSTART;VALUE=DATE:20270501\r\n[\s\S]*SUMMARY:웨딩홀 보증인원 확정 \(예식 14일 전\)/);
  for (const e of events) {
    assert.ok(e.replace(/\r\n /g, '').includes(url), '적어 둔 숫자로 가는 주소가 없습니다');
    assert.match(e, /BEGIN:VALARM\r\nACTION:DISPLAY\r\n[\s\S]*TRIGGER:PT9H\r\nEND:VALARM/);
  }
  assert.equal(new Set(ics.match(/UID:.*/g)).size, 2);
  // 다시 세는 날이 이미 지났으면 확정하는 날만 넣습니다.
  assert.equal(icsFor({ weddingDate: '2027-05-15', daysBefore: 14, url, today: '2027-04-20' }).split('BEGIN:VEVENT').length - 1, 1);
});

test('다시 온 사람에게 AI가 말한 보증인원이 그사이 어떻게 바뀌었는지 알린다', () => {
  const seen = { at: '2026-12-28', week: '2026-12-20', answers: 402, pay: 5, said: { seoul: 235, metro: 200 } };
  const lines = (key, name, guarantee) => backLines({ today: '2027-01-05', seen, week: '2026-12-27', told: { answers: 402, pay: 5 }, said: { key, name, guarantee } }).join('\n');
  assert.match(lines('seoul', '서울', 250), /AI가 말한 서울 예식장의 보증인원 가운데 값은 235명에서 250명으로 바뀌었습니다\./);
  assert.match(lines('metro', '부산 등 광역시', 200), /AI가 말한 부산 등 광역시 예식장의 보증인원 가운데 값은 그대로 200명입니다\./);
  assert.ok(!lines('other', '그 밖의 지역', 200).includes('가운데 값'), '지난번 값을 모르면 말하지 않는다');
});

test('카카오톡, 네이버, 인스타그램 앱 안에서 열린 화면을 알아본다', () => {
  const inside = [
    'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410440',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/605.1 NAVER(inapp; search; 2000; 12.8.4; 15PRO)',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 330.0.0.40.92 (iPhone16,1; iOS 17_5; ko_KR)',
  ];
  const outside = [
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ];
  assert.deepEqual(inside.map(inApp), inside.map(() => true));
  assert.deepEqual(outside.map(inApp), outside.map(() => false));
});
