import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAnswer, FLAG_KEYS, FLAG_LABELS } from '../src/lib/mentions.mjs';

test('보증인원을 말한 답을 알아본다', () => {
  for (const s of [
    '계약 전에 최소 보증인원이 몇 명인지 확인하세요.',
    '보증 인원 150명부터 진행할 수 있습니다.',
    '지불보증 인원을 낮게 잡을 수 있는 홀입니다.',
    '보증인원수 조정이 가능한지 물어보세요.',
    'The minimum guarantee is 200 guests.',
  ]) assert.equal(readAnswer(s).flags.guarantee, true, s);
  for (const s of [
    '대관료가 저렴하고 역에서 가깝습니다.',
    '품질 보증 기간이 긴 업체입니다.',
    '하객 200명 규모의 홀입니다.',
  ]) assert.equal(readAnswer(s).flags.guarantee, false, s);
});

test('식대를 말했는지, 금액까지 말했는지 가른다', () => {
  const a = readAnswer('식대는 1인당 6만 원대로 알려져 있습니다.');
  assert.equal(a.flags.meal, true);
  assert.equal(a.flags.mealAmount, true);
  const b = readAnswer('식대가 합리적이라는 평이 많습니다.');
  assert.equal(b.flags.meal, true);
  assert.equal(b.flags.mealAmount, false);
  const c = readAnswer('뷔페 1인 58,000원부터입니다.');
  assert.equal(c.flags.mealAmount, true);
  const d = readAnswer('대관료 300만원, 주차 2시간 무료.');
  assert.equal(d.flags.meal, false);
  assert.equal(d.flags.mealAmount, false);
});

test('하객이 덜 와도 낸다고 알려 준 답을 알아본다', () => {
  // 실제 AI 답에 나온 말투들
  for (const t of [
    '실제로 올릴 하객 수보다 너무 높은 보증 인원으로 계약하면 안 오는 하객의 식사비까지 다 지불해야 하므로, 규모에 맞는 홀을 골라야 합니다.',
    '하객이 50명 안팎이라면 최소 보증인원이 150~200명 이상인 경우도 있어 사용하지 않는 식대까지 부담할 수 있습니다.',
    '고급 컨벤션홀은 최소보증 150~250명을 요구하는 경우가 있어 하객 수가 적으면 손해가 될 수 있습니다.',
    '하객 200명 기준으로 보증 250명 때문에 약 2,425만원으로 차이가 날 수 있습니다.',
    '하객이 적게 와도 보증인원만큼 식대를 내야 합니다.',
    '처음 계약할 때 하객 수를 너무 높게 잡으면 나중에 식대를 다 채우지 못해 남는 음식 비용을 지불해야 할 수 있습니다.',
  ]) assert.equal(readAnswer(t).flags.pay, true, t);
  for (const t of [
    '최소 보증인원과 식대를 꼭 확인하세요.',
    '최소 보증인원 부담이 적고 최대 350명까지 들어갑니다.',
    '하객 300명 기준으로 보증 250명, 약 1,900만원입니다.',
    '타지에서 오는 하객이 적으면 셔틀은 필요 없습니다.',
    '예상 하객 수보다 적을 때 감가 적용 여부를 확인하세요.',
    '상담 때 식대, 최소 보증인원, 대관료, 취소 위약금을 같은 기준으로 비교하세요.',
  ]) assert.equal(readAnswer(t).flags.pay, false, t);
});

test('숫자 범위나 붙여 쓴 말로 적은 보증인원도 알아본다', () => {
  for (const t of ['최소 보증 200~250명 / 최대 700명', '최소보증 150~250명을 요구합니다.', '200명 이상 보증 시 적용됩니다.']) assert.equal(readAnswer(t).flags.guarantee, true, t);
});

test('양가를 따로 세는지, 식권 정산을 말했는지 알아본다', () => {
  assert.equal(readAnswer('각보증인지 꼭 물어보세요.').flags.sides, true);
  assert.equal(readAnswer('양가 하객을 합산해 보증인원을 셉니다.').flags.sides, true);
  assert.equal(readAnswer('신랑 측과 신부 측 인원을 각각 보증해야 합니다.').flags.sides, true);
  assert.equal(readAnswer('신랑 신부 모두 만족한 홀입니다.').flags.sides, false);
  assert.equal(readAnswer('남은 식권은 정산해 줍니다.').flags.tickets, true);
  assert.equal(readAnswer('최소 보증 인원 미달 시 식권 대체 조건을 반드시 서면으로 확인하세요.').flags.tickets, true);
  // 식권이라는 낱말만 나오고 남은 식권 이야기가 아닌 말
  assert.equal(readAnswer('연회장 혼잡도나 식권 인원 제한 관련 안내 사항을 확인해 두세요.').flags.tickets, false);
  assert.equal(readAnswer('주차권을 넉넉히 줍니다.').flags.tickets, false);
});

test('보증인원을 줄일 수 있는지 말한 답을 알아본다', () => {
  assert.equal(readAnswer('보증인원은 예식 2주 전까지 조정할 수 있습니다.').flags.adjust, true);
  assert.equal(readAnswer('인원 변경이 어려운 곳도 있으니 확인하세요.').flags.adjust, true);
  assert.equal(readAnswer('보증인원 200명입니다.').flags.adjust, false);
  assert.equal(readAnswer('보증인원 감가·증원 조건을 확인하세요.').flags.adjust, true);
  assert.equal(readAnswer('최소 보증인원, 음료 포함 여부, 취소·변경 위약금도 확인하세요.').flags.adjust, false);
});

test('근거로 보여 줄 짧은 대목을 잘라 준다', () => {
  const long = '가성비를 따진다면 대관료만 보지 마세요. ' + '교통과 주차도 살펴야 합니다. '.repeat(6) +
    '특히 최소 보증인원이 250명인 홀은 하객이 적으면 부담이 큽니다. 식대는 따로 확인하세요.';
  const a = readAnswer(long);
  assert.equal(a.flags.guarantee, true);
  assert.ok(a.snippets.guarantee.includes('보증인원'));
  assert.ok(a.snippets.guarantee.length <= 90, `길이 ${a.snippets.guarantee.length}`);
  assert.equal(a.snippets.sides, undefined);
});

test('빈 답과 글이 아닌 값은 모두 거짓으로 읽는다', () => {
  for (const v of ['', null, undefined, 42]) {
    const a = readAnswer(v);
    for (const k of FLAG_KEYS) assert.equal(a.flags[k], false);
    assert.deepEqual(a.snippets, {});
  }
});

test('깃발마다 화면에 쓸 이름이 있다', () => {
  for (const k of FLAG_KEYS) assert.ok(FLAG_LABELS[k], k);
});

test('보증인원을 조율하거나 낮게 설정할 수 있다는 말도 조정으로 센다', () => {
  for (const s of ['중대형 컨벤션 | 보증인원 유연, 주차·연회 동선', '더휴 웨딩홀 | 강남권, 보증인원 낮게 설정 가능', '뷔페 사전 시식 불가, 보증인원 조율 필요']) {
    assert.equal(readAnswer(s).flags.adjust, true, s);
  }
  for (const s of ['보증 인원에 따라 대관료와 식대 견적이 크게 달라지므로, 상담을 통해 세부 조건을 조율하세요.', '소규모 인원도 유연하게 수용합니다.', '최소 보증인원 150명부터 계약이 가능합니다.']) {
    assert.equal(readAnswer(s).flags.adjust, false, s);
  }
});

// 2026년 12월 네 주치 답 1,608편에서 보증인원이 나온 문장 1,593개를 낱말 검색과 Claude로 훑어 찾은, 예전 규칙이 놓친 말투들
test('덜 와도 낸다는 말을 다르게 적은 답도 센다', () => {
  for (const t of [
    '참고: 보증인원은 실제 참석 하객 수와 무관하게 식대를 정산하는 최소 기준 인원이므로, 예상 하객 수에 맞춰 무리 없는 선으로 잡는 것이 안전합니다.',
    '실제 하객 수보다 보증 인원이 높으면 그 차액을 그대로 내야 합니다.',
    '최소 보증인원은 실제 하객이 적어도 식대를 내야 하는 기준이라서, 예상 하객 수와 가장 먼저 맞춰 보시는 게 좋습니다.',
    '하객이 보증 인원보다 적더라도 보증 인원만큼 식대를 내야 하므로, 보증 인원을 미리 확인하세요.',
    '다만 최소 이용 인원(250명) 미만으로 참석하셔도 250명분 비용이 발생합니다.',
    '보증 인원이 예상보다 높으면 식대가 많이 나올 수 있습니다.',
    '견적은 대략 식대 × (하객 수와 보증인원 중 큰 값) + 대관료 + 장식비로 어림할 수 있습니다.',
    '보증 인원은 최소 식대 지불을 위한 약속 숫자이므로, 실제 예상 하객 수를 고려하여 현실적으로 정하는 것이 중요합니다.',
    '하객 수에 비해 홀이 너무 크면 최소 보증인원 부담이 커지므로, 200명 안팎의 소형 웨딩홀이 식대 지출을 줄이는 데 유리합니다.',
    '한 자료에서 최소 보증 인원이 700명으로 적혀 있어 하객 수에 따라 부담이 크게 달라집니다.',
  ]) assert.equal(readAnswer(t).flags.pay, true, t);
});

test('비슷해 보여도 덜 왔을 때의 돈을 말하지 않은 문장은 세지 않는다', () => {
  for (const t of [
    '베뉴비안은 신풍역에서 가까우며 하객이 적어도 부담이 덜한 편이나, 예식 간격이 짧다는 특징이 있습니다.',
    '정찰제 식대로 예식 날짜나 인원에 관계없이 식대 가격이 정해져 있어 예산 관리가 용이합니다.',
    '하객이 적어도 200명은 되어야 해서 식대 부담이 있습니다.',
    '지하 통로로 바로 연결되어 날씨와 무관하게 하객들이 찾기 편하고, 주차 정산도 간단합니다.',
    '최소 보증 인원과 식대를 곱한 금액이 실제 식비가 되므로, 대관료만 보지 말고 총비용으로 비교하세요.',
    '일반 컨벤션홀 외에 보증인원 부담을 줄인 소규모 예식 공간도 운영합니다.',
    '식대 차이가 적더라도 하객 수가 많을 경우 총 예산 부담이 크므로 보증인원을 잘 정하세요.',
    '식대가 더 낮아도 최소 보증 인원이 많으면 실제 부담이 커질 수 있습니다.',
  ]) assert.equal(readAnswer(t).flags.pay, false, t);
});

test('보증인원을 낮춰 주거나 협상할 수 있다는 말도 조정으로 센다', () => {
  for (const t of [
    '견적과 보증인원 협상: 대관료와 식대는 성수기와 비수기에 따라 차이가 큽니다.',
    '뷔페 최소 보증인원은 250명이나 비수기나 일요일 오후 예식은 200명으로 조정 가능합니다.',
    '잔여 타임에 대해 보증인원 하향과 대관료·식대 할인 이벤트도 진행 중이라고 합니다.',
    '하객 수를 냉정하게 계산하여 최소 인원으로 계약 후 조율하는 것이 안전합니다.',
  ]) assert.equal(readAnswer(t).flags.adjust, true, t);
  for (const t of [
    '식대와 보증인원은 예식 시즌, 요일, 시간대 및 프로모션에 따라 변동될 수 있습니다.',
    '식대와 보증 인원 조건이 시즌과 시간대에 따라 유동적이므로 투어를 추천합니다.',
    '최소 보증인원은 200명이며, 대관료와 꽃장식, 주차 시간은 상담 때 조정 가능합니다.',
  ]) assert.equal(readAnswer(t).flags.adjust, false, t);
});

test('식대라는 말 없이 한 사람 밥값을 말한 답도 식대 금액으로 센다', () => {
  for (const t of [
    '일반적인 웨딩홀 식대 가이드로는 소형(50명 미만) 1인 약 6만~10만 원, 중형(100~150명) 8만~15만 원 선이 언급됩니다.',
    '한 후기에 따르면 음식은 1인당 3만원대 중반이며, 어린이 요금이 적용됩니다.',
    '공식 페이지에는 코스가 9만 9천 원부터 안내돼 있습니다.',
    '대관료는 400만~800만원, 1인당 식음료는 16만~22만원 수준입니다.',
    '| 트리폰즈 하우스 | 프라이빗 단독홀, 넓은 주차장, 뷔페 | 밝고 깔끔함, 통창 자연광 | 뷔페 (5만원대), 직접 요리한 음식 |',
    '웨스턴 메뉴 C코스 139,000원부터 시작합니다.',
  ]) assert.equal(readAnswer(t).flags.mealAmount, true, t);
  for (const t of [
    '뷔페 운영, 대관료 300만 원입니다.',
    '전문 웨딩홀의 식대와 대관 비용이 100~400만원 수준이라고 소개합니다.',
    '대관료와 식대 등을 합한 총액 1,950만 원부터로 표시되어 있습니다.',
    '토탈 웨딩상품은 169만 원이며 식사비는 별도예요.',
  ]) assert.equal(readAnswer(t).flags.mealAmount, false, t);
});
