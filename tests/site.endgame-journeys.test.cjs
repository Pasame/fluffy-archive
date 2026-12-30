const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const modes=require('../site/endgame.json');
const {cast,eligible}=require('../site/endgame-theater.js');
const {progress}=require('../site/endgame.js');
const {solve,chooseCycle,canReuse,deployment,elementalCheck,orbitResult}=require('../site/multi-planner.js');
const read=file=>fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8');
const page=game=>read('games/'+game+'/endgame/index.html');
const readIndex=game=>JSON.parse(page(game).match(/data-plan-index>(.*?)<\/script>/)[1]);
const theater=modes.genshin.find(m=>m.id==='theater');
const dec=theater.cycles.find(c=>c.event==='genshin-72-imaginarium-dec');
const jan=theater.cycles.find(c=>c.event==='genshin-imaginarium-2027-01');
const {teams,people}=readIndex('genshin');

test('스타레일 4.8 중재 추천 속성, 나이트 중복 제한과 개방된 종말의 약점을 구분한다',()=>{
  const cycle=id=>modes.hsr.flatMap(m=>m.cycles).find(c=>c.event===id);
  const arbitration=cycle('hsr-48-anomaly-arbitration');
  const shadow=cycle('hsr-48-apocalyptic-shadow');
  assert.equal(arbitration.rooms.length,5);
  assert.ok(arbitration.rooms.every(room=>room.recommendedTypes?.length && !room.weaknesses));
  assert.equal(new Set(arbitration.rooms.slice(0,3).flatMap(room=>room.party)).size,12);
  assert.equal(shadow.rooms.length,3);
  assert.doesNotMatch(shadow.tip,/개방 전/);
  assert.ok(shadow.sources.some(source=>source.includes('timesaver.gg')));
  assert.ok(shadow.rooms.every(room=>room.weaknesses?.length && room.art && !room.recommendedTypes));
  assert.equal(new Set(shadow.rooms.flatMap(room=>room.party)).size,12);
});

test('자료실 진행 중의 제목과 회차·모드가 일치하고 경계·탭 복귀 때 함께 갱신된다',()=>{
  const script=read('site/catalog-personal.js');
  const events=[
    {id:'calendar-only',start:0,end:100,mode:true,title:'이전 일정'},
    {id:'genshin-72-imaginarium-dec',start:1,end:10,mode:'theater',title:'현실 속 환상극'},
    {id:'genshin-abyss-2026-12',start:5,end:20,mode:'abyss',title:'나선 비경'},
  ];
  const link={}, listeners={};
  let now=9;
  const doc={
    querySelector:s=>({'[data-catalog-context]':{textContent:JSON.stringify({game:'genshin',events})},
      '[data-game-live]':link,'[data-game-deadline]':{}})[s],
    getElementById:()=>null,querySelectorAll:()=>[],addEventListener:(name,fn)=>{listeners[name]=fn;},
  };
  vm.runInNewContext(script,{Date:{now:()=>now},document:doc,window:{addEventListener:()=>{}},clearTimeout:()=>{},setTimeout:()=>{}});
  assert.equal(link.href,'endgame/index.html?round=genshin-72-imaginarium-dec#theater');
  assert.match(link.textContent,/환상극.*외 1건/);
  now=10; listeners.visibilitychange();
  assert.equal(link.href,'endgame/index.html?round=genshin-abyss-2026-12#abyss');
  assert.equal(link.textContent,'진행 중 · 나선 비경');
  now=20; listeners.visibilitychange();
  assert.equal(link.hidden,true);
  for (const game of Object.keys(modes)) {
    const context=JSON.parse(read('games/'+game+'/index.html').match(/data-catalog-context>(.*?)<\/script>/)[1]);
    for (const event of context.events.filter(e=>typeof e.mode==='string')) {
      const mode=page(game).split('data-mode="'+event.mode+'"')[1]?.split('<section class="eg-panel"')[0];
      assert.ok(mode?.includes('data-event="'+event.id+'"'),event.id);
    }
  }
});

test('환상극 · 지정 원소, 개막과 초청 각각 6·4명 및 4인 일치와 1명 부족을 회차별로 대조한다',()=>{
  assert.deepEqual(dec.elements,['pyro','hydro','geo']);
  assert.deepEqual(jan.elements,['electro','cryo','anemo']);
  assert.deepEqual(jan.guests,['nicole','durin','xilonen','aino']);
  assert.deepEqual(jan.opening,['yae-miko','beidou','sandrone','charlotte','yumemizuki-mizuki','jahoda']);
  assert.deepEqual(dec.rooms.map(r=>r.act),[3,6,8,10]);
  assert.equal(jan.rooms.length,0);
  assert.deepEqual(theater.difficulties.map(m=>[m.min,m.max,m.level]),[[8,10,60],[12,14,60],[16,20,70],[22,26,70],[28,32,70]]);
  for (const season of [dec,jan]) {
    assert.equal(new Set([...season.guests,...season.opening]).size,10);
    const all=new Set(cast(season,people,new Set()).ids);
    for (const id of [...season.opening,...season.guests]) assert.ok(all.has(id),id);
    const expected=member=>season.elements.includes(people[member].element)||season.guests.includes(member);
    const {ready,near}=eligible(teams,all);
    assert.deepEqual(ready.map(r=>r.team),teams.filter(t=>t.members.every(expected)));
    assert.deepEqual(near.map(r=>r.team),teams.filter(t=>t.members.filter(expected).length===3));
    assert.ok(ready.length>0 && near.length>0);
    assert.ok(!ready.some(r=>r.team.members.includes('anastasya') && season===dec));
    assert.equal(eligible(teams,all,'missing').ready.length,0);
    for (const member of season.guests) {
      const subset=eligible(teams,all,member).ready;
      assert.deepEqual(subset,ready.filter(row=>row.team.members.includes(member)));
    }
  }
});

test('입장 인원은 개막·보유만 한 번씩 세고 초청·친구·활력을 별도로 처리한다',()=>{
  const level=theater.difficulties[0];
  const empty=cast(dec,people,new Set(),{level,friend:'chasca'});
  assert.equal(empty.count,6); assert.equal(empty.missing,2);
  assert.ok(empty.owned.has('chasca') && !empty.owned.has('kinich'));
  const own=new Set([...dec.opening,'traveler-geo','traveler-pyro','traveler-anemo','kinich']);
  const state=cast(dec,people,own,{level,friend:'kinich',vigor:{furina:0,bennett:1,'traveler-geo':2,'traveler-pyro':2,'traveler-anemo':2,kinich:9}});
  assert.equal(state.count,8); assert.equal(state.missing,0);
  assert.deepEqual([...state.active],['bennett','traveler-pyro']);
  for (const friend of ['anastasya','traveler-geo','bennett']) assert.equal(cast(dec,people,own,{friend}).support,'');
  const dup=[{members:['traveler-geo','traveler-pyro','bennett','kinich']}];
  assert.deepEqual(eligible(dup,state.owned),{ready:[],near:[]});
});

test('나선 3개 방의 세로 두 팀, 실팰 7개 가설과 두 팀, 미발표 회차의 빈 명단을 따로 유지한다',()=>{
  for (const [game,mode,event,n] of [['genshin','abyss','genshin-abyss-2026-12',3],
    ['silverpalace','brainstorm','silverpalace-brainstorm-1',7]]) {
    const source=modes[game].find(m=>m.id===mode).cycles.find(c=>c.event===event);
    const cycles=readIndex(game).sources[mode];
    const plan=cycles.find(c=>c.id===event);
    assert.equal(plan.rooms.length,2);
    assert.deepEqual(plan.rooms.map(r=>r.members),source.sides.map(r=>r.party));
    assert.equal(new Set(plan.rooms.flatMap(r=>r.members.map(id=>deployment(game,id)))).size,8);
    assert.equal(source.rooms.length,n*2);
    for (let i=1;i<=n;i++) assert.deepEqual(source.rooms.filter(r=>r.chamber===i).map(r=>r.side),['front','back']);
    const next=cycles.find(c=>c.start>=plan.end);
    assert.equal(chooseCycle(cycles,plan.start,next.id),next);
    assert.equal(next.rooms.length,0);
    assert.equal(chooseCycle(cycles,next.start,plan.id),plan);
    assert.equal(chooseCycle(cycles,next.start),next);
  }
  const back=readIndex('genshin').sources.abyss.find(c=>c.id==='genshin-abyss-2026-12').rooms[1];
  assert.match(elementalCheck(back,back.members,people),/원소 일치/);
  assert.match(elementalCheck(back,['skirk','escoffier','furina','vodyanitsa'],people),/필요/);
  assert.match(elementalCheck(back,['venti','yae-miko','furina','xingqiu'],people),/원소 일치/);
  assert.equal(elementalCheck({},back.members,people),'');
});

test('지맥 제압전 어려움까지 재사용 · 위험부터 고정 유지 및 중복 경고',()=>{
  const team=teams[0], pools=Array.from({length:3},()=>[team]);
  for(const name of ['easy','trained','hard','menacing','fearless','dire']) {
    const solved=solve('genshin',pools,null,pools.map(()=>canReuse(name)?3:10));
    if (['easy','trained','hard'].includes(name)) assert.deepEqual(solved.map(r=>r.team),[team,team,team]);
    else assert.equal(solved,null);
  }
  assert.equal(solve('silverpalace',[[{members:['detective-beak']}],[{members:['detective-claw']}]]),null);
  const turns=readIndex('genshin').sources.stygian;
  const previous=turns.find(c=>c.id==='genshin-72-stygian-onslaught');
  const next=turns.find(c=>c.id==='genshin-73-stygian-onslaught');
  assert.equal(chooseCycle(turns,next.start,previous.id).rooms.length,3);
  assert.equal(chooseCycle(turns,previous.start,next.id).rooms.length,0);
});

test('이환의 마음의 고리 초과 조건 및 일반 편성, 시즌 17의 개별 제한 시간을 구분한다',()=>{
  const {teams,sources:{orbit}}=readIndex('nte');
  const heart=orbit.find(c=>c.id==='nte-15-heart-ring');
  const silence=orbit.find(c=>c.id==='nte-16-silence-ring');
  assert.equal(heart.track,'shared'); assert.equal(silence.track,'split');
  assert.equal(silence.time,undefined);
  for (const [remaining,expected] of [[301,3],[300,2],[181,2],[180,1]]) {
    const time={...heart.time,front:120,back:480-remaining};
    assert.equal(orbitResult(time,false,heart.time.strict).seals,expected);
  }
  for (const room of heart.rooms) {
    assert.equal(room.members.length,0);
    for (const row of room.general) assert.ok(teams.some(t=>t.members.join()===row.join()),row.join());
  }
});

test('명조 5전과 고득점 파티 4팀을 구분하고 총합·개별 기준을 함께 점검한다',()=>{
  assert.match(progress(['5100','5100','5100','4999','2000'],21000,4,5000),/3\/4팀.*합산 점수 충족/);
  assert.match(progress(['5000','5000','5000','5000','0'],21000,4,5000),/1,000점 필요/);
  assert.match(progress(['5000','5000','5000','5000','1000'],21000,4,5000),/4\/4팀.*목표 충족/);
  assert.match(progress(['-1'],15000),/정수/);
  assert.equal(chooseCycle(readIndex('wuwa').sources.whiwa,Date.parse('2026-12-21T05:00:00+09:00'),'wuwa-whiwa-2026-12-21').rooms.length,0);
});
