const assert = require('node:assert/strict');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { buildRoomPlannerData } = require('../site/zzz-room-planner.cjs');
const { activeRotation } = require('../site/zzz-room-planner.js');
const { agents } = require('../site/zzz-agents.json');
const { rotations, people } = buildRoomPlannerData({ recommendations:loadRecommendations(), agents });

async function verifyEndgameUpgrades(browser, qaContext, testUrl) {
  const trialEnd = Math.max(...rotations.filter(r => r.mode === 'trial').map(r => r.end));
  const shiyu = activeRotation(rotations, 'shiyu', trialEnd);
  const hsr = testUrl('games/hsr/endgame/index.html');
  const zzz = testUrl('games/zzz/endgame/index.html');
  const atlas = testUrl('games/zzz/bosses/index.html');
  for (const width of [320,390,1280]) {
    const context = await qaContext(browser, {
      viewport:{width, height:width === 320 ? 568 : 840}, hasTouch:width < 768,
      colorScheme:width === 390 ? 'dark':'light', reducedMotion:'reduce',
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const activate = node => width < 768 ? node.tap() : node.press('Enter');
      const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        width + 'px ' + page.url());
      await page.clock.setFixedTime(new Date(trialEnd - 60000));
      await page.goto(zzz + '#assault');
      const action = page.locator('#assault [data-eg-rooms]');
      await page.locator('[data-eg-ready]').waitFor();
      assert.match(await action.innerText(), /3파티 편성/);
      await page.clock.setFixedTime(new Date(trialEnd));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      assert.match(await action.innerText(), /지난 편성 보기/);
      assert.equal(await page.locator('#assault [data-eg-availability]').innerText(), '현재 회차 미등록');
      await fit();
      await activate(action);
      await page.locator('[data-zzz-room-mode="trial"][aria-pressed=true]').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('past'),'1');
      assert.equal(new URL(page.url()).searchParams.get('round'),rotations.find(r=>r.mode==='trial' && r.end===trialEnd).id);
      assert.equal(await page.locator('[data-zzz-encounter-id]').first().getAttribute('data-zzz-encounter-id'),
        new URL(page.url()).searchParams.get('battle'));
      assert.match(await page.locator('[data-zzz-room-status]').innerText(),/강습 · 시련 3팀/);
      assert.match(await page.locator('[data-zzz-planner-despair] h4').innerText(),/강습 · 절망/);
      assert.equal(await page.locator('[data-zzz-planner-room]:visible').count(),3);
      await fit();

      await page.goto(atlas + '?current=1');
      const strip = page.locator('[data-zzz-current-strip]');
      assert.equal(await strip.locator('[data-zzz-current-slot]:visible').count(),shiyu ? 3 : 0);
      assert.match(await page.locator('[data-zzz-missing-modes]').innerText(), /강습·절망 자료 미등록/);
      if (shiyu) assert.ok(await strip.evaluate(el => el.scrollWidth <= el.clientWidth));
      await fit();

      const trial = rotations.find(r => r.id === 'zzz-34-deadly-assault-20261202');
      const room = trial.despair;
      const owned = room.teams[0];
      await page.addInitScript(({members,boo}) => {
        localStorage.setItem('fluffy-party-owned-v1:zzz',JSON.stringify(members));
        localStorage.setItem('fluffy-party-owned-v1:zzz-bangboos',JSON.stringify([boo]));
      }, {members:owned.members,boo:owned.bangboos[0].id});
      await page.goto(testUrl('games/zzz/bosses/' + room.bossId + '/index.html') + '#' + room.id);
      await activate(page.locator(':target .zzz-owned-fight'));
      const tile = page.locator('[data-zzz-encounter-id="' + room.id + '"]');
      await tile.locator('h4:focus').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('round'),trial.id);
      assert.match(await tile.locator('.zzz-room-affinity').innerText(), /이 방[\s\S]*약점\s*불[\s\S]*고정[\s\S]*약점\s*없음/);
      const available = tile.locator('[data-zzz-filter=owned]');
      assert.equal(await available.getAttribute('aria-pressed'),'true');
      const choices = () => tile.locator('select option').evaluateAll(nodes => nodes.map(n => n.value).filter(Boolean));
      assert.deepEqual(await choices(),room.teams.filter(team => team.members.every(id => owned.members.includes(id)) &&
        team.bangboos.some(boo => boo.id === owned.bangboos[0].id)).map(t => t.id));
      await activate(available);
      assert.deepEqual(await choices(),room.teams.map(t => t.id));
      await activate(tile.locator('[data-zzz-filter=weak]'));
      assert.deepEqual(await choices(),room.teams.filter(t => t.members.some(id => people[id].element === '불')).map(t => t.id));
      await fit();

      await page.clock.setFixedTime(new Date('2026-12-18T12:00:00+09:00'));
      await page.goto(hsr + '#memory');
      const memory = page.locator('#memory');
      const live = memory.locator('.eg-rounds > .eg-round').first();
      assert.equal(await live.getAttribute('data-state'),'진행 중');
      assert.match(await live.locator('[data-eg-remaining]').innerText(),/남음/);
      assert.ok(await memory.locator('[data-eg-history]:not([open]) > .eg-round').count());
      const compare = page.locator('[data-eg-compare]');
      await activate(compare.locator(':scope > summary'));
      await compare.locator('table').waitFor();
      assert.equal(await compare.locator('tbody tr').count(),4);
      const baseFaces = compare.locator('tr:has([aria-current]) img');
      assert.equal(await baseFaces.count(),8);
      await activate(memory.locator('[data-multi-planner] > summary'));
      await activate(memory.locator('[data-budget] > summary'));
      await memory.locator('[data-budget] select').selectOption({index:1});
      const prompt = memory.locator('[data-eg-size]');
      assert.match(await prompt.innerText(), /3전.*3파티/);
      await activate(prompt);
      assert.ok(await memory.locator('[data-mp-starward]').isChecked());
      assert.ok(await prompt.isHidden());
      assert.equal(await baseFaces.count(),12);
      await activate(compare.locator('[data-eg-compare-mode="fiction"]'));
      assert.equal(await baseFaces.count(),8);
      assert.ok(await page.locator('#fiction').isVisible());
      await fit();
      await page.goto(hsr + '?round=hsr-46-memory-of-chaos-survival#memory');
      assert.equal(await live.getAttribute('data-state'),'종료');
      assert.equal(await live.getAttribute('open'),'');
      await activate(page.locator('[data-eg-tab="fiction"]'));
      assert.equal(new URL(page.url()).searchParams.has('round'),false);
      await page.locator('[data-eg-tab="fiction"][aria-current]').waitFor();
      assert.equal(await live.getAttribute('data-state'),'진행 중');
      assert.equal(await live.getAttribute('open'),'');
      await page.goBack();
      await memory.locator('.eg-rounds > .eg-round[data-state="종료"][open]').waitFor();
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
}

module.exports = { verifyEndgameUpgrades };
