const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const archive = require('../site/zzz-boss-teams.json');
const supplement = require('../site/zzz-boss-atlas-rotations.json');
const { entries: bangboos } = require('../site/zzz-bangboo.json');

const bosses = [...archive.bosses, ...supplement.bosses];
const rotations = [...archive.rotations, ...supplement.rotations];
const documented = new Set(supplement.historyAppearances.filter(row => ['shiyu-defense', 'deadly-assault'].includes(row.mode)).map(row => row.bossId));
for (const rotation of rotations.filter(row => ['shiyu-critical', 'deadly-assault'].includes(row.kind))) {
  for (const battle of rotation.battles) if (battle.bossId) documented.add(battle.bossId);
}
const listed = bosses.filter(boss => documented.has(boss.id));

async function verifyFieldGuide(browser, qaContext, testUrl) {
  const atlas = testUrl('games/zzz/bosses/index.html');
  const detail = id => testUrl(`games/zzz/bosses/${id}/index.html`);
  for (const [width, colorScheme] of [[320, 'light'], [390, 'dark'], [1280, 'light']]) {
    const context = await qaContext(browser, { viewport: { width, height: 800 }, colorScheme, hasTouch: width < 768, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const activate = control => width < 768 ? control.tap() : control.press('Enter');
      const now = kst => new Date(kst + '+09:00');
      const clock = page.clock;
      await clock.install({ time: now('2026-12-02T04:00:00.000') });
      await clock.pauseAt(now('2026-12-02T04:59:59.500'));
      await page.goto(atlas);
      const toggle = page.getByRole('checkbox', { name: /현재 시유·강습 보스만/ });
      const search = page.locator('[data-zzz-boss-search]');
      const strip = page.locator('[data-zzz-current-strip]');
      const current = strip.locator('[data-zzz-current-card]:visible');
      const history = page.locator('[data-zzz-boss-card]:visible [data-zzz-boss-link]');
      const ids = links => links.evaluateAll(links => links.map(link => link.dataset.zzzBossLink));
      const nextAssault = ['newborn-chain', 'scorched-phaethon', 'enemy-40012', 'integrated-kusarikku'];
      const shiyu = ['conqueror', 'miasmic-terror-raptor', 'miasmic-thracian'];
      const nextShiyu = ['enemy-30056', 'enemy-930169', 'airspace-sentinel'];
      const prior = [...shiyu, 'infernal-revenant', 'kusarikku', 'scorched-phaethon', 'integrated-girtablullu'];
      assert.deepEqual(await ids(current), prior);
      assert.deepEqual((await ids(history)).sort(), listed.filter(boss => !prior.includes(boss.id)).map(boss => boss.id).sort());
      await toggle.check();
      assert.deepEqual(await ids(current), prior);
      assert.equal(await history.count(), 0);
      await clock.runFor(500);
      assert.deepEqual(await ids(current), [...shiyu, ...nextAssault]);
      await clock.resume();
      assert.deepEqual(await current.locator('.zzz-atlas-badge').allTextContents(), ['시유·1', '시유·2', '시유·3', '강습·1', '강습·2', '강습·3', '절망']);
      assert.deepEqual(await current.locator('.zzz-atlas-badge').evaluateAll(labels =>
        labels.map(label => getComputedStyle(label).backgroundColor)),
        ['rgb(24, 76, 158)', 'rgb(24, 76, 158)', 'rgb(24, 76, 158)', 'rgb(154, 57, 8)', 'rgb(154, 57, 8)', 'rgb(154, 57, 8)', 'rgb(170, 37, 54)']);
      const [stripScroll, stripWidth, rows] = await strip.evaluate(node => [
        node.scrollWidth, node.clientWidth, new Set([...node.children].map(slot => slot.getBoundingClientRect().top)).size,
      ]);
      assert.equal(rows, width <= 760 ? 2 : 1);
      assert.ok(stripScroll <= stripWidth + 1, '회차의 모든 방을 가로 이동 없이 확인');
      const positions = await current.evaluateAll(items => items.map(n => n.getBoundingClientRect().top));
      assert.equal(new Set(positions.slice(0,3)).size,1);
      assert.equal(new Set(positions.slice(3)).size,1);
      assert.equal(positions[3] > positions[0],width <= 760);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      const despairUrl = detail('integrated-kusarikku') + '#da-20261202-despair-1';
      const despair = current.last();
      await despair.scrollIntoViewIfNeeded();
      const originalLeft = await strip.evaluate(node => node.scrollLeft);
      assert.equal(originalLeft,0);
      await Promise.all([page.waitForURL(despairUrl), activate(despair)]);
      const target = page.locator(':target');
      assert.equal(await target.getAttribute('id'), 'da-20261202-despair-1');
      assert.match(await target.locator('.zzz-boss-traits').first().innerText(), /실제 보스 약점\s*불[\s\S]*실제 보스 저항\s*없음/);
      assert.match(await page.locator('.zzz-atlas-affinity-panel:visible').last().innerText(), /고정 약점\s*없음/);
      await Promise.all([page.waitForURL(url => url.searchParams.get('current') === '1' && url.pathname === new URL(atlas).pathname),
        activate(page.locator('[data-zzz-catalog-return]'))]);
      await page.waitForFunction(left => document.activeElement?.dataset.zzzBossLink === 'integrated-kusarikku'
        && Math.abs(document.querySelector('[data-zzz-current-strip]').scrollLeft - left) <= 3, originalLeft);

      await toggle.uncheck();
      assert.deepEqual((await ids(history)).sort(), listed.filter(boss => ![...shiyu, ...nextAssault].includes(boss.id)).map(boss => boss.id).sort());
      await toggle.check();

      await search.fill('재탄생');
      assert.deepEqual(await ids(current), ['newborn-chain']);
      const filtered = page.url();
      const newborn = detail('newborn-chain') + '#da-20261202-trial-1';
      await activate(current);
      await page.waitForURL(newborn);
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '재탄생의 매듭·???');
      await page.reload();
      assert.equal(await page.locator('[data-zzz-boss-detail]').count(), 1);
      await page.goBack();
      await page.waitForURL(filtered);
      await search.waitFor();
      assert.equal(await search.inputValue(), '재탄생');
      assert.ok(await toggle.isChecked());
      await page.goForward();
      await page.waitForURL(newborn);
      await activate(page.locator('[data-zzz-catalog-return]'));
      await page.waitForURL(filtered);
      await page.waitForFunction(() => document.activeElement?.dataset.zzzBossLink === 'newborn-chain');

      const legacyBoss = `${atlas}?q=%EC%BF%A0%EC%82%AC%EB%A6%AC%EC%BF%A0&current=1#kusarikku`;
      await page.goto(legacyBoss);
      await page.waitForURL(url => url.pathname === new URL(detail('kusarikku')).pathname && url.searchParams.get('current') === '1');
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '쿠사리쿠');
      await activate(page.locator('[data-zzz-catalog-return]'));
      await page.waitForURL(url => url.pathname === new URL(atlas).pathname && url.searchParams.get('q') === '쿠사리쿠');
      assert.deepEqual(await ids(current), ['integrated-kusarikku'], '3.3 쿠사리쿠와 3.4 융합은 별개 개체다');

      await page.goto(`${atlas}#da-20261202-despair-1`);
      await page.waitForURL(despairUrl);
      assert.equal(await page.locator(':target').getAttribute('id'), 'da-20261202-despair-1');
      const comparison = page.locator('.zzz-atlas-affinity-comparison');
      assert.match(await comparison.locator('.zzz-atlas-affinity-panel:visible').last().innerText(), /고정 약점\s*없음/);
      assert.match(await comparison.locator('.zzz-atlas-affinity-current:visible').innerText(), /이번 위험한 강습전[\s\S]*실제 보스 약점\s*불[\s\S]*실제 보스 저항\s*없음/);
      assert.equal(await comparison.locator('.zzz-atlas-affinity-current:visible a[href^="https:"]').count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      // Verify that the same tab switches to the next three rooms, leaving the fourth frontier in history.
      await page.goto(atlas);
      await clock.fastForward(now('2026-12-11T05:00:00').getTime() - now('2026-12-02T05:00:00').getTime());
      assert.deepEqual(await ids(current), [...nextShiyu, ...nextAssault]);
      assert.ok((await ids(history)).includes('haytor'));
      await page.goto(atlas + '#sd-20261211-5-1');
      await page.waitForURL(detail('enemy-30056') + '#sd-20261211-5-1');
      assert.equal(await page.locator(':target').getAttribute('id'), 'sd-20261211-5-1');

      // Expiry on an already-open page must also clear the filtered results, not just a reload.
      await page.goto(`${atlas}?current=1&q=%EC%9C%B5%ED%95%A9%C2%B7%EC%BF%A0%EC%82%AC%EB%A6%AC%EC%BF%A0`);
      assert.deepEqual(await ids(current), ['integrated-kusarikku']);
      assert.equal(await history.count(), 0);
      await clock.fastForward(now('2026-12-18T05:00:00').getTime() - now('2026-12-11T05:00:00').getTime());
      assert.ok(await page.locator('[data-zzz-boss-empty]').isVisible());
      assert.equal(await page.locator('[data-zzz-boss-count]').innerText(), '0종');
      assert.equal(await current.count(), 0);
      assert.equal(await toggle.isChecked(), true);
      await toggle.uncheck();
      assert.deepEqual(await ids(history), ['integrated-kusarikku']);
      await search.fill('');
      const secondAssault = ['newborn-chain', 'enemy-30042', 'enemy-40006', 'enemy-40014'];
      assert.deepEqual(await ids(current), [...nextShiyu, ...secondAssault]);
      await clock.fastForward(now('2026-12-25T05:00:00').getTime() - now('2026-12-18T05:00:00').getTime());
      const shiyu2 = ['enemy-30015', 'enemy-30056', 'miasmic-thracian'];
      assert.deepEqual(await ids(current), [...shiyu2, ...secondAssault]);
      await clock.fastForward(now('2027-01-01T05:00:00').getTime() - now('2026-12-25T05:00:00').getTime());
      assert.deepEqual(await ids(current), shiyu2);
      await clock.fastForward(now('2027-01-08T05:00:00').getTime() - now('2027-01-01T05:00:00').getTime());
      assert.equal(await history.count(), listed.length);
      assert.equal(await current.count(), 0);
      await verifyBangboo(page, testUrl, activate);
      await verifySearch(page, testUrl, activate);
      await clock.setSystemTime(now('2026-12-03T16:00:00'));
      await verifyArchiveUpdates(page, testUrl, activate);
    } finally {
      await context.close();
    }
  }
  const staticContext = await qaContext(browser, { javaScriptEnabled: false });
  try {
    const page = await staticContext.newPage();
    await page.goto(testUrl('games/zzz/agents/1031/index.html'));
    const allEncounters = page.locator('[data-zzz-agent-history]');
    assert.match(await allEncounters.locator('summary').textContent(), /전체 회차/);
    assert.ok(await allEncounters.locator('a[data-agent-boss-kind="pair"]').count());
    await page.goto(atlas);
    assert.equal(await page.locator('[data-zzz-boss-card]:visible').count(), listed.length);
    assert.equal(await page.locator('[data-zzz-current-card]:visible').count(), 0);
    assert.equal(await page.locator('[data-zzz-boss-tools]:visible').count(), 0);
    await page.locator('[data-zzz-boss-card] [data-zzz-boss-link="integrated-kusarikku"]').click();
    await page.waitForURL(detail('integrated-kusarikku'));
    assert.match(await page.locator('.zzz-atlas-affinity-panel:visible').innerText(), /고정 약점\s*없음/);
    await page.goto(detail('integrated-kusarikku') + '#da-20261202-despair-1');
    assert.match(await page.locator(':target .zzz-boss-traits').first().innerText(), /실제 보스 약점\s*불/);
  } finally {
    await staticContext.close();
  }
  console.log('PASS 현행 보스 7슬롯·기간 경계·회차 상성, 검색·가로 위치 복원·이전 공유 해시·정적 목록, 방부 선택 편성 왕복');
}

async function verifySearch(page, testUrl, activate) {
  await page.goto(testUrl('search/index.html'));
  const game = page.locator('[data-game-filter]');
  const kind = page.locator('[data-type-filter]');
  const query = page.locator('[data-query]');
  const cards = page.locator('a[data-entry]:visible');
  for (const [text, path] of [
    ['트리거', '/agents/1361/index.html'], ['「트리거」', '/agents/1361/index.html'],
    ['아하속도계산기', '/tools/aha/index.html'], ['장비역검색', '/tools/hsr-equipment/index.html'],
  ]) {
    await query.fill(text);
    assert.ok((await cards.first().getAttribute('href')).endsWith(path), `${text} 이름 검색`);
  }
  await query.fill('카프카');
  assert.deepEqual(new Set(await cards.evaluateAll(nodes => nodes.slice(0, 2).map(node => node.dataset.game))), new Set(['hsr', 'zzz']));
  await query.fill('ㅌㄹㄱ');
  assert.ok((await cards.first().getAttribute('href')).endsWith('/agents/1361/index.html'));
  await kind.selectOption('bangboo');
  assert.ok(await cards.and(page.locator('[href$="/bangboo/54019/index.html"]')).count(), '관련 방부는 초성으로도 찾을 수 있다');
  await game.selectOption('zzz');
  await kind.selectOption('boss');
  await query.fill('제인 도');
  assert.equal(await cards.and(page.locator('[href$="/bosses/enemy-30022/index.html"]')).count(), 0, '스토리 전용 제인 도는 검색에서 제외한다');
  await query.fill('ㅋㅅㄹㅋ');
  const old = cards.and(page.locator('[href$="/bosses/kusarikku/index.html"]'));
  const filteredBoss = url => url.pathname === new URL(testUrl('search/index.html')).pathname &&
    url.searchParams.get('q') === 'ㅋㅅㄹㅋ' && url.searchParams.get('game') === 'zzz' &&
    url.searchParams.get('kind') === 'boss';
  await page.waitForURL(filteredBoss);
  await Promise.all([page.waitForURL(testUrl('games/zzz/bosses/kusarikku/index.html')), activate(old)]);
  await Promise.all([page.waitForURL(filteredBoss), activate(page.locator('[data-zzz-catalog-return]'))]);
  await page.waitForFunction(() => document.activeElement?.getAttribute('href')?.endsWith('/bosses/kusarikku/index.html'));
  assert.equal(await query.inputValue(), 'ㅋㅅㄹㅋ');
  assert.equal(await kind.inputValue(), 'boss');
  await game.selectOption('hsr');
  assert.equal(await cards.count(), 0, '젠레스 보스를 스타레일 검색에 섞지 않는다');
  await game.selectOption('zzz');
  await kind.selectOption('bangboo');
  await query.fill('ㅍㅍ');
  const fans = cards.and(page.locator('[href$="/bangboo/54010/index.html"]'));
  assert.equal(await fans.count(), 1);
  await Promise.all([page.waitForURL(testUrl('games/zzz/bangboo/54010/index.html')), activate(fans)]);
  assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /팬팬/);
}

async function verifyArchiveUpdates(page, testUrl, activate) {
  await page.goto(testUrl('index.html'));
  const roundId = 'zzz-34-deadly-assault-20261202';
  const filters = page.locator('.calendar-filters-toggle');
  if (await filters.isVisible()) await activate(filters);
  await activate(page.locator('[data-calendar-type="endgame"]'));
  await activate(page.locator(`[data-calendar-event="${roundId}"]`));
  const battles = page.locator('[data-calendar-tooltip] a.calendar-battle-link');
  assert.equal(await battles.count(), 4);
  await activate(battles.first());
  await page.waitForURL(url => url.hash === '#da-20261202-trial-1');
  assert.equal(await page.locator(':target').getAttribute('id'), 'da-20261202-trial-1');

  await page.goto(testUrl('games/zzz/bosses/index.html') + '#zzz-room-planner');
  const planner = page.locator('[data-zzz-room-planner]');
  // Flush the anchor focus and scroll while the rotation clock is paused.
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(40);
  const rooms = planner.locator('[data-zzz-planner-room]');
  for (const mode of ['shiyu', 'trial']) {
    const tab = planner.locator(`[data-zzz-room-mode="${mode}"]`);
    await activate(tab);
    await planner.locator(`[data-zzz-room-mode="${mode}"][aria-pressed="true"]`).waitFor();
    assert.equal(await rooms.count(), 3);
    const members = await rooms.locator('a[aria-label$=" 육성 보기"]').evaluateAll(links => links.map(link => link.href));
    const buddies = await rooms.locator('[data-zzz-planner-bangboo]').evaluateAll(links => links.map(link => link.dataset.zzzPlannerBangboo));
    assert.equal(new Set(members).size, 9);
    assert.equal(new Set(buddies).size, 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const second = planner.locator('[data-zzz-room-control="select-2"]');
  await second.selectOption('promeia-anomaly');
  assert.equal(await rooms.nth(1).getAttribute('data-zzz-planner-team'), 'promeia-anomaly');
  await activate(planner.locator('[data-zzz-room-control="pin-2"]'));
  assert.equal(await second.inputValue(), '');

  await page.goto(testUrl('tools/hsr-teams/index.html'));
  await page.locator('[data-team-select="0"]').selectOption('hsr-jing-yuan-team');
  await page.locator('[data-team-select="1"]').selectOption('hsr-imbibitor-lunae-skill-points');
  const conflict = page.locator('[data-team-compare="1512"]');
  await activate(conflict.locator('summary'));
  assert.equal(await conflict.locator('[data-team-compare-side]').count(), 2);
  const choices = conflict.locator('[data-team-compare-side="1"]');
  assert.ok(await choices.locator('[data-team-compare-choice="1313"]').isDisabled());
  await activate(choices.locator('[data-team-compare-choice="1215"]'));
  assert.equal(await conflict.count(), 0);
  assert.ok(await page.locator('[data-team-half="1"] [data-team-edit="2"]').evaluate(node => node === document.activeElement));

  await page.goto(testUrl('tools/zzz-equipment/index.html'));
  const query = page.locator('[data-equipment-query]');
  await query.fill('별빛엔진');
  await activate(page.locator('[data-equipment-item="engine-13004"]'));
  const results = page.locator('[data-equipment-character]');
  assert.equal(await results.count(), 15);
  const link = results.first().locator('.equipment-recommendations a').first();
  const href = await link.getAttribute('href');
  const destination = new URL(href, page.url());
  await Promise.all([page.waitForURL(destination.href), activate(link)]);
  const engineId = destination.searchParams.get('w-engine');
  await page.locator(`[data-profile-option="${engineId}"][aria-pressed="true"]`).waitFor();
  await Promise.all([page.waitForURL(url => url.pathname.endsWith('/tools/zzz-equipment/index.html')),
    activate(page.getByRole('link', { name: /장비 역검색으로/ }).first())]);
  assert.equal(await query.inputValue(), '별빛엔진');
  await page.waitForFunction(expected => document.activeElement?.getAttribute('href') === expected, href);
}

async function verifyBangboo(page, testUrl, activate) {
  const list = testUrl('games/zzz/bangboo/index.html');
  const detail = id => testUrl(`games/zzz/bangboo/${id}/index.html`);
  await page.goto(testUrl('games/zzz/index.html'));
  await Promise.all([page.waitForURL(list), activate(page.locator('[data-zzz-catalog-tab="bangboo"]'))]);
  const group = rank => page.locator(`[data-zzz-bangboo-group="${rank}"]`);
  const fixedMechanic = page.locator('.zzz-bangboo-mechanic:not([data-zzz-bangboo-party-status])');
  for (const rank of ['S', 'A']) {
    const shown = await group(rank).locator('[data-zzz-bangboo-id]').evaluateAll(cards => cards.map(card => card.dataset.zzzBangbooId));
    const expected = bangboos.filter(item => item.rank === rank).sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(item => item.id);
    assert.deepEqual(shown, expected);
  }
  const search = page.getByRole('searchbox', { name: '방부 검색' });
  const ranks = page.getByRole('combobox', { name: '등급' });
  const mercury = group('S').locator('[data-zzz-bangboo-id="54019"]');
  if (page.viewportSize().width < 481) {
    const columns = await group('S').locator('ul').evaluate(list => getComputedStyle(list).gridTemplateColumns.split(' ').length);
    assert.equal(columns, 2);
  }
  for (const input of ['트리거', 'ㅌㄹㄱ', '0호엔비', '여진']) {
    await search.fill(input);
    assert.ok(await mercury.isVisible(), input);
  }
  await activate(mercury);
  await page.waitForURL(detail('54019'));
  const groups = page.locator('.zzz-bangboo-partner-group');
  assert.deepEqual(await groups.locator('h3').allTextContents(), ['방위군 2명 · 3★부터 1명', '여진 연계']);
  const trigger = groups.nth(1).locator('[data-zzz-bangboo-partner="1361"]');
  await activate(trigger);
  await page.waitForURL(testUrl('games/zzz/agents/1361/index.html'));
  await activate(page.locator('[data-zzz-catalog-return]'));
  await page.waitForURL(detail('54019'));
  await page.waitForFunction(() => document.activeElement?.dataset.zzzBangbooPartner === '1361'
    && document.activeElement.closest('.zzz-bangboo-partner-group')?.querySelector('h3')?.textContent === '여진 연계');
  await activate(page.locator('[data-zzz-catalog-return]'));
  await page.waitForURL(url => url.pathname === new URL(list).pathname && url.searchParams.get('bangboo') === '여진');
  assert.equal(await search.inputValue(), '여진');
  assert.ok(await mercury.isVisible());
  await ranks.selectOption('S');
  await search.fill('팬팬');
  const fans = group('S').locator('[data-zzz-bangboo-id="54010"]');
  const filtered = url => url.pathname === new URL(list).pathname
    && url.searchParams.get('bangbooRank') === 'S' && url.searchParams.get('bangboo') === '팬팬';
  // Playwright's cached URL can lag the same-document history update after fill().
  await page.waitForURL(filtered);
  assert.equal(await page.locator('[data-zzz-bangboo-status]').innerText(), '1종의 방부');
  await fans.scrollIntoViewIfNeeded();
  const originalTop = await fans.evaluate(card => card.getBoundingClientRect().top);
  await Promise.all([page.waitForURL(detail('54010')), activate(fans)]);
  assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /팬팬/);
  await activate(page.getByText('스킬·획득 정보', { exact: true }));
  assert.match(await fixedMechanic.innerText(), /AOD 한 명[\s\S]*75pt[\s\S]*22\.5%/);
  await Promise.all([page.waitForURL(filtered), activate(page.locator('[data-zzz-catalog-return]'))]);
  await page.waitForFunction(top => document.activeElement?.dataset.zzzBangbooId === '54010'
    && Math.abs(document.activeElement.getBoundingClientRect().top - top) <= 3, originalTop);
  assert.equal(await search.inputValue(), '팬팬');
  assert.equal(await ranks.inputValue(), 'S');
  await ranks.selectOption('A');
  assert.ok(await page.locator('[data-zzz-bangboo-empty]').isVisible());
  assert.equal(await page.locator('[data-zzz-bangboo-status]').innerText(), '0종의 방부');

  await page.goto(testUrl('games/zzz/agents/1661/index.html') + '#recommended-teams');
  const active = page.locator('[data-zzz-formation-active] [data-zzz-team]');
  const members = () => active.locator('[data-zzz-team-primary]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeamPrimary));
  const bangboo = active.locator('[data-zzz-bangboo-team]');
  const rec = id => bangboo.locator(`[data-zzz-bangboo-id="${id}"]`);
  assert.deepEqual(await members(), ['1601', '1621', '1661']);
  assert.equal(await bangboo.locator('a').count(), 1);
  assert.match(await rec('54024').innerText(), /몽유부[\s\S]*태양을 가져온 자 1명/);
  await activate(active.locator('[data-formation-focus="pick:lead:1611"]'));
  assert.deepEqual(await members(), ['1611', '1621', '1661']);
  assert.equal(await bangboo.getAttribute('data-zzz-bangboo-team-id'), 'claret-roxy-robin');
  assert.equal(await rec('54024').count(), 0);
  assert.equal(await bangboo.locator('a').count(), 1);
  assert.match(await rec('54025').getAttribute('aria-label'), /「폼폼」[\s\S]*로빈/);
  const shared = page.url();
  assert.equal(new URL(shared).searchParams.get('formation'), 'claret-roxy-robin');
  const profileLink = rec('54025');
  const sharedBangboo = await profileLink.evaluate(link => link.href);
  const partyUrl = new URL(sharedBangboo);
  assert.equal(partyUrl.pathname, new URL(detail('54025')).pathname);
  assert.equal(partyUrl.searchParams.get('party'), '1611,1621,1661');
  assert.equal(partyUrl.searchParams.get('boos'), '54025,53004');
  await Promise.all([page.waitForURL(sharedBangboo), activate(profileLink)]);
  await activate(page.getByText('스킬·획득 정보', { exact: true }));
  assert.match(await fixedMechanic.innerText(), /로빈만으로도 추가 능력이 켜집니다/);
  assert.match(await page.locator('[data-zzz-bangboo-party-status]:visible').innerText(), /클라렛[\s\S]*록시[\s\S]*로빈[\s\S]*편성 조건 충족/);
  const pasted = await page.context().newPage();
  try {
    await pasted.goto(sharedBangboo);
    assert.match(await pasted.locator('[data-zzz-bangboo-party-status]:visible').innerText(), /클라렛[\s\S]*록시[\s\S]*로빈[\s\S]*편성 조건 충족/);
    await pasted.getByText('다른 방부 비교', { exact:true }).click();
    const alt = pasted.locator('[data-zzz-bangboo-alternatives] [data-zzz-bangboo-id="53004"]');
    const next = new URL(await alt.evaluate(link => link.href));
    assert.equal(next.searchParams.get('party'), '1611,1621,1661');
    const bad = new URL(sharedBangboo);
    bad.searchParams.set('party', '1611,1611,1661');
    await pasted.goto(bad.href);
    assert.ok(await pasted.locator('[data-zzz-bangboo-party-status]').isHidden(), '중복 멤버로는 정확한 3인 조건을 표시하지 않는다');
  } finally {
    await pasted.close();
  }
  await Promise.all([page.waitForURL(shared), activate(page.locator('[data-zzz-catalog-return]'))]);
  assert.deepEqual(await members(), ['1611', '1621', '1661']);
  await page.reload();
  assert.deepEqual(await members(), ['1611', '1621', '1661']);
  assert.equal(await rec('54025').count(), 1);
  assert.equal(await rec('54024').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

module.exports = { bosses, listed, rotations, supplement, verifyFieldGuide };

if (require.main === module) {
  const { chromium } = require('playwright');
  const base = process.argv[2] || process.env.QA_HTTP_ORIGIN;
  const origin = base && new URL(base).origin;
  const testUrl = relative => base ? new URL(relative, base).href : pathToFileURL(path.join(__dirname, '..', relative)).href;
  const qaContext = async (browser, options) => {
    const context = await browser.newContext({ ...options, offline: !origin });
    if (origin) await context.route(/^https?:/, route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    return context;
  };
  const run = async () => {
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try { await verifyFieldGuide(browser, qaContext, testUrl); }
    finally { await browser.close(); }
  };
  run().catch(error => { console.error(error); process.exitCode = 1; });
}
