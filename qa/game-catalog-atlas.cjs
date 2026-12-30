const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const gameImages = require('../site/game-images.json');
const { listed: atlasBosses, rotations } = require('./field-guide.cjs');
const roster = require('../site/zzz-agents.json');
const { loadAgentProfiles } = require('../site/zzz-agent-profile-data.cjs');
const { loadCatalogAssets } = require('../site/zzz-catalog-icons.cjs');
const { catalogLayout, profileClassificationRow, verifyStarRailReturn, verifyAnchoredParties } = require('./character-guides.cjs');
const { verifyGuideSkills } = require('./guide-skills.cjs');
const { formation, assertCanonicalRoster } = require('./zzz-formation-flow.cjs');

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

async function verifyFacets(page, panel, width) {
  const groups = page.locator(panel + ' fieldset');
  assert.equal(await groups.count(), 3);
  for (const group of await groups.all()) {
    const choices = group.locator('[data-character-filter-row] button');
    assert.ok(await choices.first().isVisible(), '세 필터는 목록 진입 즉시 사용할 수 있다');
    assert.equal(await group.evaluate(node => Boolean(node.closest('details:not([open])'))), false);
    if (width === 320) {
      await choices.first().focus();
      const count = await choices.count();
      for (let i = 1; i < count; i++) await page.keyboard.press('Tab');
      assert.ok(await choices.last().evaluate(node => node === document.activeElement));
      assert.ok(await choices.last().evaluate(node => {
        const row = node.parentElement.getBoundingClientRect();
        const chip = node.getBoundingClientRect();
        return chip.left >= row.left - 1 && chip.right <= row.right + 1;
      }), '마지막 필터도 잘리지 않고 키보드로 고를 수 있다');
    }
  }
  if (width === 320) {
    const original = page.url();
    const shared = new URL(original);
    for (const key of ['element', 'path']) {
      const last = page.locator(panel + ' [data-character-' + key + ']').last();
      shared.searchParams.set(key, await last.getAttribute('data-character-' + key));
    }
    await page.goto(shared.href);
    for (const key of ['element', 'path']) {
      const row = page.locator(panel + ' [data-character-filter-row="' + key + '"]');
      const selected = row.locator('[aria-pressed="true"]');
      assert.equal(await selected.getAttribute('data-character-' + key), shared.searchParams.get(key));
      assert.ok(await selected.evaluate(button => {
        const bounds = button.parentElement.getBoundingClientRect();
        const chip = button.getBoundingClientRect();
        return chip.left >= bounds.left - 1 && chip.right <= bounds.right + 1;
      }), '공유 주소에서 선택한 필터가 해당 줄 안에 보인다');
    }
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await page.goto(original);
  }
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
      if (option.image) assert.deepEqual(await loadImages(button.locator('img')), [address(option.image)]);
      if (group === 'disc') {
        const reason = selected.locator('[data-disc-reason]');
        assert.ok(!(await reason.locator('p').first().isVisible()));
        await activate(reason.locator(':scope > summary'));
        assert.ok((await reason.innerText()).includes(option.reason));
        assert.equal(await selected.locator('[data-disc-slot]').count(), 6);
        const substats = selected.locator('[data-disc-substat-details]');
        if (await substats.count()) await activate(substats.locator(':scope > summary'));
        for (const slot of option.slots) {
          const item = selected.locator('[data-disc-slot="' + slot.slot + '"]');
          if (slot.image) assert.deepEqual(await loadImages(item.locator('img')), [address(slot.image)]);
          assert.equal(await item.locator('[data-disc-main-stat]').innerText(), slot.mainStat);
          assert.equal(await item.locator('dl, h4').count(), 0);
          const specific = substats.locator(`[data-disc-substat-slots~="${slot.slot}"]`);
          const stats = await specific.count() ? specific : selected.locator('[data-disc-substat-priority]');
          if (slot.substats.length) assert.equal(await stats.innerText(), slot.substats.join(' → '));
        }
        const target = page.locator('[data-profile-stat-panel]:visible');
        if (await target.count()) assert.equal(await target.getAttribute('data-profile-stat-panel'), option.id);
      } else {
        assert.ok((await selected.innerText()).includes(option.reason));
      }
    }
  }
  // Follow the shareable address in a fresh document, including when the site is opened as a local file.
  const url = new URL(page.url());
  assert.equal(url.searchParams.get('disc'), profile.discBuilds[1].id);
  assert.equal(url.searchParams.get('w-engine'), profile.weaponOptions[1].id);
  await page.goto(url.href);
  for (const group of ['w-engine', 'disc']) {
    assert.equal(await page.locator('[data-profile-choice="' + group + '"] [aria-pressed="true"]').getAttribute('data-profile-option'),
      url.searchParams.get(group));
  }
  const alternateTarget = page.locator(`[data-profile-stat-option="${profile.discBuilds[0].id}"]`);
  if (await alternateTarget.count()) {
    await activate(alternateTarget);
    assert.equal(await alternateTarget.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-profile-choice="disc"] [data-profile-panel]:visible').getAttribute('data-profile-panel'), profile.discBuilds[0].id);
    assert.equal(new URL(page.url()).searchParams.get('w-engine'), profile.weaponOptions[1].id);
  }
  const statLink = page.locator('#setup .stat-note-link:visible').first();
  if (await statLink.count()) {
    const noteHash = await statLink.getAttribute('href');
    const noteId = await statLink.getAttribute('id');
    const tooltip = page.locator(`#${await statLink.getAttribute('aria-describedby')}`);
    if (page.viewportSize().width >= 768) {
      await statLink.focus();
      await tooltip.waitFor({ state: 'visible' });
      assert.ok(await tooltip.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth;
      }), '각주가 화면 가로 범위에 들어온다');
      await statLink.press('Escape');
      await tooltip.waitFor({ state: 'hidden' });
    }
    await activate(statLink);
    assert.equal(new URL(page.url()).hash, noteHash);
    const footnote = page.locator(noteHash);
    assert.ok(await footnote.isVisible());
    assert.ok((await footnote.innerText()).includes(await tooltip.textContent()));
    await activate(footnote.locator(`a[href="#${noteId}"]`));
    assert.equal(new URL(page.url()).hash, '#' + noteId);
  }
  if (profile.cinema?.length) {
    for (const level of profile.cinema) {
      const step = page.locator(`#mindscape details[data-mindscape="${level.level}"]`);
      assert.equal(await step.getAttribute('open'), null);
      await activate(step.locator(':scope > summary'));
      assert.ok((await step.innerText()).includes(level.effect || '미공개'));
      await activate(step.locator(':scope > summary'));
    }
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
          Object.fromEntries(links.map(link => [link.href, link.querySelector('.game-full').textContent])));
        assert.equal(Object.keys(gameNames).length, Object.keys(gameImages).length);
        assert.ok(await page.locator('.game-card').evaluateAll(links => links.every(link =>
          link.getAttribute('aria-label') === link.querySelector('.game-full').textContent
            && link.querySelector('strong').scrollWidth <= link.clientWidth)));
        if (width < 768) assert.equal(await page.locator('.game-card').evaluateAll(links =>
          new Set(links.map(link => link.offsetTop)).size), 1, '모바일의 여섯 게임을 한 줄로 표시');
        let starRailLayout;
        for (const [game, art] of Object.entries(gameImages)) {
          await page.goto(address('games/' + game + '/index.html'));
          const icon = page.locator('.game-title img.game-symbol');
          assert.deepEqual(await loadImages(icon), [address(art.local)]);
          assert.equal(await page.locator('.game-title h1').innerText(), gameNames[page.url()]);
          await fits(game);
          if (game === 'hsr') {
            starRailLayout = await catalogLayout(page, '#catalog-character');
            const firstCharacter = page.locator('[data-character]').first();
            await loadImages(firstCharacter.locator(':scope > img'));
            if (width < 768) {
              const name = await firstCharacter.locator('.character-name').boundingBox();
              assert.ok(name.y >= 0 && name.y + name.height <= height, '스타레일 첫 화면의 이름');
            }
            await screenshot('star-rail');
            await verifyFacets(page, '#catalog-character', width);
            await verifyStarRailReturn(page, activate);
          }
        }
        await page.goto(address('search/index.html'));
        const cards = page.locator('a[data-entry]');
        assert.equal(await cards.locator('img').evaluateAll(imgs => new Set(imgs.map(img => img.closest('[data-entry]'))).size), await cards.count());
        if (width === 320 && colorScheme === 'light') await loadImages(cards.locator('img'));
        await page.locator('[data-game-filter]').selectOption('hsr');
        await page.locator('[data-query]').fill('미샤 이격');
        const future = page.locator('a[data-entry]:visible[href*="hsr-hearthlorn/"]');
        assert.equal(await future.count(), 1);
        assert.match(await future.innerText(), /실향객/);
        await loadImages(future.locator('img'));
        await page.locator('[data-query]').fill('엘렌 조');
        const preview = page.locator('a[data-entry]:visible').filter({ has: page.getByRole('heading', { name: '엘렌', exact: true }) });
        assert.equal(await preview.count(), 1);
        assert.deepEqual(await loadImages(preview.locator('img.search-game-icon')), [address(gameImages.hsr.local)]);
        const [portrait] = await loadImages(preview.locator('img.doc-avatar'));
        await activate(preview);
        const heading = page.locator('.profile-header');
        assert.doesNotMatch(await heading.innerText(), /미출시/);
        assert.equal(await heading.locator('time').getAttribute('datetime'), '2026-12-23');
        assert.ok((await loadImages(page.locator('#cones img[src$="/23066.png"]'))).length);
        assert.deepEqual(await loadImages(heading.locator('.profile-portrait')), [portrait]);
        assert.equal((await loadImages(heading.locator('.character-classification img'))).length, 2);
        await profileClassificationRow(heading);
        await fits('스타레일 출시 후 장비');

        await page.clock.setFixedTime(new Date('2026-12-03T12:00:00+09:00'));
        await page.goto(address('games/zzz/index.html'));
        const tabs = page.locator('[data-zzz-catalog-tab]');
        assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(el => el.getAttribute('aria-label'))),
          ['캐릭터 육성', '파티', '도구', '보스 도감', '방부 도감', '입문 가이드']);
        assert.ok(await tabs.evaluateAll(nodes => nodes.every(el => {
          const text = el.querySelector('span').getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return box.height >= 44 && text.left >= box.left && text.right <= box.right && text.height < 36;
        })), '좁은 화면에서도 기본 탭과 보조 메뉴를 한 줄에 표시');
        const first = page.locator('[data-agent]').first();
        assert.deepEqual(await catalogLayout(page, '#catalog-agents'), starRailLayout, '두 도감의 열·간격·초상 크기');
        const bounds = await first.locator('.character-name').boundingBox();
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, '첫 화면의 캐릭터 이름');
        assert.ok(await page.locator('[data-agent] .character-name').evaluateAll(names => names.every(name => {
          const box = name.getBoundingClientRect();
          const card = name.closest('a').getBoundingClientRect();
          return box.left >= card.left && box.right <= card.right && name.scrollHeight <= name.clientHeight + 1;
        })), '긴 에이전트 이름의 줄바꿈');
        if (artwork.ranks && width === 320 && colorScheme === 'light') {
          const icons = page.locator('[data-agent] .character-classification img');
          assert.equal((await loadImages(icons)).length, roster.agents.length * 3 + roster.announced.length * 2);
          const controls = page.locator('#catalog-agents fieldset button');
          const expand = page.locator('#catalog-agents legend button.facet-expand');
          const options = page.locator('#catalog-agents [data-character-filter-row] button');
          const overflow = page.locator('#catalog-agents fieldset .facet-tail');
          assert.equal(await overflow.count(), 3);
          assert.equal(await controls.count(), await options.count() + await expand.count() + await overflow.count());
          assert.ok(await overflow.evaluateAll(buttons => buttons.every(b => {
            const row = document.getElementById(b.getAttribute('aria-controls'));
            return row && b.hidden === (row.scrollWidth <= row.clientWidth + 1)
              && (b.hidden || /^\+[1-9]\d*$/.test(b.textContent));
          })));
          assert.ok(await expand.evaluateAll(buttons => buttons.every(b => {
            const row = document.getElementById(b.getAttribute('aria-controls'));
            return b.hasAttribute('aria-expanded') && row && row.scrollWidth > row.clientWidth;
          })));
          assert.equal((await loadImages(options.locator('img'))).length, await options.count());
          assert.ok(await options.evaluateAll(buttons => buttons.every(b => b.querySelectorAll('img').length === 1)));
        }
        await screenshot('agent-list');
        assert.equal(await page.locator('[data-agent]').count(), roster.agents.length + roster.announced.length);
        for (const agent of roster.announced) {
          const preview = page.locator(`[data-agent="${agent.id}"]`);
          assert.equal((await loadImages(preview.locator('.character-portrait'))).length, 1);
          assert.match(await preview.locator('.character-release').innerText(), /미출시$/);
        }
        await verifyFacets(page, '#catalog-agents', width);
        await page.locator('[data-character-query]').fill('ㅋㄹㄹ');
        await page.locator('[data-character-sort]').selectOption('name-asc');
        const catalogUrl = page.url();
        const tile = page.locator('[data-agent="1611"]');
        const filterOffsets = () => page.locator('#catalog-agents [data-character-filter-row]').evaluateAll(rows => rows.map(row => row.scrollLeft));
        if (width === 320) {
          await page.locator('#catalog-agents [data-character-filter-row]').evaluateAll(rows => {
            for (const row of rows) row.scrollLeft = row.scrollWidth / 2;
          });
        }
        const beforeFilters = await filterOffsets();
        await activate(tile);
        await page.locator('[data-zzz-agent-profile="1611"]').waitFor();
        await profileClassificationRow(page.locator('.profile-header'));
        const selection = formation(page);
        await selection.expect('claret-roxy-norma', ['1611', '1621', '1571']);
        // Select the actual historical matchup team rather than assuming it leads the new mechanism groups.
        await activate(selection.group('stun-support'));
        const members = ['1611', '1621', '1211'];
        await selection.expect('claret-sharp', members);
        await assertCanonicalRoster(selection, address, members, '1611');
        const claretUrl = page.url();
        assert.equal(new URL(claretUrl).searchParams.get('formation'), 'claret-sharp');
        const history = page.locator('[data-zzz-agent-history]');
        assert.ok(!(await history.evaluate(node => node.open)));
        await activate(history.locator('summary'));
        const bossLink = history.locator('[data-agent-boss="da-20261120-trial-2"]');
        await bossLink.scrollIntoViewIfNeeded();
        await bossLink.focus();
        const position = () => bossLink.evaluate(link => ({
          scroll: window.scrollY, top: link.getBoundingClientRect().top,
        }));
        const before = await position();
        await activate(bossLink);
        const boss = page.locator('#kusarikku');
        await boss.waitFor();
        assert.equal(new URL(page.url()).pathname, new URL(address('games/zzz/bosses/kusarikku/index.html')).pathname);
        assert.equal(new URL(page.url()).hash, '#da-20261120-trial-2');
        assert.equal(await boss.locator('h1').innerText(), '쿠사리쿠');
        const recommended = boss.locator('#da-20261120-trial-2 [data-zzz-team="claret-sharp"]');
        await page.waitForFunction(() => document.activeElement?.closest('[data-zzz-team]')?.dataset.zzzTeam === 'claret-sharp');
        assert.deepEqual(await recommended.locator('[data-zzz-team-primary]').evaluateAll(nodes =>
          nodes.map(node => node.dataset.zzzTeamPrimary)), members);
        await fits('쿠사리쿠');
        if (artwork.elements && width === 320 && colorScheme === 'light') {
          const attributes = page.locator('.zzz-affinity-attribute');
          assert.ok(await attributes.count() > 0);
          assert.equal((await loadImages(attributes.locator('img'))).length, await attributes.count());
        }
        await screenshot('boss');
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForURL(claretUrl);
        await selection.expect('claret-sharp', members);
        assert.equal(await selection.group('stun-support').getAttribute('aria-pressed'), 'true');
        await page.waitForFunction(() => document.activeElement?.dataset.agentBoss === 'da-20261120-trial-2');
        const restored = await position();
        assert.ok(Math.abs(restored.top - before.top) <= 8, '클라렛의 같은 편성 링크가 화면의 원래 위치에 보인다');
        // If loading equipment has not moved the link within the document, the absolute scroll offset also matches.
        if (Math.abs((restored.scroll + restored.top) - (before.scroll + before.top)) <= 1) {
          assert.ok(Math.abs(restored.scroll - before.scroll) <= 8, '클라렛 편성의 원래 스크롤');
        }
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForURL(catalogUrl);
        await page.waitForFunction(() => document.activeElement?.dataset.agent === '1611');
        assert.equal(await page.locator('[data-character-query]').inputValue(), 'ㅋㄹㄹ');
        assert.equal(await page.locator('[data-character-sort]').inputValue(), 'name-asc');
        assert.deepEqual(await filterOffsets(), beforeFilters, '도감에서 보던 각 필터의 가로 위치');

        await Promise.all([
          page.waitForURL(address('games/zzz/bosses/index.html')),
          activate(page.locator('[data-zzz-catalog-tab="bosses"]')),
        ]);
        if (artwork.bosses && width === 320 && colorScheme === 'light') {
          const portraits = page.locator('[data-zzz-boss-card] img');
          const shown = await loadImages(portraits);
          assert.deepEqual(shown.sort(), atlasBosses.map(boss => artwork.bosses[boss.id]?.path || boss.image).filter(Boolean).map(address).sort());
          const missing = await page.locator('[data-zzz-boss-card] a:not(:has(img))').evaluateAll(links => links.map(link => link.dataset.zzzBossLink));
          const pending = new Set(artwork.pending.filter(asset => asset.kind === 'bosses').map(asset => asset.gameId));
          assert.deepEqual(missing.sort(), atlasBosses.filter(boss => pending.has(boss.gameId)).map(boss => boss.id).sort());
        }
        const query = page.locator('[data-zzz-boss-search]');
        await query.fill('ㅋㅅㄹㅋ');
        const matches = page.locator('[data-zzz-boss-card]:visible [data-zzz-boss-link], [data-zzz-current-card]:visible');
        const matchedIds = () => matches.evaluateAll(links => links.map(link => link.dataset.zzzBossLink).sort());
        assert.deepEqual(await matchedIds(), ['integrated-kusarikku', 'kusarikku']);
        assert.equal(await matches.and(page.locator('[data-zzz-boss-link="kusarikku"]')).locator('.zzz-boss-name').innerText(), '쿠사리쿠');
        await query.fill('환영의 화살 유닛');
        assert.equal(await matches.count(), 1);
        assert.equal(await matches.getAttribute('data-zzz-boss-link'), 'enemy-30015');
        await query.fill('오버클럭형');
        assert.deepEqual(await matchedIds(), ['enemy-300042', 'enemy-300052', 'enemy-300062']);
        await query.fill('제인 도');
        assert.equal(await matches.count(), 0);
        assert.ok(await page.locator('[data-zzz-boss-empty]').isVisible());
        assert.equal(await page.locator('[data-zzz-boss-count]').innerText(), '0종');
        await query.fill('');
        assert.equal(await matches.and(page.locator('[data-zzz-boss-link="enemy-300061"]')).count(), 0, '출현 근거가 확인된 프라이데이 변형만 목록에 넣는다');
        const index = page.locator('.zzz-stage-index');
        await activate(index.locator('summary'));
        const shiyu = rotations.filter(item => item.kind === 'shiyu-critical');
        assert.equal(shiyu.find(item => item.id === 'zzz-34-shiyu-defense-20261211').battles.length, 11);
        for (const battle of shiyu.flatMap(row => row.battles)) {
          if (!(await index.evaluate(node => node.open))) await activate(index.locator('summary'));
          const stage = index.locator('a[href$="#' + battle.id + '"]');
          const destination = await stage.evaluate(node => node.href);
          const beforeStage = page.url();
          await Promise.all([page.waitForURL(destination), activate(stage)]);
          const target = page.locator(':target');
          assert.equal(await target.getAttribute('id'), battle.id);
          assert.ok(await target.isVisible());
          assert.deepEqual(await target.locator('[data-zzz-team]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeam)),
            battle.recommendations.map(rec => rec.teamId));
          await fits(battle.id);
          if (battle.bossId) await Promise.all([page.waitForURL(beforeStage), page.goBack()]);
        }
        const equipmentChecked = await verifyEquipment(page, address, activate, profiles);
        await verifyAnchoredParties(page, address, activate, width < 768);
        await fits('캐릭터 고정 편성');
        await screenshot('robin-lineup');
        await verifyGuideSkills(page, address, activate, screenshot);
        assert.deepEqual(errors, []);
        report.push({ width, height, colorScheme, equipmentChecked, firstNameBottom: Math.round(bounds.y + bounds.height) });
      } finally {
        await context.close();
      }
    }
  }
  console.log('PASS 공통 카드·필터, 두 도감 복귀, 캐릭터 고정·로빈 주력 전환, 여섯 게임 이미지, 미출시 검색, 클라렛·쿠사리쿠 복귀, 시유 전체 회차', report.map(r => r.width + '/' + r.colorScheme + ' ' + r.firstNameBottom + 'px').join(', '));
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
