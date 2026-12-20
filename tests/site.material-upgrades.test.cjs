const {test} = require('node:test');
const assert = require('node:assert/strict');
const costs = require('../site/materials.json');
const {recipes,validGoals,totals,partyPreview,weeklyPlan,farmDay} = require('../site/materials.js');
const {materialBackupRules} = require('../site/materials.cjs');
const {validateMaterialBackup} = require('../site/material-backup.js');
const index = data => recipes({...data,people:{}});

const { farmPeriod, domainDays, targetAction } = require('../site/materials.js');
const windows = require('../site/materials.genshin.json').allOpen.map(({firstDay,lastDay}) => [firstDay,lastDay]);

test('검색·직접 진입이 같은 공유 목표를 가리키고 여행자 특성은 원소별로 남는다', () => {
  for (const data of Object.values(costs)) {
    const items = index(data);
    for (const group of data.shared || []) {
      const first = 'c:' + group[0];
      assert.equal(targetAction(items,new Map(),first).label,'목표에 추가');
      const goals = validGoals(items,{[first]:[2,4]});
      for (const id of group) {
        assert.deepEqual(targetAction(items,goals,'c:'+id),{existing:first,label:'공유 목표 수정'});
        assert.deepEqual(items.get(first).cost,items.get('c:'+id).cost);
      }
      assert.deepEqual([...goals],[[first,[2,4]]]);
    }
  }
  const items = index(costs.genshin);
  const goals = validGoals(items,{'c:traveler-cryo':[0,1],'c:traveler-geo':[0,1],
    't0:traveler-cryo':[0,1],'t0:traveler-geo':[0,1]});
  assert.deepEqual([...goals.keys()],['c:traveler-cryo','t0:traveler-cryo','t0:traveler-geo']);
  assert.equal(totals(items,goals).find(r=>r.name==='모라').targets.size,3);
  assert.equal(targetAction(items,goals,'t0:traveler-geo').existing,undefined);
});

test('동료별 현재·목표 상한과 완료 제외를 반영하고 파티 재고는 합산 후 한 번만 차감한다', () => {
  const items = index(costs.genshin);
  const ids = ['furina','bennett','charlotte','furina'];
  const goals = new Map([['c:charlotte',[0,1]]]);
  const ranges = new Map([['c:furina',[1,3]],['c:bennett',[0,2]],['c:charlotte',[1,2]]]);
  const stock = new Map([['모라',120000]]);
  const select = (...omit) => partyPreview(items,goals,ids,stock,new Set(omit),ranges);
  const preview = select('c:charlotte');
  const mora = rows => rows.find(row=>row.name === '모라');
  assert.deepEqual([...preview.added],[['c:furina',[1,3]],['c:bennett',[0,2]]]);
  assert.deepEqual(mora(preview.party),{name:'모라',qty:160000,missing:40000});
  assert.deepEqual(mora(preview.delta),{name:'모라',qty:160000,missing:60000});
  assert.deepEqual(mora(select().party),{name:'모라',qty:180000,missing:60000});
  assert.deepEqual(mora(select('c:furina').party),{name:'모라',qty:80000,missing:0});
  assert.deepEqual([...goals],[['c:charlotte',[0,1]]]);
  assert.deepEqual([...stock],[['모라',120000]]);
  stock.set('모라',null);
  assert.equal(mora(select().party).missing,null);
  assert.deepEqual(select('c:furina','c:bennett','c:charlotte').party,[]);
});

test('기원 첫 주 전일 개방과 서버 05시 경계, 목표일 안의 마지막 기회를 함께 반영한다', () => {
  const data = costs.genshin, items = index(data);
  const rows = totals(items,validGoals(items,{'t0:furina':[0,1],'w:11501':[0,1]}));
  const plan = (now,end) => {
    const time = Date.parse(now + '+09:00');
    return weeklyPlan(rows,data.days,new Map(),farmDay(time),farmPeriod(time,end,windows)).groups;
  };
  const open = plan('2026-12-23T04:59:59','2026-12-22');
  assert.deepEqual(open.map(g=>[g.offset,g.count,g.last]),[[0,1,0],[0,1,0]]);
  const normal = plan('2026-12-23T05:00:00','2026-12-24');
  assert.deepEqual(normal.map(g=>[g.offset,g.count,g.last]),[[1,1,1],[2,0,null]]);
  const last = plan('2026-12-28T05:00:00','2026-12-31');
  assert.deepEqual(last.map(g=>[g.day,g.count,g.last]),[[2,1,1],[1,2,3]]);
  const now = Date.parse('2026-12-23T05:00:00+09:00');
  for (const date of ['2026-12-22','2027-02-29','bad']) assert.equal(farmPeriod(now,date).invalid,true);
  assert.equal(farmPeriod(now).end,null);
  assert.deepEqual(plan('2026-12-23T05:00:00','').map(g=>g.count),[undefined,undefined]);
});

test('비경 개방 횟수와 마지막 날은 모든 요일 및 연말을 직접 센 결과와 같다', () => {
  const weeks = [...new Map(Object.values(costs.genshin.days).map(x=>[x.days.join(),x.days])).values()];
  assert.deepEqual(weeks.map(days=>days.join()).sort(),['1,4,0','2,5,0','3,6,0']);
  for (let i=0;i<25;i++) {
    const now = Date.parse('2026-12-13T05:00:00+09:00') + i * 86400000;
    const today = farmDay(now);
    const iso = j => new Date(now + j*86400000 + 9*3600000).toISOString().slice(0,10);
    for (const limit of [0,1,5,6,7,14,24,55]) for (const days of weeks) {
      const period = farmPeriod(now,iso(limit),windows);
      const plan = domainDays(days,today,period);
      const open = Array.from({length:limit+1},(_,j)=>j).filter(j => days.includes((today+j)%7) ||
        windows.some(([from,to])=>from <= iso(j) && iso(j) <= to));
      assert.equal(plan.count,open.length);
      assert.equal(plan.last,open.at(-1) ?? null);
      if (open.length) assert.equal(plan.offset,open[0]);
    }
  }
});


test('여섯 게임의 파티 미리보기는 기존 목표와 보유량을 수정하지 않고 실제 증가분만 합산한다', () => {
  for (const [game,data] of Object.entries(costs)) {
    const items = index(data);
    const ids = Object.keys(data.characters);
    const first = 'c:' + ids[0];
    const goals = validGoals(items,{ [first]:[1,2] });
    const before = totals(items,goals);
    const currency = before[0].name;
    const stock = new Map([[currency,before[0].qty + 1234]]);
    const preview = partyPreview(items,goals,[...ids,ids[0],'__proto__','unknown'],stock);
    assert.equal(preview.unknown,2);
    assert.equal(preview.members.length,new Set(ids.map(id => items.get('c:' + id).family)).size,game);
    assert.equal(preview.added.size,preview.members.length - 1);
    const combined = new Map([...goals,...preview.added]);
    const after = totals(items,combined);
    for (const {name,qty,missing} of preview.delta) {
      const previous = before.find(row => row.name === name)?.qty || 0;
      assert.equal(qty,after.find(row => row.name === name).qty - previous);
      assert.equal(missing,name === currency ? qty - 1234 : qty);
    }
    assert.deepEqual([...goals],[[first,[1,2]]]);
    assert.deepEqual([...stock],[[currency,before[0].qty + 1234]]);
    assert.equal(partyPreview(items,combined,ids,stock).added.size,0);
    assert.deepEqual(partyPreview(items,goals,ids,stock,new Set(combined.keys())).delta,[]);
  }
});

test('공유 레벨은 기존 형태와 범위를 유지하고 캐릭터별 특성·무기는 덮어쓰지 않는다', () => {
  for (const data of Object.values(costs)) {
    for (const group of data.shared || []) {
      const items = index(data);
      const key = 'c:' + group.at(-1);
      const goals = validGoals(items,{ [key]:[1,3] });
      const { members, added } = partyPreview(items,goals,group,new Map());
      assert.equal(members.length,1);
      assert.equal(members[0].key,key);
      assert.deepEqual(members[0].range,[1,3]);
      assert.equal(added.size,0);
    }
  }
  const items = index(costs.genshin);
  const goals = validGoals(items,{'w:11513':[0,4],'t1:furina':[3,6]});
  const preview = partyPreview(items,goals,['furina','furina'],new Map([['모라',90000000]]));
  assert.deepEqual([...preview.added],[['c:furina',[0,6]]]);
  assert.deepEqual(preview.delta.find(row=>row.name==='모라'),{name:'모라',qty:420000,missing:0});
  assert.equal(partyPreview(items,goals,['furina'],new Map([['모라',null]])).delta[0].missing,null);
});

test('원신 주간 비경은 동일한 재료를 합산하고 부족한 수량과 다음 개방일만 남긴다', () => {
  const data = costs.genshin;
  const items = index(data);
  const rows = totals(items,validGoals(items,{'t0:furina':[0,1],'t1:charlotte':[0,1],'w:11501':[0,1]}));
  const name = '「정의」의 가르침';
  const stock = new Map([[name,2]]);
  const plan = iso => weeklyPlan(rows,data.days,stock,farmDay(Date.parse(iso + '+09:00')));
  const sunday = plan('2026-12-14T04:59:59');
  assert.deepEqual(sunday.groups.map(group => group.offset),[0,0]);
  const monday = plan('2026-12-14T05:00:00');
  assert.equal(monday.tracked,2);
  assert.deepEqual(monday.groups.map(group => group.day),[1,2]);
  assert.equal(monday.groups[1].domain,'숙달 비경: 규율');
  assert.deepEqual(monday.groups[1].deficits,[{name,missing:4}]);
  assert.deepEqual([...monday.groups[1].targets],['t0:furina','t1:charlotte']);
  stock.set(name,6);
  assert.equal(plan('2026-12-14T05:00:00').groups.length,1);
  stock.set(name,null);
  assert.equal(plan('2026-12-14T05:00:00').invalid,1);
});

test('원신의 모든 요일별 재료는 주간 계획에서 정확히 한 번씩 가장 가까운 개방일로 묶인다', () => {
  const data = costs.genshin;
  const items = index(data);
  const goals = validGoals(items,Object.fromEntries([...items].map(([id,item])=>[id,[0,item.caps.length-1]])));
  const rows = totals(items,goals);
  for (let today=0;today<7;today++) {
    const plan = weeklyPlan(rows,data.days,new Map(),today);
    assert.equal(plan.tracked,Object.keys(data.days).length);
    assert.equal(plan.groups.length,new Set(Object.values(data.days).map(item => item.domain)).size);
    const names = new Set();
    for (const group of plan.groups) {
      assert.ok(group.days.includes(group.day));
      for (let i=0;i<group.offset;i++) assert.ok(!group.days.includes((today+i)%7));
      for (const row of group.deficits) {
        assert.ok(!names.has(row.name));
        names.add(row.name);
        assert.equal(row.missing,rows.find(r => r.name === row.name).qty);
      }
    }
    assert.equal(names.size,plan.tracked);
    if (!today) assert.ok(plan.groups.every(group=>!group.offset));
  }
});

test('육성 백업은 게임별 목표·상한·재고를 확인하고 잘못된 부분 복원을 차단한다', () => {
  for (const data of Object.values(costs)) {
    const rules = JSON.parse(JSON.stringify(materialBackupRules(data)));
    const items = index(data);
    const goals = validGoals(items,Object.fromEntries([...items].map(([id,item])=>[id,[0,item.caps.length-1]])));
    const values = {version:1,goals:Object.fromEntries(goals),stock:Object.fromEntries(rules.stock.map(name=>[name,1]))};
    assert.ok(validateMaterialBackup(rules,values));
    const first = Object.keys(values.goals)[0];
    const name = rules.stock[0];
    for (const bad of [
      {...values,version:2}, {...values,extra:1}, {...values,stock:{unknown:1}},
      {...values,goals:{'c:unknown':[0,1]}}, {...values,goals:{'w:__proto__':[0,1]}},
      ...[[0,0],[0,rules.levels],[-1,2],[1.5,2],Array(2)].map(range=>({...values,goals:{[first]:range}})),
      ...['2',null,-1,1.5,1000000000].map(n=>({...values,stock:{[name]:n}})),
    ]) assert.ok(!validateMaterialBackup(rules,bad));
    for (const group of data.shared || []) {
      assert.ok(!validateMaterialBackup(rules,{...values,goals:Object.fromEntries(group.map(id=>['c:'+id,[0,1]]))}));
    }
  }
});
