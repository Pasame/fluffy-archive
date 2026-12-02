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
      const badges = page.locator('[data-zzz-boss-card]:visible [data-zzz-boss-link]');
      const visibleBosses = () => badges.evaluateAll(links => links.map(link => link.dataset.zzzBossLink));
      const currentBadges = page.locator('[data-zzz-boss-card]:visible .zzz-atlas-badge:visible');
      const nextAssault = ['newborn-chain', 'scorched-phaethon', 'enemy-40012', 'integrated-kusarikku'];
      const shiyu = ['conqueror', 'miasmic-terror-raptor', 'miasmic-thracian'];
      assert.deepEqual(await visibleBosses(), listed.map(boss => boss.id));
      await toggle.check();
      assert.deepEqual(new Set(await visibleBosses()), new Set([...shiyu, 'infernal-revenant', 'kusarikku', 'scorched-phaethon', 'integrated-girtablullu']));
      assert.equal(await badges.count(), 7);
      assert.equal(await currentBadges.count(), 7);
      await clock.runFor(500);
      assert.deepEqual(new Set(await visibleBosses()), new Set([...shiyu, ...nextAssault]));
      await clock.resume();
      const badge = (id, variant) => page.locator(`[data-zzz-boss-card]:visible [data-zzz-boss-link="${id}"] .zzz-atlas-badge--${variant}:visible`);
      assert.match(await badge('conqueror', 'shiyu').innerText(), /^시유(?: 방어전)?(?:\s|$)/);
      assert.match(await badge('newborn-chain', 'trial').innerText(), /강습/);
      assert.match(await badge('integrated-kusarikku', 'despair').innerText(), /절망/);

      await search.fill('재탄생');
      assert.deepEqual(await visibleBosses(), ['newborn-chain']);
      const filtered = page.url();
      await activate(badges);
      await page.waitForURL(detail('newborn-chain'));
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '재탄생의 매듭·???');
      await page.reload();
      assert.equal(await page.locator('[data-zzz-boss-detail]').count(), 1);
      await page.goBack();
      await page.waitForURL(filtered);
      await search.waitFor();
      assert.equal(await search.inputValue(), '재탄생');
      assert.ok(await toggle.isChecked());
      await page.goForward();
      await page.waitForURL(detail('newborn-chain'));
      await activate(page.locator('[data-zzz-catalog-return]'));
      await page.waitForURL(filtered);
      await page.waitForFunction(() => document.activeElement?.dataset.zzzBossLink === 'newborn-chain');

      const legacyBoss = `${atlas}?q=%EC%BF%A0%EC%82%AC%EB%A6%AC%EC%BF%A0&current=1#kusarikku`;
      await page.goto(legacyBoss);
      await page.waitForURL(url => url.pathname === new URL(detail('kusarikku')).pathname && url.searchParams.get('current') === '1');
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '쿠사리쿠');
      await activate(page.locator('[data-zzz-catalog-return]'));
      await page.waitForURL(url => url.pathname === new URL(atlas).pathname && url.searchParams.get('q') === '쿠사리쿠');
      assert.equal(await visibleBosses().then(ids => ids.includes('kusarikku')), false, '3.3 쿠사리쿠와 3.4 융합은 별개 개체다');

      await page.goto(`${atlas}#da-20261202-despair-1`);
      await page.waitForURL(`${detail('integrated-kusarikku')}#da-20261202-despair-1`);
      assert.equal(await page.locator(':target').getAttribute('id'), 'da-20261202-despair-1');
      const comparison = page.locator('.zzz-atlas-affinity-comparison');
      assert.match(await comparison.locator('.zzz-atlas-affinity-panel').first().innerText(), /고정 약점\s*없음/);
      assert.match(await comparison.locator('.zzz-atlas-affinity-current:visible').innerText(), /이번 위험한 강습전[\s\S]*실제 보스 약점\s*불[\s\S]*실제 보스 저항\s*없음/);
      assert.ok(await comparison.locator('.zzz-atlas-affinity-current:visible a[href^="https:"]').count());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      // Expiry on an already-open page must also clear the filtered results, not just a reload.
      await page.goto(`${atlas}?current=1&q=%EC%9C%B5%ED%95%A9%C2%B7%EC%BF%A0%EC%82%AC%EB%A6%AC%EC%BF%A0`);
      assert.deepEqual(await visibleBosses(), ['integrated-kusarikku']);
      await clock.fastForward(now('2026-12-18T05:00:00').getTime() - now('2026-12-02T05:00:00').getTime());
      assert.ok(await page.locator('[data-zzz-boss-empty]').isVisible());
      assert.equal(await page.locator('[data-zzz-boss-count]').innerText(), '0종');
      assert.equal(await currentBadges.count(), 0);
      assert.equal(await toggle.isChecked(), true);
      await verifyBangboo(page, testUrl, activate);
      await verifySearch(page, testUrl, activate);
    } finally {
      await context.close();
    }
  }
  console.log('PASS 현행 보스 출현·기간 경계·상성 비교, 검색·토글 복원 및 이전 공유 해시, 방부 도감·선택 편성 왕복');
}

async function verifySearch(page, testUrl, activate) {
  await page.goto(testUrl('search/index.html'));
  const game = page.locator('[data-game-filter]');
  const kind = page.locator('[data-type-filter]');
  const query = page.locator('[data-query]');
  const cards = page.locator('a[data-entry]:visible');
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
  assert.match(await rec('54024').innerText(), /대표[\s\S]*몽유부[\s\S]*태양을 가져온 자/);
  await activate(active.locator('[data-formation-focus="pick:lead:1611"]'));
  assert.deepEqual(await members(), ['1611', '1621', '1661']);
  assert.equal(await bangboo.getAttribute('data-zzz-bangboo-team-id'), 'claret-roxy-robin');
  assert.equal(await rec('54024').count(), 0);
  assert.match(await rec('54025').innerText(), /대표[\s\S]*「폼폼」[\s\S]*로빈/);
  const shared = page.url();
  assert.equal(new URL(shared).searchParams.get('formation'), 'claret-roxy-robin');
  const profileLink = rec('54025').locator('a.zzz-bangboo-name');
  const sharedBangboo = await profileLink.evaluate(link => link.href);
  const partyUrl = new URL(sharedBangboo);
  assert.equal(partyUrl.pathname, new URL(detail('54025')).pathname);
  assert.equal(partyUrl.searchParams.get('party'), '1611,1621,1661');
  assert.equal(partyUrl.searchParams.get('boos'), '54025,53004');
  await Promise.all([page.waitForURL(sharedBangboo), activate(profileLink)]);
  assert.match(await fixedMechanic.innerText(), /로빈만으로도 추가 능력이 켜집니다/);
  assert.match(await page.locator('[data-zzz-bangboo-party-status]:visible').innerText(), /클라렛[\s\S]*록시[\s\S]*로빈[\s\S]*충족합니다/);
  const pasted = await page.context().newPage();
  try {
    await pasted.goto(sharedBangboo);
    assert.match(await pasted.locator('[data-zzz-bangboo-party-status]:visible').innerText(), /클라렛[\s\S]*록시[\s\S]*로빈[\s\S]*충족합니다/);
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
