const {test} = require('node:test');
const assert = require('node:assert/strict');
const costs = require('./site/materials.json');
const {recipes,validGoals,totals,partyPreview,weeklyPlan,farmDay} = require('./site/materials.js');
const {materialBackupRules} = require('./site/materials.cjs');
const {validateMaterialBackup} = require('./site/material-backup.js');
const index = data => recipes({...data,people:{}});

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
