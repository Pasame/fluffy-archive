const fs = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { file, groupByGame } = require('../site/calendar-tools.js');
const { rewardSummary, weekEnd } = require('../site/calendar.js');
const { echoPairs, changes, valid } = require('../site/guide-loadouts.js');
const { codec } = require('../site/archive-backup.js');
const { validateMaterialBackup } = require('../site/material-backup.js');
const { validateDrawBackup } = require('../site/draw-backup.js');
const AhaState = require('../state.js');
const root = fs.readFileSync('tools/index.html','utf8');
const rules = JSON.parse(root.match(/data-backup-rules>(.*?)<\/script>/)[1]);
const pages = JSON.parse(root.match(/<details data-stat-library[\s\S]*?<script[^>]*>(.+?)<\/script>/)[1]);
const backup = codec(rules,pages,{
  validateMaterialBackup,validateDrawBackup,AhaState,
  ArchivePlannerBackup:require('../site/team-planner.js'),
  ArchiveStatSaves:require('../site/stat-saves.js'),
  ArchiveLoadouts:require('../site/guide-loadouts.js'),
});
const now = Date.parse('2026-12-18T01:00:00+09:00');
const example = {game:'hsr',id:'example',title:'예시',start:'2026-12-18T00:00:00+09:00',end:'2026-12-20T04:00:00+09:00',type:'event'};
const games = [{id:'hsr',name:'붕괴: 스타레일'}];
const memory = values => {
  const map = new Map(values);
  return {get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,
    setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),map};
};

test('UTC instant, day-only and mixed deadlines keep the precision of each notice',()=>{
  const timed = file([example,example],games,now);
  assert.match(timed,/DTSTART:20261217T150000Z\r\nDTEND:20261219T190000Z/);
  assert.equal(timed.split('BEGIN:VEVENT').length,2);
  assert.equal(timed.match(/UID:.+/)[0],file([example],games,now+5000).match(/UID:.+/)[0]);
  const days = {...example,start:'2026-12-17',end:'2026-12-20'};
  assert.match(file([days],games,now),/DTSTART;VALUE=DATE:20261217\r\nDTEND;VALUE=DATE:20261220/);
  const mixed = file([{...example,start:'2026-12-17'}],games,now);
  assert.equal(mixed.split('BEGIN:VEVENT').length,3);
  assert.match(mixed,/DTSTART;VALUE=DATE:20261217/);
  assert.match(mixed,/DTSTART:20261219T190000Z/);
  assert.doesNotMatch(file([{...example,endUnknown:true}],games,now),/DTEND:/);
  assert.equal(file([{...example,endEstimated:true}],games,now),'');
  assert.match(file([{...example,endEstimated:true}],games,now,true),/STATUS:TENTATIVE/);
});
test('calendar text stays a single escaped field and folds without splitting UTF-8',()=>{
  const title = '주간,확인;'.repeat(19)+'\r\nBEGIN:VEVENT';
  const result = file([{...example,title}],games,now);
  assert.ok(result.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert.equal(result.split('\r\nBEGIN:VEVENT').length,2);
  assert.match(result.replace(/\r\n /g,''),/주간\\,확인\\;\\nBEGIN:VEVENT/);
});
test('weekly public rewards use selected filters, exact cutoffs and one row per currency and event',()=>{
  const reward = (name,n)=>({name,quantity:n,drawPreview:true});
  const shared = {...example,drawPreview:true,rewards:[reward('성옥',160),reward('성옥',160),reward('전용',3),reward('일반',undefined),{name:'다른 재화',quantity:10}]};
  const saturday = {...shared,id:'saturday',end:'2026-12-20T00:00:00+09:00'};
  const events = [shared,saturday,{...saturday,id:'pass',type:'pass'}, {...shared,id:'next',start:example.end},
    {...saturday,id:'other',game:'zzz'}, {...saturday,id:'login',type:'login'}, {...shared,id:'expired',end:example.start}];
  const filters = {games:new Set(['hsr']),types:new Set(['event']),now};
  const weekly = rewardSummary(events,{...filters,until:weekEnd(now)});
  const rows = groupByGame(weekly.limited);
  assert.deepEqual([...rows.keys()],['hsr']);
  assert.deepEqual([...rows.get('hsr')].map(([k,v])=>[k,v.count,v.events]),[['성옥',160,['saturday']],['전용',3,['saturday']]]);
  assert.deepEqual(weekly.unknown.map(r=>r.name),['일반']);
  const all = groupByGame(rewardSummary(events,filters).limited).get('hsr');
  assert.equal(all.get('성옥').count,320);
  assert.deepEqual(all.get('전용').events,['example','saturday']);
  assert.equal(rewardSummary(events,{...filters,types:new Set()}).limited.length,0);
  assert.equal(rewardSummary(events,{...filters,games:new Set()}).limited.length,0);
});

test('echo suggestions require a complete reviewed layout, exact identity, harmony, cost and main stat',()=>{
  const a = [4,3,3,1,1].map((cost,i)=>({name:'주파수'+i,cost,harmony:'화음',main:'치명타 확률'}));
  const b = [a[0],a[2],a[1],{...a[3],main:'HP'},{...a[4],harmony:'다른 세트'}];
  assert.deepEqual(echoPairs(a,b).map(row=>row.match),[true,true,true,false,false]);
  assert.equal(echoPairs(a,b)[1].from,2);
  assert.equal(echoPairs(a,b.slice(0,4)),null);
  assert.equal(echoPairs(a,a.map(p=>({...p,cost:4}))),null);
  assert.deepEqual(changes({몸통:'치명타',속도:'160'},{몸통:'치명타',효과:'저항'}),[['속도','160','—'],['효과','—','저항']]);
  const slot = {name:'기본',label:'장비 1',time:now,choices:{build:'normal'},addons:[],levels:[],stats:null};
  assert.ok(valid([slot]));
  assert.ok(!valid([slot,slot]));
  assert.ok(!valid([{...slot,choices:{extra:'unknown'}}]));
});

test('backup is scoped to explicit user settings in six supported rosters',()=>{
  const state = memory();
  const ids = Object.keys(rules.games);
  assert.equal(ids.length,6);
  for(const game of ids){
    const {people,materials} = rules.games[game];
    assert.ok(people.length && materials.stock.length && rules.games[game].draw);
    state.setItem('fluffy-party-owned-v1:'+game,JSON.stringify([people[0]]));
    state.setItem('fluffy-materials-v1:'+game,JSON.stringify({version:1,goals:{},stock:{[materials.stock[0]]:2}}));
  }
  state.setItem('other-service','leave alone');
  state.setItem('fluffy-recent-guides-v1','["not exported"]');
  const all = backup.pack(state,()=>true);
  assert.equal(all.records.length,12);
  const one = backup.pack(state,row=>row.game==='wuwa');
  assert.equal(one.records.length,2);
  const dest = memory();
  const imported = backup.preview(dest,all);
  assert.equal(imported.skipped,0);
  assert.equal(dest.length,0);
  backup.restore(dest,imported.rows);
  assert.equal(dest.length,12);
  assert.ok(backup.preview(dest,all).rows.every(r=>r.kind==='동일'));
});
test('substat comparison drops repeated deltas and compares exceptions against the other default',()=>{
  const a = { '부옵션':'치명 → 이상 → 공격', '4번 부옵션':'이상 → 공격', '5번 부옵션':'공격 → 치명' };
  const b = { '부옵션':'치명 → 공격', '4번 부옵션':'공격' };
  assert.deepEqual(changes(a,b),[['부옵션','이상','—'],['5번 부옵션','공격 → 치명','치명 → 공격']]);
  assert.deepEqual(changes(b,a),[['부옵션','—','이상'],['5번 부옵션','치명 → 공격','공격 → 치명']]);
});
test('announced guide favorites have an independent whitelist, with no roster or wallet rights',()=>{
  const pending = 'guides/hsr-hearthlorn/index.html';
  const records = [
    ['fluffy-favorite-guides-v1:hsr',JSON.stringify([pending])],
    ['fluffy-favorite-guides-v1:zzz',JSON.stringify([pending])],
    ['fluffy-party-owned-v1:hsr',JSON.stringify([pending])],
    ['fluffy-favorite-guides-v1:nte','["https://example.org/"]'],
  ];
  const restored = backup.preview(memory(),{type:'fluffy-archive',version:1,records});
  assert.deepEqual(restored.rows.map(row=>row.key),['fluffy-favorite-guides-v1:hsr']);
  assert.equal(restored.skipped,3);
});
test('foreign versions, unknown games, spoofed keys, bad quantities and duplicate records stay out',()=>{
  const state = memory();
  assert.throws(()=>backup.preview(state,{type:'fluffy-archive',version:2,records:[]}));
  const records = [['unknown','1'],['fluffy-redeem-game-v1','bad'],['fluffy-party-owned-v1:zzz',['bad']],
    ['fluffy-materials-v1:nte','{"version":1,"goals":{},"stock":{"??":-1}}'],['fluffy-redeem-game-v1','hsr'],['fluffy-redeem-game-v1','zzz'],
    ['fluffy.draws.v1.hsr','{}'],['fluffy-stat-v1:fake','[]'],['aha-calculator-v3','{}']];
  const preview = backup.preview(state,{...backup.pack(state,()=>true),records});
  assert.equal(preview.skipped,records.length-1);
  state.setItem('fluffy-redeem-game-v1','nte');
  assert.throws(()=>backup.restore(state,preview.rows),/바뀌었습니다/);
  assert.equal(state.getItem('fluffy-redeem-game-v1'),'nte');
});
test('restore rolls back earlier keys on a storage write failure',()=>{
  const dest = memory([['fluffy-theme','light']]);
  const source = memory([['fluffy-theme','dark'],['fluffy-redeem-game-v1','hsr']]);
  const {rows} = backup.preview(dest,backup.pack(source,()=>true));
  assert.deepEqual(rows.map(r=>r.kind),['변경','추가']);
  dest.setItem=(key,value)=>{if(key==='fluffy-redeem-game-v1')throw Error('full');dest.map.set(key,value);};
  assert.throws(()=>backup.restore(dest,rows),/취소/);
  assert.equal(dest.getItem('fluffy-theme'),'light');
  assert.equal(dest.length,1);
});
test('team draft backup reads live slot revisions without mutating local settings',()=>{
  const storage = memory();
  const base = 'fluffy-team-planner-draft-v1:';
  storage.setItem(base+'0',JSON.stringify({revision:'one',party:null,slots:['1511',null,null,null]}));
  storage.setItem(base+'0:one:2',JSON.stringify({id:'1503',token:'new'}));
  storage.setItem(base+'1','null');
  storage.setItem(base+'count','3');
  storage.setItem('aha-calculator-v3',JSON.stringify(AhaState.pack(AhaState.preset('default'))));
  const source = [...storage.map];
  const backupFile = backup.pack(storage,()=>true);
  assert.deepEqual([...storage.map],source);
  assert.equal(backupFile.records.length,2);
  const dest = memory();
  backup.restore(dest,backup.preview(dest,backupFile).rows);
  const restored = JSON.parse(dest.getItem(base+'0'));
  assert.deepEqual(restored.slots,['1511',null,'1503',null]);
  assert.notEqual(restored.revision,'one');
  assert.equal(dest.getItem(base+'count'),'3');
  assert.equal(dest.getItem(base+'1'),'null');
  assert.equal(dest.getItem('aha-calculator-v3'),storage.getItem('aha-calculator-v3'));
});
