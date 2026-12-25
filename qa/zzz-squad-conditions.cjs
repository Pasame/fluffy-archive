const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { formation, portraitUrl, checkPortalWidth } = require('./zzz-formation-flow.cjs');
const { agents } = require('../site/zzz-agents.json');
const { entries: buddies } = require('../site/zzz-bangboo.json');
const { formationCatalog } = require('../site/zzz-formation-catalog.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');

const localBase = pathToFileURL(path.resolve(__dirname, '..') + path.sep);
const roster = new Map(agents.map(member => [member.id, member]));
const agentUrl = (id, team) => 'games/zzz/agents/' + id + '/index.html'
  + (team ? '?formation=' + team : '') + '#recommended-teams';
const badgeAt = (team, id) => team.locator(`[data-zzz-ability-badge="${id}"]`);
const openControl = (control, touch) => touch ? control.tap() : control.press('Enter');
const currentFocus = control => control.evaluate(element => document.activeElement === element);
const idsFrom = (scope, selector, field) => scope.locator(selector)
  .evaluateAll((nodes, key) => nodes.map(node => node.dataset[key]), field);
const squadCount = (team, count) => team.locator(`[data-zzz-squad-count][data-zzz-squad-met="${count}"]`);

function archiveBase(raw) {
  if (!raw) return localBase;
  const url = new URL(raw);
  if (url.pathname.endsWith('/index.html')) return new URL('./', url);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

async function checkCount(team, count) {
  await squadCount(team, count).waitFor();
  assert.match(await squadCount(team, count).innerText(), new RegExp('추가 능력 ' + count + '/3'));
  assert.equal(await team.locator('[data-zzz-ability-badge]').count(), 3);
}

async function checkSharedPotential(page, address, touch) {
  const team = 'claret-koleda-robin', members = ['1611','1101','1661'];
  const f = formation(page);
  const toggle = f.current.locator('[data-zzz-kit-toggle="1101"]');
  await page.goto(address(agentUrl(members[0], team)));
  await f.expect(team, members);
  await checkCount(f.current, 3);
  assert.match(await toggle.innerText(), /콜레다.*잠재력 ON/);
  await openControl(toggle, touch);
  await checkCount(f.current, 2);
  const off = page.url();
  assert.equal(new URL(off).searchParams.get('zzzBase'), '1101');
  await page.reload();
  await checkCount(f.current, 2);
  await checkPortalWidth(page);
  const own = f.current.locator('[data-party-member="roster:2:1101"]');
  const target = new URL(await own.evaluate(link => link.href));
  assert.equal(target.searchParams.get('as'), 'off');
  assert.equal(target.searchParams.get('formation'), team);
  await Promise.all([page.waitForURL(target.href), openControl(own, touch)]);
  await f.expect(team, members);
  await checkCount(f.current, 2);
  const profileInput = page.locator('.upgrade-switch input');
  assert.equal(await profileInput.isChecked(), false);
  await openControl(toggle, touch);
  await checkCount(f.current, 3);
  assert.equal(await profileInput.isChecked(), true);
  assert.equal(new URL(page.url()).searchParams.has('as'), false);
  const robin = f.current.locator('[data-party-member="roster:3:1661"]');
  await Promise.all([page.waitForURL(await robin.evaluate(link => link.href)), openControl(robin, touch)]);
  await f.expect(team, members);
  await checkCount(f.current, 3);
  await checkPortalWidth(page);
}

async function checkNangong(page, address, touch, expectedDealers) {
  const activate = control => openControl(control, touch);
  await page.goto(address(agentUrl('1511')));
  const f = formation(page);
  const dealerSpecialties = group => idsFrom(f.group(group), '[data-zzz-formation-dealer-specialty]', 'zzzFormationDealerSpecialty');
  assert.deepEqual(await dealerSpecialties('anomaly'), ['이상']);
  assert.deepEqual(await dealerSpecialties('stun-support'), ['강공', '이상']);
  await activate(f.group('anomaly'));
  await f.expect('guide-1091-1511-1581', ['1091', '1581', '1511']);
  await activate(f.group('stun-support'));
  await f.expect('guide-1091-1411-1511', ['1091', '1511', '1411']);

  const finder = f.seat('1091').locator('[data-zzz-formation-open="finder"]');
  assert.ok(await finder.evaluate(node => node.previousElementSibling?.matches('a.zzz-team-person-link')));
  await activate(finder);
  const picks = f.root.locator('#zzz-formation-finder-panel button[data-formation-focus^="find:lead:"]');
  const shown = (await idsFrom(f.root, '#zzz-formation-finder-panel [data-formation-focus^="find:lead:"]', 'formationFocus'))
    .map(key => key.split(':').at(-1));
  assert.deepEqual(shown.sort(), expectedDealers, '남궁우에게 등록되지 않은 강공·이상 딜러를 특성만 보고 후보에 더하지 않는다');
  if (!touch) {
    await page.keyboard.press('Tab');
    assert.ok(await currentFocus(picks.first()), 'Tab으로 딜러 교체 바로 다음 후보에 들어간다');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await currentFocus(finder));
  }
  await activate(finder);

  const replacement = f.seat('1411').getByRole('button', { name: /교체 후보 2명/ });
  assert.ok(await replacement.evaluate(node => node.closest('[data-zzz-formation-seat]')?.dataset.zzzFormationSeat === '1411'));
  await activate(replacement);
  const panel = f.current.locator('[data-zzz-formation-slot-panel="1411"]');
  const candidates = panel.locator('button[data-formation-focus^="pick:"]');
  assert.deepEqual((await idsFrom(panel, 'button[data-formation-focus^="pick:"]', 'formationFocus'))
    .map(key => key.split(':').at(-1)).sort(), ['1031', '1491']);
  const mobile = await page.evaluate(()=>matchMedia('(max-width:640px)').matches);
  if (mobile) {
    const popup = f.current.locator('dialog.zzz-seat-dialog[open]');
    assert.match(await popup.getAttribute('aria-label'),/유즈하.*교체/);
    assert.equal(await popup.locator('[data-zzz-formation-slot-panel="1411"]').count(),1);
    assert.ok(await currentFocus(candidates.first()),'모바일 선택창은 첫 번째 후보에 초점을 둔다');
  } else {
    assert.ok(await panel.evaluate(node => {
      const actions = node.previousElementSibling;
      return node.closest('[data-zzz-formation-seat]')?.dataset.zzzFormationSeat==='1411' &&
        actions?.matches('.zzz-formation-seat-actions') &&
        actions.getBoundingClientRect().bottom<=node.getBoundingClientRect().top+1;
    }), 'PC에서는 해당 자리 교체 버튼 바로 아래에 후보가 표시된다');
  }
  assert.deepEqual(await f.roster(), ['1091', '1511', '1411'], '후보만 열면 확정 편성은 그대로다');
  if (!touch && !mobile) {
    await page.keyboard.press('Tab');
    assert.ok(await currentFocus(candidates.first()), 'Tab이 마지막 슬롯의 교체 후보로 이동한다');
  }
  await activate(candidates.filter({ hasText: '수나' }));
  assert.equal(await f.current.locator('dialog.zzz-seat-dialog[open]').count(),0);
  await f.expect('guide-1091-1491-1511', ['1091', '1511', '1491']);
  assert.equal(new URL(page.url()).searchParams.get('formation'), 'guide-1091-1491-1511');
  await checkPortalWidth(page);
}

async function verifyBadgeArt(badge, state) {
  const source = await badge.evaluate(async button => {
    const css = getComputedStyle(button, '::before').backgroundImage;
    const src = css.match(/^url\("(.*)"\)$/)?.[1];
    if (!src) return null;
    const image = new Image();
    image.src = src;
    await image.decode();
    return { path: new URL(src).pathname, size: [image.naturalWidth, image.naturalHeight] };
  });
  assert.ok(source?.path.endsWith('/site/assets/zzz/abilities/' + state + '.webp'));
  assert.deepEqual(source.size, [35, 35]);
}

async function checkPopupPosition(badge, popup) {
  const gap = await popup.evaluate(node => {
    const rect = node.getBoundingClientRect(), width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    return { safe: rect.left >= 5 && rect.top >= 5 && rect.right <= width - 5 && rect.bottom <= height - 5,
      y: rect.y, bottom: rect.bottom };
  });
  assert.ok(gap.safe, '도움말은 좁은 화면에서도 뷰포트 안에 놓여야 한다');
  const rect = await badge.boundingBox();
  assert.ok(gap.y > rect.y + rect.height || rect.y > gap.bottom, '표정과 도움말은 여유를 두고 분리된다');
  assert.ok(await badge.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }), '도움말을 열어도 같은 표정을 다시 누를 수 있다');
}

async function checkBangbooCondition(page, id, party) {
  const condition = buddies.find(item => item.id === id).condition;
  const match = condition.kind === 'agent' ? member => condition.values.includes(member)
    : member => (roster.get(member).baseElement || roster.get(member).element) === condition.value;
  const satisfying = party.filter(match).length;
  const status = await page.locator('[data-zzz-bangboo-party-status]').innerText();
  assert.ok(satisfying >= condition.min, '검증할 편성은 방부 조건을 충족해야 한다');
  assert.match(status, /편성 조건\s+충족/);
  const ratio = status.match(/(\d+)\s*\/\s*(\d+)\s*명/);
  assert.deepEqual(ratio?.slice(1).map(Number), [satisfying, condition.min], '조건 인원과 실제 일치 인원을 원본과 비교한다');
}

async function checkRemielle(page, address, touch) {
  const activate = control => openControl(control, touch);
  const hypercarry = 'guide-1411-1511-1581', miyabi = 'guide-1091-1511-1581';
  await page.goto(address(agentUrl('1581', hypercarry)));
  const f = formation(page);
  const hypercarryMembers = ['1411', '1511', '1581'];
  await f.expect(hypercarry, hypercarryMembers);
  await checkCount(f.current, 2);
  const badge = badgeAt(f.current, '1581');
  assert.equal(await badge.getAttribute('data-zzz-ability-state'), 'unmet');
  await verifyBadgeArt(badge, 'unmet');
  const popup = page.locator('#zzz-squad-ability-detail');
  await badge.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (touch) await badge.tap();
  else await badge.hover();
  await popup.waitFor();
  assert.equal(await badge.getAttribute('aria-describedby'), 'zzz-squad-ability-detail');
  assert.match(await popup.innerText(), /레미엘[\s\S]*미충족[\s\S]*향기로운 초대[\s\S]*조건에 맞는 동료 없음/);
  await checkPopupPosition(badge, popup);
  if (touch) {
    await badge.tap();
    await popup.waitFor({ state: 'hidden' });
    await badge.tap();
  } else {
    await page.keyboard.press('Escape');
    await popup.waitFor({ state: 'hidden' });
    await page.mouse.move(1, 1);
    await f.seat('1511').locator('.zzz-team-person-link').focus();
    await page.keyboard.press('Tab');
    assert.ok(await currentFocus(badge), 'Tab으로 표정에 직접 도달한다');
    await popup.waitFor();
    await page.keyboard.press('Escape');
    await popup.waitFor({ state: 'hidden' });
    await badge.press('Enter');
  }
  await popup.waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await popup.waitFor({ state: 'hidden' });
  assert.equal(await badge.getAttribute('aria-expanded'), 'false', '빠른 스크롤 뒤 떠 있는 도움말을 치운다');

  const ariel = f.current.locator('[data-zzz-bangboo-team] [data-zzz-bangboo-id="54023"]');
  assert.match(await ariel.innerText(), /아리엘[\s\S]*발동 조건[\s\S]*레미엘 (?:단|댄) 1명/);
  const arielUrl = await ariel.evaluate(link => link.href);
  assert.equal(new URL(arielUrl).searchParams.get('party'), hypercarryMembers.join(','));
  await Promise.all([page.waitForURL(arielUrl), activate(ariel)]);
  await checkBangbooCondition(page, '54023', hypercarryMembers);

  await page.goto(address(agentUrl('1581', miyabi)));
  await f.expect(miyabi, ['1091', '1581', '1511']);
  await checkCount(f.current, 3);
  const met = badgeAt(f.current, '1581');
  assert.equal(await met.getAttribute('data-zzz-ability-state'), 'met');
  await verifyBadgeArt(met, 'met');
  await activate(met);
  await popup.waitFor();
  assert.match(await popup.innerText(), /조건을 충족한 동료 · 호시미 미야비/);
  assert.match(await popup.innerText(), /전장 진입[\s\S]*파티 전체[\s\S]*12%[\s\S]*이상 요원 2명 기준/);
  await checkPortalWidth(page);
}

async function checkRooms(page, address, touch) {
  const activate = control => openControl(control, touch);
  const atlas = address('games/zzz/bosses/index.html'), anchor = atlas + '#zzz-room-planner';
  const planner = page.locator('[data-zzz-room-planner]');
  const toggle = planner.locator('[data-zzz-room-toggle]');
  const body = planner.locator('[data-zzz-room-body]');
  await page.goto(atlas);
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await body.isHidden(), '보스 도감 일반 방문의 편성기는 기본 접힘이다');
  await page.goto(anchor);
  await body.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await activate(planner.getByRole('button', { name: '위험한 강습전', exact: true }));
  assert.match(await body.locator('[data-zzz-room-period]').innerText(), /3\.4 · 제1기 · 2026-12-02 05:00 ~ 2026-12-18 05:00 KST/);
  const trial = planner.locator('[data-zzz-planner-room]');
  const despair = planner.locator('[data-zzz-planner-despair]');
  assert.deepEqual(await idsFrom(planner, '[data-zzz-planner-room]', 'zzzPlannerRoom'), ['1', '2', '3']);
  assert.match(await planner.locator('[data-zzz-room-despair]').innerText(), /시련 9★ 달성 시 개방[\s\S]*에이전트·방부 재사용 가능/);
  const sources = planner.locator('[data-zzz-room-sources]');
  assert.equal(await planner.locator('[data-zzz-room-evidence] a').count(), 0);
  await activate(sources.locator('summary'));
  const urls = await sources.locator('a').evaluateAll(links => links.map(link => link.href));
  assert.ok(urls.length && urls.length === new Set(urls).size);
  await activate(sources.locator('summary'));
  const snippets = [0, 1, 2].map(index => trial.nth(index)).concat(despair);
  for (const [i, section] of snippets.entries()) {
    assert.equal(await section.locator('[data-zzz-ability-badge]').count(), 3);
    const evidence = section.locator('[data-zzz-room-evidence]');
    await activate(evidence.locator('summary'));
    assert.equal(await evidence.evaluate(node => node.open), true);
    for (const other of snippets.filter((_, index) => i !== index)) {
      assert.equal(await other.locator('[data-zzz-room-evidence]').evaluate(node => node.open), false);
    }
    if (i === 3) assert.match(await evidence.innerText(), /32,329점/);
    await activate(evidence.locator('summary'));
  }

  const trial2 = planner.locator('[data-zzz-room-control="select-2"]');
  const despairSelect = planner.locator('[data-zzz-room-control="select-despair"]');
  await trial2.selectOption('phoenix-triple');
  await despairSelect.selectOption('phoenix-triple');
  assert.equal(await trial.nth(1).getAttribute('data-zzz-planner-team'), 'phoenix-triple');
  assert.equal(await despair.getAttribute('data-zzz-planner-team'), 'phoenix-triple');
  assert.equal(await trial.nth(1).getAttribute('data-zzz-squad-members'), await despair.getAttribute('data-zzz-squad-members'));
  const trialBoos = await idsFrom(planner, '[data-zzz-planner-room] [data-zzz-planner-bangboo]', 'zzzPlannerBangboo');
  const despairBoo = await despair.locator('[data-zzz-planner-bangboo]').getAttribute('data-zzz-planner-bangboo');
  assert.equal(new Set(trialBoos).size, 3);
  assert.ok(trialBoos.includes(despairBoo));
  const despairEvidence = despair.locator('[data-zzz-room-evidence]');
  await activate(despairEvidence.locator('summary'));
  assert.match(await despairEvidence.innerText(), /절망[\s\S]*33,843점/);
  assert.doesNotMatch(await despairEvidence.innerText(), /24,263점|32,013점/);
  const bossLink = despair.locator('[data-zzz-room-control="boss-despair"]');
  const detail = await bossLink.evaluate(node => node.href);
  assert.equal(new URL(detail).hash, '#da-20261202-despair-1');
  await Promise.all([page.waitForURL(detail), activate(bossLink)]);
  assert.equal(await page.locator(':target').getAttribute('id'), 'da-20261202-despair-1');
  await Promise.all([page.waitForURL(anchor), activate(page.locator('[data-zzz-catalog-return]').first())]);
  assert.ok(await body.isVisible());
  assert.equal(await trial2.inputValue(), 'phoenix-triple');
  assert.equal(await despairSelect.inputValue(), 'phoenix-triple');
  await page.waitForFunction(() => document.activeElement?.dataset.zzzRoomControl === 'boss-despair');
  await activate(planner.locator('[data-zzz-room-control="pin-despair"]'));
  assert.equal(await despairSelect.inputValue(), '');
  assert.equal(await trial2.inputValue(), 'phoenix-triple');
  await activate(toggle);
  assert.ok(await body.isHidden());
  await activate(toggle);
  assert.equal(await trial2.inputValue(), 'phoenix-triple');
  await checkPortalWidth(page);
}

async function checkAffiliation(page, expectedLabel, assetName) {
  const fact = page.locator('.zzz-profile-facts .zzz-profile-affiliation', { hasText: expectedLabel });
  assert.equal(await fact.innerText(), expectedLabel);
  const logo = fact.locator('img[data-zzz-profile-faction][alt=""]');
  assert.equal(await page.locator('h1 [data-zzz-profile-faction]').count(), 0);
  assert.equal(await page.locator('[data-zzz-profile-faction]').count(), 1);
  assert.ok((await portraitUrl(logo)).endsWith('/site/assets/zzz/factions/' + assetName + '.webp'));
  assert.ok(await fact.evaluate(node => {
    const image = node.firstElementChild?.getBoundingClientRect(), text = node.lastElementChild?.getBoundingClientRect();
    return image?.width >= 20 && image.width <= 24 && image.right < text?.left && image.top < text.bottom && image.bottom > text.top;
  }));
}

async function checkFactionsAndPlugboo(page, address, touch) {
  const activate = control => openControl(control, touch);
  await page.goto(address(agentUrl('1511')));
  await checkAffiliation(page, 'AOD', 'aod');
  await page.goto(address(agentUrl('1611', 'claret-sharp')));
  await checkAffiliation(page, '플린트 공방', 'flint-workshop');
  const f = formation(page);
  const plugbooMembers = ['1611', '1621', '1211'];
  await f.expect('claret-sharp', plugbooMembers);
  const plug = f.current.locator('[data-zzz-bangboo-team] [data-zzz-bangboo-id="54008"]');
  assert.match(await plug.innerText(), /플러그부[\s\S]*발동 조건[\s\S]*전기 2명/);
  const plugUrl = await plug.evaluate(link => link.href);
  assert.equal(new URL(plugUrl).searchParams.get('party'), plugbooMembers.join(','));
  await Promise.all([page.waitForURL(plugUrl), activate(plug)]);
  await checkBangbooCondition(page, '54008', plugbooMembers);
  assert.match(await page.locator('[data-zzz-bangboo-party-use]').innerText(), /전기 이상 축적만[\s\S]*절상·예리를 직접 강화하지 않습니다/);
  await page.goto(address(agentUrl('1611', 'claret-roxy-robin')));
  await f.expect('claret-roxy-robin', ['1611', '1621', '1661']);
  assert.equal(await plug.count(), 0, '전기 2명을 충족하지 않는 편성에는 플러그부를 대체로 표시하지 않는다');
}

async function verifySquadConditions(browser, base) {
  const address = relative => new URL(relative, base).href;
  const offline = base.protocol === 'file:';
  const nangong = formationCatalog({ agent: roster.get('1511'), agents, cards: loadRecommendations().agentGuideTeams.get('1511') });
  const dealerGroup = nangong.groups.find(group => group.id === 'stun-support');
  const expectedDealers = [...new Set(dealerGroup.entries.map(entry => entry.picks[0]))].sort();
  for (const [width, height] of [[320, 568], [390, 844], [1280, 900]]) {
    for (const colorScheme of ['light', 'dark']) {
      const touch = width < 600;
      const context = await browser.newContext({
        viewport: { width, height }, colorScheme, hasTouch: touch, reducedMotion: 'reduce', offline,
      });
      try {
        if (!offline) await context.route(/^https?:/, route =>
          new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.clock.setFixedTime(new Date('2026-12-09T12:00:00+09:00'));
        await checkNangong(page, address, touch, expectedDealers);
        await checkRemielle(page, address, touch);
        await checkSharedPotential(page, address, touch);
        await checkRooms(page, address, touch);
        await checkFactionsAndPlugboo(page, address, touch);
        assert.deepEqual(errors, []);
        console.log('PASS 젠레스 편성 조건 · 교체 키보드 · 회차·절망 · 방부 · 진영', width, colorScheme, offline ? 'offline' : base.href);
      } finally { await context.close(); }
    }
  }
}

module.exports = { archiveBase, verifySquadConditions };
if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try {
      await verifySquadConditions(browser, archiveBase(process.argv[2] || process.env.QA_HTTP_ORIGIN));
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
