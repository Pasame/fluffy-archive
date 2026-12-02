const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { loadRecommendations } = require('./site/zzz-recommendation-data.cjs');
const {
  bossAtlasPath, bossAtlasAppearances, activeAppearances, bossAtlasRoutes, bossAtlasPage, bossDetailPage,
  bossDetailPath, bossEncounterPath, listedBosses,
} = require('./site/zzz-boss-atlas.cjs');
const roster = require('./site/zzz-agents.json');
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const load = () => loadRecommendations();
const day = Date.parse('2026-12-03T12:00:00+09:00');

test('현행 시유 마지막 세 방과 강습 시련·절망에만 배지를 준다', () => {
  const current = activeAppearances(bossAtlasAppearances(load()), day);
  assert.deepEqual(Object.fromEntries(current.map(({ bossId, kind }) => [bossId, kind])), {
    conqueror: 'shiyu',
    'miasmic-terror-raptor': 'shiyu',
    'miasmic-thracian': 'shiyu',
    'newborn-chain': 'trial',
    'scorched-phaethon': 'trial',
    'enemy-40012': 'trial',
    'integrated-kusarikku': 'despair',
  });
  assert.equal(current.some(({ bossId }) => bossId === 'haytor' || bossId === 'airspace-sentinel'), false);
});

test('개방 시각은 포함하고 종료 시각은 제외하며 겹치는 출현과 난이도를 보존한다', () => {
  const candidates = bossAtlasAppearances({
    rotations: [
      { mode: 'deadly-assault', start: '2026-12-02T05:00:00+09:00', end: '2026-12-18T05:00:00+09:00', encounters: [
        { id: 'battle-a', bossId: 'same', difficulty: '시련' },
        { id: 'battle-b', bossId: 'same', difficulty: '절망' },
      ] },
      { mode: 'shiyu-defense', start: '2026-11-27T05:00:00+09:00', end: '2026-12-11T05:00:00+09:00', encounters: [
        { id: 'battle-c', bossId: 'same', frontier: 5 },
        { id: 'skip-fourth', bossId: 'same', frontier: 4 },
        { id: 'skip-no-boss', bossId: null, frontier: 5 },
      ] },
    ],
  });
  const at = value => activeAppearances(candidates, Date.parse(value)).map(x => x.encounterId);
  assert.deepEqual(at('2026-12-02T04:59:59.999+09:00'), ['battle-c']);
  assert.deepEqual(at('2026-12-02T05:00:00+09:00'), ['battle-a', 'battle-b', 'battle-c']);
  assert.deepEqual(at('2026-12-11T05:00:00+09:00'), ['battle-a', 'battle-b']);
  assert.deepEqual(at('2026-12-18T05:00:00+09:00'), []);
});

test('확인된 과거·현재 출현만 기본 목록에 들어가고 스토리 제인은 레거시로만 연결한다', () => {
  const recommendations = load();
  const included = new Set(listedBosses(recommendations).map(boss => boss.id));
  for (const includedId of ['haytor', 'scorched-phaethon', 'enemy-930175', 'enemy-300372', 'enemy-30046', 'enemy-30021', 'enemy-200072', 'enemy-200092']) {
    assert.ok(included.has(includedId), includedId);
  }
  for (const notIncluded of ['enemy-30022', 'enemy-30014', 'enemy-200093', 'enemy-40016', 'enemy-40017', 'rewritten-truvia']) {
    assert.equal(included.has(notIncluded), false, notIncluded);
  }
  assert.equal(bossAtlasRoutes(recommendations).get('enemy-30022'), bossDetailPath('enemy-30022'));
});

test('시유 기존 11전과 이전 보스·전투 북마크가 새 주소에 연결된다', () => {
  const recommendations = load();
  assert.equal(bossAtlasRoutes(recommendations).get('scorched-phaethon'), bossDetailPath('scorched-phaethon'));
  assert.equal(bossAtlasRoutes(recommendations).get('da-20261120-trial-3'),
    bossEncounterPath('scorched-phaethon', 'da-20261120-trial-3'));
  assert.equal(bossEncounterPath(null, 'sd-20261127-1-front'), bossAtlasPath + '#sd-20261127-1-front');
  const html = bossAtlasPage({ recommendations, agents: roster.agents, prefix: '../../../', escape });
  assert.equal(html.match(/class="zzz-boss-grid zzz-atlas-grid"/g)?.length, 1);
  assert.doesNotMatch(html, /data-zzz-boss-current|data-zzz-current-card/);
  assert.ok(html.indexOf('data-zzz-boss-search') < html.indexOf('data-zzz-boss-positions'));
  assert.ok(html.indexOf('data-zzz-boss-active') < html.indexOf('data-zzz-boss-card'));
  for (const { bossId } of activeAppearances(bossAtlasAppearances(recommendations), day)) {
    assert.equal([...html.matchAll(new RegExp('data-zzz-boss-link="' + bossId + '"', 'g'))].length, 1);
  }
  const shiyu = recommendations.rotations.find(rotation => rotation.mode === 'shiyu-defense');
  assert.equal(shiyu.encounters.length, 11);
  for (const encounter of shiyu.encounters) {
    const href = encounter.bossId ? '../../../' + bossEncounterPath(encounter.bossId, encounter.id) : '#' + encounter.id;
    assert.ok(html.includes('href="' + href + '"'), href);
    if (!encounter.bossId) assert.ok(html.includes('id="' + encounter.id + '"'), href);
  }
  assert.doesNotMatch(html, /시유5|시유 방어전 5/);
});

test('상세에서 도감 고정 중립과 이번 절망의 불 약점을 분리하고 현재 상성은 종료 키를 가진다', () => {
  const bossId = 'integrated-kusarikku';
  const recommendations = load();
  const boss = recommendations.bosses.find(item => item.id === bossId);
  assert.deepEqual(boss.weaknesses, []);
  const current = recommendations.rotations.find(rotation => rotation.version === '3.4').encounters.find(encounter => encounter.bossId === bossId);
  assert.deepEqual(current.bossAffinity, { weaknesses: ['불'], resistances: [] });
  assert.equal(current.affinityVerified, true);
  const html = bossDetailPage({ recommendations, agents: roster.agents, prefix: '../../../../', escape, bossId });
  assert.match(html, /<dt>고정 약점<\/dt><dd>없음<\/dd>/);
  assert.match(html, /<dt>고정 저항<\/dt><dd>없음<\/dd>/);
  assert.match(html, /이번 위험한 강습전.*절망 1.*<dt>실제 보스 약점<\/dt><dd>.*불/s);
  assert.match(html, /<dt>실제 보스 저항<\/dt><dd>없음<\/dd>/);
  assert.ok(html.indexOf('도감 고정 상성') < html.indexOf('대응'));
  assert.ok(html.indexOf('대응') < html.indexOf('출현 회차와 편성'));
  assert.match(html, /id="da-20261202-despair-1"/);
  assert.match(html, /32,329점/);
});

test('미확인 고정 상성은 없음으로 보이지 않는다', () => {
  const recommendations = { bosses: [{ id: 'unknown', name: '미확인 보스', weaknesses: null, tips: [] }] };
  const html = bossDetailPage({ recommendations, agents: [], prefix: '../../../../', escape, bossId: 'unknown' });
  assert.match(html, /<dt>고정 약점<\/dt><dd>미확인<\/dd>/);
  assert.match(html, /<dt>고정 저항<\/dt><dd>미확인<\/dd>/);
  assert.match(html, /등록된 시유 방어전·위험한 강습전 회차 편성이 없습니다/);
});

test('검색어와 현재 토글은 교집합이며 기본 해제, URL과 popstate로 복원된다', () => {
  const url = new URL('https://example.test/games/zzz/bosses/index.html');
  const events = {};
  const searchEvents = {};
  const toggleEvents = {};
  const search = { value: '', addEventListener: (name, handler) => { searchEvents[name] = handler; } };
  const toggle = { checked: true, addEventListener: (name, handler) => { toggleEvents[name] = handler; } };
  const count = { textContent: '' };
  const empty = {};
  const label = { hidden: true };
  const hit = { dataset: { zzzAppearance: (day - 10) + ' ' + (day + 10) }, hidden: true };
  const miss = { dataset: { zzzAppearance: (day - 10) + ' ' + day }, hidden: true };
  const cards = [
    { dataset: { search: '쿠사리쿠|Kusarikku' }, querySelectorAll: () => [miss] },
    { dataset: { search: '융합·쿠사리쿠|Integrated' }, querySelectorAll: () => [hit] },
    { dataset: { search: '제인 도' }, querySelectorAll: () => [] },
  ];
  const elements = new Map([
    ['[data-zzz-boss-search]', search], ['[data-zzz-boss-active]', toggle], ['[data-zzz-boss-toggle-label]', label],
    ['[data-zzz-boss-count]', count], ['[data-zzz-boss-empty]', empty],
  ]);
  const context = {
    document: {
      querySelector: key => elements.get(key),
      querySelectorAll: key => key === '[data-zzz-appearance]' ? [hit, miss] : key === '[data-zzz-boss-card]' ? cards : [],
      addEventListener() {},
    },
    window: { addEventListener: (name, handler) => { events[name] = handler; } },
    URL, URLSearchParams, Date: { now: () => day },
    location: url, history: { state: { preserved: true }, replaceState(state, _, next) { assert.equal(state.preserved, true); url.href = next.href; } },
    setTimeout: () => 1, clearTimeout() {},
  };
  vm.runInNewContext(readFileSync(require.resolve('./site/zzz-bosses.js'), 'utf8'), context);
  assert.equal(toggle.checked, false);
  assert.equal(label.hidden, false);
  assert.equal(count.textContent, '3종');
  search.value = 'ㅋㅅㄹㅋ';
  searchEvents.input();
  assert.equal(count.textContent, '2종');
  assert.equal(url.searchParams.get('q'), 'ㅋㅅㄹㅋ');
  toggle.checked = true;
  toggleEvents.change();
  assert.equal(count.textContent, '1종');
  assert.equal(cards[0].hidden, true);
  assert.equal(cards[1].hidden, false);
  assert.equal(url.searchParams.get('current'), '1');
  url.searchParams.delete('current');
  events.popstate();
  assert.equal(toggle.checked, false);
  assert.equal(count.textContent, '2종');
});

test('기존 전투 해시는 상세의 해당 회차로 가며 목록 조건을 유지한다', () => {
  const location = new URL('https://example.test/archive/games/zzz/bosses/index.html?q=%EC%BF%A0&current=1#da-20261120-trial-3');
  let redirected;
  location.replace = href => { redirected = href; };
  const routes = { textContent: JSON.stringify({
    'da-20261120-trial-3': '../../../games/zzz/bosses/scorched-phaethon/index.html#da-20261120-trial-3',
  }) };
  const context = {
    document: {
      querySelector: key => key === '[data-zzz-boss-routes]' ? routes : undefined,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: { addEventListener() {} },
    URL, URLSearchParams, Date, location,
    setTimeout: () => 1, clearTimeout() {},
  };
  vm.runInNewContext(readFileSync(require.resolve('./site/zzz-bosses.js'), 'utf8'), context);
  assert.equal(redirected, 'https://example.test/archive/games/zzz/bosses/scorched-phaethon/index.html?q=%EC%BF%A0&current=1#da-20261120-trial-3');
});

test('마스터 도감의 모드 표시는 보스 목록의 독립 근거가 될 수 없다', () => {
  const recommendations = {
    bosses: [
      { id: 'tag-only', contents: ['시유 방어전', '위험한 강습전'] },
      { id: 'history', contents: [] },
      { id: 'rotation', contents: ['스토리'] },
      { id: 'wrong-mode', contents: ['위험한 강습전'] },
    ],
    bossHistory: [{ bossId: 'history', mode: 'shiyu-defense' }, { bossId: 'wrong-mode', mode: 'story' }],
    rotations: [{ mode: 'deadly-assault', encounters: [{ bossId: 'rotation' }] }],
  };
  assert.deepEqual(listedBosses(recommendations).map(boss => boss.id), ['history', 'rotation']);
});

test('독립 실제 전투 감사의 정확한 개체·모드 및 원출처가 공개 목록 근거에 모두 연결된다', () => {
  const recommendations = load();
  const audit = require('./qa/zzz-boss-encounter-evidence.json');
  const byGameId = new Map(recommendations.bosses.map(boss => [boss.gameId, boss]));
  const byBossMode = new Map(recommendations.bossHistory.map(row => [row.bossId + '/' + row.mode, row]));
  const evidence = [
    ...audit.structuredShiyu.map(row => ({ ...row, mode: 'shiyu-defense', sources: [row.source] })),
    ...audit.structuredDeadlyAssault.map(row => ({ ...row, mode: 'deadly-assault', sources: [row.source] })),
    ...audit.additional,
  ];
  for (const { gameId, mode, sources } of evidence) {
    const boss = byGameId.get(gameId);
    assert.ok(boss, gameId);
    const entry = byBossMode.get(boss.id + '/' + mode);
    assert.ok(entry?.sources.length, gameId + '/' + mode);
    for (const url of sources) assert.ok(entry.sources.some(source => source.url === url), gameId + '/' + url);
  }
  const listed = new Set(listedBosses(recommendations).map(boss => boss.gameId));
  assert.equal(listed.has('300062'), true, '시유 안정 10지점 영상 속 검정·보라 개체');
  for (const { gameId: unverified } of audit.notVerified) {
    assert.equal(listed.has(unverified), false);
    assert.ok(byGameId.has(unverified), unverified + ' 직접 주소는 유지해야 한다.');
  }
});
