const assert = require('node:assert/strict')
const { test } = require('node:test')
const data = require('../site/zzz-boss-teams.json')
const { activeRotations, teamsForAgent, alternativesForTeam, battleGuide } = require('../site/zzz-boss-teams.cjs')
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs')
const { agentRecommendationContent } = require('../site/zzz-recommendation-views.cjs')
const { bossDetailPage } = require('../site/zzz-boss-atlas.cjs')
const calendar = require('../site/calendar.json')
const roster = require('../site/zzz-agents.json')
const day = /^\d{4}-\d{2}-\d{2}$/
const kst = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/
const elements = ['불', '얼음', '전기', '물리', '에테르', '바람']

function text(value, label) {
  assert.ok(typeof value === 'string' && value.trim(), label)
}

function unique(values, label) {
  assert.equal(new Set(values).size, values.length, label + ' 중복')
}

function index(rows, label) {
  unique(rows.map(row => row.id), label)
  for (const row of rows) assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, label)
  return new Map(rows.map(row => [row.id, row]))
}

function timestamp(value) {
  assert.match(value, kst, 'KST 시각')
  const local = new Date(Date.parse(value) + 9 * 3600000)
  assert.equal(local.toISOString().slice(0, 19), value.slice(0, 19), '유효한 일시')
  return Date.parse(value)
}

function attributes(values, label) {
  assert.ok(Array.isArray(values), label)
  unique(values, label)
  for (const value of values) assert.ok(elements.includes(value), label + ' ' + value)
}

function references(row, sources) {
  assert.ok(Array.isArray(row.sources) && row.sources.length, '출처 누락 ' + (row.id || row.teamId))
  unique(row.sources, '출처 참조')
  for (const id of row.sources) assert.ok(sources.has(id), '없는 출처 ' + id)
}

// A roster checked *after* maintenance cannot prove same-day availability before maintenance.
function rosterAt(catalog, cutoff, openings) {
  const date = cutoff.slice(0, 10)
  const openedAt = new Map(openings.map(row => [row.agentId, timestamp(row.at)]))
  return catalog.agents.filter(agent => {
    assert.match(agent.released, day)
    if (agent.releaseStatus === 'upcoming') return false
    if (agent.releaseAt) return timestamp(agent.releaseAt) <= timestamp(cutoff)
    if (agent.released !== date) return agent.released < date
    if (openedAt.has(agent.id)) return openedAt.get(agent.id) <= timestamp(cutoff)
    return timestamp(catalog.verifiedAt) <= timestamp(cutoff)
  })
}

function validate(db, catalog) {
  const cutoff = timestamp(db.verifiedAt)
  const generalVerifiedAt = db.generalVerifiedAt ?? db.verifiedAt
  const generalCutoff = timestamp(generalVerifiedAt)
  assert.ok(generalCutoff >= cutoff, '범용 편성 출처 확인 시각은 회차 기준 이후')
  const agents = index(rosterAt(catalog, db.verifiedAt, db.openingsOnCutoffDate), '도감 ID')
  const rosterCutoff = generalCutoff < timestamp(catalog.verifiedAt) ? generalVerifiedAt : catalog.verifiedAt
  const generalAgents = index(rosterAt(catalog, rosterCutoff, db.openingsOnCutoffDate), '범용 편성 도감 ID')
  const bosses = index(db.bosses, '보스 ID')
  const rotations = index(db.rotations, '회차 ID')
  const teams = index(db.teams, '파티 ID')
  const sources = index(db.sources, '출처 ID')
  const battles = db.rotations.flatMap(rotation => rotation.battles)
  unique([...bosses.keys(), ...rotations.keys(), ...teams.keys(), ...battles.map(b => b.id)], '공유 ID')
  references({ sources: db.verificationSources }, sources)
  unique(db.openingsOnCutoffDate.map(row => row.agentId), '당일 개방 ID')
  for (const row of db.openingsOnCutoffDate) {
    assert.equal(row.at.slice(0, 10), db.verifiedAt.slice(0, 10), '당일 개방 날짜')
    assert.equal(catalog.agents.find(agent => agent.id === row.agentId)?.released, row.at.slice(0, 10))
    references(row, sources)
  }
  for (const source of sources.values()) {
    text(source.label, '출처 제목')
    text(source.appliesTo, '출처 적용 버전·회차')
    assert.equal(new URL(source.url).protocol, 'https:', '출처 URL')
    assert.match(source.checkedOnKst.slice(0, 10), day, '출처 확인일')
    const sourceAt = source.checkedOnKst.length === 10
      ? source.checkedOnKst + 'T00:00:00+09:00' : source.checkedOnKst
    assert.ok(timestamp(sourceAt) <= generalCutoff, '기준 이후 확인일')
  }

  for (const boss of bosses.values()) {
    for (const key of ['name', 'variant', 'counter']) text(boss[key], boss.id + ' ' + key)
    if (boss.weaknesses === null || boss.resistances === null) text(boss.affinityNote, '고정 상성 미확인 사유')
    if (boss.weaknesses !== null) attributes(boss.weaknesses, '보스 약점')
    if (boss.resistances !== null) attributes(boss.resistances, '보스 내성')
    references(boss, sources)
  }

  const trios = new Set()
  for (const team of teams.values()) {
    text(team.name, team.id)
    text(team.rationale, '편성 근거 ' + team.id)
    assert.ok(['general', 'rotation'].includes(team.scope), '파티 범위')
    if (team.scope === 'general') assert.equal(team.rotationId, undefined, '범용 파티의 회차 귀속')
    else assert.ok(rotations.has(team.rotationId), '파티의 회차 참조')
    assert.equal(team.members.length, 3, '3인 파티')
    const ids = team.members.map(member => member.agentId)
    unique(ids, '파티 내 에이전트')
    const available = team.scope === 'general' ? generalAgents : agents
    for (const member of team.members) {
      assert.ok(available.has(member.agentId), '미출시 또는 없는 도감 ID ' + member.agentId)
      text(member.role, '슬롯 역할')
    }
    const signature = ids.slice().sort().join(',')
    assert.ok(!trios.has(signature), '동일 3인 편성 ' + signature)
    trios.add(signature)
    references(team, sources)
    if (team.bangboo) {
      text(team.bangboo.name, '방부 이름')
      text(team.bangboo.condition, '방부 조건')
      references(team.bangboo, sources)
    }
    const options = team.alternatives || []
    unique(options.map(option => option.teamId), '대체 편성')
    for (const option of options) {
      const other = teams.get(option.teamId)
      assert.ok(other, '대체 파티 참조')
      assert.ok(other.scope === 'general' || other.rotationId === team.rotationId, '대체 파티의 적용 회차')
      for (const member of other.members) assert.ok(available.has(member.agentId), '대체 편성 출시 범위')
      text(option.condition, '대체 조건')
      references(option, sources)
      const changed = other.members.flatMap((m, i) => m.agentId === ids[i] ? [] : [i + 1])
      assert.ok(changed.length === 1 || changed.length === 2, '한 자리 또는 두 자리 교체')
      assert.deepEqual(option.slots, changed, '대체 슬롯과 실제 편성 차이')
    }
  }

  for (const rotation of rotations.values()) {
    references(rotation, sources)
    text(rotation.version, '게임 버전')
    assert.ok(Number.isInteger(rotation.phase) && rotation.phase > 0, '기수')
    assert.ok(timestamp(rotation.start) < timestamp(rotation.end), '회차 기간')
    const effects = index(rotation.effects, '같은 회차의 효과 ID')
    for (const effect of effects.values()) {
      text(effect.name, '효과 이름')
      text(effect.description, '효과 내용')
      references(effect, sources)
    }
    const isAssault = rotation.kind === 'deadly-assault'
    assert.ok(isAssault || rotation.kind === 'shiyu-critical', '콘텐츠 종류')
    const positions = []
    for (const battle of rotation.battles) {
      assert.match(battle.id, /^[a-z0-9-]+$/, '전투 ID')
      references(battle, sources)
      if (battle.bossId !== null) assert.ok(bosses.has(battle.bossId), '없는 보스 ' + battle.bossId)
      if (isAssault) {
        assert.ok(battle.bossId && ['시련', '절망'].includes(battle.difficulty), '강습전 상대·난이도')
        assert.ok(Number.isInteger(battle.position) && battle.position > 0, '강습전 위치')
        positions.push(battle.difficulty + battle.position)
        text(battle.modifier, '회차별 상대 효과')
        text(battle.score, '조작 점수 조건')
      } else {
        assert.ok(Number.isInteger(battle.frontier) && battle.frontier > 0, '방어 지점')
        assert.ok(battle.side ? ['front', 'back'].includes(battle.side) && battle.room === undefined :
          Number.isInteger(battle.room) && battle.room > 0, '전후반 또는 방')
        positions.push([battle.frontier, battle.side || battle.room].join('/'))
        assert.ok(Array.isArray(battle.otherEnemies) && (battle.bossId || battle.otherEnemies.length), '적 명단')
        unique(battle.otherEnemies, '지점 적')
        for (const enemy of battle.otherEnemies) text(enemy, '적 이름')
        attributes(battle.recommendedAttributes, '지점 권장 속성')
        attributes(battle.resistances, '지점 내성')
      }
      if (battle.affinity) {
        assert.ok(battle.bossId, '상성 변경 대상')
        attributes(battle.affinity.weaknesses, '전투 약점')
        attributes(battle.affinity.resistances, '전투 내성')
      }
      assert.equal(battle.effectMode, isAssault ? 'choose-one' : 'fixed', '선택 또는 고정 효과')
      assert.ok(battle.effectIds.length, '전투 효과')
      unique(battle.effectIds, '전투 효과 참조')
      for (const id of battle.effectIds) assert.ok(effects.has(id), '이번 회차에 없는 효과 ' + id)
      assert.ok(battle.recommendations.length, '전투 추천 누락')
      unique(battle.recommendations.map(rec => rec.teamId), '전투 추천')
      for (const rec of battle.recommendations) {
        const team = teams.get(rec.teamId)
        assert.ok(team, '전투의 파티 참조 ' + rec.teamId)
        assert.ok(team.scope === 'general' || team.rotationId === rotation.id, '다른 회차의 한정 파티')
        for (const { agentId } of team.members) {
          const agent = agents.get(agentId)
          assert.ok(agent, '회차 스냅샷 기준 미출시 ' + agentId)
          const opening = db.openingsOnCutoffDate.find(row => row.agentId === agentId)
          assert.ok(Date.parse(opening?.at || agent.released + 'T00:00:00+09:00') < Date.parse(rotation.end),
            '회차 종료 이후 출시 ' + agentId)
        }
        text(rec.reason, '전투별 추천 이유')
        assert.ok(['clear', 'guide', 'interaction'].includes(rec.evidence), '추천 근거 유형')
        if (rec.evidence !== 'interaction' || rec.sources) references(rec, sources)
      }
    }
    unique(positions, '회차 내 전투 위치')
  }
  return { agents, generalAgents, teams, bosses, rotations, battles }
}

const da = 'zzz-33-deadly-assault-20261120'
const sd = 'zzz-33-shiyu-defense-20261127'

test('출처·슬롯·회차를 검증하고, 기준 시각의 도감 전체를 범용 편성에서 찾는다', () => {
  const { agents, generalAgents, bosses, rotations, teams, battles } = validate(data, roster)
  for (const agent of generalAgents.values()) assert.ok(teamsForAgent(data, agent.id).length, agent.name + ' 범용 편성')
  for (const rotation of rotations.values()) {
    const schedule = calendar.events.find(event => event.id === rotation.id)
    if (schedule) assert.deepEqual([rotation.start, rotation.end], [schedule.start, schedule.end])
  }
  console.log(`범용 도감 ${generalAgents.size}명 · 회차 기준 도감 ${agents.size}명 · 회차 ${rotations.size}개 · 전투 ${battles.length}개 · 보스 ${bosses.size}종 · 파티 ${teams.size}개`)
})

test('3.4 범용 편성과 3.3 전투 기록에 서로 다른 출시·출처 기준을 적용한다', () => {
  const { agents, generalAgents } = validate(data, roster)
  assert.equal(agents.size, 62)
  assert.equal(generalAgents.size, 64)
  for (const id of ['1601', '1661']) {
    assert.ok(!agents.has(id) && generalAgents.has(id))
    assert.ok(teamsForAgent(data, id).every(team => team.scope === 'general'))
  }
  assert.ok(!generalAgents.has('1651'))
  assert.deepEqual(teamsForAgent(data, '1651'), [])
  const newer = 'sunbringer-roxy-robin'
  const changed = structuredClone(data)
  assert.ok(loadRecommendations({ data }).teams.some(t => t.id === newer))
  changed.rotations[0].battles[0].recommendations[0].teamId = newer
  assert.throws(() => loadRecommendations({ data: changed }), /회차 종료까지 출시되지 않은/)
  const futureSource = structuredClone(data)
  const nextSecond = new Date(timestamp(futureSource.generalVerifiedAt) + 1000)
  futureSource.sources.find(s => s.id === 'guide-1601-34').checkedOnKst =
    nextSecond.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', 'T') + '+09:00'
  assert.throws(() => loadRecommendations({ data: futureSource }), /확인 기준 이후 출처/)
  const newerEvidence = structuredClone(data)
  const laterDate = nextSecond.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', 'T') + '+09:00'
  newerEvidence.generalVerifiedAt = laterDate
  newerEvidence.sources.find(s => s.id === 'guide-1601-34').checkedOnKst = laterDate
  assert.ok(loadRecommendations({ data: newerEvidence }).teams.some(t => t.id === newer), '도감 확인 이후 수집한 범용 편성 출처를 별도로 인정한다')
  const futureAgent = structuredClone(data)
  futureAgent.teams.find(t => t.id === newer).members[0].agentId = '1651'
  assert.throws(() => loadRecommendations({ data: futureAgent }), /미출시/)
  const lateRoster = { ...roster, verifiedAt: '2027-01-02T00:00:00+09:00' }
  futureAgent.generalVerifiedAt = lateRoster.verifiedAt
  assert.throws(() => loadRecommendations({ data: futureAgent, roster: lateRoster }), /미출시/)
  const boundaryDay = new Date(timestamp(data.generalVerifiedAt) + 86400000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
  const newlyReleased = { id: '9991', name: '출시 경계 검증', released: boundaryDay, releaseAt: boundaryDay + 'T09:00:00+09:00' }
  const knownAt = { ...roster, agents: [...roster.agents, newlyReleased] }
  const testRelease = structuredClone(data)
  const releaseTeam = { ...testRelease.teams.find(t => t.id === newer), id: 'release-boundary', alternatives: [] }
  releaseTeam.members = releaseTeam.members.map((member, i) => i === 0 ? { ...member, agentId: newlyReleased.id } : member)
  testRelease.teams.push(releaseTeam)
  testRelease.generalVerifiedAt = boundaryDay + 'T10:00:00+09:00'
  assert.throws(() => loadRecommendations({ data: testRelease, roster: knownAt }), /미출시/, '팀 근거가 더 늦어도 앞선 도감 확인 시각을 넘겨 출시 판단하지 않는다')
  testRelease.generalVerifiedAt = boundaryDay + 'T08:59:59+09:00'
  assert.throws(() => loadRecommendations({ data: testRelease, roster: { ...knownAt, verifiedAt: boundaryDay + 'T10:00:00+09:00' } }), /미출시/, '도감이 더 늦어도 앞선 팀 근거 시각을 넘겨 출시 판단하지 않는다')
  testRelease.generalVerifiedAt = boundaryDay + 'T09:00:00+09:00'
  assert.ok(loadRecommendations({ data: testRelease, roster: { ...knownAt, verifiedAt: boundaryDay + 'T10:00:00+09:00' } }).teams.some(t => t.id === releaseTeam.id))
})

test('개인 추천은 최신 대체를 보존하고 회차 추천은 당시 사용 가능한 대체만 표시한다', () => {
  const fixture = structuredClone(data)
  const main = fixture.teams.find(t => t.id === 'claret-sharp')
  const originalVariant = fixture.teams.find(t => t.id === 'claret-norma')
  fixture.teams = [main, originalVariant]
  main.alternatives = main.alternatives.filter(option => option.teamId === originalVariant.id)
  originalVariant.alternatives = (originalVariant.alternatives || []).filter(option => option.teamId === main.id)
  fixture.teamFamilies = [{ primaryTeamId: main.id, variantTeamIds: [originalVariant.id] }]
  delete fixture.agentTeamChoices
  for (const rotation of fixture.rotations) {
    for (const battle of rotation.battles) battle.recommendations = battle.recommendations.filter(r => r.teamId === main.id)
  }
  const rotation = fixture.rotations.find(r => r.id === da)
  const change = (id, replacements, sources = ['skill-1611']) => {
    const members = main.members.map((m, i) => ({ ...m, agentId: replacements[i + 1] || m.agentId }))
    fixture.teams.push({ id, name: id, scope: 'general', members, rationale: '대체 시점 검증', sources })
    main.alternatives.push({ teamId: id, slots: Object.keys(replacements).map(Number), condition: id, sources })
    fixture.teamFamilies[0].variantTeamIds.push(id)
  }
  change('fixture-live-single', { 3: '1661' })
  change('fixture-live-linked', { 1: '1601', 2: '1571' })
  const latestSource = { id: 'fixture-post-snapshot', label: '스냅샷 이후에 확인된 최신 조합',
    url: 'https://example.com/verified-later', checkedOnKst: '2026-12-02T12:00:00+09:00' }
  fixture.sources.push(latestSource)
  change('fixture-late-evidence', { 2: '1131' }, [latestSource.id])

  const opens = '2026-12-01T06:00:00+09:00'
  const nearBoundary = { id: '9991', name: '회차 종료에 개방', released: '2026-12-01', releaseAt: opens,
    portrait: roster.agents[0].portrait }
  const testRoster = { ...roster, agents: [...roster.agents, nearBoundary] }
  rotation.end = opens
  change('fixture-at-close', { 3: nearBoundary.id })

  const recommendations = loadRecommendations({ data: fixture, roster: testRoster })
  const shared = recommendations.teams.find(t => t.id === main.id)
  const variants = t => [...t.members.flatMap(m => m.alternatives), ...(t.variants || [])].map(option => option.teamId)
  assert.deepEqual(new Set(variants(shared)), new Set([
    'claret-norma', 'fixture-live-single', 'fixture-live-linked', 'fixture-late-evidence', 'fixture-at-close',
  ]))
  const match = r => r.encounters.flatMap(encounter => encounter.recommendations).find(rec => rec.teamId === main.id)
  const early = match(recommendations.rotations.find(r => r.id === da))
  const later = match(recommendations.rotations.find(r => r.id === sd))
  assert.deepEqual(variants(early.teamSnapshot), ['claret-norma'])
  assert.deepEqual(variants(later.teamSnapshot), ['claret-norma', 'fixture-at-close'])
  assert.notStrictEqual(early.teamSnapshot, shared)

  const options = { recommendations, agents: testRoster.agents, prefix: '', escape: String }
  const profile = agentRecommendationContent({ ...options, agent: roster.agents.find(a => a.id === '1611') })
  assert.match(profile, /data-zzz-formation-template="fixture-live-single"/)
  assert.doesNotMatch(profile, /data-zzz-formation-template="fixture-live-linked"/)
  assert.match(profile, /fixture-late-evidence/)
  const retained = agentRecommendationContent({ ...options, agent: roster.agents.find(a => a.id === '1211') })
  assert.match(retained, /data-zzz-formation-template="fixture-live-linked"/)
  const boss = recommendations.bosses.map(row => bossDetailPage({ ...options, bossId: row.id })).join('')
  assert.doesNotMatch(boss, /fixture-live|fixture-late-evidence|data-zzz-team-alternative="1661"/)
  assert.match(boss, /data-zzz-team-alternative="1571" data-zzz-replaces="1621"/)
  assert.equal([...boss.matchAll(/data-zzz-team-alternative="9991"/g)].length, 1)
})

test('회차는 KST 시작 순간을 포함하고 종료 순간을 제외한다', () => {
  for (const rotation of data.rotations) {
    const active = time => activeRotations(data, time).includes(rotation)
    assert.equal(active(Date.parse(rotation.start) - 1), false)
    assert.equal(active(rotation.start), true)
    assert.equal(active(Date.parse(rotation.end) - 1), true)
    assert.equal(active(rotation.end), false)
    assert.equal(active(Date.parse(rotation.end) + 1), false)
  }
  const ids = time => activeRotations(data, time).map(rotation => rotation.id)
  assert.deepEqual(ids(data.verifiedAt), [da, sd])
  assert.deepEqual(ids('2026-12-01T20:00:00Z'), [sd])
  assert.deepEqual(ids('2026-12-11T05:00:00+09:00'), [])
})

test('별도 획득 버전의 ID와 점검 전후 도감의 당일 출시를 구분한다', () => {
  const names = new Map(roster.agents.map(agent => [agent.id, agent.name]))
  assert.deepEqual(['1011', '1381', '1081', '1531'].map(id => names.get(id)),
    ['엔비 데마라', '0호·엔비', '빌리 키드', '스타라이트·빌리'])
  const includes = (id, teamId) => teamsForAgent(data, id).some(t => t.id === teamId)
  for (const [regular, other, baseTeam, otherTeam] of [
    ['1011', '1381', 'hares', 's0-aftershock'], ['1081', '1531', 'hares', 'starlight-rupture']
  ]) {
    assert.ok(includes(regular, baseTeam) && !includes(regular, otherTeam))
    assert.ok(includes(other, otherTeam) && !includes(other, baseTeam))
  }
  const updated = { verifiedAt: '2026-12-02T12:00:00+09:00', agents: [
    ...roster.agents, { id: '9991', released: '2026-12-02' }, { id: '9992', released: '2026-12-03' }
  ] }
  const openings = [{ agentId: '9991', at: '2026-12-02T11:30:00+09:00' }]
  assert.ok(!rosterAt(updated, data.verifiedAt, openings).some(a => a.id === '9991'))
  assert.ok(!rosterAt(updated, '2026-12-02T11:29:59+09:00', openings).some(a => a.id === '9991'))
  assert.ok(rosterAt(updated, openings[0].at, openings).some(a => a.id === '9991'))
  assert.ok(!rosterAt(updated, updated.verifiedAt, openings).some(a => a.id === '9992'))
})

test('모든 전투와 대체안은 등록된 하나의 3인 편성을 그대로 반환한다', () => {
  for (const rotation of data.rotations) {
    for (const battle of rotation.battles) {
      const guide = battleGuide(data, rotation.id, battle.id)
      assert.equal(guide.boss?.id ?? null, battle.bossId)
      for (const { team, reason } of guide.recommendations) {
        assert.ok(reason)
        for (const { agentId } of team.members) assert.ok(teamsForAgent(data, agentId, rotation.id).includes(team))
      }
    }
  }
  const claret = teamsForAgent(data, '1611').find(team => team.id === 'claret-sharp')
  for (const [rotation, battle] of [[da, 'da-20261120-trial-2'], [sd, 'sd-20261127-5-2']]) {
    const guide = battleGuide(data, rotation, battle)
    assert.strictEqual(guide.recommendations[0].team, claret)
  }
  const options = alternativesForTeam(data, 'severian-roxy').filter(o => ['severian-norma', 'severian-dialyn'].includes(o.team.id))
  assert.deepEqual(options.map(o => o.slots), [[2], [2, 3]])
  assert.deepEqual(options.map(o => o.team.members.map(m => m.agentId)),
    [['1631','1571','1491'], ['1631','1481','1211']])
  for (const team of data.teams) {
    for (const option of alternativesForTeam(data, team.id)) {
      assert.ok(data.teams.includes(option.team))
      assert.equal(option.team.members.length, 3)
    }
  }
})

test('같은 보스의 다음 회차에는 이전 효과·상성·한정 추천이 따라오지 않는다', () => {
  const first = battleGuide(data, da, 'da-20261120-despair-1')
  assert.deepEqual(first.bossAffinity, { weaknesses: ['불', '바람'], resistances: [] })
  assert.deepEqual(first.boss.weaknesses, [])
  const nextRotation = { id: 'other-season', effects: [{ id: 'new', name: '새 효과' }], battles: [
    { id: 'return', bossId: first.boss.id, effectIds: ['new'], recommendations: [] }
  ] }
  const db = { ...data, rotations: [...data.rotations, nextRotation] }
  const next = battleGuide(db, nextRotation.id, 'return')
  assert.strictEqual(next.boss, first.boss)
  assert.deepEqual(next.effects, nextRotation.effects)
  assert.deepEqual(next.recommendations, [])
  assert.equal(next.battle.score, undefined)
  assert.deepEqual(next.bossAffinity, { weaknesses: [], resistances: [] })
  assert.equal(battleGuide(db, nextRotation.id, first.battle.id), null)
  assert.equal(battleGuide(db, 'missing', 'return'), null)
  assert.deepEqual(alternativesForTeam(db, 'missing'), [])
  for (const cycle of [undefined, sd, da]) {
    const found = teamsForAgent(data, '1591', cycle).find(t => t.id === 'sigrid-roxy-trial')
    if (cycle === undefined) {
      assert.equal(found.scope, 'general')
      assert.deepEqual(found.sources, data.teams.find(t => t.id === found.id).generalGuide.sources)
    } else assert.equal(found?.scope, cycle === da ? 'rotation' : undefined)
  }
})

test('3.3 제3기 15개 전투의 배치와 한 번에 출전 가능한 조합을 대조한다', () => {
  const trials = data.rotations.find(r => r.id === da).battles
  assert.deepEqual(trials.map(b => [b.difficulty, b.position, b.bossId]), [
    ['시련', 1, 'infernal-revenant'], ['시련', 2, 'kusarikku'], ['시련', 3, 'scorched-phaethon'],
    ['절망', 1, 'integrated-girtablullu']
  ])
  const shiyu = data.rotations.find(r => r.id === sd).battles
  const groups = [trials.slice(0, 3)]
  for (let frontier = 1; frontier <= 5; frontier++) {
    const rooms = shiyu.filter(b => b.frontier === frontier)
    assert.deepEqual(rooms.map(b => b.side || b.room), frontier < 5 ? ['front', 'back'] : [1, 2, 3])
    groups.push(rooms)
  }
  assert.deepEqual(shiyu.filter(b => b.frontier === 5).map(b => [b.bossId, ...b.effectIds]), [
    ['conqueror', 'wind-attack'], ['miasmic-terror-raptor', 'sharp-fire-electric'], ['miasmic-thracian', 'ether-veil']
  ])
  assert.deepEqual(shiyu.find(b => b.frontier === 5 && b.room === 2).otherEnemies,
    ['라흐무', '미아즈마 잔병·방패병', '미아즈마 잔병·포수'])
  const idsByTeam = new Map(data.teams.map(t => [t.id, t.members.map(m => m.agentId)]))
  function canFill(battles, used = []) {
    if (!battles.length) return true
    const [first, ...rest] = battles
    return first.recommendations.some(({ teamId }) => {
      const ids = idsByTeam.get(teamId)
      return !ids.some(id => used.includes(id)) && canFill(rest, used.concat(ids))
    })
  }
  for (const group of groups) assert.ok(canFill(group), group.map(b => b.id).join(', '))
})

test('잘못된 ID·3인 조합·대체 묶음·시간·출처는 검증을 통과하지 못한다', () => {
  // Each case starts with the same known-good data so a failure tests one defect.
  const cases = [
    ['보스 ID 중복', d => d.bosses.push(d.bosses[0])],
    ['파티 ID 중복', d => d.teams.push(d.teams[0])],
    ['공유 ID 중복', d => { d.rotations[1].battles[0].id = d.rotations[0].battles[0].id }],
    ['없는 보스', d => { d.rotations[0].battles[0].bossId = 'missing' }],
    ['없는 도감 ID', d => { d.teams[0].members[0].agentId = '9999' }],
    ['파티 내 에이전트 중복', d => { d.teams[0].members[1].agentId = d.teams[0].members[0].agentId }],
    ['동일 3인 편성', d => d.teams.push({ ...d.teams[0], id: 'copy', members: d.teams[0].members.slice().reverse() })],
    ['대체 슬롯', d => { d.teams[0].alternatives[0].slots = [1] }],
    ['대체 슬롯', d => { d.teams[0].alternatives[0].slots = [1, 4] }],
    ['대체 파티 참조', d => { d.teams[0].alternatives[0].teamId = 'missing' }],
    ['전투의 파티 참조', d => { d.rotations[0].battles[0].recommendations[0].teamId = 'missing' }],
    ['다른 회차의 한정 파티', d => { d.rotations[1].battles[0].recommendations[0].teamId = 'sigrid-roxy-trial' }],
    ['이번 회차에 없는 효과', d => { d.rotations[1].battles[0].effectIds = ['sweeping-frost'] }],
    ['회차 기간', d => { d.rotations[0].end = d.rotations[0].start }],
    ['출처 누락', d => { d.teams[0].sources = [] }],
    ['출처 누락', d => { d.rotations[0].battles[0].recommendations[0].sources = [] }],
    ['없는 출처', d => { d.bosses[0].sources = ['missing'] }]
  ]
  for (const [expected, mutate] of cases) {
    const db = structuredClone(data)
    mutate(db)
    assert.throws(() => validate(db, roster), new RegExp(expected), expected)
  }
})
