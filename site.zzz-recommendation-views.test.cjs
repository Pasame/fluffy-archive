const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const docs = require('./site/content.json');
const roster = require('./site/zzz-agents.json');
const { loadRecommendations } = require('./site/zzz-recommendation-data.cjs');

function fixture() {
  return {
    teams: [{
      id: 'fixture-team',
      name: '편성 검증 자료',
      reason: '격파와 지원을 이어 공격한다.',
      members: [
        { agentId: '1081', role: '강공', alternatives: [{ agentId: '1041', condition: '불 약점 대응' }] },
        { agentId: '1011', role: '격파' },
        { agentId: '1031', role: '지원' },
      ],
      variants: [{
        changes: [{ fromAgentId: '1081', toAgentId: '1061' }, { fromAgentId: '1011', toAgentId: '1071' }],
        condition: '두 슬롯을 함께 교체한다.',
      }],
    }],
    bosses: [{ id: 'fixture-boss', name: '보스 검증 자료', weaknesses: ['불'], tips: ['특정 패턴을 확인한다.'] }],
    rotations: [{
      id: 'fixture-period',
      mode: '모드 검증 자료',
      version: '3.3',
      label: '회차 검증 자료',
      start: '2026-11-11',
      end: '2026-12-01T16:00+09:00',
      encounters: [{
        id: 'fixture-encounter',
        bossId: 'fixture-boss',
        label: '전투 검증 자료',
        recommendations: [{ teamId: 'fixture-team', reason: '약점에 대응할 수 있다.' }],
      }],
    }],
  };
}

function load(data, options = {}) {
  return loadRecommendations({ docs, roster, data, ...options });
}

test('파일이 없으면 실제 입문 가이드의 편성이 나온다', () => {
  const root = path.join(os.tmpdir(), randomUUID());
  const { teams, bosses, rotations } = load(undefined, { root });
  const starter = docs.find(doc => doc.id === 'zzz-first-squad');
  assert.equal(teams.length, 1);
  assert.equal(teams[0].guideId, starter.id);
  assert.match(teams[0].reason, /엔비.*그로기.*니콜.*방어력.*빌리/);
  assert.deepEqual(teams[0].members.map(member => [member.agentId, member.role]),
    [['1081', '강공'], ['1011', '격파'], ['1031', '지원']]);
  assert.deepEqual({ bosses, rotations }, { bosses: [], rotations: [] });
  assert.deepEqual(load({}, { docs: [] }), { teams: [], bosses: [], rotations: [] });
  assert.throws(() => load({ rankedTeams: [] }), /teams, bosses, rotations/);
});

test('회차 추천은 편성 목록과 같은 ID를 보고 동일한 입문 편성을 한 번만 표시한다', () => {
  const data = fixture();
  data.teams[0].members.reverse();
  const result = load(data);
  const rotation = result.rotations[0];
  const encounter = rotation.encounters[0];
  const [team] = result.teams;
  assert.equal(result.teams.length, 1);
  assert.equal(team.id, encounter.recommendations[0].teamId);
  assert.equal(result.bosses[0].id, encounter.bossId);
  assert.equal(rotation.start, data.rotations[0].start);
  assert.equal(rotation.end, data.rotations[0].end);
  assert.deepEqual(team.members[2].alternatives, data.teams[0].members[2].alternatives);
  assert.deepEqual(team.variants, data.teams[0].variants);
});

test('확인된 기본 자료는 약점·추천·기간 정보가 비어 있어도 보존한다', () => {
  const data = fixture();
  delete data.rotations[0].encounters[0].recommendations;
  delete data.rotations[0].start;
  delete data.rotations[0].end;
  delete data.bosses[0].weaknesses;
  delete data.bosses[0].tips;
  const result = load({ bosses: data.bosses, rotations: data.rotations });
  const [rotation] = result.rotations;
  assert.deepEqual(result.bosses[0], { id: 'fixture-boss', name: '보스 검증 자료' });
  assert.deepEqual(rotation.encounters[0].recommendations, []);
  assert.ok(!Object.hasOwn(rotation, 'start') && !Object.hasOwn(rotation, 'end'));
  assert.equal(result.teams[0].guideId, 'zzz-first-squad');
});

test('없는 팀이나 보스 참조와 중복 자료를 거부한다', () => {
  const cases = [
    [data => { data.rotations[0].encounters[0].bossId = 'missing'; }, /정의되지 않은 보스/],
    [data => { data.rotations[0].encounters[0].recommendations[0].teamId = 'missing'; }, /정의되지 않은 편성/],
    [data => { data.bosses.push(data.bosses[0]); }, /bosses\.id.*중복/],
    [data => { data.teams.push({ ...data.teams[0], id: 'duplicate-composition' }); }, /teams\.members.*중복/],
    [data => { data.teams[0].members[1].agentId = '1081'; }, /members.*중복/],
  ];
  for (const [edit, error] of cases) {
    const data = fixture();
    edit(data);
    assert.throws(() => load(data), error);
  }
});

test('KST 회차 기간은 달력과 순서를 검사하고 날짜 정밀도를 유지한다', () => {
  for (const [start, end, error] of [
    ['2026-11-31', '2026-12-01', /실제 달력/],
    ['2026-11-11T13:00+08:00', '2026-12-01', /한국 시각/],
    ['2026-12-02', '2026-12-01T15:00+09:00', /종료는 시작보다/],
    ['2026-11-11T13:00+09:00', '2026-11-11T12:59:59+09:00', /종료는 시작보다/],
  ]) {
    const data = fixture();
    Object.assign(data.rotations[0], { start, end });
    assert.throws(() => load(data), error);
  }
  const data = fixture();
  data.rotations[0].start = '2026-11-11T13:00:00+09:00';
  data.rotations[0].end = '2026-11-11';
  assert.equal(load(data).rotations[0].end, '2026-11-11');
});

test('미출시·잘못된 대체와 연계 교체에서 발생하는 중복을 거부한다', () => {
  const futureRoster = { ...roster, agents: [...roster.agents, { id: '9991', released: '2026-12-03' }] };
  const cases = [
    [data => { data.teams[0].members[0].agentId = 1081; }, /문자열 ID/],
    [data => { data.teams[0].members[0].alternatives[0].agentId = '9991'; }, /미출시/],
    [data => { data.teams[0].members[0].alternatives[0].agentId = '1031'; }, /단독 대체/],
    [data => { data.teams[0].variants[0].changes[0].fromAgentId = '1041'; }, /기본 편성 슬롯/],
    [data => { data.teams[0].variants[0].changes.pop(); }, /슬롯 두 개 이상/],
    [data => { data.teams[0].variants[0].changes[0].toAgentId = '1031'; }, /variants\[0\].*중복/],
    [data => {
      data.teams[0].members[1].agentId = '1051';
      delete data.teams[0].variants;
      Object.assign(data.rotations[0], { start: '2025-10-15', end: '2025-11-01' });
    }, /회차 종료까지 출시되지 않은/],
  ];
  for (const [edit, error] of cases) {
    const data = fixture();
    edit(data);
    assert.throws(() => load(data, { roster: futureRoster }), error);
  }

  const data = fixture();
  data.teams[0].variants[0].changes[0].toAgentId = '1011';
  assert.doesNotThrow(() => load(data));
});
