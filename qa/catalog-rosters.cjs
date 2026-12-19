const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const samples = [
  ['genshin', 'furina', 'ㅍㄹㄴ'],
  ['wuwa', 'shorekeeper', 'ㅍㅅㅇ'],
  ['nte', 'zero', '감정사'],
];

async function verifyRosters(browser, { screenshots, origin = pathToFileURL(path.resolve(__dirname, '..') + path.sep) } = {}) {
  const url = route => new URL(route, origin).href;
  const offline = url('.').startsWith('file:');
  if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
  for (const [width, colorScheme] of [[320, 'dark'], [390, 'light'], [1280, 'light'], [1280, 'dark']]) {
    const page = await browser.newPage({
      offline, serviceWorkers: 'block', hasTouch: width < 600, colorScheme,
      viewport: { width, height: width === 320 ? 568 : width === 390 ? 844 : 900 },
    });
    page.setDefaultTimeout(offline ? 8500 : 35000);
    if (!offline) page.setDefaultNavigationTimeout(90000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => {
      if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    const interact = async target => {
      if (width < 600) await target.tap();
      else { await target.focus(); await target.press('Enter'); }
    };
    const check = async (label, section) => {
      const result = await page.evaluate(async selector => {
        const root = document.querySelector(selector);
        const images = Array.from(root.querySelectorAll('img')).filter(img => img.getClientRects().length);
        for (const img of images) img.loading = 'eager';
        await Promise.allSettled(images.map(img => img.decode()));
        return {
          broken: images.filter(img => !img.naturalWidth).map(img => img.src),
          overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          clipped: [...root.querySelectorAll('button, th, td, .character-name, strong')].filter(node =>
            node.clientWidth && node.scrollWidth > node.clientWidth + 2).map(node => node.textContent.trim().slice(0, 48)),
        };
      }, section);
      assert.deepEqual(result, { broken: [], overflow: 0, clipped: [] }, `${width}px ${label} ${JSON.stringify(result)}`);
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `${label}-${width}-${colorScheme}.png`), animations: 'disabled' });
    };
    try {
      for (const [game, id, term] of samples) {
        const { characters, teams } = require(`../site/game-catalogs/${game}.json`);
        const lead = characters.find(character => character.id === id);
        const profile = key => url(`games/${game}/characters/${key}/index.html`);
        const selectedTeams = teams.filter(team => team.members.some(member => member.id === id));
        const team = selectedTeams.at(-1);
        const other = team.members.find(member => member.id !== id);
        await page.goto(url(`games/${game}/index.html`));
        const list = page.locator('[data-registered-character]:visible');
        assert.equal(await list.count(), characters.length);
        await check(game + '-list', '#catalog-character');
        const hasUpcoming = characters.some(row => row.releaseStatus === 'upcoming');
        const previews = page.locator('[data-show-upcoming]');
        assert.equal(await previews.count(), Number(hasUpcoming), game);
        if (hasUpcoming) await previews.uncheck();
        assert.equal(await list.count(), characters.filter(row => row.releaseStatus !== 'upcoming').length);
        for (const facet of ['element', 'path', 'rarity']) {
          await interact(page.locator(`[data-character-${facet}="${lead[facet]}"]`));
        }
        const search = page.locator('[data-character-query]');
        await search.fill(term);
        const card = page.locator(`[data-registered-character="${id}"]:visible`);
        await card.waitFor();
        const hub = page.url();
        await interact(card);
        await page.waitForURL(profile(id));
        assert.equal(await page.locator('h1').innerText(), lead.name);
        await check(game + '-guide', '.registered-character-guide');
        const alternate = lead.weapons[1];
        await interact(page.locator(`#weapons [data-choice-id="${alternate.id}"]`));
        assert.ok((await page.locator('#weapons [data-choice-panel]:visible').innerText()).includes(alternate.name));
        const build = lead.builds.at(-1);
        if (lead.builds.length > 1) {
          await interact(page.locator(`#equipment [data-build-choice="${build.id}"]`));
          assert.ok(await page.locator(`#build-target-${build.id}`).isVisible());
        }
        assert.equal(await page.locator('[data-registered-slot]:visible').count(), build.slots.length);
        await page.locator('#equipment').scrollIntoViewIfNeeded();
        await check(game + '-equipment', '#equipment');
        const target = page.locator(`#parties [data-choice-id="${team.id}"]`);
        if (selectedTeams.length > 4) {
          const controls = page.locator('#parties .guide-selector');
          const panel = page.locator(`[data-registered-team="${team.id}"]`);
          const strategy = controls.locator('select').first();
          if (await strategy.isVisible()) await strategy.selectOption(await panel.getAttribute('data-team-strategy'));
          const dealer = await panel.locator('[data-registered-member] strong').first().innerText();
          const leadButton = controls.getByRole('button', { name: dealer, exact: true });
          if (await leadButton.isVisible()) await interact(leadButton);
        }
        if (await target.isVisible()) await interact(target);
        assert.equal(await target.getAttribute('aria-pressed'), 'true');
        const chosen = page.locator(`[data-registered-team="${team.id}"]:visible`);
        assert.equal(await chosen.locator('[data-formation-current]').getAttribute('data-registered-member'), id);
        await chosen.scrollIntoViewIfNeeded();
        await check(game + '-team', '#parties');
        const shared = page.url();
        assert.equal(new URL(shared).searchParams.get('formation'), team.id);
        await interact(chosen.locator(`[data-registered-member="${other.id}"] a`));
        await page.waitForURL(profile(other.id) + '?formation=' + team.id);
        assert.equal(await chosen.locator('[data-formation-current]').getAttribute('data-registered-member'), other.id);
        await page.goBack();
        await page.waitForURL(shared);
        await chosen.waitFor();
        await interact(page.locator('[data-catalog-return]'));
        await page.waitForURL(hub);
        await page.waitForFunction(key => document.activeElement?.dataset.registeredCharacter === key, id);
        assert.equal(await search.inputValue(), term);
        if (hasUpcoming) assert.equal(await previews.isChecked(), false);
        else assert.equal(await previews.count(), 0);
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
    console.log(`PASS 세 게임 · 출시와 예고, 교차 필터·검색, 장비, 동료와 편성, 복귀 초점 · ${width}px ${colorScheme}`);
  }
}

module.exports = { verifyRosters };

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try {
      const origin = process.argv[2] ? new URL('./', process.argv[2]) : undefined;
      await verifyRosters(browser, { origin, screenshots: process.env.QA_SCREENSHOTS_DIR });
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
