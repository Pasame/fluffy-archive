'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const base = process.argv[2] || pathToFileURL(path.join(__dirname,'..') + path.sep).href;
const now = new Date('2026-12-20T12:00:00+09:00');

async function decisions(page) {
  const find = selector => page.locator(selector);
  const go = file => page.goto(new URL(file, base).href);
  const open = async details => {
    await details.waitFor();
    if (!await details.evaluate(node=>node.open)) await details.locator(':scope > summary').press('Enter');
  };
  const fits = async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),page.url());

  await go('tools/aha/index.html');
  await open(find('#speedCheck'));
  const reference = find('#checkReference');
  await find('#checkSpeed').filter({hasText:'전투'}).waitFor();
  const speed = await find('#checkSpeed').innerText();
  assert.match(speed,/전투 \d/);
  await reference.selectOption({index:1});
  assert.notEqual(await find('#checkSpeed').innerText(),speed);
  assert.match(await find('#speedGaps').innerText(),/마을 .*→ 전투/);
  assert.match(await find('#checkOrder').innerText(),/당김/);
  await fits();

  await go('tools/hsr-parties/index.html');
  await find('[data-finder-mode=compare]').press('Enter');
  const picks = find('[data-trial-pick]');
  const candidate = await picks.nth(0).inputValue();
  assert.ok(candidate && candidate !== await picks.nth(1).inputValue());
  assert.equal(await picks.nth(1).locator('option[value="'+candidate+'"]').count(),0);
  assert.match(await find('[data-trial-list]').innerText(),/A만[\s\S]*B만/);
  const both = find('[data-pair-view=together]');
  await both.press('Enter');
  assert.equal(await both.getAttribute('aria-pressed'),'true');
  assert.ok(await find('[data-trial-draw]').isHidden());
  await fits();

  await go('games/hsr/endgame/index.html#memory');
  const planner = find('[data-multi-planner=memory]');
  await open(planner);
  const seat = i => planner.locator('[data-mp-focus="memory-team-'+i+'"]');
  const rows = await seat(0).evaluate(el=>[...el.options].filter(o=>o.value)
    .map(o=>o.value.split(',')).filter(row=>row.every(id=>!id.startsWith('8'))));
  // Use a real party with an alternative for its one shared teammate.
  let conflict;
  for (const row of rows) {
    for (const next of rows) {
      const slots = row.map((id,i)=>id===next[i] ? -1 : i).filter(i=>i>=0);
      if (slots.length!==1) continue;
      const partner = rows.find(team=>team.includes(row[slots[0]]) && !team.some(id=>next.includes(id)));
      if (partner) { conflict = [row,partner]; break; }
    }
    if (conflict) break;
  }
  assert.ok(conflict);
  for (const [i,row] of conflict.entries()) await seat(i).selectOption(row.join(','));
  assert.ok(await planner.locator('[data-mp-copy]').isHidden());
  const swaps = planner.locator('details').filter({hasText:'중복 교체 · 명함 코스트'}).first();
  await open(swaps);
  const alternate = swaps.locator('button').first();
  assert.match(await alternate.innerText(),/→.*\([+-]?\d+코\)/);
  await alternate.press('Enter');
  const members = [await seat(0).inputValue(),await seat(1).inputValue()];
  assert.equal(new Set(members.join(',').split(',')).size,8);
  const copy = planner.locator('[data-mp-copy]');
  const target = new URL(await copy.getAttribute('href'),page.url());
  assert.equal(target.searchParams.get('lineups'),members.join(';'));
  await copy.press('Enter');
  const preview = find('.mp-preview');
  await preview.waitFor();
  assert.equal(await preview.locator('li').count(),2);
  await preview.getByRole('button',{ name:'취소' }).press('Enter');
  assert.ok(await preview.isHidden());
  await fits();

  await go('games/zzz/bosses/index.html#zzz-room-planner');
  const toggle = find('[data-zzz-room-toggle]');
  if (await toggle.getAttribute('aria-expanded')==='false') await toggle.press('Enter');
  await open(find('[data-dealer-rooms]'));
  await find('[data-room-dealer]').selectOption('1601');
  const matches = find('[data-dealer-matches] a');
  const battles = await matches.evaluateAll(links=>links.map(a=>new URL(a.href).searchParams.get('battle')));
  assert.ok(battles.includes('da-20261218-trial-1') && battles.includes('da-20261218-despair-1'));
  assert.ok(!battles.some(id=>id.includes('20261202')));
  await fits();
  await matches.filter({hasText:'절망'}).first().press('Enter');
  await find('[data-zzz-encounter-id="da-20261218-despair-1"] h4:focus').waitFor();

  await go('games/genshin/characters/yelan/index.html#targets');
  const energy = find('[data-energy-guide]').first();
  await open(energy);
  await energy.locator('[data-energy-party]').selectOption('물 동료 1명');
  await energy.locator('[data-energy-item]').selectOption('기타 무기');
  const choice = energy.locator('[data-energy-team]:visible');
  assert.ok(await choice.count()>0);
  assert.ok(await choice.evaluateAll(rows=>rows.every(row=>
    row.dataset.energyTeam==='물 동료 1명' && row.dataset.energyWeapon==='기타 무기')));
  await fits();

  await go('tools/nte-equipment/index.html?equipment=weapon-arc-11');
  await open(find('[data-equipment-reassign]'));
  await find('[data-arc-keep]').selectOption('nanally');
  await find('[data-arc-move]').selectOption('exe');
  const next = find('[data-arc-next]');
  await next.selectOption({label:'점선 너머'});
  assert.match(await find('[data-arc-change]').innerText(),/교체 전[\s\S]*교체 후 · 점선 너머/);
  await find('[data-arc-keep]').selectOption('exe');
  await find('[data-arc-move]').selectOption('nanally');
  assert.equal(await next.locator('option').filter({hasText:'점선 너머'}).count(),0);
  await fits();

  await go('games/silverpalace/index.html?view=party');
  const catalyst = find('.verified-catalysts:visible').first();
  await open(catalyst);
  await catalyst.getByRole('button',{name:'중복 없는 예시'}).press('Enter');
  await catalyst.getByRole('button',{name:'비교 기준 설정'}).press('Enter');
  const condition = catalyst.locator('.vg-catalyst-change > summary');
  assert.match(await condition.innerText(),/비교 기준과 동일/);
  await catalyst.locator('fieldset input:checked').first().uncheck();
  assert.match(await condition.innerText(),/제외 1/);
  await catalyst.locator('.vg-choices input').fill('0');
  assert.match(await catalyst.locator('.vg-limit').innerText(),/초과/);
  await fits();

  await go('tools/gacha/index.html?game=hsr');
  const panel = find('[data-reward-panel]:visible');
  await open(panel);
  await panel.locator('[data-pickup-cutoff]').selectOption('custom');
  const until = panel.locator('[data-custom-cutoff]');
  await until.fill('2026-12-31T23:59');
  const available = panel.locator('[data-reward-event]:visible');
  assert.ok(await available.count());
  assert.ok(await available.evaluateAll(rows=>rows.every(row=>Number(row.dataset.end)<=Date.parse('2027-01-01T00:00:00+09:00'))));
  await available.first().locator('[type=checkbox]').check();
  assert.match(await panel.locator('[data-reward-projection]').innerText(),/보유 .+회분 → 선택 포함/);
  await until.fill('2026-12-20T12:01');
  assert.equal(await panel.locator('[data-reward-event]:visible [type=checkbox]:checked').count(),0);
  await fits();

  const pause = Date.parse('2026-12-22T05:00:00+09:00'), release = pause + 7*86400000;
  const matrix = find('#matrix');
  const old = matrix.locator('[data-event="wuwa-endstate-matrix-adversity-vanguard"]');
  const announced = matrix.locator('[data-event="wuwa-endstate-matrix-nightmares-end-1"]');
  await go('games/wuwa/endgame/index.html#matrix');
  for (const date of [pause-1,pause,release-1,release]) {
    await page.clock.setFixedTime(date);
    await page.reload();
    await matrix.waitFor();
    assert.equal(await matrix.locator('[data-eg-break]:visible').count(), Number(date>=pause && date<release));
    assert.equal(await old.getAttribute('data-state'),date<pause?'진행 중':'종료');
    assert.equal(await announced.getAttribute('data-state'),date<release?'예정':'진행 중');
    if (await announced.getAttribute('data-until-version')) {
      assert.match(await announced.innerText(),/4\.1 점검 전/);
      assert.equal(await announced.locator('[data-eg-remaining]:visible').count(),0);
    }
    await fits();
  }
  assert.ok(await announced.evaluate(row=>row.open));
  assert.match(await announced.innerText(),/56,000점/);
  assert.doesNotMatch(await announced.innerText(),/21,000점|Infinity|NaN/);
  await go('index.html');
  const filters=find('.calendar-filters-toggle');
  if (await filters.isVisible()) await filters.press('Enter');
  const endgame=find('[data-calendar-type="endgame"]');
  if (await endgame.getAttribute('aria-pressed')!=='true') await endgame.click();
  const round = find('[data-calendar-rows] button').filter({hasText:'악몽의 끝 1단계'});
  await round.press('Enter');
  const link = find('[data-calendar-tooltip] .calendar-battle-link');
  await link.press('Enter');
  await announced.waitFor();
  assert.equal(await announced.getAttribute('data-pinned'),'true');
  assert.ok(await announced.evaluate(row=>row.open));
  await fits();
}

async function run() {
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH || undefined});
  try {
    for (const [width,height,theme] of [[320,568,'dark'],[390,844,'light'],[1280,840,'dark']]) {
      const context = await browser.newContext({viewport:{width,height}, offline:base.startsWith('file:'),
        locale:'ko-KR',timezoneId:'Asia/Seoul',colorScheme:theme, hasTouch:width<600,reducedMotion:'reduce'});
      const page = await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(String(error)));
      page.setDefaultTimeout(8500);
      await page.clock.setFixedTime(now);
      try {
        await decisions(page);
        assert.deepEqual(errors,[]);
        console.log('PASS',width,theme,'속도 진단·영입·중복 교체·자유 편성·강습·원충·아크·촉매제·예산·매트릭스 휴식기');
      } catch (error) {
        console.error(page.url(),errors);
        throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(error=>{ console.error(error);process.exitCode=1; });
