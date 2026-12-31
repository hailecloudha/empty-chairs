import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveQuestion, groupLookup, onlyShown, priceClashes, recentWeeks, weekRecord, tally, hallIndex, looksLikeVenue, isVenueQuestion } from '../src/lib/derive.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/question-results.json', import.meta.url), 'utf8'));
const places = new Set(['관악', '구로', '구로구', '강남']);

test('답마다 무엇을 말했는지만 남기고 원문은 버린다', () => {
  const q = deriveQuestion(fixture, { placeNames: places });
  assert.equal(q.slug, 'wedding-venues-offer-value-money-ko');
  assert.equal(q.week_start, '2026-12-27');
  assert.equal(q.answers.length, 6);
  const claude = q.answers.find((a) => a.model_id === 'm-claude');
  assert.equal(claude.flags.guarantee, true);
  assert.equal(claude.flags.adjust, true);
  assert.ok(claude.snippets.guarantee.includes('보증인원'));
  const brief = q.answers.find((a) => a.model_id === 'm-nbrief');
  assert.equal(brief.flags.mealAmount, true);
  assert.equal(brief.flags.guarantee, false);
  assert.deepEqual(brief.halls, ['gana-wedding', 'dara-convention']);
  const json = JSON.stringify(q);
  assert.ok(!json.includes('통째로 들어가면 안 됩니다'), '원문 전체가 들어가면 안 된다');
  assert.ok(!json.includes('response_text'));
});

test('비었거나 실패한 답은 센 답에서 뺀다', () => {
  const q = deriveQuestion(fixture, { placeNames: places });
  assert.equal(q.answers.find((a) => a.model_id === 'm-gaio').status, 'empty');
  const t = tally([q.answers]);
  assert.equal(t.answers, 4, '글이 있는 답만 센다');
  assert.equal(t.flags.guarantee, 1);
  assert.equal(t.flags.meal, 2);
  assert.equal(t.flags.mealAmount, 1);
  assert.equal(t.flags.tickets, 0);
});

test('4주 동안 불린 횟수로 웨딩홀을 모으고 동네 이름은 뺀다', () => {
  const q = deriveQuestion(fixture, { placeNames: places });
  assert.deepEqual(q.halls.map((h) => h.slug), ['dara-convention', 'gana-wedding', 'aja-hall', 'basa-house'], '앞선 주에만 이름이 나온 곳(아자채플)도 넣는다');
  const dara = q.halls[0];
  assert.equal(dara.mentions, 7);
  assert.equal(dara.models, 3);
  assert.equal(dara.named_by.length, 3);
  assert.equal(dara.name, '다라컨벤션');
});

test('동네 이름과 웨딩홀 이름을 가른다', () => {
  assert.equal(looksLikeVenue('관악', places), false);
  assert.equal(looksLikeVenue('구로구', places), false);
  assert.equal(looksLikeVenue('강남권', places), false);
  assert.equal(looksLikeVenue('신도림역', places), false);
  assert.equal(looksLikeVenue('가나웨딩홀', places), true);
  assert.equal(looksLikeVenue('강남 더채플', places), true);
  assert.equal(looksLikeVenue('아펠가모', places), true);
  assert.equal(looksLikeVenue('', places), false);
});

test('예식장이 아닌 행사·서비스·업체 이름을 뺀다', () => {
  for (const n of ['벡스코 웨딩박람회', '더셜리 웨딩페어', '네이버 예약', '웨딩북', '다이렉트 결혼준비', '롯데백화점 창원점', '키나플라워', '더 플래너 이유웨딩', "서울시 '더 아름다운 결혼식'", '서울마이웨딩 (서울시 공공예식장 서비스)', '군인공제회', '여의도']) {
    assert.equal(looksLikeVenue(n, places), false, n);
  }
  for (const n of ['롯데백화점 부산본점 W웨딩시티', '서울시청 시민청', '용산가족공원 연못광장', '서울대학교 교수회관', '드레스가든', '제이오스티엘', '웨딩스퀘어']) {
    assert.equal(looksLikeVenue(n, places), true, n);
  }
});

test('답에서 읽은 숫자를 그 예식장에 붙인다', () => {
  const raw = structuredClone(fixture);
  raw.responses[1].response_text = '- **가나웨딩홀**: 최소 보증인원 200명, 식대는 1인 5만 5천 원입니다.\n- **다라컨벤션**: 역에서 가깝습니다.';
  const q = deriveQuestion(raw, { placeNames: places });
  const gana = q.halls.find((h) => h.slug === 'gana-wedding');
  assert.deepEqual(gana.said, [{ model_id: 'm-nbrief', guarantee: [200], price: [55000], about: false, quote: '가나웨딩홀: 최소 보증인원 200명, 식대는 1인 5만 5천 원입니다.' }]);
  assert.deepEqual(q.halls.find((h) => h.slug === 'dara-convention').said, []);
  assert.equal(hallIndex([q]).get('gana-wedding').said[0].question, q.slug);
});

test('주별 기록에는 깃발과, 덜 와도 낸다고 알려 준 문장만 남긴다', () => {
  const q = deriveQuestion(fixture, { placeNames: places });
  const rec = weekRecord([q]);
  assert.equal(rec.week_start, '2026-12-27');
  const list = rec.questions['wedding-venues-offer-value-money-ko'];
  assert.equal(list.length, 6);
  for (const a of list) {
    assert.deepEqual(Object.keys(a).sort(), a.flags?.pay ? ['flags', 'model_id', 'quote', 'status'] : ['flags', 'model_id', 'status']);
    if (a.quote) assert.ok(a.quote.length <= 90, a.quote);
  }
});

test('주별 기록에는 지역 묶음마다 AI가 말한 숫자의 가운데 값과 예식장 수만 남긴다', () => {
  const raw = structuredClone(fixture);
  raw.question.slug = 'halls--seoul-guro';
  raw.responses[1].response_text = '- **가나웨딩홀**: 최소 보증인원 200명, 식대는 1인 5만 5천 원입니다.\n- **다라컨벤션**: 역에서 가깝습니다.';
  const q = deriveQuestion(raw, { placeNames: places });
  const rec = weekRecord([q], (question) => (question === 'halls--seoul-guro' ? 'seoul' : null));
  const row = { guarantee: 200, halls: 1, mealPrice: 55000, priced: 1 };
  assert.deepEqual(rec.said, { national: row, seoul: row });
  const json = JSON.stringify(rec);
  assert.ok(!json.includes('gana-wedding') && !json.includes('가나웨딩홀'), '예식장 이름은 남기지 않는다');
});

test('같은 질문에 답한 AI끼리 식대가 어긋난 예식장만 이름을 남긴다', () => {
  const hall = (slug, ...said) => ({ slug, name: `${slug}홀`, mentions: 1, models: 1, named_by: [], said });
  const at = (model_id, price, about = false) => ({ model_id, guarantee: [], price, about, quote: '문장' });
  const questions = [
    { slug: 'q1', week_start: '2026-12-27', answers: [], halls: [hall('가', at('a', [48000]), at('b', [110000])), hall('나', at('a', [60000]), at('b', [60000])), hall('다', at('a', [70000]))] },
    { slug: 'q2', week_start: '2026-12-27', answers: [], halls: [hall('라', at('a', [58000]), at('b', [40000], true)), hall('다', at('b', [90000]))] },
  ];
  const got = priceClashes(questions);
  assert.equal(got.compared, 3, '질문이 다르면 견주지 않는다(다홀)');
  assert.deepEqual(got.rows.map((r) => [r.slug, r.question, r.gap]), [['가', 'q1', 62000], ['라', 'q2', 8001]]);
  assert.deepEqual(got.rows[0].low, { model_id: 'a', price: [48000], about: false });
  const rec = weekRecord(questions);
  assert.deepEqual(rec.clash, got);
  assert.ok(!JSON.stringify(rec).includes('나홀') && !JSON.stringify(rec).includes('문장'), '어긋나지 않은 곳의 이름과 문장은 남기지 않는다');

  const older = { ...rec, week_start: '2026-12-20', clash: { compared: 5, rows: [{ ...got.rows[1], gap: 9000 }] } };
  const r = recentWeeks([older, { ...rec, week_start: '2026-12-27' }, { week_start: '2026-12-13', questions: {} }]);
  assert.equal(r.clash.compared, 8);
  assert.equal(r.clash.count, 3);
  assert.deepEqual(r.clash.rows.map((c) => [c.slug, c.week_start, c.gap]), [['가', '2026-12-27', 62000], ['라', '2026-12-20', 9000]], '한 예식장은 가장 크게 벌어진 주만');
});

test('최근 4주의 기록을 더한다', () => {
  const answer = (model_id, on = {}) => ({ model_id, status: 'ok', flags: { guarantee: false, pay: false, adjust: false, sides: false, tickets: false, mealAmount: false, ...on } });
  const week = (week_start, ...list) => ({ week_start, questions: { q: list } });
  const records = [
    week('2026-12-27', answer('a', { guarantee: true }), answer('b')),
    week('2026-11-29', answer('a', { pay: true })), // 12월 27일 주까지 다섯 주라 빠집니다.
    week('2026-12-06', { ...answer('a', { guarantee: true, pay: true }), quote: '덜 와도 냅니다.' }, { model_id: 'b', status: 'error', flags: null }),
  ];
  const r = recentWeeks(records, 4);
  assert.deepEqual(r.weeks.map((w) => [w.week_start, w.answers, w.flags.pay]), [['2026-12-06', 1, 1], ['2026-12-27', 2, 0]]);
  assert.equal(r.from, '2026-12-06');
  assert.equal(r.to, '2026-12-27');
  assert.equal(r.total.answers, 3);
  assert.equal(r.total.flags.guarantee, 2);
  assert.equal(r.total.only, 1);
  assert.equal(r.total.silent, 1);
  assert.deepEqual(r.told, [{ week_start: '2026-12-06', slug: 'q', model_id: 'a', quote: '덜 와도 냅니다.' }]);
  assert.equal(r.models.get('a').answers, 2);
  assert.equal(r.models.get('b').answers, 1);
  assert.equal(recentWeeks([]), null);
});

test('네 주를 질문별로도 더하고, 주마다 AI가 말한 숫자의 가운데 값을 함께 넘긴다', () => {
  const answer = (on = {}) => ({ model_id: 'a', status: 'ok', flags: { guarantee: false, pay: false, adjust: false, sides: false, tickets: false, mealAmount: false, ...on } });
  const said = { seoul: { guarantee: 250, halls: 21, mealPrice: 88500, priced: 38 } };
  const r = recentWeeks([
    { week_start: '2026-12-20', questions: { q1: [answer({ pay: true }), answer()], q2: [answer()] } },
    { week_start: '2026-12-27', said, questions: { q1: [answer()], q2: [answer({ guarantee: true })] } },
  ]);
  assert.equal(r.questions.get('q1').answers, 3);
  assert.equal(r.questions.get('q1').flags.pay, 1);
  assert.equal(r.questions.get('q2').flags.pay, 0);
  assert.equal(r.questions.get('q2').flags.guarantee, 1);
  assert.equal(r.weeks[0].said, null, '옛 기록에는 가운데 값이 없다');
  assert.deepEqual(r.weeks[1].said, said);
});

test('여러 질문에 나온 홀을 한데 모은다', () => {
  const q1 = deriveQuestion(fixture, { placeNames: places });
  const other = structuredClone(fixture);
  other.question.slug = 'wedding-halls--seoul-guro';
  other.question.text = '구로구 웨딩홀 추천해 줘';
  other.question.region_id = 'r-guro';
  const q2 = deriveQuestion(other, { placeNames: places, region: { slug: 'seoul-guro', name: '서울 구로구' } });
  assert.equal(q2.region.slug, 'seoul-guro');
  const idx = hallIndex([q1, q2]);
  const gana = idx.get('gana-wedding');
  assert.equal(gana.name, '가나웨딩홀');
  assert.equal(gana.appearances.length, 2);
  assert.equal(gana.mentions, 14);
  assert.equal(gana.appearances[1].region.slug, 'seoul-guro');
  assert.ok(!idx.has('gwanak'));
});

test('웨딩홀을 묻는 질문만 고른다', () => {
  for (const s of ['가성비 좋은 웨딩홀은 어디인가요?', '유명한 호텔 웨딩홀 추천해 줘', '하객 밥이 맛있기로 소문난 웨딩홀 추천해 줘', '대관료 저렴한 공공 예식장 추천해 줘', '야외 웨딩홀 예쁜 곳 추천해 줘', '강남 웨딩홀 추천해 줘']) {
    assert.equal(isVenueQuestion(s), true, s);
  }
  for (const s of ['스드메 패키지 가격 합리적인 업체 추천해 줘', '스몰웨딩에 좋은 웨딩플래너는?', '비동행 웨딩플래너 업체 추천해 줘', '결혼식 한복 맞추기 좋은 한복 브랜드 어디야?', '청첩장 디자인 예쁜 업체 어디야?', '']) {
    assert.equal(isVenueQuestion(s), false, s);
  }
});

test('화면에 싣는 예식장만 저장하고, 모두 몇 곳이었는지는 남긴다', () => {
  const hall = (slug, said = []) => ({ slug, name: slug, mentions: 1, models: 1, named_by: ['m'], said });
  const answer = (...halls) => ({ model_id: 'm', status: 'ok', flags: {}, snippets: {}, halls, priced: 0 });
  const [a, b] = onlyShown([
    { slug: 'q1', answers: [answer('가', '나', '다', '라')], halls: [hall('가'), hall('나'), hall('다', [{ guarantee: [200], price: [] }]), hall('라')] },
    { slug: 'q2', answers: [answer('라', '마', '나')], halls: [hall('마'), hall('라'), hall('나')] },
  ], 1);
  assert.deepEqual(a.halls.map((h) => h.slug), ['가', '다'], '앞 한 곳과 숫자를 말한 곳');
  assert.deepEqual(a.answers[0].halls, ['가', '다']);
  assert.equal(a.hall_count, 4);
  assert.deepEqual(b.halls.map((h) => h.slug), ['마']);
  const [again] = onlyShown([a], 1);
  assert.equal(again.hall_count, 4, '지난 자료를 이어 쓸 때도 처음 센 수를 지킨다');
  const [c, d] = onlyShown([{ ...b, hall_count: undefined, halls: [hall('나'), hall('마')] }, { slug: 'q3', answers: [], halls: [hall('마'), hall('나')] }], 1);
  assert.deepEqual([c, d].map((q) => q.halls.length), [2, 2], '한 질문에서 앞에 든 곳은 다른 질문에서도 남긴다');
});

test('질문 이름으로 그 지역의 묶음을 찾고, 전국 질문이면 없다고 한다', () => {
  const groupOf = groupLookup([{ group: 'seoul', question: { slug: 'halls--seoul-guro' } }, { group: 'metro', question: { slug: 'halls--busan' } }]);
  assert.equal(groupOf('halls--seoul-guro'), 'seoul');
  assert.equal(groupOf('halls--busan'), 'metro');
  assert.equal(groupOf('halls'), null);
  assert.equal(groupLookup()('halls'), null);
});
