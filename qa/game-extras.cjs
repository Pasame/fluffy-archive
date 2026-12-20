const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const local = pathToFileURL(path.resolve(__dirname, '..') + path.sep).href;
const modes = require('../site/endgame.json');
const ceilings = { hsr: 340, zzz: 340, genshin: 340, wuwa: 240, nte: 170, silverpalace: 180 };

async function checkFit(page) {
  const bad = await page.evaluate(() => {
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth) issues.push('가로 넘침');
    for (const row of document.querySelectorAll('.catalog-nav, .catalog-tabs, .eg-members, .draw-person, .draw-totals, [data-draw-planner], .eg-panel')) {
      if (row.offsetWidth && row.scrollWidth > row.clientWidth + 1) issues.push(row.className + ' ' + row.scrollWidth + '/' + row.clientWidth);
    }
    return issues;
  });
  assert.deepEqual(bad, [], page.url());
}

async function checkDraws(page, base, tap) {
  await page.goto(new URL('index.html', base).href);
  await page.locator('header a[href="tools/index.html"]').first().click();
  // Before the deferred game picker initializes, the no-JS version shows all six panels.
  await page.locator('[data-tool-browser][data-ready]').waitFor();
  const shared = page.locator('[data-directory-tool="gacha"]:visible');
  assert.equal(await shared.count(), 1);
  assert.match(await shared.getAttribute('href'), /^\.\.\/tools\/gacha\/index\.html\?game=[a-z]+$/);
  await shared.click();
  await page.locator('[data-draw-game][aria-pressed="true"]').waitFor();
  const form = page.locator('[data-draw-planner]');
  const tab = game => page.locator('[data-draw-game="' + game + '"]');
  const input = name => form.locator('[name="' + name + '"]');
  assert.equal(await page.locator('[data-draw-game]').count(), 6);
  assert.equal(await tab('silverpalace').textContent().then(t => t.trim()), '실팰');
  for (const [game, max] of Object.entries(ceilings)) {
    await tap(tab(game));
    assert.equal(await tab(game).getAttribute('aria-pressed'), 'true');
    assert.equal(await form.locator('[data-needed]').innerText(), max + '회');
    await input('crystals').fill('160');
    assert.equal(await form.locator('[data-funded]').innerText(), '보유 1회분');
    await input('crystals').fill('');
    assert.equal(await form.locator('[data-needed]').innerText(), '—');
    await input('crystals').fill('0');
    if (game !== 'silverpalace') {
      await form.locator('[data-projection]').click();
      assert.equal(await form.locator('.draw-refund').evaluate(d => d.open), true);
      await form.locator('.refund-rules summary').click();
      if (game !== 'nte') await form.locator('[data-pool] summary').click();
    }
    await checkFit(page);
  }
  await tab('hsr').press('Enter');
  await form.locator('[data-draw-goal="character"]').press('Enter');
  await input('character-count').fill('75');
  await input('charMode').selectOption('guaranteed');
  await input('tickets').fill('2');
  await input('paid').fill('160');
  await input('crystals').fill('1,600');
  await input('credit').fill('20');
  assert.equal(await form.locator('[data-needed]').innerText(), '15회');
  assert.equal(await form.locator('[data-shortfall]').innerText(), '160개');
  await form.locator('[data-shop] summary').click();
  await input('coins').fill('450');
  assert.equal(await form.locator('[data-shop-yield]').innerText(), '+5회');
  await input('shopChar').selectOption('1');
  assert.equal(await form.locator('[data-shortfall]').innerText(), '0개');
  await input('coins').fill('0');
  await input('convert').uncheck();
  assert.equal(await form.locator('[data-shortfall]').innerText(), '320개');
  await input('charMode').selectOption('half');
  await form.locator('.draw-refund > summary').click();
  await input('full').fill('999');
  assert.equal(await input('full').getAttribute('aria-invalid'), 'true');
  assert.equal(await form.locator('[data-needed]').innerText(), '105회');
  await input('full').fill('1');
  await form.locator('[data-pool] summary').click();
  await form.locator('[data-rank-preset="6"]').click();
  const computed = await form.locator('[data-refund-detail]').innerText();
  await form.locator('[data-rank-preset="-1"]').click();
  assert.notEqual(await form.locator('[data-refund-detail]').innerText(), computed);
  const check = form.locator('[name^="pool-"]').first();
  await check.uncheck();
  assert.match(await form.locator('[data-estimate-label]').innerText(), /후보/);
  await check.check();
  await tab('zzz').click();
  assert.equal(await input('tickets').inputValue(), '0');
  await input('tickets').fill('13');
  await tab('hsr').click();
  await page.reload();
  assert.equal(await input('character-count').inputValue(), '75');
  assert.equal(await input('full').inputValue(), '1');
  await form.locator('[type="reset"]').click();
  assert.equal(await input('character-count').inputValue(), '0');
  assert.equal(await form.locator('[data-needed]').innerText(), '340회');
  await tab('zzz').click();
  assert.equal(await input('tickets').inputValue(), '13');
  await tab('nte').click();
  await form.locator('[data-draw-goal="motive"]').click();
  await input('motive-count').fill('7');
  assert.equal(await form.locator('[data-needed]').innerText(), '10회');
}

async function checkHubs(page, base, tap) {
  const openTab = async view => {
    const button = page.locator('.catalog-tabs [data-view="' + view + '"]');
    if (page.viewportSize().width < 768) await tap(button);
    else await button.press('Enter');
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('[data-view-panel]:visible').evaluateAll(nodes => nodes.map(n => n.dataset.viewPanel)), [view]);
    await checkFit(page);
  };
  for (const game of Object.keys(ceilings)) {
    const legacy = game === 'zzz' ? '?view=agents&q=클라렛' : '';
    await page.goto(new URL('games/' + game + '/index.html' + legacy, base).href);
    const viewport = page.viewportSize();
    if (game === 'zzz' && viewport.width === 1280) {
      // Desktop menu starts at 681px. The news column reappears at 901px.
      for (const width of [681, 901]) {
        await page.setViewportSize({ ...viewport, width });
        await checkFit(page);
      }
      await page.setViewportSize(viewport);
    }
    const bar = page.locator('.catalog-nav');
    assert.deepEqual(await bar.locator('.catalog-tabs button').evaluateAll(items => items.map(b => b.dataset.view)), ['character', 'party', 'tool']);
    assert.ok(await bar.evaluate(nav => [...nav.querySelectorAll('a, button')].every(link => {
      const rect = link.getBoundingClientRect();
      return rect.width >= 44 && rect.height >= 44 && rect.top === nav.getBoundingClientRect().top &&
        rect.left >= 0 && rect.right <= innerWidth && link.scrollWidth <= link.clientWidth + 1;
    })), game + ' 메뉴가 한 줄이고 모든 항목이 44px 이상');
    const search = page.locator('[data-character-query]');
    if (game === 'zzz') assert.equal(await search.inputValue(), '클라렛');
    const q = (await page.locator('[data-character]:visible .character-name').first().innerText()).trim();
    await search.fill(q);
    await openTab('party');
    if (game === 'silverpalace') {
      assert.equal(await page.locator('[data-squad-explorer="4"]').count(), 1);
      await tap(page.locator('[data-resonance-guide] summary'));
      const preview = page.locator('[data-resonance-group] [data-squad-link="cinderella"]');
      const partyURL = page.url();
      await tap(preview);
      await page.waitForURL(/\/characters\/cinderella\//);
      assert.match(await page.locator('.element-tip').innerText(), /연소 공명/);
      await tap(page.locator('[data-catalog-return]'));
      await page.waitForURL(partyURL);
      await page.waitForFunction(() => document.activeElement?.dataset.squadLink === 'cinderella');
    } else {
      const toggle = page.locator('[data-party-toggle]');
      if (await toggle.isVisible()) {
        await tap(toggle);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        await checkFit(page);
        await tap(toggle);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      }
      await page.locator('#party-query').fill('ㅅ');
    }
    await openTab('tool');
    const url = page.url();
    const names = ['gacha', ...(game === 'hsr' ? ['hsr-teams', 'aha'] : [])];
    for (const name of names) {
      const tool = page.locator('[data-hub-tool="' + name + '"]');
      const destination = await tool.evaluate(el => el.href);
      await tap(tool);
      await page.waitForURL(destination);
      if (name === 'gacha') {
        await page.locator('[data-draw-game="' + game + '"][aria-pressed="true"]').waitFor();
      }
      const back = page.locator('[data-catalog-return]').first();
      await back.waitFor();
      assert.equal(await back.evaluate(el => el.href), url, game + ' ' + name);
      await tap(back);
      await page.waitForURL(url);
      await page.waitForFunction(key => document.activeElement?.dataset.hubTool === key, name);
    }
    await page.reload();
    assert.ok(await page.locator('#catalog-tool').isVisible());
    await openTab('party');
    if (game !== 'silverpalace') assert.equal(await page.locator('#party-query').inputValue(), 'ㅅ');
    await openTab('character');
    assert.equal(await search.inputValue(), q);
    assert.ok(await page.locator('[data-character]:visible').count());
  }
}

async function checkParties(page, base, game, tap) {
  await page.goto(new URL('games/' + game + '/index.html', base).href);
  const zenless = game === 'zzz';
  const data = zenless ? {
    characters: require('../site/zzz-agents.json').agents,
    teams: await page.locator('[data-squad-rows]').evaluate(el => JSON.parse(el.textContent).rows.flatMap(g =>
      g.variants.map(t => ({ id: t.id, members: t.members.map(id => ({ id })) })))),
  } : require('../site/game-catalogs/' + game + '.json');
  await tap(page.locator('[data-view=party]'));
  await checkFit(page);
  const root = page.locator('[data-squad-explorer]');
  const text = root.locator('[data-squad-count]');
  await root.waitFor();
  const groups = zenless ? await root.locator('[data-squad-rows]').evaluate(el => JSON.parse(el.textContent).rows)
    : await root.locator('.squad-family').evaluateAll(cards => cards.map(el => ({
      variants: [...el.querySelectorAll('[data-squad-id]')].map(t => ({ id: t.dataset.squadId })),
    })));
  const groupCount = teams => {
    const ids = new Set(teams.map(team => team.id));
    return groups.filter(g => g.variants.some(v => ids.has(v.id))).length;
  };
  assert.equal(await text.innerText(), groups.length + '묶음 · ' + data.teams.length + '편성');
  const variants = root.locator('[data-squad-choice]:visible');
  if (await variants.count() > 1) {
    const pick = variants.nth(1), id = await pick.getAttribute('data-squad-choice');
    await pick.press('Enter');
    assert.ok(await root.locator('[data-squad-id="' + id + '"]').isVisible());
    await page.reload();
    assert.ok(await root.locator('[data-squad-id="' + id + '"]').isVisible());
    await root.locator('[data-squad-clear]').click();
  }
  const line = root.locator('[data-squad-id]:visible').first();
  const [one, two] = (await line.getAttribute('data-members')).split(' ');
  const search = root.locator('[data-squad-query]');
  const name = id => data.characters.find(p => p.id === id).name;
  const koreanMember = [one, two].find(id => /[가-힣]/.test(name(id)));
  const initials = [...name(koreanMember)].filter(c => /[가-힣]/.test(c)).map(c => 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor((c.charCodeAt(0) - 44032) / 588)]).join('');
  assert.ok(initials);
  await search.fill(initials);
  assert.equal(await line.isVisible(), true);
  for (const id of [one, two]) {
    await search.fill(name(id));
    await root.locator('[data-squad-person="' + id + '"]').first().click();
  }
  const possible = data.teams.filter(t => [one,two].every(id => t.members.some(row => row.id === id)));
  assert.equal(await text.innerText(), groupCount(possible) + '묶음 · ' + possible.length + '편성 · 2명 고정');
  const id = await line.getAttribute('data-squad-id');
  assert.ok(possible.some(t => t.id === id));
  await search.fill('결과없음zz');
  assert.match(await text.innerText(), /없습니다/);
  await search.clear();
  const link = line.locator('[data-squad-link]').first();
  const address = page.url();
  const detail = await link.evaluate(a => a.href);
  await link.press('Enter');
  await page.waitForURL(detail);
  const team = page.locator((zenless ? '[data-zzz-team="' : '[data-registered-team="') + id + '"]:visible').first();
  await team.waitFor();
  await team.locator(':is(h3,h4):focus').waitFor();
  const back = page.locator('[data-catalog-return], [data-zzz-catalog-return]').first();
  assert.equal(await back.evaluate(a => a.href), address);
  await tap(back);
  await page.waitForURL(address);
  await page.waitForFunction(() => document.activeElement?.matches('[data-squad-link]'));
  assert.equal(await text.innerText(), groupCount(possible) + '묶음 · ' + possible.length + '편성 · 2명 고정');
  await checkFit(page);
}

async function beforeScript(browser, url, script, exercise) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  let resume;
  const hold = new Promise(resolve => { resume = resolve; });
  try {
    // Exercise the server-rendered controls before the matching defer script runs.
    await page.route(script, async route => {
      await hold;
      await route.continue();
    });
    const requested = page.waitForRequest(script);
    await page.goto(url, { waitUntil: 'commit' });
    await requested;
    await exercise(page, resume);
  } finally {
    resume();
    await page.close();
  }
}

async function checkStartup(browser, base) {
  const url = new URL('games/wuwa/endgame/index.html', base).href;
  await beforeScript(browser, url, /\/site\/endgame\.js(?:\?|$)/, async (page, resume) => {
    await page.locator('[data-mode="matrix"] h2').waitFor({ state: 'attached' });
    const titles = () => page.locator('.eg-panel:visible h2').allInnerTexts();
    assert.deepEqual(await titles(), ['역경의 탑']);
    for (const mode of ['toa', 'matrix']) {
      await page.locator('[data-eg-tab="' + mode + '"]').press('Enter');
      await page.waitForURL(url + '#' + mode, { waitUntil: 'commit' });
      assert.deepEqual(await titles(), [modes.wuwa.find(m => m.id === mode).title]);
    }
    resume();
    await page.locator('[data-eg-ready]').waitFor();
    assert.deepEqual(await titles(), ['종말 매트릭스']);
    await page.locator('[data-eg-tab="whiwa"]').press('Enter');
    assert.deepEqual(await titles(), ['죽음의 노래와 바닷속 폐허']);
    await page.goBack();
    await page.locator('[data-eg-tab="matrix"][aria-current="page"]').waitFor();
    assert.deepEqual(await titles(), ['종말 매트릭스']);
  });
  const equipment = new URL('tools/genshin-equipment/index.html?q=old', base).href;
  await beforeScript(browser, equipment, /\/site\/equipment\.js(?:\?|$)/, async (page, resume) => {
    const input = page.locator('[data-equipment-query]');
    const name = '달을 엮는 밤노래';
    await input.fill(name);
    resume();
    await page.waitForLoadState('domcontentloaded');
    assert.equal(await input.inputValue(), name);
    assert.equal(new URL(page.url()).searchParams.get('q'), name);
    const items = page.locator('[data-equipment-item]:visible');
    assert.equal(await items.count(), 1);
    assert.equal(await items.getAttribute('data-equipment-item'), 'set-15042');
    await page.reload();
    assert.equal(await input.inputValue(), name);
    assert.equal(await items.count(), 1);
  });
}

async function checkEndgame(page, base) {
  for (const [game, list] of Object.entries(modes)) {
    await page.goto(new URL('games/' + game + '/index.html', base).href);
    await page.locator('[data-endgame-link]').click();
    await page.locator('[data-eg-ready]').waitFor();
    for (const mode of list) {
      if (list.length > 1) await page.locator('[data-eg-tab="' + mode.id + '"]').press('Enter');
      const panel = page.locator('.eg-panel:visible');
      assert.equal(await panel.count(), 1);
      assert.equal(await panel.locator('h2').innerText(), mode.title);
      if (mode.score) {
        await panel.locator('.eg-tracker summary').click();
        await panel.locator('input').first().fill('0');
        await panel.locator('select').selectOption(String(mode.score.star[1]));
        assert.equal(await panel.locator('input:visible').count(), 3);
        if (mode.id === 'fiction') {
          await panel.locator('input').first().fill('40000');
          assert.match(await panel.locator('output').innerText(), /59,000점 필요/);
        }
      }
      await checkFit(page);
    }
    if (game === 'zzz') {
      await page.locator('.eg-panel:visible .eg-action').click();
      await page.locator('[data-zzz-room-mode="trial"][aria-pressed="true"]:visible').waitFor();
    }
  }
  await page.goto(new URL('games/hsr/endgame/index.html#shadow', base).href);
  await page.locator('[data-mode="shadow"] .eg-round[open] .eg-members a').first().click();
  await page.locator('[data-catalog-return]').first().click();
  await page.locator('[data-mode="shadow"]:visible').waitFor();
  await page.goto(new URL('games/hsr/endgame/index.html?round=hsr-47-memory-of-chaos#memory', base).href);
  await page.locator('[data-event="hsr-47-memory-of-chaos"][open]').waitFor();
  const current = () => page.locator('[data-mode="memory"] [data-state="진행 중"]').getAttribute('data-event');
  assert.equal(await current(), 'hsr-46-memory-of-chaos-survival');
  await page.clock.setFixedTime(new Date('2026-12-14T05:00:00+09:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await current(), 'hsr-47-memory-of-chaos');
}

async function checkPreviews(page, base, tap) {
  await page.goto(new URL('games/hsr/index.html?view=character', base).href);
  const cards = page.locator('[data-character]:visible');
  const query = page.locator('[data-character-query]');
  assert.deepEqual((await cards.locator('.character-name').allTextContents()).slice(0, 3), ['개척자•종말', '반디•끝빛', '실향객']);
  await tap(page.locator('[data-character-path="finality"]'));
  assert.deepEqual(await cards.locator('.character-name').allTextContents(), ['개척자•종말', '반디•끝빛']);
  await tap(page.locator('[data-show-upcoming]'));
  assert.equal(await cards.count(), 0);
  await tap(page.locator('[data-show-upcoming]'));
  await tap(page.locator('[data-character-path="finality"]'));
  for (const [word, name] of [['반디 이격', '반디•끝빛'], ['미샤이격', '실향객'], ['종척자', '개척자•종말']]) {
    await query.fill(word);
    assert.deepEqual(await cards.locator('.character-name').allTextContents(), [name]);
    await cards.locator('img').evaluateAll(images => Promise.all(images.map(i => i.decode())));
    const detail = await cards.first().evaluate(a => a.href);
    await tap(cards.first());
    await page.waitForURL(detail);
    await page.locator('.profile-preview').waitFor();
    assert.equal(await page.locator('h1').innerText(), name);
    assert.match(await page.locator('.character-release').innerText(), /5\.0 미출시/);
    assert.equal(await page.locator('#preview-cone, .profile-release-date').count(), 0);
    await checkFit(page);
    await tap(page.locator('[data-catalog-return]'));
    await page.waitForFunction(q => document.querySelector('[data-character-query]')?.value === q, word);
  }
}

async function checkEquipment(page, base, tap) {
  for (const [game, word, id, character, build] of [
    ['genshin', '달을 엮는 밤노래', 'set-15042', 'lauma', 'silkenmoonsserenade'],
    ['nte', '디아볼로스', 'cartridge-3', 'daffodill', 'break'],
    ['wuwa', 'ㅎㅎㅅ', 'echo-6000223', 'lily', 'sonata-38-33111'],
  ]) {
    await page.goto(new URL('games/' + game + '/index.html', base).href);
    await checkFit(page);
    await tap(page.locator('[data-view=tool]'));
    const tool = page.locator('#catalog-tool [data-gear-tool]');
    const toolURL = await tool.evaluate(a => a.href);
    await tap(tool);
    await page.waitForURL(toolURL, { waitUntil: 'domcontentloaded' });
    const search = page.locator('[data-equipment-query]');
    await search.fill(word);
    const item = page.locator(`[data-equipment-item="${id}"]`);
    await item.scrollIntoViewIfNeeded();
    await item.locator('img').evaluate(img => img.decode());
    await tap(item);
    const card = page.locator(`[data-equipment-character="${character}"]`);
    await card.scrollIntoViewIfNeeded();
    await card.locator('.equipment-character img').evaluate(img => img.decode());
    await tap(card.locator('.gear-parts summary'));
    const slots = card.locator('.gear-parts img:visible');
    assert.ok(await slots.count() > 0, game + ' 역검색에서 추천 장비의 부위별 이미지를 표시합니다');
    await slots.evaluateAll(images => Promise.all(images.map(img=>img.decode())));
    await checkFit(page);
    await tap(card.locator('.gear-parts summary'));
    const link = card.locator(`.equipment-recommendations a[href$="?build=${build}#equipment"]`);
    await link.scrollIntoViewIfNeeded();
    const y = (await link.boundingBox()).y;
    const detail = await link.evaluate(a => a.href);
    await tap(link);
    await page.waitForURL(detail);
    const panel = page.locator('#equipment [data-build-panel]:visible');
    await page.locator(`#build-equipment-${build}:visible`).waitFor();
    assert.equal(await panel.getAttribute('data-build-panel'), build);
    await checkFit(page);
    if (game === 'wuwa') {
      assert.equal(await panel.locator('[data-echo-pattern]').getAttribute('data-echo-pattern'), '33111');
      assert.match(await panel.innerText(), /합계 9\/12/);
      await page.locator('#equipment [data-build-choice="sonata-38"]').press('Enter');
      assert.equal(await panel.locator('[data-echo-pattern]').getAttribute('data-echo-pattern'), '43311');
      assert.deepEqual(await panel.locator('.profile-gear-slot-label').allTextContents().then(a => a.map(s => s.match(/(\d)코/)[1])), ['3', '4', '3', '1', '1']);
      assert.equal(await page.locator('#targets [data-build-panel]:visible').getAttribute('data-build-panel'), 'sonata-38');
      await page.reload();
      await panel.locator('[data-echo-pattern="43311"]').waitFor();
      await checkFit(page);
    }
    await page.waitForFunction(() => document.querySelector('[data-catalog-return]')?.textContent.includes('장비 역검색'));
    await tap(page.locator('[data-catalog-return]'));
    await page.waitForFunction(q => document.querySelector('[data-equipment-query]')?.value === q, word);
    await page.waitForFunction(() => !!document.activeElement?.dataset.equipmentLink);
    assert.equal(await item.getAttribute('aria-pressed'), 'true');
    assert.ok(Math.abs((await link.boundingBox()).y - y) < 16, game + ' 장비 복귀 위치');
  }
  await page.goto(new URL('games/wuwa/characters/jinhsi/index.html?build=sonata-5-44111#targets', base).href);
  assert.match(await page.locator('#targets [data-build-panel]:visible').innerText(), /44111.*3체인.*미확인.*43311.*0체인/);
  assert.equal(await page.locator('#targets table:visible').count(), 0);
  await tap(page.locator('#targets [data-build-choice="sonata-5"]'));
  assert.equal(await page.locator('#targets table:visible').count(), 1);
  await checkFit(page);
}

async function verifyGameExtras(browser, base = local) {
  await checkStartup(browser, base);
  for (const [width, colorScheme] of [[320,'dark'], [390,'light'], [1280,'light'], [1280,'dark']]) {
    const hasTouch = width < 768;
    const context = await browser.newContext({ colorScheme, hasTouch, viewport: { width, height: width === 320 ? 568 : 870 }, offline: base.startsWith('file:') });
    const page = await context.newPage();
    page.setDefaultTimeout(base.startsWith('file:') ? 6000 : 30000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', res => { if (res.status() >= 400) errors.push(res.url()); });
    const tap = node => hasTouch ? node.tap() : node.click();
    try {
      await page.clock.setFixedTime(new Date('2026-12-12T12:00:00+09:00'));
      await checkDraws(page, base, tap);
      await checkHubs(page, base, tap);
      for (const game of ['zzz','genshin','wuwa','nte']) await checkParties(page, base, game, tap);
      await checkEndgame(page, base);
      await checkPreviews(page, base, tap);
      await checkEquipment(page, base, tap);
      assert.deepEqual(errors, []);
      console.log('PASS', width, colorScheme, `6게임 자료실·도구 복귀, 뽑기·페이백·교차 저장, 파티 복합 필터와 복귀, 엔드 ${Object.values(modes).flat().length}종·회차 경계, 5.0 예고, 장비·에코·복귀`);
    } catch (err) {
      console.error(width, colorScheme, page.url(), errors);
      throw err;
    } finally { await context.close(); }
  }
}
if (require.main === module) {
  (async () => {
    const browser = await require('playwright').chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try { await verifyGameExtras(browser, process.argv[2]); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
module.exports = { verifyGameExtras, checkHubs, checkParties };
