const test = require('node:test');
const assert = require('node:assert/strict');
const { games } = require('../site/build.cjs');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');
const { registeredEquipmentIndex } = require('../site/registered-equipment.cjs');
const { arcOptions } = require('../site/equipment.js');
const { guides } = require('../site/genshin-energy.cjs');
const { energyOptions, triggerState, catalystChanges, catalystDetail } = require('../site/verified-guides.js');
const { equipment, catalysts } = require('../site/verified-silver.json');
const rotations = require('../site/verified-rotations.json');
const catalogs = loadRegisteredCatalogs(require('node:path').resolve(__dirname, '..'), games);
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const render = (game, id) => catalogs.get(game).profiles.find(p => p.path.endsWith('/' + id + '/index.html'))
  .render({ prefix: '../../../../', escape });

test('파티 목록의 운용 링크는 실제 운용표가 있는 편성과 정확히 일치한다', () => {
  for (const game of ['genshin', 'wuwa', 'nte', 'silverpalace']) {
    const hub = catalogs.get(game).hub({ prefix: '../../', escape, guideCards: [] });
    const links = [...hub.matchAll(/data-squad-flow href="[^"]+\/characters\/([^/]+)\/index\.html\?formation=([^#"]+)#operations"/g)];
    assert.deepEqual(links.map(([, , team]) => team).sort(), Object.keys(rotations[game]).sort());
    for (const [, member, team] of links) {
      const profile = render(game, member);
      assert.ok(profile.includes('id="operations"'));
      assert.ok(profile.includes('data-verified-flows="' + team + '"'), team);
    }
  }
});

test('젠레스 디스크의 4~6번 주옵션은 같은 세팅의 4·2세트 조합과 일치한다', () => {
  const { loadAgentProfiles } = require('../site/zzz-agent-profile-data.cjs');
  const { zzzEquipmentIndex } = require('../site/zzz-equipment.cjs');
  const roster = require('../site/zzz-agents.json');
  const catalogAssets = require('../site/zzz-catalog-assets.json');
  const agentProfiles = loadAgentProfiles({ roster, catalogAssets, docs: require('../site/content.json') });
  const { items, characters } = zzzEquipmentIndex({ roster, catalogAssets, agentProfiles, prefix: '../../' });
  for (const [id, person] of Object.entries(characters)) {
    for (const build of agentProfiles.get(id).discBuilds) {
      const suffix = '?disc=' + build.id + '#drive-discs';
      assert.deepEqual(person.buildSlots[suffix], build.slots.slice(3).map(row => [row.slot + '번', row.mainStat, '../../' + row.image]));
      const pairs = items.filter(item => item.kind === 'disc' && item.matches.some(m => m.character === id &&
        m.recommendations.some(option => option.suffix === suffix)));
      assert.deepEqual(pairs.map(i => i.id).sort(), build.setItems.map(set => 'disc-' + set.id).sort());
    }
  }
});

test('전용 무기 주인은 대체로 추천받은 캐릭터와 구분하고 장착 가능 목록은 무기 종류로만 판단한다', () => {
  for (const [game, owner, count] of [['genshin', '야란', 64], ['wuwa', '금희', 41]]) {
    const { items, characters } = registeredEquipmentIndex(game, catalogs.get(game));
    const weapons = items.filter(item => item.kind === 'weapon');
    assert.ok(weapons.filter(w => w.owner).length >= count);
    assert.ok(weapons.some(w => w.owner === owner && w.matches.some(m => characters[m.character].name === owner)));
    assert.ok(weapons.some(w => w.owner && w.matches.some(m => characters[m.character].name !== w.owner)));
    assert.ok(weapons.some(w => !w.owner));
    for (const w of weapons) for (const { character, recommendations } of w.matches) {
      assert.ok(w.weaponType);
      assert.equal(w.weaponType, characters[character].weaponType);
      assert.notEqual(recommendations[0].name, w.name);
      if (w.owner) assert.ok(recommendations[0].detail.startsWith(characters[character].name === w.owner ? '전용' : '대체'));
    }
    for (const item of items.filter(i => i.kind === 'set')) for (const match of item.matches) {
      for (const { suffix } of match.recommendations) {
        const slots = characters[match.character].buildSlots[suffix];
        assert.equal(slots.length, 5);
        assert.ok(slots.every(([name, stat, image]) => name && stat && image));
      }
    }
  }
});

test('실팰 예고 명단은 도감과 같은 버전으로 실전 추천과 분리한다', () => {
  const { characters } = registeredEquipmentIndex('silverpalace', catalogs.get('silverpalace'));
  for (const profile of Object.values(characters)) {
    const person = catalogs.get('silverpalace').roster.find(p => p.id === profile.id);
    assert.equal(profile.status, person.releaseStatus === 'upcoming' ? person.releaseVersion + ' 미출시' : undefined);
  }
});

test('아크 이동에는 장착만 가능한 후보와 원래 아크, 다른 사람의 대체안이 섞이지 않는다', () => {
  const { characters, items } = registeredEquipmentIndex('nte', catalogs.get('nte'));
  const arc = items.find(i => i.id === 'weapon-arc-11');
  const rows = arcOptions(items, characters, arc);
  assert.ok(rows.length >= 2);
  assert.ok(rows.find(row => row.character === 'exe').choices.some(choice => choice.name === '점선 너머'));
  assert.ok(!rows.find(row => row.character === 'nanally').choices.some(choice => choice.name === '점선 너머'));
  for (const row of rows) {
    assert.ok(!arc.compatible.includes(row.character));
    assert.notEqual(row.reason, arc.name);
    for (const choice of row.choices) {
      assert.notEqual(choice.id, arc.id);
      const source = items.find(item => item.id === choice.id).matches.find(match => match.character === row.character);
      assert.equal(choice.reason, source.recommendations[0].name);
    }
  }
  assert.deepEqual(arcOptions(items, characters, { ...arc, matches: arc.matches.slice(0, 1) }), []);
});

test('원신 돌파는 여섯 효과·자료가 있는 캐릭터에만 표시하고 목표값은 세팅별로 구분한다', () => {
  const roster = catalogs.get('genshin').roster;
  const withStages = roster.filter(c => c.upgrades.length);
  assert.deepEqual(roster.filter(c => !c.upgrades.length).map(c => c.id), ['aloy']);
  assert.ok(withStages.length >= 130);
  for (const person of withStages) {
    assert.deepEqual(person.upgrades.map(s => s.id), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    assert.ok(person.upgrades.every(s => s.sources.length && s.name && s.summary));
    assert.ok(person.upgrades.some(s => s.detail), person.name);
    assert.ok(person.upgrades.every(s => !s.recommended || s.detail), person.name);
  }
  const hunt = roster.find(p => p.name === '호두').builds.find(b => b.id === 'marechausseehunter');
  assert.equal(hunt.targetStats.find(s => s.name === '치명타 확률').recommended, '최대 64%');
  const resonators = catalogs.get('wuwa').roster;
  const pair = id => resonators.find(c => c.id === id).builds.find(build => build.id.endsWith('-44111'));
  assert.equal(pair('qingxiao').targetStats.find(s => s.name === '공명 효율').recommended, '110~120%');
  assert.equal(pair('jinhsi').targetStats.length, 0);
  assert.match(pair('jinhsi').targetStatsNote, /3체인/);
});

test('조건별 원충은 확인된 팀·무기 조합만 보여 주며 세트 제한을 지킨다', () => {
  for (const [id, guide] of Object.entries(guides)) {
    const html = render('genshin', id);
    assert.equal(html.match(/data-energy-team=/g).length, guide.rows.length);
    assert.ok(guide.rows.every(([, , action, value]) => action && /\d%$/.test(value)));
    assert.ok(guide.source.startsWith('https://') && guide.assumptions);
  }
  const rows = guides.yelan.rows.map(([energyTeam, energyWeapon]) => ({ energyTeam, energyWeapon }));
  const selected = energyOptions(rows, '물 동료 1명', '기타 무기');
  const relevant = guides.yelan.rows.filter(([team, weapon]) => team === selected.party && weapon === selected.current);
  assert.deepEqual(relevant.map(row => row[3]), ['220~230%', '135~180%']);
  const newOptions = energyOptions(rows, '물 동료 0명', '없는 무기');
  assert.ok(newOptions.weapons.includes(newOptions.current));
  const citlali = render('genshin', 'citlali');
  assert.ok(citlali.indexOf('data-energy-guide') > citlali.indexOf('id="build-target-scrolloftheheroofcindercity"'));
  assert.ok(citlali.indexOf('data-energy-guide') < citlali.indexOf('id="build-target-tenacityofthemillelith"'));
});

test('실팰 세트 수치의 초과·이상 경계를 구분하고 촉매제 연동은 본인과 파티를 나눠 비교한다', () => {
  for (const set of Object.values(equipment.sets).filter(set => set.condition)) {
    assert.ok(set.source && set.conditionalEffect);
    const { threshold, strict, state } = triggerState(set.condition, '');
    assert.equal(state, 'empty');
    assert.equal(triggerState(set.condition, '-1').state, 'invalid');
    assert.equal(triggerState(set.condition, String(threshold)).state, strict ? 'short' : 'met');
    assert.equal(triggerState(set.condition, String(threshold + 0.01)).state, 'met');
    assert.equal(triggerState(set.condition, String(threshold - 0.1)).gap, 0.1);
  }
  const linked = [['gem-08', 'gem-09'], ['gem-10']];
  const moved = [['gem-09'], ['gem-10', 'gem-08']];
  const result = catalystChanges(linked, moved, catalysts);
  assert.deepEqual(result.added, [{ id: 'gem-08', member: 1 }]);
  assert.deepEqual(result.removed, [{ id: 'gem-08', member: 0 }, { id: 'gem-09', member: 0 }]);
  assert.deepEqual(catalystChanges(linked, linked, catalysts), { added: [], removed: [] });
  assert.equal(catalystChanges(linked, [['gem-08', 'gem-09'], ['gem-10', 'gem-08']], catalysts).removed.length, 3);
  const rex = catalogs.get('silverpalace').roster.find(c => c.name === '렉스');
  const items = Object.fromEntries(rex.equipmentGroups.find(g => g.id === 'catalyst').items.map(item => [item.id, item]));
  assert.match(catalystDetail('gem-16', ['gem-16', 'gem-14'], { ...catalysts, items }), /전도 8중첩/);
  assert.match(catalystDetail('gem-16', ['gem-16'], { ...catalysts, items }), /전도 16중첩/);
});
