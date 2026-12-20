const { test } = require('node:test');
const assert = require('node:assert/strict');
const { remaining, partitionRounds, plannerAction, companionDiff, targetRound } = require('../site/endgame.js');
const { possessionSummary, dealerRooms, solveRotation } = require('../site/zzz-room-planner.js');
const { endgamePage } = require('../site/endgame.cjs');
const { bossAtlasPage, bossDetailPage } = require('../site/zzz-boss-atlas.cjs');
const { buildRoomPlannerData } = require('../site/zzz-room-planner.cjs');
const { matchingTeams, differentAffinity } = require('../site/zzz-bosses.js');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { codeInterval, snapshot, scanTimeBoundaries, audit } = require('../qa/time-boundaries.cjs');
const { stamp } = require('../site/calendar.js');
const recommendations = loadRecommendations();
const { agents } = require('../site/zzz-agents.json');
const options = { recommendations, agents, escape: String, prefix:'../../../' };
const data = buildRoomPlannerData(options);
test('지난 회차를 직접 지정하면 이번 기수 및 가장 최근에 끝난 기수보다 먼저 연결한다',()=>{
  const rows = [{ id:'old', start:5,end:10,battles:true },{ id:'recent',start:10,end:15,battles:true },
    {id:'now',start:15,end:21,battles:true},{id:'next',start:21,end:25,battles:false}];
  assert.equal(targetRound(rows,16,'old').id,'old');
  assert.equal(targetRound(rows,16,null).id,'now');
  assert.equal(targetRound(rows,21,null).id,'now');
  assert.equal(targetRound(rows,21,'next').battles,false);
});

test('시유 9인 보유와 방부 미입력·미보유를 구분하고 보유만·팀 고정에서 방부 중복을 검사한다',()=>{
  const members = ['a','b','c','d','e','f','g','h','i'];
  const agents = new Set(members);
  const round = { rooms:[1,2,3].map((number,i)=>({number, id:'room'+number,
    teams:[{id:'t'+number,direct:true,members:members.slice(i*3,i*3+3),
      bangboos:[{id:'b'+number,name:'방부'+number},{id:'common',name:'공통'}]}]})) };
  const full = solveRotation(round,{},{agents,only:true});
  assert.equal(possessionSummary(full.picks,{agents}),'캐릭터 9/9 · 방부 미입력');
  const boos = new Set(['b1','b2']);
  assert.equal(possessionSummary(full.picks,{agents,boos}),'캐릭터 9/9 · 방부 2/3');
  const strict = solveRotation(round,{},{agents,boos,only:true});
  assert.equal(strict.picks,null);
  assert.equal(strict.short[0].buddy,'방부3');
  const pinned = solveRotation(round,{1:'t1'},{agents,pinnedBoos:{1:'common'}});
  assert.equal(pinned.picks[0].bangboo.id,'common');
  assert.equal(new Set(pinned.picks.map(r=>r.bangboo.id)).size,3);
  agents.delete('d');
  const unavailable = solveRotation(round,{2:'t2'},{agents,only:true});
  assert.deepEqual(unavailable.short[0].missing,['d']);
  assert.equal(unavailable.locked[1].id,'t2');
  assert.equal(unavailable.picks,null);
});

test('딜러 방 찾기는 시유·시련·절망의 회차 상성과 직접 편성만 읽고 과거·파생 조합을 제외한다',()=>{
  const people = { a:{element:'전기'} };
  const room = (number, affinity, direct=true) => ({ number, affinity,
    fixed:{weaknesses:['전기']},teams:[{direct,members:['a','b','c']}] });
  const rotations=[{id:'A',mode:'shiyu',start:0,end:10,rooms:[room(1,null),room(2,null,false)]},
    {id:'B',mode:'trial',start:2,end:10,rooms:[room(3,{weaknesses:['전기'],resistances:[]})],
      despair:room(1,{weaknesses:[],resistances:['전기']})}];
  const rows = dealerRooms(rotations,5,'a',people);
  assert.deepEqual(rows.map(r=>r.affinity),['상성 미확인','약점','저항']);
  assert.deepEqual(rows.map(r=>r.title),['시유 · 1번 방','강습 · 시련 3','강습 · 절망']);
  assert.equal(dealerRooms(rotations,10,'a',people).length,0);
  assert.equal(dealerRooms(rotations,5,'a',people,{agents:new Set(['a']),only:true}).length,0);
});
const edge = stamp('2026-12-18T05:00:00+09:00');

test('종료한 강습은 지난 편성으로, 진행 중인 시유는 시유로 연결한다', () => {
  const records = mode => data.rotations.filter(r => r.mode === mode && r.start < edge)
    .map(r => ({...r, battles:r.rooms.some(room => room.teams.length)}));
  assert.equal(plannerAction(records('trial'), edge - 1), 'current');
  assert.equal(plannerAction(records('trial'), edge), 'past');
  assert.equal(plannerAction(records('shiyu'), edge), 'current');
  assert.equal(plannerAction([], edge), 'atlas');
  const next = { start:edge + 1, end:edge + 100, battles:true };
  assert.equal(plannerAction([next], edge), 'atlas');
  assert.equal(plannerAction([...records('trial'), next], edge + 1), 'current');
  assert.equal(plannerAction([{ ...next, estimated:true }], edge + 1), 'atlas');
});

test('현재 회차와 남은 시간이 먼저 보이고 직접 연결한 과거·미래 회차는 닫히지 않는다', () => {
  const rows = [
    {id:'past', start:edge-20, end:edge-10}, {id:'recent', start:edge-10, end:edge},
    {id:'next', start:edge+100, end:edge+200, estimated:true}, {id:'now', start:edge, end:edge+100},
  ];
  const pick = id => partitionRounds(rows, edge, id);
  assert.deepEqual(pick().main.map(r => r.id), ['now','next']);
  assert.deepEqual(pick().history.map(r => r.id), ['recent','past']);
  assert.equal(pick('past').main[0].id, 'past');
  assert.deepEqual(pick('past').history.map(r => r.id), ['recent']);
  assert.equal(pick('next').main[0].state, '예상');
  assert.equal(pick('unknown').main[0].id, 'now');
  assert.equal(remaining(edge, edge-1), '1분 남음');
  assert.equal(remaining(edge, edge), '');
  assert.equal(remaining(edge, edge-25*3600000), '1일 1시간 남음');
});

test('혼돈·허구 등 다른 모드에서 겹치는 캐릭터는 충돌 없이 동료 차이만 비교한다', () => {
  const teams = (...members) => members.map(text => ({members:text.split(',')}));
  const base = teams('a,b,c,d','e,f,g,h');
  const other = teams('b,a,i,c','e,h,g,f','j,k,l,m');
  assert.deepEqual(companionDiff(base, other), {
    same:['a','b','c','e','f','g','h'], add:['i','j','k','l','m'], remove:['d'],
  });
  assert.deepEqual(companionDiff(base, base).add, []);
  assert.deepEqual(companionDiff([], []).same, []);
});

test('엔드 화면과 보스 상세가 미확인 과거 상성을 추정하거나 현재 방을 빈칸으로 채우지 않는다', () => {
  const html = endgamePage({ ...options, game:{id:'zzz',name:'젠레스 존 제로'},
    calendar:require('../site/calendar.json'), zzzRoster:{ agents } });
  assert.match(html, /data-eg-rooms="[^"]+\?mode=trial#zzz-room-planner"/);
  const sample = html.split('data-event="zzz-33-deadly-assault-20261120"')[1].split('</details>')[0];
  assert.match(sample, /약점 <span>미확인<\/span>/);
  const page = bossAtlasPage(options);
  assert.match(page, /data-zzz-missing-modes/);
  assert.doesNotMatch(page, /data-zzz-current-slot-empty/);
  for (const rotation of data.rotations) {
    for (const room of [...rotation.rooms, rotation.despair].filter(Boolean)) {
      if (!room.bossId || !room.teams.length) continue;
      const detail = bossDetailPage({ ...options, bossId:room.bossId });
      assert.ok(detail.includes('mode=' + rotation.mode + '&round=' + rotation.id + '&battle=' +
        room.id + '#zzz-room-planner'), room.id);
    }
  }
});

test('시유·시련·절망의 보유 약점 필터는 실제 방의 3인·방부·기본 속성을 함께 확인한다', () => {
  const room = data.rotations.find(row => row.id === 'zzz-34-deadly-assault-20261202').despair;
  assert.deepEqual(room.affinity.weaknesses, ['불']);
  assert.deepEqual(room.fixed.weaknesses, []);
  assert.ok(differentAffinity(room.affinity,room.fixed));
  const set = rows => new Set(rows);
  for (const rotation of data.rotations) {
    for (const battle of [...rotation.rooms, rotation.despair].filter(Boolean)) {
      const all = matchingTeams(battle, data.people, null, null, {});
      assert.deepEqual(all, battle.teams);
      for (const team of all) {
        const owned = set(team.members);
        const filter = (flags,boos) => matchingTeams(battle,data.people,owned,boos,flags).includes(team);
        assert.equal(filter({ owned:true }), team.bangboos.length > 0);
        assert.equal(filter({ owned:true }, set(['absent'])), false);
        if (team.bangboos.length) assert.equal(filter({ owned:true }, set([team.bangboos[0].id])), true);
        assert.equal(filter({ weak:true }), team.members.some(id => {
          const agent = agents.find(a => a.id === id);
          return battle.affinity?.weaknesses?.includes(agent.baseElement || agent.element);
        }));
        owned.delete(team.members[0]);
        assert.equal(filter({ owned:true }), false);
      }
    }
  }
  assert.ok(!differentAffinity({weaknesses:['불','전기']},{weaknesses:['전기','불']}));
  assert.ok(differentAffinity(null,{weaknesses:[],resistances:[]}));
});

test('관리용 시간 감사는 영구·기한 미공개·한국 날짜·시각 마감과 회차 교체를 구분한다', () => {
  const ending = codeInterval({code:'test',validThrough:'2026-12-18T04:59:59+09:00'});
  assert.equal(ending.end, edge);
  assert.equal(codeInterval({code:'date',validThrough:'2026-12-17'}).end, stamp('2026-12-18'));
  for (const availability of ['permanent','no-published-deadline']) {
    assert.equal(codeInterval({code:'open',availability}).end, Infinity);
  }
  const group = { game:'zzz', kind:'code', label:'리딤', rows:[ending,
    codeInterval({code:'next', validFrom:'2026-12-18T06:00:00+09:00'})] };
  const {checks,gaps} = scanTimeBoundaries([group],edge);
  assert.equal(checks[0].before[0].id,'test');
  assert.deepEqual(checks[0].exact,[]);
  assert.deepEqual(checks[0].after,[]);
  assert.equal(checks[1].exact[0].id,'next');
  assert.equal(gaps[0].next,'2026-12-18T06:00:00.000+09:00');
  assert.deepEqual(snapshot({ ...group, kind:'version',
    rows:[{id:'3.3',start:edge-40,end:edge+2},{id:'3.4',start:edge,end:Infinity}] }, edge).map(x => x.id), ['3.4']);
  const report = audit(edge);
  assert.deepEqual(new Set(report.checks.map(r => r.kind)), new Set(['version','round','code']));
  assert.equal(new Set(report.checks.map(r => r.game)).size, 6);
  const current = report.checks.find(c => c.mode === 'assault' && c.at === report.at);
  assert.ok(current.before.some(row => row.id === 'zzz-34-deadly-assault-20261202'));
  assert.ok(current.exact.every(row => row.id !== 'zzz-34-deadly-assault-20261202'));
  assert.deepEqual(current.exact.map(row => row.id), ['zzz-34-deadly-assault-20261218']);
});
