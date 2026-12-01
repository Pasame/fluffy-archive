const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const gameImages = require('../site/game-images.json');
const { rotations } = require('../site/zzz-boss-teams.json');
const roster = require('../site/zzz-agents.json');
const { loadAgentProfiles } = require('../site/zzz-agent-profile-data.cjs');
const { loadCatalogAssets } = require('../site/zzz-catalog-icons.cjs');

async function loadImages(images) {
  return images.evaluateAll(async nodes => {
    await Promise.all(nodes.map(async img => {
      img.loading = 'eager';
      await img.decode();
      if (!img.naturalWidth) throw Error(img.src);
    }));
    return nodes.map(img => img.src);
  });
}

async function verifyEquipment(page, address, activate, profiles) {
  const choices = [...profiles].find(([, profile]) => profile.weaponOptions?.length >= 2 && profile.discBuilds?.length >= 2);
  if (!choices) return false;
  const [id, profile] = choices;
  await page.goto(address('games/zzz/agents/' + id + '/index.html'));
  for (const [group, options] of [['w-engine', profile.weaponOptions], ['disc', profile.discBuilds]]) {
    const section = page.locator('[data-profile-choice="' + group + '"]');
    for (const option of options.slice(0, 2)) {
      const button = section.locator('[data-profile-option="' + option.id + '"]');
      assert.ok((await button.innerText()).includes(option.name));
      await activate(button);
      const selected = section.locator('[data-profile-panel]:visible');
      assert.equal(await selected.getAttribute('data-profile-panel'), option.id);
      assert.ok((await selected.innerText()).includes(option.reason));
      if (option.image) assert.deepEqual(await loadImages(button.locator('img')), [address(option.image)]);
      if (group === 'disc') {
        assert.equal(await selected.locator('[data-disc-slot]').count(), 6);
        for (const slot of option.slots) {
          const item = selected.locator('[data-disc-slot="' + slot.slot + '"]');
          if (slot.image) assert.deepEqual(await loadImages(item.locator('img')), [address(slot.image)]);
          assert.ok((await item.innerText()).includes(slot.mainStat));
          for (const stat of slot.substats) assert.ok((await item.innerText()).includes(stat));
        }
      }
    }
  }
  // Follow the shareable address in a fresh document, including when the site is opened as a local file.
  const url = new URL(page.url());
  if (url.protocol !== 'file:') {
    assert.equal(url.searchParams.get('disc'), profile.discBuilds[1].id);
    assert.equal(url.searchParams.get('w-engine'), profile.weaponOptions[1].id);
  }
  url.searchParams.set('disc', profile.discBuilds[1].id);
  url.searchParams.set('w-engine', profile.weaponOptions[1].id);
  await page.goto(url.href);
  for (const group of ['w-engine', 'disc']) {
    assert.equal(await page.locator('[data-profile-choice="' + group + '"] [aria-pressed="true"]').getAttribute('data-profile-option'),
      url.searchParams.get(group));
  }
  if (profile.cinema?.length) {
    const cinema = page.locator('#mindscape .zzz-profile-cinema');
    assert.equal(await cinema.getAttribute('open'), null);
    await activate(cinema.locator(':scope > summary'));
    for (const level of profile.cinema) assert.ok((await cinema.locator('[data-mindscape="' + level.level + '"]').innerText()).includes(level.effect));
  }
  return true;
}

async function verifyGameAtlas(browser, home) {
  const address = route => new URL(route, home).href;
  const offline = new URL(home).protocol === 'file:';
  const profiles = loadAgentProfiles({ root: path.resolve(__dirname, '..'), roster });
  const artwork = loadCatalogAssets(path.resolve(__dirname, '..'));
  const report = [];
  for (const width of [320, 390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const height = width === 320 ? 568 : width === 390 ? 844 : 900;
      const context = await browser.newContext({
        viewport: { width, height }, colorScheme, hasTouch: width < 768,
        offline, reducedMotion: 'reduce', serviceWorkers: 'block',
      });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('response', response => {
          if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
        });
        page.on('requestfailed', request => {
          if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        const activate = target => width < 768 ? target.tap() : target.press('Enter');
        const fits = async label => assert.ok(await page.evaluate(() =>
          document.documentElement.scrollWidth <= innerWidth), label + ' 가로 넘침');
        const screenshot = async name => {
          if (process.env.QA_SCREENSHOTS_DIR) {
            await page.screenshot({ path: path.join(process.env.QA_SCREENSHOTS_DIR, name + '-' + width + '-' + colorScheme + '.png') });
          }
        };

        await page.goto(home);
        const gameNames = await page.locator('.game-card').evaluateAll(links =>
          Object.fromEntries(links.map(link => [link.href, link.querySelector('strong').textContent])));
        for (const [game, art] of Object.entries(gameImages)) {
          await page.goto(address('games/' + game + '/index.html'));
          const icon = page.locator('.game-title img.game-symbol');
          assert.deepEqual(await loadImages(icon), [address(art.local)]);
          assert.equal(await page.locator('.game-title h1').innerText(), gameNames[page.url()]);
          await fits(game);
          if (game === 'hsr') {
            const firstCharacter = page.locator('[data-character]').first();
            await loadImages(firstCharacter.locator(':scope > img'));
            if (width < 768) {
              const name = await firstCharacter.locator(':scope > span').first().boundingBox();
              assert.ok(name.y >= 0 && name.y + name.height <= height, '스타레일 첫 화면의 이름');
            }
            await screenshot('star-rail');
          }
        }
        await page.goto(address('search/index.html'));
        const cards = page.locator('a[data-entry]');
        assert.equal(await cards.locator('img').evaluateAll(imgs => new Set(imgs.map(img => img.closest('[data-entry]'))).size), await cards.count());
        if (width === 320 && colorScheme === 'light') await loadImages(cards.locator('img'));
        await page.locator('[data-game-filter]').selectOption('hsr');
        await page.locator('[data-query]').fill('엘렌 조');
        const preview = page.locator('a[data-entry]:visible').filter({ hasText: '엘렌 조 출시 예고' });
        assert.equal(await preview.count(), 1);
        const [portrait] = await loadImages(preview.locator('img'));
        await activate(preview);
        const heading = page.locator('.profile-preview');
        assert.match(await heading.innerText(), /4\.8 미출시/);
        assert.deepEqual(await loadImages(heading.locator('.profile-portrait')), [portrait]);
        assert.equal((await loadImages(heading.locator('.character-classification img'))).length, 2);
        await fits('스타레일 출시 예고');

        await page.goto(address('games/zzz/index.html'));
        const first = page.locator('[data-agent]').first();
        const bounds = await first.locator('.zzz-agent-name').boundingBox();
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, '첫 화면의 캐릭터 이름');
        const iconTops = await first.locator('[data-zzz-icon-value]').evaluateAll(nodes =>
          nodes.map(node => Math.round(node.getBoundingClientRect().top)));
        assert.equal(iconTops.length, 3);
        assert.equal(new Set(iconTops).size, 1, '등급·속성·특성 한 줄');
        assert.ok(await page.locator('[data-agent] .zzz-agent-name').evaluateAll(names => names.every(name => {
          const box = name.getBoundingClientRect();
          const card = name.closest('a').getBoundingClientRect();
          return box.left >= card.left && box.right <= card.right && name.scrollHeight <= name.clientHeight + 1;
        })), '긴 에이전트 이름의 줄바꿈');
        if (artwork.ranks && width === 320 && colorScheme === 'light') {
          const icons = page.locator('[data-agent] .zzz-meta-icons img');
          assert.equal((await loadImages(icons)).length, roster.agents.length * 3);
          assert.equal((await loadImages(page.locator('.zzz-filters button img'))).length, await page.locator('.zzz-filters button').count());
        }
        await screenshot('agent-list');
        await page.locator('[data-character-query]').fill('ㅋㄹㄹ');
        await page.locator('[data-character-sort]').selectOption('name-asc');
        const catalogUrl = page.url();
        const tile = page.locator('[data-agent="1611"]');
        await activate(tile);
        await page.locator('[data-zzz-agent-profile="1611"]').waitFor();
        const group = page.locator('#recommended-teams [data-zzz-team="claret-sharp"]').first();
        const members = await group.locator('[data-zzz-team-primary]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeamPrimary));
        assert.equal(members.length, 3);
        const bossLink = page.locator('[data-agent-boss="kusarikku"]');
        await bossLink.scrollIntoViewIfNeeded();
        await bossLink.focus();
        const before = await page.evaluate(() => window.scrollY);
        await activate(bossLink);
        const boss = page.locator('#kusarikku');
        await boss.waitFor();
        assert.equal(await page.locator(':target h2').first().innerText(), '쿠사리쿠');
        const recommended = boss.locator('[data-zzz-team="claret-sharp"]').first();
        assert.deepEqual(await recommended.locator('[data-zzz-team-primary]').evaluateAll(nodes =>
          nodes.map(node => node.dataset.zzzTeamPrimary)), members);
        await fits('쿠사리쿠');
        await screenshot('boss');
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForFunction(() => document.activeElement?.dataset.agentBoss === 'kusarikku');
        assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - before) <= 8, '클라렛 편성의 원래 위치');
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForURL(catalogUrl);
        await page.waitForFunction(() => document.activeElement?.dataset.agent === '1611');
        assert.equal(await page.locator('[data-character-query]').inputValue(), 'ㅋㄹㄹ');
        assert.equal(await page.locator('[data-character-sort]').inputValue(), 'name-asc');

        await activate(page.locator('[data-zzz-catalog-tab="bosses"]'));
        if (artwork.bosses && width === 320 && colorScheme === 'light') {
          const portraits = page.locator('[data-zzz-boss-card] img');
          assert.equal((await loadImages(portraits)).length, await page.locator('[data-zzz-boss-card]').count());
          const attributes = page.locator('.zzz-affinity-attribute');
          assert.equal((await loadImages(attributes.locator('img'))).length, await attributes.count());
        }
        const query = page.locator('[data-zzz-boss-search]');
        await query.fill('ㅋㅅㄹㅋ');
        const matches = page.locator('[data-zzz-boss-card]:visible');
        assert.equal(await matches.count(), 1);
        assert.equal(await matches.innerText(), '쿠사리쿠');
        await query.fill('');
        const index = page.locator('.zzz-stage-index');
        await activate(index.locator('summary'));
        const rotation = rotations.find(item => item.id === 'zzz-33-shiyu-defense-20261127');
        assert.equal(rotation.battles.length, 11);
        for (const battle of rotation.battles) {
          await activate(index.locator('a[href="#' + battle.id + '"]'));
          const target = page.locator(':target');
          assert.equal(await target.getAttribute('id'), battle.id);
          assert.ok(await target.isVisible());
          assert.deepEqual(await target.locator('[data-zzz-team]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeam)),
            battle.recommendations.map(rec => rec.teamId));
          await fits(battle.id);
        }
        const equipmentChecked = await verifyEquipment(page, address, activate, profiles);
        assert.deepEqual(errors, []);
        report.push({ width, height, colorScheme, equipmentChecked, firstNameBottom: Math.round(bounds.y + bounds.height) });
      } finally {
        await context.close();
      }
    }
  }
  console.log('PASS 다섯 게임 이미지, 미출시 검색, 클라렛·쿠사리쿠 복귀, 시유 11전', report.map(r => r.width + '/' + r.colorScheme + ' ' + r.firstNameBottom + 'px').join(', '));
  console.log(report.every(item => item.equipmentChecked) ? 'PASS 실제 W-엔진·디스크 교체와 주소 복원' : 'INFO 두 가지 장비 세팅을 비교할 수 있는 육성 원본이 아직 없습니다.');
}

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try {
      await verifyGameAtlas(browser, process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { verifyGameAtlas };
