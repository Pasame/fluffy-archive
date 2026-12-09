const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { codes, checkedAt } = require('../site/redeem-codes.json');
const games = Object.keys(require('../site/game-images.json'));

// Set the clock to the dataset's verification date so past broadcast codes remain testable.
const now = Date.parse(checkedAt + 'T12:00:00+09:00');
function active(code) {
  if (!code.validThrough) return true;
  const end = code.validThrough.length === 10 ? Date.parse(code.validThrough + 'T15:00:00Z') : Date.parse(code.validThrough) + 1000;
  return now < end;
}

async function verifyRedeemGames(page, home) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto(new URL('#redeem-codes', home).href);
  const panel = page.locator('#redeem-codes');
  await panel.locator('[data-code-filter]').first().waitFor();
  assert.equal(await panel.evaluate(node => node.open), true);
  const calendarFilter = await page.locator('[data-calendar-game]').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-pressed')));
  for (const game of ['all', ...games, 'all']) {
    const button = panel.locator(`[data-code-filter="${game}"]`);
    await button.press('Enter');
    assert.equal(await panel.locator('[data-code-filter][aria-pressed="true"]').count(), 1);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    if (game !== 'all') {
      assert.ok(await button.locator('img').evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    }
    const expected = codes.filter(c => active(c) && (game === 'all' || c.game === game)).map(c => c.code);
    assert.deepEqual(await panel.locator('li:visible code').allTextContents(), expected, game);
    assert.equal(await panel.locator('summary small').innerText(), expected.length + '개');
    assert.equal(await panel.locator('[data-empty]').isVisible(), expected.length === 0);
    assert.ok(await button.evaluate(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().right <= innerWidth + 1));
  }
  assert.deepEqual(await page.locator('[data-calendar-game]').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-pressed'))), calendarFilter);
  const selected = codes.find(active)?.game;
  if (!selected) return;
  const choose = panel.locator(`[data-code-filter="${selected}"]`);
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await choose.tap();
  else await choose.click();
  await panel.locator('summary').press('Space');
  await panel.locator('summary').press('Space');
  assert.equal(await choose.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: () => new Promise(resolve => { window.finishRedeemCopy = resolve; }) },
  }));
  await panel.locator('li:visible button').first().press('Enter');
  await panel.locator('[data-code-filter="all"]').press('Space');
  await page.evaluate(() => window.finishRedeemCopy());
  assert.equal(await panel.getByRole('status').textContent(), '');
  await choose.press('Enter');
  // Expire just this game's records, with keyboard focus on the disappearing row.
  await panel.locator('li:visible button').first().focus();
  await panel.locator(`li[data-game="${selected}"]`).evaluateAll(rows => {
    rows.forEach(row => { row.dataset.end = '1'; });
    window.dispatchEvent(new Event('pageshow'));
  });
  assert.equal(await panel.locator('li:visible').count(), 0);
  assert.ok((await panel.locator('[data-empty]').innerText()).includes(await choose.innerText()));
  assert.ok(await choose.evaluate(b => b === document.activeElement));
  await panel.locator('[data-code-filter="all"]').press('Enter');
  assert.equal(await panel.locator('li:visible').count(), codes.filter(c => c.game !== selected && active(c)).length);
}

module.exports = { verifyRedeemGames };
if (require.main === module) {
  (async () => {
    const home = process.argv[2] || pathToFileURL(path.join(__dirname, '../index.html')).href;
    const browser = await require('playwright').chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH || undefined });
    try {
      for (const width of [320, 390, 1280]) {
        for (const colorScheme of ['light', 'dark']) {
          const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : 844 },
            colorScheme, offline: home.startsWith('file:'), hasTouch: width < 768 });
          try {
            const page = await context.newPage();
            await verifyRedeemGames(page, home);
            console.log(`PASS ${width}px ${colorScheme}: five game filters, expiry, keyboard, and copy`);
          } finally { await context.close(); }
        }
      }
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
