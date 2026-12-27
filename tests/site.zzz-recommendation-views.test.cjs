const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const docs = require('../site/content.json');
const roster = require('../site/zzz-agents.json');
const cloud = require('../site/zzz-boss-teams.json');
const { loadRecommendations, battleReplacementTeams } = require('../site/zzz-recommendation-data.cjs');
const { agentRecommendationContent, encounterAgentRecommendations } = require('../site/zzz-recommendation-views.cjs');
const { activeRotations, encounterTarget } = require('../site/zzz-encounter-links.js');
const { formationCatalog } = require('../site/zzz-formation-catalog.cjs');
const { formationSeatNotes } = require('../site/zzz-formation-seat-notes.cjs');
const { bossAtlasPage, bossDetailPage, bossAtlasAppearances, activeAppearances } = require('../site/zzz-boss-atlas.cjs');
const { listed, rotations, supplement } = require('../qa/field-guide.cjs');
const fixtureBoss = options => bossDetailPage({ ...options, bossId: 'fixture-boss' });
const externalLink = /<a\b[^>]*\bhref="https?:\/\//i;

const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function formationProfileIds(card, prefix) {
  assert.doesNotMatch(card, /<(?:summary|button)\b[^>]*>(?:(?!<\/(?:summary|button)>)[\s\S])*?<a[^>]+data-party-member=/);
  return [...card.matchAll(/<a class="zzz-team-(?:person-link|alt-person)" href="([^"]*)" data-party-member="([^"]+)">([\s\S]*?)<\/a>/g)]
    .map(([, href, key, content]) => {
      const id = key.split(':').at(-1);
      const agent = roster.agents.find(person => person.id === id);
      assert.equal(href, `${prefix}games/zzz/agents/${id}/index.html`, key);
      assert.ok(content.includes(`<strong>${escape(agent.name)}</strong>`) && content.includes('<img'), key);
      return id;
    });
}

function fixture() {
  const member = (agentId, role) => ({ agentId, role });
  const team = (id, members) => ({ id, name: id, scope: 'general', rationale: '편성 조건을 확인한다.', members, sources: ['team-source'] });
  const starter = [member('1081', '강공'), member('1011', '격파'), member('1031', '지원')];
  return {
    verifiedAt: '2026-12-02T01:19:56+09:00',
    sources: [
      { id: 'team-source', label: '편성 자료', url: 'https://example.com/team' },
      { id: 'battle-source', label: '전투 자료', url: 'https://example.com/battle' },
    ],
    teams: [
      {
        ...team('fixture-team', starter),
        alternatives: [
          { teamId: 'fixture-single', slots: [1], condition: '강공만 바꾼다.' },
          { teamId: 'fixture-linked', slots: [1, 2], condition: '두 자리를 함께 바꾼다.' },
        ],
      },
      team('fixture-single', [member('1041', '강공'), ...starter.slice(1)]),
      team('fixture-linked', [member('1061', '강공'), member('1071', '격파'), starter[2]]),
    ],
    bosses: [{ id: 'fixture-boss', name: '보스 검증 자료', weaknesses: ['불'], resistances: [] }],
    rotations: [{
      id: 'fixture-period',
      kind: 'deadly-assault',
      version: '3.3',
      phase: 3,
      start: '2026-11-11',
      end: '2026-12-01T16:00+09:00',
      battles: [{
        id: 'fixture-encounter',
        bossId: 'fixture-boss',
        difficulty: '시련',
        position: 1,
        sources: ['battle-source'],
        recommendations: [{ teamId: 'fixture-team', reason: '약점에 대응할 수 있다.', evidence: 'interaction' }],
      }],
    }],
  };
}

function load(data, options = {}) {
  return loadRecommendations({ docs, roster, data, ...options });
}

function profileCards(recommendations, agentId) {
  return (recommendations.agentGuideTeams.get(agentId) || [])
    .flatMap(card => card.branches ? card.branches.map(branch => branch.team) : [card]);
}

function renderCards(html) {
  return [...html.matchAll(/<article class="zzz-team" data-zzz-team="([^"]+)">[\s\S]*?<\/article>/g)];
}


function selection(html) {
  const payload = JSON.parse(html.match(/data-zzz-formation-data>([^<]+)</)[1]);
  const cards = new Map([...html.matchAll(/<template data-zzz-formation-template="([^"]+)">([\s\S]*?)<\/template>/g)]
    .map(([, id, card]) => [id, card]));
  const entries = new Map(payload.groups.flatMap(group => group.entries.map(entry => [entry.id, entry])));
  const activeId = html.match(/data-zzz-formation-active>\s*<article[^>]* data-zzz-team="([^"]+)"/)[1];
  return { payload, cards, entries, activeId };
}

function membersInCard(card) {
  return [...card.matchAll(/data-zzz-team-primary="([^"]+)"/g)].map(match => match[1]);
}

function reasonInCard(card) {
  return [...card.matchAll(/<p class="(?:zzz-team-reason|zzz-formation-reason-more)">([^<]*)<\/p>/g)]
    .map(match => match[1]).slice(0, card.includes('class="zzz-formation-reason-more"') ? 2 : 1).join(' ');
}

function comparableMembers(members) {
  return members.map(({ agentId, role }) => ({ agentId, role }));
}

test('원본 파일이 없으면 실제 입문 가이드 편성이 나온다', () => {
  const root = path.join(os.tmpdir(), randomUUID());
  const { teams, bosses, rotations } = load(undefined, { root });
  assert.equal(teams.length, 1);
  assert.equal(teams[0].guideId, 'zzz-first-squad');
  assert.equal(teams[0].reason, '엔비로 그로기를 만들고 니콜의 지원을 받은 빌리로 공격해 보세요.');
  assert.deepEqual(teams[0].members.map(member => [member.agentId, member.role]),
    [['1081', '강공'], ['1011', '격파'], ['1031', '지원']]);
  assert.deepEqual({ bosses, rotations }, { bosses: [], rotations: [] });
  assert.deepEqual(load(undefined, { root, docs: [] }), { teams: [], bosses: [], rotations: [] });
});

test('편성과 회차 추천은 같은 ID를 참조하고 원본의 입문 편성을 한 번만 표시한다', () => {
  const data = fixture();
  for (const team of data.teams) team.members.reverse();
  for (const option of data.teams[0].alternatives) option.slots = option.slots.map(slot => 4 - slot).sort();
  const result = load(data);
  const rotation = result.rotations[0];
  const encounter = rotation.encounters[0];
  const [team] = result.teams;
  assert.equal(result.teams.length, data.teams.length);
  assert.equal(team.id, encounter.recommendations[0].teamId);
  assert.equal(result.bosses[0].id, encounter.bossId);
  assert.equal(rotation.start, data.rotations[0].start);
  assert.equal(rotation.end, data.rotations[0].end);
  assert.equal(team.members[2].alternatives[0].agentId, '1041');
  assert.deepEqual(team.variants[0].changes, [
    { fromAgentId: '1011', toAgentId: '1071' }, { fromAgentId: '1081', toAgentId: '1061' },
  ]);
  assert.deepEqual(encounter.recommendations[0].sources.map(source => source.id), ['battle-source', 'team-source']);
});

test('보스·기간·추천이 일부 미확인인 전투를 보존한다', () => {
  const data = fixture();
  delete data.rotations[0].start;
  delete data.rotations[0].end;
  data.rotations[0].battles = [{ id: 'bossless', bossId: null, frontier: 1, side: 'front', otherEnemies: ['적'] }];
  data.rotations[0].kind = 'shiyu-critical';
  data.bosses[0].weaknesses = null;
  const result = load({ bosses: data.bosses, rotations: data.rotations });
  const [rotation] = result.rotations;
  const [encounter] = rotation.encounters;
  assert.equal(result.bosses[0].weaknesses, null);
  assert.deepEqual(result.bosses[0].resistances, []);
  assert.equal(encounter.bossId, null);
  assert.deepEqual(encounter.otherEnemies, ['적']);
  assert.deepEqual(encounter.recommendations, []);
  assert.ok(!Object.hasOwn(rotation, 'start') && !Object.hasOwn(rotation, 'end'));
  assert.equal(result.teams[0].guideId, 'zzz-first-squad');
});

test('없는 참조와 중복, 잘못된 대체 슬롯 및 회차 범위를 거부한다', () => {
  const cases = [
    [data => { data.rotations[0].battles[0].bossId = 'missing'; }, /정의되지 않은 보스/],
    [data => { data.rotations[0].battles[0].recommendations[0].teamId = 'missing'; }, /정의되지 않은 편성/],
    [data => { data.bosses.push(data.bosses[0]); }, /bosses\.id.*중복/],
    [data => { data.teams.push({ ...data.teams[1], id: 'duplicate-composition' }); }, /teams\.members.*중복/],
    [data => { data.teams[0].members[1].agentId = '1081'; }, /members.*중복/],
    [data => { data.teams[0].alternatives[0].teamId = 'missing'; }, /정의되지 않은 대체 편성/],
    [data => { data.teams[0].alternatives[1].slots = [2, 3]; }, /대체 슬롯.*실제 차이/],
    [data => { data.teams[0].sources = ['missing']; }, /정의되지 않은 출처/],
    [data => { data.teams[0].scope = 'rotation'; data.teams[0].rotationId = 'missing'; }, /정의되지 않은 편성 범위 또는 회차/],
  ];
  for (const [edit, error] of cases) {
    const data = fixture();
    edit(data);
    assert.throws(() => load(data), error);
  }
});

test('KST 기간은 달력과 경계를 검사하고 날짜 정밀도를 유지한다', () => {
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

test('나중에 확인한 도감과 회차 종료 시각은 미출시 편성의 근거가 되지 않는다', () => {
  const data = fixture();
  const updated = { verifiedAt: '2026-12-02T12:00:00+09:00', agents: [...roster.agents, { id: '9991', released: '2026-12-02' }] };
  const options = { roster: updated };
  data.teams[2].members[0].agentId = 9991;
  assert.throws(() => load(data, options), /문자열 ID/);
  data.teams[2].members[0].agentId = '9991';
  assert.throws(() => load(data, options), /미출시/);

  const opened = '2026-12-02T11:30:00+09:00';
  data.openingsOnCutoffDate = [{ agentId: '9991', at: opened, sources: ['team-source'] }];
  assert.throws(() => load(data, options), /미출시/);
  data.verifiedAt = opened;
  const rotation = data.rotations[0];
  rotation.end = opened;
  rotation.battles[0].recommendations[0].teamId = 'fixture-linked';
  assert.throws(() => load(data, options), /회차 종료까지 출시되지 않은/);
  rotation.end = '2026-12-02T11:30:01+09:00';
  assert.ok(load(data, options).teams.some(team => team.members.some(member => member.agentId === '9991')));
});

test('실제 Cloud 원본의 편성·방부·전투·상성과 근거를 화면 데이터로 보존한다', () => {
  const actual = load(cloud);
  assert.equal(actual.verifiedAt, cloud.verifiedAt);
  assert.deepEqual(actual.teams.map(team => team.id), cloud.teams.map(team => team.id));
  assert.deepEqual(actual.bosses.map(boss => boss.id), cloud.bosses.map(boss => boss.id));
  for (const [i, team] of cloud.teams.entries()) {
    const view = actual.teams[i];
    assert.equal(view.name, team.name);
    assert.equal(view.reason, team.rationale);
    assert.equal(view.scope, team.scope);
    assert.equal(view.rotationId, team.rotationId);
    assert.deepEqual(view.members.map(({ agentId, role }) => ({ agentId, role })), team.members);
    assert.equal(view.bangboo?.gameId, team.bangboo?.gameId);
    assert.equal(view.bangboo?.condition, team.bangboo?.condition);
    assert.deepEqual(view.sources.map(source => source.id), team.sources);

    const options = [...view.members.flatMap(member => member.alternatives), ...(view.variants ?? [])];
    assert.deepEqual(options.map(option => option.teamId).sort(), (team.alternatives || []).map(option => option.teamId).sort());
    for (const option of options) {
      assert.equal(option.condition, team.alternatives.find(link => link.teamId === option.teamId).condition);
    }
  }
  for (const [i, boss] of cloud.bosses.entries()) {
    const view = actual.bosses[i];
    for (const key of ['gameId', 'variant', 'variantOf', 'aliases', 'weaknesses', 'resistances', 'contentNote', 'intelSource']) {
      assert.deepEqual(view[key], boss[key], `${boss.id}/${key}`);
    }
    const modes = { 'shiyu-critical': '시유 방어전', 'deadly-assault': '위험한 강습전' };
    const otherContents = boss.contents?.filter(label => !Object.values(modes).includes(label));
    const verified = cloud.rotations.filter(rotation => rotation.battles.some(battle => battle.bossId === boss.id))
      .map(rotation => modes[rotation.kind]).filter(Boolean);
    const expectedContents = otherContents || verified.length ? [...new Set([...(otherContents || []), ...verified])] : undefined;
    assert.deepEqual(view.contents, expectedContents, `${boss.id}/출현은 실제 전투 ID로만 확인한다`);
    assert.deepEqual(view.tips, boss.counter === undefined ? [] : [boss.counter]);
  }
  assert.equal(actual.bossCodex?.verifiedAt, cloud.bossCodex?.verifiedAt);
  assert.deepEqual(actual.rotations.map(rotation => rotation.id), cloud.rotations.map(rotation => rotation.id));
  for (const [i, rotation] of cloud.rotations.entries()) {
    const view = actual.rotations[i];
    assert.deepEqual([view.start, view.end], [rotation.start, rotation.end]);
    assert.deepEqual(view.encounters.map(encounter => encounter.id), rotation.battles.map(battle => battle.id));
    for (const [j, battle] of rotation.battles.entries()) {
      const encounter = view.encounters[j];
      assert.equal(encounter.bossId, battle.bossId);
      assert.deepEqual(encounter.otherEnemies, battle.otherEnemies);
      assert.deepEqual(encounter.recommendedAttributes, battle.recommendedAttributes);
      assert.deepEqual(encounter.resistances, battle.resistances);
      assert.equal(encounter.score, battle.score);
      assert.deepEqual(encounter.effects.map(effect => effect.id), battle.effectIds);
      assert.deepEqual(encounter.recommendations.map(({ teamId, evidence, reason }) => ({ teamId, evidence, reason })),
        battle.recommendations.map(({ teamId, evidence, reason }) => ({ teamId, evidence, reason })));
      const boss = cloud.bosses.find(item => item.id === battle.bossId);
      assert.deepEqual(encounter.bossAffinity, battle.affinity ??
        (boss ? { weaknesses: boss.weaknesses, resistances: boss.resistances } : null));
    }
  }
});


test('개인 정적 추천은 64명 전체에서 현재 에이전트를 포함하는 실제 기본·대체 3인만 표시한다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../../', escape };
  const original = new Map(cloud.teams.map(team => [team.id, team]));
  const available = cloud.teams.filter(team => team.scope === 'general' || team.generalGuide);
  assert.equal(recommendations.agentGuideTeams.size, 64);
  for (const agent of roster.agents) {
    const html = agentRecommendationContent({ ...options, agent });
    if (agent.releaseStatus === 'upcoming') {
      assert.equal(html, '', agent.name);
      continue;
    }
    const { payload, cards, entries, activeId } = selection(html);
    const rawCatalog = formationCatalog({ agent, cards: recommendations.agentGuideTeams.get(agent.id), agents: options.agents });
    const resolved = new Map(rawCatalog.groups.flatMap(group => group.entries.map(entry => [entry.team.id, entry])));
    const exact = available.filter(team => team.members.some(member => member.agentId === agent.id));
    assert.deepEqual([...entries.keys()].sort(), exact.map(team => team.id).sort(), agent.name);
    assert.deepEqual([...cards.keys()].sort(), [...entries.keys()].sort(), agent.name);
    assert.equal(activeId, payload.groups[0].entries[0].id);
    assert.doesNotMatch(html, /대체 멤버로 참여|data-zzz-team-ref=/);
    for (const base of exact) {
      const card = cards.get(base.id);
      const key = agent.id + '/' + base.id;
      const ordered = base.members.map(member => member.agentId);
      assert.deepEqual(membersInCard(card), ordered, key);
      assert.deepEqual(payload.teams[base.id].members, ordered, key);
      assert.deepEqual(formationProfileIds(card, options.prefix).sort(), ordered.filter(id => id !== agent.id).sort(), key);
      assert.equal([...card.matchAll(/class="zzz-team-current-marker">현재 캐릭터/g)].length, 1, key);
      assert.ok(card.includes('zzz-team-person zzz-team-current" data-zzz-team-primary="' + agent.id + '"'), key);
      for (const {role} of base.members) assert.ok(card.includes(escape(role)), key + '/' + role);
      assert.equal(reasonInCard(card), escape(base.generalGuide?.rationale ?? base.rationale).replace(/\s+/g, ' '), key);
      const note = base.generalGuide?.formationNote || base.formationNote;
      if (note) assert.ok(card.includes(escape(note)), key);
      assert.doesNotMatch(card, externalLink, key);
      for (const id of base.generalGuide?.sources ?? base.sources) {
        const source = cloud.sources.find(item => item.id === id);
        assert.equal(resolved.get(base.id).team.sources.find(item => item.id === id)?.url, source.url, key + '/' + id);
      }
    }
    for (const base of profileCards(recommendations, agent.id)) {
      const ordered = base.members.map(member => member.agentId);
      assert.deepEqual(comparableMembers(base.members), original.get(base.id).members);
      const variants = [
        ...base.members.flatMap((member, i) => member.alternatives.map(option => [option, [i + 1]])),
        ...base.variants.map(option => [option, option.slots]),
      ];
      for (const [option, slots] of variants) {
        const target = original.get(option.teamId);
        const where = agent.id + '/' + base.id + '/' + target.id;
        const published = entries.get(target.id).transitions.find(item => item.fromTeamId === base.id);
        const originalBase = original.get(base.id);
        const direct = (originalBase.generalGuide || originalBase).alternatives?.find(link => link.teamId === target.id);
        const family = cloud.teamFamilies.find(row => row.variantTeamIds.includes(target.id) && row.variantTeamIds.includes(base.id));
        const familyBase = original.get(family?.primaryTeamId);
        const sourceLink = (familyBase?.generalGuide || familyBase)?.alternatives?.find(link => link.teamId === target.id);
        const rationale = target.generalGuide?.rationale || target.rationale;
        assert.deepEqual(option.targetMembers, target.members, where);
        assert.deepEqual(membersInCard(cards.get(target.id)), target.members.map(member => member.agentId), where);
        assert.deepEqual(published.slots, slots, where);
        assert.deepEqual(published.changes, slots.map(slot => ({
          slot, fromAgentId: ordered[slot - 1], toAgentId: target.members[slot - 1].agentId,
        })), where);
        assert.equal(published.condition, direct?.condition ?? rationale, where);
        assert.equal(published.covered, published.condition === rationale || published.condition === target.formationNote, where);
        if (!direct && sourceLink && sourceLink.condition !== rationale) {
          assert.equal(published.sourceCondition?.condition, sourceLink.condition, where);
        }
        const rawTransition = resolved.get(target.id).transitions.find(item => item.fromTeamId === base.id);
        const evidence = new Set(rawTransition.sources.map(source => source.id));
        assert.equal(published.sources, undefined, where);
        for (const id of [...(direct?.sources ?? sourceLink?.sources ?? []), ...(target.generalGuide?.sources ?? target.sources),
          ...(target.scope === 'rotation' ? [] : target.guideSources || [])]) assert.ok(evidence.has(id), where + '/' + id);
        if (slots.length === 2) {
          const both = ordered.filter(id => target.members.some(member => member.agentId === id)).length;
          assert.equal(option.reordered, both === 2, where);
        }
      }
    }
  }
});


test('선브링어의 격파와 지원 대체, 더블 단조, 무격파 2지원을 구분한다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../../', escape };
  const html = agentRecommendationContent({ ...options, agent: roster.agents.find(agent => agent.id === '1601') });
  const { payload, cards, entries, activeId } = selection(html);
  assert.equal(activeId, 'sunbringer-roxy-robin');
  const stunSupport = payload.groups.find(group => group.id === 'stun-support');
  assert.deepEqual(stunSupport.axes.map(axis => axis.id), ['stun', 'support']);
  assert.deepEqual(entries.get('sunbringer-roxy-robin').picks, ['1621', '1661']);
  assert.deepEqual(entries.get('sunbringer-norma-robin').picks, ['1571', '1661']);
  assert.deepEqual(entries.get('sunbringer-roxy-rina').picks, ['1621', '1211']);
  assert.ok(!stunSupport.entries.some(entry => entry.picks[0] === '1211'));
  assert.equal(payload.groups.find(group => group.id === 'dual-shatter').entries[0].id, 'sunbringer-claret-robin');
  assert.equal(payload.groups.find(group => group.id === 'double-support').entries[0].id, 'sunbringer-rina-robin');
  assert.match(cards.get('sunbringer-claret-robin'), /잔흔[\s\S]*파상/);
});


test('로빈의 첫 편성은 선브링어·클라렛을 선택하고 격파 후보·운용과 원본 근거를 실제 팀별로 바꾼다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../../', escape };
  const html = agentRecommendationContent({ ...options, agent: roster.agents.find(agent => agent.id === '1661') });
  const { activeId, payload, cards } = selection(html);
  const [first, dual, noStun] = payload.groups;
  assert.deepEqual(payload.groups.map(group => [group.id, group.entries.length]), [
    ['lead-shatter', 11], ['double-shatter', 1], ['no-stun', 1],
  ]);
  assert.deepEqual(first.axes.map(axis => axis.id), ['lead', 'stun']);
  assert.equal(activeId, 'sunbringer-roxy-robin');
  assert.deepEqual(first.entries.slice(0, 2).map(item => [item.id, item.picks]), [
    ['sunbringer-roxy-robin', ['1601', '1621']], ['claret-roxy-robin', ['1611', '1621']],
  ]);
  for (const [i, { id, picks: [lead] }] of first.entries.slice(0, 2).entries()) {
    const card = cards.get(id);
    const team = profileCards(recommendations, '1661').find(row => row.id === id);
    const candidates = first.entries.filter(item => item.picks[0] === lead).map(item => item.picks[1]);
    assert.deepEqual(candidates, i === 0 ? ['1621', '1571', '1361', '1391', '1481', '1101', '1351'] : ['1621', '1571', '1101', '1361']);
    assert.deepEqual(membersInCard(card), [lead, '1621', '1661']);
    assert.deepEqual(formationProfileIds(card, options.prefix), [lead, '1621']);
    assert.equal(reasonInCard(card), escape(team.reason));
    const sourceIds = cloud.teams.find(row => row.id === id).sources;
    assert.deepEqual(team.sources.map(source => source.id), sourceIds);
    assert.doesNotMatch(card, externalLink);
    assert.doesNotMatch(card, /data-zzz-team-primary="1211"/);
  }
  assert.deepEqual(membersInCard(cards.get(dual.entries[0].id)), ['1601', '1611', '1661']);
  assert.deepEqual(membersInCard(cards.get(noStun.entries[0].id)), ['1601', '1211', '1661']);
  assert.match(cards.get(dual.entries[0].id), /잔흔[\s\S]*파상/);
  const exact = cloud.teams.filter(team => team.members.some(member => member.agentId === '1661'));
  assert.deepEqual([...cards.keys()].sort(), exact.map(team => team.id).sort());
});

test('주력 토글은 현재 에이전트가 있는 실제 대표 편성과 한 자리 차이만 허용한다', () => {
  for (const [first, second, error] of [
    ['sunbringer-roxy-robin', 'claret-sharp', /현재 에이전트가 고정된 대표 편성/],
    ['claret-roxy-robin', 'sunbringer-claret-robin', /다른 두 멤버의 순서를 유지/],
    ['sunbringer-roxy-robin', 'sunbringer-claret-robin', /중복 값/],
  ]) {
    const data = structuredClone(cloud);
    data.agentTeamChoices[0].branches[0].teamId = first;
    data.agentTeamChoices[0].branches[1].teamId = second;
    assert.throws(() => load(data), error);
  }
});


test('같은 운용은 대표 편성에 한 번 나오고 보스 기록과 다른 운용은 각각의 3인을 유지한다', () => {
  const data = fixture();
  data.teamFamilies = [{ primaryTeamId: 'fixture-team', variantTeamIds: ['fixture-single'] }];
  data.rotations[0].battles[0].recommendations[0].teamId = 'fixture-single';
  const recommendations = load(data);
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape };
  for (const agentId of ['1011', '1041']) {
    const html = agentRecommendationContent({ ...options, agent: roster.agents.find(agent => agent.id === agentId) });
    const promoted = agentId === '1041';
    const { cards, entries, activeId } = selection(html);
    assert.equal(activeId, promoted ? 'fixture-single' : 'fixture-team');
    assert.deepEqual([...cards.keys()].sort(), promoted ? ['fixture-single'] : ['fixture-single', 'fixture-team']);
    if (promoted) assert.doesNotMatch(html, /대체 멤버로 참여|data-zzz-team-primary="1081"/);
    else assert.deepEqual(entries.get('fixture-single').transitions[0].changes, [
      { slot: 1, fromAgentId: '1081', toAgentId: '1041' },
    ]);
    assert.match(html, /fixture-boss\/index\.html\?team=fixture-single#fixture-encounter" data-agent-boss="fixture-encounter" data-agent-boss-id="fixture-boss" data-agent-boss-kind="direct"/);
  }
  const shared = agentRecommendationContent({ ...options, agent: roster.agents.find(agent => agent.id === '1031') });
  const before = selection(shared);
  const linked = before.cards.get('fixture-linked');
  assert.deepEqual(membersInCard(linked), ['1061', '1071', '1031']);
  assert.deepEqual(profileCards(recommendations, '1031').find(team => team.id === 'fixture-linked').sources, [data.sources[0]]);
  assert.doesNotMatch(linked, /편성 근거|운용 자세히|zzz-team-evidence|zzz-formation-reason-more/);
  assert.doesNotMatch(linked, externalLink);
  const battle = fixtureBoss(options);
  assert.match(battle, /data-zzz-team="fixture-single"/);
  assert.match(battle, /data-zzz-team="fixture-single"[\s\S]*data-zzz-team-primary="1041"/);
  data.teamFamilies[0].variantTeamIds.push('fixture-linked');
  const paired = selection(agentRecommendationContent({ ...options, recommendations: load(data), agent: roster.agents.find(agent => agent.id === '1031') }));
  assert.deepEqual(paired.entries.get('fixture-linked').transitions.find(item => item.fromTeamId === 'fixture-team').changes.map(change => change.toAgentId), ['1061', '1071']);
});

test('대표와 대체가 겹치는 묶음, 교체 자리가 확인되지 않은 편성은 거부한다', () => {
  for (const [families, error] of [
    [[{ primaryTeamId: 'missing', variantTeamIds: ['fixture-single'] }], /대표 편성/],
    [[{ primaryTeamId: 'fixture-team', variantTeamIds: [] }], /대체 편성/],
    [[{ primaryTeamId: 'fixture-single', variantTeamIds: ['fixture-linked'] }], /정확한 교체 자리/],
    [[{ primaryTeamId: 'fixture-team', variantTeamIds: ['fixture-single', 'fixture-single'] }], /여러 번 묶인/],
    [[{ primaryTeamId: 'fixture-team', variantTeamIds: ['fixture-single'] },
      { primaryTeamId: 'fixture-single', variantTeamIds: ['fixture-linked'] }], /여러 번 묶인/],
  ]) {
    assert.throws(() => load({ ...fixture(), teamFamilies: families }), error);
  }
});

test('과거 회차와 범용 공략은 각 용도의 설명을 표시하고 출처를 데이터에 따로 보존한다', () => {
  const data = fixture();
  const selected = data.teams[2];
  selected.scope = 'rotation';
  selected.rotationId = 'fixture-period';
  selected.sources = ['battle-source'];
  data.teams[0].alternatives.pop();
  data.rotations[0].battles[0].recommendations[0].teamId = selected.id;
  selected.generalGuide = { name: '일반 편성', rationale: '평소 운용 순서', sources: ['team-source'], formationNote: '지원은 다음 캐릭터로 연결.' };
  const loaded = load(data);
  const raw = loaded.teams.find(row => row.id === selected.id);
  const general = profileCards(loaded, '1061').find(row => row.id === selected.id);
  assert.equal(raw.scope, 'rotation');
  assert.equal(general.scope, 'general');
  assert.deepEqual(raw.sources, [data.sources[1]]);
  assert.deepEqual(general.sources, [data.sources[0]]);
  assert.equal(general.reason, selected.generalGuide.rationale);
  assert.deepEqual(raw.members.map(m => m.agentId), general.members.map(m => m.agentId));
  const opts = { recommendations: loaded, agents: roster.agents, escape, prefix: '../../../' };
  const agent = roster.agents.find(a => a.id === '1061');
  const html = agentRecommendationContent({ agent, ...opts });
  assert.match(html, /평소 운용 순서/);
  assert.match(html, /지원은 다음 캐릭터로 연결/);
  assert.match(html, /fixture-boss\/index\.html\?team=fixture-linked#fixture-encounter" data-agent-boss="fixture-encounter" data-agent-boss-id="fixture-boss" data-agent-boss-kind="direct"/);
  const battle = fixtureBoss(opts);
  assert.doesNotMatch(battle, /평소 운용 순서|지원은 다음 캐릭터로 연결/);
  assert.doesNotMatch(html, externalLink);
  assert.doesNotMatch(battle, externalLink);
  const { teamsForAgent } = require('../site/zzz-boss-teams.cjs');
  assert.equal(teamsForAgent(data, agent.id)[0].scope, 'general');
  assert.equal(teamsForAgent(data, agent.id, 'fixture-period')[0].scope, 'rotation');
  delete selected.generalGuide.sources;
  assert.throws(() => load(data), /별도의 범용 공략 근거/);
});


test('대체를 실제 원래 멤버 아래에 묶고 두 슬롯 변경은 별도 편성으로만 보여 준다', () => {
  const recommendations = load(fixture());
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape };
  const getAgent = id => roster.agents.find(agent => agent.id === id);
  const card = html => html.match(/<article class="zzz-team" data-zzz-team="fixture-team">[\s\S]*?<\/article>/)[0];
  const team = card(fixtureBoss(options));
  const alone = team.match(/<details class="zzz-team-alternatives".*?>[\s\S]*?<\/details>/)[0];
  assert.ok(alone.includes('<summary>' + escape(getAgent('1081').name) + ' 대체 1명</summary>'));
  assert.match(alone, /data-zzz-team-alternative="1041" data-zzz-replaces="1081"/);
  assert.ok(alone.includes('src="../../../' + getAgent('1041').portrait + '"'));
  assert.doesNotMatch(alone, /1061|1071|두 자리를 함께/);
  const together = team.match(/<li data-zzz-team-variant="fixture-linked">[\s\S]*?두 자리를 함께 바꾼다\./)[0];
  assert.match(together, /data-zzz-team-alternative="1061" data-zzz-replaces="1081"[\s\S]*data-zzz-team-alternative="1071" data-zzz-replaces="1011"/);
  assert.ok(together.includes('src="../../../' + getAgent('1061').portrait + '"') && together.includes('src="../../../' + getAgent('1071').portrait + '"'));
  assert.doesNotMatch(together, /data-zzz-team-alternative="1041"/);

  const { cards, entries } = selection(agentRecommendationContent({ ...options, agent: getAgent('1031') }));
  assert.deepEqual(entries.get('fixture-single').transitions[0].slots, [1]);
  assert.equal(entries.get('fixture-single').transitions[0].condition, '강공만 바꾼다.');
  assert.deepEqual(entries.get('fixture-linked').transitions[0].slots, [1, 2]);
  assert.equal(entries.get('fixture-linked').transitions[0].condition, '두 자리를 함께 바꾼다.');
  assert.deepEqual(membersInCard(cards.get('fixture-linked')), ['1061', '1071', '1031']);
  const alternativeProfile = selection(agentRecommendationContent({ ...options, agent: getAgent('1061') }));
  assert.deepEqual([...alternativeProfile.cards.keys()], ['fixture-linked']);
  assert.match(alternativeProfile.cards.get('fixture-linked'), /zzz-team-person zzz-team-current" data-zzz-team-primary="1061"/);
  const primary = selection(agentRecommendationContent({ ...options, agent: getAgent('1081') }));
  assert.deepEqual([...primary.cards.keys()], ['fixture-team']);
});


test('한 명이 바뀌고 고정 캐릭터의 자리가 이동하면 실제 순서와 교체 조건을 함께 읽을 수 있다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape };
  const agent = roster.agents.find(agent => agent.id === '1171');
  const { cards, entries } = selection(agentRecommendationContent({ ...options, agent }));
  const target = 'guide-1171-1261-1411';
  assert.equal(membersInCard(cards.get('jane-seth'))[2], '1171');
  assert.deepEqual(membersInCard(cards.get(target)), ['1261', '1171', '1411']);
  assert.match(cards.get(target), /zzz-team-person zzz-team-current" data-zzz-team-primary="1171"/);
  const transition = entries.get(target).transitions.find(item => item.fromTeamId === 'jane-seth');
  assert.deepEqual(transition.slots, [2, 3]);
  assert.deepEqual(transition.changes.map(change => change.toAgentId), ['1171', '1411']);
  assert.match(transition.condition, /2번 버니스 · 3번 유즈하 순서로 배치한다/);
});

test('후보가 많으면 교체 조건은 후보별로 접고 리스트는 키보드로 스크롤할 수 있다', () => {
  const data = fixture();
  const starter = data.teams[0];
  for (const agentId of ['1021', '1051', '1091', '1101']) {
    const id = `fixture-alt-${agentId}`;
    data.teams.push({ id, name: id, scope: 'general', rationale: '편성 조건을 확인한다.',
      members: [{ agentId, role: '강공' }, ...starter.members.slice(1)] });
    starter.alternatives.push({ teamId: id, slots: [1], condition: '한 자리 교체 조건.' });
  }
  const recommendations = load(data);
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape };
  const html = fixtureBoss(options);
  assert.match(html, /<summary>[^<]+ 대체 5명<\/summary>\s*<ul class="zzz-team-many-choices" tabindex="0" aria-label="[^<]+ 대체 후보 목록">/);
  assert.equal([...html.matchAll(/<details class="zzz-team-alternative-option">/g)].length, 5);
});

test('보스 이름 카드와 시유 지점은 전용 상세·해시로 접근하고 기존 해시 목적지를 보존한다', () => {
  const recommendations = loadRecommendations();
  const iconFile = path.join(__dirname, '..', 'site/zzz-catalog-assets.json');
  const catalogAssets = fs.existsSync(iconFile) ? JSON.parse(fs.readFileSync(iconFile, 'utf8')) : {};
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape, catalogAssets };
  const html = bossAtlasPage(options);
  assert.deepEqual([...html.matchAll(/<(?:button|a) [^>]*data-zzz-catalog-tab="([^"]+)"/g)].map(match => match[1]), ['agents', 'party', 'tool', 'bosses', 'bangboo', 'guide']);
  assert.equal([...html.matchAll(/data-zzz-catalog-return/g)].length, 1);
  assert.match(html, /data-zzz-boss-search/);
  const cards = [...html.matchAll(/<li data-zzz-boss-card[^>]*>[\s\S]*?<\/li>/g)].map(match => match[0]);
  assert.equal(cards.length, listed.length);
  const byBoss = new Map(cards.map(card => [card.match(/data-zzz-boss-link="([^"]+)"/)[1], card]));
  const pending = new Set((catalogAssets.pending || []).filter(asset => asset.kind === 'bosses').map(asset => asset.gameId));
  const routes = JSON.parse(html.match(/data-zzz-boss-routes>([^<]+)</)[1]);
  const details = new Map();
  for (const boss of recommendations.bosses) {
    const href = `../../../games/zzz/bosses/${boss.id}/index.html`;
    assert.equal(routes[boss.id], href);
    assert.doesNotMatch(html, new RegExp('<section[^>]+id="' + boss.id + '"'), `${boss.id} 상세를 목록에 다시 넣지 않는다`);
    const detail = bossDetailPage({ ...options, prefix: '../../../../', bossId: boss.id });
    details.set(boss.id, detail);
    assert.ok(detail.includes(`id="${boss.id}"`) && detail.includes(`id="zzz-boss-heading">${escape(boss.name)}</h1>`));
    for (const [card] of renderCards(detail)) {
      const shown = [...card.matchAll(/data-zzz-team-(?:primary|target-member)="(\d+)"|data-zzz-team-alternative="(\d+)"/g)]
        .map(([, shownMember, alternative]) => shownMember || alternative);
      assert.deepEqual(formationProfileIds(card, '../../../../').sort(), shown.sort());
    }
  }
  for (const boss of listed) {
    const card = byBoss.get(boss.id);
    assert.ok(card.includes(`href="${routes[boss.id]}"`) && card.includes(`class="zzz-boss-name">${escape(boss.name)}</span>`));
    const searchNames = card.match(/data-search="([^"]+)"/)[1].split('|');
    for (const alias of boss.aliases || []) assert.ok(searchNames.includes(escape(alias)), `${boss.id}/${alias}`);
    const entry = catalogAssets.bosses?.[boss.id];
    const portrait = (typeof entry === 'string' ? entry : entry?.path) || boss.image;
    if (portrait) {
      assert.ok(card.includes(`src="../../../${escape(portrait)}"`) && fs.statSync(path.join(__dirname, '..', portrait)).size > 0, boss.name);
    } else {
      assert.doesNotMatch(card, /<img\b/, `${boss.name} uses a text card while no verified portrait is available`);
    }
    assert.equal(card.includes('초상 미확보'), pending.has(boss.gameId), boss.id);
  }
  assert.doesNotMatch(cards.join(''), /data-zzz-boss-link="enemy-30022"/);
  assert.match(details.get('enemy-30022'), /<h1[^>]*>제인 도<\/h1>/);
  for (const rotation of recommendations.rotations) {
    for (const encounter of rotation.encounters) {
      const href = encounter.bossId ? `${routes[encounter.bossId]}#${encounter.id}` : `#${encounter.id}`;
      if (rotation.mode === 'shiyu-defense') assert.ok(html.includes(`href="${href}"`), encounter.id);
      if (encounter.bossId) assert.equal(routes[encounter.id], href);
      assert.ok((details.get(encounter.bossId) || html).includes(`id="${encounter.id}"`), encounter.id);
    }
  }
});

test('문서화한 과거 출현의 회차 기록이 없어도 이름·별칭 검색과 전용 상세를 지원한다', () => {
  const data = fixture();
  data.bosses.push(
    { id: 'unlinked-boss', gameId: '9000', name: '회차 없는 보스', aliases: ['별칭 보스'] },
    { id: 'tagged-only', gameId: '9001', name: '회차 없는 보스', variantOf: 'unlinked-boss', variant: '다른 개체', contents: ['시유 방어전'] },
  );
  const atlasData = { verifiedAt: data.verifiedAt, version: '3.3', historyAppearances: [
    { bossId: 'unlinked-boss', gameId: '9000', mode: 'shiyu-defense', sources: ['battle-source'] },
  ] };
  const recommendations = load(data, { atlasData });
  assert.deepEqual(recommendations.bosses.find(boss => boss.id === 'unlinked-boss').aliases, ['별칭 보스']);
  const options = { recommendations, agents: roster.agents, prefix: '../../../', escape };
  const html = bossAtlasPage(options);
  const card = html.match(/<li data-zzz-boss-card data-search="회차 없는 보스\|별칭 보스\|기본 개체"[^>]*>[\s\S]*?<\/li>/)?.[0];
  assert.match(card, /href="\.\.\/\.\.\/\.\.\/games\/zzz\/bosses\/unlinked-boss\/index\.html"[\s\S]*?class="zzz-boss-name">회차 없는 보스<\/span>/);
  assert.doesNotMatch(html, /data-zzz-boss-link="tagged-only"/);
  const detail = bossDetailPage({ ...options, bossId: 'unlinked-boss' });
  assert.match(detail, /<h1[^>]*>회차 없는 보스<\/h1>/);
  assert.match(detail, /출현 콘텐츠<\/dt><dd>시유 방어전<\/dd>/);
  assert.doesNotMatch(detail, /class="zzz-encounter"|data-zzz-team=/);
  const unverified = bossDetailPage({ ...options, bossId: 'tagged-only' });
  assert.match(unverified, /출현 콘텐츠<\/dt><dd>미확인<\/dd>/);
  assert.doesNotMatch(unverified, /시유 방어전<\/dd>/);
});

test('동명 개체의 원형과 고정·회차·메인 스토리 상성을 각 범위로 표시한다', () => {
  const data = fixture();
  const basic = data.bosses[0];
  Object.assign(basic, {
    contents: ['스토리', '위험한 강습전'], gameId: '9000', variant: '기본',
    intelSource: 'https://example.com/base-record', counter: '회피로 대응한다.',
  });
  data.bosses.push({
    id: 'fixture-boss-variant', name: basic.name, gameId: '9001', variantOf: basic.id,
    variant: '에테르 변형', contents: ['위험한 강습전'], weaknesses: null, resistances: ['에테르'],
  });
  data.bossCodex = { verifiedAt: '2026-12-02T02:23:30+09:00', version: '3.3', storyRule: {
    fromVersion: '2.8', content: '메인 스토리', weaknesses: [], resistances: [],
    note: '메인 스토리에서 약점·저항을 적용하지 않는다.', sources: ['battle-source'],
  } };
  data.rotations[0].battles[0].affinity = { weaknesses: ['바람'], resistances: [] };
  const catalogAssets = {
    bosses: { [basic.id]: { path: 'site/assets/zzz/bosses/9000.webp' } },
    pending: [{ kind: 'bosses', gameId: '9001' }],
  };
  const atlasData = { verifiedAt: data.bossCodex.verifiedAt, version: data.bossCodex.version, historyAppearances: [
    { bossId: 'fixture-boss-variant', gameId: '9001', mode: 'deadly-assault', sources: ['battle-source'] },
  ] };
  const options = { recommendations: load(data, { atlasData }), agents: roster.agents, prefix: '../../../', escape, catalogAssets };
  const html = bossAtlasPage(options);
  const [primary, variant] = [...html.matchAll(/<li data-zzz-boss-card[^>]*>[\s\S]*?<\/li>/g)].map(match => match[0]);
  assert.match(primary, /href="[^"]*\/bosses\/fixture-boss\/index\.html"[\s\S]*9000\.webp[\s\S]*zzz-boss-variant">기본 개체/);
  assert.match(variant, /href="[^"]*\/bosses\/fixture-boss-variant\/index\.html"[\s\S]*초상 미확보[\s\S]*zzz-boss-variant">에테르 변형/);
  assert.doesNotMatch(variant, /<img\b/);
  assert.match(html, /확인 기준 <time datetime="2026-12-02T02:23:30\+09:00">/);
  const primaryDetail = fixtureBoss(options);
  assert.match(primaryDetail, /고정 약점<\/dt><dd>.*?불<\/span><\/dd>/);
  assert.match(primaryDetail, /메인 스토리 상성 · 2\.8부터<\/summary>\s*<dl[\s\S]*?약점<\/dt><dd>없음<\/dd>[\s\S]*?저항<\/dt><dd>없음<\/dd>/);
  assert.match(primaryDetail, /실제 보스 약점<\/dt><dd>.*?바람<\/span><\/dd>/);
  assert.match(primaryDetail, /대응<\/h3>.*?회피로 대응한다./);
  assert.equal(options.recommendations.bosses.find(boss => boss.id === basic.id).intelSource, basic.intelSource);
  assert.deepEqual(options.recommendations.bossCodex.storyRule.sources, [data.sources[1]]);
  assert.deepEqual(options.recommendations.rotations[0].encounters[0].affinitySources, [data.sources[1]]);
  assert.doesNotMatch(primaryDetail, externalLink);
  const variantSection = bossDetailPage({ ...options, bossId: 'fixture-boss-variant' });
  assert.match(variantSection, /고정 약점<\/dt><dd>미확인<\/dd>/);
  assert.match(variantSection, /출현 콘텐츠<\/dt><dd>위험한 강습전<\/dd>/);
  assert.match(variantSection, /원형<\/dt><dd><a[^>]* href="[^"]*\/bosses\/fixture-boss\/index\.html">보스 검증 자료 · 기본 개체<\/a>/);
  assert.doesNotMatch(variantSection, /zzz-boss-story|zzz-encounter/);
});

test('현행 보스는 시유 5지점과 강습 시련·절망만 포함하며 KST 경계를 지킨다', () => {
  const recommendations = loadRecommendations();
  const appearances = bossAtlasAppearances(recommendations);
  const expected = rotations.flatMap(rotation => rotation.battles.flatMap(battle => {
    const kind = rotation.kind === 'shiyu-critical' && battle.frontier === 5 ? 'shiyu'
      : rotation.kind === 'deadly-assault' && battle.difficulty === '시련' ? 'trial'
      : rotation.kind === 'deadly-assault' && battle.difficulty === '절망' ? 'despair' : '';
    return battle.bossId && kind ? [[battle.bossId, battle.id, kind]] : [];
  }));
  assert.deepEqual(appearances.map(row => [row.bossId, row.encounterId, row.kind]), expected);
  for (const rotation of rotations) {
    const start = Date.parse(rotation.start);
    const end = Date.parse(rotation.end);
    const ids = new Set(rotation.battles.map(battle => battle.id));
    const rows = at => activeAppearances(appearances, at).filter(row => ids.has(row.encounterId));
    const selected = appearances.filter(row => ids.has(row.encounterId));
    assert.deepEqual(rows(start - 1), []);
    assert.deepEqual(rows(start), selected);
    assert.deepEqual(rows(end - 1), selected);
    assert.deepEqual(rows(end), []);
  }
  const active = activeAppearances(appearances, Date.parse('2026-12-03T00:00:00+09:00'));
  assert.deepEqual(new Set(active.map(row => row.kind)), new Set(['shiyu', 'trial', 'despair']));
  const shared = bossAtlasAppearances({ rotations: [
    { mode: 'shiyu-defense', start: '2026-12-01', end: '2026-12-10', encounters: [
      { bossId: 'shared', id: 'ignored-frontier', frontier: 4, room: 1 }, { bossId: 'shared', id: 'shiyu-5', frontier: 5, room: 2 },
    ] },
    { mode: 'deadly-assault', start: '2026-12-03', end: '2026-12-12', encounters: [
      { bossId: 'shared', id: 'assault-trial', difficulty: '시련', position: 3 }, { bossId: 'shared', id: 'assault-despair', difficulty: '절망', position: 1 },
    ] },
  ] });
  const sharedIds = at => activeAppearances(shared, Date.parse(at)).map(row => row.encounterId);
  assert.deepEqual(sharedIds('2026-12-03T00:00:00+09:00'), ['shiyu-5', 'assault-trial', 'assault-despair']);
  assert.deepEqual(sharedIds('2026-12-10T00:00:00+09:00'), ['assault-trial', 'assault-despair']);
});

test('현재 실제 보스 상성은 회차 근거별로 나누고 권장속성을 약점으로 간주하지 않는다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../../', escape };
  assert.equal(recommendations.bossCodex.verifiedAt, supplement.verifiedAt);
  const allEncounters = recommendations.rotations.flatMap(r => r.encounters);
  for (const { id, bossId, weaknesses, resistances } of supplement.encounterAffinities) {
    const actual = allEncounters.find(encounter => encounter.id === id);
    assert.equal(actual.bossId, bossId);
    assert.equal(actual.affinityVerified, true);
    assert.deepEqual(actual.bossAffinity, { weaknesses, resistances });
  }
  const detail = bossDetailPage({ ...options, bossId: 'integrated-kusarikku' });
  assert.match(detail, /이번 위험한 강습전[\s\S]*?#da-20261202-despair-1[\s\S]*?실제 보스 약점<\/dt><dd>.*?불<\/span>[\s\S]*?실제 보스 저항<\/dt><dd>없음<\/dd>[\s\S]*?도감 고정 상성[\s\S]*?고정 약점<\/dt><dd>없음<\/dd>/);
  const data = fixture();
  data.rotations[0].battles[0].recommendedAttributes = ['에테르'];
  const unknown = fixtureBoss({ ...options, recommendations: load(data) });
  assert.match(unknown, /실제 보스 약점<\/dt><dd>미확인<\/dd>/);
  assert.match(unknown, /지점 권장 속성<\/dt><dd>.*?에테르<\/span>/);
});

test('과거 방부 근거와 별개로 회차와 육성은 실제 3인 방부 칩을 편성 제목 오른쪽에 한 번 표시한다', () => {
  const data = fixture();
  data.teams[0].bangboo = { gameId: '54010', name: '팬팬', condition: '조건을 충족할 때 사용한다.' };
  const recommendations = load(data);
  const args = {
    recommendations, agents: roster.agents, prefix: '../../../', escape,
    catalogAssets: { bangboos: { 54010: { path: 'site/assets/zzz/bangboos/54010.webp' } } },
  };
  assert.equal(recommendations.teams[0].bangboo.gameId, '54010');
  assert.equal(recommendations.teams[0].bangboo.condition, '조건을 충족할 때 사용한다.');
  for (const html of [fixtureBoss(args), agentRecommendationContent({ ...args, agent: roster.agents.find(agent => agent.id === '1081') })]) {
    const heading = html.match(/<header class="zzz-team-heading"><h4>.*?<\/h4><div class="zzz-team-bangboo-chips" data-zzz-bangboo-team data-zzz-bangboo-team-id="fixture-team"[^>]*>(.*?)<\/div><\/header>\s*<[ou]l class="zzz-team-members/);
    assert.ok(heading, 'the chip group comes after the heading and before the team members');
    const chips = heading[1];
    assert.equal([...chips.matchAll(/<a /g)].length, 1);
    assert.match(chips, /<a class="zzz-bangboo-name zzz-team-bangboo-chip" href="[^"]*\/bangboo\/54005\/index\.html\?party=1081%2C1011%2C1031&amp;boos=[^"]*" data-zzz-bangboo-id="54005"[^>]*><img[^>]*src="\.\.\/\.\.\/\.\.\/site\/assets\/zzz-bangboo\/54005\.webp"[^>]*>.*?<strong>에밀리온<\/strong>/);
    assert.match(chips, /교활한 토끼굴 소속 2명 이상/);
    assert.doesNotMatch(chips, /대표|대체 ·|https:/);
    assert.doesNotMatch(html, /data-zzz-bangboo-id="54010"/);
  }
  assert.match(fixtureBoss({ ...args, catalogAssets: {} }), /data-zzz-bangboo-id="54005"/);
});

test('새 편성 선택기는 모든 출시 프로필에서 원본 순서의 3인만 넣고 현재 편성 하나만 렌더한다', () => {
  const recommendations = loadRecommendations();
  const options = { recommendations, agents: roster.agents, prefix: '../../../../', escape };
  const available = cloud.teams.filter(team => team.scope === 'general' || team.generalGuide);
  for (const agent of roster.agents) {
    const html = agentRecommendationContent({ ...options, agent });
    if (agent.releaseStatus === 'upcoming') {
      assert.doesNotMatch(html, /data-zzz-formation\b/, agent.name);
      continue;
    }
    const payload = JSON.parse(html.match(/data-zzz-formation-data>([^<]+)</)[1]);
    const expected = available.filter(team => team.members.some(member => member.agentId === agent.id));
    const groups = payload.groups.flatMap(group => group.entries);
    assert.deepEqual(groups.map(entry => entry.id).sort(), expected.map(team => team.id).sort(), agent.name);
    const initial = html.split('<template ')[0];
    assert.equal([...initial.matchAll(/data-zzz-team="/g)].length, 1, agent.name);
    assert.equal([...initial.matchAll(/현재 캐릭터/g)].length, 1, agent.name);
    for (const team of expected) {
      const template = html.split('data-zzz-formation-template="' + team.id + '">')[1].split('</template>')[0];
      const canonical = team.members.map(member => member.agentId);
      assert.deepEqual(payload.teams[team.id].members, canonical, team.id);
      assert.deepEqual([...template.matchAll(/data-zzz-team-primary="([^"]+)"/g)].map(match => match[1]), canonical, team.id);
      assert.deepEqual(formationProfileIds(template, options.prefix).sort(), canonical.filter(id => id !== agent.id).sort(), team.id);
    }
  }
});

test('레미엘의 25개 근거 편성은 세 운용에 맞게 나뉘고 루멘과 실제 다음 자리를 표시한다', () => {
  const recommendations = loadRecommendations();
  const agent = roster.agents.find(agent => agent.id === '1581');
  const html = agentRecommendationContent({ recommendations, agents: roster.agents, agent, prefix: '', escape });
  const payload = JSON.parse(html.match(/data-zzz-formation-data>([^<]+)</)[1]);
  assert.deepEqual(payload.groups.map(group => [group.id, group.entries.length]), [
    ['remielle-vortex', 12], ['remielle-disorder', 12], ['remielle-hypercarry', 1],
  ]);
  assert.equal(Object.keys(payload.teams).length, 25);
  assert.match(html, /별도 실전 기록[\s\S]*레미엘·피닉스·버니스[\s\S]*performance-explorer\/rotation\/da-3-3-phase-1/);
  assert.ok(!Object.values(payload.teams).some(team => ['1581', '1641', '1171'].every(id => team.members.includes(id))));
  assert.equal([...html.matchAll(/<select data-zzz-formation-manual-pick>/g)].length, 2);
  assert.match(html, /직접 고른 세 명의 3이상·추가 능력·방부 조건/);
  assert.match(html, /data-zzz-formation-manual-abilities hidden/);
  assert.match(html, /data-zzz-formation-manual-bangboo hidden/);
  const { cards } = selection(html);
  const source = new Map(cloud.teams.map(team => [team.id, team]));
  const segments = new Intl.Segmenter('ko', { granularity: 'sentence' });
  for (const [id, card] of cards) {
    const row = source.get(id);
    const rationale = row.generalGuide?.rationale ?? row.rationale;
    const first = segments.segment(rationale)[Symbol.iterator]().next().value.segment.trimEnd();
    const visible = card.split('<details class="zzz-team-evidence">')[0];
    assert.ok(visible.includes('<p class="zzz-team-reason">' + escape(first) + '</p>'), id);
    assert.equal([...visible.matchAll(/class="zzz-formation-lumen"/g)].length, 1, id);
    assert.equal(reasonInCard(card), escape(rationale), id);
    const hasDetails = rationale.trim() !== first ||
      Boolean(row.generalGuide?.formationNote ?? row.formationNote) || formationSeatNotes(row.members).length > 0;
    assert.equal(card.includes('<details class="zzz-team-evidence"><summary>운용 자세히</summary>'), hasDetails, id);
    assert.doesNotMatch(card, /<summary>더 보기<\/summary>|class="zzz-formation-more"/);
    assert.doesNotMatch(card, externalLink, id);
  }
  for (const [id, element, name] of [
    ['guide-1091-1511-1581', '에테르', '남궁우'],
    ['guide-1511-1561-1581', '바람', '벨리나'],
  ]) {
    const template = html.split('data-zzz-formation-template="' + id + '">')[1].split('</template>')[0];
    assert.ok(template.includes('루멘 · <strong>' + element + '</strong>'), id);
    assert.ok(template.includes('레미엘 바로 다음 · ' + name), id);
  }
});

test('회차에서만 대체 가능한 노르마는 별도 링크로 정확한 전투에 도착하고 변형 라벨을 검색한다', () => {
  const recommendations = loadRecommendations();
  const agent = roster.agents.find(agent => agent.id === '1571');
  const options = { recommendations, agents: roster.agents, prefix: '', escape };
  const html = agentRecommendationContent({ ...options, agent });
  assert.match(html, /href="games\/zzz\/bosses\/infernal-revenant\/index\.html\?team=severian-roxy&amp;replace=severian-norma#da-20261120-trial-1" data-agent-boss="da-20261120-trial-1" data-agent-boss-id="infernal-revenant" data-agent-boss-kind="single" data-agent-boss-alternative/);
  assert.doesNotMatch(html, /data-agent-boss="da-20261120-trial-1"[^>]*data-agent-boss-kind="direct"/);
  const boss = bossAtlasPage(options);
  const cards = [...boss.matchAll(/data-zzz-boss-card data-search="([^"]+)"/g)].map(match => match[1]);
  for (const [term, expectedIds] of [['오버클럭형', ['enemy-300042', 'enemy-300052', 'enemy-300062']], ['환영의 화살 유닛', ['enemy-30015']]]) {
    const ids = [...boss.matchAll(/data-zzz-boss-card data-search="([^"]+)"[\s\S]*?data-zzz-boss-link="([^"]+)"/g)]
      .filter(([, label]) => label.includes(term)).map(([, , id]) => id);
    assert.deepEqual(ids.sort(), expectedIds);
  }
  assert.doesNotMatch(boss, /data-zzz-boss-link="enemy-300061"/, '안정 10에서 확인된 프라이데이 오버클럭형 기록은 에너지형까지 증명하지 않는다');
  assert.ok(cards.length > 1);
});

test('실전 스냅샷의 새 멤버만 직접·한 자리·두 자리 역링크로 이어진다', () => {
  const recommendations = loadRecommendations();
  const byTeam = new Map(recommendations.teams.map(team => [team.id, team]));
  const pairedLinks = new Map();
  for (const rotation of recommendations.rotations) for (const encounter of rotation.encounters) {
    const shown = encounter.recommendations.map(row => row.teamSnapshot ?? byTeam.get(row.teamId));
    const primary = new Set(shown.flatMap(team => team.members.map(member => member.agentId)));
    const singles = new Set(shown.flatMap(team => team.members.flatMap(member => member.alternatives.map(option => option.agentId))));
    const paired = new Set(shown.flatMap(team => (team.variants || []).flatMap(option =>
      byTeam.get(option.teamId).members.map(member => member.agentId)
        .filter(id => !team.members.some(member => member.agentId === id)))));
    for (const id of new Set([...primary, ...singles, ...paired])) {
      const rows = encounterAgentRecommendations(recommendations, id).filter(row => row.encounter.id === encounter.id);
      assert.equal(rows.length, 1, encounter.id + '/' + id);
      const [row] = rows;
      assert.ok(shown.includes(row.team), encounter.id + '/' + id);
      if (primary.has(id)) assert.equal(row.kind, 'direct');
      else if (singles.has(id)) assert.equal(row.kind, 'single');
      else {
        assert.ok(['pair', 'reorder'].includes(row.kind));
        assert.ok(row.target.members.some(member => member.agentId === id));
        assert.ok(row.team.variants.some(option => option.teamId === row.teamId));
        if (!pairedLinks.has(rotation.id)) pairedLinks.set(rotation.id, new Set());
        pairedLinks.get(rotation.id).add(encounter.id + '/' + id);
      }
    }
  }
  assert.equal(pairedLinks.get('zzz-33-deadly-assault-20261120').size, 3);
  assert.equal(pairedLinks.get('zzz-33-shiyu-defense-20261127').size, 9);
  assert.equal(pairedLinks.get('zzz-34-deadly-assault-20261202').size, 6);
  assert.equal(pairedLinks.get('zzz-34-shiyu-defense-20261211').size, 26);
  for (const id of ['1011', '1031']) {
    const agent = roster.agents.find(row => row.id === id);
    const html = agentRecommendationContent({ recommendations, agents: roster.agents, agent, prefix: '', escape });
    assert.match(html, /newborn-chain\/index\.html\?team=sunbringer-roxy-robin&amp;replace=sunbringer-anby-nicole#da-20261202-trial-1"[^>]*data-agent-boss-kind="pair"/);
    assert.match(html, /integrated-kusarikku\/index\.html\?team=sunbringer-roxy-robin&amp;replace=sunbringer-anby-nicole#da-20261202-despair-1"[^>]*data-agent-boss-kind="pair"/);
    assert.ok(pairedLinks.get('zzz-34-shiyu-defense-20261211').has('sd-20261211-5-1/' + id));
    assert.match(html, /두 자리 함께 교체/);
  }
});

test('과거 편성의 필터된 대체는 역연결하지 않고 교체 배열과 실제 자리가 어긋나면 거른다', () => {
  const recommendations = load(fixture());
  const encounter = recommendations.rotations[0].encounters[0];
  const base = recommendations.teams[0];
  const byTeam = new Map(recommendations.teams.map(team => [team.id, team]));
  assert.deepEqual(battleReplacementTeams(base, byTeam).map(option => option.kind), ['single', 'pair']);
  const broken = structuredClone(base);
  broken.variants[0].changes.reverse();
  assert.deepEqual(battleReplacementTeams(broken, byTeam).map(option => option.kind), ['single']);
  const reordered = structuredClone(base);
  const target = reordered.variants[0];
  target.targetMembers = [base.members[1], byTeam.get('fixture-linked').members[1], base.members[2]];
  target.changes[0].toAgentId = base.members[1].agentId;
  target.reordered = true;
  byTeam.set(target.teamId, { ...byTeam.get(target.teamId), members: target.targetMembers });
  assert.deepEqual(battleReplacementTeams(reordered, byTeam).at(-1).newAgents, ['1071']);
  encounter.recommendations[0].teamSnapshot = { ...base, variants: [] };
  assert.deepEqual(encounterAgentRecommendations(recommendations, '1061'), []);
  assert.equal(encounterAgentRecommendations(recommendations, '1041')[0].kind, 'single');
});

test('현재 회차는 KST 경계에서 교체되며 정확한 팀·교체 링크를 검증한다', () => {
  const recommendations = loadRecommendations();
  const intervals = recommendations.rotations.map(rotation =>
    [rotation.id, rotation.mode, Date.parse(rotation.start), Date.parse(rotation.end)]);
  const end = Date.parse('2026-12-02T05:00:00+09:00');
  assert.deepEqual([...activeRotations(intervals, end - 1).ids], ['zzz-33-deadly-assault-20261120', 'zzz-33-shiyu-defense-20261127']);
  assert.equal(activeRotations(intervals, end - 1).next, end);
  assert.deepEqual([...activeRotations(intervals, end).ids], ['zzz-33-shiyu-defense-20261127', 'zzz-34-deadly-assault-20261202']);
  const change = Date.parse('2026-12-11T05:00:00+09:00');
  assert.deepEqual([...activeRotations(intervals, change).ids], ['zzz-34-deadly-assault-20261202', 'zzz-34-shiyu-defense-20261211']);
  const switchTime = Date.parse('2026-12-18T05:00:00+09:00');
  const phase2 = 'zzz-34-deadly-assault-20261218';
  assert.deepEqual([...activeRotations(intervals, switchTime).ids], ['zzz-34-shiyu-defense-20261211', phase2]);
  const afterShiyu = Date.parse('2026-12-25T05:00:00+09:00');
  const shiyu2 = 'zzz-34-shiyu-defense-20261225';
  assert.deepEqual([...activeRotations(intervals, afterShiyu).ids], [phase2, shiyu2]);
  const oldIntervals = intervals.filter(([id]) => id !== phase2 && id !== shiyu2);
  assert.deepEqual([...activeRotations(oldIntervals, switchTime).ids], ['zzz-34-shiyu-defense-20261211']);
  assert.equal(activeRotations(oldIntervals, afterShiyu).ids.size, 0);
  const agent = roster.agents.find(row => row.id === '1631');
  const html = agentRecommendationContent({ recommendations, agents: roster.agents, agent, prefix: '', escape });
  assert.match(html, /data-zzz-agent-current hidden><h4>현재 회차/);
  assert.match(html, /<details class="zzz-other-battles" data-zzz-agent-history><summary>전체 회차/, '정적 문서에서는 날짜 판정 전 모든 전투가 한 목록에 있다');
  assert.match(html, /conqueror\/index\.html\?team=severian-norma#sd-20261127-5-1"[^>]*data-agent-boss-kind="direct"/);
  assert.match(html, /airspace-sentinel\/index\.html\?team=severian-roxy#sd-20261211-5-3"[^>]*data-agent-boss-kind="direct"/);
  assert.match(html, /infernal-revenant\/index\.html\?team=severian-roxy#da-20261120-trial-1/);
  assert.deepEqual(encounterTarget(new URL('file:///boss/index.html?team=sunbringer-roxy-robin&replace=sunbringer-anby-nicole#da-20261202-despair-1')),
    { hash: 'da-20261202-despair-1', team: 'sunbringer-roxy-robin', replacement: 'sunbringer-anby-nicole' });
  assert.equal(encounterTarget(new URL('file:///boss/index.html?team=severian-roxy&replace=%5Bbad%5D#da-20261120-trial-1')), null);
  assert.equal(encounterTarget(new URL('file:///boss/index.html#da-20261120-trial-1')), null, '기존 해시는 기본 브라우저 탐색에 넘긴다');
});

test('세베리안 슬롯과 노르마 앞자리 안내는 선택할 실제 세 명과 같은 순서로 렌더링된다', () => {
  const recommendations = loadRecommendations();
  const agent = roster.agents.find(row => row.id === '1631');
  const html = agentRecommendationContent({ recommendations, agents: roster.agents, agent, prefix: '../../../../', escape });
  const { cards, payload } = selection(html);
  assert.deepEqual(payload.groups.map(group => [group.id, group.entries.length, group.fixedAgentIds]), [
    ['stun-support', 8, ['1631']], ['double-stun', 1, ['1631', '1621', '1571']], ['pen-ratio', 1, ['1631', '1141', '1211']],
  ]);
  for (const [id, card] of cards) {
    const seats = [...card.matchAll(/data-zzz-formation-seat="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(seats, payload.teams[id].members, id);
    assert.equal(seats.filter(value => value === agent.id).length, 1, id);
  }
  assert.deepEqual(payload.teams['guide-1311-1621-1631'].members, ['1631', '1621', '1311']);
  assert.deepEqual(payload.teams['guide-1311-1571-1631'].members, ['1631', '1571', '1311']);
  assert.match(cards.get('guide-1311-1571-1631'), /data-zzz-slot-rule="1571" data-zzz-slot-from="2" data-zzz-slot-target="1"/);
  const direct = cards.get('severian-norma');
  const mainNote = direct.match(/<p[^>]*data-zzz-slot-rule="1571" data-zzz-slot-from="2" data-zzz-slot-target="1">([\s\S]*?)<\/p>/)[1];
  assert.match(mainNote, /빠른 지원[\s\S]*?2번 노르마[\s\S]*?앞자리 <strong>1번 세베리안/);
  assert.doesNotMatch(mainNote, /모자 트릭|5초|약실 예열/);
  assert.match(direct, /<details class="zzz-team-evidence"><summary>운용 자세히<\/summary>[\s\S]*?모자 트릭 적중[\s\S]*?기본 5초당 1회[\s\S]*?약실 예열 80% 이상/);
  assert.doesNotMatch(direct, externalLink);
  const second = cards.get('guide-1571-1621-1631');
  assert.match(second, /data-zzz-slot-rule="1571" data-zzz-slot-from="3" data-zzz-slot-target="2"[\s\S]*?앞자리 <strong>2번 록시/);
  assert.doesNotMatch(cards.get('severian-roxy'), /data-zzz-slot-rule="1571"/);
  const potential = cards.get('guide-1141-1211-1631');
  assert.match(potential, /class="zzz-formation-seat-note" data-zzz-slot-rule="1141"[\s\S]*?잠재력 6단계면 · 빠른 지원/);
  const asLycaon = roster.agents.find(row => row.id === '1141');
  const lycaon = selection(agentRecommendationContent({ recommendations, agents: roster.agents, agent: asLycaon, prefix: '../../../../', escape }));
  assert.match(lycaon.cards.get('guide-1141-1211-1631'), /class="zzz-formation-seat-note operation-after" data-zzz-slot-rule="1141"/);
});
