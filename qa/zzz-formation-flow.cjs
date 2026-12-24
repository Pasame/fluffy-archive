const assert = require('node:assert/strict');
const { agents } = require('../site/zzz-agents.json');
const { specialties } = require('../site/zzz-catalog-assets.json');

const atlas = new Map(agents.map(agent => [agent.id, agent]));
const ids = {
  severian: '1631', roxy: '1621', suna: '1491', astra: '1311', norma: '1571', dialyn: '1481', rina: '1211',
  remielle: '1581', vic: '1141', trigger: '1361', claret: '1611', promeia: '1541', burnice: '1171',
};
const team = {
  starter: 'severian-roxy', norma: 'severian-norma', paired: 'severian-dialyn',
  double: 'guide-1571-1621-1631', pen: 'guide-1141-1211-1631',
};

function formation(page) {
  const root = page.locator('#recommended-teams [data-zzz-formation]');
  const current = root.locator('[data-zzz-formation-active] > [data-zzz-team]');
  const group = id => root.locator('[data-formation-focus="group:' + id + '"]');
  const seat = id => current.locator('[data-zzz-formation-seat="' + id + '"]');
  const focus = key => root.locator('[data-formation-focus="' + key + '"]:visible');
  const payload = () => root.locator('[data-zzz-formation-data]').textContent().then(JSON.parse);
  const roster = () => current.locator('[data-zzz-team-primary]').evaluateAll(nodes => nodes.map(node => node.dataset.zzzTeamPrimary));
  const expect = async (id, members) => {
    await root.locator('[data-zzz-formation-active] > [data-zzz-team="' + id + '"]').waitFor();
    assert.equal(await current.count(), 1);
    assert.deepEqual(await roster(), members, id);
  };
  return { root, current, group, seat, focus, payload, roster, expect };
}

async function portraitUrl(image) {
  await image.waitFor();
  return image.evaluate(async node => {
    if (!(node instanceof HTMLImageElement)) throw Error('프로필 얼굴은 실제 이미지여야 합니다.');
    node.loading = 'eager';
    await node.decode();
    if (!node.naturalWidth || !node.naturalHeight) throw Error('디코딩할 수 없는 초상: ' + node.src);
    return node.currentSrc || node.src;
  });
}

async function assertCanonicalRoster(f, address, ids, viewed) {
  assert.equal(await f.current.locator('.zzz-team-current-marker', { hasText: /^현재 캐릭터$/ }).count(), 1);
  for (const [i, id] of ids.entries()) {
    const seat = f.seat(id);
    const profile = seat.locator('.zzz-team-person-link');
    assert.equal(await seat.count(), 1);
    assert.equal(await profile.locator('strong').innerText(), atlas.get(id).name);
    assert.equal(await portraitUrl(profile.locator('img')), address(atlas.get(id).portrait));
    if (id === viewed) {
      assert.equal(await profile.evaluate(node => node.closest('a, button')), null);
      assert.equal(await seat.locator('[data-zzz-formation-open], [data-zzz-formation-direct]').count(), 0, '현재 캐릭터는 교체하지 않는다');
    } else {
      const selected = await f.current.getAttribute('data-zzz-team');
      assert.equal(await profile.evaluate(node => node.href), address('games/zzz/agents/' + id + '/index.html?formation=' + selected));
      assert.equal(await profile.getAttribute('data-party-member'), ['roster', i + 1, id].join(':'));
      assert.equal(await profile.locator('button').count(), 0, '육성 링크 안에 교체가 들어가면 안 된다');
    }
  }
}

async function checkPortalWidth(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '편성 조작으로 문서가 옆으로 밀리면 안 된다');
}

async function assertPreview(container, address, members) {
  const people = container.locator('[data-zzz-formation-preview-member]');
  assert.deepEqual(await people.evaluateAll(nodes => nodes.map(node => node.dataset.zzzFormationPreviewMember)), members);
  for (const id of members) {
    const person = people.locator('xpath=self::*[@data-zzz-formation-preview-member="' + id + '"]');
    const image = person.locator('img:not(.zzz-formation-role-icon):not([data-zzz-formation-preview-role] img)');
    assert.equal(await portraitUrl(image), address(atlas.get(id).portrait), id);
  }
}

async function groupCountAndPreview(f, address, groupId, count, members) {
  const button = f.root.locator('[data-zzz-formation-group="' + groupId + '"]');
  assert.equal(await button.count(), 1, groupId);
  assert.match(await button.locator('[data-zzz-formation-group-count]').innerText(),
    new RegExp('(^|\\D)' + count + '(\\D|$)'));
  await assertPreview(button, address, members);
}

async function verifySeverianSlots(page, address, activate, { touch = false, visitProfiles = true } = {}) {
  const f = formation(page);
  const base = [ids.severian, ids.roxy, ids.suna];
  const norma = [ids.severian, ids.norma, ids.suna];
  const paired = [ids.severian, ids.dialyn, ids.rina];
  const groups = [
    ['stun-support', 8, base],
    ['double-stun', 1, [ids.severian, ids.roxy, ids.norma]],
    ['pen-ratio', 1, [ids.severian, ids.vic, ids.rina]],
  ];
  await f.expect(team.starter, base);
  assert.equal(await f.root.getAttribute('data-zzz-formation-count'), String(groups.reduce((sum, [, count]) => sum + count, 0)));
  assert.deepEqual((await f.payload()).groups.map(({ id, entries }) => [id, entries.length]), groups.map(([id, count]) => [id, count]));
  assert.deepEqual(await f.root.locator('[data-zzz-formation-group]').evaluateAll(buttons =>
    buttons.map(button => button.dataset.zzzFormationGroup)), groups.map(([id]) => id));
  for (const [id, count, members] of groups) await groupCountAndPreview(f, address, id, count, members);
  const preview = f.root.locator('[data-zzz-formation-group="stun-support"]');
  const role = id => preview.locator('[data-zzz-formation-preview-member="' + id + '"] [data-zzz-formation-preview-role]');
  assert.equal(await role(ids.severian).count(), 0, '현재 캐릭터의 얼굴에는 교체 역할이 붙지 않는다');
  assert.equal(await role(ids.suna).getAttribute('data-zzz-formation-preview-role'), 'support');
  const badge = role(ids.roxy);
  assert.equal(await badge.getAttribute('data-zzz-formation-preview-role'), 'stun');
  assert.equal(await portraitUrl(badge.locator('img')), address(specialties['격파'].path));
  assert.match(await badge.textContent(), /격파/);
  await assertCanonicalRoster(f, address, base, ids.severian);
  const astraChip = f.seat(ids.suna).locator('[data-zzz-formation-direct="support"][data-formation-focus="pick:support:1311"]');
  assert.equal(await astraChip.getAttribute('aria-label'), `${atlas.get(ids.suna).name} 대신 ${atlas.get(ids.astra).name} 편성`);
  await activate(astraChip);
  await f.expect('guide-1311-1621-1631', [ids.severian, ids.roxy, ids.astra]);
  await activate(f.seat(ids.astra).locator('[data-zzz-formation-direct="support"][data-formation-focus="pick:support:1491"]'));
  await f.expect(team.starter, base);

  const normaChip = f.seat(ids.roxy).locator('button[data-zzz-formation-direct="stun"][data-formation-focus="pick:stun:1571"]');
  assert.equal(await normaChip.getAttribute('aria-label'), `${atlas.get(ids.roxy).name} 대신 ${atlas.get(ids.norma).name} 편성`);
  assert.equal(await portraitUrl(normaChip.locator('img')), address(atlas.get(ids.norma).portrait));
  await activate(normaChip);
  await f.expect(team.norma, norma);
  assert.equal(new URL(page.url()).searchParams.get('formation'), team.norma);
  await assertCanonicalRoster(f, address, norma, ids.severian);
  await groupCountAndPreview(f, address, 'stun-support', 8, norma);
  const rule = f.current.locator('[data-zzz-slot-rule="1571"]');
  assert.equal(await rule.getAttribute('data-zzz-slot-from'), '2');
  assert.equal(await rule.getAttribute('data-zzz-slot-target'), '1');
  assert.match(await rule.innerText(), /빠른 지원[\s\S]*2번 노르마[\s\S]*앞자리 1번 세베리안/);
  assert.doesNotMatch(await rule.innerText(), /모자 트릭|5초|약실 예열/, '기본 안내에서는 실제 자리만 간결하게 읽힌다');
  const evidence = f.current.locator('.zzz-team-evidence');
  assert.ok(await evidence.getByText(/모자 트릭 적중/).isHidden());
  await activate(evidence.locator(':scope > summary'));
  assert.match(await evidence.innerText(), /모자 트릭 적중[\s\S]*기본 5초당 1회[\s\S]*약실 예열 80% 이상/);
  await activate(evidence.locator(':scope > summary'));

  if (visitProfiles) {
    // The portrait and visible name are parts of the same profile anchor, never swap controls.
    for (const [id, child] of [[ids.norma, 'img'], [ids.suna, 'strong']]) {
      const before = page.url();
      const selector = '[data-zzz-formation-active] [data-party-member="roster:' + (norma.indexOf(id) + 1) + ':' + id + '"]';
      const link = f.root.locator(selector);
      const top = async () => (await link.boundingBox()).y;
      await link.scrollIntoViewIfNeeded();
      if (!touch) await link.focus();
      const original = await top();
      await Promise.all([
        page.waitForURL(address('games/zzz/agents/' + id + '/index.html?formation=' + team.norma)),
        touch ? link.locator(child).tap() : link.locator(child).click(),
      ]);
      assert.equal(await page.locator('h1').innerText(), atlas.get(id).name);
      await f.expect(team.norma, norma);
      const back = page.locator('[data-zzz-catalog-return]');
      assert.match(await back.innerText(), /편성으로 돌아가기/);
      await activate(back);
      await page.waitForURL(before);
      await page.waitForFunction(sel => document.activeElement?.matches('#recommended-teams ' + sel), selector);
      assert.ok(Math.abs((await top()) - original) <= 8, '동료 상세에서 해당 이름·얼굴로 돌아온다');
      await f.expect(team.norma, norma);
    }
  }
  await activate(f.seat(ids.norma).locator('button[data-zzz-formation-direct="stun"][data-formation-focus="pick:stun:1621"]'));
  await f.expect(team.starter, base);

  const pair = f.root.locator('button[data-zzz-formation-open="pair"]:visible');
  assert.equal(await pair.count(), 1, '의존하는 두 자리에는 슬롯별 독립 교체가 아닌 공통 버튼 하나');
  assert.equal(await f.current.locator('[data-zzz-formation-seat] [data-zzz-formation-open="pair"], [data-zzz-formation-link-pair]').count(), 0);
  for (const id of [ids.dialyn, ids.rina]) assert.equal(await f.root.locator('[data-formation-focus$=":' + id + '"]:visible').count(), 0);
  const row = f.focus('pair:' + team.paired);
  const initialUrl = page.url();
  await activate(pair);
  await row.waitFor();
  assert.equal(await pair.getAttribute('aria-expanded'), 'true');
  await f.expect(team.starter, base);
  assert.equal(page.url(), initialUrl, '펼치기로 편성이나 공유 주소가 바뀌지 않는다');
  const before = row.locator('[data-zzz-formation-pair-before]');
  const after = row.locator('[data-zzz-formation-pair-after]');
  assert.match(await row.locator('.zzz-formation-pair-change').innerText(), /록시.*수나.*→.*다이아린.*리나/);
  await assertPreview(before, address, base);
  await assertPreview(after, address, paired);
  for (const id of base) assert.ok((await before.textContent()).includes(atlas.get(id).name), id);
  for (const id of paired) assert.ok((await after.textContent()).includes(atlas.get(id).name), id);
  await checkPortalWidth(page);
  if (touch) await activate(pair);
  else {
    await row.focus();
    await page.keyboard.press('Escape');
    assert.ok(await pair.evaluate(node => document.activeElement === node));
  }
  assert.ok(await row.isHidden(), '닫거나 Escape를 눌러도 편성을 고르지 않는다');
  await f.expect(team.starter, base);
  assert.equal(page.url(), initialUrl);
  await activate(pair);
  await activate(row);
  await f.expect(team.paired, paired);
  assert.equal(new URL(page.url()).searchParams.get('formation'), team.paired);
  await assertCanonicalRoster(f, address, paired, ids.severian);
  await groupCountAndPreview(f, address, 'stun-support', 8, paired);
  await checkPortalWidth(page);
  return f;
}

async function verifyStaticFormation(browser, address) {
  const context = await browser.newContext({
    javaScriptEnabled: false, viewport: { width: 320, height: 568 },
    offline: new URL(address('index.html')).protocol === 'file:',
  });
  try {
    const page = await context.newPage();
    await page.goto(address('games/zzz/agents/1631/index.html#recommended-teams'));
    const f = formation(page);
    await f.expect(team.starter, [ids.severian, ids.roxy, ids.suna]);
    assert.equal(await f.root.locator('[data-zzz-formation-open]:visible').count(), 0, '동작할 스크립트가 없는 대체 버튼을 보여주지 않는다');
    const alternatives = f.root.locator('details.zzz-formation-static');
    const summary = alternatives.locator(':scope > summary');
    assert.equal(await summary.textContent(), '다른 추천 편성 보기');
    assert.equal(await alternatives.getAttribute('open'), null);
    // Native keyboard activation avoids pointer stability waits in a no-script document.
    await summary.press('Enter');
    assert.notEqual(await alternatives.getAttribute('open'), null);
    const row = alternatives.locator('li').filter({ hasText: /다이아린/ }).filter({ hasText: /리나/ }).first();
    const link = row.getByRole('link', { name: atlas.get(ids.dialyn).name });
    assert.ok(await link.isVisible());
    await Promise.all([
      page.waitForURL(address('games/zzz/agents/' + ids.dialyn + '/index.html')),
      link.press('Enter'),
    ]);
    assert.equal(await page.locator('h1').innerText(), atlas.get(ids.dialyn).name);
    await page.goBack();
    await f.expect(team.starter, [ids.severian, ids.roxy, ids.suna]);
    await checkPortalWidth(page);
  } finally {
    await context.close();
  }
}

module.exports = {
  atlas, ids, team, formation, portraitUrl, assertCanonicalRoster, checkPortalWidth,
  groupCountAndPreview, verifySeverianSlots, verifyStaticFormation,
};
