const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const script = readFileSync(join(__dirname, '..', 'site/catalog-navigation.js'), 'utf8');
const returnSelector = '[data-catalog-return], [data-zzz-catalog-return], [data-party-return]';
const origin = 'https://pasame.github.io/fluffy-archive/';

function anchor(href, { equipmentLink, back = false, top = 125 } = {}) {
  return {
    href, dataset: equipmentLink ? { equipmentLink } : {}, target: '', textContent: '',
    hasAttribute(name) { return name === 'data-equipment-link' && Boolean(equipmentLink); },
    matches(selector) { return back && selector === returnSelector; },
    closest(selector) { return selector === 'a[href]' ? this : null; },
    getBoundingClientRect() { return { top }; },
    getClientRects() { return [{}]; },
    focus(options) { this.focusOptions = options; },
  };
}

function visit({ href, game, links = [], back, row, storage, startingState, type = 'navigate', navigationEntries, scrollY = 300 }) {
  const actions = {};
  const listeners = {};
  const docEvents = {};
  const store = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const history = { state: startingState, length: 2, scrollRestoration: 'auto',
    replaceState(state) { this.state = state; }, back() { actions.back = true; } };
  const document = {
    currentScript: { dataset: { archiveBase: origin, catalogGame: game } }, baseURI: href, readyState: 'complete', links,
    querySelector(selector) { return selector === returnSelector ? back : null; },
    querySelectorAll(selector) { return row && selector.includes('[data-equipment-options]') ? [row] : []; },
    addEventListener(name, callback) { docEvents[name] = callback; },
  };
  const window = {
    scrollY, scrollTo(options) { actions.scrollTo = options; },
    addEventListener(name, callback) { listeners[name] = callback; },
    ...(navigationEntries && { navigation: {
      currentEntry: navigationEntries.at(-1), entries: () => navigationEntries,
      traverseTo(key) { actions.traverse = key; return { finished: Promise.resolve() }; },
    } }),
  };
  runInNewContext(script, {
    URL, document, window, location: { href, assign(value) { actions.assign = value; } }, history,
    performance: { getEntriesByType: name => name === 'navigation' ? [{ type }] : [] },
    sessionStorage: store, requestAnimationFrame: callback => callback(),
  });
  const click = (target, options) => {
    const event = { target, button: 0, preventDefault() { this.defaultPrevented = true; }, ...options };
    docEvents.click(event);
    return event;
  };
  return { history, actions, listeners, click };
}

for (const { game, guide, item, id, kind } of [
  { game: 'hsr', guide: 'guides/hsr-hyacine/index.html?build=warrior-tree#relics', item: 'planar-320', id: 'hsr-hyacine', kind: 'planar' },
  { game: 'zzz', guide: 'games/zzz/agents/1011/index.html?disc=default#drive-discs', item: 'disc-33200', id: '1011', kind: 'disc' },
]) {
  const toolUrl = origin + 'tools/' + game + '-equipment/index.html?' + new URLSearchParams({ q: '테스트', kind, equipment: item });
  const detailUrl = origin + guide;
  for (const modern of [false, true]) {
    const storage = new Map();
    const storageKey = 'fluffy-archive:' + game + ':next-page';
    const row = { scrollLeft: 0, scrollTop: 180 };
    const baseEntry = { url: toolUrl, key: 'tool', index: 0 };
    const profile = anchor(detailUrl, { equipmentLink: item + ':' + id + ':profile' });
    const recommendation = anchor(detailUrl, { equipmentLink: item + ':' + id + ':recommendation:0' });
    const source = visit({ href: toolUrl, game, links: [profile, recommendation], row, storage, navigationEntries: modern && [baseEntry] });
    source.click(recommendation, { ctrlKey: true });
    assert.equal(storage.size, 0, 'a modified click cannot create a source for the new tab');
    source.click(anchor(detailUrl));
    assert.equal(storage.size, 0, 'only actual equipment result links create a source');
    source.click(recommendation);
    assert.equal(JSON.parse(storage.get(storageKey)).href, toolUrl);
    assert.equal(source.history.state[game + 'Return'].equipmentLink, recommendation.dataset.equipmentLink);
    assert.equal(source.history.state[game + 'Return'].containerScroll[0][1], 180);

    const back = anchor(origin + 'games/' + game + '/index.html', { back: true });
    const destination = visit({ href: detailUrl, game, back, storage,
      navigationEntries: modern && [baseEntry, { url: detailUrl, key: 'detail', index: 1 }] });
    assert.equal(back.href, toolUrl);
    assert.equal(back.textContent, '← 장비 역검색으로');
    assert.equal(destination.click(back).defaultPrevented, true);
    if (modern) assert.equal(destination.actions.traverse, 'tool');
    else assert.equal(destination.actions.back, true);

    // Cold back-forward navigation, not BFCache. The URL restores the result cards before pageshow.
    const recAfter = anchor(detailUrl, { equipmentLink: recommendation.dataset.equipmentLink, top: 205 });
    const portraitAfter = anchor(detailUrl, { equipmentLink: profile.dataset.equipmentLink, top: 250 });
    const rowAfter = { scrollLeft: 0, scrollTop: 0 };
    const revisited = visit({ href: toolUrl, game, links: [recAfter, portraitAfter], row: rowAfter, storage,
      startingState: source.history.state, type: 'back_forward', navigationEntries: modern && [baseEntry] });
    revisited.listeners.pageshow({ persisted: false });
    assert.equal(recAfter.focusOptions?.preventScroll, true, 'recommendation wins over a portrait with the same URL, even after reordering');
    assert.equal(portraitAfter.focusOptions, undefined);
    assert.equal(revisited.actions.scrollTo.top, 380);
    assert.equal(rowAfter.scrollTop, 180);

    const isolated = anchor(origin + 'games/' + game + '/index.html', { back: true });
    visit({ href: detailUrl, game, back: isolated, storage: new Map() });
    assert.equal(isolated.href, origin + 'games/' + game + '/index.html', 'direct guide arrivals retain their original back link');
  }
}

console.log('PASS 장비 역검색 → 육성 → 검색 복귀, 새 탭 격리, 뒤로가기 재생성, 정확한 추천 링크 초점과 스크롤');
