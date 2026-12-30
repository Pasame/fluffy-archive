const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildArchive } = require('../site/build.cjs');
const { catalogAssetKinds } = require('../site/zzz-catalog-icons.cjs');
const { agents } = require('../site/zzz-agents.json');
const { verifySeverianSlots } = require('./zzz-formation-flow.cjs');

const root = path.join(__dirname, '..');
const prefix = '/fluffy-archive/';
const catalogPath = prefix + 'games/zzz/index.html';
const bossPath = prefix + 'games/zzz/bosses/index.html';
const bossDetail = id => prefix + `games/zzz/bosses/${id}/index.html`;
const infernalPath = bossDetail('infernal-revenant');
const agentPath = prefix + 'games/zzz/agents/1631/index.html';
const roxyPath = prefix + 'games/zzz/agents/1621/index.html';
const nicolePath = prefix + 'games/zzz/agents/1031/index.html';
const sunbringerPath = prefix + 'games/zzz/agents/1601/index.html';
const bangbooDetail = id => prefix + `games/zzz/bangboo/${id}/index.html`;
const origins = {
  recommendations: 'https://zzz-recommendations.test',
  schedules: 'https://zzz-schedules.test',
  empty: 'https://zzz-empty.test',
};
const schedules = [{
  id: 'qa-zzz-schedule', game: 'zzz', type: 'endgame', version: '3.3', title: '시유 방어전 · 검증 회차',
  start: '2026-11-20T05:00:00+09:00', end: '2026-12-02T05:00:00+09:00',
  sourceUrl: 'https://zenless.hoyoverse.com/ko-kr/news/166963', rewards: [],
}];
const agent = id => agents.find(item => item.id === id);
const data = require('../site/zzz-boss-teams.json');
const { bosses } = require('./field-guide.cjs');
const party = data.teams.find(team => team.id === 'severian-roxy');
const rotation = data.rotations.find(item => item.id === 'zzz-33-deadly-assault-20261120');
const trial = rotation.battles.find(battle => battle.id === 'da-20261120-trial-1');
const matchupReason = trial.recommendations.find(rec => rec.teamId === party.id).reason;
const bossSelector = '[data-agent-boss="da-20261120-trial-1"]';
const infernalTeam = infernalPath + '?team=severian-roxy#' + trial.id;
const fixedNow = () => new Date('2026-12-03T12:00:00+09:00');

function buildPages(variant) {
  const temp = path.resolve(os.tmpdir());
  const work = fs.mkdtempSync(path.join(temp, 'fluffy-zzz-qa-'));
  const site = path.join(work, 'site');
  try {
    fs.mkdirSync(site);
    const catalog = require('../site/zzz-catalog-assets.json');
    // Mirror catalog artwork and the announced cones validated by the shared site build.
    const files = new Set(catalogAssetKinds
      .flatMap(kind => Object.values(catalog[kind]).map(asset => asset.path)));
    for (const cone of Object.values(require('../site/hsr-upcoming-assets.json').cones)) files.add(cone.path);
    // The materials planner cross-checks the registered rosters in every build.
    const catalogs = path.join(site, 'game-catalogs');
    fs.mkdirSync(catalogs);
    for (const name of fs.readdirSync(path.join(root, 'site/game-catalogs'))) {
      if (!name.endsWith('.json')) continue;
      const source = fs.readFileSync(path.join(root, 'site/game-catalogs', name), 'utf8');
      fs.writeFileSync(path.join(catalogs, name), source);
      for (const [, file] of source.matchAll(/"(site\/assets\/[\w./-]+)"/g)) files.add(file);
    }
    for (const relative of files) {
      assert.ok(relative.startsWith('site/assets/') && !relative.includes('\\') && path.posix.normalize(relative) === relative);
      const destination = path.join(work, relative);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(root, relative), destination);
    }
    for (const file of fs.readdirSync(path.join(root, 'site'), { withFileTypes: true })) {
      if (file.isFile() && /\.(css|js|json)$/.test(file.name) && (file.name !== 'zzz-boss-teams.json' || variant === 'recommendations')) {
        fs.copyFileSync(path.join(root, 'site', file.name), path.join(site, file.name));
      }
    }
    // The shared build fingerprints the calculator for the linked speed target.
    for (const file of ['engine.js', 'state.js']) {
      fs.copyFileSync(path.join(root, file), path.join(work, file));
    }
    const calendar = JSON.parse(fs.readFileSync(path.join(site, 'calendar.json'), 'utf8'));
    calendar.events = calendar.events.filter(event => event.game !== 'zzz' || event.type !== 'endgame');
    if (variant === 'schedules') calendar.events.push(...schedules);
    fs.writeFileSync(path.join(site, 'calendar.json'), JSON.stringify(calendar));
    buildArchive(work, require('../art.json'));
    const endgame = fs.readFileSync(path.join(work, 'games/zzz/endgame/index.html'), 'utf8');
    if (variant === 'recommendations') {
      assert.ok(endgame.includes(`data-event="${rotation.id}"`) && endgame.includes('#zzz-room-planner'));
      assert.ok(endgame.includes(`#${trial.id}`), '보상 일정이 없어도 등록된 전투를 연다');
    } else {
      assert.equal(endgame.includes('data-event="qa-zzz-schedule"'), variant === 'schedules');
      assert.doesNotMatch(endgame, /#zzz-room-planner|class="eg-room"/);
    }
    const paths = [catalogPath, bossPath, agentPath, roxyPath, ...(variant === 'recommendations'
      ? [nicolePath, sunbringerPath, bangbooDetail('54024'), bangbooDetail('54022'), ...bosses.map(boss => bossDetail(boss.id))]
      : [])];
    return new Map(paths.map(url =>
      [url, fs.readFileSync(path.join(work, url.slice(prefix.length)), 'utf8')]));
  } finally {
    assert.equal(path.dirname(path.resolve(work)), temp);
    assert.ok(path.basename(work).startsWith('fluffy-zzz-qa-'));
    fs.rmSync(work, { recursive: true, force: true });
  }
}

async function servePages(context, pages) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const output = pages.get(url.origin);
    if (!output || !url.pathname.startsWith(prefix)) return route.abort();
    if (output.has(url.pathname)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: output.get(url.pathname) });
    }
    const relative = url.pathname.slice(prefix.length);
    if (!/^site\/[\w./-]+$/.test(relative) || relative.split('/').includes('..')) return route.abort();
    const file = path.join(root, relative);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
}

async function verifyEarlyReturn(browser, pages) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  let releaseScripts;
  const scripts = new Promise(resolve => { releaseScripts = resolve; });
  try {
    await servePages(context, pages);
    const page = await context.newPage();
    await page.clock.setFixedTime(fixedNow());
    await page.route(url => url.pathname.endsWith('.js'), async route => {
      await scripts;
      await route.fallback();
    });

    async function tapBeforeScripts(link) {
      await link.scrollIntoViewIfNeeded();
      const box = await link.boundingBox();
      assert.notEqual(await page.evaluate(() => document.readyState), 'complete');
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    }

    const origin = origins.recommendations;
    await page.goto(origin + agentPath, { waitUntil: 'commit' });
    await tapBeforeScripts(page.locator('[data-zzz-agent-history] > summary'));
    const opener = page.locator(bossSelector);
    await opener.scrollIntoViewIfNeeded();
    const originalTop = (await opener.boundingBox()).y;
    await tapBeforeScripts(opener);
    await page.waitForURL(origin + infernalTeam, { waitUntil: 'commit' });
    const back = page.locator('[data-zzz-catalog-return]');
    await tapBeforeScripts(back);
    await page.waitForURL(url => url.pathname !== infernalPath, { waitUntil: 'commit' });
    assert.equal(page.url(), origin + agentPath, '도감 스크립트를 기다리는 동안에도 방금 본 에이전트에게 돌아간다');
    releaseScripts();
    await page.waitForLoadState('load');
    await page.waitForFunction(selector => document.activeElement?.matches(selector), bossSelector);
    const returnedTop = (await opener.boundingBox()).y;
    assert.ok(Math.abs(returnedTop - originalTop) <= 8,
      `편성 링크 복귀 위치 ${originalTop} → ${returnedTop}: ${JSON.stringify(await page.evaluate(() => ({ scroll: scrollY, height: document.documentElement.scrollHeight, viewport: innerHeight })))}`);
  } finally {
    releaseScripts();
    await context.close();
  }
}

async function verifyRotationBoundary(browser, pages) {
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    await servePages(context, pages);
    const page = await context.newPage();
    const before = new Date('2026-12-02T04:59:59.500+09:00');
    await page.clock.install({ time: new Date('2026-12-02T04:00:00+09:00') });
    await page.clock.pauseAt(before);
    await page.goto(origins.recommendations + sunbringerPath);
    const current = page.locator('[data-zzz-agent-current]');
    const future = page.locator('[data-zzz-agent-future]');
    const history = page.locator('[data-zzz-agent-history]');
    const noCurrent = page.locator('[data-zzz-agent-no-current]');
    await future.waitFor();
    assert.ok(await current.isHidden());
    assert.ok(await noCurrent.isVisible());
    const ids = () => current.locator('[data-agent-boss]').evaluateAll(links => links.map(link => link.dataset.agentBoss));
    await page.evaluate(() => { window.verifiedSameDocument = true; });
    await page.clock.runFor(500);
    assert.deepEqual(await ids(), ['da-20261202-trial-1', 'da-20261202-trial-3', 'da-20261202-despair-1']);
    assert.ok(await future.isVisible());
    assert.ok(await noCurrent.isHidden());
    assert.ok(await page.evaluate(() => window.verifiedSameDocument));
    const start = new Date('2026-12-11T05:00:00+09:00');
    await page.clock.fastForward(start.getTime() - before.getTime() - 500);
    assert.deepEqual(await ids(), ['sd-20261211-5-1', 'da-20261202-trial-1', 'da-20261202-trial-3', 'da-20261202-despair-1']);
    const nextAssault = ['da-20261218-trial-1', 'da-20261218-despair-1'];
    const nextShiyu = ['sd-20261225-5-2', 'sd-20261225-1-back'];
    assert.deepEqual(await future.locator('[data-agent-boss]').evaluateAll(links =>
      links.map(link => link.dataset.agentBoss)), [...nextShiyu, ...nextAssault]);
    const assaultEnd = new Date('2026-12-18T05:00:00+09:00');
    await page.clock.fastForward(assaultEnd.getTime() - start.getTime());
    assert.deepEqual(await ids(), ['sd-20261211-5-1', ...nextAssault]);
    assert.deepEqual(await future.locator('[data-agent-boss]').evaluateAll(links =>
      links.map(link => link.dataset.agentBoss)), nextShiyu);
    assert.equal(await history.locator('[data-agent-boss^="da-20261202-"]').count(), 3);
    const end = new Date('2026-12-25T05:00:00+09:00');
    await page.clock.fastForward(end.getTime() - assaultEnd.getTime());
    assert.deepEqual(await ids(), [nextShiyu[0], ...nextAssault, nextShiyu[1]], '시유 5지점과 강습전 뒤에 일반 지점 표시');
    assert.ok(await future.isHidden());
    assert.ok(await noCurrent.isHidden());
    await page.clock.fastForward(new Date('2027-01-01T05:00:00+09:00').getTime() - end.getTime());
    assert.deepEqual(await ids(), nextShiyu);
    await page.clock.fastForward(7 * 86400000);
    assert.ok(await current.isHidden());
    assert.ok(await noCurrent.isVisible());
    assert.ok(await history.isVisible());
    assert.ok(!(await history.evaluate(node => node.open)));
    assert.ok(await page.evaluate(() => window.verifiedSameDocument));
  } finally {
    await context.close();
  }
}

async function verifyZzzRecommendations(browser) {
  const pages = new Map(Object.entries(origins).map(([variant, origin]) => [origin, buildPages(variant)]));
  await verifyEarlyReturn(browser, pages);
  await verifyRotationBoundary(browser, pages);
  for (const width of [320, 390, 1280]) {
    const touch = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: width === 320 ? 568 : 844 },
      hasTouch: touch,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    try {
      if (width === 390) {
        await context.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
      }
      await servePages(context, pages);
      const page = await context.newPage();
      await page.clock.setFixedTime(fixedNow());
      page.setDefaultTimeout(20000);
      page.setDefaultNavigationTimeout(20000);
      const activate = control => touch ? control.tap() : control.click();
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(origins.recommendations + catalogPath);
      const first = await page.locator('[data-agent]').first().boundingBox();
      assert.ok(first.y + first.height <= page.viewportSize().height, '추천 진입 링크가 첫 카드 위치를 밀지 않는다');
      const search = page.locator('[data-character-query]');
      const sort = page.locator('[data-character-sort]');
      await search.fill('ㅅㅂ');
      await sort.selectOption('name-desc');
      const wind = page.locator('[data-character-element="바람"]');
      await activate(wind);
      const tile = page.locator('[data-agent="1631"]');
      const profile = page.locator('[data-zzz-agent-profile="1631"]');
      const recommendations = profile.locator('#recommended-teams');
      const catalogUrl = page.url();
      const names = () => page.locator('[data-agent]:visible .character-name').allTextContents();
      const beforeNames = await names();
      if (touch) await activate(tile);
      else await tile.press('Enter');
      await page.waitForURL(origins.recommendations + agentPath);
      assert.equal(await profile.locator('h1').innerText(), agent('1631').name);
      const starter = recommendations.locator('[data-zzz-formation-active] [data-zzz-team]');
      assert.equal(await starter.getAttribute('data-zzz-team'), 'severian-roxy');
      assert.equal(await starter.locator('.zzz-team-members > li').count(), 3);
      const current = starter.locator('.zzz-team-person.zzz-team-current strong');
      assert.equal(await current.evaluate(el => el.firstChild.textContent), agent('1631').name);
      assert.equal(await starter.locator('.zzz-team-current-marker').first().textContent(), '현재 캐릭터');
      assert.equal(await starter.locator('[data-zzz-team-primary="1631"] a[href]').count(), 0);
      await starter.scrollIntoViewIfNeeded();
      assert.ok(await starter.locator('.zzz-team-members > li > div img').evaluateAll(async images => {
        await Promise.all(images.map(image => { image.loading = 'eager'; return image.decode(); }));
        return images.every(image => image.naturalWidth > 0 && new URL(image.src).pathname.startsWith('/fluffy-archive/site/assets/'));
      }));
      assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 1);
      assert.ok(await fits());
      assert.ok(await profile.evaluate(el => el.scrollWidth <= el.clientWidth));
      const currentBattle = profile.locator('[data-zzz-agent-current] [data-agent-boss]').first();
      assert.equal(await currentBattle.getAttribute('data-agent-boss'), 'sd-20261127-5-1');
      assert.equal(await currentBattle.locator('.zzz-agent-encounter-tag').innerText(), '시유·1');
      assert.match(await currentBattle.innerText(), /5지점 · 1번 방 · 직접 출전/);
      assert.match(await currentBattle.getAttribute('href'), /conqueror\/index\.html\?team=severian-norma#sd-20261127-5-1$/);
      const battleHistory = profile.locator('[data-zzz-agent-history]');
      assert.ok(!(await battleHistory.evaluate(node => node.open)));

      if (width === 320) {
        const evidence = starter.locator(':scope > .zzz-team-evidence');
        const continuation = evidence.locator('.zzz-formation-reason-more');
        assert.ok(await continuation.isHidden());
        await activate(evidence.locator('summary'));
        assert.ok(await continuation.isVisible());
        assert.equal([await starter.locator(':scope > .zzz-team-reason').innerText(), await continuation.innerText()].join(' '), party.rationale);
        assert.equal(await evidence.locator('a[href^="https://"]').count(), 0);
        await verifySeverianSlots(page, relative => origins.recommendations + prefix + relative, activate, {
          touch, visitProfiles: false,
        });
        assert.equal(await starter.getAttribute('data-zzz-team'), 'severian-dialyn');
        assert.equal(new URL(page.url()).searchParams.get('formation'), 'severian-dialyn');
        const linkedCondition = starter.locator('.zzz-formation-transition');
        await activate(linkedCondition.locator('summary'));
        assert.equal(await linkedCondition.locator('p').first().innerText(),
          party.alternatives.find(item => item.teamId === 'severian-dialyn').condition);
        assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 1);
      }

      await activate(battleHistory.locator('summary'));
      const link = battleHistory.locator(bossSelector);
      await link.scrollIntoViewIfNeeded();
      const urlBefore = page.url();
      const previousScroll = await page.evaluate(() => window.scrollY);
      if (width === 320) assert.ok(previousScroll > 0, '긴 육성 상세의 문서 위치를 복원한다');
      await Promise.all([
        page.waitForURL(origins.recommendations + infernalTeam),
        activate(link),
      ]);
      const subject = page.locator('#infernal-revenant');
      assert.equal(await subject.locator('h1').innerText(), '연옥을 누비는 자');
      const matchup = subject.locator('#' + trial.id);
      await page.waitForFunction(() => document.activeElement?.closest('[data-zzz-team]')?.dataset.zzzTeam === 'severian-roxy');
      assert.equal(await matchup.locator('[data-zzz-team="severian-roxy"]').count(), 1);
      assert.equal(await matchup.locator('[data-zzz-team="severian-roxy"] .zzz-team-reason').innerText(), matchupReason);
      assert.match(await matchup.locator('.zzz-encounter-period').innerText(), /2026-11-20 05:00 ~ 2026-12-02 04:59 KST/);
      assert.equal(await matchup.locator('time').last().getAttribute('datetime'), rotation.end);
      const boss = data.bosses.find(item => item.id === trial.bossId);
      assert.ok((await subject.textContent()).includes(boss.counter));
      assert.ok(await subject.isVisible());
      assert.ok(await page.locator('#integrated-girtablullu').isHidden(), '선택한 보스의 설명만 보여 준다');
      assert.ok(await fits());

      if (width !== 320) await activate(page.locator('[data-zzz-catalog-return]'));
      else await page.goBack();
      await page.waitForURL(urlBefore);
      await page.waitForFunction(selector => document.activeElement?.matches(selector), bossSelector);
      assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - previousScroll) < 8, '보스에서 돌아올 때 육성 상세의 스크롤을 유지한다');
      if (width === 320) {
        assert.equal(await starter.getAttribute('data-zzz-team'), 'severian-dialyn');
        assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 1);
      }
      await activate(page.locator('[data-zzz-catalog-return]'));
      await page.waitForURL(catalogUrl);
      await page.waitForFunction(() => document.activeElement?.dataset.agent === '1631');
      assert.equal(await sort.inputValue(), 'name-desc');
      assert.equal(await search.inputValue(), 'ㅅㅂ');
      assert.equal(await wind.getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await names(), beforeNames);
      assert.deepEqual(pageErrors, []);

      if (width !== 320) {
        const atlasUrl = origins.recommendations + bossPath;
        await Promise.all([page.waitForURL(atlasUrl), activate(page.locator('[data-zzz-catalog-tab="bosses"]'))]);
        const tile = page.locator('[data-zzz-boss-link="integrated-girtablullu"]:visible');
        const tileUrl = await tile.evaluate(link => link.href);
        assert.equal(tileUrl.split('#')[0], origins.recommendations + bossDetail('integrated-girtablullu'));
        await Promise.all([page.waitForURL(tileUrl), activate(tile)]);
        const traits = page.locator('#integrated-girtablullu');
        assert.ok(await traits.isVisible());
        const note = data.bosses.find(item => item.id === 'integrated-girtablullu').affinityNote;
        assert.ok((await traits.textContent()).includes(note));
        assert.ok((await traits.locator('.zzz-encounter').textContent()).includes('불'));
        assert.ok(await subject.isHidden());
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForURL(atlasUrl);
        if (width === 390) {
          const shiyu = data.rotations.find(item => item.id === 'zzz-33-shiyu-defense-20261127');
          const stages = page.locator('.zzz-stage-index');
          await activate(stages.locator(':scope > summary'));
          for (const battle of shiyu.battles) {
            if (!(await stages.evaluate(node => node.open))) await activate(stages.locator(':scope > summary'));
            const stage = stages.locator('a[href$="#' + battle.id + '"]');
            const returnUrl = page.url();
            await Promise.all([page.waitForURL(await stage.evaluate(link => link.href)), activate(stage)]);
            const selected = page.locator(':target');
            assert.equal(await selected.getAttribute('id'), battle.id);
            assert.ok(await selected.isVisible());
            assert.deepEqual(await selected.locator('[data-zzz-team]').evaluateAll(cards => cards.map(card => card.dataset.zzzTeam)),
              battle.recommendations.map(item => item.teamId));
            assert.ok(await fits());
            if (battle.bossId) await Promise.all([page.waitForURL(returnUrl), page.goBack()]);
          }
        }
      }

      if (width === 390) {
        const bossOrigin = origins.recommendations + bossPath + '?q=인페르노#' + trial.id;
        await page.goto(bossOrigin);
        await page.waitForURL(url => url.pathname === infernalPath && url.hash === '#' + trial.id);
        const encounter = page.locator('#' + trial.id);
        const openerSelector = '#' + trial.id + ' [data-zzz-team="severian-roxy"] [data-zzz-team-primary="1621"] [data-party-member]';
        const opener = page.locator(openerSelector);
        const effects = encounter.locator('.zzz-encounter-effects');
        if (await effects.count()) await activate(effects.locator(':scope > summary'));
        await opener.scrollIntoViewIfNeeded();
        const originalTop = (await opener.boundingBox()).y;
        await activate(opener.locator('img'));
        await page.waitForURL(origins.recommendations + roxyPath);
        const back = page.locator('[data-zzz-catalog-return]');
        assert.match(await back.innerText(), /편성으로 돌아가기/);
        await activate(back);
        await page.waitForURL(url => url.pathname === infernalPath && url.hash === '#' + trial.id && url.searchParams.get('q') === '인페르노');
        await page.waitForFunction(selector => document.activeElement?.matches(selector), openerSelector);
        assert.ok(Math.abs((await opener.boundingBox()).y - originalTop) <= 8);
        if (await effects.count()) assert.ok(await effects.evaluate(node => node.open));
        assert.equal(await encounter.locator('[data-zzz-team="severian-roxy"] .zzz-team-reason').innerText(), matchupReason);
        await activate(page.locator('[data-zzz-boss-list-return]'));
        await page.waitForURL(url => url.pathname === bossPath && url.searchParams.get('q') === '인페르노');
        assert.equal(await page.locator('[data-zzz-boss-search]').inputValue(), '인페르노');

        await page.goto(origins.recommendations + nicolePath);
        const pairLink = page.locator('[data-zzz-agent-current] [data-agent-boss="da-20261202-trial-1"]');
        assert.match(await pairLink.innerText(), /강습·1.*두 자리 함께 교체/s);
        const pairUrl = await pairLink.evaluate(link => link.href);
        await Promise.all([page.waitForURL(pairUrl), activate(pairLink)]);
        const chosen = page.locator('#da-20261202-trial-1 [data-zzz-team="sunbringer-roxy-robin"] [data-zzz-team-variant="sunbringer-anby-nicole"]');
        await chosen.waitFor({ state: 'visible' });
        assert.deepEqual(await chosen.locator('[data-zzz-team-alternative]').evaluateAll(rows => rows.map(row => row.dataset.zzzTeamAlternative)),
          ['1011', '1031']);
        await page.waitForFunction(() => document.activeElement?.dataset.zzzTeamVariant === 'sunbringer-anby-nicole');
        await activate(page.locator('[data-zzz-catalog-return]'));
        await page.waitForURL(origins.recommendations + nicolePath);
        await page.waitForFunction(() => document.activeElement?.dataset.agentBoss === 'da-20261202-trial-1');
        await page.goto(pairUrl);
        await activate(page.locator('[data-zzz-boss-list-return]'));
        await page.waitForURL(url => url.pathname === bossPath);

        const original = new URL(origins.recommendations + bangbooDetail('54024'));
        original.searchParams.set('party', '1601,1611,1211');
        await page.goto(original.href);
        await activate(page.getByText('다른 방부 비교', { exact: true }));
        const energy = page.locator('[data-zzz-bangboo-alternatives] [data-zzz-bangboo-id="54022"]');
        assert.match(await energy.innerText(), /에너지 회복 · 리나만/);
        await activate(energy);
        await page.waitForURL(url => url.pathname === bangbooDetail('54022') && url.searchParams.get('party') === '1601,1611,1211');
        assert.match(await page.locator('[data-zzz-bangboo-party-status]').innerText(), /편성 조건 충족.* · 에너지 회복 · 리나만/);
        assert.match(await page.locator('[data-zzz-bangboo-party-use]').innerText(), /이 편성의 추천/);

        await page.goto(origins.schedules + catalogPath);
        const calendar = page.getByRole('link', { name: '보스 도감', exact: true });
        await Promise.all([page.waitForURL(origins.schedules + bossPath), activate(calendar)]);
        assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /보스 도감|강습전·시유 방어전/);
        assert.deepEqual(await page.locator('.zzz-endgame-schedules h2').allTextContents(), schedules.map(item => item.title));
        const urls = await page.getByRole('link', { name: /공식 회차 공지/ }).evaluateAll(links => links.map(link => link.href));
        assert.deepEqual(urls, []);
        assert.equal(await page.locator('[data-zzz-team]').count(), 0);

        await page.goto(origins.empty + catalogPath);
        assert.equal(await page.locator('.info-board a[href*="/bosses/"]').count(), 0);
        await page.goto(origins.empty + bossPath + '#infernal-revenant');
        assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /보스 도감|보스별 추천/);
        assert.ok(await page.locator('[data-zzz-catalog-return]').isVisible());
        assert.equal(await page.locator('[data-zzz-team], .zzz-boss-index').count(), 0);
      }
    } finally {
      await context.close();
    }
  }
}

module.exports = { verifyZzzRecommendations };
