// 한국소비자원 참가격 결혼서비스 통계(예식장 필수품목, 중간값)를 계산기 처음 숫자로 씁니다.
// 숫자와 출처는 data/kca/ 아래 파일에 있습니다.

export function kcaFrom(raw) {
  const [y, m] = String(raw.source.query_month).split('-');
  return {
    source: raw.source,
    month: raw.source.query_month,
    monthLabel: `${y}년 ${Number(m)}월`,
    basis: raw.hall.basis,
    groups: raw.hall.groups,
    members: raw.hall.group_members,
    membersNote: raw.hall.group_members_note,
    contract: raw.contract_average,
  };
}

/** "서울 강남구", "경기 성남시"처럼 시·도로 시작하는 이름에서 묶음 키를 찾습니다. */
export function groupOf(regionName, kca) {
  const first = String(regionName ?? '').trim().split(/\s+/)[0] ?? '';
  if (!first) return 'national';
  for (const [group, names] of Object.entries(kca.members)) {
    if (names.some((n) => first.startsWith(n))) return group;
  }
  return 'other';
}

export function defaultsFor(group, kca) {
  const g = kca.groups[group] ?? kca.groups.national;
  return {
    guarantee: g.min_guarantee,
    mealPrice: Math.round(g.meal_per_person_manwon * 10000),
    label: g.label,
  };
}
