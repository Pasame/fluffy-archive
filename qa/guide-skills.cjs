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
    assert.ok(await page.locator('.profile-role').isVisible(), '강화 여부와 무관한 역할은 유지된다');
    assert.equal(new URL(page.url()).searchParams.get('as'), 'off');
    await page.reload();
    assert.equal(await switcher.isChecked(), false);
    if (id === 'zzz-profile-operations') {
      assert.ok(await box.locator('.operation-before .skill-priority').isVisible());
      assert.ok(!(await box.innerText()).includes('낙하 습격'));
    } else {
      assert.match(await box.locator('.operation-before').innerText(), /정련 미적용 스킬 우선순위는 확인되지 않았습니다/);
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
  assert.equal(await lucy.getByText('운영 자세히', { exact: true }).count(), 0);
  for (const [path, section] of [['guides/hsr-evanescia/index.html', 'targets'], ['games/zzz/agents/1311/index.html', 'setup']]) {
    await page.goto(address(path) + '#' + section);
    const stats = page.locator('#' + section);
    const table = stats.locator('.stat-tier-table:visible');
    assert.deepEqual(await table.locator('thead th').evaluateAll(headings =>
      headings.map(th => th.firstChild.textContent)), ['스탯', '권장', '종결']);
    const link = table.locator('td .stat-note-link').first();
    const note = page.locator(await link.getAttribute('href'));
    assert.ok(!await note.isVisible());
    if (page.viewportSize().width >= 768) {
      await link.focus();
      const bounds = await table.locator('[data-active] .stat-tooltip').boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
      await page.keyboard.press('Escape');
      assert.equal(await table.locator('.stat-tooltip:visible').count(), 0);
    }
    await activate(link);
    await note.waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => location.hash), await link.getAttribute('href'));
    await activate(note.locator('a'));
    await page.waitForFunction(id => location.hash === '#' + id && document.activeElement?.id === id,
      await link.getAttribute('id'));
  }
  if (page.viewportSize().width !== 390 || !await page.evaluate(() => matchMedia('(prefers-color-scheme: light)').matches)) return;

  assert.equal(await lucy.locator('a[href^="#profile-source"]').count(), 0);
  await activate(page.locator('#profile-sources > summary'));
  assert.ok(await page.locator('#profile-sources').evaluate(element => element.open));
  const sourceUrls = await page.locator('#profile-sources a[href^="https:"]').evaluateAll(links => links.map(link => link.href));
  assert.equal(new Set(sourceUrls).size, sourceUrls.length);

  for (const [slug, before, after] of [
    ['acheron', /추가 공격은 발생하지 않습니다/, /필살기 피해로 계산되는 추가 공격/],
    ['jing-yuan', /최대 10단/, /최대 30단/],
    ['imbibitor-lunae', /추가 공격이 발동하지 않습니다/, /전투 스킬 포인트를 5pt 소모/],
  ]) {
    await page.goto(address(`guides/hsr-${slug}/index.html?as=off#operations`));
    const switcher = page.getByRole('switch', { name: /기연 성혼 적용/ });
    assert.equal(await switcher.isChecked(), false);
    const comparison = page.locator('.upgrade-comparison');
    assert.match(await comparison.innerText(), before);
    assert.doesNotMatch(await comparison.innerText(), after);
    assert.ok(await page.locator('.profile-role').isVisible());
    assert.match(await page.locator('#eidolons .investment-note:visible').innerText(), /일반 성혼/);
    await activate(switcher);
    assert.match(await comparison.innerText(), after);
  }
  await page.goto(address('guides/hsr-acheron/index.html#eidolons'));
  assert.ok(await page.locator('#eidolons .eidolon-static').count(), '동일한 성장 설명은 펼치지 않는다');

  await page.goto(address('games/zzz/agents/1021/index.html?as=off#zzz-profile-operations'));
  assert.match(await page.locator('#zzz-profile-operations .operation-before').innerText(), /확인된 스킬만/);
  await page.goto(address('games/zzz/agents/1121/index.html#setup'));
  assert.match(await page.locator('#target-default').innerText(), /2,?000/);
  await activate(page.locator('#setup [data-profile-stat-option="counter"]'));
  await page.waitForFunction(() => new URL(location.href).searchParams.get('disc') === 'counter');
  assert.equal(new URL(page.url()).searchParams.get('disc'), 'counter');
  assert.match(await page.locator('#target-counter').innerText(), /1,400–2,600\+/);
  assert.ok(await page.locator('#target-default').isHidden());
  await activate(page.locator('#setup [data-profile-stat-option="default"]'));
  assert.ok(await page.locator('#target-counter').isHidden());
  assert.match(await page.locator('#target-default').innerText(), /2,?000/);
  await page.goto(address('games/zzz/agents/1651/index.html#setup'));
  assert.equal(await page.locator('#setup .calculated-stat').innerText(), '출시 전 자체 계산');
  await page.goto(address('guides/hsr-topaz/index.html?build=topaz-duke-duran#targets'));
  assert.equal(await page.locator('#build-target-topaz-duke-duran tbody .stat-value-context').innerText(), '화염 구체 기준');
}

module.exports = { verifyGuideSkills };
