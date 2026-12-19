const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mergeDrawRecord } = require('./site/limited-draws.js');
const { groupEvents, renderDeadlines, stamp } = require('./site/calendar.js');
const calendar = require('./site/calendar.json');

test('두 탭에서 각각 바꾼 재화·티켓과 다른 목표를 모두 보존한다', () => {
  const state = (crystals, tickets, goal = 'both') => ({ goal, fields: { crystals, tickets, convert: false } });
  const before = state('1600', '0');
  const remote = state('3200', '0', 'motive');
  assert.deepEqual(mergeDrawRecord(before, state('1600', '5'), remote), state('3200', '5', 'motive'));
  assert.deepEqual(mergeDrawRecord(before, state('', '0'), remote), state('', '0', 'motive'));
  assert.deepEqual(mergeDrawRecord(before, state('1600', '2'), state('0', '0')), state('0', '2'));
});
test('명조는 4.0 점검 직전에 이전 우편이 끝나며 새 우편과 로그인 선물을 분리한다', () => {
  const { events } = calendar;
  const get = id => events.find(e => e.id === 'wuwa-' + id);
  const previous = get('38-maintenance-compensation');
  assert.equal(previous.end, '2026-12-22T05:00:00+09:00');
  assert.equal(previous.end, get('40-embers-of-the-everbright').start);
  assert.ok(!previous.endEstimated);
  const next = get('40-maintenance-compensation');
  assert.equal(next.start, '2026-12-22T12:00:00+09:00');
  assert.ok(next.endUnknown && !next.end);
  assert.deepEqual(next.rewards.map(r => [r.name, r.quantity]), [['별의 소리', 300], ['결정 용제', 2]]);
  assert.deepEqual(get('40-launch-mail').rewards.map(r => [r.name, r.quantity]), [['금빛 파도의 무늬', 10], ['결정 용제', 10]]);
});

test('이환 마음의 고리는 한국 시간 06시에 교체되고 보상 수량을 추정하지 않는다', () => {
  const route = calendar.events.find(row => row.id === 'nte-15-heart-ring');
  assert.equal(route.type, 'endgame');
  assert.equal(Date.parse(route.start), Date.parse('2026-12-17T06:00:00+09:00'));
  assert.equal(Date.parse(route.end), Date.parse('2026-12-31T06:00:00+09:00'));
  assert.deepEqual(route.rewards.map(item => [item.name, item.quantity]), [['환석', null], ['폰즈', null], ['운행 기록', null]]);
});


test('묶음은 개별 본문을 보존하고 전체 공지의 한정·상시 보상을 구분한다', () => {
  const rewards = name => ({ name, quantity: 40, drawPreview: true });
  const base = { game: 'genshin', type: 'event', title: '첫 일정', version: '7.2', start: '2026-12-01', end: '2026-12-16', rewards: [rewards('원석')] };
  const events = [40,560,60,60].map((quantity, id) => ({ ...base, id: 'g'+id, rewards: [{ ...rewards('원석'), quantity }] }));
  const group = rows => groupEvents(rows, stamp('2026-12-14'))[0];
  assert.equal(group(events).rewards[0].quantity, 720);
  assert.deepEqual(group(events).members.map(row => row.id), ['g0','g1','g2','g3']);
  assert.equal(group(events.slice(1)).rewards[0].quantity, 680);
  assert.equal(group(events).rewards[0].quantity, 720);
  assert.equal(group(events).members[0].rewards[0].quantity, 40);
  const mixed = [{ ...events[0], rewards: [{ ...rewards('성옥'), quantity: 1200, permanent: 200 }] },
    { ...events[1], rewards: [{ ...rewards('성옥'), quantity: 500 }] }];
  assert.deepEqual(group(mixed).rewards.map(r => r.quantity), [1500, 200]);
  assert.deepEqual(group(mixed).rewards.map(r => r.name), ['성옥','성옥 (상시)']);
  assert.ok(group(mixed).rewards.every(r=>!r.permanent),'묶음에서 상시분을 다시 표시하지 않음');
  assert.equal(group(mixed).members[0].rewards[0].permanent,200);
  const unverified = group([events[0], { ...events[1], rewards: [{ name: '원석', quantity: 70 }, { name: '원석' }] }]);
  assert.equal(unverified.rewards[0].quantity, 40);
  assert.ok(unverified.rewards.every(r => r.quantity !== 110));
  assert.equal(calendar.events.find(e => e.id === 'hsr-47-fluffy-kitchen').rewards.find(r => r.name === '성옥').permanent, 200);
});

test('같은 마감이어도 유형·미래 시작·마감 동작이 다르면 분리하고 각 일정으로 이동한다', () => {
  const now = stamp('2026-12-14');
  const row = (id, start, type = 'gacha') => ({ event: { game:'zzz', id, type, title:id, version:'3.4', start, end:'2026-12-16' },
    kind:'participate', time:stamp('2026-12-16'), display:'12/15', label:'참여 마감' });
  const entries = [row('a','2026-12-01'),row('b','2026-12-02'),row('c','2026-12-15'),row('d','2026-12-01','event')];
  const out = renderDeadlines(entries,[{id:'zzz',name:'젠레스 존 제로'}],now);
  assert.equal(out.match(/data-deadline-bundle=/g)?.length, 1);
  assert.deepEqual([...out.matchAll(/data-calendar-jump="([^"]+)"/g)].map(m=>m[1]).sort(), ['a','b','c','d']);
  assert.doesNotMatch(out,/data-check-event|type="checkbox"|참여 완료|수령 완료/);
  assert.match(out, /픽업[^<]*2건/);
  assert.doesNotMatch(renderDeadlines([entries[0],{...entries[1],kind:'claim'}],[{id:'zzz',name:'젠레스'}],now),/data-deadline-bundle/);
});
const fs = require('node:fs');
const { lastSlot, matchTeams } = require('./site/party-collection.js');
const index = game => JSON.parse(fs.readFileSync('tools/' + game + '-parties/index.html','utf8').match(/data-party-index>(.+?)<\/script>/)[1]);
test('모든 고정 멤버와 후보는 원본 공략만 연결하며 멤버 순서를 보존한다', () => {
  for (const game of ['hsr','zzz','genshin','wuwa','nte','silverpalace']) {
    const teams = index(game);
    for (const team of teams) for (const id of team.members) {
      const pins = team.members.filter(member => member !== id).reverse();
      const candidates = lastSlot(teams,pins);
      assert.ok(candidates.get(id).includes(team), team.name);
      for (const [other, rows] of candidates) for (const row of rows) {
        assert.deepEqual([...pins,other].sort(), row.members.slice().sort());
      }
    }
    assert.equal(lastSlot(teams, Array(teams[0].members.length-1).fill(teams[0].members[0])).size,0);
  }
  assert.ok(lastSlot(index('hsr'), ['1005','1217','1410']).get('1307').length >= 2);
});
test('가상 영입은 한 명으로 열리는 편성만 세고 보유 기록을 유지한다', () => {
  const teams = index('zzz');
  const ids = ['1011','1031','1211','1571','1611','1621'];
  const owned = new Set(ids);
  const result = matchTeams(teams, owned);
  for (const id of ['1601','1661']) {
    const after = matchTeams(teams,new Set([...owned,id]));
    assert.equal(result.counts.get(id),after.matches.ready.length - result.matches.ready.length);
    assert.ok(result.counts.get(id) > 0);
  }
  assert.deepEqual([...owned],ids);
});
const { solve, deployment, timeLeft } = require('./site/multi-planner.js');
const { activeRotation, solveRotation } = require('./site/zzz-room-planner.js');
const parseData = (path, key) => JSON.parse(fs.readFileSync(path, 'utf8').split(key + '>')[1].split('</script>')[0]);
const when = Date.parse('2026-12-14T20:00:00+09:00');

test('시유 3개 방은 실제 보유자와 방부를 우선하고, 고정한 편성은 바꾸지 않는다', () => {
  const { rotations } = parseData('games/zzz/bosses/index.html','data-zzz-room-data');
  const round = activeRotation(rotations,'shiyu',when);
  const agents = new Set(['1611','1011','1031','1641','1561','1581','1631','1621','1491']);
  const chosen = solveRotation(round, {}, { agents }).picks;
  assert.deepEqual(new Set(chosen.flatMap(p => p.team.members)), agents);
  assert.equal(new Set(chosen.map(p => p.bangboo.id)).size,3);
  const old = solveRotation(round).picks[0].team;
  const pin = solveRotation(round, {1:old.id}, { agents }).picks[0].team;
  assert.equal(pin.id,old.id);
  const room = i => ({ number: i, teams:[{ members:[i], direct:true, bangboos:[{id:'a'+i},{id:'b'+i}] }] });
  assert.deepEqual(solveRotation({rooms:[1,2,3].map(room)}, {}, {boos:new Set(['b1','b2','b3'])})
    .picks.map(p => p.bangboo.id), ['b1','b2','b3']);
});

test('캐릭터 중복·고정 충돌을 검사하고, 같은 주인공의 전환과 탑 피로도를 구분한다', () => {
  for (const [game,a,b] of [['hsr','8007','8009'], ['hsr','1001','1224'], ['genshin','traveler-hydro','traveler-anemo'], ['wuwa','rover-aero','rover-havoc']]) {
    const rows = [[{members:[a]}],[{members:[b]}]];
    assert.equal(solve(game, rows), null);
    assert.equal(deployment(game,a),deployment(game,b));
  }
  const pools = [[{ members:['a','b','c'] }], [{ members:['b','x','y'] }]];
  assert.equal(solve('wuwa', pools, null,[6,5]),null);
  assert.ok(solve('wuwa', pools, null,[5,5]));
  const candidates = [[{members:['a'],encounter:true}, {members:['b']}], [{members:['a']},{members:['c']}]];
  assert.deepEqual(solve('genshin',candidates,new Set(['a','b'])).map(r=>r.team.members[0]),['b','a']);
  assert.deepEqual(solve('genshin',candidates).map(r=>r.team.members[0]),['a','c']);
});

test('모드별 기본 배정은 같은 자료의 온전한 공략이며 회차 예시와 일반 편성을 분리한다', () => {
  for (const [game,n] of [['hsr',3],['wuwa',4],['genshin',2],['nte',2]]) {
    const {teams,people,sources} = parseData('games/'+game+'/endgame/index.html','data-plan-index');
    const result=solve(game,Array(n).fill(teams));
    assert.equal(result.length,n);
    const ids = result.flatMap(p => p.team.members);
    assert.equal(new Set(ids.map(id=>deployment(game,id))).size,ids.length);
    assert.ok(ids.every(id=>people[id]));
    assert.ok(result.every(p=>teams.includes(p.team)));
    for(const cycles of Object.values(sources)) for(const c of cycles) {
      assert.ok(c.start < c.end);
      assert.ok(c.rooms.every(r => r.members.every(id=>people[id])));
    }
  }
});

test('궤도 너머 공유 시간은 공백과 잘못된 시간을 0초로 취급하지 않는다', () => {
  assert.equal(timeLeft([360,90,110]),160);
  assert.equal(timeLeft([360,90,301]),-31);
  for (const row of [[360,100,''], [0,0,0], [300,-1,15], [360,380,20], [120,0,123],['0.5',0,0]]) assert.equal(timeLeft(row),null);
});

const { gaps, basisKey } = require('./site/stat-saves.js');
const engine = require('./engine.js');

test('목표 스탯은 같은 행·조건·선택지만 부족분으로 요약한다', () => {
  const row = {id:'crit', basis:'권장전투|치명타 확률|90% / 100%', value:'97%', index:1};
  const record = {tier:'권장', rows:[row]};
  const goals = {[basisKey(row.id,row.basis)]:['치명타 확률','90% / 100%']};
  assert.equal(gaps(record,goals), '치확 3%p 부족');
  assert.equal(gaps({...record,tier:'종결'},goals),'조건 재확인');
  assert.equal(gaps({...record,rows:[{...row,basis:row.basis.replace('전투','마을')}]},goals),'조건 재확인');
  assert.equal(gaps({...record,rows:[{...row,index:2}]},goals),'조건 재확인');
  assert.equal(gaps({...record,rows:[{...row,value:'100%'}]},goals),'입력한 항목 충족');
});

test('아하 +0.1은 전투 속도·버프와 순위 변동을 매번 다시 계산해 마을 목표를 구한다', () => {
  const cfg = engine.defaults();
  cfg.slots[2] = engine.slot('eva',125);
  for(const buff of [false,true]) {
    cfg.slots[0].eidolon = buff;
    cfg.slots[0].buffActive = buff;
    const initial = JSON.stringify(cfg);
    const result = engine.solve(cfg,2,0.1,'lead');
    const ahead = speed => speed - engine.snapshot(cfg,{2:speed}).aha;
    assert.ok(ahead(result.combat) >= 0.1 - 1e-9);
    assert.ok(ahead(result.combat-0.01) < 0.1);
    assert.equal(JSON.stringify(cfg),initial);
  }
});

const materialData = require('./site/materials.json');
const { stockValue, farmDay, recipes, validGoals, totals } = require('./site/materials.js');
function materialIndex(data) {
  const people = Object.fromEntries(Object.keys(data.characters).map(id=>[id,{name:id}]));
  return recipes({...data,people});
}
test('여섯 게임의 단계별 비용은 구간을 나눠도 같고, 공유 레벨을 중복 계산하지 않는다', () => {
  for (const [game,data] of Object.entries(materialData)) {
    const items = materialIndex(data);
    assert.equal(Object.keys(data.characters).length,
      [...fs.readFileSync('tools/'+game+'-parties/index.html','utf8').matchAll(/data-own-id="/g)].length);
    for (const [id,item] of items) {
      const max = item.caps.length-1;
      assert.ok(item.cost.length && max>0,game+'/'+id);
      assert.equal(new Set(item.cost.map(r=>r[0])).size,item.cost.length,id);
      for (const [name,...cost] of item.cost) {
        assert.ok(name && cost.length===max && cost.every(n=>Number.isSafeInteger(n)&&n>=0),game+'/'+id+'/'+name);
        assert.ok(cost.some(Boolean),name);
      }
      const merged = (a,b) => totals(items, validGoals(items,{[id]:[a,b]}));
      assert.equal(merged(0,max+1).length,0);
      const sum = new Map();
      for (let n=0;n<max;n++) {
        const step=merged(n,n+1);
        assert.ok(step.length);
        for(const row of step) sum.set(row.name,(sum.get(row.name)||0)+row.qty);
      }
      assert.deepEqual(new Map(merged(0,max).map(row=>[row.name,row.qty])),sum);
    }
    for (const group of data.shared||[]) {
      for (const id of group) assert.deepEqual(data.characters[id],data.characters[group[0]], game+'/'+id);
      assert.equal(validGoals(items,Object.fromEntries(group.map(id=>['c:'+id,[0,2]]))).size,1);
    }
    assert.equal(validGoals(items,{'c:__proto__':[0,1],'toString':[0,8]}).size,0);
  }
});
test('실팰 출시판과 명조 누계, 원신 요일 및 재료 합계와 보유 수량',()=>{
  for (const [game,amount] of Object.entries({zzz:800000,wuwa:170000,nte:525000,silverpalace:354000,genshin:420000})) {
    for(const cost of Object.values(materialData[game].characters)) {
      assert.equal(cost[0].slice(1).reduce((a,b)=>a+b),amount,game);
    }
  }
  const items=materialIndex(materialData.genshin);
  const plan=validGoals(items,{'c:furina':[0,2],'c:bennett':[0,2],'t2:furina':[0,1]});
  const rows=totals(items,plan);
  assert.equal(rows[0].name,'모라');
  assert.equal(rows[0].qty,132500);
  assert.equal(rows[0].targets.size,3);
  assert.equal(stockValue('12,500'),12500);
  for (const raw of ['-1', '1e2', '1,00','8.5','0x20',null,'1000000000']) assert.equal(stockValue(raw),null);
  for(const [key,item] of items) if(item.type!=='character') {
    const days = item.cost.flatMap(([name])=>materialData.genshin.days[name]?.days||[]);
    assert.ok(days.includes(0),key);
  }
  assert.equal(farmDay(Date.parse('2026-12-14T04:59:59+09:00')),0);
  assert.equal(farmDay(Date.parse('2026-12-14T05:00:00+09:00')),1);
  assert.deepEqual(materialData.genshin.days['「정의」의 가르침'].days,[2,5,0]);
});
test('원신 7.3 전반 두 캐릭터의 출시·장비와 돌파, 특성 1종, 무기 비용이 연결된다', () => {
  const {characters, teams} = require('./site/game-catalogs/genshin.json');
  const items = materialIndex(materialData.genshin);
  for (const [id, weapon, herb, boss] of [
    ['anastasya', '15517', '요정쑥', '부서진 닻'],
    ['danica', '12517', '복슬풀', '부서진 부싯돌'],
  ]) {
    const person = characters.find(ch => ch.id === id);
    assert.equal(person.released, '2026-12-16');
    assert.notEqual(person.releaseStatus, 'upcoming');
    assert.ok(teams.some(team => team.members.some(m => m.id === id)));
    assert.ok(person.builds.length >= 3 && person.builds.every(build => build.slots.length === 5));
    const weaponKey = 'w:' + weapon;
    assert.equal(person.weapons[0].name, items.get(weaponKey).name);
    const plan = validGoals(items, {['c:' + id]: [0,6], ['t0:' + id]: [0,9], [weaponKey]: [0,6]});
    const values = new Map(totals(items, plan).map(row => [row.name, row.qty]));
    assert.equal(values.get('모라'), 420000 + 1652500 + 225000);
    assert.equal(values.get(herb), 168);
    assert.equal(values.get(boss), 46);
    assert.equal(values.get('지식의 왕관'), 1);
  }
});

test('실팰 1.0 개막과 원신 7.3 전반 공지를 출시 달력과 일치시킨다',()=>{
  const sp = require('./site/game-catalogs/silverpalace.json');
  const expected = new Set(['bunsen','red-rose']);
  const pending = sp.characters.filter(c=>c.releaseStatus==='upcoming');
  assert.deepEqual(new Set(pending.map(c=>c.id)),expected);
  for (const team of sp.teams) {
    assert.equal(team.members.length,4);
    assert.ok(team.members.every(m=>!expected.has(m.id)));
    assert.ok(team.members.filter(m=>m.id.startsWith('detective-')).length<=1);
  }
  const p1=calendar.events.filter(e=>e.id.startsWith('genshin-73-p1-'));
  assert.equal(p1.length,3);
  for (const event of p1) assert.equal(event.end,'2027-01-05T19:00:00+09:00');
  const opening=calendar.events.find(e=>e.id==='silverpalace-opening-checkin');
  assert.equal(opening.rewards[0].quantity,10);
  const { rewardChoices } = require('./site/limited-draws.cjs');
  const availableAt = date => rewardChoices({id:'silverpalace'}, calendar.events)
    .filter(t=>t.start<=stamp(date) && stamp(date)<t.end);
  const tickets=availableAt(opening.start);
  assert.deepEqual(tickets.map(t=>[t.id,t.cap,t.type]),[[opening.id,10,'charTickets']]);
  const gifts = date => availableAt(date).filter(t=>t.id.startsWith('silverpalace-welcome-'));
  assert.equal(gifts('2026-12-15T10:59:59+09:00').length,0);
  assert.equal(gifts('2026-12-16T11:00:00+09:00').length,2);
  assert.deepEqual(gifts('2026-12-17T11:00:00+09:00').map(t=>[t.id,t.cap,t.type]),[
    ['silverpalace-welcome-15',10,'charTickets'],
    ['silverpalace-welcome-16',10,'weaponTickets'],
    ['silverpalace-welcome-17',10,'charTickets'],
  ]);
  assert.equal(gifts('2027-01-25T07:00:00+09:00').length,0);
  const { compactEvent } = require('./site/calendar.cjs');
  const { renderDetails } = require('./site/calendar.js');
  const games = require('./site/build.cjs').games;
  const active = {now:stamp(opening.start)};
  assert.match(renderDetails(compactEvent(opening),games,active),/data-preview-for="silverpalace-opening-checkin"/);
  assert.doesNotMatch(renderDetails(compactEvent(opening),games,{now:stamp(opening.end)}),/data-preview-for/);
  const cycles = require('./site/endgame.json').silverpalace.find(m=>m.id==='brainstorm').cycles;
  const [first,second] = cycles.map(c=>calendar.events.find(e=>e.id===c.event));
  assert.equal(first.end,second.start);
  assert.match(renderDetails(compactEvent(first),games,active),/silverpalace-brainstorm-1#brainstorm/);
  assert.ok(calendar.events.some(e=>e.id==='silverpalace-login'&&e.endUnknown));
});
