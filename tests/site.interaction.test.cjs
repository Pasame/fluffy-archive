const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const repo = require('node:path').resolve(__dirname, '..');
const script = readFileSync(join(repo, 'site/app.js'), 'utf8');
const { dates } = require(join(repo, 'site/hsr-release-order.json'));
const { characters } = require(join(repo, 'site/hsr-roster.json'));

assert.deepEqual(Object.keys(dates).sort(), characters.map(character => character.id).sort());
for (const date of Object.values(dates)) {
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(date).toISOString().slice(0, 10), date);
}
assert.deepEqual(['8002', '8004', '8006', '8008', '8010'].map(id => dates[id]), [
  '2023-04-26', '2023-04-26', '2024-05-08', '2025-01-15', '2026-04-22',
]);

function control(dataset = {}) {
  const attributes = {};
  const events = {};
  return {
    dataset, attributes, events, value: '',
    setAttribute(name, value) { attributes[name] = value; },
    getAttribute(name) { return attributes[name] ?? null; },
    removeAttribute(name) { delete attributes[name]; },
    closest() { return null; },
    querySelector() { return null; },
    addEventListener(name, callback) { events[name] = callback; },
    focus() { this.focused = true; },
  };
}

function runPage({ query, hash = '', catalog = null, searchCatalog = null, groups = [], buildButtons = [], buildPanels = [], statNotes = [], previews = [] }) {
  const location = { pathname: '/example/index.html', search: query, hash };
  const events = {};
  let currentUrl;
  runInNewContext(script, {
    URLSearchParams,
    location,
    history: {
      replaceState(_state, _title, value) {
        currentUrl = new URL(value, 'https://example.com');
        location.search = currentUrl.search;
        location.hash = currentUrl.hash;
      },
    },
    window: { addEventListener(name, callback) { events[name] = callback; } },
    document: {
      addEventListener() {},
      createElement() { return { children: [], append(...children) { this.children.push(...children); } }; },
      querySelector(selector) {
        if (selector === '[data-game-catalog]') return catalog;
        if (selector === '[data-catalog]') return searchCatalog;
        return null;
      },
      querySelectorAll(selector) {
        if (selector === '[data-choice-group]') return groups;
        if (selector === '[data-build-choice]') return buildButtons;
        if (selector === '[data-build-panel]') return buildPanels;
        if (selector === '[data-stat-note]') return statNotes;
        if (selector === '[data-party-preview]') return previews;
        return [];
      },
    },
  });
  return {
    url: () => currentUrl,
    navigate(search) {
      location.search = search;
      location.hash = '';
      events.popstate();
    },
    followHash(hash) {
      location.hash = hash;
      events.hashchange();
    },
  };
}

const fixtures = [
  ['1511', '에이언즈★아하', 'quantum', 'elation'],
  ['1503', '펄', 'ice', 'elation'],
  ['1508', '토오사카 린', 'quantum', 'erudition'],
  ['1222', '영사', 'fire', 'abundance'],
  ['1301', '갤러거', 'fire', 'abundance'],
  ['1202', '정운', 'lightning', 'harmony'],
  ['1003', '히메코', 'fire', 'erudition'],
];
const tiles = fixtures.map(([id, name, element, path]) => (
  control({name, search: name, element, path, rarity: String(characters.find(character => character.id === id).rarity), releaseDate: dates[id]})
));
const sort = control();
const search = control();
const clear = control();
const resultCount = {};
const empty = {};
const fire = control({ characterElement: 'fire' });
const abundance = control({ characterPath: 'abundance' });
let order = tiles;
const fields = {
  '[data-character-grid]': { append(...sorted) { order = sorted; } },
  '[data-character-sort]': sort,
  '[data-character-query]': search,
  '[data-character-clear]': clear,
  '[data-character-count]': resultCount,
  '[data-character-empty]': empty,
};
const fieldLists = {
  '[data-character]': tiles,
  '[data-character-element]': [fire],
  '[data-character-path]': [abundance],
};
const catalog = {
  dataset: { defaultKind: 'character' },
  querySelector(selector) { return fields[selector]; },
  querySelectorAll(selector) { return fieldLists[selector] || []; },
};
const page = runPage({catalog, query: '?sort=release-asc&element=fire&path=abundance'});
const visibleNames = () => order.filter(tile => !tile.hidden).map(tile => tile.dataset.name);
const selectSort = value => {
  sort.value = value;
  sort.events.change();
};
assert.equal(sort.value, 'release-asc');
assert.deepEqual(visibleNames(), ['갤러거', '영사']);
selectSort('name-desc');
assert.deepEqual(visibleNames(), ['영사', '갤러거']);
assert.equal(page.url().searchParams.get('sort'), 'name-desc');
assert.equal(page.url().searchParams.get('element'), 'fire');
assert.equal(page.url().searchParams.get('path'), 'abundance');
search.value = '갤';
search.events.input();
assert.deepEqual(visibleNames(), ['갤러거']);
assert.equal(resultCount.textContent, '1명');
assert.equal(page.url().searchParams.get('q'), '갤');
search.value = '정운';
search.events.input();
assert.deepEqual(visibleNames(), []);
assert.equal(empty.hidden, false);
clear.events.click();
assert.equal(search.focused, true);
assert.equal(sort.value, 'name-desc');
assert.deepEqual(visibleNames(), ['히메코', '펄', '토오사카 린', '정운', '영사', '에이언즈★아하', '갤러거']);
selectSort('name-asc');
assert.deepEqual(visibleNames(), ['갤러거', '에이언즈★아하', '영사', '정운', '토오사카 린', '펄', '히메코']);
page.navigate('?sort=release-asc');
assert.deepEqual(visibleNames(), ['정운', '히메코', '갤러거', '영사', '토오사카 린', '펄', '에이언즈★아하']);
page.navigate('?sort=invalid');
assert.equal(sort.value, 'release-desc');
assert.deepEqual(visibleNames(), fixtures.map(([, name]) => name));

function choiceGroup(ids, dataset = {}) {
  const buttons = ids.map(choice => control({ choice }));
  const panels = ids.map(id => ({ id }));
  return {
    dataset, buttons, panels,
    querySelectorAll(selector) { return selector === '[data-choice]' ? buttons : panels; },
  };
}
const parties = choiceGroup([
  'party-hsr-evanescia-elation', 'party-hsr-silver-wolf-lv-999-team',
  'party-hsr-sparxie-team', 'party-hsr-aventurine-waveflair-elation',
], { partyGroup: '' });
const equipment = choiceGroup(['cone-1', 'cone-2']);
const partyPage = runPage({
  groups: [equipment, parties],
  query: '?source=guide&party=hsr-silver-wolf-lv-999-team',
  hash: '#teams',
});
assert.equal(parties.buttons[1].attributes['aria-pressed'], 'true');
assert.deepEqual(parties.panels.map(panel => panel.hidden), [true, false, true, true]);
equipment.buttons[1].events.click();
assert.deepEqual(equipment.panels.map(panel => panel.hidden), [true, false]);
assert.equal(partyPage.url(), undefined, 'equipment selection leaves the party URL alone');
parties.buttons[3].events.click();
assert.equal(partyPage.url().searchParams.get('party'), 'hsr-aventurine-waveflair-elation');
assert.equal(partyPage.url().searchParams.get('source'), 'guide');
assert.equal(partyPage.url().hash, '#teams');
assert.deepEqual(parties.panels.map(panel => panel.hidden), [true, true, true, false]);
assert.deepEqual(equipment.panels.map(panel => panel.hidden), [true, false]);
partyPage.navigate('?party=hsr-sparxie-team');
assert.deepEqual(parties.panels.map(panel => panel.hidden), [true, true, false, true]);
partyPage.navigate('?party=unknown');
assert.deepEqual(parties.panels.map(panel => panel.hidden), [false, true, true, true]);

console.log('PASS release dates, four character sort options, intersecting filters, and party choice URL behavior');

const buildButtons = ['slow', 'fast', 'slow', 'fast'].map(buildChoice => control({ buildChoice }));
const buildPanels = ['slow', 'fast', 'slow', 'fast'].map(buildPanel => ({ dataset: { buildPanel } }));
const independentCones = choiceGroup(['cone-0', 'cone-1']);
const buildNote = control();
const buildPage = runPage({ query: '?source=guide&build=fast', hash: '#targets', buildButtons, buildPanels, groups: [independentCones], statNotes: [buildNote] });
assert.deepEqual(buildPanels.map(panel => panel.hidden), [true, false, true, false], 'equipment and stat panels restore the same build');
assert.deepEqual(buildButtons.map(button => button.attributes['aria-pressed']), ['false', 'true', 'false', 'true']);
independentCones.buttons[1].events.click();
buildButtons[2].events.click();
assert.deepEqual(buildPanels.map(panel => panel.hidden), [false, true, false, true], 'either selector updates both sections');
assert.equal(buildPage.url().searchParams.get('build'), 'slow');
assert.equal(buildPage.url().searchParams.get('source'), 'guide');
assert.deepEqual(independentCones.panels.map(panel => panel.hidden), [true, false], 'build selection does not overwrite light cone choices');
buildPage.followHash('#build-fast-stat-note-1');
assert.deepEqual(buildPanels.map(panel => panel.hidden), [true, false, true, false], 'linked footnotes reveal the matching build');
buildNote.dataset.active = 'true';
buildPage.followHash('#build-fast-stat-ref-1');
assert.equal(buildNote.dataset.active, 'true', 'returning to the same build preserves the focused tooltip');
buildButtons[0].events.click();
assert.equal(buildNote.dataset.active, undefined, 'switching builds closes the old tooltip');
assert.equal(buildPage.url().hash, '#targets', 'switching builds cannot leave a hidden footnote as the hash target');
buildPage.navigate('?build=unknown');
assert.deepEqual(buildPanels.map(panel => panel.hidden), [false, true, false, true], 'unknown builds fall back safely');
console.log('PASS build selectors synchronize equipment and stats, preserve cones, and restore linked footnotes');

const partyQuery = control();
const partyClear = control();
const partyCount = {};
const partyEmpty = {};
const partyTiles = [
  control({ party: 'dot', partySearch: '히실렌스 카프카 블랙 스완 곽향' }),
  control({ party: 'elation', partySearch: '환락 하이퍼캐리 에바네시아 은랑 LV.999 스파키 웨이브 효광 아하 펄', partyVariants: JSON.stringify([
    { search: '환락 하이퍼캐리 에바네시아 효광 아하 펄', href: '/party?party=eva' },
    { search: '환락 하이퍼캐리 스파키 효광 아하 펄', members: ['스파키', '효광', '아하', '펄'], href: '/party?party=sparxie' },
    { search: '환락 하이퍼캐리 에바네시아 효광 아하 곽향', href: '/party?party=eva&member=1217&slot=1503', label: '펄 대체 · 곽향' },
  ]) }),
];
const partyLabels = partyTiles.map(tile => {
  const label = control();
  tile.querySelector = selector => selector === '[data-party-match]' ? label : null;
  return label;
});
const partyCategories = ['dot', 'elation'].map(category => control({ category }));
const partyCatalog = {
  dataset: { defaultKind: 'party' },
  querySelector(selector) { return ({ '[data-party-query]': partyQuery, '[data-party-clear]': partyClear, '[data-party-count]': partyCount, '[data-party-empty]': partyEmpty })[selector]; },
  querySelectorAll(selector) { return ({ '[data-view]': [control({ view: 'party' })], '[data-category]': partyCategories, '[data-party]': partyTiles })[selector] || []; },
};
const searchPartyPage = runPage({ catalog: partyCatalog, query: '?view=party&category=elation&pq=효광%20펄' });
assert.deepEqual(partyTiles.map(tile => tile.hidden), [true, false], 'party name and multiple member terms combine with category');
partyQuery.value = '곽향';
partyQuery.events.input();
assert.equal(partyEmpty.hidden, true);
assert.equal(partyTiles[1].getAttribute('href'), '/party?party=eva&member=1217&slot=1503');
assert.equal(partyLabels[1].textContent, '펄 대체 · 곽향');
partyQuery.value = '곽향 펄';
partyQuery.events.input();
assert.equal(partyEmpty.hidden, false, 'the substitute and the replaced member cannot match the same four');
partyQuery.value = '곽향';
partyQuery.events.input();
partyCategories[0].events.click();
assert.deepEqual(partyTiles.map(tile => tile.hidden), [false, true]);
assert.equal(searchPartyPage.url().searchParams.get('pq'), '곽향');
partyClear.events.click();
assert.equal(partyQuery.value, '');
assert.equal(partyQuery.focused, true);
assert.equal(partyCount.textContent, '1개 파티');
partyCategories[1].events.click();
partyQuery.value = '에바네시아 스파키';
partyQuery.events.input();
assert.equal(partyEmpty.hidden, false, 'grouped dealers do not create a nonexistent combined party');
partyQuery.value = '스파키';
partyQuery.events.input();
assert.equal(partyTiles[1].getAttribute('href'), '/party?party=sparxie', 'matching grouped dealer opens directly');
assert.equal(partyLabels[1].textContent, '기본 멤버');
console.log('PASS party search restores its URL and combines member names with category without changing sort order');

function previewFixture(data, costs, goals, variantKeys = []) {
  const buttons = [];
  const slots = data.members.map(member => {
    const candidates = data.alternatives.filter(item => item.replaces === member.id);
    const cards = [member, ...candidates].map(item => ({ dataset: { memberPreview: item.id }, hidden: item.id !== member.id }));
    const summary = control();
    const selection = { hidden: true, textContent: '' };
    const slot = {
      dataset: { memberId: member.id }, cards, summary, selection, open: false,
      querySelector(selector) {
        if (!candidates.length) return null;
        return { '[data-selected-replacement]': selection, '[data-alternative-summary]': summary }[selector] || null;
      },
      querySelectorAll(selector) { return selector === '[data-member-preview]' ? cards : []; },
    };
    for (const candidate of [member, ...candidates]) buttons.push(control({ slot: member.id, partyOption: candidate.id }));
    for (const candidate of candidates) {
      const badge = control({ slot: member.id, partyOption: candidate.id, badge: true });
      badge.closest = selector => selector === '[data-member-id]' ? slot : selector === '[hidden]' && cards[0].hidden ? cards[0] : null;
      buttons.push(badge);
    }
    return slot;
  });
  const operations = { children: [], replaceChildren() { this.children = []; }, append(child) { this.children.push(child); } };
  const variantTemplates = new Map(variantKeys.map(key => [
    `[data-cost-variant-key="${key}"]`,
    { content: { cloneNode() { return { key, querySelector: () => ({key}) }; } } },
  ]));
  const variantChoices = variantKeys.map(key => control({costVariantChoice: key}));
  const presets = (data.lineups || []).map(row => control({presetLineup: row.members.join(',')}));
  const variantCount = control();
  const region = () => ({hidden: true, children: [], replaceChildren(...children) { this.children = children; }});
  const fields = {
    '[data-preview-data]': { textContent: JSON.stringify(data) },
    '[data-party-costs]': costs && control({ partyCosts: JSON.stringify(costs), partyGoals: JSON.stringify(goals) }),
    '[data-cost-base]': {}, '[data-cost-breakdown]': {}, '[data-cost-plan]': {}, '[data-cost-variant]': {},
    '[data-cost-default]': {}, '[data-cost-default-references]': {},
    '[data-cost-selected]': region(), '[data-cost-selected-references]': region(),
    '[data-cost-variant-choices]': { querySelector: () => variantCount },
    '[data-cost-goal]': {}, '[data-cost-goal-breakdown]': {},
    '[data-preview-status]': control(), '[data-party-reset]': control(),
    '[data-preview-operation]': { querySelector: () => operations },
    '[data-base-note]': {}, '[data-base-operation]': {}, '[data-operation-heading]': {}, '[data-base-summary]': {}, '[data-preview-scope]': {},
    '[data-calculator-link]': control(), '[data-calculator-unavailable]': {},
    '.roster-member:not([hidden]) a[href]': control(),
  };
  return {
    fields, slots, buttons, operations, variantChoices, presets,
    querySelector(selector) { return variantTemplates.get(selector) || fields[selector] || null; },
    querySelectorAll(selector) { return ({'[data-member-id]': slots, '[data-party-option]': buttons, '[data-cost-variant-choice]': variantChoices, '[data-preset-lineup]': presets})[selector] || []; },
    pick(slot, id, badge = false) {
      buttons.find(button => button.dataset.slot === slot && button.dataset.partyOption === id && Boolean(button.dataset.badge) === badge).events.click();
    },
    selected() { return slots.map(slot => slot.cards.find(card => !card.hidden).dataset.memberPreview); },
  };
}
for (const { party } of require('../site/content.json').filter(doc => doc.party?.lineups)) {
  const costs = Object.fromEntries([...party.members, ...party.alternatives].map(member => [member.id, 1]));
  const initial = party.members.map(member => member.id);
  for (const [i, row] of party.lineups.entries()) {
    const preview = previewFixture(party, costs, costs);
    const view = runPage({ query: '', previews: [preview] });
    preview.presets[i].events.click();
    assert.deepEqual(preview.selected(), row.members);
    assert.equal(view.url().searchParams.get('lineup'), row.members.join(','));
    assert.equal(view.url().searchParams.has('member'), false);
    assert.equal(preview.fields['[data-operation-heading]'].textContent, row.label);
    assert.equal(preview.fields['[data-preview-scope]'].textContent, row.note);
    assert.equal(preview.fields['[data-cost-plan]'].hidden, true, 'a published rotation is not an investment plan');
    assert.equal(preview.fields['[data-cost-base]'].textContent, 4);
    preview.fields['[data-party-reset]'].events.click();
    assert.deepEqual(preview.selected(), initial);
    assert.equal(preview.fields['[data-cost-plan]'].hidden, false);
    const position = initial.findIndex((id, index) => row.members[index] !== id);
    const locked = previewFixture(party);
    runPage({ query:'?member=' + initial[position], previews:[locked] });
    assert.equal(locked.presets[i].hidden, true);
    locked.presets[i].events.click();
    assert.deepEqual(locked.selected(), initial);
    for (const option of party.alternatives.filter(item => item.lineupOnly && row.members.includes(item.id))) {
      const fromGuide = previewFixture(party);
      const pin = '?member=' + option.id + '&slot=' + option.replaces;
      const first = party.lineups.find(preset => preset.members[initial.indexOf(option.replaces)] === option.id);
      const implicit = previewFixture(party);
      runPage({ query:pin, previews:[implicit] });
      assert.deepEqual(implicit.selected(), first.members, 'a member with several published teams defaults to its first complete lineup');
      runPage({ query:pin + '&lineup=' + row.members.join(','), previews:[fromGuide] });
      assert.deepEqual(fromGuide.selected(), row.members, 'never pin a paired member as a solo recommendation');
      fromGuide.pick(option.replaces, option.replaces);
      assert.deepEqual(fromGuide.selected(), row.members);
    }
  }
}
const partyData = {
  ...require('../site/content.json').find(doc => doc.id === 'hsr-evanescia-elation').party,
  calculator: {
    href: '../../tools/aha/index.html?preview=guide#guide-party=',
    slots: { 1505: 'eva.134', 1502: 'yao.200', 1511: 'aeon.160', 1503: 'pearl.160', 8010: 'trail.160', 1217: 'huohuo.160' },
  },
};
const preview = previewFixture(partyData);
const otherPreview = previewFixture(partyData);
runPage({ query: '', previews: [preview, otherPreview] });
const calculatorLink = preview.fields['[data-calculator-link]'];
const calculatorUnavailable = preview.fields['[data-calculator-unavailable]'];
const calculatorHref = slots => partyData.calculator.href + slots;
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,yao.200,aeon.160,pearl.160'));
const yaoGuangSlot = preview.slots.find(slot => slot.dataset.memberId === '1502');
assert.equal(yaoGuangSlot.selection.hidden, true, 'the unmodified slot has no replacement label');
preview.pick('1502', '8010', true);
assert.deepEqual(preview.selected(), ['1505', '8010', '1511', '1503']);
assert.equal(yaoGuangSlot.selection.textContent, '선택 · 개척자(환락)', 'the closed summary identifies the selected replacement');
assert.equal(yaoGuangSlot.selection.hidden, false);
assert.equal(yaoGuangSlot.open, false, 'choosing a portrait leaves the disclosure closed');
assert.equal(yaoGuangSlot.summary.focused, true, 'focus moves to the visible summary when the original portrait is hidden');
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,trail.160,aeon.160,pearl.160'));
assert.equal(preview.fields['[data-base-operation]'].hidden, true, 'original rotation does not describe a replaced character');
assert.match(preview.operations.children[0].children[1].textContent, /효광의 추가 아하 타임/);
preview.pick('1511', '8010');
assert.deepEqual(preview.selected(), ['1505', '8010', '1511', '1503'], 'duplicate characters are rejected');
assert.match(preview.fields['[data-preview-status]'].textContent, /이미/);
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,trail.160,aeon.160,pearl.160'));
preview.pick('1503', '1217');
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,trail.160,aeon.160,huohuo.160'));
preview.pick('1503', '1415');
assert.equal(calculatorLink.hidden, true);
assert.equal(calculatorLink.getAttribute('href'), null, 'an unsupported choice cannot open a stale calculator URL');
assert.equal(calculatorUnavailable.hidden, false);
assert.match(calculatorUnavailable.textContent, /키레네/);
assert.equal(preview.operations.children.length, 2);
assert.match(preview.fields['[data-preview-scope]'].textContent, /조합 전체의 운영은 미검증/);
assert.equal(preview.fields['[data-base-summary]'].hidden, true, 'original party summary is not presented as the changed setup');
assert.match(preview.operations.children[1].children[1].textContent, /생존 없는 단기전/);
assert.deepEqual(otherPreview.selected(), partyData.members.map(member => member.id), 'dealer variants own independent preview choices');
assert.equal(otherPreview.slots.find(slot => slot.dataset.memberId === '1502').selection.hidden, true);
assert.equal(otherPreview.fields['[data-calculator-link]'].getAttribute('href'), calculatorHref('eva.134,yao.200,aeon.160,pearl.160'));
preview.pick('1503', '1503');
assert.equal(preview.slots.find(slot => slot.dataset.memberId === '1503').selection.hidden, true, 'slot restore clears its summary label');
assert.equal(calculatorLink.hidden, false, 'restoring a supported character enables the calculator');
assert.equal(calculatorUnavailable.hidden, true);
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,trail.160,aeon.160,pearl.160'));
preview.fields['[data-party-reset]'].events.click();
assert.deepEqual(preview.selected(), partyData.members.map(member => member.id));
assert.equal(yaoGuangSlot.selection.hidden, true, 'restoring the base roster clears the summary label');
assert.equal(preview.fields['[data-base-operation]'].hidden, false);
assert.equal(calculatorLink.getAttribute('href'), calculatorHref('eva.134,yao.200,aeon.160,pearl.160'));

const replacesYao = '1505,8010,1511,1503';
const replacesAha = '1505,1502,8010,1503';
const replacesYaoAndPearl = '1505,8010,1511,1217';
const replacesAhaAndPearl = '1505,1502,8010,1217';
const shared = previewFixture(partyData);
const sharedPage = runPage({ query: '?member=8010&slot=1511&lineup=' + replacesAhaAndPearl, hash: '#source', previews: [shared] });
assert.equal(shared.selected().join(','), replacesAhaAndPearl, 'a pasted formation restores the extra substitution as well as the locked slot');
shared.pick('1503', '1415');
assert.equal(sharedPage.url().searchParams.get('lineup'), '1505,1502,8010,1415');
assert.equal(sharedPage.url().searchParams.get('member'), '8010');
assert.equal(sharedPage.url().searchParams.get('slot'), '1511');
assert.equal(sharedPage.url().hash, '#source');
shared.fields['[data-party-reset]'].events.click();
assert.equal(shared.selected().join(','), replacesAha);
assert.equal(sharedPage.url().searchParams.has('lineup'), false, 'reset leaves only the original locked formation');
for (const lineup of [replacesYaoAndPearl, '1004,1502,8010,1217', '1505,8010,8010,1217', '1505,1502,8010,9999', '1505,1502,8010']) {
  const invalid = previewFixture(partyData);
  runPage({ query: '?member=8010&slot=1511&lineup=' + lineup, previews: [invalid] });
  assert.equal(invalid.selected().join(','), replacesAha, 'malformed, duplicate or unauthorized substitutions are ignored atomically');
}
for (const slot of ['1502', '1511']) {
  const pinned = previewFixture(partyData, undefined, undefined, [replacesYao, replacesAha]);
  runPage({ query: '?member=8010&slot=' + slot, previews: [pinned] });
  const expected = partyData.members.map(member => member.id === slot ? '8010' : member.id);
  assert.deepEqual(pinned.selected(), expected, 'open the actual Trailblazer replacement named by the guide');
  pinned.pick(slot, slot);
  assert.deepEqual(pinned.selected(), expected, 'the viewed member cannot be removed');
  const wrongVariant = pinned.variantChoices.find(button => button.hidden);
  assert.equal(pinned.fields['[data-cost-variant-choices]'].querySelector('summary').textContent, '투자 순서가 있는 대체 편성 1개');
  wrongVariant.events.click();
  assert.deepEqual(pinned.selected(), expected, 'a preset cannot remove the pinned member from its slot');
  pinned.pick('1503', '1217');
  assert.notDeepEqual(pinned.selected(), expected, 'other slots can still change');
  pinned.fields['[data-party-reset]'].events.click();
  assert.equal(pinned.fields['.roster-member:not([hidden]) a[href]'].focused, true);
  assert.deepEqual(pinned.selected(), expected, 'reset restores this character guide formation');
}
const costPreview = previewFixture(partyData, { '1505': 1, '1502': 1, '1511': 1, '1503': 1, '8010': 0, '1217': 0, '1415': 1 },
  { '1505': 4, '1502': 4, '1511': 4, '1503': 4, '8010': 0, '1217': 0, '1415': 4 },
  [replacesYao, replacesAha, replacesYaoAndPearl]);
runPage({ query: '', previews: [costPreview] });
const currentPlan = costPreview.fields['[data-cost-selected]'];
const currentSources = costPreview.fields['[data-cost-selected-references]'];
costPreview.pick('1502', '8010');
assert.equal(costPreview.fields['[data-cost-base]'].textContent, 3);
assert.equal(costPreview.fields['[data-cost-default]'].hidden, true);
assert.equal(costPreview.fields['[data-cost-plan]'].hidden, false);
assert.equal(currentPlan.children[0].key, replacesYao);
assert.equal(costPreview.fields['[data-cost-goal]'].textContent, 12);
costPreview.pick('1503', '1217');
assert.equal(costPreview.fields['[data-cost-base]'].textContent, 2);
assert.equal(costPreview.fields['[data-cost-goal]'].textContent, 8);
assert.equal(currentPlan.children[0].key, replacesYaoAndPearl);
assert.equal(currentSources.children[0].key, replacesYaoAndPearl);
assert.match(costPreview.fields['[data-preview-scope]'].textContent, /자리별 교체 효과/);
costPreview.pick('1503', '1415');
assert.equal(costPreview.fields['[data-cost-base]'].textContent, 3);
assert.equal(costPreview.fields['[data-cost-goal]'].textContent, 12);
assert.equal(costPreview.fields['[data-cost-plan]'].hidden, true);
assert.equal(costPreview.fields['[data-cost-variant]'].hidden, false);
assert.equal(currentPlan.children.length, 0, 'a partial match must not retain the previous steps or references');
assert.equal(currentSources.children.length, 0);
costPreview.variantChoices[1].events.click();
assert.equal(costPreview.selected().join(','), replacesAha, 'move the same Trailblazer from one slot directly to another');
assert.equal(currentPlan.children[0].key, replacesAha);
assert.deepEqual(costPreview.variantChoices.map(c => c.getAttribute('aria-pressed')), ['false', 'true', 'false']);
costPreview.fields['[data-party-reset]'].events.click();
assert.equal(costPreview.fields['[data-cost-base]'].textContent, 4);
assert.equal(costPreview.fields['[data-cost-plan]'].hidden, false);
assert.equal(costPreview.fields['[data-cost-goal]'].textContent, 16);
assert.equal(costPreview.fields['[data-cost-variant]'].hidden, true);
assert.equal(costPreview.fields['[data-cost-default]'].hidden, false);
assert.equal(costPreview.fields['[data-cost-default-references]'].hidden, false);
assert.equal(currentPlan.children.length, 0);
assert.equal(currentSources.children.length, 0);

const trailblazerData = structuredClone(partyData);
trailblazerData.alternatives.push({ id: '8008', replaces: '1511', name: '개척자(기억)', reason: '테스트용 다른 운명' });
trailblazerData.alternatives.push({ id: '1004', replaces: '1505', name: '웰트', reason: '테스트용 메인 교체' });
const restrictedPreview = previewFixture(trailblazerData);
runPage({ query: '', previews: [restrictedPreview] });
restrictedPreview.pick('1502', '8010');
restrictedPreview.pick('1511', '8008');
assert.match(restrictedPreview.fields['[data-preview-status]'].textContent, /개척자는 한 명/);
restrictedPreview.pick('1505', '1004');
assert.equal(restrictedPreview.selected()[0], '1505', 'core damage dealers remain fixed even for an invalid option');
console.log('PASS replacement previews update four-member portraits, conditions and calculator links, prevent duplicates, isolate variants and reset');

// P2-2: Korean Chosung search across character, party (multi-word same formation), and global search.
search.value = 'ㄱㄹㄱ';
search.events.input();
assert.deepEqual(visibleNames(), ['갤러거'], 'character Chosung search matches Gallagher');
search.value = 'ㅇㅇㅈㅇㅎ';
search.events.input();
assert.deepEqual(visibleNames(), ['에이언즈★아하'], 'character Chosung search treats ★ as a separator');
search.value = '';
search.events.input();

const elationGroupTile = control({
  party: 'elation',
  partySearch: '환락 하이퍼캐리 에바네시아 효광 에이언즈★아하 펄 스파키',
  partyVariants: JSON.stringify([
    { search: '환락 하이퍼캐리 에바네시아 효광 에이언즈★아하 펄', href: '../../guides/hsr-elation-hypercarry/index.html?party=hsr-evanescia-elation' },
    { search: '환락 하이퍼캐리 스파키 효광 에이언즈★아하 펄', href: '../../guides/hsr-elation-hypercarry/index.html?party=hsr-sparxie-team' },
  ]),
});
elationGroupTile.setAttribute('href', '../../guides/hsr-elation-hypercarry/index.html');
const partyQueryInput = control();
const partyClearButton = control();
const partyCountNode = {};
const partyEmptyNode = {};
const elationTab = control({ category: 'elation' });
const partyViewTab = control({ view: 'party' });
const partyPanel = { dataset: { viewPanel: 'party' } };
const chosungPartyCatalog = {
  dataset: { defaultKind: 'party' },
  querySelector(selector) {
    return {
      '[data-party-query]': partyQueryInput,
      '[data-party-clear]': partyClearButton,
      '[data-party-count]': partyCountNode,
      '[data-party-empty]': partyEmptyNode,
    }[selector];
  },
  querySelectorAll(selector) {
    return {
      '[data-view]': [partyViewTab],
      '[data-view-panel]': [partyPanel],
      '[data-category]': [elationTab],
      '[data-party]': [elationGroupTile],
    }[selector] || [];
  },
};
runPage({ query: '?view=party&category=elation', catalog: chosungPartyCatalog });
partyQueryInput.value = 'ㅇㅂㄴㅅㅇ ㅎㄱ';
partyQueryInput.events.input();
assert.equal(elationGroupTile.hidden, false, 'multi-word Chosung matches within the same party variant');
assert.equal(elationGroupTile.getAttribute('href'), '../../guides/hsr-elation-hypercarry/index.html?party=hsr-evanescia-elation');
partyQueryInput.value = 'ㅇㅂㄴㅅㅇ ㅅㅍㅋ';
partyQueryInput.events.input();
assert.equal(elationGroupTile.hidden, true, 'multi-word Chosung across different variants does not match');
assert.equal(partyEmptyNode.hidden, false);

// The public HSR browser shares the other games' renderer. Keep the legacy
// controls above covered while verifying the active row, portraits and links.
{
  const { matchingSquads, squadRows } = require('../site/party-browser.js');
  const variants = [
    { id:'1505-1502-1511-1217', title:'환락', members:['1505','1502','1511','1217'],
      name:'에바네시아', roles:['딜러','지원','지원','생존'], href:'./group?member=1217&slot=1503', guide:'./group' },
    { id:'1506-8010-1511-1217', title:'환락', members:['1506','8010','1511','1217'] },
  ];
  const people = new Map([['1505','에바네시아'],['1502','효광'],['1511','아하'],['1217','곽향'],
    ['1506','은랑'],['8010','환척자']].map(([id,names])=>[id,{ names }]));
  const find = (fixed,words) => matchingSquads(variants,new Set(fixed),words,people,(str,word)=>str.includes(word));
  assert.deepEqual(find(['1217'],['환락','효광']),[variants[0]]);
  assert.deepEqual(find(['1505'],['환척자']),[],'대체 두 자리를 서로 다른 편성에서 섞지 않는다');
  const profiles = Object.fromEntries([...people].map(([id,{names}])=>[id,{name:names,href:'guide/'+id,portrait:id+'.png'}]));
  const html = squadRows({tag:'환락',variants:[variants[0]]},profiles,'parties');
  assert.equal((html.match(/loading="lazy"/g)||[]).length,4);
  assert.equal((html.match(/formation=1505-1502-1511-1217#parties/g)||[]).length,4);
  assert.match(html,/data-party-open href="\.\/group\?member=1217&amp;slot=1503"/);
}

const globalEntries = [
  control({ game: 'hsr', kind: 'character', search: '갤러거 붕괴: 스타레일 알맞은 타이밍 태양과 번개의 여전사' }),
  control({ game: 'hsr', kind: 'character', search: '에이언즈★아하 붕괴: 스타레일 환락 서포터' }),
  control({ game: 'hsr', kind: 'character', search: '효광 붕괴: 스타레일 환락 서포터' }),
];
const globalQuery = control();
const globalGame = control();
const globalType = control();
const globalCount = {};
const globalEmpty = {};
const globalSearchCatalog = {
  querySelector(selector) {
    return {
      '[data-query]': globalQuery,
      '[data-game-filter]': globalGame,
      '[data-type-filter]': globalType,
      '[data-count]': globalCount,
      '[data-empty]': globalEmpty,
    }[selector];
  },
  querySelectorAll(selector) { return selector === '[data-entry]' ? globalEntries : []; },
};
let chosungConversions = 0;
const instrumentedScript = script.replace('function toChosung(text) {', 'function toChosung(text) { __onChosung();');
runInNewContext(instrumentedScript, {
  URLSearchParams,
  __onChosung: () => { chosungConversions++; },
  location: { pathname: '/search/index.html', search: '', hash: '' },
  history: { replaceState() {} },
  window: { addEventListener() {} },
  document: {
    addEventListener() {},
    querySelector(selector) { return selector === '[data-catalog]' ? globalSearchCatalog : null; },
    querySelectorAll() { return []; },
  },
});
assert.equal(chosungConversions, 0, 'empty global search runs 0 Chosung conversions');
globalQuery.value = '갤';
globalQuery.events.input();
assert.deepEqual(globalEntries.map(e => !e.hidden), [true, false, false]);
assert.equal(chosungConversions, 0, 'normal syllable search runs 0 Chosung conversions');
globalQuery.value = 'ㅇㅇㅈㅇㅎ';
globalQuery.events.input();
assert.deepEqual(globalEntries.map(e => !e.hidden), [false, true, false], 'global Chosung search treats ★ as separator');
const afterFirstChosung = chosungConversions;
assert.ok(afterFirstChosung > 0, 'first Chosung query computes cached Chosung');
globalQuery.value = 'ㄱㄹㄱ ㅇㅁㅇ';
globalQuery.events.input();
assert.deepEqual(globalEntries.map(e => !e.hidden), [true, false, false], 'global search matches multi-word Chosung');
globalQuery.value = 'ㅎㄱ';
globalQuery.events.input();
assert.deepEqual(globalEntries.map(e => !e.hidden), [false, false, true]);
const afterAllItemsCached = chosungConversions;
globalQuery.value = 'ㅇㅇㅈㅇㅎ';
globalQuery.events.input();
assert.equal(chosungConversions, afterAllItemsCached, 'repeat Chosung queries reuse per-item cache with 0 recomputations');
console.log('PASS Korean Chosung search works lazily with caching across character, same-formation party, and global search');

const upcomingTile = control({ name: '엘렌 조', search: '엘렌 조', element: 'ice', path: 'destruction', rarity: '5', upcoming: '', releaseDate: '' });
const rarityChoices = ['4', '5'].map(characterRarity => control({characterRarity}));
const showUpcoming = control();
const previewPage = runPage({catalog: {
  ...catalog,
  querySelector(selector) { return selector === '[data-show-upcoming]' ? showUpcoming : catalog.querySelector(selector); },
  querySelectorAll(selector) {
    if (selector === '[data-character]') return [upcomingTile, ...tiles];
    if (selector === '[data-character-rarity]') return rarityChoices;
    return catalog.querySelectorAll(selector);
  },
}, query: '?rarity=4&element=fire&path=abundance&upcoming=0'});
assert.equal(showUpcoming.checked, false);
assert.equal(rarityChoices[0].attributes['aria-pressed'], 'true');
assert.equal(resultCount.textContent, '1명');
assert.equal(tiles.find(tile => tile.dataset.name === '갤러거').hidden, false);
previewPage.navigate('?rarity=5&q=엘렌&upcoming=0');
assert.equal(empty.hidden, false);
showUpcoming.checked = true;
showUpcoming.events.change();
assert.equal(upcomingTile.hidden, false);
assert.equal(resultCount.textContent, '1명');
assert.equal(previewPage.url().searchParams.has('upcoming'), false);
rarityChoices[0].events.click();
assert.equal(previewPage.url().searchParams.get('rarity'), '4');
assert.equal(upcomingTile.hidden, true);
clear.events.click();
assert.equal(resultCount.textContent, `${tiles.length + 1}명`);
selectSort('release-asc');
assert.equal(order.at(-1), upcomingTile);
selectSort('release-desc');
assert.equal(order[0], upcomingTile);
showUpcoming.checked = false;
showUpcoming.events.change();
assert.equal(previewPage.url().searchParams.get('upcoming'), '0');
assert.equal(resultCount.textContent, `${tiles.length}명`);
clear.events.click();
assert.equal(showUpcoming.checked, true);
assert.equal(upcomingTile.hidden, false);
console.log('PASS upcoming visibility, rarity, combined filters, URL restoration and release sorting');
