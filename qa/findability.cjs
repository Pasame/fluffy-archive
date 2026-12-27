'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const base = process.argv[2] || pathToFileURL(path.resolve(__dirname, '..') + path.sep).href;
const address = route => new URL(route, base).href;
const date = '2026-12-20T05:30:00+09:00';
const dir = process.env.QA_SCREENSHOTS_DIR;
const prefs = [ [320, 568, 'dark'], [390, 844, 'light'], [1280, 900, 'dark'] ];

async function journeys(page, width, scheme) {
  const find = sel => page.locator(sel);
  const go = uri => page.goto(address(uri));
  const shot = async name => {
    if (!dir) return;
    // Closed disclosures and clipped previews can have a box without ever loading.
    await page.evaluate(async () => {
      const candidates = [...document.images].filter(img => img.checkVisibility());
      if (!candidates.length) return;
      const visible = await new Promise(resolve => {
        const observer = new IntersectionObserver(entries => {
          observer.disconnect();
          resolve(entries.filter(({ intersectionRect: r }) => r.width && r.height).map(entry => entry.target));
        });
        candidates.forEach(img => observer.observe(img));
      });
      await Promise.all(visible.map(img => img.decode()));
    });
    await page.screenshot({ path:path.join(dir, `find-${name}-${width}-${scheme}.png`), animations:'disabled' });
  };
  const fit = async label => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, label + ' ' + width + 'px +' + overflow);
  };
  const visit = async (link, match) => {
    await Promise.all([page.waitForURL(match), width < 600 ? link.tap() : link.click()]);
  };
  const input = find('#home-search');
  const options = find('#home-results a:visible');
  const lead = find('[data-search-leading] a');
  const query = find('[data-query]');
  const back = find('[data-catalog-return], [data-zzz-catalog-return]').first();
  const game = sel => find(`[data-${sel}-game][aria-pressed=true]`);
  const header = find('.site-header a[href*="tools/index.html"]');

  await go('index.html');
  assert.equal(await page.evaluate(() => !!window.ArchiveDirectory), false);
  const cover = find('.game-cover[srcset]').first();
  await page.waitForFunction(img => img.complete && img.naturalWidth > 0, await cover.elementHandle());
  assert.match(await cover.evaluate(img => img.currentSrc), /\/site\/previews\/[a-f0-9]+\.webp$/);
  await input.focus();
  await page.waitForFunction(() => !!window.ArchiveDirectory);
  await input.dispatchEvent('compositionstart');
  await input.fill('카ㅍㅋ');
  assert.equal(await options.count(), 0);
  await input.dispatchEvent('compositionend');
  await options.first().waitFor();
  assert.match(await options.first().innerText(), /붕스/);
  assert.match(await options.nth(1).innerText(), /젠존제/);
  await input.press('ArrowDown');
  assert.equal(await input.getAttribute('aria-activedescendant'), 'home-result-0');
  await input.press('Escape');
  assert.equal(await input.inputValue(), '카ㅍㅋ');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  await input.fill('로빈');
  await input.press('ArrowUp');
  assert.equal(await options.last().getAttribute('aria-selected'), 'true');
  await input.press('ArrowDown');
  assert.equal(await options.first().getAttribute('aria-selected'), 'true');
  await fit('검색 제안');
  await shot('quick');
  await input.press('ArrowUp');
  assert.equal(await options.last().getAttribute('aria-selected'), 'true', '첫 결과에서 위로 누르면 마지막 결과로 이동');
  if (width === 320) {
    // Simulate a soft keyboard shrinking only the visual viewport.
    const bounds = await page.evaluate(() => {
      const v = window.visualViewport;
      Object.defineProperty(v, 'height', { configurable:true, value:164 });
      try {
        v.dispatchEvent(new Event('resize'));
        const row = document.querySelector('#home-results [aria-selected="true"]').getBoundingClientRect();
        const list = document.querySelector('#home-results').getBoundingClientRect();
        return { field:document.querySelector('#home-search').getBoundingClientRect().top,
          visible:Math.min(row.bottom, list.bottom, v.height) - Math.max(row.top, list.top) };
      } finally {
        delete v.height;
        v.dispatchEvent(new Event('resize'));
      }
    });
    assert.ok(bounds.field >= 0 && bounds.visible >= 44, JSON.stringify(bounds));
  }
  await input.fill('명조 금희 에코');
  await input.press('ArrowDown');
  await Promise.all([page.waitForURL(/jinhsi\/index.html#equipment$/), input.press('Enter')]);
  await find('#equipment').waitFor();
  await fit('에코');
  await go('index.html');
  await input.fill('붕스 카프카 광추');
  await Promise.all([page.waitForURL(/\/search\/index.html\?q=/), input.press('Enter')]);
  assert.equal(await query.inputValue(), '붕스 카프카 광추');
  assert.match(await lead.first().getAttribute('href'), /hsr-kafka\/index.html#cones$/);
  await visit(lead.first(), /hsr-kafka\/index.html#cones$/);
  assert.match(await back.innerText(), /검색 결과/);
  await visit(back, /\/search\/index.html\?q=/);
  await page.waitForFunction(() => document.activeElement?.matches('[data-search-leading] a'));
  assert.equal(await query.inputValue(), '붕스 카프카 광추');
  await find('[data-game-filter]').selectOption('zzz');
  await find('[data-search-recover] button').first().click();
  assert.equal(await find('[data-game-filter]').inputValue(), '');
  assert.match(await lead.first().innerText(), /광추/);
  await query.fill('아하 속도');
  assert.match(await lead.first().getAttribute('href'), /tools\/aha\/index.html$/);
  assert.match(await lead.first().locator('small').innerText(), /붕스/);
  await fit('계산기 바로가기');
  await query.fill('붕스 4.8 픽업');
  assert.equal(await lead.count(), 3);
  assert.match(await lead.first().locator('small').innerText(), /12\/23/);
  await fit('일정 바로가기');
  await shot('actions');
  await query.fill('ㅇㅎ');
  assert.equal(await find('.doc-grid [data-entry]').first().getAttribute('data-search-name'), '에이언즈★아하');
  assert.equal(await find('.doc-grid h2').filter({hasText:'설명에서 찾은 자료'}).count(), 0);
  assert.equal(await find('.doc-grid [data-entry]').first().getAttribute('href'), '../guides/hsr-aha/index.html');
  await query.fill('로빈');
  await fit('통합 검색');
  await shot('search');
  await query.fill('아하 재료');
  await visit(lead.first(), /materials\/index.html\?game=hsr&member=1511/);
  assert.match(await find('[data-material-query]').inputValue(), /아하/);
  assert.match(await header.getAttribute('href'), /game=hsr$/);
  await find('[data-material-game=wuwa]').click();
  assert.match(await header.getAttribute('href'), /game=wuwa$/);
  assert.match(await back.innerText(), /검색 결과/);
  assert.match(await back.getAttribute('href'), /search\/index.html\?q=/);
  await go('index.html');
  await input.fill('이환 천장');
  await visit(options.first(), /gacha\/index.html\?game=nte/);
  assert.equal(await game('draw').getAttribute('data-draw-game'), 'nte');
  await find('[data-draw-game=genshin]').click();
  assert.match(await header.getAttribute('href'), /game=genshin$/);
  assert.match(await back.getAttribute('href'), /game=genshin$/);
  await fit('가챠');
  await go('tools/index.html');
  const previous = page.url();
  await visit(find('[data-directory-tool=gacha]:visible').first(), /gacha\/index.html\?game=/);
  await find('[data-draw-game=zzz]').click();
  assert.equal(await back.evaluate(el => el.href), previous);
  assert.match(await header.getAttribute('href'), /game=zzz$/);
  await visit(back, previous);
  await page.waitForFunction(() => document.activeElement?.dataset.directoryTool === 'gacha');
  await go('index.html');
  await input.fill('위험한 강습전');
  await visit(options.first(), /zzz\/endgame\/index.html#assault$/);
  await find('[data-mode=assault]').first().waitFor();
  await fit('위험한 강습전');
  console.log('PASS', width, '홈 지연 로드·한국어 조합·목차·검색 복귀·재료·계산기·엔드 콘텐츠');

  await go('index.html');
  await input.fill('ㅇㅎ 재료');
  await options.first().waitFor();
  for (const id of ['nte','hsr']) {
    const option = page.locator('#home-results a[href*="game=' + id + '"]');
    assert.equal(await option.count(),1,id);
    assert.ok(await option.locator('img').count() >= 1,id);
  }
  await input.fill('STARRAILGIFT');
  assert.match(await options.first().getAttribute('href'),/^https:\/\/hsr\.hoyoverse\.com\/gift\?code=STARRAILGIFT/);
  assert.match(await options.first().innerText(),/~영구/);
  await fit('리딤 기한');
  await input.fill('금희 44111');
  await visit(options.first(),/jinhsi\/index.html\?build=sonata-5-44111#equipment$/);
  await find('#equipment [data-echo-pattern="44111"]:visible').first().waitFor();
  await fit('고돌파 에코');
  await go('search/index.html');
  const cards = find('.doc-grid [data-entry]');
  assert.equal(await cards.count(),20);
  const initialTotal = await find('[data-count]').innerText();
  await find('[data-search-more]').click();
  assert.equal(await cards.count(),40);
  assert.equal(await cards.nth(20).evaluate(link=>link===document.activeElement),true);
  const href = await cards.nth(20).evaluate(link=>link.href);
  await visit(cards.nth(20),href);
  await visit(back,/\/search\/index.html$/);
  await page.waitForFunction(value=>document.activeElement?.href===value,href);
  assert.equal(await cards.count(),40);
  assert.equal(await find('[data-count]').innerText(),initialTotal);
  await query.dispatchEvent('compositionstart');
  await query.fill('아하 2돌');
  assert.equal(await cards.count(),40);
  await query.dispatchEvent('compositionend');
  await visit(lead.first(),/hsr-aha\/index.html\?upgrade=2#eidolons$/);
  const stage = find('#eidolons details[open] .eidolon-number').filter({ hasText:/^2$/ }).first();
  await stage.waitFor();
  await page.waitForFunction(el => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom < innerHeight;
  },await stage.elementHandle());
  await go('search/index.html?q='+encodeURIComponent('휴대용 베어링'));
  await visit(lead.first(),/materials\/index.html\?game=genshin&material=/);
  const users = find('[data-material-user]');
  const add = find('[data-material-add-selected]');
  assert.equal(await users.count(),2);
  assert.equal(await users.locator('img').count(),2);
  for (const name of ['아이노','야호다']) {
    const btn = users.filter({hasText:name});
    assert.match(await btn.innerText(),/168/);
    await btn.click();
  }
  assert.equal(await find('[data-goal]').count(),0);
  assert.match(await add.innerText(),/2명.*336/);
  await fit('사용처 선택');
  await add.click();
  assert.equal(await find('[data-goal]').count(),2);
  assert.match(await find('[data-material-results]').innerText(),/336/);
  await page.reload();
  assert.equal(await find('[data-goal]').count(),2);
  assert.equal(await find('[data-material-user]:visible').count(),2);
  assert.equal(await find('[data-material-user]:disabled').count(),2);
  await fit('재료 합산');
  console.log('PASS', width,'초성·리딤 기한·세팅·돌파·더 보기 복귀·재료 역검색과 합산');

  await go('index.html');
  await input.fill('원신 픽업');
  await visit(options.first(), /index.html\?schedule=genshin&category=pickup#calendar-title$/);
  assert.equal(await game('calendar').getAttribute('data-calendar-game'), 'genshin');
  const selectedType = find('[data-calendar-type][aria-pressed=true]');
  assert.equal(await selectedType.getAttribute('data-calendar-type'), 'gacha');
  const buttons = find('[data-calendar-type]');
  await go('index.html?category=broadcast#calendar-title');
  assert.equal(await selectedType.getAttribute('data-calendar-type'), 'broadcast');
  const inStrip = el => {
    const a = el.getBoundingClientRect(), b = el.parentElement.getBoundingClientRect();
    return a.left >= b.left - 1 && a.right <= b.right + 1;
  };
  await page.waitForFunction(inStrip, await selectedType.elementHandle());
  assert.equal(await game('calendar').count(), 6);
  await fit('일정 필터');
  await shot('calendar');
  await go('index.html#calendar-title');
  assert.ok(await selectedType.count() > 1);
  const opening = find('[data-calendar-row]').filter({hasText:'꿈의 들판, 기이함을 찾아서'}).first();
  assert.match(await opening.locator('button').getAttribute('aria-label'), /별의 소리 × 300/);
  await shot('rewards');
  const clipped = await find('.calendar-bar-meta .calendar-reward:first-child b').evaluateAll(amounts =>
    amounts.flatMap(node => {
      const bar = node.closest('.calendar-bar-content');
      const perks = bar.querySelector('.calendar-perks');
      if (perks?.offsetWidth) return [];
      const box = node.getBoundingClientRect();
      for (let parent = node.parentElement; parent !== bar; parent = parent.parentElement) {
        const bounds = parent.getBoundingClientRect();
        if (!box.width || box.left < bounds.left - 1 || box.right > bounds.right + 1)
          return [bar.querySelector('.calendar-bar-title').textContent];
      }
      return [];
    }));
  assert.deepEqual(clipped, [], '목록과 6주 막대 끝에서 첫 보상의 수량이 온전히 보인다');
  if (width <= 390) {
    const perks = find('[data-game="nte"] .calendar-perks:visible').first();
    assert.match(await perks.innerText(), /특전 \d+종/);
    await perks.tap();
    const popup = find('[data-calendar-tooltip]');
    await popup.waitFor();
    assert.match(await popup.innerText(), /글라이더 리버리 「Y의 손」 × 1/);
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'hidden'});
    const filters = find('.calendar-filters-toggle');
    if (await filters.getAttribute('aria-expanded') === 'false') await filters.tap();
    const arrow = find('.calendar-strip > button');
    await arrow.waitFor();
    const reached = new Set();
    for (let i=0; i<5; i++) {
      for (const chip of await buttons.all()) {
        if (await chip.evaluate(inStrip)) reached.add(await chip.getAttribute('data-calendar-type'));
      }
      if (reached.size === await buttons.count()) break;
      const last = await find('.calendar-categories').evaluate(el => el.scrollLeft);
      await arrow.tap();
      await page.waitForFunction(x => document.querySelector('.calendar-categories').scrollLeft !== x, last);
    }
    assert.equal(reached.size, await buttons.count(), '한 줄에서 모든 분류 확인');
  }
  await go('index.html');
  await input.fill('붕스 엘렌 픽업');
  assert.match(await options.first().innerText(), /12\/23 시작/);
  if (width===1280) await page.addInitScript(()=>{
    if (new URLSearchParams(location.search).get('calendarEvent')!=='hsr-48-ellen') return;
    // A stationary desktop pointer can enter a different row before pageshow.
    window.addEventListener('load',()=>{
      const other=document.querySelector('button[data-calendar-event]:not([data-calendar-event="hsr-48-ellen"])');
      other.scrollIntoView({block:'center',behavior:'instant'});
      other.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));
    },{once:true});
  });
  await visit(options.first(), /calendarEvent=hsr-48-ellen/);
  await find('[data-calendar-tooltip]').waitFor();
  assert.match(await find('[data-calendar-tooltip]').innerText(), /엘렌/);
  await fit('일정 상세');
  const member = id => find(`[data-calendar-tooltip] [data-calendar-member="${id}"]`);
  const ellen = member('hsr-48-ellen');
  assert.equal(await ellen.getAttribute('data-highlighted'),'');
  assert.match(await ellen.innerText(), /2\/1 04:59/);
  assert.equal(await ellen.locator('[data-draw-for]').count(),1,'공식 마감이 확인된 워프는 계산할 수 있다');
  await visit(ellen.locator('[href*="equipment=cone-23066"]'), /hsr-equipment\/index.html\?equipment=cone-23066/);
  assert.match(await find('[data-equipment-result-count]').innerText(), /픽업 정보만/);
  assert.equal(await find('[data-equipment-matches] .equipment-character').count(),0);
  await go('index.html?calendarEvent=hsr-47-aha#calendar-title');
  await visit(member('hsr-47-aha').locator('[href*="equipment=cone-23065"]'), /hsr-equipment\/index.html\?equipment=cone-23065/);
  await visit(find('[data-equipment-matches] .equipment-character').first(), /hsr-aha\/index.html\?cone=23065#cones/);
  await find('#cones').waitFor();
  await go('index.html?calendarEvent=nte-16-endgame-arc#calendar-title');
  const previousNtePlan = await page.evaluate(()=>localStorage.getItem('fluffy.draws.v1.nte'));
  await visit(member('nte-16-endgame-arc').locator('[data-draw-for]'), /gacha\/index.html\?game=nte&pickup=nte-16-endgame-arc#draw-rewards/);
  const panel = find('[data-reward-panel]');
  assert.equal(await panel.evaluate(node => node.open),true);
  assert.equal(await panel.locator('[data-pickup-cutoff]').inputValue(),'nte-16-endgame-arc');
  assert.equal(await panel.locator('option:checked').getAttribute('data-until'),String(Date.parse('2027-01-13T07:00:00+09:00')));
  assert.equal(await panel.locator('input[type=checkbox]:checked').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('fluffy.draws.v1.nte')),previousNtePlan);
  const goal = panel.locator('[data-pickup-goal]');
  assert.match(await goal.innerText(),/삼중 열쇠 · 아크 계산으로 전환/);
  await goal.press('Enter');
  assert.equal(await find('[data-draw-goal="motive"]').getAttribute('aria-pressed'),'true');
  assert.equal(await goal.isVisible(),false);
  await fit('일정 → 픽업 종료 기준');
  const reviewed = new Date('2026-12-26T12:00:00+09:00');
  const phaseEnds = new Date('2027-01-13T13:00:00+09:00');
  await page.clock.setFixedTime(reviewed);
  await go('guides/hsr-robin-summeretto/index.html');
  assert.ok(await find('.profile-header img').evaluateAll(images =>
    images.length > 0 && images.every(img => img.loading !== 'lazy' && img.complete && img.naturalWidth > 0)));
  const pickup = find('.profile-pickup');
  assert.match(await pickup.innerText(), /1\/13 12:59/);
  assert.match(await pickup.getAttribute('href'), /calendarEvent=hsr-48-robin-summer/);
  const heading = await find('.profile-header').evaluate(top => {
    const box = name => top.querySelector(name).getBoundingClientRect();
    return [box('h1').top < box('.profile-owner').top, box('h1').top < box('.profile-portrait').bottom,
      Math.abs(box('[data-owner-game]').top - box('[data-favorite-guide]').top) < 4];
  });
  assert.deepEqual(heading, [true,true,true]);
  await shot('profile');
  await page.clock.setFixedTime(phaseEnds);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(await pickup.isHidden());
  await page.clock.setFixedTime(new Date(date));
  console.log('PASS', width, '임시 필터와 복원·분류 이동·일정 상세·픽업 종료');

  async function verifyPartyImages(selector) {
    const faces = find(selector);
    const first = faces.first();
    await first.scrollIntoViewIfNeeded();
    const sources = await faces.evaluateAll(images => images.map(img => {
      const original = img.getAttribute('src');
      const preview = window.ArchivePreview(original);
      return { original, preview, displayed:img.getAttribute('srcset') };
    }));
    assert.ok(sources.length >= 4);
    for (const { original, preview, displayed } of sources) {
      assert.match(original, /\/hsr\/characters\//);
      assert.ok(preview && displayed === preview, original);
    }
    await page.waitForFunction(img => img.complete && img.naturalWidth > 0 &&
      img.currentSrc === new URL(img.srcset, document.baseURI).href, await first.elementHandle());
  }
  await verifyPartyImages('[data-guide-card] .formation-portrait > img');
  await go('games/hsr/index.html?view=party');
  await verifyPartyImages('[data-squad-id]:visible [data-squad-link] img');
  await fit('파티 초상');
  console.log('PASS', width, '파티 목록과 공략의 실제 편성에 원본과 같은 초상 적용');

  await page.clock.setFixedTime(reviewed);
  await go('search/index.html?kind=schedule');
  const schedules = find('.schedule-hit');
  assert.equal(await schedules.count(), 20);
  await find('[data-search-more]').press('Enter');
  assert.equal(await schedules.count(), 40);
  const active = schedules.nth(23);
  const selected = await active.getAttribute('href');
  await visit(active, /calendarEvent=/);
  await find('[data-calendar-tooltip]').waitFor();
  await page.goBack();
  await page.waitForFunction(href => document.activeElement?.getAttribute('href') === href, selected);
  assert.equal(await schedules.count(), 40);
  await query.fill('무명의 공훈');
  assert.equal(await schedules.count(), 1);
  assert.match(await schedules.first().getAttribute('href'), /hsr-48-nameless-honor/);
  await query.fill('엘렌');
  await find('[data-game-filter]').selectOption('hsr');
  assert.match(await schedules.first().innerText(), /~2\/1 04:59/);
  await query.fill('픽업');
  await fit('일정만 검색');
  await shot('schedules');
  await query.fill('4.8 픽업');
  assert.ok(await schedules.count());
  assert.equal(await schedules.evaluateAll(rows => rows.every(row => row.href.includes('calendarEvent=hsr-48-'))), true);
  await query.fill('서머레토 픽업');
  assert.ok(await schedules.count());
  assert.match(await schedules.first().locator('img').first().getAttribute('src'), /1512\.png$/);
  const portrait = schedules.first().locator('img').first();
  await portrait.scrollIntoViewIfNeeded();
  await page.waitForFunction(img => img.complete && img.naturalWidth > 0, await portrait.elementHandle());
  assert.match(await portrait.evaluate(img => img.currentSrc), /\/site\/previews\//);
  await page.clock.setFixedTime(phaseEnds);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await schedules.count(), 0);
  await page.clock.setFixedTime(reviewed);
  await go('index.html');
  await input.fill('서머레토 픽업');
  await options.first().waitFor();
  await input.press('ArrowDown');
  await page.clock.setFixedTime(phaseEnds);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await options.count(), 0);
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  await page.clock.setFixedTime(new Date(date));
  console.log('PASS', width, '6주 일정 전체 검색·게임 필터·열린 검색 결과에 마감 즉시 반영');

  await go('tools/silverpalace-equipment/index.html?equipment=weapon-bullet');
  const verifySelection = async () => {
    const title = find('[data-equipment-results-title]');
    if (width <= 390) await page.waitForFunction(() => document.activeElement?.hasAttribute('data-equipment-results-title'));
    assert.equal(await title.evaluate(t => t.getBoundingClientRect().bottom <= innerHeight && t.getBoundingClientRect().top >= 0), true);
    const icon = find('[data-equipment-portrait]');
    assert.equal(await icon.getAttribute('src'), await find('[data-equipment-item][aria-pressed=true] img').getAttribute('src'));
  };
  await verifySelection();
  await shot('equipment');
  const only = find('[data-equipment-recommended]');
  const soon = find('[data-equipment-upcoming]');
  const count = async () => Number((await find('[data-equipment-count]').innerText()).match(/\d+/)[0]);
  const total = await count();
  assert.ok(await soon.isVisible());
  await only.check();
  assert.ok(await soon.isHidden());
  assert.ok(await count() < total);
  assert.ok(await find('[data-equipment-matches] .equipment-character').count());
  await only.uncheck();
  assert.ok(await soon.isVisible());
  assert.equal(await count(), total);
  await find('[data-equipment-by-character]').check();
  await find('[data-equipment-query]').fill('분젠');
  assert.ok(await count() > 0);
  await only.check();
  assert.equal(await count(), 0);
  await fit('추천 필터');
  await go('search/index.html');
  const hsrOption = find('[data-game-filter] option[value=hsr]');
  assert.equal(await hsrOption.getAttribute('aria-label'), '붕괴: 스타레일');
  assert.equal(await hsrOption.evaluate(option => option.label), width < 480 ? '붕스' : '붕괴: 스타레일');
  await query.fill('거미가 남긴 악장');
  const gear = find('.gear-hit a').first();
  assert.match(await gear.innerText(), /미출시 정보만/);
  await visit(gear.locator('img').first(), /zzz-equipment\/index.html\?equipment=engine-14165/);
  await verifySelection();
  assert.match(await find('[data-equipment-result-count]').innerText(), /미출시 정보만/);
  await fit('미출시 장비');
  await find('[data-equipment-return]').click();
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.equipmentItem), 'engine-14165');
  await go('tools/silverpalace-equipment/index.html');
  const firstItem = find('[data-equipment-item]').first();
  assert.equal(await firstItem.evaluate(el => el.getBoundingClientRect().top + 44 <= innerHeight), true);
  await shot('gear-picker');
  await go('search/index.html?q=' + encodeURIComponent('ㅌㄹㄱ'));
  assert.equal(await find('[data-entry]:visible').first().getAttribute('href'), '../games/zzz/agents/1361/index.html');
  await find('[data-type-filter]').selectOption('bangboo');
  assert.ok(await find('[data-entry][href$="/bangboo/54019/index.html"]:visible').count());
  console.log('PASS', width, '출시·예고 추천 분리와 역검색');
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH || undefined});
  try {
    for (const [width,height,scheme] of prefs) {
      const context = await browser.newContext({
        locale:'ko-KR', timezoneId:'Asia/Seoul', colorScheme:scheme,
        viewport:{width, height}, hasTouch:width<600, reducedMotion:'reduce',
        offline:base.startsWith('file:'),
      });
      const page = await context.newPage();
      const errors = [];
      page.setDefaultTimeout(6000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', req => { if (!/ABORTED/.test(req.failure()?.errorText)) errors.push(req.url()); });
      page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
      await page.clock.setFixedTime(new Date(date));
      try {
        await journeys(page, width, scheme);
        assert.deepEqual(errors, []);
      } catch (e) {
        console.error(width, page.url(), errors);
        if (dir) await page.screenshot({path:path.join(dir,'find-failed.png')});
        throw e;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
