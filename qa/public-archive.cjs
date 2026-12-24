'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {identity,owner} = require('../site/echo-planner.js');
const root=path.join(__dirname,'..');
const base=process.argv[2] || pathToFileURL(root+path.sep).href;
const address=file=>new URL(file,base).href;
const games=['hsr','zzz','genshin','nte','wuwa','silverpalace'];
const screenshot=process.env.QA_SCREENSHOTS_DIR;
const navigate = (p,file)=>p.goto(address(file),{waitUntil:'load'});
const testedDate=new Date('2026-12-20T05:30:00+09:00');

async function publicPages(page,width,height,theme) {
  const find=q=>page.locator(q);
  const shot=async name=>{
    if (!screenshot) return;
    await page.screenshot({path:path.join(screenshot,`${name}-${width}-${theme}.png`),animations:'disabled'});
  };
  const fit=async label=>{
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=1,`${label} overflow ${overflow}px at ${width}px`);
  };
  await navigate(page,'index.html');
  await find('[data-calendar-row]').first().waitFor();
  await fit('메인');
  const toggle = find('.calendar-filters-toggle');
  const first = find('[data-calendar-row]').first();
  const cutoff = first.locator('.calendar-bar-cutoff:visible,.calendar-bar-period:visible').first();
  for (const line of [first.locator('.calendar-bar-title'), cutoff]) {
    const rect = await line.boundingBox();
    assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height, '첫 일정과 마감 ' + JSON.stringify(rect));
  }
  await shot('home');
  if (width <= 390) {
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await toggle.locator('img').count(),6);
    assert.match(await toggle.innerText(), /분류 4개/);
    assert.ok(await find('[data-calendar-game]').first().isHidden());
    await toggle.tap();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(await find('.calendar-strip > button').isVisible());
    assert.match(await find('.calendar-strip > button').innerText(), /✓ 방송·버전/);
  } else {
    assert.ok(await toggle.isHidden());
    assert.ok(await find('[data-calendar-row]').nth(1).evaluate(row => row.getBoundingClientRect().bottom <= 720));
  }
  await find('[data-calendar-game]').first().waitFor();
  const summary = await page.evaluate(()=>{
    const box=document.querySelector('.home-codes > summary');
    const library=document.querySelector('#games').getBoundingClientRect();
    const codes=box.parentElement.getBoundingClientRect();
    const schedule=document.querySelector('.game-calendar').getBoundingClientRect();
    const labels=[...document.querySelectorAll('.game-grid a strong,.calendar-games button')].map(el=>{
      const text=document.createRange();
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const lines=new Set();
      for (let node=walker.nextNode(); node; node=walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        text.selectNodeContents(node);
        for (const rect of text.getClientRects()) if(rect.width>0) lines.add(Math.round(rect.top));
      }
      return {label:el.innerText,lines:lines.size};
    });
    return {height:box.offsetHeight,labels,
      ordered:library.bottom<=codes.top && codes.bottom<=schedule.top,
      fullWidth:Math.abs(codes.width-schedule.width)<2};
  });
  assert.ok(summary.labels.length===12 && summary.labels.every(l=>l.lines===1),'게임 약칭 '+JSON.stringify(summary.labels));
  assert.ok(summary.ordered && summary.fullWidth && summary.height<61,'자료실 → 리딤 한 줄 → 일정 '+JSON.stringify(summary));
  const toolbar = await find('.calendar-toolbar > *').evaluateAll(items => items.map(item => {
    const rect = item.getBoundingClientRect();
    return { center: rect.top + rect.height / 2, left: rect.left, right: rect.right, height: rect.height };
  }));
  assert.equal(toolbar.length,3);
  assert.ok(toolbar.every(({left,right,height}) => left >= 0 && right <= width + 1 && height > 0), '일정 도구 범위 '+JSON.stringify(toolbar));
  if (width>=1280) {
    const centers = toolbar.map(entry => entry.center);
    assert.ok(Math.max(...centers)-Math.min(...centers)<=4, 'PC 일정 도구 한 줄 '+JSON.stringify(toolbar));
  }
  assert.equal(await find('[data-calendar-view][aria-pressed=true]').getAttribute('data-calendar-view'),width<=390?'list':'chart');
  if (width <= 390) {
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  }
  assert.equal(await find('[data-calendar-deadlines],.calendar-overview').count(),0);
  assert.equal(await find('[data-calendar-view]').count(),2);
  assert.ok(await find('.calendar-dday').count()>0);
  await find('[data-calendar-jump]').press('Enter');
  await page.waitForFunction(() => {
    const track=document.querySelector('.calendar-scroll');
    const box=track.getBoundingClientRect();
    return document.activeElement === track && box.top >= 0 && box.top < 48 && box.bottom <= innerHeight;
  });
  assert.equal(await find('.home-codes[open]').count(),0);
  await find('.home-codes > summary').press('Enter');
  assert.ok(await find('.code-game-filters').isVisible());
  assert.equal(await find('.home-codes [type=checkbox]').count(),0);
  await fit('리딤');
  for(const game of games) {
    await navigate(page,'games/'+game+'/index.html');
    const card=find('[data-character]:visible').first();
    const name=card.locator('.character-name');
    await name.waitFor();
    const [top,bottom]=await name.evaluate(el=>[el.getBoundingClientRect().top,el.getBoundingClientRect().bottom]);
    assert.ok(top>0 && bottom<=height+1,`${width}px ${game} 카드 하단 ${bottom} / ${height}`);
    assert.ok(await card.locator('img').first().evaluate(async el=>{await el.decode();return el.naturalWidth>0;}));
    assert.equal(await find('.character-facet:visible').count(),3,game+' 필터');
    await fit(game);
    if(game==='zzz'||game==='hsr') await shot(game);
    const changes=find('#guide-updates');
    if(await changes.count()) {
      const jump=find('.catalog-changes');
      if(await jump.isVisible()) await jump.press('Enter');
      else await changes.locator(':scope > summary').press('Enter');
      const filter=changes.locator('input');
      await filter.waitFor();
      await filter.check();
      assert.equal(await changes.locator('[data-changed-guide]:visible').count(),0);
      await filter.uncheck();
      assert.ok(await changes.locator('[data-changed-guide]:visible').count()>0);
      await fit('변경점 '+game);
      if (game==='hsr') {
        const changed = changes.locator('[data-changed-guide="guides/hsr-trailblazer-remembrance/index.html"]').first();
        await changed.locator('summary').press('Enter');
        const target = changed.locator('a[href$="?build=trailblazer-remembrance-vonwacq#targets"]');
        assert.match(await target.locator('..').innerText(),/속도 · 권장 153\.34\+/);
        await target.press('Enter');
        await find('#targets:visible').waitFor();
        assert.equal(await find('[data-build-choice][aria-pressed=true]').first().getAttribute('data-build-choice'),
          'trailblazer-remembrance-vonwacq');
        assert.match(await find('#targets').innerText(),/153\.34\+/);
        await fit('변경된 속도 세팅');
      }
    }
  }
  await navigate(page,'search/index.html');
  const input=find('[data-query]');
  await input.fill('거액의');
  await find('.gear-hit strong').filter({hasText:'거액의 수수께끼'}).first().waitFor();
  await input.fill('ㄱㅇㅇ ㅅㅅㄲㄲ');
  await find('.gear-hit strong').filter({hasText:'거액의 수수께끼'}).first().waitFor();
  await input.fill('신데렐라');
  await find('.gear-hit strong').filter({hasText:'신데렐라'}).first().waitFor();
  assert.equal(await find('.doc-grid [data-entry]').first().getAttribute('data-search-name'),'신데렐라');
  await shot('search');
  await input.fill('');
  await find('[data-game-filter]').selectOption('hsr');
  await find('[data-type-filter]').selectOption('character');
  const hits=find('.doc-grid [data-entry]');
  assert.equal(await hits.count(),20);
  await find('[data-search-more]').press('Enter');
  assert.equal(await hits.count(),40);
  const card=hits.nth(20);
  assert.ok(await card.evaluate(el=>document.activeElement===el));
  const destination=await card.evaluate(el=>el.href);
  await card.press('Enter');
  await page.waitForURL(destination);
  await page.goBack({waitUntil:'load'});
  await hits.nth(20).waitFor();
  assert.equal(await hits.count(),40);
  assert.equal(await hits.nth(20).evaluate(el=>el.href),destination);
  await page.waitForFunction(url=>document.activeElement?.href===url || [...document.querySelectorAll('.doc-grid a')].some(a=>{
    const rect=a.getBoundingClientRect();
    return a.href===url && rect.bottom>0 && rect.top<innerHeight;
  }),destination);
  await fit('검색 복귀');
  await input.fill('잘못입력한검색어123456789');
  assert.equal(await hits.count(),0);
  await find('[data-clear]').press('Enter');
  assert.equal(await hits.count(),20);
}

async function compareCases(page) {
  const find=q=>page.locator(q);
  await navigate(page,'guides/hsr-pearl/index.html?build=eagle-rotation#targets');
  await find('.stat-compare:visible summary').first().press('Enter');
  const stat=find('.stat-personal input:visible').first();
  await stat.fill('155');
  const loadouts=find('.guide-loadouts');
  await loadouts.locator('summary').press('Enter');
  await loadouts.getByRole('button',{name:'A에 고정',exact:true}).click();
  await stat.fill('162');
  await loadouts.getByRole('button',{name:'B에 고정',exact:true}).click();
  const delta=await loadouts.locator('.loadout-result').innerText();
  assert.match(delta,/내 수치/);
  assert.ok(delta.includes('155') && delta.includes('162'),delta);
  await navigate(page,'games/wuwa/characters/jinhsi/index.html#weapons');
  await loadouts.locator(':scope > summary').press('Enter');
  await loadouts.getByRole('button',{name:'A에 고정',exact:true}).click();
  await find('[data-choice-id="lustrous-razor"]').press('Enter');
  await loadouts.getByRole('button',{name:'B에 고정',exact:true}).click();
  const effects = loadouts.locator('.loadout-result');
  assert.match(await effects.innerText(),/변주로 등장하면 12초/);
  assert.match(await effects.innerText(),/공명 효율/);
  const details = effects.locator('.loadout-weapon-detail');
  assert.ok(!(await details.evaluate(node=>node.open)));
  await details.locator('summary').press('Enter');
  assert.match(await details.innerText(),/크리티컬 \+24\.30%/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const orbit=find('[data-multi-planner="orbit"]');
  await navigate(page,'games/nte/endgame/index.html#orbit');
  const track=orbit.locator('[data-mp-track]');
  // Choose the number of parties before the browser delivers its queued toggle.
  await orbit.evaluate(panel=>{
    panel.querySelector(':scope > summary').click();
    const field=panel.querySelector('[data-mp-track]');
    field.value='split';
    field.dispatchEvent(new Event('change',{bubbles:true}));
  });
  assert.equal(await track.inputValue(),'split');
  assert.equal(await orbit.locator('.mp-timer:visible').count(),3);
  await track.selectOption('shared');
  const timer=orbit.locator('.mp-timer:visible');
  for(const [key,value] of Object.entries({limit:'300',target:'120',front:'100',other:'60',back:'80'})) {
    await timer.locator('[data-sec="'+key+'"]').fill(value);
  }
  assert.match(await timer.locator('output').innerText(),/잔여 120초.*3\/3/);
  await timer.locator('[data-sec=back]').fill('');
  assert.doesNotMatch(await timer.locator('output').innerText(),/도장/);
  await navigate(page,'tools/wuwa-equipment/index.html#echo-plan');
  await find('#echo-person-0').waitFor();
  const roster=JSON.parse(await find('[data-echo-roster]').textContent());
  const share=new Map();
  let actors;
  outer: for (const player of roster) for(const [slot,piece] of player.builds[0].slots.entries()) {
    const key=identity(piece);
    const first=share.get(key);
    if(first && owner(first.player.id)!==owner(player.id)) {
      actors=[first,{slot,player}];
      break outer;
    }
    share.set(key,{slot,player});
  }
  assert.ok(actors);
  await navigate(page,'tools/wuwa-equipment/index.html?members='+actors.map(a=>a.player.id).join(',')+'#echo-plan');
  const lock=find('#echo-seat-1-'+actors[1].slot);
  await lock.waitFor();
  assert.equal(await lock.getAttribute('data-clash'),'');
  await lock.press('Enter');
  assert.equal(await lock.getAttribute('aria-pressed'),'true');
  assert.equal(await find('#echo-seat-0-'+actors[0].slot).getAttribute('data-clash'),'');
  for (const id of await find('[data-echo-conflicts] select').evaluateAll(nodes=>nodes.map(n=>n.id))) {
    await find('#'+id).selectOption('2');
  }
  assert.match(await find('[data-echo-status]').innerText(),/동시 장착 가능/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}

async function run() {
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH||undefined});
  try {
    for(const [width,height,theme] of [[320,568,'dark'],[390,844,'light'],[1280,820,'dark'],[320,568,'light'],[390,844,'dark'],[1280,820,'light']]) {
      const context=await browser.newContext({viewport:{width,height},locale:'ko-KR',timezoneId:'Asia/Seoul',colorScheme:theme,
        offline:base.startsWith('file:'),hasTouch:width<600});
      const page=await context.newPage(), errors=[];
      page.setDefaultTimeout(7000);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
      try {
        await page.clock.setFixedTime(testedDate);
        await publicPages(page,width,height,theme);
        await compareCases(page);
        assert.deepEqual(errors,[]);
        console.log('PASS',width,theme,'홈·첫 얼굴·변경점·검색 20/40과 복귀·개인 수치 A/B·도장·에코 잠금');
      } catch (error) {
        console.error(width,theme,page.url(),errors.slice(0,4));
        throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
