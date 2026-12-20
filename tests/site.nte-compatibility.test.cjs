const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const source = require('../site/game-catalogs/nte.json');
const { registeredEquipmentIndex } = require('../site/registered-equipment.cjs');
const script = readFileSync(require.resolve('../site/nte-compatibility.js'), 'utf8');
const roster = source.characters.map(row => ({
  weapons: [], builds: [], equipmentGroups: [], ...row,
  classification: { path: source.facets.path.values.find(option => option.id === row.path) },
}));
const index = (characters = roster, unassignedWeapons = []) =>
  registeredEquipmentIndex('nte', { roster: characters, unassignedWeapons }, '../../');
const data = index();
const arcs = data.items.filter(item => item.kind === 'weapon');
const find = (item, id) => item.items.find(option => option.id === 'weapon-arc-' + id);

test('실제 추천 순서와 같은 아크 유형의 추가 후보를 분리한다', () => {
  const released = roster.filter(row => row.releaseStatus === 'released');
  assert.ok(arcs.length >= 39);
  for (const arc of arcs) {
    const matching = released.filter(row => row.weapons.some(weapon => arc.id === 'weapon-' + weapon.id));
    const recommended = arc.matches.map(row => row.character);
    assert.deepEqual(new Set(recommended), new Set(matching.map(row => row.id)));
    const type = matching[0].path;
    assert.ok(matching.every(row => row.path === type));
    const others = released.filter(row => row.path === type && !recommended.includes(row.id));
    assert.deepEqual(new Set(arc.compatible), new Set(others.map(row => row.id)));
    assert.equal(arc.compatible.length, others.length);
  }
  const plasma = find(data, 53);
  assert.deepEqual(plasma.matches.map(row => row.character), ['exe']);
  assert.ok(plasma.compatible.includes('nanally'));
  assert.ok(!plasma.compatible.includes('hotori'));
  assert.ok(find(data, 26).compatible.includes('hotori'));
  assert.ok(find(data, 1).compatible.includes('lacrimosa') || find(data, 1).matches.some(row => row.character === 'lacrimosa'));
  assert.ok(data.items.filter(item => item.kind === 'cartridge').every(item => !('compatible' in item)));
});

test('미확인 유형·미출시·누락된 세팅은 숨기고 추천 없는 아크도 호환을 순위로 바꾸지 않는다', () => {
  const changed = structuredClone(roster);
  const actor = id => changed.find(row => row.id === id);
  actor('nanally').releaseStatus = 'upcoming';
  actor('linko').classification.path = { id: 'solid', label: '플라스마' };
  actor('aurelia').builds[0].slots = actor('aurelia').builds[0].slots.filter(slot => slot.id !== 'modules');
  actor('hathor').builds[0].targetStats = [{ breakpoint: '치명 확률', sources: [{ url: 'https://example.com' }] }];
  actor('exe').builds[0].slots.reverse();
  const unassigned = { ...actor('exe').weapons[0], id: 'unassigned', weaponClass: '플라스마' };
  const result = index(changed, [unassigned]);
  assert.deepEqual(find(result, 53).compatible, ['aurelia', 'hathor']);
  assert.deepEqual(result.characters.aurelia.consoleBuilds, []);
  assert.equal(result.characters.hathor.consoleBuilds[0].stats, false);
  assert.equal(result.characters.exe.consoleBuilds[0].cartridge, '디아볼로스');
  const extra = result.items.find(item => item.id === 'weapon-unassigned');
  assert.deepEqual(extra.matches, []);
  assert.deepEqual(new Set(extra.compatible), new Set(['exe', 'aurelia', 'hathor']));
  actor('exe').weapons[0].kind = '고체 아크';
  assert.equal(find(index(changed), 53).compatible, undefined);
});

// Run the page enhancement in an isolated DOM model. Only the shared renderer
// owns recommendation cards, which are replaced on selection and history changes.
function mount(initial) {
  const element = tag => ({
    tag, dataset: {}, children: [],
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(key, value) { this[key] = value; },
  });
  let section, listener;
  const list = element('ul');
  list.after = node => { section = node; };
  list.querySelectorAll = () => list.children;
  function select(item) {
    list.replaceChildren(...(item?.matches ?? []).map(({ character }) => {
      const card = element('li');
      card.dataset.equipmentCharacter = character;
      return card;
    }));
    listener?.({ detail: item?.id });
  }
  select(initial);
  const root = {
    querySelector: selector => selector === '[data-equipment-data]' ? { textContent: JSON.stringify(data) }
      : selector === '[data-equipment-matches]' ? list : { dataset: { equipmentItem: initial?.id } },
    addEventListener(event, fn) { assert.equal(event, 'equipment-selected'); listener = fn; },
  };
  runInNewContext(script, { document: { querySelector: () => root, createElement: element } });
  return { section, list, select };
}

test('세팅마다 모듈·스탯의 주소와 복귀 키를 구분하고 카트리지·초기화 때 호환 목록을 제거한다', () => {
  const { section, list, select } = mount(find(data, 53));
  assert.ok(!section.hidden);
  assert.equal(section.children[1].children.length, find(data, 53).compatible.length);
  const links = el => el.tag === 'a' ? [el] : el.children.flatMap(links);
  for (const item of arcs) {
    select(item);
    const paths = [...links(section), ...links(list)];
    assert.equal(new Set(paths.map(link => link.dataset.equipmentLink)).size, paths.length);
    assert.ok(paths.every(link => link.dataset.equipmentLink.startsWith(item.id + ':') && !link.href.includes('weapon=')));
    for (const id of [...item.compatible, ...item.matches.map(row => row.character)]) {
      const person = roster.find(row => row.id === id);
      for (const build of person.builds) {
        for (const anchor of ['equipment', 'targets']) {
          const href = data.characters[id].href + '?build=' + build.id + '#' + anchor;
          assert.ok(paths.some(link => link.href === href), href);
        }
      }
    }
  }
  select(data.items.find(row => row.kind === 'cartridge'));
  assert.ok(section.hidden);
  assert.equal(links(section).length + links(list).length, 0);
  select();
  assert.ok(section.hidden);
  assert.equal(section.children.length, 0);
});
