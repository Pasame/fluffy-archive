const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { loadAgentProfiles } = require('../site/zzz-agent-profile-data.cjs');
const { zzzEquipmentIndex, zzzEquipmentPage } = require('../site/zzz-equipment.cjs');
const roster = require('../site/zzz-agents.json');
const catalogData = require('../site/zzz-agent-profiles.json');
const catalogAssets = require('../site/zzz-catalog-assets.json');
const docs = require('../site/content.json');
const escape = text => text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const prefix = '../../';
const agentProfiles = loadAgentProfiles({ roster, docs, catalogAssets });
const context = { roster, agentProfiles, catalogAssets, prefix, escape };
const markup = zzzEquipmentPage(context);
const payload = html => html.match(/<script type="application\/json" data-equipment-data>([\s\S]*?)<\/script>/)[1];
const raw = payload(markup);
const { items, characters, categories } = JSON.parse(raw);
const byId = new Map(items.map(item => [item.id, item]));
const match = (item, agent) => byId.get(item).matches.find(row => row.character === agent)?.recommendations || [];
const localPath = href => path.resolve(__dirname, '..', 'tools', 'zzz-equipment', href.split(/[?#]/)[0]);

assert.deepEqual(Object.keys(categories), ['engine', 'disc']);
assert.equal(items.length, catalogData.engines.length + catalogData.discSets.length);
assert.equal((markup.match(/data-equipment-item=/g) || []).length, items.length);
assert.match(markup, /href="\.\.\/\.\.\/games\/zzz\/index.html"/);
assert.match(markup, /data-equipment-results-title>추천 에이전트</);
for (const [kind, records, assets] of [['engine', catalogData.engines, catalogAssets.engines], ['disc', catalogData.discSets, catalogAssets.discs]]) {
  for (const record of records) {
    const item = byId.get(kind + '-' + record.gameId);
    assert.equal(item.name, record.name);
    assert.equal(item.image, prefix + assets[record.gameId].path);
    assert.ok(fs.existsSync(localPath(item.image)), item.image);
  }
}
for (const key of Object.keys(characters)) {
  const character = characters[key];
  const agent = roster.agents.find(agent => agent.id === key);
  assert.equal(character.image, prefix + agent.portrait);
  assert.ok(fs.existsSync(localPath(character.image)), character.image);
  const html = fs.readFileSync(localPath(character.href), 'utf8');
  for (const { id, reason } of agentProfiles.get(key).weaponOptions) {
    assert.equal(match('engine-' + id, key)[0].name, reason);
    assert.match(html, new RegExp('id="w-engine-' + id + '" data-profile-panel="' + id + '"'));
  }
  for (const build of agentProfiles.get(key).discBuilds) {
    for (const set of build.setItems) assert.ok(match('disc-' + set.id, key).some(option =>
      option.suffix === '?disc=' + build.id + '#drive-discs' && option.detail === set.pieces + '세트'));
    assert.match(html, new RegExp('id="disc-' + build.id + '" data-profile-panel="' + build.id + '"'));
  }
}
assert.equal(match('engine-13101', '1011')[0].detail, 'A급 · 전용 · 엔비 데마라 W-엔진 · 개조 1단계 기준');
assert.match(match('engine-13115', '1031')[0].detail, /A급 · 대체 · 루시 W-엔진/);
assert.match(match('engine-13005', '1011')[0].detail, /A급 · 대체 · 공용 W-엔진/);
assert.equal(match('disc-33200', '1011')[0].detail, '4세트');
assert.equal(match('disc-31200', '1011')[0].detail, '2세트');
assert.equal(characters['1651'].status, '3.4 미출시');

const noMatches = new Map();
const catalogOnly = zzzEquipmentIndex({ ...context, agentProfiles: noMatches });
assert.equal(catalogOnly.items.length, items.length);
assert.ok(catalogOnly.items.every(item => !item.matches.length), 'catalog lookup is separate from verified builds');
const removed = { ...catalogAssets, engines: { ...catalogAssets.engines, '13101': null } };
assert.throws(() => zzzEquipmentIndex({ ...context, catalogAssets: removed }), /장비 목록·그림 불일치: engine-13101/);

let focused, narrow = false;
function control(dataset = {}) {
  const events = {};
  const attrs = {};
  return {
    dataset, events, value: '', children: [], textContent: '', hidden: false,
    setAttribute(key, value) { attrs[key] = value; },
    getAttribute(key) { return attrs[key]; },
    addEventListener(key, handler) { events[key] = handler; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    focus() { focused = this; },
  };
}
const controls = Object.fromEntries(['data', 'query', 'results-title', 'matches', 'reset', 'return', 'options', 'result-count', 'count', 'empty', 'search']
  .map(id => [id, control()]));
const filters = Object.fromEntries(Object.keys(categories).map(id => [id, control({ equipmentFilter: id })]));
const buttons = new Map(items.map(({ id }) => {
  const button = control({ equipmentItem: id });
  button.parentElement = control();
  return [id, button];
}));
const root = {
  querySelector(selector) { return controls[selector.slice('[data-equipment-'.length, -1)]; },
  querySelectorAll(selector) { return selector === '[data-equipment-item]' ? [...buttons.values()] : Object.values(filters); },
};
const script = fs.readFileSync(path.join(__dirname, '..', 'site/equipment.js'), 'utf8');
const mount = (data, url) => {
  controls.data.textContent = data;
  controls.query.value = '';
  const location = url && { href: url };
  const history = { state: { zzzReturn: { scroll: 150 } }, replaceState(state, _unused, url) {
    assert.equal(state, this.state, 'maintain the catalog navigation departure state');
    location.href = url.href;
  } };
  const events = {};
  runInNewContext(script, {
    document: { querySelector: () => root, createElement: () => control() },
    URL,
    window: { location, history, matchMedia: () => ({ matches: narrow }), addEventListener: (name, listener) => { events[name] = listener; } },
  });
  return { location, history, events };
};
mount(raw);
const search = text => { controls.query.value = text; controls.query.events.input(); };
const visible = () => [...buttons].filter(([, button]) => !button.parentElement.hidden).map(([id]) => id);
const submit = () => controls.search.events.submit({ preventDefault() {} });
search('ㄷㅁㄹㅂㅌㄹ');
assert.deepEqual(visible(), ['engine-13101']);
submit();
assert.equal(focused, controls['results-title']);
const engineCard = controls.matches.children.find(node => node.dataset.equipmentCharacter === '1011');
assert.equal(engineCard.children[0].children[0].href, '../../games/zzz/agents/1011/index.html?w-engine=13101#w-engines');
controls.return.events.click();
assert.equal(focused, buttons.get('engine-13101'));
search('데마라 배터리 II형');
assert.deepEqual(visible(), ['engine-13101'], 'ASCII query matches the roman numeral glyph');
filters.disc.events.click();
assert.deepEqual(visible(), []);
assert.equal(controls['results-title'].textContent, '추천 에이전트');
controls.reset.events.click();
assert.equal(focused, controls.query);
search('ㅅㄹㅇㅇ');
assert.deepEqual(visible(), ['disc-33200']);
narrow = true;
buttons.get('disc-33200').events.click({ detail: 1 });
assert.equal(focused, controls['results-title'], 'a narrow viewport jumps to the selected results');
const discCard = controls.matches.children.find(node => node.dataset.equipmentCharacter === '1011');
assert.equal(discCard.children[1].children[0].children[0].href, '../../games/zzz/agents/1011/index.html?disc=default#drive-discs');

const url = 'file:///archive/tools/zzz-equipment/index.html?other=1#tool';
const tool = mount(raw, url);
search('ㅅㄹㅇㅇ');
filters.disc.events.click();
submit();
assert.deepEqual(Object.fromEntries(new URL(tool.location.href).searchParams), {
  other: '1', q: 'ㅅㄹㅇㅇ', kind: 'disc', equipment: 'disc-33200',
});
assert.equal(new URL(tool.location.href).hash, '#tool');
const restored = mount(raw, tool.location.href);
assert.equal(controls.query.value, 'ㅅㄹㅇㅇ');
assert.equal(filters.disc.getAttribute('aria-pressed'), 'true');
assert.equal(buttons.get('disc-33200').getAttribute('aria-pressed'), 'true');
assert.equal(controls['results-title'].textContent, '산림의 왕');
const restoredCard = controls.matches.children.find(node => node.dataset.equipmentCharacter === '1011');
const titleLink = restoredCard.children[0].children[0];
const detailLink = restoredCard.children[1].children[0].children[0];
assert.equal(titleLink.href, detailLink.href);
assert.notEqual(titleLink.dataset.equipmentLink, detailLink.dataset.equipmentLink, 'duplicate destinations have distinct restoration keys');
restored.location.href = url;
restored.events.popstate();
assert.equal(controls.query.value, '');
assert.equal(controls['results-title'].textContent, '추천 에이전트');
mount(raw, url.replace('#tool', '&q=%EC%82%B0%EB%A6%BC&kind=__proto__&equipment=engine-13101#tool'));
assert.equal(controls['results-title'].textContent, '추천 에이전트', 'hidden or invalid requested equipment is never selected');
assert.equal(filters.engine.getAttribute('aria-pressed'), 'false');
assert.equal(filters.disc.getAttribute('aria-pressed'), 'false');
controls.reset.events.click();
assert.equal(focused, controls.query);

mount(payload(zzzEquipmentPage({ ...context, agentProfiles: noMatches })));
search('ㄷㅁㄹㅂㅌㄹ');
submit();
assert.match(controls['result-count'].textContent, /확인된 추천 없음/);
assert.equal(controls.matches.children.length, 0);
console.log('PASS 젠레스 장비 원본 전체·실제 추천 링크·등급/소유자·디스크 세트·초성/키보드/모바일 검색');
