// Rules use the lineup's ordered slots, not whoever was on field most recently.
// Keep explicit position effects separate from normal switching, free targeting,
// role recommendations, and Remielle's existing Lumiflux display.
const base = '26b4ddcd045a1264d0a8ef3ef5a3a3e33cbe16ce';
const v34 = '20f2a252183db70a06bcd4efe80e3ec1e4a45492';
const koreanKit = (id, revision = base) =>
  `https://github.com/EnkaNetwork/API-docs/blob/${revision}/tooltip-data/zzz/KR/Avatars/${id}.json`;

const rules = {
  '1131': {
    direction: 'next', trigger: '깃발 펼치기 적중', effect: '빠른 지원 · 출전 시 공격력 전달',
    kit: koreanKit('1131'), guide: 'https://www.prydwen.gg/zenless/characters/soukaku',
  },
  '1141': {
    direction: 'previous', trigger: '포위 사냥 사용 가능 상태에서 얼음의 춤 적중', effect: '빠른 지원', potential: 6,
    kit: koreanKit('1141-6', v34), guide: 'https://www.prydwen.gg/zenless/characters/lycaon',
  },
  '1271': {
    direction: 'previous', trigger: '뇌정 참격-감전 마무리 또는 치안 판결 적중', effect: '빠른 지원 · 출전 시 실드·이상 마스터리',
    kit: koreanKit('1271'),
  },
  '1341': {
    direction: 'next', trigger: '장막 중 궁극기 후', effect: '빠른 지원',
    kit: koreanKit('1341'), guide: 'https://hoyobuild.com/en/zzz/characters/zhao',
  },
  '1351': {
    direction: 'previous', trigger: '직접 조작 중 사냥꾼의 걸음 강공격 적중', effect: '빠른 지원',
    kit: koreanKit('1351'),
  },
  '1361': {
    direction: 'previous', trigger: '저격 마무리·강화 특수·궁극기 적중', effect: '빠른 지원',
    kit: koreanKit('1361'),
  },
  '1421': {
    direction: 'previous', trigger: '첩산진맥고 적중', effect: '빠른 지원 · 출전 시 활혈로 관입력 증가',
    kit: koreanKit('1421'), guide: 'https://www.prydwen.gg/zenless/characters/pan-yinhu',
  },
  '1481': {
    direction: 'previous', trigger: '고객 배웅! 시전 후', effect: '빠른 지원',
    detail: '앞자리 요원이 강공·명파라면 강화 특수 스킬 바위·가위·보!의 추가 피해도 그 요원 기준입니다.',
    kit: koreanKit('1481'), guide: 'https://www.prydwen.gg/zenless/characters/dialyn',
  },
  '1511': {
    direction: 'previous', trigger: '그로기·이상 상태의 적에게 극성 혼돈 발동', effect: '빠른 지원',
    kit: koreanKit('1511'),
  },
  '1561': {
    direction: 'previous', trigger: '윈드 시어·폭풍의 눈 또는 궁극기 시전', effect: '빠른 지원',
    kit: koreanKit('1561'),
  },
  '1571': {
    direction: 'previous', trigger: '동행하는 모자를 쓴 상태에서 일반 공격 홀드 · 모자 트릭 적중', effect: '빠른 지원',
    detail: '기본 5초당 1회. 약실 예열 80% 이상이면 재사용 대기시간 없이 콤보 스킬로 전환합니다.',
    placement: '딜러에게 넘기려면 노르마를 그 딜러 바로 뒤에 둡니다.',
    kit: koreanKit('1571'), guide: 'https://www.prydwen.gg/zenless/characters/norma',
  },
  '1641': {
    direction: 'next', trigger: '궁극기 수만 번의 소생', effect: '빠른 지원',
    kit: koreanKit('1641'),
  },
  '1661': {
    direction: 'next', trigger: '특수 스킬 직접 시전·궁극기 후 등', effect: '빠른 지원',
    kit: koreanKit('1661', v34), guide: 'https://www.prydwen.gg/zenless/characters/robin',
  },
};

function formationSeatNotes(members) {
  // These notes belong to a concrete, complete 3-agent formation.
  if (!Array.isArray(members) || members.length !== 3 ||
      members.some(member => !member?.agentId) || new Set(members.map(member => member.agentId)).size !== 3) return [];
  return members.flatMap(({ agentId }, index) => {
    if (!Object.hasOwn(rules, agentId)) return [];
    const rule = rules[agentId];
    const offset = rule.direction === 'previous' ? -1 : 1;
    const targetIndex = (index + offset + members.length) % members.length;
    return [{
      ...rule, agentId, from: index + 1, target: targetIndex + 1,
      targetId: members[targetIndex].agentId, wraps: Math.abs(targetIndex - index) > 1,
    }];
  });
}

module.exports = { formationSeatNotes };
