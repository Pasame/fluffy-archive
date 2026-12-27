const assert = require('node:assert/strict');

async function verifyEndgameJourneys(browser, qaContext, testUrl) {
  for (const width of [320,390,1280]) {
    const context=await qaContext(browser,{
      viewport:{width,height:width===320?568:844}, colorScheme:width===390?'dark':'light',
      hasTouch:width<768, reducedMotion:'reduce',
    });
    try {
      const p=await context.newPage();
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      const find=s=>p.locator(s);
      const go=path=>p.goto(testUrl(path.split('#')[0].split('?')[0])+path.slice(path.split('#')[0].split('?')[0].length));
      const activate=field=>width<768 ? field.tap() : field.press('Enter');
      const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+'px '+p.url());
      const back=async()=>activate(find('[data-catalog-return]').first());
      await p.clock.setFixedTime(new Date('2026-12-21T12:00:00+09:00'));
      const event='genshin-72-imaginarium-dec';
      if (width!==390) {
        await go('games/genshin/index.html');
        const live=find('[data-game-live]');
        assert.match(await live.getAttribute('href'),/round=genshin-72-imaginarium-dec#theater/);
        await activate(live);
      } else {
        await go('index.html?calendarEvent='+event+'#calendar-title');
        await activate(find('[data-calendar-member="'+event+'"] .calendar-battle-link'));
      }
      await find('#theater[data-mode]:visible [data-theater-open]').waitFor();
      assert.equal(new URL(p.url()).searchParams.get('round'),event);
      await activate(find('[data-theater-open]'));
      const season=find('[data-event="'+event+'"]');
      const field=name=>season.locator('[data-theater="'+name+'"]');
      await field('act').selectOption('8');
      await field('character').selectOption('chasca');
      assert.match(await season.locator('.eg-stage-role').innerText(),/8막 고치 치유/);
      const guide=season.locator('[data-theater-controls] > .eg-team-options .eg-party-more').first();
      await guide.waitFor();
      await fit();
      await activate(guide);
      await find('[data-catalog-return]').first().waitFor();
      await back();
      await guide.waitFor();
      assert.equal(await field('act').inputValue(),'8');
      assert.equal(await field('character').inputValue(),'chasca');
      await guide.locator('xpath=..').locator('a:focus').waitFor();
      const face=season.locator('[data-theater-controls] > .eg-team-options .eg-members a[href*="/chasca/"]').first();
      await activate(face);
      await back();
      await face.waitFor();
      assert.equal(await field('character').inputValue(),'chasca');
      await activate(season.locator('.eg-stage-picker > summary'));
      await field('support').selectOption('kinich');
      await field('add').selectOption('kinich');
      await season.locator('[data-actor=kinich]').selectOption('0');
      assert.equal(await field('pool').inputValue(),'active');
      await fit();
      const next=find('[data-event="genshin-imaginarium-2027-01"]');
      if (width===320) {
        await activate(next.locator(':scope > summary'));
        await next.locator('[data-theater=character]').selectOption('charlotte');
        await next.locator('[data-theater=act]').selectOption('6');
        const actor=next.locator('[data-theater-controls] > .eg-team-options .eg-members a[href*="/charlotte/"]').first();
        await activate(actor);
        await back();
        await actor.waitFor();
        assert.equal(await next.locator('[data-theater=act]').inputValue(),'6');
        assert.equal(await actor.evaluate(link=>link===document.activeElement),true);
      } else await go('games/genshin/endgame/index.html?round=genshin-imaginarium-2027-01#theater');
      assert.equal(new URL(p.url()).searchParams.get('round'),'genshin-imaginarium-2027-01');
      assert.equal(await next.evaluate(node=>node.open),true);
      assert.equal(await next.getAttribute('data-state'),'예정');
      assert.equal(await next.locator('.eg-theater-rosters img').count(),10);
      assert.equal(await next.locator('.eg-room').count(),0);
      await activate(find('[data-eg-tab="abyss"]'));
      assert.equal(await find('#abyss [data-eg-chambers] .eg-room:visible').count(),6);
      await activate(find('#abyss [data-event="genshin-abyss-2026-12"] [data-eg-pin="1"]'));
      const abyss=find('[data-multi-planner=abyss]');
      assert.equal(await abyss.locator('.mp-card').count(),2);
      assert.match(await abyss.locator('.mp-card').nth(1).innerText(),/12-2 원소 일치/);
      await fit();
      await go('games/genshin/endgame/index.html?round=genshin-73-stygian-onslaught#stygian');
      const sty=find('[data-multi-planner=stygian]');
      if (width===320) {
        // Change the field in the same turn, before the queued details toggle.
        await sty.evaluate(box=>{
          box.querySelector(':scope > summary').click();
          const field=box.querySelector('[data-mp-difficulty]');
          field.value='hard';
          field.dispatchEvent(new Event('change',{bubbles:true}));
        });
      } else {
        await activate(sty.locator(':scope > summary'));
        await sty.locator('[data-mp-difficulty]').selectOption('hard');
      }
      assert.equal(await sty.locator('[data-mp-difficulty]').inputValue(),'hard');
      assert.equal(await p.evaluate(()=>sessionStorage.getItem('undefined')),null);
      const teams=sty.locator('.mp-card select');
      const pin=await teams.first().locator('option').nth(1).getAttribute('value');
      await teams.first().selectOption(pin);await teams.nth(1).selectOption(pin);
      const status=sty.locator('[data-mp-status]');
      assert.match(await status.innerText(),/재사용 가능/);
      await sty.locator('[data-mp-difficulty]').selectOption('menacing');
      assert.equal(await teams.nth(1).inputValue(),pin);
      assert.match(await status.innerText(),/출전 중복/);
      await fit();
      if (width===390) {
        await go('games/hsr/endgame/index.html#fiction');
        const hsr=find('[data-multi-planner=fiction]');
        await activate(hsr.locator(':scope > summary'));
        const query=hsr.locator('input[type=search]').first();
        await query.fill('아하');
        const slot=hsr.locator('.mp-card').first().locator('.mp-faces a').first();
        await activate(slot);
        await back();
        await slot.waitFor();
        assert.equal(await query.inputValue(),'아하');
        assert.equal(await slot.evaluate(link=>link===document.activeElement),true);
        await query.fill('');
        await activate(find('#fiction .eg-round[open] [data-eg-pin="2"]'));
        assert.ok(await hsr.locator('[data-mp-starward]').isChecked());
        assert.equal(await hsr.locator('.mp-card').count(),3);
        assert.ok(await hsr.locator('.mp-card select').nth(2).inputValue());
        await fit();
        await go('games/nte/endgame/index.html?round=nte-16-silence-ring#orbit');
        await activate(find('[data-multi-planner=orbit] > summary'));
        assert.equal(await find('[data-mp-track]').inputValue(),'split');
        assert.equal(await find('.mp-timer:visible').count(),3);
        await fit();
        await go('games/wuwa/endgame/index.html#matrix');
        await activate(find('#matrix .eg-round[open] .eg-points summary'));
        assert.equal(await find('#matrix .eg-round[open] [data-eg-points]').count(),2);
        await fit();
      }
      await go('games/silverpalace/endgame/index.html');
      assert.equal(await find('[data-eg-chambers] .eg-room:visible img').count(),14);
      await fit();

      // 일정을 직접 열었을 때 예정 회차를 현재 회차로 바꾸거나 다른 방으로 보내지 않는다.
      await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));
      const calendarLinks=async id=>{
        await go('index.html?calendarEvent='+id+'#calendar-title');
        const links=find('[data-calendar-member="'+id+'"] .calendar-battle-link');
        await links.first().waitFor();
        await fit();
        return links;
      };
      const checkRound=async(id,state,rooms,end)=>{
        const row=find('.eg-round[data-event="'+id+'"][open]');
        await row.waitFor();
        assert.equal(await row.getAttribute('data-state'),state);
        assert.ok((await row.locator('.eg-period').innerText()).endsWith(end));
        assert.equal(await row.locator('.eg-room').count(),rooms);
        const images=row.locator('.eg-room h4 img');
        assert.equal(await images.count(),rooms);
        await images.evaluateAll(items=>Promise.all(items.map(img=>{img.loading='eager';return img.decode()})));
        await fit();
        return row;
      };
      for(const [mode,id,state,rooms,end] of [
        ['arbitration','hsr-48-anomaly-arbitration','진행 중',5,'2/1 06:59'],
        ['shadow','hsr-48-apocalyptic-shadow','예정',3,'2/8 04:59'],
      ]){
        await activate(await calendarLinks(id));
        await p.waitForURL(url=>url.hash==='#'+mode && url.searchParams.get('round')===id);
        const row=await checkRound(id,state,rooms,end);
        if(mode==='arbitration'){
          assert.equal(await row.locator('.eg-affinity').filter({hasText:'추천 속성'}).count(),5);
        }else{
          await p.clock.setFixedTime(new Date('2026-12-28T05:00:00+09:00'));
          await p.reload();
          await checkRound(id,'진행 중',rooms,end);
          assert.equal(await find('[data-event="hsr-47-apocalyptic-shadow"]').getAttribute('data-state'),'종료');
        }
      }
      const shiyu='zzz-34-shiyu-defense-20261225';
      const links=await calendarLinks(shiyu);
      assert.equal(await links.count(),3);
      const roomIndex=[320,390,1280].indexOf(width);
      const encounter='sd-20261225-5-'+(roomIndex+1);
      await activate(links.nth(roomIndex));
      await p.waitForURL(url=>url.hash==='#'+encounter);
      await find(':target[id="'+encounter+'"]').waitFor();
      assert.match(await find(':target .zzz-encounter-period').innerText(),/2027-01-08 04:59 KST/);
      assert.equal(await find(':target .zzz-encounter-period time').last().getAttribute('datetime'),'2027-01-08T05:00:00+09:00');
      await fit();
      await go('games/zzz/endgame/index.html?round='+shiyu+'#shiyu');
      const defense=await checkRound(shiyu,'진행 중',3,'1/8 04:59');
      assert.equal(await defense.locator('[data-room-boss]').count(),3);
      await activate(defense.locator('[data-room-plan="'+encounter+'"]'));
      await p.waitForURL(url=>url.hash==='#zzz-room-planner' && url.searchParams.get('battle')===encounter);
      await find('[data-zzz-room-mode="shiyu"][aria-pressed="true"]').waitFor();
      assert.match(await find('[data-zzz-room-period]').innerText(),/2027-01-08 04:59 KST/);
      assert.equal(await find('[data-zzz-planner-room]').count(),3);
      await fit();
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
}

module.exports={verifyEndgameJourneys};
