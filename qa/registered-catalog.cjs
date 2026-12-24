const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { prepareCatalogFixture } = require('./fixtures/catalog/fixture.cjs');

async function verifyRegisteredCatalog(browser, { screenshots } = {}) {
  const fixture = prepareCatalogFixture();
  const address = relative => new URL(relative, pathToFileURL(fixture.root + path.sep)).href;
  const profilePath = id => `games/wuwa/characters/${id}/index.html`;
  const [testLead, teammate] = fixture.data.characters;
  const [defaultBuild, alternateBuild] = testLead.builds;
  const [firstTeam, scenario] = fixture.data.teams;
  const memberKey = `${scenario.id}:3:${teammate.id}`;
  const result = [];
  try {
    if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
    for (const width of [320, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 320 ? 568 : 900 },
        hasTouch: width === 320, offline: true, serviceWorkers: 'block',
      });
      const errors = [];
      await context.route(/^https?:\/\//i, route => route.abort());
      context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
      try {
        const page = await context.newPage();
        const press = target => width === 320 ? target.tap() : target.click();
        const fit = async (screen, document = page) => {
          const measure = await document.evaluate(() => ({ content: window.document.documentElement.scrollWidth, viewport: window.innerWidth }));
          assert.ok(measure.content <= measure.viewport + 1, `${width}px ${screen} 가로 넘침 ${JSON.stringify(measure)}`);
        };
        const open = async (link, url) => {
          await Promise.all([page.waitForURL(url), press(link)]);
        };
        const checkBuild = async (document, build) => {
          const equipment = document.locator('#equipment [data-build-panel]:visible');
          const stats = document.locator('#targets [data-build-panel]:visible');
          assert.equal(await equipment.count(), 1);
          assert.equal(await stats.count(), 1);
          assert.equal(await equipment.getAttribute('data-build-panel'), build.id);
          assert.equal(await stats.getAttribute('data-build-panel'), build.id);
          assert.equal(await equipment.locator('[data-registered-slot]').count(), build.slots.length);
          for (const slot of build.slots) {
            const item = equipment.locator(`[data-registered-slot="${slot.id}"]`);
            assert.equal(await item.locator('strong').innerText(), slot.mainStat);
            assert.equal(await item.locator('img').evaluate(async image => {
              image.loading = 'eager';
              await image.decode();
              return image.naturalWidth ? image.currentSrc : '';
            }), address(slot.image));
          }
          for (const row of build.targetStats) {
            const line = stats.getByRole('row').filter({ has: document.getByRole('rowheader', { name: row.name, exact: false }) });
            assert.equal(await line.count(), 1);
            for (const [key, label] of [['recommended', '권장'], ['final', '종결']]) {
              const cell = line.locator(`[data-tier="${label}"]`);
              if (!build.targetStats.some(stat => stat[key])) {
                assert.equal(await cell.count(), 0, `${build.id}/${label} 전체가 미확인이면 열 생략`);
                assert.equal(await stats.getByRole('columnheader', {name: label, exact: true}).count(), 0);
                continue;
              }
              assert.equal(await cell.count(), 1);
              const value = await cell.textContent();
              assert.ok(value.startsWith(row[key] || '—'), `${build.id}/${row.name}/${label}`);
            }
          }
        };
        const checkPartyWeapon = async (document, formation, weapon) => {
          const team = document.locator('[data-registered-team]:visible');
          assert.equal(await team.count(), 1);
          assert.equal(await team.getAttribute('data-registered-team'), formation.id);
          assert.equal(await team.getAttribute('data-formation-scope'), formation.scope);
          assert.deepEqual(await team.locator('[data-registered-member]').evaluateAll(nodes =>
            nodes.map(node => node.dataset.registeredMember)), formation.members.map(member => member.id));
          assert.equal(await team.locator('[data-formation-current]').getAttribute('data-registered-member'), testLead.id);
          assert.equal(await team.locator('[data-formation-current] a').count(), 0);
          if (formation.condition) assert.match(await team.innerText(), new RegExp(formation.condition));
          const currentWeapon = document.locator('#weapons [data-choice-panel]:visible');
          assert.equal(await currentWeapon.count(), 1);
          assert.ok((await currentWeapon.innerText()).includes(weapon.name));
          assert.equal(await document.locator('#weapons [data-choice-id][aria-pressed="true"]').getAttribute('data-choice-id'), weapon.id);
        };

        for (const id of ['genshin', 'nte']) {
          const { characters } = JSON.parse(fs.readFileSync(path.join(fixture.root, 'site/game-catalogs', id + '.json'), 'utf8'));
          if (!characters.every(item => item.releaseStatus === 'upcoming')) continue;
          await page.goto(address(`games/${id}/index.html?upcoming=0&sort=release-asc`));
          assert.equal(await page.locator('[data-view="character"]').innerText(), '출시 예정 캐릭터');
          assert.equal(await page.locator('[data-show-upcoming]').count(), 0);
          assert.equal(await page.locator('[data-character-filter-row]').count(), 3);
          const sort = page.locator('[data-character-sort]');
          const hasReleaseSort = new Set(characters.map(item => item.released)).size > 1;
          assert.equal(await sort.inputValue(), hasReleaseSort ? 'release-asc' : 'name-asc');
          const order = [...characters].sort((a, b) => (a.released || '미정').localeCompare(b.released || '미정', 'ko') ||
            a.name.localeCompare(b.name, 'ko'));
          const previewCards = page.locator('[data-registered-character]:visible');
          assert.deepEqual(await previewCards.locator('.character-name').allTextContents(), order.map(item => item.name));
          await sort.selectOption('name-desc');
          await page.locator('[data-character-query]').fill(order[0].name);
          await page.waitForURL(url => url.searchParams.get('q') === order[0].name && url.searchParams.get('sort') === 'name-desc');
          const filtered = page.url();
          await open(previewCards.first(), address(`games/${id}/characters/${order[0].id}/index.html`));
          const back = page.locator('[data-catalog-return]');
          assert.equal(await back.innerText(), '← 출시 예정 캐릭터');
          await open(back, filtered);
          await page.waitForFunction(key => document.activeElement?.dataset.registeredCharacter === key, order[0].id);
          assert.equal(await sort.inputValue(), 'name-desc');
          await fit('출시 예정 캐릭터 목록 복귀');
        }
        await page.goto(address('games/wuwa/index.html'));
        await fit('등록 허브');
        const panel = page.locator('#catalog-character');
        const cards = panel.locator('[data-registered-character]:visible');
        const query = panel.locator('[data-character-query]');
        assert.equal(await cards.count(), 3);
        for (const [key, choice] of [['element', testLead.element], ['path', testLead.path], ['rarity', testLead.rarity]]) {
          const chip = panel.locator(`[data-character-${key}="${choice}"]`);
          assert.ok(await chip.isVisible());
          await press(chip);
          assert.equal(await chip.getAttribute('aria-pressed'), 'true');
        }
        await panel.locator('[data-character-sort]').selectOption('name-asc');
        await query.fill('ㄴㅊㅂㅈ');
        assert.equal(await cards.count(), 1);
        assert.equal(await cards.first().getAttribute('data-registered-character'), testLead.id);
        const hubURL = page.url();
        await open(cards.first(), address(profilePath(testLead.id)));

        assert.equal(await page.locator('h1').innerText(), testLead.name);
        await fit('기본 프로필');
        await checkBuild(page, defaultBuild);
        await checkPartyWeapon(page, firstTeam, testLead.weapons[0]);
        await press(page.locator(`#equipment [data-build-choice="${alternateBuild.id}"]`));
        await checkBuild(page, alternateBuild);
        await press(page.locator(`#targets [data-build-choice="${defaultBuild.id}"]`));
        await checkBuild(page, defaultBuild);
        await press(page.locator(`#targets [data-build-choice="${alternateBuild.id}"]`));
        const alternateWeapon = testLead.weapons[1];
        await press(page.locator(`#weapons [data-choice-id="${alternateWeapon.id}"]`));
        const tactic = page.locator('#parties .guide-selector select:visible');
        await tactic.selectOption('조건부 편성');
        assert.equal(await page.locator('#parties [data-choice-id][aria-pressed="true"]').getAttribute('data-choice-id'), scenario.id);
        await press(page.locator('.profile-nav [href="#parties"]'));
        await fitsSelection(page);
        await fit('선택 편성');

        const share = page.url();
        const url = new URL(share);
        for (const [key, value] of [['build', alternateBuild.id], ['weapon', alternateWeapon.id], ['formation', scenario.id]]) {
          assert.equal(url.searchParams.get(key), value);
        }
        assert.equal(url.hash, '#parties');
        const shared = await context.newPage();
        try {
          await shared.goto(share);
          await fitsSelection(shared);
          await shared.reload();
          await fitsSelection(shared);
          await fit('공유 주소 새로고침', shared);
        } finally {
          await shared.close();
        }
        await page.bringToFront();

        const memberLink = page.locator(`[data-party-member="${memberKey}"]`);
        await memberLink.scrollIntoViewIfNeeded();
        const before = await memberLink.boundingBox();
        assert.ok(before);
        await open(memberLink, address(profilePath(teammate.id) + `?formation=${scenario.id}`));
        await fit('동료 프로필');
        assert.equal(await page.locator('h1').innerText(), teammate.name);
        assert.equal(await page.locator('[data-registered-team]:visible').getAttribute('data-registered-team'), scenario.id);
        assert.equal(await page.locator('[data-registered-team]:visible [data-formation-current]').getAttribute('data-registered-member'), teammate.id);
        const back = page.locator('[data-catalog-return]');
        await page.waitForFunction(() => document.querySelector('[data-catalog-return]')?.textContent.includes('편성으로 돌아가기'));
        await open(back, share);
        await page.waitForFunction(key => document.activeElement?.dataset.partyMember === key, memberKey);
        await fitsSelection(page);
        const after = await memberLink.boundingBox();
        assert.ok(after && Math.abs(after.y - before.y) <= 8, '같은 편성 링크의 화면 위치를 복원한다');
        if (screenshots) await page.screenshot({ path: path.join(screenshots, `registered-catalog-${width}.png`) });
        await open(back, hubURL);
        await page.waitForFunction(id => document.activeElement?.dataset.registeredCharacter === id, testLead.id);
        assert.equal(await query.inputValue(), 'ㄴㅊㅂㅈ');
        assert.equal(await panel.locator('[data-character-sort]').inputValue(), 'name-asc');
        assert.equal(await panel.locator('[aria-pressed="true"][data-character-rarity]').getAttribute('data-character-rarity'), testLead.rarity);
        await fit('목록 복귀');

        await page.goto(address('search/index.html'));
        const search = page.locator('[data-query]');
        await page.locator('[data-game-filter]').selectOption('hsr');
        for (const [term, name] of [['은랑lv999', '은랑 LV.999'], ['개척자 환락', '개척자(환락)'],
          ['dr레이시오', 'Dr. 레이시오'], ['토파즈복순이', '토파즈&복순이']]) {
          await search.fill(term);
          const results = page.locator('[data-entry]:visible');
          assert.equal(await results.first().getAttribute('data-search-name'), name);
          assert.equal(await page.locator(`[data-entry][data-search-name="${name}"]:visible`).count(), 1);
        }
        await page.locator('[data-game-filter]').selectOption('wuwa');
        await search.fill(alternateWeapon.name);
        const hit = page.locator(`[data-entry][data-search-name="${testLead.name}"]:visible`);
        assert.equal(await hit.count(), 1);
        const searchURL = page.url();
        await fit('통합 검색');
        const equipment = page.locator('.gear-hit').filter({hasText:alternateWeapon.name}).first();
        assert.ok(await equipment.isVisible());
        assert.match(await equipment.locator('a').getAttribute('href'), /wuwa-equipment\/index\.html\?equipment=/);
        assert.match(await hit.innerText(), /세팅 열기/);
        await open(hit, address(profilePath(testLead.id) + `?weapon=${alternateWeapon.id}#weapons`));
        assert.equal(await page.locator('#weapons [data-choice-id][aria-pressed="true"]').getAttribute('data-choice-id'), alternateWeapon.id);
        await page.waitForFunction(() => document.querySelector('[data-catalog-return]')?.textContent === '← 검색 결과');
        await open(back, searchURL);
        assert.equal(await search.inputValue(), alternateWeapon.name);
        assert.equal(await page.locator('[data-game-filter]').inputValue(), 'wuwa');
        await page.waitForFunction(name => document.activeElement?.dataset.searchName === name, testLead.name);
        await search.fill(testLead.name);
        assert.equal(await hit.evaluate(entry => entry.href), address(profilePath(testLead.id)));
        assert.deepEqual(errors, []);
        result.push(width);

        async function fitsSelection(document) {
          await checkBuild(document, alternateBuild);
          await checkPartyWeapon(document, scenario, alternateWeapon);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    fixture.cleanup();
  }
  return result;
}

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try {
      await require('./guide-tools.cjs').verifyGuideTools(browser, { screenshots: process.env.QA_SCREENSHOTS_DIR });
      const { verifyRosters } = require('./catalog-rosters.cjs');
      await verifyRosters(browser, { screenshots: process.env.QA_SCREENSHOTS_DIR });
      await require('./game-extras.cjs').verifyGameExtras(browser);
      await require('./personal-tools.cjs').verifyPersonal(browser);
      const widths = await verifyRegisteredCatalog(browser, { screenshots: process.env.QA_SCREENSHOTS_DIR });
      console.log(`PASS 등록형 가상 도감 · 필터/초성, 두 장비·스탯 세팅, 편성/무기 공유, 동료·목록 복귀, 통합 검색 · ${widths.join('/')}px 오프라인`);
    } finally {
      await browser.close();
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { verifyRegisteredCatalog };
