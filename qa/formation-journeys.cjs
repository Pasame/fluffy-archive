const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const {
  atlas, ids, team, formation, portraitUrl, assertCanonicalRoster, checkPortalWidth,
  verifySeverianSlots, verifyStaticFormation,
} = require('./zzz-formation-flow.cjs');

async function verifyRemielle(page, address, activate) {
  const f = formation(page);
  assert.equal(await f.root.getAttribute('data-zzz-formation-count'), '25');
  assert.deepEqual((await f.payload()).groups.map(group => [group.id, group.entries.length]), [
    ['remielle-vortex', 12], ['remielle-disorder', 12], ['remielle-hypercarry', 1],
  ]);
  assert.equal(await f.root.locator('[data-zzz-formation-group]').count(), 3);
  await activate(f.group('remielle-disorder'));
  const starter = 'guide-1171-1401-1581';
  const original = ['1401', ids.burnice, ids.remielle];
  await f.expect(starter, original);
  assert.equal(await f.seat('1401').locator('[data-formation-focus="pick:first:1541"]').count(), 0,
    '프로미아의 검증된 편성으로 가면 버니스와 레미엘의 자리도 바뀌므로 한 자리 교체가 아니다');
  const initialLumen = f.current.locator('.zzz-formation-lumen');
  assert.match(await initialLumen.innerText(), /루멘\s*·\s*물리[\s\S]*레미엘 바로 다음 · 앨리스/);
  const pairOpener = f.root.locator('[data-zzz-formation-open="pair"]');
  await activate(pairOpener);
  const pairs = f.root.locator('#zzz-formation-paired [data-formation-focus^="pair:"]:visible');
  const payload = await f.payload();
  const expectedPairs = payload.groups.find(group => group.id === 'remielle-disorder').entries.filter(item =>
    payload.teams[item.id].members.filter((id, slot) => id !== original[slot]).length > 1).map(item => item.id);
  assert.ok(expectedPairs.length > 4);
  assert.deepEqual(await pairs.evaluateAll(rows => rows.map(row => row.dataset.formationFocus.slice('pair:'.length))), expectedPairs);
  assert.equal(await f.root.locator('#zzz-formation-paired details').count(), 0);
  await activate(pairOpener);
  const before = page.url();
  await activate(f.root.locator('[data-zzz-formation-open="finder"]'));
  const promeia = f.root.locator('[data-formation-focus="find:first:1541"]');
  await activate(promeia);
  assert.equal(await portraitUrl(promeia.locator('img')), address(atlas.get(ids.promeia).portrait));
  await f.expect(starter, original);
  assert.equal(page.url(), before, '동료로 찾는 단계는 실제 추천 편성을 바꾸지 않는다');
  const found = f.root.locator('[data-zzz-formation-finder-results="1541"]');
  assert.deepEqual((await found.locator('[data-formation-focus^="find-team:"]').evaluateAll(rows =>
    rows.map(row => row.dataset.formationFocus.slice('find-team:'.length)))).sort(),
  ['guide-1171-1541-1581', 'guide-1221-1541-1581', 'guide-1331-1541-1581', 'guide-1501-1541-1581']);
  const preset = found.locator('[data-formation-focus="find-team:guide-1171-1541-1581"]');
  const previewOrder = preview => preset.locator('[data-zzz-formation-pair-' + preview + '] [data-zzz-formation-preview-member]')
    .evaluateAll(nodes => nodes.map(node => node.dataset.zzzFormationPreviewMember));
  assert.deepEqual(await previewOrder('before'), original);
  assert.deepEqual(await previewOrder('after'), [ids.promeia, ids.remielle, ids.burnice]);
  await activate(preset);
  await f.expect('guide-1171-1541-1581', [ids.promeia, ids.remielle, ids.burnice]);
  assert.equal(await f.current.locator('[data-guide-materials]').getAttribute('data-material-team'),
    [ids.promeia, ids.remielle, ids.burnice].join(','));
  assert.match(await initialLumen.innerText(), /루멘\s*·\s*불[\s\S]*레미엘 바로 다음 · 버니스/);
  const second = f.seat(ids.burnice).locator('[data-zzz-formation-open="second"]');
  await activate(second);
  const secondChoices = f.current.locator('[data-zzz-formation-slot-panel="1171"] [data-formation-focus^="pick:second:"]:visible');
  const choices = await secondChoices.evaluateAll(nodes => nodes.map(node => node.dataset.formationFocus.split(':').at(-1)));
  assert.deepEqual(choices.sort(), ['1221', '1331']);
  assert.ok(!choices.includes(ids.promeia), '이미 고른 이상 동료가 두 번째에 다시 나오면 안 된다');
  await activate(f.focus('pick:second:1221'));
  assert.equal(await f.current.locator('dialog[open]').count(),0);
  const selected = 'guide-1221-1541-1581';
  await f.expect(selected, [ids.promeia, ids.remielle, '1221']);
  const shared = page.url();
  assert.equal(new URL(shared).searchParams.get('formation'), selected);
  await page.reload();
  await f.expect(selected, [ids.promeia, ids.remielle, '1221']);
  assert.equal(await f.current.locator('dialog[open]').count(),0);
  const lumen = f.current.locator('.zzz-formation-lumen');
  assert.equal(await lumen.count(), 1);
  assert.match(await lumen.innerText(), /루멘\s*·\s*전기[\s\S]*레미엘 바로 다음 · 츠키시로 야나기/);
  assert.equal((await f.current.innerText()).match(/루멘/g)?.length, 1, '접기 전에는 현재 배치 기반 루멘 한 줄만 보인다');
  assert.equal(await f.current.locator('[data-zzz-slot-rule="' + ids.remielle + '"]').count(), 0);

  const manual = f.root.locator('[data-zzz-formation-manual]');
  await activate(manual.locator(':scope > summary'));
  const slots = manual.locator('select');
  await slots.nth(0).selectOption('1641'); // 피닉스
  assert.equal(await slots.nth(1).locator('option:disabled').getAttribute('value'), '1641');
  await slots.nth(1).selectOption(ids.burnice);
  assert.match(await manual.locator('[data-zzz-formation-manual-status]').innerText(), /3이상 조건 충족/);
  const faces = manual.locator('.zzz-manual-choice img:visible');
  assert.deepEqual(await Promise.all([0, 1].map(i => portraitUrl(faces.nth(i)))), [address(atlas.get('1641').portrait), address(atlas.get(ids.burnice).portrait)]);
  const manualBoo = manual.locator('[data-zzz-formation-manual-bangboo] [data-zzz-bangboo-id="54023"]');
  assert.match(await manualBoo.innerText(), /아리엘.*발동 조건 · 레미엘 댄 1명/s);
  assert.equal(new URL(await manualBoo.evaluate(link => link.href)).searchParams.get('party'), '1581,1641,1171');
  await activate(manual.locator('.team-materials > button'));
  const materials = new URL(await manual.locator('.team-materials a').evaluate(link => link.href));
  assert.equal(materials.searchParams.get('members'), '1581,1641,1171');
  assert.equal(materials.searchParams.get('game'), 'zzz');
  assert.notEqual(await f.current.locator('[data-guide-materials]').getAttribute('data-material-team'),
    materials.searchParams.get('members'));
  await activate(manual.locator('.team-materials > button'));
  const manualUrl = await manualBoo.evaluate(link => link.href);
  await Promise.all([page.waitForURL(manualUrl), activate(manualBoo)]);
  assert.match(await page.locator('[data-zzz-bangboo-party-status]').innerText(), /레미엘.*피닉스.*버니스.*편성 조건 충족/s);
  await Promise.all([page.waitForURL(shared), activate(page.locator('[data-zzz-catalog-return]'))]);
  await page.waitForFunction(() => document.activeElement?.dataset.zzzBangbooId === '54023');
  assert.deepEqual(await slots.evaluateAll(fields => fields.map(field => field.value)), ['1641', ids.burnice]);
  assert.equal(await f.root.getAttribute('data-zzz-formation-count'), '25');
  await f.expect(selected, [ids.promeia, ids.remielle, '1221']);
  assert.equal(page.url(), shared);
  await activate(manual.locator(':scope > summary'));
  const archive = page.locator('#recommended-teams details').filter({ has: page.getByText('별도 실전 기록', { exact: true }) });
  await activate(archive.locator(':scope > summary'));
  assert.match(await archive.innerText(), /레미엘·피닉스·버니스/);
  assert.match(await archive.getByRole('link').getAttribute('href'), /performance-explorer\/rotation\/da-3-3-phase-1$/);
  assert.ok(!Object.values((await f.payload()).teams).some(team => ['1581', '1641', '1171'].every(id => team.members.includes(id))));
  await activate(archive.locator(':scope > summary'));
  await activate(f.group('remielle-hypercarry'));
  await f.expect('guide-1411-1511-1581', ['1411', '1511', '1581']);
  assert.match(await f.current.innerText(), /고투자 실전 예시/);
  assert.match(await f.current.locator('.zzz-formation-lumen').innerText(), /물리.*레미엘 바로 다음 · 우키나미 유즈하/);
  assert.match(await f.root.locator('[data-zzz-formation-group-note]').innerText(), /추가 능력이 발동하지 않습니다/);
  assert.equal(await f.current.locator('[data-zzz-formation-open], [data-zzz-formation-direct]').count(), 0);
  await activate(f.group('remielle-disorder'));
  await f.expect(selected, [ids.promeia, ids.remielle, '1221']);
  await checkPortalWidth(page);
}

async function verifySupportLead(page, address, activate, touch) {
  const profile = 'games/zzz/agents/1361/index.html';
  await page.goto(address(profile + '#recommended-teams'));
  const f = formation(page);
  await f.expect('s0-aftershock', ['1381', ids.trigger, '1301']);
  assert.match(await f.group('aftershock').innerText(), /여진 연계/);
  const aftershockSeat = f.seat('1301').locator('[data-zzz-formation-open="companion"]');
  await activate(aftershockSeat);
  const aftershockOptions = f.current.locator('[data-zzz-formation-slot-panel="1301"] button:visible');
  const aftershockData = await f.payload();
  const aftershockLineups = aftershockData.groups.find(group => group.id === 'aftershock').entries
    .map(item => aftershockData.teams[item.id].members)
    .filter(([lead, stunner, third]) => lead === '1381' && stunner === ids.trigger && third !== '1301')
    .map(([, , third]) => third);
  assert.ok(aftershockLineups.length > 4);
  assert.ok(!aftershockLineups.includes('1461'), '시드 편성은 트리거의 실제 위치도 바뀌어 한 자리 후보가 아니다');
  assert.deepEqual(await aftershockOptions.evaluateAll(buttons => buttons.map(button => button.dataset.formationFocus.split(':').at(-1))), aftershockLineups);
  assert.equal(await f.current.locator('[data-zzz-formation-slot-panel="1301"] details').count(), 0);
  await activate(aftershockOptions.last());
  assert.equal((await f.roster())[2], aftershockLineups.at(-1));
  const group = f.group('stun-support');
  const placeholder = group.locator('[data-zzz-formation-lead-placeholder]');
  assert.deepEqual(await placeholder.locator('[data-zzz-formation-dealer-specialty]').evaluateAll(
    nodes => nodes.map(node => node.dataset.zzzFormationDealerSpecialty)), ['강공', '이상', '명파', '단조']);
  assert.equal(await placeholder.count(), 1);
  await page.goto(address(profile + '?formation=guide-1211-1361-1631#recommended-teams'));
  await f.expect('guide-1211-1361-1631', [ids.severian, ids.trigger, ids.rina]);
  assert.equal(await f.root.getAttribute('data-zzz-formation-count'), '57');
  assert.equal(await f.seat(ids.trigger).locator('[data-zzz-formation-open], [data-zzz-formation-direct]').count(), 0);
  assert.equal(await placeholder.count(), 0);
  const opener = f.root.locator('[data-zzz-formation-open="finder"]');
  assert.equal(await opener.innerText(), '딜러 교체');
  assert.ok(await opener.evaluate(button => button.previousElementSibling?.matches('a.zzz-team-person-link')));
  const before = page.url();
  const leadTop = await opener.evaluate(button => button.getBoundingClientRect().top + window.scrollY);
  await activate(opener);
  assert.equal(await opener.evaluate(button => button.getBoundingClientRect().top + window.scrollY), leadTop,
    '딜러 위치를 아래로 밀지 않고 패널은 편성 안에 열린다');
  assert.ok(await f.current.locator('#zzz-formation-finder-panel').isVisible());
  if (!touch) {
    await page.keyboard.press('Tab');
    assert.match(await page.locator(':focus').getAttribute('data-formation-focus'), /^find:lead:/);
    await page.keyboard.press('Shift+Tab');
    assert.ok(await opener.evaluate(button => button === document.activeElement));
  }
  const finderChoices = f.root.locator('[data-formation-focus^="find:lead:"]:visible');
  const expectedLeads = new Set((await f.payload()).groups.find(group => group.id === 'stun-support').entries.map(item => item.picks[0]));
  assert.ok(expectedLeads.size > 4);
  assert.equal(await finderChoices.count(), expectedLeads.size);
  assert.equal(await f.root.locator('#zzz-formation-finder-panel details').count(), 0);
  const target = f.root.locator('[data-formation-focus="find:lead:1611"]');
  await activate(target);
  assert.equal(await portraitUrl(target.locator('img')), address(atlas.get(ids.claret).portrait));
  await f.expect('guide-1211-1361-1631', [ids.severian, ids.trigger, ids.rina]);
  assert.equal(page.url(), before);
  const results = f.root.locator('[data-zzz-formation-finder-results="1611"]');
  const found = results.locator('[data-formation-focus^="find-team:"]');
  const published = (await f.payload()).groups.find(group => group.id === 'stun-support').entries
    .filter(entry => entry.picks[0] === ids.claret).map(entry => entry.id);
  assert.deepEqual((await found.evaluateAll(nodes => nodes.map(node => node.dataset.formationFocus.slice('find-team:'.length)))).sort(),
    published.sort());
  const claret = results.locator('[data-formation-focus="find-team:claret-trigger-rina"]');
  if (!touch) {
    await claret.focus();
    await page.keyboard.press('Escape');
    assert.ok(await target.isHidden());
    assert.ok(await opener.evaluate(button => button === document.activeElement));
    assert.equal(page.url(), before);
    await activate(opener);
  }
  await activate(claret);
  await f.expect('claret-trigger-rina', [ids.claret, ids.trigger, ids.rina]);
  await assertCanonicalRoster(f, address, [ids.claret, ids.trigger, ids.rina], ids.trigger);
  const companion = f.seat(ids.rina).locator('[data-formation-focus="pick:companion:1031"]');
  await activate(companion);
  await f.expect('claret-trigger-nicole', [ids.claret, ids.trigger, '1031']);
  await activate(f.group('shatter-support'));
  await f.expect('claret-roxy-trigger', [ids.claret, ids.roxy, ids.trigger]);
  const linked = f.root.locator('[data-zzz-formation-open="pair"]');
  await activate(linked);
  await activate(f.focus('pair:claret-trigger-robin'));
  await f.expect('claret-trigger-robin', [ids.claret, ids.trigger, '1661']);
  await checkPortalWidth(page);

  await page.goto(address('games/zzz/agents/1311/index.html#recommended-teams'));
  await f.expect('s0-astra', ['1381', ids.trigger, '1311']);
  assert.match(await f.group('aftershock').innerText(), /여진 연계/);
  await activate(f.group('rupture-support'));
  assert.match(await f.group('rupture-support').innerText(), /관입 지원/);
  assert.ok(await f.root.locator('[data-zzz-formation-open="finder"]').isVisible());
  await checkPortalWidth(page);

  await page.goto(address('games/zzz/agents/1501/index.html#recommended-teams'));
  await f.expect('angels', ['1501', '1511', ids.suna]);
  assert.match(await f.group('aod-aria').innerText(), /응원 에너지/);
  assert.equal(await f.seat('1511').locator('[data-zzz-formation-direct], [data-zzz-formation-open]').count(), 0);
  await activate(f.seat(ids.suna).locator('[data-zzz-formation-direct]'));
  await f.expect('aria-yuzuha', ['1501', '1511', '1411']);
  assert.match(await f.current.locator('[data-zzz-formation-condition]').textContent(), /남궁우의 궁극기/);
  await page.reload();
  await f.expect('aria-yuzuha', ['1501', '1511', '1411']);
  await page.goto(address('games/zzz/agents/1511/index.html#recommended-teams'));
  const nangong = formation(page);
  const twoKinds = nangong.group('stun-support');
  assert.match(await twoKinds.innerText(), /딜러 10명 · 18개 편성/);
  assert.deepEqual(await twoKinds.locator('[data-zzz-formation-dealer-specialty]').evaluateAll(
    nodes => nodes.map(node => node.dataset.zzzFormationDealerSpecialty)), ['강공', '이상']);
  const anomaly = nangong.group('anomaly');
  assert.match(await anomaly.innerText(), /딜러 3명 · 3개 편성/);
  assert.equal(await anomaly.locator('[data-zzz-formation-dealer-specialty]').getAttribute('data-zzz-formation-dealer-specialty'), '이상');
  await activate(twoKinds);
  const nangongOpener = nangong.current.getByRole('button', { name: '딜러 교체', exact: true });
  if (touch) await activate(nangongOpener);
  else {
    await nangongOpener.press('ArrowDown');
    assert.match(await page.locator(':focus').getAttribute('data-formation-focus'), /^find:lead:/);
  }
  assert.equal(await nangong.root.locator('[data-formation-focus^="find:lead:"]:visible').count(), 10);
  await activate(anomaly);
  await activate(nangong.current.getByRole('button', { name: '딜러 교체', exact: true }));
  assert.equal(await nangong.root.locator('[data-formation-focus^="find:lead:"]:visible').count(), 3);
  await checkPortalWidth(page);
}

async function verify(page, home, touch, screenshotDir) {
  const address = relative => new URL(relative, home).href;
  const visit = relative => page.goto(address(relative));
  const activate = async locator => {
    const toggle = locator.locator('xpath=ancestor::details[not(@open)][1]/summary');
    if (await toggle.count() && !await locator.evaluate(node => node.tagName === 'SUMMARY')) await toggle.click();
    if (touch) await locator.tap();
    else await locator.press('Enter');
  };
  const screenshot = async name => {
    if (!screenshotDir) return;
    fs.mkdirSync(screenshotDir, { recursive: true });
    await page.screenshot({ path: path.join(screenshotDir, name + '.png') });
  };
  const goBack = () => activate(page.locator('[data-catalog-return], [data-zzz-catalog-return], [data-party-return]').first());

  await visit('games/genshin/index.html?view=party&pq=방랑자');
  const squad = id => page.locator('[data-squad-id="party-' + id + '"]:visible');
  const magic = squad('wanderer-durin-nicole');
  await activate(magic.locator('.team-linked summary'));
  await activate(magic.locator('[data-squad-choice="party-wanderer"]'));
  const shield = squad('wanderer');
  const choices = shield.locator('li:has([data-squad-link="zhongli"]) .team-replace');
  await activate(choices);
  const tray = shield.locator('.squad-choices[role=group]:visible');
  assert.equal(await choices.getAttribute('aria-controls'), await tray.getAttribute('id'));
  assert.ok((await tray.boundingBox()).width >= (await shield.locator('ol').boundingBox()).width - 2);
  await checkPortalWidth(page);
  await tray.locator('button:focus').press('Escape');
  assert.equal(await choices.getAttribute('aria-expanded'), 'false');
  assert.ok(await choices.evaluate(button => button === document.activeElement));
  await activate(choices);
  await activate(shield.locator('[data-squad-choice="party-layla"]'));
  const layla = squad('layla');
  assert.equal(await layla.getAttribute('data-members'), 'wanderer faruzan bennett layla');
  assert.equal(new URL(page.url()).searchParams.get('squad'), 'party-layla');
  await checkPortalWidth(page);
  await activate(layla.locator('[data-squad-link="layla"]'));
  await page.waitForFunction(() => new URLSearchParams(location.search).get('formation') === 'party-layla');
  await goBack();
  await layla.locator('[data-squad-link="layla"]:focus').waitFor();
  await page.locator('[data-squad-structure]').selectOption('하이퍼캐리');
  await page.locator('[data-squad-strategy]').selectOption('공중 공격');
  await page.locator('[data-squad-exclude]').selectOption('bennett');
  assert.ok(await magic.isVisible());
  assert.equal(await squad('wanderer-odette').count(), 0);
  assert.equal(await layla.count(), 0);
  await page.reload();
  assert.equal(await page.locator('[data-squad-exclude]').inputValue(), 'bennett');
  await page.locator('[data-squad-exclude]').selectOption('');
  assert.ok(await layla.isVisible());
  await checkPortalWidth(page);

  await visit('search/index.html?q=로빈&game=zzz');
  const robin = page.locator('[data-entry][href$="/1661/index.html"]');
  const searchUrl = page.url();
  await activate(robin);
  await page.waitForURL(address('games/zzz/agents/1661/index.html'));
  await page.waitForLoadState('domcontentloaded');
  assert.match(await page.locator('[data-zzz-catalog-return]').innerText(), /^← 검색 결과$/);
  await goBack();
  await page.waitForURL(searchUrl);
  await page.waitForFunction(() => document.activeElement?.matches('[data-entry][href$="/1661/index.html"]'));
  await visit('search/index.html?q=로빈&game=hsr');
  const starRailSearch = page.url();
  await activate(page.locator('[data-entry][href$="/hsr-robin/index.html"]'));
  await page.waitForURL(address('guides/hsr-robin/index.html'));
  await page.waitForLoadState('domcontentloaded');
  assert.match(await page.locator('[data-catalog-return]').innerText(), /^← 검색 결과$/);
  await goBack();
  await page.waitForURL(starRailSearch);
  await page.waitForFunction(() => document.activeElement?.matches('[data-entry][href$="/hsr-robin/index.html"]'));
  assert.equal(await page.locator('[data-game-filter]').inputValue(), 'hsr');

  await visit('games/hsr/index.html?view=party&category=elation&pq=곽향');
  const found = page.locator('[data-squad-tag="환락"]:visible').filter({has:page.locator('[data-squad-dealer="1505"]')}).first();
  assert.equal(await found.locator('[data-squad-dealer]').count(),4);
  assert.match(await found.locator('[data-squad-link="1217"]').innerText(), /곽향/);
  const detail = found.locator('[data-party-open]');
  const destination = await detail.getAttribute('href');
  const query = new URL(destination, page.url()).searchParams;
  assert.equal(query.get('member'), null);
  assert.equal(query.get('slot'), null);
  assert.equal(query.get('lineup').split(',')[3], '1217');
  await activate(detail);
  await page.waitForURL(new URL(destination, address('games/hsr/index.html')).href);
  assert.equal(new URL(page.url()).searchParams.get('member'), null);
  const huohuoSlot = page.locator('[data-party-preview]:visible [data-member-id="1503"]');
  assert.ok(await huohuoSlot.locator('[data-member-preview="1217"]').isVisible());
  assert.ok(await huohuoSlot.locator('[data-slot-alternatives] > summary').isVisible());
  await goBack();
  await page.waitForFunction(()=>document.activeElement?.matches('[data-party-open]'));
  await found.locator('select').selectOption('1505-8010-1511-1217');
  assert.equal(new URL(await detail.getAttribute('href'),page.url()).searchParams.get('lineup'),'1505,8010,1511,1217');
  assert.equal(await found.locator('[data-squad-link="8010"]').count(),1);
  await activate(found.locator('[data-squad-link="1217"]'));
  await page.waitForFunction(()=>location.hash==='#parties' && new URLSearchParams(location.search).get('formation')==='1505-8010-1511-1217');
  await goBack();
  await page.waitForFunction(()=>document.activeElement?.matches('[data-squad-link="1217"]'));
  assert.equal(await found.locator('select').inputValue(),'1505-8010-1511-1217');
  await visit('games/hsr/index.html?view=party&category=break');
  await activate(page.locator('[data-view="character"]'));
  await page.reload();
  await activate(page.locator('[data-view="party"]'));
  assert.equal(await page.locator('[data-hsr-category="break"]').getAttribute('aria-pressed'), 'true');

  await visit('games/zzz/index.html?view=agents&q=클라렛&sort=name-asc');
  const atlasUrl = page.url();
  await activate(page.locator('[data-zzz-catalog-tab="bosses"]'));
  await page.waitForURL(address('games/zzz/bosses/index.html'));
  await page.waitForLoadState('load');
  const bossSearch = page.locator('[data-zzz-boss-search]');
  const visibleTiles = page.locator('[data-zzz-boss-card]:visible [data-zzz-boss-link], [data-zzz-current-card]:visible');
  const shownBosses = () => visibleTiles
    .evaluateAll(tiles => tiles.map(tile => tile.dataset.zzzBossLink).sort());
  const kusarikkuIds = ['integrated-kusarikku', 'kusarikku'];
  const openBossAndReturn = async (id, name, query) => {
    const filtered = page.url();
    const tile = visibleTiles.and(page.locator('[data-zzz-boss-link="' + id + '"]'));
    const detailUrl = address('games/zzz/bosses/' + id + '/index.html');
    const tileUrl = await tile.evaluate(link => link.href);
    const [tilePath, room] = tileUrl.split('#');
    assert.equal(tilePath, detailUrl);
    assert.equal(await tile.locator('.zzz-boss-name').innerText(), name);
    await activate(tile);
    await page.waitForURL(tileUrl);
    const detail = page.locator('[data-zzz-boss-detail] section#' + id);
    assert.equal(await detail.locator('h1').innerText(), name);
    if (id === 'integrated-kusarikku') {
      assert.equal(await detail.locator('.zzz-boss-title .zzz-boss-variant').innerText(), '융합');
    }
    if (room) assert.equal(await page.locator(':target').getAttribute('id'), room);
    await activate(page.locator('[data-zzz-catalog-return]'));
    await page.waitForURL(filtered);
    assert.equal(await bossSearch.inputValue(), query);
    await page.waitForFunction(id => document.activeElement?.dataset.zzzBossLink === id, id);
  };
  await bossSearch.fill('쿠사리쿠');
  assert.deepEqual(await shownBosses(), kusarikkuIds);
  await bossSearch.fill('ㅋㅅㄹㅋ');
  assert.deepEqual(await shownBosses(), kusarikkuIds);
  await openBossAndReturn('kusarikku', '쿠사리쿠', 'ㅋㅅㄹㅋ');
  assert.deepEqual(await shownBosses(), kusarikkuIds);
  await bossSearch.fill('Integrated Kusarikku');
  assert.deepEqual(await shownBosses(), ['integrated-kusarikku']);
  await openBossAndReturn('integrated-kusarikku', '융합·쿠사리쿠', 'Integrated Kusarikku');
  assert.deepEqual(await shownBosses(), ['integrated-kusarikku']);
  await activate(page.locator('[data-zzz-catalog-tab="agents"]'));
  await page.waitForURL(atlasUrl);
  assert.equal(await page.locator('[data-character-query]').inputValue(), '클라렛');

  await visit('games/zzz/agents/1631/index.html#recommended-teams');
  const severian = await verifySeverianSlots(page, address, activate, { touch });
  const linked = page.url();
  const detached = await page.context().newPage();
  try {
    await detached.goto(linked);
    await formation(detached).expect(team.paired, [ids.severian, ids.dialyn, ids.rina]);
  } finally {
    await detached.close();
  }
  // Switching to a separate tactic does not collapse the six stun/support builds into one default.
  await activate(severian.group('double-stun'));
  await severian.expect(team.double, [ids.severian, ids.roxy, ids.norma]);
  const normaDouble = severian.current.locator('[data-zzz-slot-rule="1571"]');
  assert.equal(await normaDouble.getAttribute('data-zzz-slot-from'), '3');
  assert.equal(await normaDouble.getAttribute('data-zzz-slot-target'), '2');
  assert.match(await normaDouble.innerText(), /3번 노르마[\s\S]*앞자리 2번 록시/);
  await activate(severian.group('pen-ratio'));
  await severian.expect(team.pen, [ids.severian, ids.vic, ids.rina]);
  await activate(severian.group('stun-support'));
  await severian.expect(team.paired, [ids.severian, ids.dialyn, ids.rina]);
  await page.locator('#recommended-teams').evaluate(section => section.scrollIntoView({ block: 'start' }));
  await screenshot('severian-' + page.viewportSize().width);
  await verifySupportLead(page, address, activate, touch);
  await visit('games/zzz/agents/1581/index.html#recommended-teams');
  await verifyRemielle(page, address, activate);
  await page.locator('#recommended-teams').evaluate(section => section.scrollIntoView({ block: 'start' }));
  await screenshot('remielle-' + page.viewportSize().width);
  await checkPortalWidth(page);
}

async function main() {
  const home = process.argv[2] || pathToFileURL(path.resolve(__dirname, '../index.html')).href;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
  try {
    await verifyStaticFormation(browser, relative => new URL(relative, home).href);
    for (const [width, height, colorScheme] of [[390, 844, 'light'], [320, 568, 'dark'], [1280, 900, 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, hasTouch: width < 600, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await verify(page, home, width < 600, process.env.QA_SCREENSHOTS_DIR);
        assert.deepEqual(errors, []);
        console.log('PASS 검색 복귀 · 대체 딥링크 · 보스 변형 · 세베리안 슬롯 · 범용 지원 주력 · 레미엘 추천/직접/기록', width, colorScheme);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
