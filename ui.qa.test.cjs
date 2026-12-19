const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const { verifyZzzAgents } = require('./qa/zzz-agents.cjs');
const { verifyZzzLibrary } = require('./qa/zzz-library.cjs');
const { verifyZzzRecommendations } = require('./qa/zzz-recommendations.cjs');
const { verifyGameAtlas } = require('./qa/game-catalog-atlas.cjs');
const { verifyFieldGuide } = require('./qa/field-guide.cjs');
const { verifyRedeemGames } = require('./qa/redeem-games.cjs');
const engine = require('./engine.js');
const state = require('./state.js');
// Run with an existing Playwright installation; no production dependency is needed.
const launch={headless:true};
if(process.env.PLAYWRIGHT_CHROME_PATH)launch.executablePath=process.env.PLAYWRIGHT_CHROME_PATH;

// Cloud browsers can use the project server when file navigation is unavailable.
const serverOrigin = process.env.QA_HTTP_ORIGIN && new URL(process.env.QA_HTTP_ORIGIN).origin;
function testUrl(...parts) {
  const file = path.join(...parts);
  return serverOrigin ? new URL(file, serverOrigin).href : pathToFileURL(path.join(__dirname, file)).href;
}
function externalRequest(url) {
  return /^https?:/.test(url) && new URL(url).origin !== serverOrigin;
}
async function qaContext(browser, options) {
  const context = await browser.newContext({...options, offline: !serverOrigin});
  if (serverOrigin) await context.route(/^https?:/, route =>
    externalRequest(route.request().url()) ? route.abort() : route.continue());
  return context;
}

async function verifyCalendarHover(page, home) {
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00+09:00'));
  await page.goto(home);
  const deadlines = page.locator('[data-calendar-deadlines]');
  const summary = deadlines.locator(':scope > summary');
  await summary.click();
  const jump = deadlines.locator('[data-calendar-jump="nte-15-elyms"]');
  const tomorrow = deadlines.locator('[data-deadline-day="내일"]');
  await tomorrow.locator(':scope > summary').press('Enter');
  const sharedCutoff = tomorrow.locator('.calendar-deadline-group').filter({has: page.locator('[data-calendar-jump="nte-15-elyms"]')});
  assert.match(await sharedCutoff.locator('h3').innerText(), /12\/2 06:59/);
  assert.equal(await sharedCutoff.locator('button[data-calendar-jump^="nte-"]').count(), 4);
  const group = sharedCutoff.locator('[data-deadline-bundle]').filter({has: page.locator('[data-calendar-jump="nte-15-elyms"]')});
  assert.match(await group.locator('summary').innerText(), /이환 · 픽업 4건/);
  assert.equal(await jump.isVisible(),false);
  await group.locator('summary').press('Enter');
  assert.equal(await group.locator('input').count(),0);
  await jump.press('Enter');
  const highlighted = page.locator('[data-calendar-member="nte-15-elyms"][data-highlighted]');
  await highlighted.waitFor();
  assert.ok(await highlighted.evaluate(el=>el===document.activeElement));
  assert.match(await highlighted.innerText(),/디지털 드림[\s\S]*12\/2 06:59/);
  // Capture a per-member URL without touching the system clipboard.
  await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{configurable:true,
    value:{async writeText(value){window.copiedSchedule = value;}}}) && true);
  await highlighted.locator('[data-calendar-share]').press('Enter');
  const copied = new URL(await page.evaluate(()=>window.copiedSchedule));
  assert.equal(copied.searchParams.get('calendarEvent'),'nte-15-elyms');
  assert.equal(copied.hash,'#calendar-title');
  await page.evaluate(()=>{ delete navigator.clipboard; delete window.copiedSchedule; });
  await page.keyboard.press('Escape');
  assert.ok(await jump.evaluate(el=>el===document.activeElement));
  await summary.click();

  const row = page.locator('[data-calendar-row][data-game="nte"] [data-calendar-event]').filter({hasText: '엘림'}).first();
  await page.mouse.move(1, 1);
  await row.evaluate(el => {
    el.scrollIntoView({block: 'center', inline: 'start', behavior: 'instant'});
    window.scrollBy({top: el.getBoundingClientRect().top - innerHeight * .77, behavior: 'instant'});
  });
  const anchor = await row.boundingBox();
  const x = Math.min(page.viewportSize().width - 32, Math.max(28, anchor.x + 100));
  await page.mouse.move(x, anchor.y + anchor.height / 2);
  const details = page.locator('[data-calendar-tooltip]');
  await details.waitFor();
  const popup = await details.boundingBox();
  const popupBottom = popup.y + popup.height;
  assert.ok(popupBottom < anchor.y, 'the long pickup popup opens above the bar');
  const cursorX = Math.max(popup.x + 12, Math.min(x, popup.x + popup.width - 12));
  await page.mouse.move(cursorX, anchor.y + 1, {steps: 6});
  await page.mouse.move(cursorX, (anchor.y + popupBottom) / 2, {steps: 3});
  // A reader can pause between the trigger and the popup without losing the original event.
  await page.waitForTimeout(350);
  await page.mouse.move(cursorX, popupBottom - 12, {steps: 4});
  assert.equal(await row.getAttribute('aria-expanded'), 'true');
  const member = details.locator('[data-calendar-member="nte-15-elyms"]');
  assert.match(await member.innerText(), /엘림/);
  assert.equal(await details.locator('[data-calendar-share]').count(),4);
  assert.equal(await details.locator('[data-check-event], input[type=checkbox]').count(),0);
  await page.mouse.wheel(0, 160);
  assert.ok(await details.isVisible());
  await page.keyboard.press('Escape');
  await details.waitFor({state: 'hidden'});
  await summary.click();
  assert.ok(await jump.isVisible());
  await summary.click();
}

async function verifyDraftRecovery(page, peer) {
  const select = page.locator('[data-team-select="0"]');
  const slots = target => target.locator('[data-team-half="0"] [data-team-slot]').evaluateAll(nodes => nodes.map(n => n.dataset.teamMember));
  const edit = (target, index) => target.locator('[data-team-half="0"] [data-team-edit]').nth(index).click();
  const choose = (target, id) => target.locator('[data-team-choice="' + id + '"]').click();
  const prepare = async (target, index, term) => {
    await edit(target, index);
    await target.locator('[data-team-query]').fill(term);
  };
  const clearAndReload = async () => {
    const values = await slots(page);
    assert.equal(values.filter(Boolean).length, 1);
    await edit(page, values.findIndex(Boolean));
    await page.locator('[data-team-remove]').click();
    await page.reload();
    assert.deepEqual(await slots(page), ['', '', '', '']);
  };

  // A failed slot write must survive a real storage event from a second tab.
  await select.selectOption('free');
  await peer.reload();
  await page.evaluate(() => {
    const base = 'fluffy-team-planner-draft-v1:0';
    const { revision } = JSON.parse(localStorage.getItem(base));
    const firstSlotKey = `${base}:${revision}:0`;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key !== firstSlotKey) return original.call(this, key, value);
      Storage.prototype.setItem = original;
      throw new DOMException('one failed slot write', 'QuotaExceededError');
    };
  });
  await prepare(page, 0, '선데이');
  await choose(page, '1313');
  const status = page.locator('[data-team-status]');
  assert.match(await status.innerText(), /저장되지 않은/);
  // A mode notification can arrive while this tab is temporarily unable to read the party.
  await page.evaluate(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function(key) {
      if (key !== 'fluffy-team-planner-draft-v1:0') return original.call(this, key);
      Storage.prototype.getItem = original;
      throw new DOMException('one failed party read', 'SecurityError');
    };
  });
  const otherMode = await peer.locator('[data-team-count][aria-pressed="false"]').getAttribute('data-team-count');
  await peer.locator(`[data-team-count="${otherMode}"]`).click();
  await page.locator(`[data-team-count="${otherMode}"][aria-pressed="true"]`).waitFor();
  assert.equal((await slots(page))[0], '1313');
  await prepare(peer, 1, '제레');
  await choose(peer, '1102');
  await page.locator('[data-team-half="0"] [data-team-member="1102"]').waitFor();
  assert.deepEqual(await slots(page), ['1313', '1102', '', '']);
  await prepare(page, 2, '곽향');
  await choose(page, '1217');
  assert.doesNotMatch(await status.innerText(), /저장되지 않은/);
  await page.reload();
  assert.deepEqual(await slots(page), ['1313', '1102', '1217', '']);

  await prepare(page, 3, 'ㅅㄷㅇ');
  const choices = page.locator('[data-team-choice]');
  assert.equal(await choices.count(), 1);
  assert.equal(await choices.getAttribute('data-team-choice'), '1313');
  assert.ok(await choices.isDisabled(), 'an initial search keeps duplicate deployments blocked');
  const query = page.locator('[data-team-query]');
  await query.fill('ㅇㅂㄴㅅㅇ');
  await query.press('Enter');
  const evanescia = page.locator('[data-team-choice="1505"]');
  assert.ok(await evanescia.evaluate(node => node === document.activeElement));
  await evanescia.press('Enter');
  assert.equal((await slots(page))[3], '1505');

  // Hold cross-tab notifications until both user inputs have committed.
  for (const tab of [page, peer]) await tab.addInitScript(() =>
    window.addEventListener('storage', event => event.stopImmediatePropagation()));
  for (const [first, second, term] of [['1005', '1005', '카프카'], ['8006', '8008', '개척자']]) {
    await select.selectOption('free');
    await Promise.all([page.reload(), peer.reload()]);
    await prepare(page, 0, term);
    await prepare(peer, 1, term);
    await Promise.all([choose(page, first), choose(peer, second)]);
    await page.reload();
    await clearAndReload();
  }
  // The same slot keeps the last accepted edit even with delayed notifications.
  await peer.reload();
  await prepare(page, 0, '카프카');
  await prepare(peer, 0, '제레');
  await choose(page, '1005');
  await choose(peer, '1102');
  await page.reload();
  assert.deepEqual(await slots(page), ['1102', '', '', '']);

  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('fluffy-team-planner-draft-v1')) localStorage.removeItem(key);
    localStorage.setItem('fluffy-team-planner-draft-v1', JSON.stringify({teams: [{slots:['8006','8008',null,null]}]}));
  });
  await page.reload();
  await clearAndReload();

  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'fluffy-team-planner-draft-v1:0') {
        Storage.prototype.setItem = original;
        throw new DOMException('one failed write', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });
  const preset = 'hsr-jing-yuan-team';
  await select.selectOption(preset);
  await prepare(page, 0, '카프카');
  await choose(page, '1005');
  const current = await slots(page);
  await page.reload();
  assert.equal(await select.inputValue(), preset);
  assert.deepEqual(await slots(page), current);
}

async function verifyThirdParty(page) {
  const front = page.locator('[data-team-half="0"]');
  const third = page.locator('[data-team-half="2"]');
  const picker = page.locator('[data-team-picker]');
  const query = picker.locator('[data-team-query]');
  const kafka = picker.locator('[data-team-choice="1005"]');
  await page.locator('[data-team-count="3"]').click();
  await third.locator('[data-team-select]').selectOption('free');
  await third.locator('[data-team-edit="0"]').press('Enter');
  await query.fill('카프카');
  await kafka.press('Enter');
  await picker.waitFor({state: 'hidden'});
  assert.equal(await third.locator('[data-team-member="1005"]').count(), 1);

  const members = panel => panel.locator('[data-team-slot]').evaluateAll(slots => slots.map(slot => slot.dataset.teamMember));
  const back = page.locator('[data-team-half="1"]');
  const backBefore = await members(back);
  await third.locator('[data-team-edit="3"]').click();
  await query.fill('아스타');
  await picker.locator('[data-team-choice="1009"]').click();
  await back.locator('[data-team-edit="1"]').click();
  await picker.locator('[data-team-remove]').click();
  await third.locator('[data-team-edit="3"]').click();
  await query.fill('제레');
  await picker.locator('[data-team-choice="1102"]').click();

  const mainSlot = front.locator('[data-team-edit="0"]');
  await mainSlot.click();
  await query.fill('카프카');
  assert.ok(await kafka.isDisabled(), 'the active third party occupies this character');
  await page.keyboard.press('Escape');
  await picker.waitFor({state: 'hidden'});
  assert.ok(await mainSlot.evaluate(el => el === document.activeElement), 'closing even a populated search restores the slot focus');
  await page.locator('[data-team-count="2"]').click();
  const frontBefore = await members(front);
  await page.reload();
  assert.equal(await page.locator('[data-team-count="2"]').getAttribute('aria-pressed'), 'true');
  assert.ok(await third.isHidden());
  assert.deepEqual(await members(front), frontBefore);
  assert.equal(frontBefore[2], '1202', 'recommended alternative survives reload');
  assert.deepEqual(await members(back), backBefore.map((id, index) => index === 1 ? '' : id));
  await mainSlot.click();
  await query.fill('카프카');
  await kafka.click();
  await picker.waitFor({state: 'hidden'});
  assert.equal(await front.locator('[data-team-member="1005"]').count(), 1, 'a preset leader can be freely replaced');
  await page.locator('[data-team-count="3"]').click();
  await page.reload();
  assert.equal(await page.locator('[data-team-count="3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await front.locator('[data-team-select]').inputValue(), 'hsr-jing-yuan-team');
  assert.equal(await front.locator('[data-team-member="1005"]').count(), 1);
  assert.deepEqual(await members(third), ['1005', '', '', '1102']);
  assert.equal(await page.locator('[data-team-half] [data-team-conflict]').count(), 2, 'restoring the third party restores its draft and recomputes duplicates');
  await third.locator('[data-team-edit="0"]').click();
  await picker.locator('[data-team-remove]').click();
  await picker.waitFor({state: 'hidden'});
  assert.equal(await page.locator('[data-team-half] [data-team-conflict]').count(), 0);
  const otherTab = await page.context().newPage();
  await otherTab.goto(page.url());
  const otherFront = otherTab.locator('[data-team-half="0"]');
  assert.deepEqual(await members(otherFront), await members(front));
  await front.locator('[data-team-reset]').click();
  await otherTab.locator('[data-team-count="3"]').click();
  await otherTab.locator('[data-team-count="2"]').click();
  await page.locator('[data-team-count="2"][aria-pressed="true"]').waitFor();
  await page.reload();
  assert.equal((await members(front))[0], '1204', 'a mode click in another tab preserves the reset');
  await page.locator('[data-team-count="3"]').click();
  await third.locator('[data-team-reset]').click();
  await back.locator('[data-team-select]').selectOption('');
  await page.reload();
  assert.deepEqual(await members(front), ['1204', '1313', '1512', frontBefore[3]]);
  assert.ok(await front.locator('[data-team-reset]').isDisabled());
  assert.deepEqual(await members(third), ['', '', '', '']);
  assert.equal(await back.locator('[data-team-select]').inputValue(), '');
  assert.ok(await back.locator('[data-team-empty]').isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await front.locator('[data-team-select]').selectOption('free');
  await otherTab.reload();
  await front.locator('[data-team-edit="0"]').click();
  await page.locator('[data-team-query]').fill('카프카');
  await otherFront.locator('[data-team-edit="1"]').click();
  await otherTab.locator('[data-team-query]').fill('제레');
  await Promise.all([
    page.locator('[data-team-choice="1005"]').click(),
    otherTab.locator('[data-team-choice="1102"]').click(),
  ]);
  for (const tab of [page, otherTab]) {
    await tab.reload();
    assert.deepEqual(await members(tab.locator('[data-team-half="0"]')), ['1005', '1102', '', '']);
  }
  await verifyDraftRecovery(page, otherTab);
  await otherTab.close();
}

async function verifySubstituteInvestments(page, width) {
  await page.goto(testUrl('guides/hsr-firefly-super-break/index.html'));
  const party = page.locator('[data-party-preview]');
  const chooser = party.locator('[data-cost-variant-choices]');
  const budget = chooser.locator('[data-cost-variant-choice="1310,1303,8006,1301"]');
  assert.ok(await budget.isHidden(), 'alternative investments start collapsed');
  await chooser.locator('summary').press('Enter');
  if (width < 768) await budget.tap();
  else await budget.press('Enter');
  assert.equal(await budget.getAttribute('aria-pressed'), 'true');
  if (width >= 768) assert.ok(await budget.evaluate(button => button === document.activeElement));
  assert.equal(await party.locator('[data-cost-base]').innerText(), '1');
  assert.equal(await party.locator('[data-cost-goal]').textContent(), '4');
  const selected = party.locator('[data-cost-selected]');
  assert.deepEqual(await selected.locator('.cost-step:visible summary strong').allTextContents(), ['완·매 1돌', '반디 1돌', '반디 2돌']);
  await selected.locator('.cost-more > summary').press('Enter');
  assert.deepEqual(await selected.locator('.cost-total:visible').allTextContents(), ['1코','2코','3코','4코']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const slot = party.locator('[data-member-id="1225"] [data-slot-alternatives]');
  await slot.locator('summary').first().press('Enter');
  await slot.locator('[data-party-option="1225"]').press('Enter');
  assert.ok(await party.locator('[data-cost-variant]').isVisible());
  assert.ok(await selected.isHidden());
  assert.equal(await budget.getAttribute('aria-pressed'), 'false');
  assert.equal(await party.locator('[data-cost-base]').innerText(), '2');
  await party.locator('[data-party-reset]').press('Enter');
  assert.ok(await party.locator('[data-cost-default]').isVisible());
  assert.equal(await party.locator('[data-cost-base]').innerText(), '4');
}

async function verifyExpiredCodeFeedback(page) {
  await page.setContent(`<details class="home-codes" open>
    <summary>리딤코드 <span data-code-caption></span> <small></small></summary>
    <button type="button" data-code-filter="hsr" aria-pressed="true">스타레일</button>
    <ul><li data-game="hsr" data-end=""><code>SAMPLE</code><details class="code-expiry"><summary class="code-deadline">~??/??</summary>기한 미공개</details><button>복사</button></li></ul>
    <p data-empty hidden></p><p role="status"></p></details>`);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: () => Promise.resolve() },
  }));
  await page.addScriptTag({ path: path.join(__dirname, 'site/redeem-codes.js') });
  const button = page.getByRole('button', {name: '복사'});
  const selected = page.locator('[data-code-filter="hsr"][aria-pressed="true"]');
  const status = page.getByRole('status');
  await button.press('Enter');
  assert.equal(await status.textContent(), 'SAMPLE 복사됨');
  assert.equal(await page.locator('[data-code-used],[data-code-unused]').count(), 0);
  await page.evaluate(() => {
    document.querySelector('.home-codes li').dataset.end = '1';
    window.dispatchEvent(new Event('pageshow'));
  });
  assert.equal(await status.textContent(), '');
  assert.ok(await selected.evaluate(el => el === document.activeElement));
  await page.evaluate(() => {
    delete document.querySelector('.home-codes li').dataset.end;
    window.dispatchEvent(new Event('pageshow'));
  });
  // Simulate a second clipboard request that completes after its row expires.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => new Promise(resolve => { window.finishCopy = resolve; });
  });
  await button.press('Enter');
  await page.evaluate(() => {
    document.querySelector('.home-codes li').dataset.end = '1';
    window.dispatchEvent(new Event('pageshow'));
    window.finishCopy();
  });
  assert.equal(await button.isVisible(), false);
  assert.equal(await status.textContent(), '');
  assert.ok(await selected.evaluate(el => el === document.activeElement));
}

async function verifyDecemberCalendar(page, home) {
  const visit = async time => {
    await page.clock.setFixedTime(new Date(time + '+09:00'));
    await page.goto(home);
  };
  await visit('2026-12-01T12:00:00');
  for (const type of ['pass', 'login', 'claim']) {
    const toggle = page.locator('[data-calendar-type="' + type + '"]');
    if (await toggle.getAttribute('aria-pressed') !== 'true') await toggle.click();
  }
  const tip = page.locator('[data-calendar-tooltip]');
  async function open(id) {
    const { groupEvents, windowFor, visible } = require('./site/calendar.js');
    const payload = JSON.parse(await page.locator('#game-calendar-data').textContent());
    const period = windowFor(Date.parse('2026-12-01T12:00:00+09:00'));
    const selected = async key => new Set(await page.locator('[' + key + '][aria-pressed=true]')
      .evaluateAll((buttons,key)=>buttons.map(button=>button.getAttribute(key)),key));
    const games = await selected('data-calendar-game'), types = await selected('data-calendar-type');
    const shown = payload.events.filter(event => visible(event,period,games,types));
    const row = groupEvents(shown,period.today).find(row => row.id === id || row.members?.some(item => item.id === id));
    assert.ok(row,id);
    await page.locator('[data-calendar-event=' + JSON.stringify(row.id) + ']').press('Enter');
    const member = tip.locator('[data-calendar-member="' + id + '"]');
    await member.waitFor();
    return member;
  }
  const premiereEntry = await open('zzz-34-premiere');
  const rewards = premiereEntry.locator('.calendar-reward');
  const steps = (await rewards.allInnerTexts()).map(text => text.match(/스텁 ([\d,]+)개/)[1]);
  assert.deepEqual([...new Set(steps)], ['300','1,000','2,000','4,000','7,000','10,000','15,000']);
  const premiere = await premiereEntry.innerText();
  for (const detail of [/에테르 배터리 × 2/, /조율 튜너 × 1/, /공진 코어 장치 × 2/,
    /밤의 유령」＆「밤의 유령/, /조화의 울림」＆「바다의 메아리/, /종료 후 칩 4개 지급/,
    /종료 후 특별 초대장 2장 지급/, /질주를 기다리며/, /반짝이는 삼중주/, /잠들지 않는 낮/]) assert.match(premiere, detail);
  await page.keyboard.press('Escape');
  const fundEntry = await open('zzz-34-new-eridu-city-fund');
  const fund = await fundEntry.innerText();
  for (const detail of [/폴리크롬 × 680/, /폴리크롬 × 208/, /별바다와 함께/, /가이드 키트/,
    /은하로 떠나는 모험/, /실전 시뮬레이션룸/, /별도 웹 구매 기한 미확인/]) assert.match(fund, detail);
  assert.equal(await fundEntry.locator('input,[data-check-kind]').count(),0);
  assert.equal(await fundEntry.locator('[data-calendar-share]').count(),1);
  await page.keyboard.press('Escape');
  const login = await open('zzz-34-boopon-login');
  assert.match(await login.locator('.calendar-attendance').innerText(),/7일 출석 · 첫 로그인 1\/6 04:59까지/);
  await page.keyboard.press('Escape');

  const deadlines = page.locator('[data-calendar-deadlines]');
  async function checkRows(time, title, expected) {
    await visit(time);
    await deadlines.locator(':scope > summary').press('Enter');
    const list = deadlines.locator('[data-calendar-deadline-list]');
    await list.locator('li, p').first().waitFor({state:'attached'});
    const match = page.locator('[data-calendar-jump]').filter({has: page.getByText(title,{exact:true})});
    const days = list.locator('[data-deadline-day]').filter({has:match});
    for (const day of await days.all()) await day.locator(':scope > summary').press('Enter');
    const rows = list.locator('[data-calendar-jump]').filter({has: page.getByText(title,{exact:true})});
    assert.deepEqual((await rows.locator('small').allInnerTexts()).map(text => text.split(' · ').pop()), expected);
    return rows;
  }
  const fundTitle = '3.4 리두 펀드';
  await checkRows('2027-01-08T03:59:59', fundTitle, []);
  await checkRows('2027-01-08T04:00:00', fundTitle, ['구매 마감']);
  await checkRows('2027-01-08T04:30:00', fundTitle, ['구매 마감']);
  const both = await checkRows('2027-01-08T05:00:00', fundTitle, ['구매 마감','패스 참여 마감']);
  assert.deepEqual(await both.evaluateAll(rows=>rows.map(row=>row.dataset.calendarJump)),[
    'zzz-34-new-eridu-city-fund','zzz-34-new-eridu-city-fund']);
  assert.equal(await deadlines.locator('input[type=checkbox]').count(),0);
  await checkRows('2027-01-11T04:00:01', fundTitle, ['패스 참여 마감']);
  await checkRows('2027-01-11T05:00:01', fundTitle, []);
  const honor = '4.7 무명의 공훈';
  await checkRows('2026-12-17T05:00:00', honor, ['웹 구매 마감']);
  await checkRows('2026-12-18T05:00:00', honor, ['웹 구매 마감','구매 마감','패스 참여 마감']);
  await checkRows('2026-12-20T05:00:01', honor, ['구매 마감','패스 참여 마감']);
}

async function verifyArchiveTools(browser) {
  const home = testUrl('index.html');
  const catalog = testUrl('games/hsr/index.html');
  for (const width of [320, 390, 1280]) {
    const context = await qaContext(browser, { reducedMotion: 'reduce', hasTouch: width < 768, viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        if (externalRequest(request.url())) errors.push(request.url());
      });

      await verifyZzzAgents(page, width, home);
      await verifyRedeemGames(page, home);
      await verifyExpiredCodeFeedback(page);
      await verifyCalendarHover(page, home);
      await verifyDecemberCalendar(page, home);
      await verifySubstituteInvestments(page, width);
      await page.goto(catalog);
      const upcoming = page.getByRole('switch', {name: '미출시 포함'});
      const track = await upcoming.boundingBox();
      assert.ok(track.width > track.height && (await upcoming.locator('..').boundingBox()).height >= 44);
      await upcoming.press('Space');
      assert.equal(await page.locator('[data-character][data-upcoming]:visible').count(), 0);
      const rarity = page.getByRole('button', {name: '4성', exact: true});
      assert.equal(await rarity.innerText(), '★★★★');
      await rarity.click();
      assert.equal(await page.locator('[data-character]:visible:not([data-rarity="4"])').count(), 0);

      await page.goto(catalog+'?view=party&with=1505,8010,1217');
      const squad = page.locator('#catalog-party [data-squad-id]:visible');
      assert.equal(await page.locator('[data-squad-count]').innerText(),'1묶음 · 2편성 · 3명 고정');
      assert.equal(await squad.count(),1);
      assert.deepEqual((await squad.locator('option').evaluateAll(list=>list.map(el=>el.value))).sort(),
        ['1505-1502-8010-1217','1505-8010-1511-1217']);
      await squad.locator('select').selectOption('1505-8010-1511-1217');
      assert.equal(await squad.locator('[data-squad-link]').count(),4);
      assert.equal(new URL(await squad.locator('[data-party-open]').getAttribute('href'),page.url()).searchParams.get('lineup'),
        '1505,8010,1511,1217');
      await squad.locator('[data-squad-link="8010"]').press('Enter');
      await page.waitForFunction(()=>location.hash==='#parties' && !!document.querySelector('[data-guide-card="1505-8010-1511-1217"]'));
      assert.equal(await page.locator('[data-guide-card] [data-formation-current] .seat-open').count(),0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      await page.goto(testUrl('guides/hsr-hysilens-dot/index.html'));
      const alternatives = page.locator('[data-member-id="1307"] [data-slot-alternatives]');
      const disclosure = alternatives.locator('[data-alternative-summary]');
      assert.equal(await alternatives.locator('.replacement-character:visible').count(), 0);
      await disclosure.press('Enter');
      const longList = alternatives.locator('.many-alternatives');
      assert.equal(await longList.locator('.replacement-character').count(), 8);
      assert.ok(await longList.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight <= innerHeight * .56 + 1));
      const lastCandidate = longList.locator('.replacement-character').last();
      await lastCandidate.focus();
      assert.ok(await longList.evaluate(el => el.scrollTop > 0));
      await disclosure.press('Space');

      await page.goto(home + '#tools');
      await page.waitForURL('**/tools/index.html');
      await page.locator('.tool-directory a[href="../tools/hsr-equipment/index.html"]').click();
      const query = page.locator('[data-equipment-query]');
      await query.fill('바커공');
      await query.press('Enter');
      const tribbie = page.locator('[data-equipment-character="hsr-tribbie"]');
      assert.ok(await tribbie.isVisible(), 'a matched set shows its recommended character');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.QA_SCREENSHOTS_DIR) {
        await page.screenshot({path: path.join(process.env.QA_SCREENSHOTS_DIR, `equipment-${width}.png`)});
      }
      await tribbie.locator('a').first().click();
      assert.ok(await page.locator('#build-relic-eagle-one-ult').isVisible(), 'portrait opens the exact relic build');

      await page.goto(catalog + '?view=tool');
      await page.locator('#catalog-tool a[href="../../tools/hsr-teams/index.html"]').click();
      await page.locator('[data-team-example]').press('Enter');
      assert.equal(await page.locator('[data-team-half] [data-team-conflict]').count(), 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.QA_SCREENSHOTS_DIR) {
        await page.screenshot({path: path.join(process.env.QA_SCREENSHOTS_DIR, `teams-${width}.png`)});
      }
      await page.locator('[data-team-conflicts] button').first().press('Enter');
      const slot = page.locator('[data-team-half="0"] [data-team-slot="1512"]');
      await page.locator('[data-team-picker] [data-team-choice="1202"]').press('Space');
      assert.equal(await slot.getAttribute('data-team-member'), '1202');
      assert.equal(await page.locator('[data-team-half] [data-team-conflict]').count(), 0);
      await verifyThirdParty(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}

async function verifyGuidePreview(browser) {
 const context = await qaContext(browser, {});
 try {
  const page = await context.newPage();
  const calculatorUrl = testUrl('tools', 'aha', 'index.html');
  const guide = engine.defaults();
  guide.slots[0].panel = 233.456;
  const previewUrl = `${calculatorUrl}?preview=guide#aha=${state.encode(guide)}`;
  const banner = page.locator('#previewBanner');
  const apply = page.locator('#applyPreview');
  const discard = page.locator('#discardPreview');
  const notice = page.locator('#sessionNotice');
  const speed = page.locator('[data-panel="0"]');
  const saved = (target = page, key = state.STORAGE_KEY) => target.evaluate(key => localStorage.getItem(key), key);
  const openPreview = async () => {
   await page.goto(previewUrl);
   assert.equal(await banner.isVisible(), true, 'guide entry opens an isolated preview');
   assert.equal(await speed.inputValue(), '233.456');
  };

  await openPreview();
  assert.equal(await saved(), null, 'first visit does not write the guide config');
  await speed.fill('224.567');
  assert.equal(await saved(), null, 'editing the preview does not autosave');
  await page.locator('#reset').click();
  assert.equal(await speed.inputValue(), String(engine.defaults().slots[0].panel));
  assert.equal(await banner.isVisible(), true, 'reset updates the draft while keeping preview open');
  assert.equal(await saved(), null, 'reset in preview does not write default settings');
  await page.locator('#toggleAdvanced').click();
  await page.getByText('예시 설정·저장·공유', { exact: true }).click();
  await page.locator('#preset').selectOption('team');
  await page.locator('#applyPreset').click();
  assert.equal(await page.locator('[data-slot="3"]').inputValue(), 'huohuo');
  assert.equal(await banner.isVisible(), true, 'preset changes only the preview draft');
  assert.equal(await saved(), null, 'preset in preview does not write settings');
  await discard.click();
  assert.equal(await banner.isVisible(), false);
  assert.deepEqual(state.normalize(await page.evaluate(() => AhaApp.getConfig())), state.normalize(engine.defaults()));
  assert.equal(await saved(), null, 'discard on a fresh visit restores defaults without saving');

  const legacyConfig = engine.defaults();
  legacyConfig.slots[0].panel = 217.654;
  legacyConfig.rumor = { enabled: true, owned: false, waveAscension: false };
  const legacy = { schema: 2, mode: '47', dataVersion: 'v4.6.53 D16833202', config: legacyConfig };
  const legacyRaw = JSON.stringify({ schema: 2, mode: '46', standard: {}, rumor: legacy });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [state.PREVIOUS_STORAGE_KEY, legacyRaw]);
  await openPreview();
  await discard.click();
  assert.deepEqual(await page.evaluate(() => AhaApp.getConfig()), state.migratePrevious(legacy).config);
  assert.equal(await saved(), null, 'discard does not turn migrated settings into a new save');
  assert.equal(await saved(page, state.PREVIOUS_STORAGE_KEY), legacyRaw, 'discard preserves the previous-version save');

  await speed.fill('210.321');
  await openPreview();
  const otherTab = await context.newPage();
  await otherTab.goto(calculatorUrl);
  await otherTab.locator('[data-panel="0"]').fill('211.432');
  const latest = await saved(otherTab);
  assert.equal(JSON.parse(latest).config.slots[0].panel, 211.432);
  await discard.click();
  assert.equal(await speed.inputValue(), '211.432', 'discard restores the newest save, including changes from another tab');
  assert.equal(await saved(), latest, 'discard leaves the newest save intact');
  await otherTab.close();

  await openPreview();
  await speed.fill('');
  await apply.click();
  assert.equal(await banner.isVisible(), true, 'invalid apply keeps the draft in preview');
  assert.equal(await notice.isVisible(), true, 'invalid apply reports a problem');
  assert.equal(await saved(), latest, 'invalid apply preserves the last valid save');

  await speed.fill('225.678');
  const expected = state.pack(await page.evaluate(() => AhaApp.getConfig()));
  await page.evaluate(key => {
   const original = Storage.prototype.setItem;
   window.restorePreviewTestStorage = () => { Storage.prototype.setItem = original; };
   Storage.prototype.setItem = function (name, value) {
    if (name === key) throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    return original.call(this, name, value);
   };
  }, state.STORAGE_KEY);
  await apply.click();
  assert.equal(await banner.isVisible(), true, 'failed storage write keeps the draft in preview');
  assert.match(await notice.innerText(), /저장할 수 없/, 'failed storage write reports the error');
  assert.equal(await saved(), latest, 'failed storage write leaves the last valid save intact');
  await page.evaluate(() => window.restorePreviewTestStorage());

  await apply.click();
  assert.equal(await banner.isVisible(), false, 'successful apply leaves preview mode');
  assert.deepEqual(JSON.parse(await saved()), expected, 'successful apply saves the edited preview');
  await page.reload();
  assert.equal(await speed.inputValue(), '225.678', 'explicitly applied preview survives reload');

  const partyGuide = testUrl('guides', 'hsr-elation-hypercarry', 'index.html');
  await page.goto(partyGuide);
  const evaParty = page.locator('[data-party-preview="hsr-evanescia-elation"]');
  const evaLink = evaParty.locator('[data-calculator-link]');
  const pick = async (slot, member) => {
    const candidates = evaParty.locator(`[data-member-id="${slot}"] [data-slot-alternatives]`);
    if (!await candidates.evaluate(el => el.open)) await candidates.locator('[data-alternative-summary]').press('Enter');
    await candidates.locator(`.replacement-character[data-party-option="${member}"]`).click();
  };
  assert.equal(await evaParty.locator('[data-cost-base]').innerText(), '4');
  assert.equal(await evaParty.locator('[data-cost-goal]').innerText(), '16');
  assert.equal(await evaParty.locator('[data-slot-alternatives][open]').count(), 0);
  assert.equal(await evaParty.locator('.cost-step summary:visible').count(), 3);
  await evaParty.locator('.cost-more > summary').press('Enter');
  assert.equal(await evaParty.locator('.cost-step summary:visible').count(), 12);
  await evaParty.locator('.cost-more > summary').press('Space');
  await pick('1502', '8010');
  const evaInvestments = evaParty.locator('[data-cost-selected]');
  assert.ok(await evaInvestments.isVisible());
  assert.ok((await evaInvestments.locator('.cost-step > summary strong').allTextContents()).includes('에이언즈★아하 2돌'));
  const duplicateTrail = evaParty.locator('.replacement-character[data-slot="1511"][data-party-option="8010"]');
  assert.equal(await duplicateTrail.getAttribute('aria-disabled'), 'true');
  await duplicateTrail.dispatchEvent('click');
  assert.match(await evaLink.getAttribute('href'), /#guide-party=eva\.134,trail\.160,aeon\.160,pearl\.160$/);
  await pick('1503', '1415');
  assert.ok(await evaParty.locator('[data-cost-variant]').isVisible(), 'two substitutions cannot reuse a published single-slot recommendation');
  assert.equal(await evaLink.isVisible(), false);
  assert.equal(await evaLink.getAttribute('href'), null);
  assert.match(await evaParty.locator('[data-calculator-unavailable]').innerText(), /키레네/);
  await pick('1503', '1217');
  assert.equal(await evaParty.locator('[data-cost-base]').innerText(), '2');
  assert.equal(await evaParty.locator('[data-cost-goal]').textContent(), '8');
  assert.ok(await evaInvestments.isVisible());
  const afterBoth = await evaInvestments.locator('.cost-step > summary strong').allTextContents();
  assert.ok(afterBoth.includes('곽향 1돌') && !afterBoth.some(label => label.includes('효광') || label.includes('펄')));
  assert.match(await evaLink.getAttribute('href'), /#guide-party=eva\.134,trail\.160,aeon\.160,huohuo\.160$/);
  await page.locator('[data-choice="party-hsr-sparxie-team"]').click();
  const sparxieLink = page.locator('[data-calculator-link="hsr-sparxie-team"]');
  assert.equal(await evaLink.isVisible(), false);
  assert.equal(await sparxieLink.isVisible(), true);
  assert.match(await sparxieLink.getAttribute('href'), /#guide-party=sparxie\.134,yao\.200,aeon\.160,pearl\.160$/);
  await page.locator('[data-choice="party-hsr-evanescia-elation"]').click();
  assert.deepEqual(await evaInvestments.locator('.cost-step > summary strong').allTextContents(), afterBoth);
  assert.match(await evaLink.getAttribute('href'), /#guide-party=eva\.134,trail\.160,aeon\.160,huohuo\.160$/);
  await evaLink.click();
  assert.equal(await banner.isVisible(), true, 'opening the actual guide selection uses preview mode offline');
  assert.deepEqual(await page.evaluate(() => AhaApp.getConfig().slots.map(slot => slot.id)), ['eva', 'trail', 'aeon', 'huohuo']);
  assert.deepEqual(JSON.parse(await saved()), expected, 'opening a changed guide selection preserves the saved setup');

  const invalidGuideParties = [
   'eva.134,trail.160,trail.160,pearl.160',
   'eva.134,trail.160,welt.160,pearl.160',
   'eva.134,trail.160,custom.160,pearl.160',
   'eva.134,trail.160,aeon.160',
   'eva.134,trail.160,aeon.160,pearl.0',
   `eva.134,trail.160,aeon.160,${'x'.repeat(129)}`,
  ];
  for (const payload of invalidGuideParties) {
   await page.goto(`${calculatorUrl}?preview=guide#guide-party=${payload}`);
   await notice.waitFor({ state: 'visible' });
   assert.match(await notice.innerText(), /공유 링크를 열 수 없/);
   assert.deepEqual(JSON.parse(await saved()), expected, 'invalid guide entry preserves the saved setup');
  }
  await page.goto(calculatorUrl);
  await page.evaluate(() => { location.hash = 'guide-party=eva.134,trail.160,aeon.160,pearl.160'; });
  await banner.waitFor({ state: 'visible' });
  assert.deepEqual(await page.evaluate(() => AhaApp.getConfig().slots.map(slot => slot.id)), ['eva', 'trail', 'aeon', 'pearl']);
  assert.deepEqual(JSON.parse(await saved()), expected, 'a new guide hash in the current calculator tab uses preview mode');
 } finally {
  await context.close();
 }
}

module.exports = {verifyCalendarHover};
if (require.main===module) (async()=>{
 const browser=await chromium.launch(launch),measurements=[];
 try{
  await verifyArchiveTools(browser);
  console.log('PASS offline archive tool entry points, exact gear links, keyboard replacements and three viewports');
  await verifyZzzLibrary(browser, qaContext, testUrl);
  await verifyZzzRecommendations(browser);
  await verifyGameAtlas(browser, testUrl('index.html'));
  await verifyFieldGuide(browser, qaContext, testUrl);
  await require('./qa/endgame-upgrades.cjs').verifyEndgameUpgrades(browser, qaContext, testUrl);
  await require('./qa/material-upgrades.cjs').verifyMaterialUpgrades(browser, qaContext, testUrl);
  console.log('PASS ZZZ party slots, boss matchups, mobile return state and schedule-only entry');
  await verifyGuidePreview(browser);
  console.log('PASS QA: guide party links, rejected payloads, preview drafts, explicit apply, storage failures and discard restoration');
  for(const width of [1280,1024,768,390,320]){
   const context=await qaContext(browser, {viewport:{width,height:844}}),page=await context.newPage(),errors=[],requests=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(externalRequest(r.url()))requests.push(r.url());});
   await page.goto(testUrl('tools','aha','index.html'));
   const main=page.locator('#calculator'),picker=page.locator('#picturePicker');
   const pick=async(id,value)=>{
     await main.locator('[data-picker="'+id+'"]').click();
     await picker.locator('[data-choice="'+value+'"]').click();
     assert.equal(await picker.isVisible(),false);
   };
   const measure=async(mode,root)=>{
    const first=await root.locator('[data-panel="0"]').evaluate(el=>({top:el.getBoundingClientRect().top+scrollY+document.querySelector("main").scrollTop,bottom:el.getBoundingClientRect().bottom+scrollY+document.querySelector("main").scrollTop}));
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(overflow,false,mode+' overflow '+width);
    if(width<=768)assert.ok(first.bottom<650,mode+' first input '+first.bottom);
    measurements.push({width,mode,firstInputTop:Math.round(first.top)});
    const evidence=root.locator('.result-evidence');
    assert.equal(await evidence.evaluate(el=>el.open),false);
    assert.equal(await root.locator('[id$="ranks"]').isVisible(),false);
    const inputStyle=await root.locator('[data-panel="0"]').evaluate(el=>getComputedStyle(el).fontSize);
    assert.equal(inputStyle,'16px');
    await root.locator('[id$="plot"]').scrollIntoViewIfNeeded();
    const summary=root.locator('aside'),rect=await summary.boundingBox();
    if(width>768)assert.ok(rect.y>=0&&rect.y<150,mode+' pinned result is visible at '+width);else assert.ok(rect.y>=0&&rect.y+rect.height<=845,mode+' bottom result fits '+width);
    if(width<=768){
     assert.ok(rect.height<180,mode+' compact mobile result');
     await page.setViewportSize({width,height:400});
     const last=root.locator('[data-panel="3"]');await last.click();
     assert.equal(await summary.evaluate(el=>getComputedStyle(el).visibility),'hidden');
     const inputRect=await last.boundingBox();assert.ok(inputRect.y>=0&&inputRect.y+inputRect.height<=400,'focused input fits a keyboard-sized viewport');
     await root.locator('.footer').click();await page.keyboard.press('Control+End');
     await page.waitForFunction(id=>{const root=document.querySelector(id),footer=root.querySelector('.footer').getBoundingClientRect(),bar=root.querySelector('aside').getBoundingClientRect();return footer.bottom<=bar.top+1;},'#calculator',{timeout:3000});const footer=await root.locator('.footer').boundingBox();assert.ok(footer.y+footer.height<=(await summary.boundingBox()).y+1,'last content is above the bottom dock '+JSON.stringify({width,mode,footer,bar:await summary.boundingBox(),main:await page.locator('main').evaluate(el=>({height:el.clientHeight,scroll:el.scrollTop,max:el.scrollHeight,active:document.activeElement.tagName,dock:getComputedStyle(document.documentElement).getPropertyValue('--dock-height')}))}));
     await page.setViewportSize({width,height:844});
    }
    await evidence.locator('summary').press('Enter');
    assert.equal(await root.locator('[id$="ranks"]').isVisible(),true);
    if(width<=768){assert.equal(await summary.evaluate(el=>getComputedStyle(el).position),'fixed');assert.ok((await summary.boundingBox()).height<=844*.55+1);}
    await evidence.locator('summary').press('Enter');await page.keyboard.press('Control+Home');
    const rects=await root.locator('.slot-bottom button,.picker-trigger,.slotconfig select:not([hidden])').evaluateAll(els=>els.map(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right})));
    assert.ok(rects.every(r=>r.left>=0&&r.right<=width),'controls fit '+mode+' '+width);
    if(process.env.QA_SCREENSHOTS_DIR){await page.keyboard.press('Control+Home');await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS_DIR,'qa-'+mode+'-'+width+'.png')});}
   };
   await measure('47',main);
   if (width <= 768) {
    for (const selector of ['#toggleAdvanced', '#reset']) {
     assert.ok((await page.locator(selector).boundingBox()).height >= 44, 'mobile header target ' + selector);
    }
   }
   if (width === 768) {
    for (const tabletWidth of [769, 800]) {
     await page.setViewportSize({ width: tabletWidth, height: 844 });
     const spacing = await main.locator('.result-evidence').evaluate(el => [
      getComputedStyle(el).marginTop, getComputedStyle(el.querySelector('summary')).minHeight,
     ]);
     assert.deepEqual(spacing, ['6px', '30px'], 'compact result spacing at ' + tabletWidth);
    }
    await page.setViewportSize({ width, height: 844 });
   }
   assert.equal(await main.locator('.result-evidence summary').innerText(),'상세 결과');
   const firstChar=main.locator('[data-picker="char-0"]');
   await firstChar.press('Enter');
   assert.equal(await picker.isVisible(),true);
   assert.equal(await picker.locator('[data-choice="wolf"]').isDisabled(),true);
   assert.equal(await picker.locator('[data-choice]').first().getAttribute('data-choice'),'aeon');
   assert.equal(await picker.locator('[data-choice="aeon"]').evaluate(el=>el===document.activeElement),true);
   assert.equal(await firstChar.locator('.game-badge').count(),2);
   assert.equal(await picker.locator('[data-choice="aeon"] .path-elation').getAttribute('alt'),'운명의 길: 환락');
   assert.equal(await picker.locator('[data-choice="aeon"] .element-quantum').getAttribute('alt'),'속성: 양자');
   assert.ok(await picker.locator('.game-badge').evaluateAll(imgs=>imgs.length>=34&&imgs.every(img=>img.complete&&img.naturalWidth>0)));
   if(process.env.QA_SCREENSHOTS_DIR)await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS_DIR,'characters-'+width+'.png')});
   assert.equal(await picker.locator('[data-choice="aeon"] > .game-icon').evaluate(el=>el.complete&&el.naturalWidth>0),true);
   await picker.locator('[data-choice="yao"]').press('ArrowDown');
   assert.equal(await picker.locator('[data-choice="eva"]').evaluate(el=>el===document.activeElement),true);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.activeElement?.dataset.picker==='char-0');
   assert.equal(await picker.isVisible(),false);
   await main.locator('[data-picker="cone-0"]').press('Enter');
   assert.deepEqual(await picker.locator('[data-choice]').evaluateAll(els=>els.slice(0,2).map(el=>el.dataset.choice)),['none','yao']);
   assert.ok((await picker.locator('[data-choice="yao"]').innerText()).includes('(전광)'));
   assert.equal(await picker.locator('[data-choice]').nth(2).getAttribute('data-choice'),'other');
   assert.equal(await picker.locator('[data-choice="yao"] .game-badge').count(),1);
   assert.ok(await picker.locator('[data-choice="yao"] .path-elation').evaluate(img=>img.complete&&img.naturalWidth>0));
   if(process.env.QA_SCREENSHOTS_DIR)await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS_DIR,'lightcones-'+width+'.png')});
   assert.equal(await picker.locator('[data-choice="yao"] > .game-icon').evaluate(el=>el.complete&&el.naturalWidth>0),true);
   await picker.locator('[data-choice="none"]').press('ArrowDown');
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.activeElement?.dataset.picker==='cone-0');
   assert.equal(await main.locator('[data-party-slot="0"] [data-key="cone"]').inputValue(),'yao');
   assert.equal(await main.locator('[data-picker="cone-0"] .path-elation').count(),1);
   const ahaSpeed=await page.locator('#aha').textContent();
   await pick('cone-0','other');
   assert.equal(await main.locator('[data-picker="cone-0"] .picker-value').textContent(),'기타 광추');
   assert.equal(await main.locator('[data-party-slot="0"] [data-key="refine"]').isDisabled(),true);
   assert.equal(await page.locator('#aha').textContent(),ahaSpeed);
   await page.reload();
   assert.equal(await main.locator('[data-party-slot="0"] [data-key="cone"]').inputValue(),'other');
   await page.locator('#reset').click();
   await main.locator('[data-picker="cone-2"]').click();
   assert.deepEqual(await picker.locator('[data-choice]').evaluateAll(els=>els.slice(0,2).map(el=>el.dataset.choice)),['none','sparxie']);
   assert.ok((await picker.locator('[data-choice="sparxie"]').innerText()).includes('(전광)'));
   await picker.locator('[data-choice="sparxie"]').click();
   assert.equal(await main.locator('#aha').textContent(),'165.350');
   await page.locator('#reset').click();
   assert.equal(await main.locator('#equipment0').isVisible(),false);
   assert.equal(await main.locator('#effectSummary0').isVisible(),false);
   const baseOutput=await main.locator('#aha').textContent();
   await main.locator('[data-party-slot="0"] [data-key="eidolon"]').check();
   assert.ok((await main.locator('#effectSummary0').innerText()).includes('+12% 반영'));
   assert.equal(await main.locator('[data-party-slot="0"] [data-key="eidolon"]').evaluate(el=>el===document.activeElement),true);
   await main.locator('[data-editor="0"]').click();
   assert.ok((await main.locator('#equipment0 .effect-notes').innerText()).includes('활성 시'));
   await main.locator('#equipment0 [data-key="buffActive"]').uncheck();
   assert.equal(await main.locator('#aha').textContent(),baseOutput);
   assert.ok((await main.locator('#effectSummary0').innerText()).includes('비활성'));
   assert.ok(!(await main.locator('#effectSummary0').innerText()).includes('+12% 반영'));
   await page.locator('#reset').click();
   const validateInput=async(root,prefix)=>{
    const input=root.locator('[data-panel="0"]'),output=root.locator('#'+prefix+'aha'),error=root.locator('#'+prefix+'slotError0');
    const baseline=await output.textContent();
    await input.fill('');assert.equal(await error.innerText(),'슬롯 1: 마을 속도를 입력해 주세요.');
    await input.fill('0');assert.equal(await error.innerText(),'슬롯 1: 마을 속도는 0보다 커야 합니다.');
    await input.fill('');await input.press('1');await input.press('e');assert.equal(await error.innerText(),'슬롯 1: 마을 속도를 올바른 숫자로 입력해 주세요.');
    await input.fill('200');assert.equal(await error.isVisible(),false);assert.equal(await output.textContent(),baseline);
   };
   await validateInput(main,'');
   const autoEvents=async(root,prefix,types)=>{
    assert.equal(await root.locator('#'+prefix+'advanced').isVisible(),false);
    assert.equal(await root.locator('#'+prefix+'turns').isVisible(),true);
    assert.ok(await root.locator('#'+prefix+'plot circle').count()>0);
    await page.locator('#'+prefix+'toggleAdvanced').click();
    assert.equal(await root.locator('#'+prefix+'turns').isVisible(),true);
    await page.locator('#'+prefix+'toggleAdvanced').click();
    await root.locator('#'+prefix+'addEvent').click();
    const kind=root.locator('[data-field="type"]'),value=root.locator('[data-field="value"]'),time=root.locator('[data-field="time"]'),error=root.locator('#'+prefix+'errors');
    for(const type of types){
     await kind.selectOption('advance');await value.fill('');assert.equal(await error.isVisible(),true);
     await kind.selectOption(type);assert.equal(await value.isDisabled(),true);assert.equal(await error.isVisible(),false,type+' recovered');
     assert.ok((await root.locator('#'+prefix+'log').textContent()).length>0,JSON.stringify({type,summary:await root.locator('#'+prefix+'simSummary').textContent(),hidden:await root.locator('#'+prefix+'turns').isVisible()}));
     await time.fill('');assert.equal(await error.isVisible(),true);await time.fill('-1');assert.equal(await error.isVisible(),true);
     await time.fill('0');assert.equal(await error.isVisible(),false);
    }
    await kind.selectOption('advance');assert.equal(await value.inputValue(),'');assert.equal(await error.isVisible(),true);
    await value.fill('10');assert.equal(await error.isVisible(),false);
    await root.locator('[data-remove="0"]').click();
    assert.equal(await root.locator('#'+prefix+'advanced').isVisible(),false);
   };
   await autoEvents(main,'',['yao','pearl','bonus','ahaBonus']);
   await pick('char-3','asta');
   const beforeAsta=await main.locator('[id^="combat"]').allTextContents();
   await main.locator('[data-editor="3"]').click();
   await main.locator('#equipment3 [data-key="astaFlat"]').fill('50');
   const afterAsta=await main.locator('[id^="combat"]').allTextContents();
   beforeAsta.forEach((speed,i)=>assert.equal(Number(afterAsta[i]),Number(speed)+50,'Asta field applies to each ally'));
   await page.locator('#reset').click();
   await pick('char-3','tingyun');
   await main.locator('[data-party-slot="3"] [data-key="eidolon"]').check();
   await main.locator('[data-editor="3"]').click();
   await main.locator('#equipment3 [data-key="buffTarget"]').selectOption('1');
   assert.equal(await main.locator('#combat0').innerText(),'200.000');assert.equal(await main.locator('#combat1').innerText(),'222.000');
   await page.locator('#reset').click();
   await page.locator('#toggleAdvanced').click();
   await main.locator('[data-target="200.01"]').click();
   assert.ok((await main.locator('#inverse').innerText()).includes('200.010'));
   await page.locator('#toggleAdvanced').click();await page.locator('#reset').click();
   assert.equal(await page.locator('#toggleRumor, #closeRumor, #rumorCalculator').count(),0);
   assert.equal(await main.locator('#aha').textContent(),'165.350');
   await main.locator('[data-owned="0"]').press('Enter');
   assert.equal(await main.locator('#aha').textContent(),'151.350');
   await pick('char-3','aeon');
   assert.equal(await main.locator('#ahaOwnedControl').isVisible(),false);
   assert.ok((await main.locator('#ahaOwnedStatus').innerText()).includes('아하 기본 속도 94'));
   await pick('cone-3','aeon');
   assert.ok((await main.locator('#ahaOwnedStatus').innerText()).includes('아하 기본 속도 106'));
   await main.locator('[data-party-slot="3"] [data-key="refine"]').selectOption('5');
   assert.ok((await main.locator('#ahaOwnedStatus').innerText()).includes('아하 기본 속도 114'));
   await main.locator('[data-editor="3"]').click();
   const start=main.locator('#equipment3 [data-key="ahaStart"]');
   assert.equal(await start.isChecked(),true);
   assert.equal(await page.evaluate(()=>AhaEngine.initialGauge(AhaApp.getConfig(),3)),7000);
   await start.press('Space');assert.equal(await page.evaluate(()=>AhaEngine.initialGauge(AhaApp.getConfig(),3)),10000);
   await start.press('Space');
   assert.equal(await main.locator('[data-picker="planar-3"]').evaluate(trigger=>{
     trigger.click();
     document.querySelector('#picturePicker [data-choice="vonwacq"]').click();
     return document.activeElement?.dataset.picker;
   }),'planar-3','selection restores the new trigger before the next frame');
   await pick('planar-3','joy');
   assert.equal(await main.locator('[data-picker="planar-3"]').evaluate(el=>el===document.activeElement),true);
   await main.locator('#equipment3 [data-key="joyEligible"]').check();
   assert.ok(Math.abs(await page.evaluate(()=>AhaEngine.initialGauge(AhaApp.getConfig(),3))-3000)<1e-8);
   await main.locator('#addEvent').click();
   await main.locator('#events [data-field="type"]').selectOption('ahaAdvance');
   await main.locator('#events [data-field="time"]').fill('10');await main.locator('#events [data-field="value"]').fill('100');
   assert.equal(await page.evaluate(()=>AhaEngine.simulate(AhaApp.getConfig()).log.find(l=>l.actor===4&&l.type==='normal').time),10);
   await pick('char-3','pearl');
   assert.equal(await main.locator('[data-owned="0"]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#showInfo,#ahaInfo,#refs').count(),0);
   assert.ok(!(await page.locator('main').innerText()).includes('출처'));
   assert.equal(await main.locator('.character-choice .picker-trigger > img').count(),4);
   assert.equal(await main.locator('.character-choice .picker-trigger > img').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)),true);
   await pick('char-3','asta');
   const gear=main.locator('[data-party-slot="3"]');
   await pick('cone-3','ddd');
   assert.ok(await gear.locator('.cone-choice .picker-trigger > img').isVisible());
   await gear.locator('[data-key="refine"]').selectOption('3');
   assert.ok((await gear.locator('.cone-action').innerText()).includes('20%'));
   const previousEvents=await main.locator('#events .event').count();
   await gear.locator('[data-cone-action]').click();
   assert.equal(await main.locator('#events .event').count(),previousEvents+1);
   assert.equal(await main.locator('#events [data-field="time"]').last().evaluate(el=>el===document.activeElement),true);
   assert.ok((await main.locator('#log').textContent()).includes('아군 20%'));
   await gear.locator('[data-editor]').click();
   await pick('planar-3','vonwacq');
   assert.ok(await gear.locator('.gear-choices .picker-trigger > img').isVisible());
   assert.equal(await gear.locator('.relic-options img').count(),3);
   await gear.locator('[data-key="eagle"]').check();
   await gear.locator('[data-eagle-action]').click();
   assert.ok((await main.locator('#log').textContent()).includes('본인 25%'));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.locator('#reset').click();
   await page.evaluate(()=>{const c=AhaEngine.defaults();c.events=[{time:0,type:'flat',target:'all',value:200}];AhaApp.setConfig(c);});
   assert.equal(await main.locator('#natural').textContent(),'3회');assert.equal(await main.locator('#aha').textContent(),'165.350');assert.ok((await main.locator('#aha').locator('..').textContent()).includes('시작 속도'));
   await page.locator('#reset').click();await page.locator('#toggleAdvanced').click();
   await page.evaluate(()=>{const c=AhaEngine.defaults();c.slots[0].mode='build';c.target=200.01;AhaApp.setConfig(c);});
   await main.locator('#runGoal').click();await page.waitForFunction(()=>!document.getElementById('runGoal').disabled);await main.locator('#applyGoal').click();
   assert.equal((await page.evaluate(()=>AhaApp.getConfig())).slots[0].mode,'build');assert.ok(Number(await main.locator('#aha').textContent())>=200.01);
   await page.locator('#reset').click();await main.locator('#goalKind').selectOption('timedOrder');await main.locator('[data-goal="other"]').selectOption('1');await main.locator('[data-goal="time"]').fill('140');
   await main.locator('#runGoal').click();await main.locator('[data-panel="0"]').fill('211.124');await page.waitForFunction(()=>!document.getElementById('runGoal').disabled);
   assert.equal(await main.locator('#applyGoal').isDisabled(),true,'changed input cancels stale exhaustive result');
   await page.locator('#reset').click();await page.locator('#toggleAdvanced').click();
   await main.locator('[data-panel="0"]').fill('211.123');await page.reload();
   assert.equal(await main.locator('[data-panel="0"]').inputValue(),'211.123');
   await page.locator('#toggleAdvanced').click();
   await main.locator('#goalKind').selectOption('beforeActor');await main.locator('[data-goal="other"]').selectOption('1');
   await main.locator('#runGoal').click();await page.waitForFunction(()=>!document.getElementById('runGoal').disabled);
   assert.ok((await main.locator('#inverse').innerText()).includes('직전 0.01 미달'));
   await main.locator('#applyGoal').click();assert.equal(await main.locator('[data-panel="0"]').inputValue(),'200.01');
   const goalSaved=await page.evaluate(()=>AhaApp.getConfig());await main.getByText('예시 설정·저장·공유',{exact:true}).click();await main.locator('#share').click();
   const url=await main.locator('#shareURL').inputValue();assert.ok(url.includes('#aha='));
   await page.locator('#reset').click();await page.goto(url);
   assert.deepEqual(await page.evaluate(()=>AhaApp.getConfig()),await page.evaluate(c=>AhaState.normalize(c),goalSaved));
   await main.locator('[data-panel="0"]').fill('222.222');await page.reload();assert.equal(await main.locator('[data-panel="0"]').inputValue(),'222.222','consumed share URL does not overwrite later saved changes');
   await page.locator('#toggleAdvanced').click();
   await main.getByText('예시 설정·저장·공유',{exact:true}).click();
   await main.locator('#preset').selectOption('team');await main.locator('#applyPreset').click();
   assert.equal(await main.locator('[data-slot="3"]').inputValue(),'huohuo');assert.equal(await main.locator('#combat0').innerText(),'224.240');
   await main.locator('#plot [data-tooltip]').first().press('Enter');assert.equal(await main.locator('#timelineTooltip').isVisible(),true);
   await main.locator('#plot [data-tooltip]').first().press('Escape');assert.equal(await main.locator('#timelineTooltip').isVisible(),false);
   const fileURL=testUrl('tools','aha','index.html');
   await page.goto(fileURL+'#aha=INVALID!!!');assert.ok((await page.locator('#sessionNotice').innerText()).includes('열 수 없어요'));
   await page.evaluate(()=>{
    const c=AhaEngine.defaults();c.slots[0].panel=217.654;c.slots[3]=AhaEngine.slot('aeon',160);c.slots[3].ahaStart=false;c.slots[3].betaPlanar='joy';delete c.slots[3].planarSet;c.rumor={enabled:true,owned:false,waveAscension:false};
    const previous={schema:2,mode:'47',dataVersion:'v4.6.53 D16833202',config:c};
    localStorage.setItem(AhaState.PREVIOUS_STORAGE_KEY,JSON.stringify({schema:2,mode:'46',standard:{},rumor:previous}));
    localStorage.removeItem(AhaState.STORAGE_KEY);
   });
   await page.goto(fileURL);await page.reload();assert.equal(await page.locator("#sessionNotice").isVisible(),false);
   assert.equal(await main.locator('[data-panel="0"]').inputValue(),'217.654');
   assert.equal(await main.locator('[data-slot="3"]').inputValue(),'aeon');
   assert.equal(await page.evaluate(()=>AhaApp.getConfig().slots[3].planarSet),'joy');
   assert.equal(await page.evaluate(()=>AhaApp.getConfig().slots[3].ahaStart),false);
   await page.evaluate(()=>localStorage.setItem(AhaState.STORAGE_KEY,"invalid"));
   await page.reload();assert.equal(await page.locator("#sessionNotice").isVisible(),false);
   assert.equal(await main.locator("#aha").textContent(),"165.350");
   assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await context.close();
  }
  console.log('PASS QA: five widths, solver/build apply/cancellation, dynamic counts, persistence/share/presets, Aha ownership and traces, focus, event recovery, settings migration and offline');
  console.log(JSON.stringify(measurements));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
