const assert = require('node:assert/strict');

async function verifyMaterialUpgrades(browser, qaContext, testUrl) {
  const url = testUrl('tools/materials/index.html');
  for (const width of [320,390,1280]) {
    const context = await qaContext(browser,{
      viewport:{width, height:width === 320 ? 568 : 840}, hasTouch:width < 768,
      colorScheme:width === 390 ? 'dark' : 'light', reducedMotion:'reduce',
    });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror',e=>errors.push(e.message));
      const activate = link => width < 768 ? link.tap() : link.press('Enter');
      const fit = async () => assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), p.url());
      const saved = game => p.evaluate(id=>JSON.parse(localStorage.getItem('fluffy-materials-v1:'+id)),game);
      const query = p.locator('[data-material-query]');
      const pick = id => p.locator('[data-material-pick="' + id + '"]');
      const target = id => p.locator('[data-goal="' + id + '"]');
      const stock = name => p.locator('[data-material-stock="' + name + '"]');
      await p.clock.setFixedTime(new Date('2026-12-14T04:59:00+09:00'));
      await p.goto(url+'?game=silverpalace&member=cinderella');
      const direct = pick('c:cinderella');
      assert.equal(await query.inputValue(),'신데렐라');
      assert.match(await direct.innerText(),/목표에 추가/);
      assert.equal(await saved('silverpalace'),null);
      await activate(direct);
      await target('c:cinderella').locator('[data-cap=to]').selectOption('2');
      await stock('온스').fill('1000');
      const before = await saved('silverpalace');
      await p.reload();
      assert.match(await direct.innerText(),/목표 수정/);
      await activate(direct);
      assert.equal(await p.locator('[data-goal]').count(),1);
      assert.deepEqual(await saved('silverpalace'),before);
      await fit();

      await p.goto(url+'?game=silverpalace&members=cinderella%2Cdetective-claw%2Cdetective-beak%2Cgratia');
      const imported = p.locator('[data-material-import]');
      const confirm = imported.locator('[data-import-apply]');
      assert.match(await imported.innerText(),/레벨 공유/);
      assert.equal(await imported.locator('[data-import-member]').count(),2);
      await activate(imported.locator('[data-import-caption]'));
      const delta = imported.locator('[data-import-delta]');
      assert.match(await delta.innerText(),/708,000/);
      await imported.locator('[data-import-member="c:gratia"]').uncheck();
      assert.match(await delta.innerText(),/354,000/);
      assert.deepEqual(await saved('silverpalace'),before);
      await fit();
      await activate(confirm);
      const after = await saved('silverpalace');
      assert.deepEqual(after.stock,before.stock);
      assert.deepEqual(after.goals, { ...before.goals, 'c:detective-claw':[0,6] });
      assert.equal(await imported.isVisible(),false);
      await p.goto(url+'?game=silverpalace&members=cinderella,detective-beak');
      assert.equal(await confirm.isVisible(),false);
      await activate(imported.locator('[data-import-cancel]'));
      assert.deepEqual(await saved('silverpalace'),after);

      await p.goto(url+'?game=genshin');
      await activate(p.locator('[data-mat-type=talent]'));
      for (const [id,name] of [['furina','푸리나'],['charlotte','샤를로트']]) {
        await query.fill(name);
        await activate(pick('t0:'+id));
        await target('t0:'+id).locator('[data-cap=to]').selectOption('1');
      }
      const farms = p.locator('[data-material-farms]');
      assert.match(await farms.locator('summary').innerText(),/오늘 1곳/);
      await activate(farms.locator('summary'));
      const domain = farms.locator('[data-farm-domain]');
      assert.equal(await domain.count(),1);
      assert.match(await domain.innerText(),/가르침 × 6/);
      await p.clock.setFixedTime(new Date('2026-12-14T05:00:00+09:00'));
      await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      assert.match(await farms.innerText(),/내일 · 화요일/);
      await activate(p.locator('[data-mat-type=weapon]'));
      await query.fill('매의검');
      await activate(pick('w:11501'));
      assert.equal(await domain.count(),2);
      assert.match(await farms.innerText(),/오늘 · 월요일[\s\S]*매의\s*검[\s\S]*내일 · 화요일/);
      await stock('「정의」의 가르침').fill('5');
      assert.match(await domain.last().innerText(),/가르침 × 1/);
      await stock('「정의」의 가르침').fill('-1');
      assert.match(await farms.locator('summary').innerText(),/보유량 확인/);
      await stock('「정의」의 가르침').fill('6');
      assert.equal(await domain.count(),1);
      await fit();
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
}
module.exports = { verifyMaterialUpgrades };
