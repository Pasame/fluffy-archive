const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const local = pathToFileURL(path.resolve(__dirname,'..') + path.sep).href;
async function checkDrawUpgrades(page, base) {
  const go = async query => {
    await page.goto(new URL('tools/gacha/index.html?' + query,base).href);
    await page.locator('[data-draw-planner]').waitFor();
  };
  const field = name => page.locator('[data-draw-planner] [name="' + name + '"]');
  const owned = () => page.evaluate(() => localStorage.getItem('fluffy.draws.v1.hsr'));
  const fit = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth+1), page.url());
  const total = page.locator('[data-shortfall]');
  const order = page.locator('[data-draw-order]');
  const cards = order.locator('[data-order-results] section');
  await go('game=hsr');
  assert.equal(await total.innerText(),'54,400개');
  assert.doesNotMatch(await page.locator('[data-projection]').innerText(),/\d/);
  await page.locator('[data-projection]').press('Enter');
  assert.equal(await page.locator('.draw-refund').evaluate(el=>el.open),true);
  await order.locator('summary').press('Enter');
  await cards.first().waitFor();
  assert.equal(await cards.count(),2);
  for (const card of await cards.all()) assert.match(await card.locator('strong').last().innerText(),/54,400/);
  await fit();
  await field('crystals').fill('1600');
  await field('tickets').fill('5');
  await field('character-count').fill('75');
  await page.locator('[data-draw-goal=motive]').click();
  const before = await owned();
  await go('game=hsr&try=1410&other=1511&slot=1');
  assert.equal(await page.locator('[data-recruit-name]').innerText(),'히실렌스');
  await page.locator('[data-recruit] img').evaluate(img=>img.decode());
  assert.equal(await page.locator('[data-draw-goal=motive]').getAttribute('aria-pressed'),'true');
  assert.equal(await owned(),before);
  await page.locator('[data-recruit-apply]').click();
  assert.equal(await page.locator('[data-draw-goal=character]').getAttribute('aria-pressed'),'true');
  assert.equal(await field('character-count').inputValue(),'75');
  assert.equal(await field('crystals').inputValue(),'1600');
  assert.equal(await field('tickets').inputValue(),'5');
  const applied = await owned();
  await order.locator('summary').click();
  await order.locator('[data-order-confirm]').waitFor();
  assert.equal(await cards.count(),0);
  await order.locator('[data-order-confirm]').check();
  await order.locator('[data-order-copies]').selectOption('2');
  await cards.first().waitFor();
  assert.match(await cards.nth(1).innerText(),/B · 확정 105회/);
  assert.match(await cards.first().innerText(),/A · 확정 285회/);
  assert.equal(await owned(),applied,'가상 순서와 수량은 실제 뽑기 설정을 저장하지 않습니다.');
  await fit();
  await page.locator('[data-recruit-return]').click();
  await page.locator('[data-finder-mode=compare][aria-pressed=true]').waitFor();
  assert.deepEqual(await page.locator('[data-trial-pick]').evaluateAll(list=>list.map(o=>o.value)),['1511','1410']);
  assert.equal(await page.locator('[data-trial-list] [aria-pressed=true]').getAttribute('data-candidate'),'1410');
  await page.locator('[data-trial-draw]').click();
  await page.locator('[data-recruit]').waitFor();
  await page.locator('[data-draw-game=zzz]').click();
  assert.ok(await page.locator('[data-recruit]').isHidden());
  assert.equal(new URL(page.url()).searchParams.has('try'),false);
  await go('game=hsr&try=1001');
  assert.ok(await page.locator('[data-recruit-excluded]').isVisible());
  assert.ok(await page.locator('[data-recruit-apply]').isHidden());
  await go('game=silverpalace');
  await field('convert').check();
  await field('paid').fill('1000');
  await field('paidEquivalent').fill('560');
  assert.match(await page.locator('[data-paid-projection]').innerText(),/28,240/);
  assert.equal(await total.innerText(),'28,800개');
  await field('paidEquivalent').fill('');
  assert.equal(await field('paidEquivalent').getAttribute('aria-invalid'),'true');
  assert.equal(await total.innerText(),'28,800개');
  await fit();
}

async function run() {
  const base = process.argv[2] || local;
  const browser = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_CHROME_PATH });
  try {
    for (const width of [320,390,1280]) {
      const context = await browser.newContext({ viewport:{width,height:width===320?568:840}, colorScheme:width===390?'dark':'light',
        offline:base===local, timezoneId:'Asia/Seoul', hasTouch:width<768, reducedMotion:'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(base===local ? 7000 : 25000);
      await checkDrawUpgrades(page,base);
      assert.deepEqual(errors,[]);
      await context.close();
      console.log('영입 왕복·가상 순서·직접 환산 검증',width);
    }
  } finally { await browser.close(); }
}
if (require.main === module) run().catch(err=>{console.error(err); process.exitCode=1;});
module.exports = {checkDrawUpgrades};
