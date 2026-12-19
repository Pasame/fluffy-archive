const assert = require('node:assert/strict');
const path = require('node:path');
const { agents: battleAgents, announced: publicityAgents } = require('../site/zzz-agents.json');
const { catalogAgents: agents } = require('../site/zzz-agents.cjs');
const { releases } = require('../site/zzz-agent-releases.json');
const { profileClassificationRow } = require('./character-guides.cjs');

async function verifyZzzAgents(page, width, home) {
  const originalViewport = page.viewportSize();
  if (width === 320) await page.setViewportSize({ width, height: 568 });
  const touch = width < 768;
  const activate = control => touch ? control.tap() : control.click();
  const follow = (link, pathname) => Promise.all([
    page.waitForURL(url => url.pathname.endsWith(pathname)),
    activate(link),
  ]);
  const maybeCapture = async name => {
    if (process.env.QA_SCREENSHOTS_DIR) {
      await page.screenshot({ path: path.join(process.env.QA_SCREENSHOTS_DIR, `zzz-${name}-${width}.png`) });
    }
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto(home);
  await follow(page.locator('.game-card[href*="/zzz/"]'), '/games/zzz/index.html');
  const cards = page.locator('[data-agent]');
  const visible = page.locator('[data-agent]:visible');
  const visibleNames = () => visible.locator('.character-name').allTextContents();
  await page.waitForFunction(() => {
    const first = document.querySelector('[data-agent]:not([hidden]) img.character-portrait');
    return first?.complete && first.naturalWidth > 0;
  }, null, {timeout:8000});
  const photos = await cards.locator('img.character-portrait').evaluateAll(async images => Promise.all(images.map(async image => {
    // decode() alone never requests portraits far below the viewport.
    // Only the audit loads the entire collection at once.
    image.loading = 'eager';
    await image.decode();
    return image.naturalWidth > 0 && image.naturalHeight > 0;
  })));
  assert.equal(photos.length, agents.length);
  assert.ok(photos.every(Boolean));
  assert.equal(battleAgents.length, 65);
  assert.equal(publicityAgents.length, 2);
  const releaseNames = releases.flatMap(release => [...(release.S || []), ...(release.A || []), ...(release.special || [])]);
  const announced = agents.filter(agent => agent.releaseStatus === 'upcoming');
  assert.deepEqual((await visibleNames()).sort(), [...releaseNames, ...announced.map(agent => agent.name)].sort());
  assert.ok(await fits());
  const verifyFirstCard = async () => {
    for (const target of [cards.first().locator('.character-portrait'), cards.first().locator('.character-name')]) {
      const box = await target.boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width &&
        box.y + box.height <= page.viewportSize().height, '첫 화면에서 얼굴과 실제 이름 선택');
    }
  };
  await verifyFirstCard();
  assert.ok(await page.locator('#catalog-guide').isHidden());
  if (width === 320) {
    const twoLineHeader = await page.addStyleTag({content: `
      body { font-family: 'Malgun Gothic', system-ui, sans-serif; }
      .header-inner nav { flex-basis: 100%; justify-content: flex-end; }
      .game-title h1 { max-inline-size: 5em; }
    `});
    assert.ok(await page.locator('.game-title h1').evaluate(title => title.offsetHeight > parseFloat(getComputedStyle(title).lineHeight)));
    await verifyFirstCard();
    for (const target of await page.locator('.catalog-nav button, .catalog-nav a, .character-search input, #catalog-agents fieldset button:visible, .character-sort select').all()) {
      assert.ok((await target.boundingBox()).height >= 44, '320px 조작 영역은 44px 이상');
    }
    await twoLineHeader.evaluate(style => style.remove());
  }
  await maybeCapture('catalog');

  for (const agent of agents) {
    const tile = page.locator('[data-agent="' + agent.id + '"]');
    const destination = '/games/zzz/agents/' + agent.id + '/index.html';
    const catalogUrl = page.url();
    await Promise.all([
      page.waitForURL(url => url.pathname.endsWith(destination)),
      touch ? tile.tap() : tile.press('Enter'),
    ]);
    const profile = page.locator('[data-zzz-agent-profile="' + agent.id + '"]');
    assert.equal(await profile.locator('h1').innerText(), agent.name);
    const grade = agent.rank === '∞' ? '전용 등급 (∞)' : agent.rank + '급';
    const rank = profile.locator('.profile-header .character-rank-label');
    if (agent.rank) assert.equal(await rank.innerText(), grade);
    else assert.equal(await rank.count(), 0);
    assert.deepEqual(await profile.locator('.profile-header .character-traits .character-facet-label > span:last-child').allTextContents(),
      [agent.element, agent.specialty]);
    if (agent.rank) await profileClassificationRow(profile.locator('.profile-header'));
    const facts = await profile.locator('.zzz-profile-facts').innerText();
    assert.ok(facts.includes(agent.faction) && facts.includes(agent.released || '출시일 미정'), agent.name);
    if (!agent.released) {
      assert.match(await profile.locator('.zzz-profile-status').innerText(), /미출시|출시 예정/);
      assert.equal(await profile.locator('.zzz-profile-nav, .zzz-profile-facts time').count(), 0);
      if (agent.faction === 'AOD') assert.ok(await profile.locator('[data-zzz-profile-faction="factions-aod"]').isVisible());
      assert.ok((await profile.textContent()).includes(agent.summary));
    }
    const face = profile.locator('.zzz-profile-heading > img');
    assert.ok(await face.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    assert.ok(new URL(await face.getAttribute('src'), page.url()).pathname.endsWith('/' + agent.portrait));
    const guide = profile.locator('a[href*="/guides/zzz-first-squad/"]');
    assert.equal(await guide.count() > 0, Boolean(agent.guide), agent.name);
    if (agent.rankNote) assert.ok((await profile.textContent()).includes(agent.rankNote));
    assert.ok(await fits(), agent.name);
    if (agent.id === '1011') await maybeCapture('detail');
    if (agent.guide) {
      await follow(guide.first(), '/guides/' + agent.guide + '/index.html');
      assert.equal(await page.locator('h1').innerText(), '교활한 토끼굴로 배우는 첫 편성과 W-엔진');
      await page.goBack();
    }
    await Promise.all([page.waitForURL(catalogUrl), page.goBack()]);
    await page.waitForFunction(id => document.activeElement?.dataset.agent === id, agent.id);
  }

  const search = page.getByRole('searchbox', { name: '이름 또는 초성 검색' });
  const clear = page.getByRole('button', { name: '조건 초기화' });
  const sort = page.getByRole('combobox', { name: '정렬' });
  const collator = new Intl.Collator('ko');
  const byName = (a, b) => collator.compare(a.name.replace(/[「」]/g, ''), b.name.replace(/[「」]/g, ''));
  const releaseOrder = (a, b, direction) => direction * (Number(a.releaseStatus === 'upcoming') - Number(b.releaseStatus === 'upcoming'))
    || Number(Boolean(b.released)) - Number(Boolean(a.released))
    || direction * (a.released || '').localeCompare(b.released || '') || byName(a, b);
  for (const [value, order] of [
    ['release-desc', (a, b) => releaseOrder(a, b, -1)],
    ['release-asc', (a, b) => releaseOrder(a, b, 1)],
    ['name-desc', (a, b) => byName(b, a)],
    ['name-asc', byName],
  ]) {
    if (value !== 'release-desc') await sort.selectOption(value);
    assert.equal(await sort.inputValue(), value);
    assert.deepEqual(await visibleNames(), [...agents].sort(order).map(agent => agent.name));
  }
  for (const [query, expected] of [
    ['ㅅㅂㄹㅇ', ['세베리안 로웰', '이블린 슈발리에', '태양을 가져온 자']], ['네코마타', ['네코미야 마나']],
    ['선브링어', ['태양을 가져온 자']], ['카프카', ['카프카']], ['로빈', ['로빈']],
    ['ㅅㅂㄹㅇㄹㅇ', ['세베리안 로웰']],
    ['엔비', ['엔비 데마라', '0호·엔비']],
    ['ㅅㅅㄹㅇㄹㄹㅇ', ['세실리아 로레이']], ['Cecilia Lorei', ['세실리아 로레이']],
    ['휴기', ['휴기 허먼드']], ['Hugie Hermond', ['휴기 허먼드']],
  ]) {
    await search.fill(query);
    assert.deepEqual((await visibleNames()).sort(), expected.sort(), query);
  }
  await activate(clear);
  const facet = name => page.locator('#catalog-agents fieldset').getByRole('button', { name, exact: true });
  await activate(facet('전기'));
  await activate(facet('격파'));
  assert.deepEqual((await visibleNames()).sort(), ['엔비 데마라', '청의', '「트리거」'].sort());
  await activate(page.locator('[data-character-rarity="A"]'));
  assert.deepEqual(await visibleNames(), ['엔비 데마라']);
  await page.reload();
  assert.equal(await page.locator('[data-character-rarity="A"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await facet('전기').getAttribute('aria-pressed'), 'true');
  assert.equal(await facet('격파').getAttribute('aria-pressed'), 'true');
  await activate(facet('바람'));
  await activate(facet('지원'));
  assert.equal(await visible.count(), 0);
  assert.ok(await page.getByText('이 조건에 맞는 캐릭터가 없어요. 검색어나 필터를 바꿔 주세요.').isVisible());
  await activate(clear);
  assert.equal(await visible.count(), agents.length);
  assert.equal(await sort.inputValue(), 'name-asc');
  assert.ok(await page.locator('[data-character-filter-row]').evaluateAll(rows => rows.every(row => row.scrollLeft === 0)));
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  const catalogUrl = page.url();
  for (const [group, variant, id] of [['얼음', '서리', '1091'], ['에테르', '현묵', '1371'], ['물리', '서슬', '1431'], ['불', '요원', '1601']]) {
    assert.equal(await facet(variant).count(), 0);
    await activate(facet(group));
    const expected = agents.filter(agent => agent.element === group || agent.element === variant).map(agent => agent.name);
    assert.deepEqual((await visibleNames()).sort(), expected.sort(), group);
    assert.ok(await visible.locator('[data-zzz-icon-value="' + variant + '"]').isVisible(), variant);
    const legacy = new URL(catalogUrl);
    legacy.searchParams.set('element', variant);
    legacy.searchParams.set('rarity', '∞');
    await page.goto(legacy.href);
    assert.equal(await facet(group).getAttribute('aria-pressed'), 'true');
    assert.equal(await facet('S급').getAttribute('aria-pressed'), 'true');
    assert.ok(await visible.and(page.locator('[data-agent="' + id + '"]')).isVisible());
    assert.equal(new URL(page.url()).searchParams.get('element'), group);
    assert.equal(new URL(page.url()).searchParams.get('rarity'), 'S');
    await activate(clear);
  }
  assert.equal(await page.locator('[data-character-rarity="∞"]').count(), 0);
  await activate(facet('S급'));
  assert.deepEqual((await visibleNames()).sort(), agents.filter(agent => ['S','∞'].includes(agent.rank)).map(agent => agent.name).sort());
  const special = visible.and(page.locator('[data-agent="1551"]'));
  assert.ok(await special.locator('[data-zzz-icon-value="∞"]').isVisible());
  await special.press('Enter');
  await page.waitForURL(url => url.pathname.endsWith('/agents/1551/index.html'));
  const back = page.locator('[data-zzz-catalog-return]');
  await back.focus();
  await back.press('Enter');
  await page.waitForFunction(() => document.activeElement?.dataset.agent === '1551');
  assert.equal(await facet('S급').getAttribute('aria-pressed'), 'true');
  await activate(clear);
  const previews = page.getByRole('switch', {name: '미출시 포함'});
  await activate(previews);
  assert.deepEqual((await visibleNames()).sort(), releaseNames.sort());
  await page.reload();
  assert.equal(await previews.isChecked(), false);
  assert.ok(await page.locator('[data-agent="1651"]').isHidden());
  await activate(previews);
  assert.ok(await page.locator('[data-agent="1651"] .character-release').isVisible());
  for (const agent of publicityAgents) {
    await activate(facet(agent.element));
    await activate(facet(agent.specialty));
    const tile = visible.and(page.locator(`[data-agent="${agent.id}"]`));
    assert.ok(await tile.isVisible());
    await activate(facet('S급'));
    assert.equal(await tile.count(), 0, '미공개 등급을 S급에 넣지 않는다');
    await activate(clear);
  }
  await activate(page.getByRole('button', { name: '입문 가이드' }));
  await follow(page.locator('#catalog-guide .doc-card'), '/guides/zzz-first-squad/index.html');
  assert.equal(await page.locator('h1').innerText(), '교활한 토끼굴로 배우는 첫 편성과 W-엔진');
  if (width === 320) {
    const withoutScripts = await page.context().browser().newContext({
      javaScriptEnabled: false, offline: new URL(home).protocol === 'file:', viewport: {width, height: 568},
    });
    try {
      const fallback = await withoutScripts.newPage();
      await fallback.goto(new URL('games/zzz/index.html', home).href);
      const guide = fallback.locator('#catalog-guide .doc-card');
      assert.ok(await guide.isVisible());
      await Promise.all([
        fallback.waitForURL(url => url.pathname.endsWith('/guides/zzz-first-squad/index.html')),
        guide.click(),
      ]);
    } finally {
      await withoutScripts.close();
    }
  }
  await page.goto(home);
  await follow(page.locator('.game-card[href*="/hsr/"]'), '/games/hsr/index.html');
  assert.equal(await page.locator('h1').innerText(), '붕괴: 스타레일');
  assert.ok(await page.getByRole('button', { name: '캐릭터 육성' }).isVisible());
  assert.ok(await fits());
  if (width === 320) await page.setViewportSize(originalViewport);
}

module.exports = { verifyZzzAgents };
