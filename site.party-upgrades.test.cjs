const { test } = require('node:test');
const assert = require('node:assert/strict');
const { games } = require('./site/build.cjs');
const { partyIndex } = require('./site/my-parties.cjs');
const { matchTeams, groupedMatches, followMember, trialParams, finderParams, materialPath } = require('./site/party-collection.js');
const { partyGroups, rolesFor } = require('./site/party-browser.cjs');
const { narrowTeams } = require('./site/multi-planner.js');
const { agentTeams } = require('./site/zzz-agents.cjs');
const { guideLineups } = require('./site/zzz-formation-catalog.cjs');
const { loadRecommendations } = require('./site/zzz-recommendation-data.cjs');
const { buildRoomPlannerData } = require('./site/zzz-room-planner.cjs');
const { activeRotation, pastRotation, buddyChoices } = require('./site/zzz-room-planner.js');
const { loadRegisteredCatalogs } = require('./site/registered-catalog.cjs');

const input = {
  catalogs: loadRegisteredCatalogs(__dirname,games), profiles: require('./site/profiles.json'),
  assets: require('./site/assets-manifest.json'), hsrRoster: require('./site/hsr-roster.json'),
  docs: require('./site/content.json'), partyGroups: require('./site/party-groups.json'),
  zzzRoster: require('./site/zzz-agents.json'), recommendations: loadRecommendations(),
};
const agents = input.zzzRoster.agents;
input.lineups = guideLineups(agents,input.recommendations);

test('가챠 왕복은 A·B와 선택을 보존하고 다른 탭으로 가면 영입 주소만 정리한다', () => {
  const picks = ['1511','1503'];
  const params = new URLSearchParams('member=1502&compare=1');
  for (const [i, id] of picks.entries()) {
    const expected = { try:id, other:picks[1-i], slot:String(i) };
    assert.deepEqual(trialParams(picks,id), expected);
    finderParams(params,'compare',picks,id);
    assert.deepEqual(Object.fromEntries(params), { member:'1502', compare:'1', ...expected });
    finderParams(params,'basic',picks,id);
    assert.equal(params.toString(), 'member=1502');
    finderParams(params,'slot',picks,id);
    assert.equal(params.toString(), 'member=1502&mode=slot');
  }
  assert.deepEqual(trialParams(['1511'],'1511'), { try:'1511', slot:'0' });
  assert.deepEqual(trialParams([],undefined), {});
});

test('필수 멤버를 바꾸거나 해제할 때 자동 고정만 갱신한다', () => {
  const pins = ['1511','1502','1501'];
  assert.equal(followMember(pins,'1503',true),false);
  assert.equal(followMember(pins,'1511',false),false);
  assert.deepEqual(pins,['1511','1502','1501']);
  assert.equal(followMember(pins,'1503',false),true);
  assert.deepEqual(pins,['1503']);
  assert.equal(followMember(pins,'',false),true);
  assert.deepEqual(pins,['']);
});

test('재료 미리보기 링크는 중복을 빼고 선택한 멤버만 보내며 입력은 변경하지 않는다', () => {
  const ids = ['1511','1502','1511','1503'];
  const base = 'https://example.test/fluffy-archive/tools/hsr-parties/index.html';
  const url = new URL('../../' + materialPath('hsr',ids),base);
  assert.equal(url.pathname,'/fluffy-archive/tools/materials/index.html');
  assert.deepEqual(Object.fromEntries(url.searchParams), {game:'hsr', members:'1511,1502,1503'});
  assert.equal(materialPath('hsr',[]),'');
  assert.deepEqual(ids,['1511','1502','1511','1503']);
});

test('히실렌스 한 명으로 열리는 동일 멤버의 두 운용을 한 조합으로 센다', () => {
  const { teams } = partyIndex('hsr',input);
  const owned = new Set(['1005','1307','1217']);
  const { combinations, counts, matches } = matchTeams(teams,owned);
  const variants = matches.near.filter(row => row.missing[0] === '1410');
  assert.equal(combinations.get('1410').size,1);
  assert.equal(counts.get('1410'),2);
  assert.equal(new Set(variants.map(row=>row.team.href)).size,2);
  assert.deepEqual([...owned],['1005','1307','1217']);
});

test('보유·멤버 조건을 적용한 뒤 도감과 같은 기준으로 묶고 각 얼굴의 상세 경로를 유지한다', () => {
  for (const {id} of games) {
    const { teams, roster } = partyIndex(id,input);
    const pages = new Map(roster.map(person => [person.id, person.detail]));
    assert.ok([...pages.values()].every(path => path?.endsWith('/index.html')));
    for (const team of teams) for (const member of team.members) {
      const detail = pages.get(member);
      assert.ok(detail);
      if (id !== 'hsr') assert.ok(detail.endsWith('/'+member+'/index.html'),detail);
    }
    if (id === 'hsr') continue;
    const rows = id === 'zzz' ? agentTeams(input.lineups) : input.catalogs.get(id).teams;
    const expected = partyGroups(id,rows);
    const owned = new Set(teams[0].members);
    const {matches} = matchTeams(teams,owned);
    assert.equal(groupedMatches(matches.all).length,expected.length);
    const first = teams[0].members[0];
    const {matches: member} = matchTeams(teams,owned,first);
    const possible = expected.filter(g=>g.variants.some(team=>team.members.some(p=>p.character.id===first)));
    assert.equal(groupedMatches(member.all).length,possible.length);
    assert.ok(groupedMatches(member.ready).flat().every(row=>row.team.members.every(m=>owned.has(m))));
    if (id === 'silverpalace') {
      const cinderella = roster.find(person=>person.id==='cinderella');
      assert.equal(roster.find(person=>person.released===cinderella.released).id,'cinderella');
    }
  }
  assert.deepEqual(rolesFor('격파 + 지원'),['격파','지원']);
  assert.deepEqual(rolesFor('무격파 2지원'),['지원']);
  assert.deepEqual(rolesFor('더블 단조'),['단조']);
  assert.deepEqual(rolesFor('풍화·난류'),['이상']);
});

test('직접 선택 목록의 멤버·별칭·보유 교집합은 후보만 줄이고 원본 순서를 보존한다', () => {
  const people = {a:{ name:'펄', aliases:['ㅍ'] }, b:{ name:'스파키' }, c:{ name:'효광' }};
  const rows = [{ members:['a','b'] },{ members:['c','a'] },{ members:['c','b'] }];
  const search = { normalizeName: value=>value, matchesQueryText:(text,word)=>text.includes(word) };
  assert.deepEqual(narrowTeams(rows,'ㅍ 스파',null,people,search),[rows[0]]);
  assert.deepEqual(narrowTeams(rows,'펄',new Set(['a','c']),people,search),[rows[1]]);
  assert.deepEqual(narrowTeams(rows,'',new Set(),people,search),[]);
  assert.deepEqual(narrowTeams(rows,'',null,people,search),rows);
  assert.deepEqual(rows[1].members,['c','a']);
});

test('지난 시유의 머큐리는 전체 목록에서만 해제 가능하며 과거 링크가 현재·미래를 노출하지 않는다', () => {
  const data = buildRoomPlannerData({ agents, recommendations:input.recommendations });
  const now = Date.parse('2026-12-14T12:00:00+09:00');
  const previous = pastRotation(data.rotations,'shiyu',now,new URLSearchParams('past=1'));
  const active = activeRotation(data.rotations,'shiyu',now);
  assert.equal(previous.id,'zzz-33-shiyu-defense-20261127');
  assert.equal(pastRotation(data.rotations,'trial',now,new URLSearchParams({ round:previous.id })),previous);
  assert.equal(pastRotation(data.rotations,'shiyu',now,new URLSearchParams({ round:active.id })),undefined);
  assert.equal(pastRotation(data.rotations,'shiyu',previous.start-1,new URLSearchParams({ round:previous.id })),undefined);
  const owned = new Set(['54019']);
  assert.equal(buddyChoices(previous,data.bangboos,owned).count,1);
  const options = buddyChoices(active,data.bangboos,owned);
  assert.equal(options.count,0);
  assert.ok(options.all.some(boo=>owned.has(boo.id)));
  assert.deepEqual(buddyChoices(null,data.bangboos,owned).current,[]);
  assert.equal(owned.size,1);
  for (const [id,person] of Object.entries(data.people)) {
    const agent = agents.find(a=>a.id===id);
    assert.equal(person.element,agent.baseElement || agent.element);
  }
  for (const round of data.rotations) for (const room of [...round.rooms,round.despair].filter(Boolean)) {
    const encounter = input.recommendations.rotations.find(r=>r.id===round.id).encounters.find(e=>e.id===room.id);
    assert.deepEqual(room.affinity,encounter?.affinityVerified ? encounter.bossAffinity : null);
  }
});
