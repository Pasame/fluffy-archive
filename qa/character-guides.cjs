const assert = require('node:assert/strict');

async function catalogLayout(page, selector) {
  const panel = page.locator(selector);
  assert.deepEqual(await panel.locator('[data-character-filter-row]').evaluateAll(rows =>
    rows.map(row => row.dataset.characterFilterRow)), ['element', 'path', 'rarity']);
  const grid = panel.locator('[data-character-grid]');
  const layout = await grid.evaluate(node => {
    const bounds = (card, key) => card.querySelector('.' + key).getBoundingClientRect();
    const rankByRow = new Map();
    for (const card of node.querySelectorAll('[data-character]:not([hidden])')) {
      const face = bounds(card, 'character-portrait');
      const name = bounds(card, 'character-name');
      const rank = bounds(card, 'character-rank');
      const traits = bounds(card, 'character-traits');
      const labels = [...card.querySelectorAll('.character-facet-label')].map(el => el.getBoundingClientRect());
      const release = card.querySelector('.character-release')?.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      const row = Math.round(box.top);
      if (rankByRow.has(row) && Math.abs(rankByRow.get(row) - rank.top) > 1) {
        throw Error('같은 줄의 등급 높이: ' + card.dataset.name);
      }
      rankByRow.set(row, rank.top);
      if (name.top + 1 < face.bottom || rank.top + 1 < name.bottom || traits.top + 1 < rank.bottom ||
          (release && release.top + 1 < traits.bottom) || labels.length !== 2 || Math.abs(labels[0].top - labels[1].top) > 1 ||
          labels.some(label => label.width === 0 || label.left < box.left || label.right > box.right)) {
        throw Error('카드 줄 배치: ' + card.dataset.name);
      }
    }
    const css = getComputedStyle(node);
    const face = bounds(node.querySelector('[data-character]'), 'character-portrait');
    return { columns: css.gridTemplateColumns, gap: css.gap, face: face.width };
  });
  return layout;
}

async function profileClassificationRow(heading) {
  const classification = heading.locator('.character-classification');
  const layout = await classification.evaluate(node => {
    const rows = [...node.querySelectorAll('.character-rank, .character-facet-label')];
    const rank = node.querySelector('.character-rank');
    const domOrder = rows.map(element => element === rank ? 'rank' : element.querySelector('.sr-only')?.textContent.trim());
    const boxes = rows.map(element => element.getBoundingClientRect());
    return { domOrder, boxes: boxes.map(({ top, bottom, left, right, width }) => ({ top, bottom, left, right, width })) };
  });
  assert.equal(layout.domOrder.length, 3);
  assert.equal(layout.domOrder[0], 'rank');
  assert.equal(layout.domOrder[1], '속성');
  assert.ok(['운명의 길', '특성'].includes(layout.domOrder[2]), JSON.stringify(layout.domOrder));
  const boxes = layout.boxes;
  assert.ok(boxes.every(box => box.width > 0));
  assert.ok(Math.max(...boxes.map(box => box.top)) < Math.min(...boxes.map(box => box.bottom)), '등급·속성·특성이 같은 시각적 줄에 위치한다');
  assert.ok(boxes.slice(1).every((box, i) => box.left >= boxes[i].right - 1), '등급→속성→특성은 시각 배치도 같고 겹치지 않는다');
}

async function verifyStarRailReturn(page, activate) {
  const catalog = page.locator('#catalog-character');
  const tile = catalog.locator('[data-name="에바네시아"]');
  await catalog.getByRole('searchbox').fill('ㅇㅂㄴㅅㅇ');
  for (const field of ['element', 'path', 'rarity']) {
    const value = await tile.getAttribute('data-' + field);
    await activate(catalog.locator('[data-character-' + field + '="' + value + '"]'));
  }
  const upcoming = catalog.getByRole('switch');
  if (page.viewportSize().width < 768) await upcoming.tap();
  else await upcoming.press('Space');
  assert.equal(await upcoming.isChecked(), false);
  await catalog.locator('select').selectOption('name-asc');
  const url = page.url();
  await tile.scrollIntoViewIfNeeded();
  const top = (await tile.boundingBox()).y;
  const offsets = () => catalog.locator('[data-character-filter-row]').evaluateAll(rows => rows.map(row => row.scrollLeft));
  const savedOffsets = await offsets();
  await activate(tile);
  await page.locator('#cones').waitFor();
  await activate(page.locator('#cones [data-cone-id]').nth(1));
  await activate(page.locator('.profile-nav a[href="#operations"]'));
  await activate(page.locator('[data-catalog-return]'));
  await page.waitForURL(url);
  await page.waitForFunction(() => document.activeElement?.dataset.name === '에바네시아');
  assert.equal(await catalog.getByRole('searchbox').inputValue(), 'ㅇㅂㄴㅅㅇ');
  assert.equal(await catalog.locator('select').inputValue(), 'name-asc');
  assert.equal(await catalog.getByRole('switch').isChecked(), false);
  assert.equal(await catalog.locator('fieldset button[aria-pressed="true"]').count(), 3);
  assert.deepEqual(await offsets(), savedOffsets);
  assert.ok(Math.abs((await tile.boundingBox()).y - top) <= 8, '원래 카드의 화면 위치');
}

async function verifyAnchoredParties(page, address, activate, touch) {
  const roundtrip = page.viewportSize().width === 390 && await page.evaluate(() => matchMedia('(prefers-color-scheme: light)').matches);
  const checkFocus = selector => page.waitForFunction(selector => document.activeElement?.matches(selector), selector);
  const openLink = async link => {
    const href = await link.evaluate(node => node.href);
    await Promise.all([page.waitForURL(href), activate(link)]);
  };
  const selectEvanescia = async () => {
    const controls = page.locator('#parties .guide-selector');
    const strategy = controls.locator('select').first();
    if (await strategy.isVisible()) await strategy.selectOption('환락');
    const dealer = controls.locator('.guide-leads button:visible').filter({hasText:'에바네시아'});
    if (await dealer.count()) await activate(dealer);
    return page.locator('#parties .guide-party-card');
  };
  if (roundtrip) {
    await page.goto(address('guides/hsr-huohuo/index.html#parties'));
    const evanescia = await selectEvanescia();
    const option = evanescia.locator('a[href*="party=hsr-evanescia-elation"][href*="slot=1503"]');
    assert.match(await evanescia.locator('[data-formation-current]').innerText(), /곽향/);
    assert.match(await page.locator('#parties .guide-selector select').last().locator('option:checked').textContent(), /펄 대체/);
    await openLink(option);
    assert.equal(new URL(page.url()).searchParams.get('member'), '1217');

    await page.goto(address('games/hsr/index.html?view=party&category=elation&pq=%EA%B3%BD%ED%96%A5'));
    const result = page.locator('#catalog-party [data-squad-id]:visible').filter({ hasText: '환락 하이퍼캐리' });
    assert.equal(await result.locator('option:checked').textContent(), '펄 대체 · 곽향');
    await openLink(result.locator('[data-party-open]'));
    const preview = new URL(page.url()).searchParams;
    assert.equal(preview.get('member'), null);
    assert.equal(preview.get('slot'), null);
    assert.equal(preview.get('lineup').split(',')[3], '1217');
    assert.equal(await page.locator('[data-member-id="1503"]:visible [data-member-preview]:visible').getAttribute('data-member-preview'), '1217');
    await activate(page.locator('[data-member-id="1503"]:visible [data-alternative-summary]'));
    await activate(page.locator('[data-member-id="1503"]:visible [data-party-option="1503"]'));
    assert.equal(await page.locator('[data-member-id="1503"]:visible [data-member-preview]:visible').getAttribute('data-member-preview'), '1503');
  }
  await page.goto(address('guides/hsr-trailblazer-elation/index.html#parties'));
  const rail = await selectEvanescia();
  const routes = page.locator('#parties .guide-selector select').last();
  const lineups = await routes.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.ok(lineups.includes('1505-8010-1511-1503') && lineups.includes('1505-1502-8010-1503'),
    '환락 개척자는 효광과 아하 각각의 자리에 들어갈 수 있다');
  await routes.selectOption('1505-1502-8010-1503');
  assert.equal(await rail.locator('[data-formation-current] .seat-open').count(),0);
  await openLink(rail.locator('[data-party-open][href*="slot=1511"]'));
  const team = page.locator('[data-party-preview="hsr-evanescia-elation"]');
  const locked = team.locator('[data-member-id="1511"]');
  assert.equal(await locked.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '8010');
  assert.equal(await locked.locator('[data-slot-alternatives]:visible, .portrait-options:visible').count(), 0);
  assert.equal(await locked.locator('[data-current-party-member]:visible').innerText(), '현재 캐릭터');
  assert.equal(await locked.locator('[data-member-preview]:visible a[href]').count(), 0, '고정한 자신의 육성을 다시 열지 않는다');
  const sustain = team.locator('[data-member-id="1503"]');
  await activate(sustain.locator('summary[data-alternative-summary]'));
  if (roundtrip) {
    const candidate = '[data-party-member="1503:candidate:1217"]';
    const original = page.url();
    await activate(sustain.locator(candidate).locator('img'));
    await page.waitForURL(address('guides/hsr-huohuo/index.html'));
    const back = page.locator('[data-catalog-return]');
    assert.match(await back.innerText(), /편성으로 돌아가기/);
    await activate(back);
    await page.waitForURL(original);
    await checkFocus(candidate);
    assert.equal(await sustain.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '1503', '후보 육성을 읽어도 선택은 바뀌지 않는다');
    assert.ok(await sustain.locator('[data-slot-alternatives]').evaluate(node => node.open));
  }
  await activate(sustain.locator('.replacement-character[data-party-option="1217"]'));
  const sharedHsr = page.url();
  assert.equal(new URL(sharedHsr).searchParams.get('lineup'), '1505,1502,8010,1217');
  if (roundtrip) {
    const selector = '[data-party-member="1503:roster:1217"]';
    const companion = sustain.locator(selector);
    await companion.scrollIntoViewIfNeeded();
    const originalTop = (await companion.boundingBox()).y;
    await activate(companion.locator('strong'));
    await page.waitForURL(address('guides/hsr-huohuo/index.html'));
    await page.goBack();
    await page.waitForURL(sharedHsr);
    await checkFocus(selector);
    assert.ok(Math.abs((await companion.boundingBox()).y - originalTop) <= 8);
    assert.equal(await sustain.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '1217');
  }
  await activate(team.locator('[data-party-reset]'));
  assert.equal(await locked.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '8010');
  assert.equal(await sustain.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '1503');

  await page.goto(address('games/zzz/agents/1661/index.html#recommended-teams'));
  const choices = page.locator('[data-zzz-formation]');
  const current = choices.locator('[data-zzz-formation-active] [data-zzz-team]');
  const members = box => box.locator('[data-zzz-team-primary]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeamPrimary));
  assert.deepEqual(await members(current), ['1601', '1621', '1661']);
  const firstReason = await current.locator(':scope > .zzz-team-reason').innerText();
  const claret = current.locator('[data-zzz-formation-seat="1601"] [data-zzz-formation-direct="lead"][data-formation-focus="pick:lead:1611"]');
  if (touch) {
    await claret.tap();
  } else {
    await claret.focus();
    await checkFocus('[data-formation-focus="pick:lead:1611"]');
    await page.keyboard.press('Enter');
  }
  assert.deepEqual(await members(current), ['1611', '1621', '1661']);
  assert.notEqual(await current.locator(':scope > .zzz-team-reason').innerText(), firstReason);
  assert.match(await current.locator('[data-slot-changes]').textContent(),/몽유부 1★ 해제/);
  const stun = current.locator('[data-zzz-formation-seat="1621"] [data-zzz-formation-open="stun"]');
  await activate(stun);
  const panel = current.locator('[data-zzz-formation-slot-panel="1621"]');
  const candidates = panel.locator('[data-formation-focus^="pick:stun:"]');
  const ids = await candidates.evaluateAll(nodes => nodes.map(node => node.dataset.formationFocus.split(':').at(-1)));
  assert.deepEqual(ids.filter(id => id !== '1621').sort(), ['1101', '1361', '1571']);
  if (!touch) {
    await candidates.first().focus();
    await page.keyboard.press('ArrowRight');
    await checkFocus('[data-formation-focus="' + await candidates.nth(1).getAttribute('data-formation-focus') + '"]');
  }
  const onPhone = await page.evaluate(()=>matchMedia('(max-width:640px)').matches);
  if (onPhone) {
    await activate(current.locator('dialog[open] .seat-dismiss'));
    assert.equal(await stun.getAttribute('aria-expanded'),'false');
  }
  assert.equal(await current.locator('[data-zzz-team-primary="1661"] a[href]').count(), 0);
  const sharedZzz = page.url();
  assert.equal(new URL(sharedZzz).searchParams.get('team'), 'claret-roxy-robin');
  assert.equal(new URL(sharedZzz).searchParams.get('formation'), 'claret-roxy-robin');
  const doubleShatter = choices.locator('[data-formation-focus="group:double-shatter"]');
  await activate(doubleShatter);
  assert.deepEqual(await members(current), ['1601', '1611', '1661']);
  assert.equal(await choices.locator('[data-zzz-team]:visible').count(), 1);
  await activate(choices.locator('[data-formation-focus="group:lead-shatter"]'));
  assert.deepEqual(await members(current), ['1611', '1621', '1661'], '같은 방문에서 방금 선택한 주력을 유지한다');
  if (!onPhone && (await stun.getAttribute('aria-expanded')) !== 'true') await activate(stun);
  if (roundtrip) {
    const selector = '[data-zzz-formation-active] [data-party-member="roster:2:1621"]';
    const companion = page.locator(selector);
    await companion.scrollIntoViewIfNeeded();
    const originalTop = (await companion.boundingBox()).y;
    await activate(touch ? companion.locator('img') : companion);
    await page.waitForURL(address('games/zzz/agents/1621/index.html?formation=claret-roxy-robin'));
    assert.deepEqual(await members(current), ['1611', '1621', '1661']);
    const back = page.locator('[data-zzz-catalog-return]');
    assert.match(await back.innerText(), /편성으로 돌아가기/);
    await activate(back);
    await page.waitForURL(sharedZzz);
    await checkFocus(selector);
    assert.ok(Math.abs((await companion.boundingBox()).y - originalTop) <= 8);
    assert.deepEqual(await members(current), ['1611', '1621', '1661']);
    assert.equal(await stun.getAttribute('aria-expanded'), String(!onPhone));
    const isolated = await page.context().newPage();
    try {
      await isolated.goto(sharedHsr);
      const selected = isolated.locator('[data-party-preview]:visible [data-member-preview]:visible');
      assert.deepEqual(await selected.evaluateAll(nodes => nodes.map(node => node.dataset.memberPreview)), ['1505', '1502', '8010', '1217']);
      await isolated.goto(sharedZzz);
      assert.deepEqual(await members(isolated.locator('[data-zzz-formation-active] [data-zzz-team]')), ['1611', '1621', '1661']);
      const legacyZzz = new URL(sharedZzz);
      legacyZzz.searchParams.delete('formation');
      await isolated.goto(legacyZzz.href);
      assert.deepEqual(await members(isolated.locator('[data-zzz-formation-active] [data-zzz-team]')), ['1611', '1621', '1661']);
      await isolated.goto(address('games/zzz/agents/1621/index.html'));
      assert.match(await isolated.locator('[data-zzz-catalog-return]').innerText(), /^← 캐릭터 목록$/);
    } finally {
      await isolated.close();
    }
  }
  if (!touch && await page.evaluate(() => matchMedia('(prefers-color-scheme: light)').matches)) {
    const companion = current.locator('[data-party-member="roster:2:1621"]');
    const [newTab] = await Promise.all([
      page.context().waitForEvent('page'),
      companion.click({ modifiers: ['ControlOrMeta'] }),
    ]);
    try {
      await newTab.waitForURL(address('games/zzz/agents/1621/index.html?formation=claret-roxy-robin'));
      assert.deepEqual(await members(newTab.locator('[data-zzz-formation-active] [data-zzz-team]')), ['1611', '1621', '1661']);
      assert.match(await newTab.locator('[data-zzz-catalog-return]').innerText(), /^← 캐릭터 목록$/);
      assert.equal(page.url(), sharedZzz);
      assert.deepEqual(await members(current), ['1611', '1621', '1661']);
    } finally {
      await newTab.close();
    }
  }
}

module.exports = { catalogLayout, profileClassificationRow, verifyStarRailReturn, verifyAnchoredParties };
