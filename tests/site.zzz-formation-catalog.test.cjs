const assert = require('node:assert/strict');
const { test } = require('node:test');
const { formationCatalog } = require('../site/zzz-formation-catalog.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { generalTeam } = require('../site/zzz-boss-teams.cjs');
const { agents } = require('../site/zzz-agents.json');
const { profiles } = require('../site/zzz-agent-profiles.json');
const raw = require('../site/zzz-boss-teams.json');

const roster = new Map(agents.map(agent => [agent.id, agent]));
const profilesByAgent = new Map(profiles.map(profile => [profile.agentId, profile]));
const recommendations = loadRecommendations();
const current = new Map(raw.teams.map(team => [team.id, generalTeam(team)]).filter(([, team]) => team));
const origins = new Map(raw.teams.map(team => [team.id, team]));
const forAgent = id => formationCatalog({ agent: roster.get(id), agents, cards: recommendations.agentGuideTeams.get(id) });
const group = (catalog, id) => catalog.groups.find(group => group.id === id);
const groupCounts = catalog => Object.fromEntries(catalog.groups.map(item => [item.id, item.entries.length]));
const allEntries = catalog => catalog.groups.flatMap(item => item.entries);
const memberIds = team => team.members.map(member => member.agentId);

test('남궁우의 등록 격파 + 지원 18편성은 실제 10딜러의 강공·이상 특성만, 이상 연계는 실제 3이상만 제공한다', () => {
  const catalog = forAgent('1511');
  for (const [id, expectedTeams, expectedDealers, specialties] of [
    ['stun-support', 18, 10, ['강공', '이상']], ['anomaly', 3, 3, ['이상']],
  ]) {
    const family = group(catalog, id);
    assert.equal(family.mode, 'lead');
    assert.equal(family.entries.length, expectedTeams);
    const candidates = [...new Set(family.entries.map(({ picks }) => picks[0]))];
    assert.equal(candidates.length, expectedDealers);
    assert.deepEqual([...new Set(candidates.map(id => roster.get(id).specialty))].sort(), specialties);
    assert.ok(family.entries.every(({ team, picks }) => team.members[0].agentId === picks[0]));
  }
});

test('현재 자료실의 64명, 범용 548조와 별도 범용 근거가 있는 회차 1조를 빠짐없이 한 번씩 연결한다', () => {
  const all = new Set();
  const published = agents.filter(agent => agent.releaseStatus !== 'upcoming');
  assert.equal(published.length, 64);
  assert.equal(raw.teams.filter(team => team.scope === 'general').length, 548);
  assert.equal(current.size, 549);
  for (const agent of published) {
    const catalog = forAgent(agent.id);
    const expected = [...current.values()].filter(team => memberIds(team).includes(agent.id)).map(team => team.id);
    const entries = allEntries(catalog);
    assert.ok(expected.length, agent.name);
    assert.equal(catalog.agentId, agent.id);
    assert.equal(catalog.total, expected.length);
    assert.deepEqual(profilesByAgent.get(agent.id).teamIds, expected, agent.name + ' 육성의 편성 ID와 원본 순서');
    assert.deepEqual(entries.map(({ team }) => team.id).sort(), expected.sort(), agent.name);
    assert.equal(new Set(catalog.groups.map(item => item.label)).size, catalog.groups.length, agent.name);
    for (const item of catalog.groups) {
      assert.ok(item.entries.length > 0);
      assert.ok(item.fixedAgentIds.includes(agent.id));
      const tuples = new Map();
      for (const entry of item.entries) {
        const { team } = entry;
        all.add(team.id);
        assert.equal(new Set(memberIds(team)).size, 3, team.id);
        assert.ok(item.fixedAgentIds.every(id => memberIds(team).includes(id)), team.id);
        assert.deepEqual(team.members.map(({ agentId, role }) => ({ agentId, role })), current.get(team.id).members, team.id);
        assert.ok(team.sources.length > 0, team.id);
        assert.deepEqual(new Set(team.sources.map(({ id }) => id)),
          new Set([...current.get(team.id).sources, ...(current.get(team.id).guideSources || [])]), team.id);
        assert.equal(team.scope, 'general');
        const origin = origins.get(team.id);
        assert.equal(team.recordedScope, origin.scope === 'rotation' ? origin.scope : undefined);
        assert.equal(team.recordedRotationId, origin.rotationId);
        assert.equal(team.reason, current.get(team.id).rationale);
        assert.equal(team.formationNote, current.get(team.id).guideFormationNote);
        for (const picks of [entry.picks, ...(entry.alternatePicks || []), ...(entry.flexible ? [[...entry.picks].reverse()] : [])]) {
          assert.equal(picks.length, item.axes.length);
          assert.equal(new Set(picks).size, picks.length);
          assert.ok(picks.every(id => id !== agent.id && memberIds(team).includes(id)), team.id);
          const key = picks.join('/');
          assert.ok(!tuples.has(key) || tuples.get(key) === team.id, team.id);
          tuples.set(key, team.id);
        }
      }
    }
  }
  assert.deepEqual(all, new Set(current.keys()));
  assert.deepEqual(forAgent('1651'), { agentId: '1651', total: 0, groups: [] });
});

test('레미엘은 실제 3인을 풍화·혼돈·하이퍼로 구분하고 루멘은 등록된 다음 자리만 읽는다', () => {
  const catalog = forAgent('1581');
  assert.deepEqual(groupCounts(catalog), { 'remielle-vortex': 12, 'remielle-disorder': 12, 'remielle-hypercarry': 1 });
  const velina = group(catalog, 'remielle-vortex');
  assert.deepEqual(velina.fixedAgentIds, ['1581', '1561']);
  assert.deepEqual(velina.entries.slice(0, 2).map(({ team }) => team.id), ['promeia-anomaly', 'phoenix-triple']);
  assert.deepEqual(velina.entries.slice(0, 2).map(({ team }) => team.lumen.element), ['얼음', '불']);
  assert.ok(velina.entries.slice(2).every(({ team }) => team.lumen.agentId === '1561' && team.lumen.element === '바람'));
  const miyabiWind = velina.entries.find(({ team }) => team.id === 'guide-1091-1561-1581');
  assert.deepEqual(miyabiWind.picks, ['1091']);
  assert.ok(miyabiWind.team.sources.some(source => source.id === 'remielle-observed-wind'));
  const other = group(catalog, 'remielle-disorder');
  assert.ok(other.entries.every(entry => entry.flexible));
  assert.deepEqual(other.entries.filter(({ picks }) => picks.includes('1541')).map(({ picks }) => picks.find(id => id !== '1541')), ['1221', '1331', '1501', '1171']);
  assert.deepEqual(other.entries.filter(({ picks }) => picks.includes('1641')).map(({ picks }) => picks.find(id => id !== '1641')), ['1331']);
  const miyabiVivian = other.entries.find(({ team }) => team.id === 'guide-1091-1331-1581');
  assert.deepEqual(memberIds(miyabiVivian.team), ['1091', '1581', '1331']);
  assert.ok(miyabiVivian.team.sources.some(source => source.id === 'remielle-observed-miyabi'));
  const anomalyStun = ({ operation }) => operation === '2이상 + 격파';
  assert.deepEqual(velina.entries.filter(anomalyStun).map(({ team }) => [team.id, team.lumen.element]),
    [['guide-1511-1561-1581', '바람']]);
  assert.deepEqual(other.entries.filter(anomalyStun).map(({ team }) => [team.id, team.lumen.element]),
    [['guide-1091-1511-1581', '에테르']]);
  const [hyper] = group(catalog, 'remielle-hypercarry').entries;
  assert.deepEqual(memberIds(hyper.team), ['1411', '1511', '1581']);
  assert.equal(hyper.operation, '고투자 실전 예시');
  assert.match(hyper.team.reason, /추가 능력.*3이상 변이 보너스는 발동하지 않는다/);
  assert.deepEqual(hyper.team.lumen, { agentId: '1411', element: '물리' });
  assert.ok(hyper.team.sources.some(source => source.id === 'remielle-hypercarry-run'));
  for (const { team, operation } of allEntries(catalog)) {
    const i = team.members.findIndex(({ agentId }) => agentId === '1581');
    const next = team.members[(i + 1) % 3];
    assert.deepEqual(team.lumen, { agentId: next.agentId, element: next.element });
    assert.equal(team.members.filter(m => m.specialty === '이상').length, team.id === hyper.team.id ? 1 : anomalyStun({ operation }) ? 2 : 3);
    assert.ok(!['1581', '1641', '1171'].every(id => memberIds(team).includes(id)), team.id);
  }
});

test('트리거와 아스트라는 실제 기전부터 선택하고 그 안에 확인된 주력과 동료를 남긴다', () => {
  for (const [agentId, total, companionIds] of [['1361', 57, ['1211']], ['1311', 84, ['1391', '1481', '1621', '1571']]]) {
    const catalog = forAgent(agentId);
    assert.equal(catalog.total, total);
    assert.ok(catalog.groups.some(family => family.id === 'aftershock'));
    assert.ok(catalog.groups.some(family => family.id === 'paired-damage'));
    assert.ok(catalog.groups.some(family => family.id === 'anomaly'));
    const choices = group(catalog, 'stun-support');
    assert.equal(choices.mode, 'lead');
    assert.deepEqual(choices.axes.map(axis => axis.id), ['lead', 'companion']);
    assert.deepEqual(choices.entries.filter(({ picks }) => picks[0] === '1631').map(({ picks }) => picks[1]), companionIds);
  }
  const ben = forAgent('1121');
  const noLead = group(ben, 'other').entries.find(({ team }) => team.id === 'guide-1121-1301-1481');
  assert.deepEqual(noLead.picks, ['1301', '1481']);
  assert.deepEqual(noLead.team.members.map(m => m.roleKind), ['support', 'other', 'stun']);
  const trigger = group(forAgent('1361'), 'aftershock');
  const original = trigger.entries.find(({ team }) => team.id === 's0-aftershock');
  assert.deepEqual(original.team.members.map(m => m.roleKind), ['damage', 'stun', 'other']);
  assert.deepEqual(trigger.entries.map(({ picks }) => picks[0]), Array(trigger.entries.length).fill('1381'));
  assert.equal(group(forAgent('1311'), 'aftershock').entries[0].team.id, 's0-astra');
});

test('응원 에너지 운용은 AOD 아리아·남궁우를 고정하고 등록된 수나와 유즈하만 교체한다', () => {
  for (const id of ['1501', '1511']) {
    const family = group(forAgent(id), 'aod-aria');
    assert.equal(family.label, '응원 에너지');
    assert.deepEqual(family.entries.map(item => item.operation), ['AOD 3인', '유즈하 교체']);
    assert.deepEqual(new Set(family.fixedAgentIds), new Set(['1501', '1511']));
    assert.deepEqual(family.entries.map(({ team, picks }) => [team.id, ...picks]), [['angels', '1491'], ['aria-yuzuha', '1411']]);
    const transition = family.entries[1].transitions.find(option => option.fromTeamId === 'angels');
    assert.deepEqual(transition.slots, [3]);
    assert.match(transition.condition, /남궁우의 궁극기/);
  }
  assert.deepEqual(group(forAgent('1491'), 'aod-aria').entries.map(({ team }) => team.id), ['angels']);
  assert.deepEqual(group(forAgent('1411'), 'aod-aria').entries.map(({ team }) => team.id), ['aria-yuzuha']);
});

test('세베리안은 격파·지원의 유효한 여덟 조합, 두 자리 교체 근거, 두 독립 운용을 보존한다', () => {
  const catalog = forAgent('1631');
  assert.deepEqual(groupCounts(catalog), { 'stun-support': 8, 'double-stun': 1, 'pen-ratio': 1 });
  const standard = group(catalog, 'stun-support');
  const first = standard.entries[0];
  assert.equal(first.team.id, 'severian-roxy');
  assert.deepEqual(first.picks, ['1621', '1491']);
  assert.deepEqual(standard.entries.filter(({ picks }) => picks[1] === '1491').map(({ picks }) => picks[0]), ['1621', '1571']);
  for (const [stun, slots] of [['1621', [3]], ['1571', [2, 3]]]) {
    const astra = standard.entries.find(({ team }) => team.id === `guide-1311-${stun}-1631`);
    assert.deepEqual(astra.picks, [stun, '1311']);
    assert.deepEqual(astra.transitions.find(row => row.fromTeamId === first.team.id).slots, slots);
  }
  const dialyn = standard.entries.find(({ team }) => team.id === 'severian-dialyn');
  const transition = dialyn.transitions.find(row => row.fromTeamId === 'severian-roxy');
  assert.deepEqual(transition.slots, [2, 3]);
  assert.match(transition.condition, /록시와 수나를 다른 방/);
  assert.ok(transition.sources.some(source => source.id === 'da-clears'));
  assert.deepEqual(transition.changes.map(row => row.toAgentId), ['1481', '1211']);
  assert.equal(group(catalog, 'double-stun').entries[0].team.id, 'guide-1571-1621-1631');
  assert.equal(group(catalog, 'pen-ratio').entries[0].team.id, 'guide-1141-1211-1631');
});

test('엽빛나의 장막·궁극기·시드 운용과 로빈의 한 자리 주력 선택은 별도 조합이다', () => {
  const ye = forAgent('1431');
  assert.deepEqual(groupCounts(ye), { veil: 11, ultimate: 3, 'assault-swap': 3, other: 2 });
  const veil = group(ye, 'veil');
  const dualVeil = veil.entries.find(({ team }) => team.id === 'ye-veil');
  assert.deepEqual(dualVeil.picks, ['1491', '1341']);
  assert.deepEqual(dualVeil.alternatePicks, [['1341', '1491']]);
  assert.equal(dualVeil.team.members.find(m => m.agentId === '1341').specialty, '방어');
  assert.equal(dualVeil.team.members.find(m => m.agentId === '1341').roleKind, 'support');
  assert.ok(group(ye, 'ultimate').entries.every(({ team }) => memberIds(team).includes('1481')));
  assert.ok(group(ye, 'assault-swap').entries.every(({ team }) => memberIds(team).includes('1461')));

  const robin = forAgent('1661');
  assert.deepEqual(groupCounts(robin), { 'lead-shatter': 11, 'double-shatter': 1, 'no-stun': 1 });
  assert.deepEqual(group(robin, 'lead-shatter').entries.slice(0, 2).map(({ team, picks }) => [team.id, picks]), [
    ['sunbringer-roxy-robin', ['1601', '1621']], ['claret-roxy-robin', ['1611', '1621']],
  ]);
  assert.deepEqual(memberIds(group(robin, 'double-shatter').entries[0].team), ['1601', '1611', '1661']);
  assert.equal(group(robin, 'no-stun').entries[0].team.id, 'sunbringer-rina-robin');
});

test('단조의 예리·절상 지원이 무격파 2지원과 더블 단조를 덮지 않는다', () => {
  const sunbringer = forAgent('1601');
  assert.deepEqual(group(sunbringer, 'double-support').entries.map(({ team }) => team.id), ['sunbringer-rina-robin']);
  assert.ok(group(sunbringer, 'dual-shatter').entries.some(({ team }) => team.id === 'sunbringer-claret-robin'));
  assert.ok(group(sunbringer, 'shatter-support').entries.some(({ team }) => team.id === 'sunbringer-roxy-robin'));
  assert.ok(group(forAgent('1211'), 'double-support').entries.some(({ team }) => team.id === 'sunbringer-rina-robin'));
});

test('출처 없는 자유 합성, 같은 요원 중복, 열리지 않은 파티와 회차를 범용 카드에 섞지 않는다', () => {
  const agent = roster.get('1361');
  const base = {
    id: 'known', name: '등록', scope: 'general', members: [
      { agentId: '1381', role: '전기 여진 피해' }, { agentId: agent.id, role: '격파' }, { agentId: '1311', role: '빠른 지원' },
    ],
    variants: [{ teamId: 'invented', changes: [{ fromAgentId: '1311', toAgentId: '1451' }] }],
  };
  const cards = [
    base,
    { ...base, id: 'wrong-viewer', members: [base.members[0], base.members[2], { agentId: '1451', role: '지원' }] },
    { ...base, id: 'duplicate', members: [base.members[0], base.members[1], base.members[0]] },
    { ...base, id: 'future', members: [base.members[0], base.members[1], { agentId: '1651', role: '이상' }] },
    { ...base, id: 'old-only', scope: 'rotation' },
  ];
  const catalog = formationCatalog({ agent, agents, cards });
  assert.deepEqual(allEntries(catalog).map(({ team }) => team.id), ['known']);
  assert.equal(allEntries(catalog)[0].transitions, undefined);
});
