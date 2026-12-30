const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const local = pathToFileURL(path.resolve(__dirname,'..') + path.sep).href;
const gameNames = Object.keys(require('../site/game-images.json'));
const widths = [320,360,375,390,412,440,480,600,760,761,820,1024,1280,1440,1920];
const layouts = [
  ['tools/index.html', '[data-directory-game]'],
  ['tools/gacha/index.html', '[data-draw-game]'],
  ['tools/materials/index.html', '[data-material-game]'],
  ['tools/hsr-equipment/index.html', '[data-equipment-game]'],
  ['tools/hsr-parties/index.html', '.finder-games a'],
];
const size = width => ({ width, height: width === 320 ? 568 : width < 768 ? 844 : 900 });
function geometry(selector) {
  const buttons = [...document.querySelectorAll(selector)];
  const boxes = buttons.map(b=>b.getBoundingClientRect());
  const controls = [...document.querySelectorAll('.header-inner nav :is(a,button), .header-inner > button')].filter(b=>b.offsetWidth);
  const overlapping = controls.some((b,i)=>{
    const r = b.getBoundingClientRect();
    return controls.slice(i+1).some(o=>{
      const s = o.getBoundingClientRect();
      return s.left < r.right-.5 && s.right > r.left+.5 && s.top < r.bottom-.5 && s.bottom > r.top+.5;
    });
  });
  return { names:buttons.map(b=>b.getAttribute('aria-label')),
    x:boxes.map(b=>Math.round(b.x)), w:boxes.map(b=>Math.round(b.width)),
    icons:buttons.map(b=>b.querySelector('img').getAttribute('src').split('site/assets/').at(-1)),
    rows:new Set(boxes.map(b=>Math.round(b.y))).size,
    bad:buttons.filter((b,i) => boxes[i].height <44 || b.scrollWidth > b.clientWidth+1 ||
      boxes[i].right > innerWidth+1 || boxes[i].left < -1 || getComputedStyle(b).flexDirection !== 'row' ||
      !b.querySelector('img').naturalWidth).map(b=>b.textContent.trim()),
    search:document.querySelector('.nav-search').getBoundingClientRect().width,
    overlap:overlapping, overflow:document.documentElement.scrollWidth-innerWidth,
  };
}
async function verifyLayout(browser,base=local) {
  const context = await browser.newContext({ offline:base===local, viewport:size(1280), timezoneId:'Asia/Seoul',
    locale:'ko-KR', reducedMotion:'reduce', colorScheme:'dark' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e=>errors.push(e.stack));
  const failures = [];
  const check = (cond,problem) => { if(!cond) failures.push(problem); };
  const expected = new Map();
  try {
    for (const [route,selector] of layouts) {
      await page.goto(new URL(route,base).href);
      await page.locator(selector).first().waitFor();
      await page.locator(selector+' img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      for(const w of widths) {
        await page.setViewportSize(size(w));
        const data = await page.evaluate(geometry,selector);
        const desc = w+' '+route;
        if(!expected.has(w)) expected.set(w,data);
        const ref=expected.get(w);
        check(data.names.length === gameNames.length && new Set(data.names).size === gameNames.length && data.names.every(Boolean),desc+' 명칭');
        for(const key of ['names','x','w','icons']) check(JSON.stringify(data[key])===JSON.stringify(ref[key]),desc+' '+key+' '+JSON.stringify(data[key])+' vs '+JSON.stringify(ref[key]));
        check(data.rows===Math.ceil(gameNames.length/(w<=760?3:gameNames.length)),desc+' 행 '+data.rows);
        check(!data.bad.length&&!data.overflow&&!data.overlap&&data.search>=44, desc+' 영역 '+JSON.stringify([data.bad,data.overflow,data.overlap,data.search]));
      }
    }
    assert.deepEqual(failures,[]);
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
  console.log('PASS 게임 선택기 5개 · 15개 너비 · 순서/좌표/너비/영역');
}
async function journey(browser,base,width,colorScheme) {
  const context = await browser.newContext({offline:base===local,viewport:size(width),colorScheme,
    reducedMotion:'reduce',timezoneId:'Asia/Seoul',locale:'ko-KR',hasTouch:width<761});
  const p = await context.newPage(), errors = [];
  p.setDefaultTimeout(base===local ? 6500 : 20000);
  p.on('pageerror', e=>errors.push(e.stack));
  p.on('response', r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  const go = async route => { await p.goto(new URL(route,base).href); };
  const $ = s => p.locator(s);
  const click = loc => width<=390 ? loc.tap() : loc.press('Enter');
  const fit = async () => assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,p.url());
  try {
    await go('tools/index.html?game=silverpalace');
    const panel = $('[data-directory-panel]:visible');
    assert.equal(await panel.getAttribute('data-directory-panel'),'silverpalace');
    assert.deepEqual(await panel.locator(':scope > a').evaluateAll(list=>list.map(el=>el.dataset.directoryTool)),
      ['gacha','silverpalace-equipment','silverpalace-parties','materials']);
    await click($('[data-tool-table]'));
    assert.equal(await panel.count(),gameNames.length);
    await fit();
    await click($('[data-tool-table]'));
    await click(panel.locator('[data-directory-tool="silverpalace-equipment"]'));
    await p.waitForURL('**/tools/silverpalace-equipment/index.html*');
    await $('[data-equipment-query]').fill('신데렐라');
    await click($('[data-equipment-game="hsr"]'));
    await p.waitForURL('**/tools/hsr-equipment/index.html*');
    await click($('[data-equipment-game="silverpalace"]'));
    await p.waitForURL('**/tools/silverpalace-equipment/index.html*');
    assert.equal(await $('[data-equipment-query]').inputValue(),'신데렐라');
    await fit();
    await go('games/silverpalace/index.html');
    const first = $('[data-character]:visible');
    const firstNames = async () => first.evaluateAll(els=>els.slice(0,3).map(el=>el.querySelector('.character-name').textContent.trim()));
    assert.deepEqual(await firstNames(),['분젠','붉은 장미','신데렐라']);
    await $('[data-show-upcoming]').uncheck();
    assert.equal((await firstNames())[0],'신데렐라');
    await click(first.first());
    await p.waitForURL('**/characters/cinderella/index.html*');
    await click($('[data-favorite-guide]'));
    await click($('[data-owner-game]'));
    await click($('.guide-loadouts summary'));
    const weapons = $('.weapon-choice:visible');
    await click(weapons.nth(1));
    const chosen = await weapons.nth(1).getAttribute('data-choice-id');
    const settings = $('.guide-loadouts');
    const extras = settings.locator('.loadout-addons select');
    await extras.first().selectOption({index:1});
    const addon = await extras.first().inputValue();
    const name = settings.getByLabel('세팅 이름');
    await name.fill('첫 장비');
    await name.press('Enter');
    assert.equal(await $('.loadout-stored > div').count(),1);
    await click(settings.getByRole('button',{name:'공략 기본값'}));
    assert.equal(await weapons.first().getAttribute('aria-pressed'),'true');
    await click($('.loadout-stored > div > button').first());
    assert.equal(await $('.weapon-choice[aria-pressed=true]').getAttribute('data-choice-id'),chosen);
    assert.equal(await extras.first().inputValue(),addon);
    await fit();
    await go('games/silverpalace/index.html?owned=1&sort=favorite');
    assert.equal(await first.count(),1);
    assert.equal((await firstNames())[0],'신데렐라');
    await go('search/index.html?q='+encodeURIComponent('실버 팰리스 신데렐라'));
    const result = $('[data-entry]:visible').first();
    assert.match(await result.getAttribute('href'),/characters\/cinderella\//);
    await click(result);
    await p.waitForURL('**/characters/cinderella/index.html*');
    const back = p.getByRole('link',{name:/검색 결과/}).first();
    assert.match(await back.getAttribute('href'),/search\/index\.html/);
    await click(back);
    await p.waitForURL('**/search/index.html*');
    assert.equal(await $('[data-query]').inputValue(),'실버 팰리스 신데렐라');
    await go('guides/hsr-hearthlorn/index.html');
    assert.equal(await $('[data-owner-game]').count(),0);
    await click($('[data-favorite-guide]'));
    await go('games/hsr/index.html?sort=favorite');
    assert.equal(await $('[data-character]:visible').first().getAttribute('href'),'../../guides/hsr-hearthlorn/index.html');
    await go('games/wuwa/characters/lily/index.html');
    await click($('.guide-loadouts summary'));
    await click(settings.getByRole('button',{name:'A에 고정'}));
    await click($('[data-build-choice]').nth(1));
    await click(settings.getByRole('button',{name:'B에 고정'}));
    assert.match(await $('.loadout-result').innerText(), /재사용 후보 \d+개/);
    assert.equal(await $('.loadout-result .loadout-deltas').first().locator('small').count(),5);
    await fit();
    await go('tools/nte-equipment/index.html?equipment=weapon-arc-53');
    assert.ok(await $('[data-nte-compatible]:visible').count());
    await fit();
    await go('guides/hsr-aha/index.html#parties');
    const card=$('.guide-party-card:visible').filter({has:p.locator('.seat-open')}).first();
    await click(card.locator('.seat-open').first());
    const dialog = p.locator('dialog.seat-dialog[open]');
    const options = (await dialog.count() ? dialog : card).locator('.seat-options:visible button');
    assert.ok(await options.count(), '선택한 동료의 교체창이 열린다');
    await click(options.first());
    assert.equal(await dialog.count(),0);
    assert.match(await card.locator('.guide-party-go').getAttribute('href'),/lineup=/);
    assert.equal(await card.locator('[data-formation-current] a,[data-formation-current] button').count(),0);
    await click(card.locator('.team-materials > button'));
    assert.equal(await card.locator('.team-materials input:checked').count(),4);
    await fit();
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
  console.log('PASS 도구·보유·세팅·편성 왕복',width,colorScheme);
}
async function verifyArchiveLayout(browser,base=local) {
  await verifyLayout(browser,base);
  for (const w of [320,390,760,761,1280]) await journey(browser,base,w,w===390||w===761?'light':'dark');
}
if (require.main === module) (async()=>{
  const browser = await require('playwright').chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH});
  try{ await verifyArchiveLayout(browser,process.argv[2]); } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
module.exports={ verifyArchiveLayout,verifyLayout,journey };
