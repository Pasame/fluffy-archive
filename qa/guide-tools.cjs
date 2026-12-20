const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = pathToFileURL(path.join(__dirname, '../')).href;
const checkWidths = [[320, 568, 'dark'], [390, 844, 'light'], [1280, 900, 'dark'], [1280, 900, 'light']];

async function verifyGuideTools(browser, { base = root, screenshots } = {}) {
  const publicSite = !base.startsWith('file:');
  for (const [width, height, colorScheme] of checkWidths) {
    const context = await browser.newContext({
      viewport: { width, height }, colorScheme, offline: !publicSite, hasTouch: width < 768,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(publicSite ? 30000 : 9000);
    const problems = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('response', res => {
      if (res.status() >= 400 && res.url().startsWith(base)) problems.push(res.status() + ' ' + res.url());
    });
    const visit = href => page.goto(new URL(href, base).href, { waitUntil: 'load' });
    const activate = button => width < 768 ? button.tap() : button.press('Enter');
    async function check(name) {
      const overflow = await page.evaluate(() => {
        const errors = [];
        if (document.documentElement.scrollWidth > innerWidth) {
          const outside = [...document.querySelectorAll('main *')].filter(n => {
            const box = n.getBoundingClientRect();
            return box.width && box.right > innerWidth + 1 && !n.closest('.scroll,.table-scroll,.target-scroll');
          });
          errors.push(['page',document.documentElement.scrollWidth,outside.slice(0,8).map(e=>[e.tagName,e.className,e.clientWidth,Math.round(e.getBoundingClientRect().right)])]);
        }
        const q = '.stat-actions button, .stat-personal label, .stat-personal output, .draw-controls button, .lane-result, .draw-needed, .registered-catalog .catalog-nav';
        for (const node of document.querySelectorAll(q)) {
          const rect = node.getBoundingClientRect();
          if (!rect.width) continue;
          if (rect.x < -1 || rect.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1) {
            errors.push([node.className, rect.x, rect.right, node.scrollWidth, node.clientWidth]);
          }
        }
        return errors;
      });
      assert.deepEqual(overflow, [], name + ' ' + width + 'px ' + JSON.stringify(overflow));
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `${name}-${width}-${colorScheme}.png`) });
    }
    try {
      await visit('games/silverpalace/index.html');
      const tiles = page.locator('[data-registered-character]');
      assert.ok(await tiles.count() >= 22);
      const preview = tiles.and(page.locator('[data-upcoming]'));
      if (await preview.count()) {
        const first = await preview.first().getAttribute('data-registered-character');
        const current = tiles.and(page.locator(':not([data-upcoming])'));
        const latest = await current.first().getAttribute('data-registered-character');
        assert.equal(await tiles.first().getAttribute('data-registered-character'), first);
        if (await current.first().getAttribute('data-release-date') === '2026-12-14') assert.equal(latest, 'cinderella');
        await page.locator('[data-character-sort]').selectOption('name-asc');
        await page.locator('[data-character-sort]').selectOption('release-desc');
        assert.equal(await tiles.first().getAttribute('data-registered-character'), first);
        await page.locator('[data-show-upcoming]').uncheck();
        assert.equal(await page.locator('[data-registered-character]:visible').first().getAttribute('data-registered-character'), latest);
        await page.locator('[data-show-upcoming]').check();
      }
      await check('silver-catalog');
      const search = page.locator('#silverpalace-character-query');
      await search.fill('ㅅㄷㄹㄹ');
      const visible = page.locator('[data-registered-character]:visible');
      assert.equal(await visible.count(), 1);
      assert.equal(await visible.getAttribute('data-registered-character'), 'cinderella');
      await activate(visible);
      await page.waitForURL('**/silverpalace/characters/cinderella/**');
      assert.match(await page.locator('.element-tip').innerText(), /연소 공명/);
      assert.equal(await page.locator('.stat-compare').count(), 0);
      assert.match(await page.locator('#weapons .weapon-panel:visible').innerText(), /돌 속의 흐르는 불 수수께끼/);
      await check('silver-detail');
      await activate(page.locator('[data-choice-id="burned-to-cinders"]'));
      assert.match(await page.locator('#weapons .weapon-panel:visible').innerText(), /잿더미 신데렐라 수수께끼/);
      await activate(page.locator('[data-build-choice="queens-divine-right"]'));
      const gear = page.locator('#equipment [data-build-panel]:visible');
      assert.equal(await gear.locator('[data-registered-slot] img').count(), 4);
      assert.match(await gear.innerText(), /치명타 확률 50% 초과/);
      assert.ok(await page.locator('#epiphany-cinderella').isVisible());
      assert.equal(await page.locator('#upgrades .eidolon-number').count(), 6);
      assert.equal(await page.locator('#operations .skill-priority img').count(), 4);
      await check('silver-loadout');
      await activate(page.locator('[data-catalog-return]'));
      await page.waitForURL(url => url.pathname.endsWith('silverpalace/index.html'));
      await page.waitForFunction(() => document.activeElement?.dataset.registeredCharacter === 'cinderella');
      assert.equal(await search.inputValue(), 'ㅅㄷㄹㄹ');
      await activate(page.locator('[data-view=tool]'));
      const hub = page.url();
      await activate(page.locator('[data-hub-tool="silverpalace-equipment"]'));
      await page.waitForURL('**/tools/silverpalace-equipment/**');
      await page.locator('[data-equipment-query]').fill('신데렐라');
      await activate(page.locator('[data-equipment-item="epiphany-cinderella"]'));
      await activate(page.locator('[data-equipment-character="cinderella"] .equipment-character'));
      await page.waitForURL(url => url.hash === '#epiphany-cinderella');
      assert.ok(await page.locator('#epiphany-cinderella:target').isVisible());
      await page.goto(hub);
      await activate(page.locator('#catalog-tool a[href*="gacha/index.html?game=silverpalace"]'));
      await page.waitForURL('**/tools/gacha/**');
      const tool = page.locator('[data-draw-planner]');
      const total = tool.locator('[data-shortfall]');
      const field = id => tool.locator('#draw-' + id);
      const goal = name => tool.locator('[data-draw-goal="' + name + '"]');
      assert.equal(await total.innerText(), '28,800개');
      await field('character-count').fill('91');
      await field('character-tickets').fill('15');
      await field('motive-count').fill('74');
      await field('motive-tickets').fill('1');
      await field('crystals').fill('300');
      assert.equal(await total.innerText(), '500개');
      await check('silver-calculator');
      await field('motive-count').fill('80');
      assert.equal(await total.innerText(), '—');
      assert.equal(await field('motive-count').getAttribute('aria-invalid'), 'true');
      await activate(goal('character'));
      assert.ok(await field('motive-count').isDisabled());
      assert.equal(await total.innerText(), '300개');
      assert.match(await tool.locator('[data-total-label]').innerText(), /남는/);
      await activate(goal('motive'));
      assert.equal(await total.innerText(), '—');
      await field('motive-count').fill('79');
      await field('crystals').fill('');
      assert.equal(await total.innerText(), '—');
      await field('crystals').fill('1,000');
      assert.equal(await total.innerText(), '1,000개');
      await activate(tool.locator('button[type=reset]'));
      assert.equal(await goal('both').getAttribute('aria-pressed'), 'true');
      assert.equal(await field('crystals').inputValue(), '0');
      assert.equal(await total.innerText(), '28,800개', 'reset re-reads restored defaults');
      assert.equal(await tool.locator('[aria-invalid=true]').count(), 0);

      const toggle = page.locator('.stat-compare:visible > summary').first();
      const actions = page.locator('.stat-actions:visible').first();
      const input = page.locator('.stat-personal input:visible').first();
      const result = page.locator('.stat-personal output:visible').first();
      const open = async () => { await activate(toggle); await input.waitFor(); };
      await visit('guides/hsr-trailblazer-remembrance/index.html?build=trailblazer-remembrance-general#targets');
      await open();
      await input.fill('133.4');
      assert.equal(await result.innerText(), '0.6 낮음');
      await check('hsr-stat-compare');
      await activate(actions.getByText('종결', { exact: true }));
      assert.equal(await input.inputValue(), '');
      await input.fill('134');
      assert.equal(await result.innerText(), '같음');
      await activate(actions.getByText('권장', { exact: true }));
      assert.equal(await input.inputValue(), '133.4');
      await activate(actions.getByText('입력 지우기'));
      assert.equal(await input.inputValue(), '');
      await activate(toggle);
      await input.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('table:visible.stat-tier-table [data-tier][hidden]').count(), 0);

      await visit('guides/hsr-pearl/index.html?build=eagle-rotation#targets');
      await activate(toggle);
      const optionCell = page.locator('#build-eagle-rotation-stat-row-1 .stat-personal');
      const goals = optionCell.locator('select');
      await goals.waitFor();
      assert.deepEqual(await goals.locator('option').allTextContents(), ['목표 선택', '154', '162', '187']);
      assert.ok(await optionCell.locator('input').isDisabled());
      await goals.selectOption({ label: '162' });
      await optionCell.locator('input').fill('155');
      assert.equal(await optionCell.locator('output').innerText(), '7 낮음');
      await goals.selectOption({ label: '154' });
      assert.equal(await optionCell.locator('output').innerText(), '1 높음');
      await check('hsr-alternative-targets');
      await activate(actions.getByText('입력 지우기'));
      assert.equal(await goals.inputValue(), '');
      assert.ok(await optionCell.locator('input').isHidden());
      assert.equal(await optionCell.locator('output').textContent(), '');

      await visit('games/zzz/agents/1041/index.html?disc=default#setup');
      await open();
      await input.fill('2,935');
      assert.equal(await result.innerText(), '1 낮음');
      const footnote = await page.locator('td[data-tier=권장]:visible .stat-note-link').first().getAttribute('id');
      await activate(actions.getByText('종결', { exact: true }));
      await input.fill('2900');
      assert.equal(await result.innerText(), '범위 안');
      await check('zzz-stat-compare');
      await page.evaluate(ref => { location.hash = ref; }, footnote);
      await page.locator('#' + footnote).waitFor({ state: 'visible' });
      await input.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.stat-tooltip:visible').count(), 0, '각주 복귀 때 다음 버튼을 가리지 않음');
      await open();
      assert.equal(await input.inputValue(), '2900');
      await activate(page.locator('[data-profile-stat-option=burn]:visible').first());
      await input.waitFor({ state: 'hidden' });
      await open();
      assert.equal(await input.inputValue(), '');
      await activate(page.locator('[data-profile-stat-option=default]:visible').first());
      assert.equal(await input.inputValue(), '2900');
      await visit('games/zzz/agents/1651/index.html');
      assert.equal(await page.locator('.stat-compare').count(), 0);

      for (const [game, id, entered, expected] of [
        ['genshin', 'mualani', '43,000', '1,000 낮음'],
        ['wuwa', 'shorekeeper', '229.5%', '0.5%p 낮음'],
        ['nte', 'zero', '21,000', '조건 충족'],
      ]) {
        await visit('games/' + game + '/characters/' + id + '/index.html#targets');
        await open();
        await input.fill('-1');
        assert.equal(await result.innerText(), '숫자 확인');
        await input.fill(entered);
        assert.equal(await result.innerText(), expected, game);
        if (game === 'nte') assert.equal(await actions.locator('[aria-pressed]').count(), 1);
        await check(game + '-stat-compare');
      }
      assert.deepEqual(problems, []);
      console.log(`PASS ${width}px ${colorScheme} · 실팰 정렬·동기·장비·역검색·복귀·개막 계산, 5게임 스탯 비교·세팅·각주`);
    } finally { await context.close(); }
  }
}

if (require.main === module) {
  (async () => {
    const browser = await require('playwright').chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try { await verifyGuideTools(browser, { base: process.argv[2], screenshots: process.env.QA_SCREENSHOTS_DIR }); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { verifyGuideTools };
