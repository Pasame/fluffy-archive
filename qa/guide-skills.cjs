const assert = require('node:assert/strict');

async function verifyGuideSkills(page, address, activate, screenshot) {
  for (const [game, term, expected] of [
    ['hsr', '로빈', '로빈'],
    ['zzz', '엔비 데마라', '엔비 데마라'],
  ]) {
    await page.goto(address('search/index.html'));
    await page.locator('[data-game-filter]').selectOption(game);
    await page.locator('[data-query]').fill(term);
    assert.equal(await page.locator('[data-entry]:visible h3').first().innerText(), expected);
  }
  for (const term of ['저돌적인 송곳니', '은하의 운율']) {
    await page.locator('[data-query]').fill(term);
    assert.ok(await page.locator('[data-entry]:visible[data-search-name="로빈"]').count());
  }
  for (const [route, id] of [
    ['guides/hsr-kafka/index.html', 'operations'], ['games/zzz/agents/1331/index.html', 'zzz-profile-operations'],
  ]) {
    await page.goto(address(route));
    const box = page.locator('#' + id);
    await activate(box.locator(':scope > summary'));
    assert.equal(await box.getAttribute('open'), null);
    await activate(page.locator(`.profile-nav a[href="#${id}"]`));
    assert.ok(await box.evaluate(el => el.open));
    const switcher = page.getByRole('switch', { name: /적용/ });
    assert.ok(await switcher.isChecked());
    const flow = box.locator('.skill-flow:visible').first();
    const after = await flow.innerText();
    await flow.locator('img').evaluateAll(async icons => {
      await Promise.all(icons.map(icon => icon.decode()));
      if (!icons.every(icon => icon.naturalWidth > 0)) throw new Error('스킬 아이콘 로딩 실패');
    });
    await screenshot(id === 'operations' ? 'hsr-skills' : 'zzz-skills');
    await switcher.focus();
    await switcher.press('Space');
    assert.equal(await switcher.isChecked(), false);
    assert.notEqual(await flow.innerText(), after);
    assert.equal(new URL(page.url()).searchParams.get('as'), 'off');
    await page.reload();
    assert.equal(await switcher.isChecked(), false);
    if (id === 'zzz-profile-operations') {
      assert.ok(await box.locator('.operation-before .skill-priority').isVisible());
      assert.ok(!(await box.innerText()).includes('낙하 습격'));
    }
    await switcher.check();
    assert.equal(await flow.innerText(), after);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.goto(address('games/zzz/agents/1151/index.html#zzz-profile-operations'));
  const lucy = page.locator('#zzz-profile-operations');
  assert.equal(await lucy.locator('.skill-priority > li').first().locator('.skill-caption').first().innerText().then(x => x.split('\n')[0]), '특수 스킬');
  assert.match(await lucy.innerText(), /멧돼지/);
  assert.equal(await page.locator('.upgrade-switch').count(), 0);
}

module.exports = { verifyGuideSkills };
