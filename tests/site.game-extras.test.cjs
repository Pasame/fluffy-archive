const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { games } = require('../site/build.cjs');
const modes = require('../site/endgame.json');
const art = require('../site/endgame-images.json');
const { budget, roundState } = require('../site/endgame.js');
const { endgameEntry } = require('../site/endgame.cjs');
const { partyGroups } = require('../site/party-browser.cjs');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');
const categories = require('../site/party-categories.json');
const { stamp, period, renderDetails } = require('../site/calendar.js');
const { compactEvent } = require('../site/calendar.cjs');
const { events } = require('../site/calendar.json');
const read = file => fs.readFileSync(file, 'utf8');
const catalogs = loadRegisteredCatalogs(require('node:path').resolve(__dirname, '..'), games);

test('여섯 자료실은 같은 세 탭과 도구 순서를 쓰고 게임별 바로가기를 보존한다', () => {
  const rules = require('../site/draw-rules.json');
  for (const { id } of games) {
    const html = read(`games/${id}/index.html`);
    const nav = html.match(/<nav class="catalog-nav"[^>]*>([\s\S]+?)<\/nav>/)[1];
    const primary = nav.match(/<div class="catalog-tabs"[^>]*>(.+?)<\/div>/)[1];
    const buttons = [...primary.matchAll(/<button[^>]*data-view="([^"]+)" aria-controls="([^"]+)" aria-pressed="(true|false)"/g)];
    assert.deepEqual(buttons.map(m => m[1]), ['character', 'party', 'tool'], id);
    for (const [, view, panel, pressed] of buttons) {
      assert.equal(pressed, String(view === 'character'));
      assert.equal(html.split(`id="${panel}" data-view-panel="${view}"`).length, 2, id + ' ' + view);
    }
    assert.equal(nav.includes('data-view="guide"'), id !== 'hsr');
    assert.ok(!nav.includes('tools/'), '도구는 한 탭에서 선택');
    const cards = [...html.matchAll(/<a class="catalog-tool" href="\.\.\/\.\.\/([^"]+)" data-hub-tool="([^"]+)"[^>]*>([\s\S]+?)<\/a>/g)];
    assert.deepEqual(cards.map(m => m[2]), ['gacha', id + '-equipment', id + '-parties', 'materials',
      ...(id === 'hsr' ? ['aha', 'hsr-teams'] : id === 'zzz' ? ['zzz-rooms'] : [])], id);
    assert.equal(cards[0][1], 'tools/gacha/index.html?game=' + id);
    assert.ok(cards[0][3].includes(rules[id].ticketIcon || require('../site/silver-palace.json').image));
    for (const [, href, name, body] of cards) {
      assert.ok(fs.existsSync(href.split(/[?#]/)[0]), name);
      assert.ok(body.includes('<img') && body.includes('<strong>') && !body.includes('undefined'));
      for (const [, image] of body.matchAll(/src="\.\.\/\.\.\/([^"]+)"/g)) assert.ok(fs.existsSync(image), image);
    }
    if (id === 'silverpalace') {
      assert.match(html, /data-hub-tool="silverpalace-equipment"/);
      assert.match(html, /data-squad-explorer="4"/);
      assert.match(html, /data-resonance-guide/);
      const data = require('../site/game-catalogs/silverpalace.json');
      for (const el of data.facets.element.values) assert.ok(html.includes(el.tip));
      assert.deepEqual(new Set([...html.matchAll(/data-squad-link="([^"]+)"/g)].map(m => m[1])),
        new Set(data.characters.filter(c => c.element).map(c => c.id)));
    }
  }
});

test('공통 도감 장비 역검색에서 정확한 캐릭터·세팅으로 이동하고 중복 추천을 만들지 않는다', () => {
  for (const game of ['genshin', 'wuwa', 'nte', 'silverpalace']) {
    const page = read(`tools/${game}-equipment/index.html`);
    const { categories, items, characters } = JSON.parse(page.match(/data-equipment-data>(.+?)<\/script>/)[1]);
    const { roster, unassignedWeapons } = catalogs.get(game);
    const people = new Map(roster.filter(p => p.builds.length || p.weapons.length || p.equipmentGroups.length).map(p => [p.id, p]));
    assert.deepEqual(Object.keys(characters).sort(), [...people.keys()].sort());
    assert.equal(new Set(items.map(item => item.id)).size, items.length);
    assert.equal(page.split('data-equipment-item=').length - 1, items.length);
    const all = new Set();
    for (const item of items) {
      assert.ok(categories[item.kind] && fs.existsSync(item.image.slice(6)), item.name);
      if (!item.matches.length) {
        const source = unassignedWeapons.find(w => 'weapon-' + w.id === item.id);
        assert.ok(source && source.effect && source.sources.length, item.id);
        assert.deepEqual([item.kind, item.name, item.image, item.effect], ['weapon', source.name, '../../' + source.image, source.effect]);
        continue;
      }
      assert.equal(new Set(item.matches.map(row => row.character)).size, item.matches.length);
      let sub = false;
      for (const { character: id, recommendations } of item.matches) {
        const p = people.get(id);
        assert.equal(characters[id].href, `../../games/${game}/characters/${id}/index.html`);
        assert.equal(characters[id].image, '../../' + p.portrait);
        assert.equal(new Set(recommendations.map(r => r.suffix)).size, recommendations.length);
        if (item.kind === 'echo') {
          const main = recommendations.some(r => r.detail.startsWith('메인'));
          assert.ok(!sub || !main, item.name + ' 메인 우선');
          if (!main) sub = true;
        }
        for (const { suffix, name, detail } of recommendations) {
          assert.ok(name);
          if (item.kind === 'epiphany' || item.kind === 'catalyst') {
            const group = p.equipmentGroups.find(g => g.id === item.kind);
            const found = group.items.find(row => suffix === '#' + group.id + '-' + row.id);
            assert.ok(found, id + suffix);
            assert.deepEqual([name, item.name, item.image, detail], [found.name, found.name, '../../' + found.image, found.detail]);
            const html = read(`games/${game}/characters/${id}/index.html`);
            assert.equal(html.split(`id="${suffix.slice(1)}"`).length, 2, id + suffix);
            all.add(id + suffix);
            continue;
          }
          const [, param, choice, section] = suffix.match(/^\?(weapon|build)=([a-z0-9-]+)#(weapons|equipment)$/);
          const row = p[param + 's'].find(data => data.id === choice);
          assert.ok(row, id + suffix);
          all.add(id + suffix);
          if (param === 'weapon') {
            assert.equal(section, 'weapons');
            assert.equal(item.name, row.name);
            assert.equal(item.image, '../../' + row.image);
            continue;
          }
          assert.equal(section, 'equipment');
          if (item.kind === 'set') {
            assert.ok(row.name.includes(item.name + ' '), item.name);
            assert.ok(!item.aliases.some(a => a.includes('자유 부위 예시')));
          } else {
            const slot = row.slots.findIndex(s => s.name === item.name && item.image === '../../' + s.image);
            assert.ok(slot >= 0);
            if (item.kind === 'cartridge') assert.equal(slot, 0);
            if (item.kind === 'echo') assert.equal(detail.startsWith('메인'), slot === 0);
          }
        }
      }
    }
    assert.equal(items.filter(item => !item.matches.length).length, unassignedWeapons.length);
    for (const p of people.values()) {
      for (const weapon of p.weapons) assert.ok(all.has(`${p.id}?weapon=${weapon.id}#weapons`));
      for (const build of p.builds) assert.ok(all.has(`${p.id}?build=${build.id}#equipment`));
      for (const group of p.equipmentGroups) {
        for (const item of group.items) assert.ok(all.has(`${p.id}#${group.id}-${item.id}`));
      }
    }
  }
});

test('파티 분류와 합친 카드에서 원본 편성, 역할, 순서, 인원이 보존된다', () => {
  for (const [game, tags] of Object.entries(categories)) {
    const { teams } = catalogs.get(game);
    const list = Object.values(tags).flat();
    assert.equal(list.length, teams.length);
    assert.deepEqual(new Set(list), new Set(teams.map(t => t.id)));
    const groups = partyGroups(game, teams);
    const page = read('games/' + game + '/index.html');
    assert.equal((page.match(/data-squad-id="/g) || []).length, teams.length);
    assert.equal(groups.flatMap(g => g.variants).length, teams.length);
    for (const { tag, variants } of groups) for (const variant of variants) {
      assert.ok(tags[tag].includes(variant.id));
      assert.equal(variants[0].condition, variant.condition);
      assert.equal(variants[0].members[0].character.id, variant.members[0].character.id);
      const ids = variant.members.map(m => m.character.id);
      assert.ok(page.includes(`data-squad-id="${variant.id}" data-members="${ids.join(' ')}"`));
      for (const id of ids) assert.ok(page.includes(`characters/${id}/index.html?formation=${variant.id}#parties`));
    }
  }
});

test('엔드 콘텐츠 여섯 게임의 화면·검색·회차·보상·참조·편성 ID가 일치한다', () => {
  const search = read('search/index.html');
  const hsr = new Set(require('../site/profiles.json').map(p => p.id));
  assert.deepEqual(new Set(Object.keys(modes)), new Set(games.map(g => g.id)));
  assert.deepEqual(modes.hsr.map(m => m.title), ['혼돈의 기억', '허구 이야기', '종말의 환영', '이상 중재']);
  for (const game of games) {
    const entry = endgameEntry(game);
    const group = modes[game.id], page = read(entry.href);
    assert.ok(search.includes('../' + entry.href));
    assert.ok(read(`games/${game.id}/index.html`).includes('href="endgame/index.html"'));
    assert.equal((page.match(/class="eg-panel"/g) || []).length, group.length);
    assert.ok(!page.includes('href="https://www.hoyolab.com/'));
    for (const m of group) {
      assert.ok(m.sources.length && m.sources.every(s => new URL(s).protocol === 'https:'));
      assert.ok(page.includes(`id="${m.id}"`) && page.includes(m.title));
      for (const c of m.cycles || []) {
        const event = events.find(e => e.id === c.event && e.game === game.id && e.type === 'endgame');
        assert.ok(event, c.event);
        assert.ok(c.sources.length && c.sources.every(s => new URL(s).protocol === 'https:'));
        assert.ok(page.includes(period(event)));
        if (event.endVersion) {
          assert.ok(event.endUnknown && !event.end && event.endDisplay.includes(event.endVersion));
          assert.ok(page.includes(`data-event="${c.event}" data-start="${stamp(event.start)}" data-until-version="${event.endVersion}"`));
        } else {
          assert.ok(page.includes(`data-event="${c.event}" data-start="${stamp(event.start)}" data-end="${stamp(event.end)}"`));
        }
        for (const item of event.rewards.filter(i => i.quantity)) {
          assert.ok(page.includes(item.name + ' ×' + item.quantity.toLocaleString('ko-KR')));
        }
        const compact = compactEvent(event);
        assert.equal(compact.endgameMode, m.id);
        assert.ok(renderDetails(compact, games).includes(`href="${entry.href}?round=${c.event}#${m.id}"`));
        assert.doesNotMatch(renderDetails({ ...compact, endgameMode: '../outside' }, games), /href=/);
        for (const id of [...c.opening || [], ...c.rooms.flatMap(r => r.party || [])]) {
          assert.ok(game.id === 'hsr' ? hsr.has(id) : catalogs.get(game.id).roster.some(p => p.id === id), game.id + ' ' + id);
        }
        for (const room of c.rooms) {
          if (room.party) assert.equal(new Set(room.party).size, game.id === 'wuwa' ? 3 : 4);
          if (room.art) {
            assert.ok(room.art.startsWith(game.id + '-') && art[room.art]?.source, room.art);
            assert.ok(page.includes(art[room.art].path), room.boss);
          }
          if (game.id === 'hsr') assert.equal(art[room.art]?.name, room.boss);
          if (game.id === 'genshin') assert.ok(room.boss.endsWith(art[room.art].name), room.boss);
          if (game.id === 'wuwa' && room.boss !== '매트릭스 미믹') {
            assert.ok(room.boss.startsWith(art[room.art].name.replace('공명의 메아리 · ', '')), room.boss);
          }
        }
      }
    }
  }
  for (const item of Object.values(art)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(item.path)).digest('hex'), item.sha256);
  }
  const zzz = read('games/zzz/endgame/index.html');
  for (const label of ['시유 · 1', '시유 · 2', '시유 · 3', '강습 · 시련 1', '강습 · 시련 2', '강습 · 시련 3', '강습 · 절망']) {
    assert.ok(zzz.includes(label), label + ' 방과 난이도 표시');
  }
  for (const [mode, encounter] of [['trial','da'],['shiyu','sd']]) {
    const links = [...zzz.matchAll(/href="([^"]+\/bosses\/index\.html\?[^"]+#zzz-room-planner)"/g)]
      .map(m=>new URL(m[1].replaceAll('&amp;','&'),'https://example.test/')).filter(u=>u.searchParams.get('mode')===mode);
    assert.ok(links.length > 0, mode+' 회차별 추천 편성 링크');
    for (const {searchParams} of links) {
      const room = searchParams.get('battle');
      assert.ok(room?.startsWith(encounter+'-') && zzz.includes('index.html#'+room+'"'));
      assert.ok(searchParams.get('round')?.includes(room.split('-')[1]));
    }
  }
  assert.ok(zzz.includes('index.html#sd-') && zzz.includes('index.html#da-'));
});

test('회차는 KST 시작 포함 · 종료 제외, 추정일과 시각 미공개를 진행 중으로 단정하지 않는다', () => {
  const edge = stamp('2026-12-14T05:00:00+09:00');
  const older = { start: edge - 10000, end: edge };
  const newer = { start: edge, end: edge + 86400000 };
  assert.equal(roundState(older, edge - 1), '진행 중');
  assert.equal(roundState(older, edge), '종료');
  assert.equal(roundState(newer, edge - 1), '예정');
  assert.equal(roundState(newer, edge), '진행 중');
  assert.equal(roundState({ ...newer, estimated: true }, edge), '예상');
  assert.equal(roundState({ ...newer, imprecise: true }, edge), '시각 미공개');
});

test('일반 2전과 스타라이즈 3전의 잔여 점수, 0라운드, 잘못된 입력', () => {
  assert.match(budget(['40000', ''], 60000, 40000, false).text, /20,000점 필요/);
  assert.match(budget(['19999', ''], 60000, 40000, false).text, /재도전/);
  assert.match(budget(['40000', '40000', '19000'], 99000, 40000, false).text, /목표 점수 충족/);
  assert.match(budget(['3300', '3300'], 6600, 4000, false).text, /목표 점수 충족/);
  assert.match(budget(['4000', '3200', ''], 10200, 4000, false).text, /3,000점 필요/);
  assert.match(budget(['0', ''], 10, 30, true).text, /남은 1전 · 10라운드/);
  assert.match(budget(['12', '0', '1'], 12, 30, true).text, /1라운드 초과/);
  for (const bad of ['-1', '1.5', '2e3', '4001']) assert.deepEqual(budget([bad, ''], 6600, 4000, false).invalid, [true, false]);
});
