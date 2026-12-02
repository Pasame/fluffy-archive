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
  await page.goto(address('guides/hsr-trailblazer-elation/index.html#parties'));
  const routes = page.locator('#parties a[href*="party=hsr-evanescia-elation"]');
  assert.equal(await routes.count(), 2, '환락 개척자는 효광과 아하 각각의 자리에 들어갈 수 있다');
  await activate(routes.and(page.locator('[href*="slot=1511"]')));
  const team = page.locator('[data-party-preview="hsr-evanescia-elation"]');
  const locked = team.locator('[data-member-id="1511"]');
  assert.equal(await locked.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '8010');
  assert.equal(await locked.locator('[data-slot-alternatives]:visible, .portrait-options:visible').count(), 0);
  const sustain = team.locator('[data-member-id="1503"]');
  await activate(sustain.locator('summary[data-alternative-summary]'));
  await activate(sustain.locator('.replacement-character[data-party-option="1217"]'));
  await activate(team.locator('[data-party-reset]'));
  assert.equal(await locked.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '8010');
  assert.equal(await sustain.locator('[data-member-preview]:visible').getAttribute('data-member-preview'), '1503');

  await page.goto(address('games/zzz/agents/1661/index.html#recommended-teams'));
  const choices = page.locator('[data-zzz-team-main-switch="robin-shatter"]');
  const current = choices.locator('[data-zzz-team-branch]:visible');
  const members = box => box.locator('[data-zzz-team-primary]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeamPrimary));
  assert.deepEqual(await members(current), ['1601', '1621', '1661']);
  const firstReason = await current.locator('article > .zzz-team-reason').first().innerText();
  const claret = choices.locator('[data-zzz-team-main-option="1611"]');
  if (touch) {
    await choices.locator('label[for="' + await claret.getAttribute('id') + '"]').tap();
  } else {
    await choices.locator('input:checked').focus();
    await page.keyboard.press('ArrowRight');
  }
  assert.ok(await claret.isChecked());
  assert.deepEqual(await members(current), ['1611', '1621', '1661']);
  assert.notEqual(await current.locator('article > .zzz-team-reason').first().innerText(), firstReason);
  assert.ok(await current.locator('[data-zzz-alternative-team="claret-norma-robin"]').count());
  assert.equal(await page.locator('#recommended-teams [data-zzz-replaces="1661"]').count(), 0);
  assert.deepEqual(await members(page.locator('[data-zzz-team="sunbringer-claret-robin"]:visible')), ['1601', '1611', '1661']);
}

module.exports = { catalogLayout, verifyStarRailReturn, verifyAnchoredParties };
