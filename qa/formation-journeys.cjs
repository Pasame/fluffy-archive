const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verify(page, home, touch, screenshotDir) {
  const address = relative => new URL(relative, home).href;
  const visit = relative => page.goto(address(relative));
  const activate = async locator => {
    const toggle = locator.locator('xpath=ancestor::details[not(@open)][1]/summary');
    if (await toggle.count() && !await locator.evaluate(node => node.tagName === 'SUMMARY')) await toggle.click();
    if (touch) await locator.tap();
    else await locator.press('Enter');
  };
  const screenshot = async name => {
    if (!screenshotDir) return;
    fs.mkdirSync(screenshotDir, { recursive: true });
    await page.screenshot({ path: path.join(screenshotDir, name + '.png') });
  };
  const current = page.locator('[data-zzz-formation-active] [data-zzz-team]');
  const goBack = () => activate(page.locator('[data-catalog-return], [data-zzz-catalog-return], [data-party-return]').first());

  await visit('search/index.html?q=로빈&game=zzz');
  const robin = page.locator('[data-entry][href$="/1661/index.html"]');
  const searchUrl = page.url();
  await activate(robin);
  await page.waitForURL(address('games/zzz/agents/1661/index.html'));
  await page.waitForLoadState('domcontentloaded');
  assert.match(await page.locator('[data-zzz-catalog-return]').innerText(), /검색 결과로/);
  await goBack();
  await page.waitForURL(searchUrl);
  await page.waitForFunction(() => document.activeElement?.matches('[data-entry][href$="/1661/index.html"]'));
  await visit('search/index.html?q=로빈&game=hsr');
  const starRailSearch = page.url();
  await activate(page.locator('[data-entry][href$="/hsr-robin/index.html"]'));
  await page.waitForURL(address('guides/hsr-robin/index.html'));
  await page.waitForLoadState('domcontentloaded');
  assert.match(await page.locator('[data-catalog-return]').innerText(), /검색 결과로/);
  await goBack();
  await page.waitForURL(starRailSearch);
  await page.waitForFunction(() => document.activeElement?.matches('[data-entry][href$="/hsr-robin/index.html"]'));
  assert.equal(await page.locator('[data-game-filter]').inputValue(), 'hsr');

  await visit('games/hsr/index.html?view=party&category=elation&pq=곽향');
  const found = page.locator('[data-party="elation"]:visible').first();
  assert.match(await found.locator('[data-party-match]').innerText(), /곽향/);
  const destination = await found.getAttribute('href');
  assert.equal(new URL(destination, page.url()).searchParams.get('member'), '1217');
  await activate(found);
  await page.waitForURL(new URL(destination, address('games/hsr/index.html')).href);
  assert.equal(new URL(page.url()).searchParams.get('member'), '1217');
  assert.match(await page.locator('[data-preview-status]:visible').first().textContent(), /곽향 고정/);
  await visit('games/hsr/index.html?view=party&category=break');
  await activate(page.locator('[data-view="character"]'));
  await page.reload();
  await activate(page.locator('[data-view="party"]'));
  assert.equal(await page.locator('[data-category="break"]').getAttribute('aria-pressed'), 'true');

  await visit('games/zzz/index.html?view=agents&q=클라렛&sort=name-asc');
  const atlasUrl = page.url();
  await activate(page.locator('[data-zzz-catalog-tab="bosses"]'));
  await page.waitForURL(address('games/zzz/bosses/index.html'));
  await page.waitForLoadState('load');
  await page.locator('[data-zzz-boss-search]').fill('전투 도감 변형');
  assert.equal(await page.locator('[data-zzz-boss-card]:visible').count(), 4);
  await page.locator('[data-zzz-boss-search]').fill('불 저항 없음');
  assert.equal(await page.locator('[data-zzz-boss-card]:visible').count(), 1);
  await activate(page.locator('[data-zzz-catalog-tab="agents"]'));
  await page.waitForURL(atlasUrl);
  assert.equal(await page.locator('[data-character-query]').inputValue(), '클라렛');

  await visit('games/zzz/agents/1581/index.html#recommended-teams');
  assert.equal(await current.count(), 1);
  assert.equal(await page.locator('[data-zzz-formation]').getAttribute('data-zzz-formation-count'), '22');
  assert.equal(await page.locator('[data-zzz-formation-groups] button').count(), 4);
  await activate(page.locator('[data-formation-focus="group:other-anomaly"]'));
  await activate(page.locator('[data-zzz-formation-open="first"]'));
  const promeia = page.getByRole('button', { name: '프로미아', exact: true });
  await activate(page.locator('[data-zzz-formation-controls] button').filter({ hasText: /^프로미아$/ }).first());
  const other = page.locator('[data-zzz-formation-open="second"]');
  await activate(other);
  const secondChoices = page.locator('#zzz-formation-choices-1 .zzz-formation-person-choice');
  assert.deepEqual((await secondChoices.allTextContents()).sort(), ['아리아', '버니스', '츠키시로 야나기', '비비안'].sort());
  assert.equal(await promeia.count(), 0);
  const selected = await current.getAttribute('data-zzz-team');
  assert.equal(new URL(page.url()).searchParams.get('formation'), selected);
  await page.reload();
  assert.equal(await current.getAttribute('data-zzz-team'), selected);
  const manual = page.locator('[data-zzz-formation-manual]');
  await activate(manual.locator('summary'));
  const slots = manual.locator('select');
  await slots.nth(0).selectOption({ index: 1 });
  assert.equal(await slots.nth(1).locator('option:disabled').getAttribute('value'), await slots.nth(0).inputValue());
  await slots.nth(1).selectOption({ index: 2 });
  assert.match(await manual.locator('[role="status"]').innerText(), /3이상 조건 충족/);
  assert.equal(await manual.locator('img:visible').evaluateAll(images => Promise.all(images.map(img => img.decode())).then(() => images.length)), 2);
  assert.equal(await current.getAttribute('data-zzz-team'), selected);
  await activate(manual.locator('summary'));
  await page.locator('#recommended-teams').evaluate(section => section.scrollIntoView({ block: 'start' }));
  await screenshot('remielle-' + page.viewportSize().width);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function main() {
  const home = process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')).href;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
  try {
    for (const [width, height, colorScheme] of [[390, 844, 'light'], [320, 568, 'dark'], [1280, 900, 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, hasTouch: width < 600, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await verify(page, home, width < 600, process.env.QA_SCREENSHOTS_DIR);
        assert.deepEqual(errors, []);
        console.log('PASS 검색 복귀 · 대체 편성 · 보스 변형 · 레미엘 추천/직접 편성', width, colorScheme);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
