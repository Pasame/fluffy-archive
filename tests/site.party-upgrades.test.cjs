const { test } = require('node:test');
const assert = require('node:assert/strict');
const { games } = require('../site/build.cjs');
const { partyIndex } = require('../site/my-parties.cjs');
const { matchTeams, groupedMatches, followMember, trialParams, finderParams, materialPath,
  candidateOrder, lineupCount, recruitOutcomes, closestMissing } = require('../site/party-collection.js');
const { partyGroups, rolesFor, starRailGroups } = require('../site/party-browser.cjs');
const { narrowTeams, remainingUnits, propose, seatChanges } = require('../site/multi-planner.js');
const { parsePreview } = require('../site/team-planner.js');
const { characterCost } = require('../site/party-costs.cjs');
const { agentTeams } = require('../site/zzz-agents.cjs');
const { guideLineups } = require('../site/zzz-formation-catalog.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { buildRoomPlannerData } = require('../site/zzz-room-planner.cjs');
const { activeRotation, pastRotation, buddyChoices } = require('../site/zzz-room-planner.js');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');

const input = {
  catalogs: loadRegisteredCatalogs(require('node:path').resolve(__dirname, '..'),games), profiles: require('../site/profiles.json'),
  assets: require('../site/assets-manifest.json'), hsrRoster: require('../site/hsr-roster.json'),
  docs: require('../site/content.json'), partyGroups: require('../site/party-groups.json'),
  zzzRoster: require('../site/zzz-agents.json'), recommendations: loadRecommendations(),
};
const agents = input.zzzRoster.agents;
input.lineups = guideLineups(agents,input.recommendations);

test('보유만은 자동·직접 후보에 같은 검색을 적용하며, 부족해도 미보유 후보를 확정하지 않는다',()=>{
  const search = { normalizeName: value=>value, matchesQueryText:(text,word)=>text.includes(word) };
  const people = Object.fromEntries(['a','b','c','d','e','f','g'].map(id=>[id,{name:id}]));
  const owner = new Set(['a','b','c','d','e','f']);
  const fixed = {members:['a','b','c']}, available={members:['d','e','f']}, wanted={members:['d','e','g']};
  const panels = [{ candidates:[fixed], locked:fixed, filter:{text:''} },
    {candidates:[fixed,available,wanted],filter:{text:''}}];
  const find = strict=>propose('nte',panels,[10,10],owner,true,strict,people,search);
  assert.deepEqual(find(true).options[1].rows,[available]);
  assert.deepEqual(find(true).result.map(x=>x.team),[fixed,available]);
  panels[1].filter.text='g';
  assert.equal(find(true).result,null);
  assert.deepEqual(find(true).missingRows,[{index:1,missing:['g']}]);
  assert.deepEqual(find(false).result.map(x=>x.team),[fixed,wanted]);
  panels[1].filter.owned=true;
  assert.equal(find(false).result,null);
  panels[1].filter.text='';
  panels[1].locked=fixed;
  assert.equal(find(false).result,null);
});

test('명조 피로도는 고정된 방과 방랑자 전환을 합산하고 해제한 층과 현재 방을 제외한다',()=>{
  const locks=[{members:['rover-havoc','a']},{members:['a','b']},{members:['rover-spectro','a']}];
  const left = remainingUnits('wuwa',locks,[6,0,5],2);
  assert.equal(left('rover-aero'),4);
  assert.equal(left('a'),4);
  assert.equal(left('b'),10);
  assert.equal(remainingUnits('wuwa',locks,[6,0,5],1)('rover-aero'),0);
});

test('스타레일 자유 편성 미리보기는 순서와 2·3파티를 보존하고 미등록 또는 중복된 캐릭터를 거부한다',()=>{
  const data = partyIndex('hsr',input);
  const roster = new Set(data.roster.map(p=>p.id));
  const two = '1505,8010,1511,1217;1001,1002,1003,1004';
  const three = two+';1005,1006,1008,1009';
  for (const lineups of [two,three]) {
    assert.deepEqual(parsePreview(lineups,roster)?.map(p=>p.members.join(',')).join(';'),lineups);
  }
  for (const invalid of [two.replace('1001','8008'),two.replace('1217','1505'),three.replace('1005','broken'),two+';',two.slice(2)]) {
    assert.equal(parsePreview(invalid,roster),null);
  }
});

test('붕스 교체 후보는 다른 세 자리와 순서가 같은 실제 공략만, 명함 코스트만 비교한다',()=>{
  const data = partyIndex('hsr',input);
  const people = Object.fromEntries(data.roster.map(p=>[p.id,{cost:characterCost(p.id)}]));
  const current = data.teams.find(t=>t.members.join(',')==='1505,1502,1511,1503');
  const changes = seatChanges([current],data.teams,people,new Set(['1503']),new Set(['1217']));
  assert.equal(changes[0].to,'1217');
  assert.equal(changes[0].delta,-1);
  assert.ok(changes.every(c=>data.teams.includes(c.team) && c.team.members.slice(0,3).join(',')==='1505,1502,1511'));
  assert.equal(seatChanges([current,{members:['1217']}],data.teams,people,new Set(['1503'])).some(c=>c.to==='1217'),false);
});

test('영입 비용에서 제외할 주인공 18형태를 확인하고 다른 5성·공유 레벨까지 제외하지 않는다', () => {
  const expected = {
    hsr: ['8002','8004','8006','8008','8010'],
    genshin: ['anemo','cryo','dendro','electro','geo','hydro','pyro'].map(s => 'traveler-'+s),
    wuwa: ['aero','electro','havoc','spectro'].map(s => 'rover-'+s),
    silverpalace: ['detective-beak','detective-claw'],
  };
  for (const {id} of games) {
    const { roster } = partyIndex(id,input);
    assert.deepEqual(roster.filter(p => p.unlock).map(p => p.id).sort(), expected[id] || []);
    assert.ok(roster.filter(p => p.unlock).every(p => p.detail.endsWith('/index.html')));
  }
});

test('붕스 공략 묶음은 내 파티의 실편성과 동일하고 동시 교체만 따로 꾸며내지 않는다', () => {
  const index = partyIndex('hsr',input);
  const group = input.partyGroups[0];
  const guides = [...input.docs.filter(d => d.party && !group.variants.includes(d.id)),
    {id:group.id, title:group.title, party:{category:group.category}, partyGroup:group}];
  const groups = starRailGroups(guides,input.docs,index,'../../');
  const rows = groups.flatMap(g => g.variants);
  assert.equal(groups.length,44);
  assert.equal(rows.length,288);
  assert.equal(groupedMatches(matchTeams(index.teams,new Set()).matches.all).length,groups.length);
  assert.deepEqual(new Set(rows.map(row => row.id)), new Set(index.teams.map(row => row.members.join('-'))));
  for (const row of rows) {
    const team = index.teams.find(t => t.members.join('-') === row.id);
    assert.equal(row.guide,'../../'+team.href);
    assert.ok(row.members.includes(row.lead));
  }
  const simultaneous = rows.filter(row => (row.members.includes('1505') && row.members.includes('8010') &&
    row.members.includes('1217')) || row.id === '1310-1303-8006-1301');
  assert.deepEqual(simultaneous.map(t => t.id).sort(),['1310-1303-8006-1301','1505-1502-8010-1217','1505-8010-1511-1217']);
  assert.ok(simultaneous.every(team => team.guide.includes('lineup='+team.members.join(','))));
  assert.ok(!rows.some(row => row.members.includes('1505') && row.members.includes('1501')));
});

test('새 인원 조합 수를 먼저, 같은 조합의 운용 수를 다음으로 비교한다', () => {
  const { teams } = partyIndex('hsr',input);
  const owned = new Set(['키레네','에버나이트','카스토리스','곽향','카프카','은랑'].map(name =>
    input.profiles.find(p => p.name === name).characterId));
  const stats = matchTeams(teams, owned);
  assert.equal(stats.counts.get('1409'), 2);
  assert.equal(stats.counts.get('1410'), 2);
  assert.deepEqual([...stats.counts.keys()].sort(candidateOrder(stats)).slice(0,2),['1410','1409']);
});

test('가상 A만·B만·둘 다 영입에서 기존 보유와 제3의 미보유 후보를 제외한다', () => {
  const teams = ['abc','abd','adb','ace','ade','aed','def'].map(ids => ({ members:[...ids] }));
  const owned = new Set(['a','b','c']);
  const matches = matchTeams(teams,owned).matches;
  const result = recruitOutcomes(matches.all,['d','e']);
  assert.deepEqual(lineupCount(result.single.get('d')),{combinations:1,tactics:2});
  assert.deepEqual(lineupCount(result.single.get('e')),{combinations:1,tactics:1});
  assert.deepEqual(lineupCount(result.all),{combinations:3,tactics:5});
  assert.deepEqual(lineupCount(result.together),{combinations:1,tactics:2});
  assert.equal(recruitOutcomes(matches.all,['d','d']).together.length,0);
  assert.deepEqual([...owned],['a','b','c']);
  assert.deepEqual(closestMissing(matches.all),[]);
  assert.deepEqual(closestMissing([]),[]);
  assert.deepEqual(closestMissing(matches.all.slice(1)),[['d'],['d'],['e']]);
});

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
