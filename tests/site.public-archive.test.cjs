'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const { comparisons, relativeGoal, compare } = require('../site/stat-difference.js');
const { comparableStats } = require('../site/guide-loadouts.js');
const { identity, owner, allocation, optionsFor, compatible } = require('../site/echo-planner.js');
const { orbitResult } = require('../site/multi-planner.js');
const { inBudget } = require('../site/limited-draws.js');
const { guideUpdates } = require('../site/guide-updates.cjs');
const { delta, collect } = require('../qa/guide-changes.cjs');
const { rotationWarnings, reportRotations } = require('../qa/time-boundaries.cjs');

test('예산은 픽업 마감일까지 지급이 확인된 보상만 추가한다', () => {
  assert.equal(inBudget(100,{start:99,end:101},100),false);
  assert.equal(inBudget(100,{start:100,end:110},110),true);
  assert.equal(inBudget(100,{start:105,end:110},110),true);
  assert.equal(inBudget(100,{start:99,end:100},110),false);
  assert.equal(inBudget(100,{start:99,end:Infinity},110),false);
  assert.equal(inBudget(100,{start:99,end:111},110),false);
  assert.equal(inBudget(100,{start:110,end:112},110),false);
  assert.equal(inBudget(100,{start:101,end:102},null),false);
});

test('근사 범위와 동료 속도는 참고 비교만 허용하고 빈 값을 0으로 바꾸지 않는다', () => {
  assert.equal(comparisons('—').length,0);
  const estimated = comparisons('약 120~140%')[0].target;
  assert.equal(estimated.reference,true);
  assert.deepEqual(compare(estimated,'130'),{state:'within',delta:0});
  const [dealer,sustain] = ['딜러보다 +1','생존 담당 −1~2'].map(t=>comparisons(t)[0].target);
  for (const v of ['','0','-15','99.3.6','?']) assert.equal(relativeGoal(dealer,v),null);
  assert.equal(relativeGoal(dealer,'133.3').low,134.3);
  assert.deepEqual(relativeGoal(sustain,'133.3'),{kind:'range',unit:'',low:131.3,high:132.3,reference:true});
  assert.deepEqual(compare(relativeGoal(dealer,'132.8'),'133.7'),{state:'below',delta:-0.1});
});

test('비교표는 같은 세팅 조건·강화 단계에서 달라진 내 수치와 목표만 남긴다', () => {
  const row = (key,value,enhanced=true) => ({
    stats:new Map([[key,{label:'속도 내 수치',value}],['동일',{label:'HP',value:'2000'}]]),enhanced,
  });
  const a = row('마을|mine|딜러|0','144');
  assert.deepEqual(comparableStats(a,row('마을|mine|딜러|0','145')),[['속도 내 수치','144','145']]);
  for (const b of [row('전투|mine|딜러|0','142'),row('마을|mine|딜러|0','145',false),row('마을|mine|생존|0','134')]) {
    assert.deepEqual(comparableStats(a,b),[]);
  }
});

test('궤도 너머는 공용 시간·독립 구간을 구분하고 기록이나 조건이 없으면 점수를 추측하지 않는다', () => {
  const first = {limit:'300',target:'120',front:'100'};
  assert.deepEqual(orbitResult(first),{seconds:80,complete:false,remaining:200,margin:80,secondary:null,seals:null});
  const both = {...first,other:'60',back:'80'};
  assert.deepEqual(orbitResult(both),{seconds:80,complete:true,remaining:120,margin:0,secondary:60,seals:3});
  assert.equal(orbitResult({...both,back:'81'}).seals,2);
  assert.equal(orbitResult({...both,back:'141'}).seals,1);
  assert.equal(orbitResult({...both,back:'201'}).seals,0);
  assert.equal(orbitResult({...first,front:'181',other:'60'},true).seals,2);
  assert.equal(orbitResult({...first,back:'90'}).seals,null);
  for (const invalid of [{front:''},{front:'-1'},{other:'120'},{back:'301'},{limit:'0'}]) {
    assert.equal(orbitResult({...first,...invalid}),null);
  }
});

test('같은 에코는 보유 수량만큼 배치하며 고정한 자리·메인 에코·세트·주옵션을 지킨다', () => {
  assert.equal(owner('rover-havoc'),owner('rover-aero'));
  const piece = (name,cost=1,main='공격력',harmony='빛')=>({name,cost,harmony,main});
  const p = piece('중복');
  const roster = ['첫째','둘째','셋째'].map((id,i)=>{
    const main=piece(id,4);
    return {id,builds:[{slots:[main,p]},{slots:[main,piece('여유'+i)]}]};
  });
  const rows = roster.map(person=>({person,build:person.builds[0],locks:new Set()}));
  rows[2].locks.add(1);
  const allocations=allocation(rows);
  assert.equal(allocations.shortage,2);
  const [conflict]=allocations.conflicts;
  assert.equal(conflict.rows[0].entry,rows[2]);
  assert.equal(allocation(rows,new Map([[identity(p),2]])).shortage,1);
  assert.equal(allocation(rows,new Map([[identity(p),3]])).shortage,0);
  assert.deepEqual(optionsFor(rows,new Map(),rows[2]),[]);
  assert.deepEqual(optionsFor(rows,new Map(),rows[0]),[{build:roster[0].builds[1],after:1}]);
  const alternatives=[{builds:[{slots:[piece('다른 메인',4),piece('하나'),piece('틀린 세트',1,'공격력','어둠'),piece('틀린 코스트',3),piece('다른 주옵션',1,'HP')]}]}];
  assert.deepEqual(compatible(alternatives,rows,new Map(),conflict.missing[0]),[piece('하나')]);
  assert.deepEqual(compatible(alternatives,rows,new Map(),conflict.rows[0]),[]);
  assert.deepEqual(compatible(alternatives,rows,new Map(),{entry:rows[0],i:0}),[]);
});

test('회차가 끝나기 72시간 전과 교체 순간에 예정·휴식·공백을 구분한다', () => {
  const hour=3600000, now=Date.parse('2026-12-20T05:00:00+09:00'), end=now+72*hour;
  const cycle = {id:'round',start:now-hour,end};
  const section = {kind:'round',game:'zzz',mode:'shiyu',label:'시유',rows:[cycle]};
  const next = {start:end,end:end+72*hour};
  const at = (config={},time=now) => rotationWarnings([{...section,...config}],time)[0];
  assert.equal(at({},now-1),undefined);
  assert.equal(at().status,'후속 자료 미등록');
  assert.equal(at({rows:[cycle,next]}).status,'교체 예정');
  assert.equal(at({rows:[cycle,{...next,estimated:true}]}).status,'시각 확인');
  assert.equal(at({breaks:[{start:end,end:end+hour}]}).status,'휴식기');
  const paused = {...section, breaks:[{start:end,end:end+hour}]};
  const { scanTimeBoundaries } = require('../qa/time-boundaries.cjs');
  const gaps = scanTimeBoundaries([paused], end, end+2*hour).gaps;
  assert.deepEqual(gaps.map(g => Date.parse(g.at)), [end+hour], '휴식 직후의 실제 자료 공백만 집계');
  assert.equal(at({},end).end,null);
  assert.equal(at({rows:[cycle,next]},end).end.slice(0,16),'2026-12-26T05:00');
  const scheduled = at({rows:[{...next,dayOnly:true}]});
  assert.equal(scheduled.status,'공개 예정');
  const log=[];
  reportRotations([scheduled],m=>log.push(m));
  assert.match(log[0],/공개 예정 12-23$/);
  assert.equal(at({kind:'version'}),undefined);
});

test('버전 점검 전 종료인 명조 제3주기는 휴식기와 구분하고 확정 시각만 내보낸다', () => {
  const { windowFor, visible, period, rewardSummary, dDay } = require('../site/calendar.js');
  const { partsFor } = require('../site/calendar-tools.js');
  const { audit } = require('../qa/time-boundaries.cjs');
  const { remaining } = require('../site/endgame.js');
  const schedule = JSON.parse(read('index.html').match(/id="game-calendar-data">([\s\S]*?)<\/script>/)[1]);
  const event = schedule.events.find(e => e.id === 'wuwa-endstate-matrix-nightmares-end-1');
  const pause = Date.parse('2026-12-22T05:00:00+09:00'), start = pause + 7*86400000;
  const warn = at => audit(at).warnings.find(w => w.game === 'wuwa' && w.mode === 'matrix');
  assert.equal(warn(pause-1).status, '휴식기');
  assert.equal(warn(start-1).status, '휴식기');
  assert.equal(warn(start), undefined);
  assert.ok(!audit(pause).gaps.some(g=>g.game==='wuwa' && g.mode==='matrix' && Date.parse(g.at) < start));
  assert.equal(Date.parse(event.start), start);
  assert.equal(event.rewards[0].quantity, 400);
  assert.equal(event.endgameMode, 'matrix');
  const games = new Set(['wuwa']), types = new Set(['endgame']);
  for (const at of [pause,start,start+2*86400000]) {
    assert.ok(visible(event,windowFor(at),games,types));
  }
  if (!event.end) {
    assert.equal(event.endVersion,'4.1');
    assert.ok(!schedule.versionTimeline[event.game].find(row=>row.version===event.version)?.end,
      '버전 점검 시각 확정 시 회차 종료도 같은 시각으로 등록');
    assert.equal(period(event),'12/29 05:00 → 4.1 점검 전');
    assert.deepEqual(partsFor(event,pause).map(p=>[p.id,p.start]),[['start',start]]);
    assert.equal(dDay(event, windowFor(start)), '');
    assert.deepEqual(rewardSummary([event],{now:start}),rewardSummary([],{now:start}));
    assert.equal(remaining(Infinity,start),'');
  }
});

test('편집 문구 변경은 제외하고 세트·스탯·무기 순위·3인 편성 변경을 구별한다', () => {
  const entry = {id:'g',characterId:'a',name:'A',cones:[{id:'w',name:'1'},{id:'v',name:'2'}],
    relicBuilds:[{id:'set',name:'세팅',reason:'짧은 설명',planarSet:'1'}],
    targetBuilds:[{id:'fast',name:'특정 목표',targetStats:[{label:'속도',value:'134',final:'160'}]}]};
  function snapshot(row) {
    return collect(file => file==='profiles.json' ? [row] : file==='content.json' ? [] :
      {characters:[],teams:[],profiles:[]}).hsr;
  }
  const previous=snapshot(entry);
  entry.relicBuilds[0].reason='바뀐 설명';
  assert.equal(delta(previous,snapshot(entry)).length,0);
  entry.cones.reverse();
  entry.relicBuilds[0].planarSet='2';
  entry.targetBuilds[0].targetStats[0].final='161';
  const next=snapshot(entry);
  next.get('a').teams.set('a/b/c','A · B · C');
  const [record]=delta(previous,next);
  assert.deepEqual(record.differences.map(row=>row.field),['weapons','builds','teams']);
  assert.deepEqual(record.differences[1].changed,['세팅','특정 목표']);
  assert.deepEqual(record.differences[1].targets, [{id:'target-fast',name:'특정 목표',values:['속도 · 종결 160 → 161']}]);
});

test('공략 변경점에서 안내한 캐릭터와 세부 위치가 실제로 존재한다', () => {
  for (const game of ['hsr','zzz','genshin','nte','wuwa','silverpalace']) {
    const html=guideUpdates(game,t=>t);
    for (const [,url,fragment] of html.matchAll(/<a href="\.\.\/\.\.\/([^"#]+)#([^"]+)"/g)) {
      const [file,query] = url.split('?');
      const document = read(file);
      assert.ok(document.includes('id="'+fragment+'"'),file+' 위치 누락 '+fragment);
      const selected = new URLSearchParams(query).get('build');
      if (selected && document.includes('data-build-choice=')) assert.ok(document.includes('data-build-choice="'+selected+'"'),url);
    }
  }
});

test('홈 원본 전체의 개방·교체 경계에서 묶음과 개별 일정이 마감순을 유지한다', () => {
  const { TYPES, DEFAULT_TYPES, windowFor, visible, stamp, groupEvents, compareRows } = require('../site/calendar.js');
  const { events } = JSON.parse(read('index.html').match(/id="game-calendar-data">([\s\S]*?)<\/script>/)[1]);
  const games = new Set(events.map(event => event.game));
  const all = new Set(Object.keys(TYPES));
  const byClass = ['gacha', 'event endgame pass web', 'login claim', 'broadcast update', 'offline'];
  const priority = entry => byClass.findIndex(types => types.split(' ').includes(entry.type));
  const cutoff = event => event.instant ? stamp(event.start) :
    event.end && !event.endUnknown ? stamp(event.end) : Infinity;
  const dates = new Set();
  for (const event of events) {
    for (const value of [event.start, event.end].filter(Boolean)) {
      dates.add(stamp(value));
      dates.add(stamp(value) - 1);
    }
    assert.notEqual(priority(event), -1, event.type);
  }
  const filters = [[games, all], [games, DEFAULT_TYPES]];
  for (const game of games) filters.push([new Set([game]), all]);
  for (const now of dates) {
    const window = windowFor(now);
    const active = events.filter(event => visible(event, window, games, all));
    for (const [selected, types] of filters) {
      const items = active.filter(event => visible(event, window, selected, types));
      const rows = groupEvents(items, window.today).sort(compareRows);
      const flat = rows.flatMap(row => row.members || [row]);
      assert.deepEqual(flat.map(m => m.id).sort(), items.map(m => m.id).sort());
      for (const [i, row] of rows.entries()) {
        if (i) {
          const prev = rows[i - 1];
          const earlier = cutoff(prev) < cutoff(row) || cutoff(prev) === cutoff(row) &&
            (priority(prev) < priority(row) || priority(prev) === priority(row) && stamp(prev.start) <= stamp(row.start));
          assert.ok(earlier, prev.id + ' → ' + row.id + ' · ' + now);
        }
        for (const part of row.members || []) {
          assert.ok(part.type === row.type && part.version === row.version && part.game === row.game);
          assert.equal(stamp(part.end), stamp(row.end));
          assert.ok(stamp(part.start) === stamp(row.start) ||
            (stamp(part.start) < window.today && stamp(row.start) < window.today), part.id);
        }
      }
    }
  }
});

test('검색은 20건까지만 먼저 연결하고 홈의 게임 순서와 리딤·일정 필터가 일치한다', () => {
  const home=read('index.html');
  const games=[...home.matchAll(/class="game-card [^"]+" href="games\/([^/]+)\/index\.html/g)].map(row=>row[1]);
  assert.equal(games.length,6);
  for (const attr of ['data-calendar-game','data-code-filter']) {
    assert.deepEqual([...home.matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(row=>row[1]),games);
  }
  assert.ok(home.indexOf('id="games"') < home.indexOf('id="calendar-title"'));
  assert.doesNotMatch(home,/오늘의 체크리스트|참여 완료|미사용만|수령 완료/);
  const html=read('search/index.html');
  const more=JSON.parse(html.match(/data-next-entries>(.*?)<\/script>/s)[1]);
  const count = html => (html.match(/<a [^>]*\bdata-entry\b/g)||[]).length;
  assert.equal(count(html),20);
  assert.ok(more.length>20);
  assert.equal(count(require('./helpers/search-page.cjs').searchPage()),20+more.length);
});
