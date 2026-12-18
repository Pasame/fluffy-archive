const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const local = pathToFileURL(path.resolve(__dirname, '..') + path.sep).href;
const stamp = new Date('2026-12-18T13:00:00Z');

async function verifyPersonal(browser, base, width) {
  const context = await browser.newContext({
    offline: base === local, locale:'ko-KR', timezoneId:'Asia/Seoul', acceptDownloads:true,
    viewport:{ width, height:width === 320 ? 568 : 850 }, reducedMotion:'reduce',
    colorScheme:width === 390 ? 'light' : 'dark', hasTouch:width < 768,
  });
  const p = await context.newPage();
  const errors = [];
  p.setDefaultTimeout(base === local ? 9000 : 30000);
  p.on('pageerror', e=>errors.push(e.message));
  p.on('response', r=>{ if (r.status()>=400) errors.push(r.status()+' '+r.url()); });
  const $ = selector => p.locator(selector);
  const click = el => width < 768 ? el.tap() : el.press('Enter');
  const go = route => p.goto(new URL(route,base).href);
  const fit = async () => assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,p.url());
  const download = async (el,format) => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(el)]);
    assert.ok(file.suggestedFilename().endsWith(format));
    return fs.readFileSync(await file.path(),'utf8');
  };
  try {
    await p.clock.setFixedTime(stamp);
    await go('index.html?redeem=nte#redeem-codes');
    assert.match(await $('[data-code-caption]').textContent(), /현재 없음/);
    await click($('[data-code-filter="hsr"]'));
    const rows = $('.home-codes li:visible [data-code-used]');
    const n = await rows.count();
    assert.ok(n>0);
    for (let i=0; i<n; i++) await rows.nth(i).check();
    assert.match(await $('[data-code-caption]').textContent(), /모두 사용/);
    await $('[data-code-unused]').check();
    assert.match(await $('.home-codes [data-empty]').innerText(),/모두 사용/);
    await fit();
    await go('index.html?schedule=hsr#calendar-title');
    assert.equal(await $('[data-calendar-game][aria-pressed=true]').count(),1);
    assert.equal(await $('[data-calendar-game=hsr]').getAttribute('aria-pressed'),'true');
    if (width === 320) {
      const types = $('.calendar-categories');
      await click($('.calendar-strip > button'));
      await p.waitForFunction(()=>document.querySelector('.calendar-categories').scrollLeft>0);
      await types.locator('button').last().focus();
      assert.ok(await types.evaluate(el=>el.scrollWidth-el.clientWidth-el.scrollLeft < 8));
      const nav = $('.calendar-nav');
      await click(nav.getByRole('button',{name:'다음 주'}));
      await p.waitForFunction(()=>document.querySelector('.calendar-scroll').scrollLeft>0);
      await click(nav.getByRole('button',{name:'오늘로 이동'}));
      await p.waitForFunction(()=>document.querySelector('.calendar-scroll').scrollLeft===0);
    }
    await click($('.calendar-export > summary'));
    const ticks = $('.calendar-export-list input');
    await ticks.first().waitFor();
    assert.ok((await ticks.count())>=2);
    await ticks.nth(0).check();
    await ticks.nth(1).check();
    const save = $('.calendar-export-actions button');
    const ics = await download(save,'.ics');
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
    const ids = ics.match(/^UID:.+$/gm);
    assert.ok(ids.length>=2 && ids.every(id=>id.startsWith('UID:hsr.')));
    assert.equal(new Set(ids).size,ids.length);
    assert.deepEqual((await download(save,'.ics')).match(/^UID:.+$/gm),ids);
    assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
    await fit();
    await click($('.calendar-export > summary'));
    await click($('.calendar-weekly > summary'));
    const link = $('.calendar-weekly a');
    assert.equal(await link.count(),1);
    assert.match(await link.innerText(), /성옥 × [1-9]/);
    const query = new URL(await link.getAttribute('href'),p.url()).searchParams;
    const events = query.get('events').split(',');
    assert.ok(events.length>1);
    await click(link);
    await p.waitForURL('**/tools/gacha/index.html?**');
    assert.deepEqual((await $('[data-linked-reward]').evaluateAll(rows=>rows.map(row=>row.dataset.rewardEvent))).sort(),events.sort());
    assert.equal(await $('[data-linked-reward] input:checked').count(),0);
    assert.equal(await p.evaluate(()=>localStorage.getItem('fluffy.draws.v1.hsr')),null);
    await fit();
    await go('guides/hsr-pearl/index.html?build=eagle-rotation#targets');
    await click($('.stat-compare:visible summary').first());
    const stat = $('.stat-personal input:visible').first();
    await stat.fill('155');
    const guide = $('.guide-loadouts');
    await click(guide.locator('summary'));
    const name = guide.getByLabel('세팅 이름');
    await name.fill('독립된 내 스탯');
    await name.press('Enter');
    await guide.locator('.loadout-stored > div').waitFor();
    await stat.fill('162');
    await click(guide.getByRole('button',{name:/^독립된 내 스탯(?! 삭제)/}));
    assert.equal(await stat.inputValue(),'155');
    await click($('[data-owner-game]'));
    await click($('[data-favorite-guide]'));
    await fit();
    await go('tools/index.html');
    const panel = $('[data-archive-backup]');
    await click(panel.locator('summary'));
    await $('[data-backup-game]').selectOption('hsr');
    const backup = JSON.parse(await download($('[data-backup-export]'),'.json'));
    const values = new Map(backup.records);
    const favorite = 'fluffy-favorite-guides-v1:hsr', people = 'fluffy-party-owned-v1:hsr';
    assert.ok(values.has(favorite) && values.has(people));
    assert.equal([...values.keys()].filter(k=>k.startsWith('fluffy.loadouts.v1:hsr:')).length,1);
    assert.equal([...values.keys()].filter(k=>k.startsWith('fluffy-redeem-used-v1:hsr:')).length,n);
    assert.ok(!values.has('fluffy-redeem-game-v1'));
    const importFile = obj => $('[data-backup-file]').setInputFiles({
      name:'check.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(obj)),
    });
    await p.evaluate(([a,b])=>{localStorage.removeItem(a);localStorage.setItem(b,'[]');},[people,favorite]);
    backup.records.push(['untrusted-app','not-a-setting']);
    await importFile(backup);
    const preview = $('[data-backup-preview]');
    await preview.waitFor();
    assert.match(await preview.locator('strong').innerText(),/추가 1 · 변경 1 · 동일 \d+ · 제외 1/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),people),null);
    const apply = preview.getByRole('button',{name:'선택한 항목 복원'});
    p.once('dialog',d=>d.dismiss());
    await click(apply);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),people),null);
    await fit();
    p.once('dialog',d=>d.accept());
    await click(apply);
    await preview.waitFor({state:'hidden'});
    for (const key of [people,favorite]) assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),values.get(key));
    assert.equal(await p.evaluate(()=>localStorage.getItem('untrusted-app')),null);
    await importFile({...backup,version:0});
    await panel.locator('output').filter({hasText:'지원하지 않는 백업'}).waitFor();
    assert.equal(await preview.isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'일정·리딤, 달력 파일·미수령 보상, 스탯·세팅·백업 왕복');
  } finally { await context.close(); }
}

if (require.main === module) (async()=>{
  const browser = await require('playwright').chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH});
  try { for (const w of [320,390,1280]) await verifyPersonal(browser,process.argv[2]||local,w); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
module.exports = { verifyPersonal };
