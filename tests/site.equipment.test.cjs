const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { equipmentPage, renderEquipmentPage } = require('../site/equipment.cjs');
const { createVisuals } = require('../site/visual.cjs');
const profiles = require('../site/profiles.json');
const docs = require('../site/content.json');
const assets = require('../site/assets-manifest.json');

const prefix = '../../';
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const markup = equipmentPage({ profiles, assets, docs, escape, prefix });
const dataFromMarkup = html => html.match(/<script type="application\/json" data-equipment-data>([\s\S]*?)<\/script>/)[1];
const rawData = dataFromMarkup(markup);
const { items, characters } = JSON.parse(rawData);
const bakker = items.find(item => item.id === 'planar-308');
const eagle = items.find(item => item.id === 'cavern-110');
const dance = items.find(item => item.id === 'cone-21018');
const tribbie = 'hsr-tribbie';

assert.match(markup, /<h1>장비 역검색<\/h1>/);
assert.match(markup, /href="\.\.\/\.\.\/games\/hsr\/index\.html">← 스타레일 자료실/);
assert.equal((markup.match(/data-equipment-item=/g) || []).length, items.length);
assert.match(markup, /aria-label="5성">★★★★★<\/span> 광추 · 선데이 전광/);
assert.match(markup, /aria-label="4성">★★★★<\/span> 광추 · 공용/);
assert.doesNotMatch(markup, /광추 · 선데이 광추/);
assert.deepEqual([...markup.matchAll(/data-equipment-filter="([^"]+)" aria-pressed="false"/g)].map(match => match[1]), ['cone', 'cavern', 'planar']);
const guideIds = new Set(docs.filter(doc => doc.game === 'hsr' && doc.kind === 'character').map(doc => doc.id));
assert.deepEqual(Object.keys(characters).sort(), profiles.filter(profile => guideIds.has(profile.id)).map(profile => profile.id).sort());
assert.equal(new Set(items.map(item => item.id)).size, items.length);
for (const item of items) {
  assert.ok(item.image.startsWith(prefix), item.id);
  assert.ok(existsSync(join(__dirname, '..', item.image.slice(prefix.length))), item.id);
  assert.equal(new Set(item.matches.map(match => match.character)).size, item.matches.length, item.id);
  for (const { character, recommendations } of item.matches) {
    const profile = profiles.find(profile => profile.id === character);
    assert.ok(profile && characters[character], character);
    assert.ok(existsSync(join(__dirname, '..', characters[character].image.slice(prefix.length))), character);
    assert.ok(existsSync(join(__dirname, '..', characters[character].href.slice(prefix.length))), character);
    assert.ok(recommendations.length > 0, item.id);
    for (const recommendation of recommendations) {
      if (item.kind === 'cone') {
        const cone = profile.cones.find(cone => `cone-${cone.id}` === item.id);
        assert.equal(recommendation.name, cone.short);
        assert.equal(recommendation.suffix, `?cone=${cone.id}#cones`);
        assert.doesNotMatch(recommendation.detail, /\d성|\d중첩/, 'use the normalized guide labels');
        continue;
      }
      const build = profile.targetBuilds
        ? profile.targetBuilds.find(build => recommendation.suffix === `?build=${build.id}#relics`)
        : profile.relicBuilds.find(build => recommendation.suffix === `?relic=${build.id}#relics`);
      assert.ok(build && recommendation.name === build.name, `${character} ${item.id}`);
      const relic = profile.targetBuilds ? build.relicBuild || profile.relicBuilds.find(relic => relic.id === build.relicBuildId) : build;
      if (item.kind === 'planar') {
        assert.equal(item.id, `planar-${relic.planarSet}`);
        assert.equal(recommendation.detail, '2세트');
      } else {
        assert.ok(relic.cavernSets.some(set => item.id === `cavern-${set.id}` && recommendation.detail === `${set.pieces}세트`));
      }
    }
  }
}

assert.deepEqual(bakker.matches.find(match => match.character === tribbie).recommendations, [
  { name: '매·바커공 · 필살기 1회', detail: '2세트', suffix: '?build=eagle-one-ult#relics' },
]);
assert.deepEqual(bakker.matches.find(match => match.character === 'hsr-robin-summeretto').recommendations, [
  { name: '기억·환락 · 대체 광추', detail: '2세트', suffix: '?build=fast-vonwacq#relics' },
], 'only the verified Vonwacq setup links to the new replacement cone option');
const unusedSet = profiles.find(profile => profile.targetBuilds && profile.relicBuilds.some(relic =>
  !profile.targetBuilds.some(build => (build.relicBuild || profile.relicBuilds.find(row => row.id === build.relicBuildId))?.planarSet === relic.planarSet)));
assert.ok(unusedSet);
for (const relic of unusedSet.relicBuilds) {
  if (unusedSet.targetBuilds.some(build => (build.relicBuild || unusedSet.relicBuilds.find(row => row.id === build.relicBuildId))?.planarSet === relic.planarSet)) continue;
  assert.ok(!items.find(item => item.id === 'planar-' + relic.planarSet)?.matches.some(match => match.character === unusedSet.id),
    'unexposed original relic sets never appear');
}
assert.deepEqual(eagle.matches.find(match => match.character === tribbie).recommendations.map(row => row.suffix), [
  '?build=eagle-two-ults#relics', '?build=eagle-one-ult#relics',
]);
assert.match(dance.matches.find(match => match.character === tribbie).recommendations[0].name, /행동/);
assert.equal(dance.matches.find(match => match.character === tribbie).recommendations[0].detail, '5재');
const signature = items.find(item => item.id === 'cone-23034');
assert.equal(signature.matches.find(match => match.character === 'hsr-sunday').recommendations[0].detail, '(전광) 선데이 광추');
assert.equal(signature.matches.find(match => match.character === 'hsr-bronya').recommendations[0].detail, '(대체) 선데이 광추');

const tribbieProfile = profiles.find(profile => profile.id === tribbie);
const tribbieDoc = docs.find(doc => doc.id === tribbie);
const tribbieGuide = createVisuals({ profiles, assets, docs, escape }).characterDetail(tribbieDoc, prefix);
assert.match(tribbieGuide, /id="cones" data-choice-group data-cone-group/);
assert.match(tribbieGuide, /data-choice="cone-1" data-cone-id="21018" aria-controls="cone-1"/);
const legacyProfile = { ...tribbieProfile, targetStats: tribbieProfile.targetBuilds[0].targetStats, targetBuilds: undefined };
const noProfile = { ...tribbieDoc, id: 'hsr-unreleased-test' };
const noDoc = { ...tribbieProfile, id: 'hsr-no-guide-test' };
const fixture = { profiles: [legacyProfile, noDoc], docs: [tribbieDoc, noProfile], assets, escape, prefix };
const legacyIndex = JSON.parse(dataFromMarkup(equipmentPage(fixture)));
assert.deepEqual(Object.keys(legacyIndex.characters), [tribbie], 'exclude unreleased characters with no profile and profiles without a published guide');
const legacyPlanar = legacyIndex.items.find(item => item.id === 'planar-317');
assert.deepEqual(legacyPlanar.matches, [{ character: tribbie, recommendations: [
  { name: '빠른 팀 행동 지원', detail: '2세트', suffix: '?relic=action#relics' },
] }]);
assert.equal(legacyIndex.items.some(item => item.id === 'planar-308'), false, 'legacy guides expose their own relic builds');
const legacyGuide = createVisuals(fixture).characterDetail(tribbieDoc, prefix);
assert.match(legacyGuide, /id="relics" data-choice-group data-relic-group/);
assert.match(legacyGuide, /data-choice="relic-1" data-relic-id="action" aria-controls="relic-1"/);

function control(dataset = {}) {
  const attrs = {};
  const events = {};
  return {
    dataset, events, children: [], value: '', hidden: false, textContent: '',
    setAttribute(name, value) { attrs[name] = value; },
    getAttribute(name) { return attrs[name]; },
    addEventListener(name, callback) { events[name] = callback; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    focus() { focused = this; },
  };
}

let focused;
{
  const sample = {
    categories: { weapon: '무기' },
    characters: {
      live: { id: 'live', name: '출시 인물', image: 'live.webp', href: 'live.html' },
      future: { id: 'future', name: '예고 인물', image: 'future.webp', href: 'future.html', status: '1.1 미출시' },
    },
    items: [['shared', 'live', 'future'], ['preview', 'future'], ['unassigned']].map(([id, ...people]) => ({
      id, name: id, kind: 'weapon', image: 'weapon.webp',
      matches: people.map(character => ({ character, recommendations: [{ name: '전용', suffix: '#weapons' }] })),
    })),
  };
  const page = renderEquipmentPage({ data: sample, escape, description: '', gameLabel: '', gameHref: '' });
  assert.match(page, /data-equipment-recommended> 출시 캐릭터 추천만/);
  assert.equal((page.match(/class="effect-tag">미출시 정보만/g) || []).length, 1);
  assert.equal((page.match(/class="effect-tag">효과만 확인/g) || []).length, 1);
  const ui = Object.fromEntries(['data', 'query', 'query-label', 'recommended', 'by-character', 'results-title',
    'matches', 'reset', 'return', 'options', 'result-count', 'count', 'empty', 'search', 'upcoming'].map(id => [id, control()]));
  const upcomingList = control();
  ui.upcoming.querySelector = selector => selector === 'ul' ? upcomingList : control();
  ui.data.textContent = dataFromMarkup(page);
  const options = sample.items.map(item => ({ ...control({ equipmentItem: item.id }), parentElement: control() }));
  const picker = {
    querySelector: selector => ui[selector.slice('[data-equipment-'.length, -1)],
    querySelectorAll: selector => selector === '[data-equipment-item]' ? options : [],
  };
  runInNewContext(readFileSync(join(__dirname, '..', 'site/equipment.js'), 'utf8'), {
    document: { querySelector: () => picker, createElement: () => control() },
    window: { matchMedia: () => ({ matches: false }) },
  });
  const toggle = (key, checked) => { ui[key].checked = checked; ui[key].events.change(); };
  options[0].events.click({ detail: 0 });
  assert.equal(upcomingList.children.length, 1);
  toggle('recommended', true);
  assert.deepEqual(options.map(o => o.parentElement.hidden), [false, true, true]);
  assert.equal(ui.matches.children.length, 1);
  assert.equal(ui.upcoming.hidden, true, 'a selected shared weapon immediately drops the preview row');
  ui.query.value = '예고';
  toggle('by-character', true);
  assert.ok(options.every(o => o.parentElement.hidden), 'one recipient must match the name and the release filter');
  assert.equal(ui.matches.children.length, 0);
  toggle('recommended', false);
  assert.deepEqual(options.map(o => o.parentElement.hidden), [false, false, true]);
  options[1].events.click({ detail: 0 });
  assert.equal(ui.upcoming.open, true);
  assert.equal(upcomingList.children[0].dataset.equipmentCharacter, 'future');
}

const controls = Object.fromEntries(['data', 'query', 'query-label', 'by-character', 'results-title', 'matches', 'reset', 'return', 'options', 'result-count', 'count', 'empty', 'search']
  .map(id => [id, control()]));
const buttons = new Map(items.map(item => {
  const button = control({ equipmentItem: item.id });
  button.parentElement = control();
  return [item.id, button];
}));
const filters = Object.fromEntries(['cone', 'cavern', 'planar'].map(id => [id, control({ equipmentFilter: id })]));
controls.data.textContent = rawData;
const root = {
  querySelector(selector) { return controls[selector.slice('[data-equipment-'.length, -1)]; },
  querySelectorAll(selector) { return selector === '[data-equipment-item]' ? [...buttons.values()] : Object.values(filters); },
};
runInNewContext(readFileSync(join(__dirname, '..', 'site/equipment.js'), 'utf8'), {
  document: { querySelector: () => root, createElement: () => control() },
  window: { matchMedia: () => ({ matches: false }) },
});
const search = text => { controls.query.value = text; controls.query.events.input(); };
const visible = () => [...buttons].filter(([, button]) => !button.parentElement.hidden).map(([id]) => id);

search('ㅅㄷㅇ');
assert.ok(visible().includes(items.find(item => item.owner === '선데이').id));
controls['by-character'].checked = true;
controls['by-character'].events.change();
search('트리비');
assert.deepEqual(visible(), items.filter(item => item.matches.some(row => row.character === tribbie)).map(item => item.id));
buttons.get('planar-308').events.click({ detail: 0 });
assert.deepEqual(controls.matches.children.map(card => card.dataset.equipmentCharacter), [tribbie]);
controls.reset.events.click();
assert.equal(controls['by-character'].checked, false);

search('  바커 공  ');
assert.deepEqual(visible(), ['planar-308']);
controls.search.events.submit({ preventDefault() {} });
assert.equal(controls['results-title'].textContent, bakker.name);
assert.equal(focused, controls['results-title'], 'submitting a unique result moves keyboard focus to its recommendations');
assert.equal(controls.matches.children.length, bakker.matches.length);
const tribbieCard = controls.matches.children.find(card => card.dataset.equipmentCharacter === tribbie);
const tribbieRelic = `${prefix}guides/hsr-tribbie/index.html?build=eagle-one-ult#relics`;
assert.equal(tribbieCard.children[0].children[0].href, tribbieRelic, 'portrait links to the first matching build');
assert.equal(tribbieCard.children[1].children[0].children[0].href, tribbieRelic);
const parts = tribbieCard.children[2];
assert.equal(parts.className, 'gear-parts');
const names = parts.children[1].children.map(part => part.children.at(-1).textContent);
assert.ok(names.includes(eagle.name) && names.includes(bakker.name), 'only partners sharing the guide suffix are included');
assert.ok(names.includes('신발') && names.includes('매듭'));
controls.return.events.click();
assert.equal(focused, buttons.get('planar-308'));

filters.cone.events.click();
assert.equal(controls.empty.hidden, false, 'mismatched filter shows an empty state');
assert.equal(controls.matches.children.length, 0, 'the previous selected gear is cleared');
filters.cone.events.click();
assert.equal(filters.cone.getAttribute('aria-pressed'), 'false', 'pressing the active filter removes the category restriction');
assert.deepEqual(visible(), ['planar-308'], 'removing a filter preserves the search term');
controls.reset.events.click();
assert.equal(focused, controls.query);
assert.ok(Object.values(filters).every(button => button.getAttribute('aria-pressed') === 'false'));
assert.equal(visible().length, items.length);

filters.cone.events.click();
search('ＤＤＤ');
assert.deepEqual(visible(), ['cone-21018']);
buttons.get('cone-21018').events.click({ detail: 0 });
assert.equal(controls['results-title'].textContent, dance.name);
assert.equal(controls.matches.children.length, dance.matches.length);
const tribbieConeCard = controls.matches.children.find(card => card.dataset.equipmentCharacter === tribbie);
const tribbieCone = `${prefix}guides/hsr-tribbie/index.html?cone=21018#cones`;
assert.equal(tribbieConeCard.children[0].children[0].href, tribbieCone, 'portrait links to the matching cone');
assert.equal(tribbieConeCard.children[1].children[0].children[0].href, tribbieCone);

const coneButtons = tribbieProfile.cones.map((cone, index) => control({ choice: `cone-${index}`, coneId: cone.id }));
const conePanels = coneButtons.map(button => ({ id: button.dataset.choice }));
const coneGroup = {
  dataset: { coneGroup: '' },
  querySelectorAll: selector => selector === '[data-choice]' ? coneButtons : conePanels,
};
const buildButtons = ['slow-poet', 'eagle-one-ult'].map(buildChoice => control({ buildChoice }));
const buildPanels = buildButtons.map(button => ({ dataset: { buildPanel: button.dataset.buildChoice } }));
const guideScript = readFileSync(join(__dirname, '..', 'site/app.js'), 'utf8');
function runGuide(url, groups, buttons = [], panels = []) {
  const events = {};
  const location = new URL(url);
  runInNewContext(guideScript, {
    URLSearchParams, location,
    history: { replaceState(_state, _title, value) { location.href = new URL(value, location).href; } },
    window: { addEventListener(event, callback) { (events[event] ||= []).push(callback); } },
    document: {
      querySelector() { return null; },
      querySelectorAll(selector) {
        if (selector === '[data-choice-group]') return groups;
        if (selector === '[data-build-choice]') return buttons;
        if (selector === '[data-build-panel]') return panels;
        return [];
      },
    },
  });
  return { events, location };
}
const guideUrl = 'file:///archive/guides/hsr-tribbie/index.html';
const { events: guideEvents, location } = runGuide(`${guideUrl}?cone=21018&build=eagle-one-ult&source=gear#cones`, [coneGroup], buildButtons, buildPanels);
assert.equal(conePanels[1].hidden, false, 'the specified non-first cone is visible');
assert.equal(conePanels[0].hidden, true);
assert.equal(buildPanels[1].hidden, false, 'a build query remains independently active');
coneButtons[2].events.click();
assert.equal(conePanels[2].hidden, false);
assert.equal(location.searchParams.get('cone'), coneButtons[2].dataset.coneId);
assert.equal(location.searchParams.get('build'), 'eagle-one-ult');
assert.equal(location.searchParams.get('source'), 'gear');
assert.equal(location.hash, '#cones');
location.hash = '#build-slow-poet-stat-speed';
for (const callback of guideEvents.hashchange) callback();
assert.equal(buildPanels[0].hidden, false, 'stat footnote selection remains independent');
assert.equal(conePanels[2].hidden, false);
buildButtons[1].events.click();
assert.equal(location.searchParams.get('cone'), coneButtons[2].dataset.coneId);
location.searchParams.set('cone', 'unrecognized-id');
for (const callback of guideEvents.popstate) callback();
assert.equal(conePanels[0].hidden, false, 'unknown cone IDs fall back to the first pick');
assert.equal(buildPanels[1].hidden, false);

const relicButtons = legacyProfile.relicBuilds.map((relic, index) => control({ choice: `relic-${index}`, relicId: relic.id }));
const relicPanels = relicButtons.map(button => ({ id: button.dataset.choice }));
const relicGroup = {
  dataset: { relicGroup: '' },
  querySelectorAll: selector => selector === '[data-choice]' ? relicButtons : relicPanels,
};
const { location: legacyLocation, events: legacyEvents } = runGuide(`${guideUrl}?relic=action#relics`, [relicGroup]);
assert.equal(relicPanels[1].hidden, false, 'legacy deep links open the matching relic build');
relicButtons[0].events.click();
assert.equal(relicPanels[0].hidden, false);
assert.equal(legacyLocation.searchParams.get('relic'), 'slow');
legacyLocation.searchParams.set('relic', 'unknown-id');
for (const callback of legacyEvents.popstate) callback();
assert.equal(relicPanels[0].hidden, false, 'unknown relic IDs keep the default build');
console.log(`PASS equipment: ${items.length} local assets, displayed builds, aliases, three optional filters, empty recovery, keyboard selection, and modern/legacy guide links`);
