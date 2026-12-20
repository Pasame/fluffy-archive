const { test } = require('node:test');
const assert = require('node:assert/strict');
const { games } = require('../site/build.cjs');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');
const { limitedDrawsPage, gameRule, drawBackupRules } = require('../site/limited-draws.cjs');
const { plan, confirmedInput, compareOrder, recruitCandidate, rewardPlan } = require('../site/limited-draws.js');
const { validateDrawBackup } = require('../site/draw-backup.js');

const options = { games, catalogs:loadRegisteredCatalogs(require('node:path').resolve(__dirname, '..'),games), assets:require('../site/assets-manifest.json'),
  hsrRoster:require('../site/hsr-roster.json'), zzzRoster:require('../site/zzz-agents.json') };
const rules = Object.fromEntries(games.map(({id}) => [id,gameRule(id,options)]));
const backup = drawBackupRules(options);
const base = { goal:'both', current:-1, target:0, weaponCopies:1, charCount:0, weaponCount:0,
  charMode:'half', weaponMode:'half', arcSince:0, tickets:0, charTickets:0, weaponTickets:0,
  crystals:0, paid:0, convert:false, exchange:true, credit:0, coins:0, full:0, unowned:0, lowStack:0, gearStack:0 };

test('영입 후보는 지정한 게임 명단에서만 읽고 A·B 순서와 선택을 유지한다', () => {
  const people = [{id:'1410',name:'히실렌스'},{id:'1511',name:'에이언즈★아하'}];
  const params = new URLSearchParams('game=hsr&try=1511&other=1410&slot=1&crystals=99999');
  const result = recruitCandidate(people,'hsr',params);
  assert.equal(result.pick.name,'에이언즈★아하');
  assert.equal(result.other.name,'히실렌스');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(result.query)),{compare:'1',try:'1511',other:'1410',slot:'1'});
  assert.equal(recruitCandidate(people,'zzz',params),null);
  params.set('other','1511');
  assert.equal(recruitCandidate(people,'hsr',params).other,undefined);
  params.set('try','constructor');
  assert.equal(recruitCandidate(people,'hsr',params),null);
});

test('확정 자금에는 실팰 미확인 유료 교환, 예상 환급과 미수령 일정이 섞이지 않는다', () => {
  const input = { ...base, convert:true, paid:1000, paidEquivalent:560 };
  const certain = confirmedInput(rules.silverpalace,input);
  assert.equal(plan(rules.silverpalace,certain).shortfall,28800);
  assert.equal(plan(rules.silverpalace,input).shortfall,28240);
  const [steps] = compareOrder(rules.silverpalace,input);
  assert.equal(steps[1].shortfall,28800);
  assert.equal(rewardPlan(rules.silverpalace,certain,[{id:'test',type:'crystals',count:160,cap:160}]).shortfall,28640);
  assert.equal(confirmedInput(rules.hsr,input).convert,true);
  const hsr = { ...base, off:rules.hsr.refund.pool.map(()=>-1) };
  const result = plan(rules.hsr,hsr);
  assert.ok(result.estimate.shortfall < result.shortfall);
  assert.equal(compareOrder(rules.hsr,hsr)[0][1].shortfall,result.shortfall);
});

test('여섯 게임 양쪽 순서의 최종 잔액은 기존 둘 다 계산과 일치하고 상점 한도를 재사용하지 않는다', () => {
  for (const rule of Object.values(rules)) for (const count of [0,1,7,33,89,170,360,2000]) {
    const value = Object.freeze({ ...base, tickets:count, charTickets:count, weaponTickets:79,
      charCount:count%rule.charLimit, weaponCount:count%rule.weaponLimit,
      credit:count*13, coins:count*33, crystals:count*124, convert:true, paid:1250, paidEquivalent:400,
      charMode:count%2 ? 'guaranteed' : 'half', weaponMode:count%2 ? 'guaranteed' : 'half' });
    const expected = plan(rule,confirmedInput(rule,value));
    for (const [first,second] of compareOrder(rule,value)) {
      assert.equal(first.draws+second.draws,expected.draws,rule.id);
      assert.equal(first.cost+second.cost,expected.required*rule.price,rule.id);
      assert.equal(first.fromShop+second.fromShop,expected.shop,rule.id);
      assert.equal(second.surplus,expected.surplus,rule.id);
      assert.equal(second.shortfall,expected.shortfall,rule.id);
      if (rule.weaponTicket) {
        const untouched = first.index === 0 ? 'weapon' : 'char';
        assert.equal(first.tickets[untouched],value[untouched+'Tickets']);
      }
    }
  }
});

test('같은 종류는 공유 확인 전 이월하지 않으며 현재 스택과 다음 확정은 처음 한 번만 적용한다', () => {
  const value = { ...base, goal:'character', charMode:'guaranteed', charCount:89, tickets:1, coins:450, credit:40 };
  assert.equal(compareOrder(rules.hsr,value),null);
  assert.equal(compareOrder(rules.hsr,value,{confirmed:true,copies:8}),null);
  const [a,b] = compareOrder(rules.hsr,value,{confirmed:true,copies:2});
  assert.deepEqual(a.map(step=>step.draws),[1,360]);
  assert.deepEqual(b.map(step=>step.draws),[181,180]);
  assert.equal(a[1].shortfall,353*160);
  assert.equal(b[1].shortfall,a[1].shortfall);
  assert.deepEqual(compareOrder(rules.hsr,value,{confirmed:true,copies:2,currentSlot:1})[1].map(s=>s.draws),[1,360]);
});

test('원신 운명 포인트는 목표 변경 시 사라지고, 이환 아크는 10회 단위를 유지한다', () => {
  const value = { ...base, goal:'motive', weaponMode:'guaranteed', weaponCount:79 };
  const [a,b] = compareOrder(rules.genshin,value,{confirmed:true});
  assert.deepEqual(a.map(step=>step.draws),[1,160]);
  assert.deepEqual(b.map(step=>step.draws),[81,160]);
  assert.ok(b[0].changedPath && !a[0].changedPath);
  const [arc] = compareOrder(rules.nte,{ ...base, goal:'motive', weaponCount:7, arcSince:1,
    weaponTickets:9, charTickets:100 },{confirmed:true});
  assert.deepEqual(arc.map(step=>step.draws),[10,80]);
  assert.equal(arc[0].shortfall,160);
});

function defaultRecord(game) {
  const fields = {};
  let remaining = backup[game].poolSize;
  for (const [name,type] of Object.entries(backup[game].fields)) {
    fields[name] = type === true ? name.startsWith('pool-') && remaining-- > 0 : Array.isArray(type) ? type[0] : '0';
  }
  return { goal:'both',fields };
}

test('비활성 스택 빈칸만 그대로 백업하고 활성 입력은 검증한다', () => {
  for (const [game,rule] of Object.entries(backup)) {
    const value = defaultRecord(game);
    value.fields['motive-count'] = '';
    assert.equal(validateDrawBackup(rule,value),false,game);
    value.goal = 'character';
    assert.ok(validateDrawBackup(rule,value),game);
    value.fields['motive-count'] = '-1';
    assert.equal(validateDrawBackup(rule,value),false,game);
    value.fields['motive-count'] = '0';
    value.fields['character-count'] = '';
    assert.equal(validateDrawBackup(rule,value),false,game);
    value.goal = 'motive';
    assert.ok(validateDrawBackup(rule,value),game);
  }
});

test('백업은 한국 시각의 날짜와 시분초로 구별한다', () => {
  assert.equal(require('../site/archive-backup.js').filenameDate('2026-12-19T15:02:03Z'),'2026-12-20-000203');
});

test('백업 허용 목록은 실제 게임별 저장 필드와 일치하며 비교·일정 가정은 저장하지 않는다', () => {
  const html = limitedDrawsPage({ ...options, prefix:'../../', escape:text=>String(text).replaceAll('"','&quot;') });
  for (const [game,rule] of Object.entries(backup)) {
    const form = html.split('data-game-template="'+game+'"')[1].split('</template>')[0];
    const names = [...form.matchAll(/<(?:input|select)\b[^>]*\bname="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(names.sort(),Object.keys(rule.fields).sort(),game);
    const value = defaultRecord(game);
    assert.ok(validateDrawBackup(rule,value),game);
    value.fields.crystals = '1,600';
    assert.ok(validateDrawBackup(rule,value));
    for (const bad of ['1,00','1e3','-1','',true,null,'1000000001']) {
      assert.equal(validateDrawBackup(rule,{...value,fields:{...value.fields,crystals:bad}}),false);
    }
    assert.equal(validateDrawBackup(rule,{...value,goal:'other'}),false);
    assert.equal(validateDrawBackup(rule,{...value,fields:{...value.fields,unknown:'1'}}),false);
    assert.equal(validateDrawBackup(rule,{...value,fields:{...value.fields,convert:'true'}}),false);
    value.fields['character-count'] = String(rules[game].charLimit);
    assert.equal(validateDrawBackup(rule,value),false);
    assert.equal(validateDrawBackup(undefined,value),false);
  }
});

test('백업은 돌파, 저등급 합계, 픽뚫 후보 수, 아크 누적과 직접 환산 조건을 대조한다', () => {
  for (const [game,patch] of [['hsr',{current:'1',target:'1'}],['hsr',{'pool-1003':false}],
    ['zzz',{full:String(rules.zzz.lowSize),unowned:'1'}],['nte',{arcSince:'1'}],
    ['silverpalace',{convert:true,paid:'10',paidEquivalent:'0'}]]) {
    const value = defaultRecord(game);
    Object.assign(value.fields,patch);
    assert.equal(validateDrawBackup(backup[game],value),false,game);
  }
});
