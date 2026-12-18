const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const local = pathToFileURL(path.resolve(__dirname, '..') + path.sep).href;

async function checkSearch(p, go) {
  for (const [game, term] of [['zzz','세베리안'], ['genshin','푸리나'], ['wuwa','파수인'], ['nte','일로이']]) {
    await go('search/index.html?kind=party&game=' + game + '&q=' + encodeURIComponent(term));
    const card = p.locator('[data-entry][data-kind=party]:visible');
    assert.equal(await card.count(), 1, term);
    const text = await card.locator('p').innerText();
    assert.match(text, /^[1-9]\d*묶음 · [1-9]\d*편성$/);
    assert.equal(new URL(await card.getAttribute('href'), p.url()).searchParams.get('pq'),term);
    await card.click();
    await p.waitForLoadState('load');
    assert.equal(new URL(p.url()).searchParams.get('pq'),term,p.url());
    assert.equal(await p.locator('#party-query').inputValue(), term);
    assert.equal(await p.locator('#catalog-party .result-count').innerText(), text, game);
  }
  await go('games/hsr/index.html?view=party');
  await p.locator('#party-query').fill('에바네시아');
  assert.ok(await p.locator('[data-party]:visible').count());
  await p.locator('[data-category=dot]').click();
  await p.locator('[data-party-widen]').click();
  assert.ok(await p.locator('[data-party]:visible').count());
}

async function checkDraw(p, go) {
  const cash = tab => tab.locator('[name=crystals]');
  const tickets = tab => tab.locator('[name=tickets]');
  await go('tools/gacha/index.html?game=hsr');
  const b = await p.context().newPage();
  await cash(p).fill('1600');
  await b.goto(p.url());
  await cash(p).fill('3200');
  await tickets(b).fill('5');
  await p.reload();
  assert.equal(await cash(p).inputValue(), '3200');
  assert.equal(await tickets(p).inputValue(), '5');
  assert.match(await p.locator('[data-funded]').innerText(), /25회/);
  await b.locator('[data-draw-game=zzz]').click();
  await cash(p).fill('4800');
  await b.locator('[data-draw-game=hsr]').click();
  assert.equal(await cash(b).inputValue(), '4800');
  await b.close();
}

async function checkSchedule(p, go) {
  await go('index.html');
  const panel = p.locator('[data-calendar-deadlines]');
  await panel.locator('summary').first().click();
  const bundle = p.locator('[data-deadline-bundle]').filter({hasText:'자백 픽업'}).first();
  // Native details dispatches toggle after click. The deadline list is built in that handler.
  await bundle.locator('summary').waitFor({state:'visible'});
  assert.equal(await bundle.locator('input').count(), 6);
  await bundle.locator('summary').click();
  await bundle.locator('input').first().check();
  assert.equal(await bundle.locator('input:checked').count(), 1);
  const row = p.locator('.calendar-bar').filter({hasText:'7.2 제2회 솜씨 시험'}).first();
  assert.match(await row.innerText(),/원석 × 720/);
  await row.click();
  const claim = p.locator('[data-calendar-tooltip] .calendar-tooltip-entry').filter({hasText:'종말의 서막'}).locator('[data-check-kind=claim]');
  await claim.check();
  assert.match(await row.innerText(),/원석 × 160/);
  await claim.uncheck();
  assert.match(await row.innerText(),/원석 × 720/);
  await p.keyboard.press('Escape');
  const hsr = p.locator('.calendar-bar').filter({hasText:'극장판 복슬복슬호'}).first();
  assert.match(await hsr.innerText(),/성옥 × 1,500[\s\S]*상시\) × 200/);
}

async function checkFinder(p, go, fit) {
  for (const [game,ids] of Object.entries({hsr:['1005','1217','1410'], zzz:['1311','1481'],
    genshin:['bennett','xiangling','xingqiu'],wuwa:['lynae','mornye'],nte:['iroi','raven','sakiri'],silverpalace:['cinderella','cordelia','cynthia-ii']})) {
    await go('tools/'+game+'-parties/index.html');
    assert.equal(await p.locator('.finder-games a').count(),6);
    const rows = await p.locator('.finder-games a').evaluateAll(a => a.map(b => b.offsetTop));
    assert.equal(new Set(rows).size, p.viewportSize().width < 761 ? 2 : 1);
    await p.locator('[data-finder-mode=slot]').click();
    for (const [i,id] of ids.entries()) await p.locator('[data-pin-member]').nth(i).selectOption(id);
    const choices = p.locator('[data-slot-list] button');
    assert.ok(await choices.count() >= 2,game);
    await choices.last().click();
    await fit();
    assert.ok(await p.locator('[data-found-link]').count());
    if (game==='hsr') {
      await p.locator('[data-candidate="1307"]').click();
      assert.ok(await p.locator('[data-found-link]').count() >= 2);
    }
  }
  await go('tools/zzz-parties/index.html');
  for (const id of ['1011','1031','1211','1571','1611','1621']) await p.locator('[data-own-id="'+id+'"]').click();
  const saved = () => p.evaluate(() => localStorage.getItem('fluffy-party-owned-v1:zzz'));
  const before = await saved();
  await p.locator('[data-finder-mode=compare]').click();
  for (const id of ['1601','1661']) {
    if (!await p.locator('[data-trial-list] [data-candidate="'+id+'"]').count()) {
      await p.locator('[data-trial-pick]').first().selectOption(id);
    }
    const pill = p.locator('[data-trial-list] [data-candidate="'+id+'"]');
    await pill.click();
    assert.equal(await p.locator('[data-found-link]').count(), Number((await pill.locator('small').innerText()).match(/\d+/)[0]));
    assert.equal(before,await saved());
    await fit();
  }
  await p.locator('[data-found-link]').first().click();
  await p.waitForLoadState('load');
  await p.goBack();
  await p.locator('[data-finder-mode=compare][aria-pressed=true]').waitFor();
  assert.equal(before,await saved());
}

async function checkEndgame(p, go, fit) {
  await go('games/zzz/bosses/index.html#zzz-room-planner');
  if (!await p.locator('[data-prefer-owned]').isVisible()) await p.locator('[data-zzz-room-toggle]').click();
  await p.locator('[data-zzz-room-mode=shiyu]').click();
  await p.locator('[data-prefer-owned]').check();
  assert.match(await p.locator('[data-zzz-room-status]').innerText(),/미보유/);
  await p.locator('.zzz-preference summary').click();
  await p.locator('[data-room-boos] button').first().click();
  assert.match(await p.locator('[data-zzz-room-status]').innerText(),/미보유 방부/);
  await fit();
  for (const [game,mode] of [['genshin','abyss'], ['wuwa','toa'], ['nte','orbit'], ['hsr','arbitration']]) {
    await go('games/'+game+'/endgame/index.html#'+mode);
    const box=p.locator('[data-multi-planner='+mode+']');
    await box.locator('summary').press('Enter');
    const selects=box.locator('select');
    await selects.first().waitFor();
    await fit();
    const control=box.locator('.mp-heading button').first();
    await control.click();
    assert.equal(await control.getAttribute('aria-pressed'),'true');
    if (game==='wuwa') {
      assert.match(await box.innerText(),/전도 저항/);
      const check=box.locator('.mp-floor input').first();
      await check.uncheck();
      assert.match(await box.innerText(),/피로도 9/);
    }
    if (game==='nte') {
      const times=box.locator('.mp-timer input');
      for(const [i,n] of [360,90,110].entries()) await times.nth(i).fill(String(n));
      assert.match(await box.locator('output').innerText(),/160초/);
    }
    if (game==='genshin') {
      const id=await selects.first().evaluate(first => {
        const second = first.closest('[data-mp-grid]').querySelectorAll('select')[1];
        return [...first.options].find(o=>o.value && [...second.options].some(t=>t.value===o.value)).value;
      });
      await selects.first().selectOption(id);
      await selects.nth(1).selectOption(id);
      assert.match(await box.locator('[data-mp-status]').innerText(),/중복/);
    }
    await box.locator('[data-mp-reset]').click();
    await fit();
  }
  await go('games/hsr/endgame/index.html#memory');
  const memory = p.locator('[data-multi-planner=memory]');
  await memory.locator('summary').click();
  await memory.locator('select').first().waitFor();
  assert.equal(await memory.locator('select').count(),2);
  await memory.locator('[data-mp-starward]').check();
  await memory.locator('select').nth(2).waitFor();
  assert.match(await memory.innerText(),/폼폼킹/);
  const names = await memory.locator('.mp-faces > span').evaluateAll(list=>list.map(el=>el.childNodes[1].textContent));
  assert.equal(new Set(names).size,12);
  await fit();
  await go('tools/hsr-teams/index.html');
  await p.locator('[data-team-count="3"]').click();
  await p.locator('[data-multi-planner] summary').click();
  await p.locator('[data-mp-apply]').click();
  assert.match(await p.locator('[data-team-status]').innerText(),/중복 출전 없음/);
  await p.reload();
  assert.match(await p.locator('[data-team-status]').innerText(),/중복 출전 없음/);
  await fit();
}

async function checkLibrary(p,go,fit) {
  for (const [path,value,expected] of [
    ['games/wuwa/characters/shorekeeper/index.html#targets','229.5%','0.5%p 부족'],
    ['games/zzz/agents/1041/index.html?disc=default#setup','2,935','1 부족'],
    ['games/genshin/characters/mualani/index.html#targets','43,000','1,000 부족'],
    ['games/nte/characters/zero/index.html#targets','21,000','입력한 항목 충족'],
    ['guides/hsr-pearl/index.html?build=eagle-rotation#targets','155','7 부족'],
  ]) {
    await go(path);
    await p.locator('.stat-compare:visible summary').first().click();
    if (path.includes('pearl')) await p.locator('#build-eagle-rotation-stat-row-1 .stat-personal select').selectOption({label:'162'});
    await p.locator('.stat-personal input:visible').first().fill(value);
    const save=p.locator('.stat-actions:visible').first().getByText('저장',{exact:true});
    if (await save.isEnabled()) await save.click();
    await go('tools/index.html');
    const library=p.locator('[data-stat-library]');
    if (!await library.locator('[data-saved-guides]').isVisible()) await library.locator('summary').click();
    const link=library.locator('a[href*="'+path.split('index.html')[0]+'"]');
    assert.ok((await link.innerText()).includes(expected),path+' '+await link.innerText());
    await fit();
  }
  await go('guides/hsr-evanescia/index.html?build=aha-speed#targets');
  const text=p.locator('.stat-party-speed');
  assert.match(await text.innerText(), /편성해 주세요/);
  await text.locator('a').click();
  await p.waitForURL('**/tools/aha/index.html');
  await p.waitForFunction(()=>!!window.AhaApp);
  const panel=await p.evaluate(()=>{
    const config=window.AhaApp.getConfig();
    config.slots[2]=window.AhaEngine.slot('eva',125);
    window.AhaApp.setConfig(config);
    return window.AhaEngine.solve(config,2,0.1,'lead').panel;
  });
  await p.locator('.result-evidence > summary').click();
  await p.locator('#evaTarget').click();
  await text.waitFor();
  assert.ok((await text.innerText()).includes(String(panel)));
  await fit();
}

async function checkUsed(p,go,fit) {
  await go('index.html#redeem-codes');
  const panel=p.locator('.home-codes');
  const first=panel.locator('li:visible').first();
  const name=await first.locator('code').innerText();
  const active=panel.locator('li:visible');
  const originalGame=await first.getAttribute('data-game');
  const count=await active.count();
  await first.locator('.code-copy').click();
  assert.equal(await first.locator('[data-code-used]').isChecked(),false);
  await first.locator('[data-code-used]').press('Space');
  await panel.locator('[data-code-unused]').check();
  assert.equal(await active.count(),count-1);
  await panel.locator('[data-code-filter=zzz]').click();
  assert.equal(await panel.locator('li:visible [data-code-used]:checked').count(),0);
  await p.reload();
  assert.equal(await panel.locator('[data-code-filter=zzz]').getAttribute('aria-pressed'),'true');
  await panel.locator('[data-code-filter="'+originalGame+'"]').click();
  const row=panel.locator('li:visible').filter({hasText:name});
  assert.ok(await row.locator('[data-code-used]').isChecked());
  await row.locator('[data-code-used]').uncheck();
  assert.equal(await panel.locator('summary small').innerText(),count+'개');
  await panel.locator('summary').first().click();
  assert.match(await panel.locator('summary').first().innerText(),/미사용/);
  await fit();
}

async function checkMaterials(p,go,fit) {
  const query = p.locator('[data-material-query]');
  const pick = id => p.locator('[data-material-pick="'+id+'"]');
  const selectGame = id => p.locator('[data-material-game="'+id+'"]').click();
  const stock = name => p.locator('[data-material-stock="'+name+'"]');
  const need = name => p.locator('[data-material-need="'+name+'"]').innerText();
  await go('games/genshin/characters/furina/index.html');
  await p.locator('[data-material-link]').press('Enter');
  await p.waitForURL(url=>url.pathname.includes('/tools/materials/')&&url.searchParams.get('member')==='furina');
  assert.equal(await query.inputValue(),'푸리나');
  assert.equal(await p.locator('[data-goal]').count(),0);
  await pick('c:furina').click();
  await query.fill('ㅂㄴ');
  await pick('c:bennett').press('Enter');
  assert.equal(await need('모라'),'840,000');
  const target = p.locator('[data-goal="c:bennett"]');
  await target.locator('[data-cap=to]').selectOption('2');
  assert.equal(await need('모라'),'480,000');
  await stock('모라').fill('100,000');
  assert.equal(await need('모라'),'380,000');
  await stock('모라').fill('-1');
  assert.equal(await need('모라'),'—');
  await stock('모라').fill('480000');
  await p.locator('[data-material-short]').check();
  await stock('모라').waitFor({state:'hidden'});
  assert.equal(await stock('모라').isVisible(),false);
  await p.locator('[data-mat-type=talent]').click();
  await query.fill('푸리나');
  await p.locator('[data-weekday="1"]').click();
  assert.equal(await pick('t0:furina').count(),0);
  await p.locator('[data-weekday="2"]').click();
  await pick('t0:furina').click();
  await p.locator('[data-goal="t0:furina"] .material-goal-title select').selectOption('t2:furina');
  assert.equal(await need('지식의 왕관'),'1');
  await p.locator('[data-mat-type=weapon]').click();
  await query.fill('매의검');
  await pick('w:11501').click();
  assert.equal(await p.locator('[data-goal]').count(),4);
  assert.ok(await stock('모라').evaluate(input=>{
    const [info,total,,remaining] = input.parentElement.children;
    return total.getBoundingClientRect().right <= input.getBoundingClientRect().left &&
      remaining.getBoundingClientRect().left >= input.getBoundingClientRect().right &&
      [info,total,remaining].every(el=>el.scrollWidth<=el.clientWidth+1);
  }), '여러 목표의 모라 합계와 보유량 사이 간격');
  await fit();
  await selectGame('silverpalace');
  await pick('c:detective-claw').click();
  await pick('c:detective-beak').click();
  assert.equal(await p.locator('[data-goal]').count(),1);
  assert.equal(await need('온스'),'354,000');
  await stock('온스').fill('4000');
  await p.reload();
  assert.equal(await need('온스'),'350,000');
  for (const [game,id,name,amount] of [
    ['hsr','1511','신용 포인트','308,000'],['zzz','1011','데니','800,000'],
    ['wuwa','lily','클램 코인','170,000'],['nte','exe','비틀 코인','525,000']]) {
    await selectGame(game);
    await pick('c:'+id).click();
    assert.equal(await need(name),amount);
    await fit();
  }
  await selectGame('genshin');
  assert.equal(await stock('모라').inputValue(),'480000');
  assert.equal(await p.locator('[data-goal]').count(),4);
  await p.locator('[data-catalog-return]').click();
  await p.waitForURL(/characters\/furina\//);
  await fit();
}
async function checkLaunch(p,go,fit) {
  await go('games/silverpalace/characters/cinderella/index.html');
  assert.ok(await p.locator('[data-owner-game=silverpalace]').isVisible());
  await p.locator('.element-tip a').click();
  await p.waitForURL(/resonance=cinderella/);
  const open = p.locator('[data-resonance-group]:visible');
  await open.first().waitFor();
  assert.equal(await open.count(),1);
  assert.equal(await open.locator('[data-squad-link=cinderella]:visible').count(),0);
  assert.ok(await open.locator('[data-squad-link=cordelia]').isVisible());
  await p.locator('[data-resonator=detective-claw]').click();
  assert.equal(await open.locator('[data-squad-link^=detective]:visible').count(),0);
  await fit();
  await go('tools/gacha/index.html?game=silverpalace&event=silverpalace-opening-checkin#draw-rewards');
  const gift = p.locator('[data-reward-event=silverpalace-opening-checkin]');
  await gift.waitFor();
  assert.ok(await gift.isVisible());
  assert.equal(await gift.locator('input[type=number]').inputValue(),'10');
  await gift.locator('input[type=checkbox]').check();
  assert.match(await p.locator('[data-reward-projection]').innerText(), /\+10회/);
  await fit();
  await p.locator('.draw-compare:visible').click();
  await p.waitForURL(/silverpalace-parties.*compare=1/);
  await p.locator('[data-compare-finder]').waitFor();
  assert.ok(await p.locator('[data-compare-finder]').isVisible());
  await fit();
}

async function run() {
  const base = process.argv[2] || local;
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
  try {
    for (const [width, colorScheme] of [[390,'dark'], [320,'light'], [1280,'light']]) {
      const context = await browser.newContext({colorScheme, reducedMotion:'reduce', hasTouch:width<768,
        viewport:{ width, height:width===320?568:870 }, timezoneId:'Asia/Seoul', offline:base===local});
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      p.on('response', r => { if (r.status() >= 400) errors.push(r.status()+' '+r.url()); });
      p.setDefaultTimeout(base===local?6000:25000);
      await p.clock.setFixedTime(new Date('2026-12-14T20:00:00+09:00'));
      async function fit() {
        await p.evaluate(async () => { await document.fonts.ready; });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),0,p.url());
      }
      async function go(link) { await p.goto(new URL(link,base).href); await fit(); }
      for (const check of [checkDraw, checkSchedule, checkSearch, checkFinder, checkEndgame, checkLibrary, checkUsed, checkMaterials, checkLaunch]) {
        if (process.env.ARCHIVE_JOURNEY && !check.name.includes(process.env.ARCHIVE_JOURNEY)) continue;
        await check(p,go,fit);
        await fit();
        console.log('PASS',width,check.name);
      }
      assert.deepEqual(errors,[]);
      await context.close();
    }
  } finally { await browser.close(); }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
