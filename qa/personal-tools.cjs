const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { groupEvents, windowFor } = require('../site/calendar.js');
const { events } = require('../site/calendar.json');

const local = pathToFileURL(path.resolve(__dirname, '..') + path.sep).href;
const testTime = '2026-12-12T12:00:00+09:00';

async function checkFit(page) {
  const failures = await page.evaluate(() => {
    const fail = [];
    if (document.documentElement.scrollWidth > innerWidth) fail.push('viewport');
    for (const el of document.querySelectorAll('.finder-columns, .finder-grid, .found-team, .finder-games a, .found-members, .stat-actions, [data-saved-guides], .reward-list, [data-reward-event], .catalog-actions, .guide-party-heading, .calendar-tasks')) {
      if (el.offsetWidth && el.scrollWidth > el.clientWidth + 1) fail.push(el.className + '/' + el.scrollWidth);
    }
    return fail;
  });
  assert.deepEqual(failures, [], page.url());
}

async function checkTeamArrival(page, selected) {
  await selected.waitFor();
  // The static fallback can appear before the deferred selector applies ?formation.
  await page.waitForLoadState('load');
  await selected.locator(':is(h1, h2, h3, h4):focus').waitFor();
  const placement = await selected.evaluate(async team => {
    // Observe any last frame from native fragment navigation after pageshow.
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const heading = document.activeElement;
    const portraits = [...team.querySelectorAll(
      '[data-member-preview] .member-face, [data-zzz-team-primary] img, [data-registered-member] img',
    )].filter(img => img.getClientRects().length);
    return {
      focused: team.contains(heading) && heading.matches('h1, h2, h3, h4'),
      title: heading.getBoundingClientRect().top >= 0,
      portraits: portraits.length >= 3 && portraits.every(img => {
        const rect = img.getBoundingClientRect();
        return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
      }),
    };
  });
  assert.deepEqual(placement, { focused: true, title: true, portraits: true }, page.url());
}

async function visitParties({ page, visit, activate }) {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.initialAnchorBehavior = getComputedStyle(document.documentElement).scrollBehavior;
    }, { once: true });
  });
  await visit('games/hsr/index.html');
  await activate(page.locator('[data-finder-link]'));
  const own = id => page.locator('[data-own-id="' + id + '"]');
  const search = page.locator('[data-owned-search]');
  const state = key => page.locator('[data-party-state="' + key + '"]');
  const count = key => state(key).locator('span').innerText().then(Number);
  const current = page.locator('[data-owned-count]');
  const firstLink = page.locator('[data-found-link]').first();
  await page.locator('[data-own-id][tabindex="0"]').waitFor();
  const visible = page.locator('[data-own-id]:visible');
  assert.equal(await page.locator('[data-own-id][tabindex="0"]').count(), 1);
  await search.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  assert.ok(await visible.nth(1).evaluate(el => el === document.activeElement));
  await page.keyboard.press('End');
  assert.ok(await visible.last().evaluate(el => el === document.activeElement));
  await page.keyboard.press('Home');
  await search.fill('ㅅㅍㅋ');
  assert.match(await own('1501').innerText(), /스파키/);
  await search.press('ArrowDown');
  assert.ok(await own('1501').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Space');
  await search.clear();
  await activate(own('1511'));
  await activate(own('1502'));
  await page.locator('[data-find-with]').selectOption('1501');
  assert.ok(await count('near') > 0);
  assert.equal(await count('ready'), 0);
  await activate(state('near'));
  assert.ok(await firstLink.locator('.is-missing').count() === 1);
  await activate(own('1503'));
  await activate(state('ready'));
  assert.ok(await count('ready') > 0);
  const jump = page.locator('[data-show-teams]');
  if (await jump.isVisible()) {
    assert.ok(await jump.evaluate(el => el.parentElement.clientHeight <= 54));
    await activate(jump);
    assert.ok(await state('ready').evaluate(button => button === document.activeElement));
    assert.ok(!await search.isVisible());
  }
  await checkFit(page);
  const link = page.locator('[data-found-link][href*="hsr-sparxie-team"]').first();
  const shared = await link.evaluate(a => a.href);
  if (page.viewportSize().width >= 768) await link.press('Enter');
  else await activate(link);
  await checkTeamArrival(page, page.locator('[data-party-preview="hsr-sparxie-team"]:visible'));
  await activate(page.getByText('← 내 파티 찾기', { exact: true }));
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-found-link'));
  assert.equal(await page.locator('[data-find-with]').inputValue(), '1501');
  assert.equal(await state('ready').getAttribute('aria-pressed'), 'true');
  assert.match(await current.innerText(), /4 \//);
  if (!await search.isVisible()) await activate(page.locator('[data-owned-picker] summary'));
  await activate(page.locator('[data-owned-low]'));
  await activate(page.locator('[data-owned-undo]'));
  assert.match(await current.innerText(), /4 \//);
  await activate(page.locator('[data-owned-reset]'));
  assert.match(await current.innerText(), /0 \//);
  await activate(page.locator('[data-owned-undo]'));
  await activate(page.locator('[data-clear-member]'));
  await activate(state('all'));
  await activate(page.locator('[data-more-teams]'));
  assert.equal(await page.locator('[data-found-link]').count(), 24);
  const group = page.locator('.found-variants').first();
  const alternatives = group.locator('[data-found-link]');
  assert.equal(await alternatives.count(),0, '접힌 후보는 열 때 생성한다');
  await activate(group.locator(':scope > summary'));
  await alternatives.first().waitFor();
  const number = await alternatives.count();
  await activate(group.locator(':scope > summary'));
  await activate(group.locator(':scope > summary'));
  assert.equal(await alternatives.count(),number, '다시 열어도 후보가 중복되지 않는다');
  await visit('guides/hsr-aha/index.html');
  const toggle = page.locator('[data-owner-game]');
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await activate(toggle);
  await activate(page.locator('a.profile-finder'));
  await current.waitFor();
  assert.equal(await page.locator('[data-find-with]').inputValue(), '1511');
  assert.equal(await own('1511').getAttribute('aria-pressed'), 'false');
  assert.match(await current.innerText(), /3 \//);
  await checkFit(page);
  for (const game of ['zzz', 'genshin', 'nte', 'wuwa']) {
    await activate(page.locator('.finder-games a[href*="' + game + '-parties/"]'));
    await page.locator('[data-party-finder="' + game + '"]').waitFor();
    await firstLink.waitFor();
    assert.match(await current.innerText(), /0 \//);
    const team = await page.locator('[data-party-index]').evaluate(el => JSON.parse(el.textContent)[0]);
    for (const id of team.members) await activate(own(id));
    assert.ok(await count('ready') > 0);
    await activate(state('ready'));
    assert.equal(await firstLink.locator('.is-missing').count(), 0);
    await checkFit(page);
    const url = await firstLink.evaluate(a => a.href);
    const formation = new URL(url).searchParams.get('formation');
    await activate(firstLink);
    const guide = game === 'zzz' ? '[data-zzz-formation-active] [data-zzz-team]' : '[data-registered-team]:visible';
    const selected = page.locator(guide).first();
    await checkTeamArrival(page, selected);
    assert.equal(await page.evaluate(() => window.initialAnchorBehavior), 'auto');
    assert.equal(await page.evaluate(() => document.documentElement.style.scrollBehavior), '');
    assert.equal(await selected.getAttribute(game === 'zzz' ? 'data-zzz-team' : 'data-registered-team'), formation);
    await activate(page.getByText('← 내 파티 찾기', { exact: true }));
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-found-link'));
    assert.equal(await firstLink.evaluate(a => a.href), url);
  }
  await visit(shared);
  assert.equal(await page.getByText('← 내 파티 찾기', { exact: true }).count(), 0);
  assert.equal(await page.locator('[data-party-preview] :focus').count(), 0);
}

async function visitStats({ page, visit, activate }) {
  const open = page.locator('.stat-compare:visible summary').first();
  const controls = page.locator('.stat-actions:visible').first();
  const save = controls.getByText('저장', { exact: true });
  async function saveCurrent() {
    await activate(save);
    // A calculated difference is visible even before the save tap takes effect.
    await page.locator('.stat-compare:visible .stat-save-status').first().filter({ hasText: '이 기기에 저장됨' }).waitFor();
    assert.ok(await save.isDisabled(), page.url());
  }
  const input = page.locator('.stat-personal input:visible').first();
  const output = page.locator('.stat-personal output:visible').first();
  const entry = 'guides/hsr-pearl/index.html?build=eagle-rotation#targets';
  const goals = page.locator('#build-eagle-rotation-stat-row-1 .stat-personal select');
  await visit(entry);
  await activate(open);
  await goals.selectOption({ label: '162' });
  await input.fill('155');
  await page.reload();
  await activate(open);
  assert.equal(await goals.inputValue(), '', '미저장 입력은 복원하지 않는다');
  await goals.selectOption({ label: '162' });
  await input.fill('-');
  assert.ok(await save.isDisabled());
  await input.fill('155');
  await saveCurrent();
  assert.equal(await output.innerText(), '7 낮음');
  await checkFit(page);
  for (const [url, value, expected] of [
    ['games/zzz/agents/1041/index.html?disc=default#setup', '2,935', '1 낮음'],
    ['games/genshin/characters/mualani/index.html#targets', '43,000', '1,000 낮음'],
    ['games/wuwa/characters/shorekeeper/index.html#targets', '229.5%', '0.5%p 낮음'],
    ['games/nte/characters/zero/index.html#targets', '21,000', '조건 충족'],
  ]) {
    await visit(url);
    await activate(open);
    assert.equal(await input.inputValue(), '');
    await input.fill(value);
    await saveCurrent();
    assert.equal(await output.innerText(), expected);
    await checkFit(page);
    if (url.includes('/zzz/')) {
      await activate(controls.getByText('종결', { exact: true }));
      assert.equal(await input.inputValue(), '');
      await input.fill('2900');
      await saveCurrent();
      await activate(page.locator('[data-profile-stat-option=burn]:visible').first());
      await activate(open);
      assert.equal(await input.inputValue(), '');
    }
  }
  await visit('tools/index.html');
  const finder = page.locator('a[href*="/hsr-parties/"]');
  await activate(finder);
  await activate(page.getByText('← 도구 모음', { exact: true }));
  await finder.waitFor();
  await page.waitForFunction(() => document.activeElement?.href?.includes('/hsr-parties/'));
  await activate(page.locator('[data-stat-library] summary'));
  const saved = page.locator('[data-saved-guides] a');
  assert.equal(await saved.count(), 6);
  await checkFit(page);
  const zzz = page.locator('[data-saved-guides] a[href*="disc=default"][href*="compare=final"]');
  await activate(zzz);
  await input.waitFor();
  assert.equal(await input.inputValue(), '2900');
  await activate(controls.getByText('입력 지우기', { exact: true }));
  assert.equal(await input.inputValue(),'');
  await activate(controls.getByText('저장값 불러오기', {exact:true}));
  assert.equal(await input.inputValue(),'2900');
  const remove = controls.getByText('저장값 삭제',{exact:true});
  const dialogs = [];
  for (const approve of [false,true]) {
    page.once('dialog', async d=>{
      dialogs.push(d.message());
      if (approve) await d.accept(); else await d.dismiss();
    });
    await activate(remove);
    assert.equal(await input.inputValue(),'2900');
    assert.equal(await remove.isHidden(),approve);
  }
  assert.equal(dialogs.length,2);
  assert.ok(dialogs.every(text=>text.includes('종결') && text.includes('저장값')));
  await activate(controls.getByText('권장', { exact: true }));
  assert.equal(await input.inputValue(), '2,935');
  await activate(page.getByText('← 저장한 스탯', { exact: true }));
  await saved.first().waitFor();
  assert.equal(await saved.count(), 5);
  await activate(page.locator('[data-saved-guides] a[href*="hsr-pearl"]'));
  await input.waitFor();
  assert.equal(await goals.locator(':checked').innerText(), '162');
  assert.equal(await input.inputValue(), '155');
  assert.equal(await output.innerText(), '7 낮음');
  assert.ok(!page.url().includes('155'));
}

async function visitCalendar({ page, visit, activate }) {
  await visit('index.html');
  const id = 'hsr-47-fluffy-kitchen';
  const peer = 'hsr-47-road-to-fame';
  const group = groupEvents(events.filter(item => item.id === id || item.id === peer), windowFor(Date.parse(testTime)).today)[0];
  const trigger = page.locator('[data-calendar-event=' + JSON.stringify(group.id) + ']');
  assert.equal(await page.locator('[data-hide-completed]').count(),0);
  await trigger.press('Enter');
  const popup = page.locator('[data-calendar-tooltip]');
  assert.equal(await popup.locator('[data-check-event]').count(),0);
  const actions = identifier => popup.locator('[data-calendar-share="' + identifier + '"]');
  await actions(id).waitFor();
  await actions(peer).waitFor();
  const launch = page.locator('[data-calendar-tooltip] [data-preview-for="' + id + '"]');
  await activate(launch);
  const reward = page.locator('[data-reward-event="' + id + '"]');
  await reward.waitFor();
  assert.ok(await reward.evaluate(el => el === el.parentElement.firstElementChild));
  const box = reward.locator('[type=checkbox]');
  const amount = reward.locator('[type=number]');
  const baseline = page.locator('[data-shortfall]');
  const scenario = page.locator('[data-reward-projection]');
  const shortfall = await baseline.textContent();
  assert.equal(await box.isChecked(), false);
  await activate(box);
  await amount.fill('1201');
  assert.equal(await amount.getAttribute('aria-invalid'), 'true');
  assert.equal(await scenario.textContent(), '입력 확인');
  await amount.fill('160');
  assert.equal(await scenario.textContent(), '보유 0회분 → 선택 포함 1회분 · +1회 · 성옥 54,240개 부족');
  await amount.fill('159');
  assert.equal(await scenario.textContent(), '보유 0회분 → 선택 포함 0회분 · 성옥 54,241개 부족');
  await amount.fill('1200');
  assert.equal(await scenario.textContent(), '보유 0회분 → 선택 포함 7회분 · +7회 · 성옥 53,200개 부족');
  assert.equal(await baseline.textContent(), shortfall);
  assert.equal(await page.locator('input[name=crystals]').inputValue(), '0');
  await checkFit(page);
  await activate(page.locator('[type=reset]'));
  assert.ok(!(await box.isChecked()));
  await visit('index.html');
  await trigger.press('Enter');
  assert.equal(await popup.locator('input[type=checkbox]').count(),0);
  assert.ok(await launch.isVisible(), '계산기에서 선택해도 공개 보상이 사라지지 않는다');
  await actions(peer).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await trigger.evaluate(button => button === document.activeElement));
  const pair = events.filter(event => ['hsr-47-aha-trial', 'hsr-47-phase-2-trials'].includes(event.id));
  const pairKey = groupEvents(pair, windowFor(Date.parse(testTime)).today)[0].id;
  const pairButton = page.locator('[data-calendar-event=' + JSON.stringify(pairKey) + ']');
  await pairButton.press('Enter');
  for (const member of pair) await actions(member.id).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await pairButton.evaluate(button => button === document.activeElement));
  await visit('tools/gacha/index.html?game=hsr');
  await activate(page.locator('[data-reward-panel]:visible > summary'));
  assert.ok(await reward.isVisible());
  assert.ok(!await box.isChecked());
  await activate(page.locator('[data-draw-game=wuwa]'));
  await activate(page.locator('[data-draw-goal=motive]'));
  assert.equal(await page.locator('[data-reward-event][data-type=charTickets]:not([hidden])').count(), 0);
  await visit('tools/gacha/index.html?game=wuwa&event=wuwa-38-bygone-dreams#draw-rewards');
  const changeGoal = page.locator('[data-reward-panel]:visible .reward-switch:not([data-pickup-goal])');
  assert.ok(await changeGoal.isVisible());
  assert.equal(await page.locator('[data-draw-goal=motive]').getAttribute('aria-pressed'), 'true');
  await activate(changeGoal);
  const ticket = page.locator('[data-linked-reward] input[type=checkbox]');
  assert.ok(await ticket.isVisible() && !await ticket.isChecked());
  assert.equal(await page.locator('[data-draw-goal=character]').getAttribute('aria-pressed'), 'true');
  const amountBefore = await page.locator('[name=character-tickets]').inputValue();
  await activate(ticket);
  assert.match(await scenario.textContent(), /선택 포함 5회분 · \+5회/);
  assert.equal(await page.locator('[name=character-tickets]').inputValue(), amountBefore);
  await checkFit(page);
  await activate(page.locator('[data-draw-game=silverpalace]'));
  // No dated Silver Palace rewards are claimable on Dec 12, before launch.
  assert.equal(await page.locator('[data-reward-panel]:visible').count(), 0);
}

async function visitFilters({ page, visit, activate }) {
  // Supply text before deferred app.js executes, as on a slow connection.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const input = document.querySelector('[data-character-query], [data-query]');
      if (input) {
        input.value = '스파키';
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await visit('games/hsr/index.html');
  assert.equal(await page.locator('[data-character-query]').inputValue(), '스파키');
  assert.equal(await page.locator('[data-character]:visible').count(), 1);
  const label = page.locator('.facet-expand[aria-controls="facet-options-path"]');
  if (page.viewportSize().width < 600) {
    await activate(label);
    const row = page.locator('#facet-options-path');
    assert.ok(await row.evaluate(el => el.clientHeight > 60 && el.scrollWidth <= el.clientWidth + 1));
    const path = await page.locator('[data-character]:visible').getAttribute('data-path');
    await activate(row.locator('[data-character-path="' + path + '"]'));
    const entry = page.locator('[data-character]:visible');
    const href = await entry.evaluate(link => link.href);
    await activate(entry);
    await page.waitForURL(href);
    await page.goBack();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-character'));
    assert.equal(await label.getAttribute('aria-expanded'), 'true');
    await activate(label);
    assert.ok(await row.locator('[aria-pressed=true]').evaluate(el => el.getBoundingClientRect().right <= innerWidth));
  } else assert.ok(!await label.isVisible());
  await checkFit(page);
  await visit('search/index.html');
  assert.equal(await page.locator('[data-query]').inputValue(), '스파키');
  assert.match(await page.locator('[data-entry]:visible').first().innerText(), /스파키/);
  assert.ok(!await page.locator('[data-empty]').isVisible());
}

async function verifyLocalData(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, offline: base === local });
  const first = await context.newPage();
  const second = await context.newPage();
  const errors = [];
  for (const page of [first, second]) {
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(base === local ? 10000 : 25000);
  }
  const url = href => new URL(href, base).href;
  const profile = url('games/zzz/agents/1041/index.html?disc=default#setup');
  const field = page => page.locator('.stat-personal input:visible').first();
  const compare = page => page.locator('.stat-compare:visible summary').first().click();
  const save = page => page.locator('.stat-actions:visible').first().getByText('저장', { exact: true }).click();
  try {
    await first.goto(url('tools/zzz-parties/index.html'));
    await second.goto(profile);
    await second.locator('[data-owner-game]').click();
    await first.waitForFunction(() => document.querySelector('[data-own-id="1041"]').getAttribute('aria-pressed') === 'true');
    await first.locator('[data-own-id="1041"]').click();
    await second.waitForFunction(() => document.querySelector('[data-owner-game]').getAttribute('aria-pressed') === 'false');
    console.log('PASS 보유 목록 양방향 동기화');
    await first.goto(profile);
    await compare(first);
    await compare(second);
    await field(first).fill('3000');
    await save(first);
    await second.waitForFunction(() => [...document.querySelectorAll('.stat-personal input')].find(el => el.offsetWidth)?.value === '3000');
    await field(second).fill('2910');
    await field(first).fill('2900');
    await save(first);
    await second.locator('.stat-save-status:visible').filter({ hasText: '다른 탭' }).waitFor();
    assert.equal(await field(second).inputValue(), '2910');
    assert.ok(await field(second).evaluate(el => el === document.activeElement), '변경 중인 입력 초점을 유지');
    await second.reload();
    await compare(second);
    assert.equal(await field(second).inputValue(), '2900');
    console.log('PASS 스탯 저장 동기화와 미저장 입력 유지');
    await first.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
    });
    await first.goto(url('tools/hsr-parties/index.html'));
    await first.locator('[data-own-id="1511"]').click();
    assert.match(await first.locator('[data-owned-count]').innerText(), /^1 /);
    assert.match(await first.locator('[data-owned-note]').innerText(), /화면/);
    await first.goto(profile);
    await compare(first);
    await field(first).fill('2935');
    await save(first);
    assert.equal(await first.locator('.stat-personal output:visible').first().innerText(), '1 낮음');
    assert.match(await first.locator('.stat-save-status:visible').first().textContent(), /저장 공간/);
    console.log('PASS 저장 차단 시 파티 검색과 비교');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function verifyPersonal(browser, base = local) {
  for (const [width, height, colorScheme] of [[320, 568, 'dark'], [390, 844, 'light'], [1280, 840, 'dark']]) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme, hasTouch: width < 500, offline: base === local });
    const page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(base === local ? 7000 : 20000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', res => { if (res.status() >= 400) errors.push(res.url()); });
    await page.clock.setFixedTime(new Date(testTime));
    const ops = { page, visit: href => page.goto(new URL(href, base).href), activate: el => width < 500 ? el.tap() : el.click() };
    try {
      for (const run of [visitParties, visitStats, visitCalendar, visitFilters]) {
        await run(ops);
        assert.deepEqual(errors, []);
        console.log('PASS', width, colorScheme, run.name);
      }
    } catch (error) {
      console.error(width, page.url(), errors);
      throw error;
    } finally { await context.close(); }
  }
  await verifyLocalData(browser, base);
}

if (require.main === module) {
  (async () => {
    const browser = await require('playwright').chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH });
    try { await verifyPersonal(browser, process.argv[2]); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { verifyPersonal };
