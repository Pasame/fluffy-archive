const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const {
  bossAtlasPath, bossAtlasAppearances, activeAppearances, bossAtlasRoutes, bossAtlasPage, bossDetailPage,
  bossDetailPath, bossEncounterPath, listedBosses, orderedBosses,
} = require('../site/zzz-boss-atlas.cjs');
const roster = require('../site/zzz-agents.json');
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

test('12월 18일 강습은 일정의 시작과 동시에 네 방이 바뀌고 기르타블리르 두 종류를 구별한다', () => {
  const recommendations = load();
  const id = 'zzz-34-deadly-assault-20261218';
  const rotation = recommendations.rotations.find(row => row.id === id);
  const event = require('../site/calendar.json').events.find(row => row.id === id);
  assert.deepEqual([event.game, event.type, event.start, event.end],
    ['zzz', 'endgame', '2026-12-18T05:00:00+09:00', '2027-01-01T05:00:00+09:00']);
  assert.deepEqual([rotation.start, rotation.end], [event.start, event.end]);
  assert.deepEqual(event.rewards.map(r => [r.id, r.quantity]), [['zzz-polychrome', 300]]);
  const appearances = bossAtlasAppearances(recommendations);
  const start = Date.parse(event.start);
  const active = activeAppearances(appearances, start);
  assert.equal(active.length, 7);
  assert.deepEqual(active.filter(r => r.kind !== 'shiyu').map(r => [r.slot, r.bossId]), [
    ['trial-1', 'newborn-chain'], ['trial-2', 'enemy-30042'], ['trial-3', 'enemy-40006'], ['despair-1', 'enemy-40014'],
  ]);
  assert.deepEqual(rotation.encounters.map(r => [r.bossAffinity.weaknesses, r.bossAffinity.resistances]), [
    [['불'], ['얼음']], [['얼음', '물리', '바람'], ['전기']], [['바람'], []], [['불', '전기'], []],
  ]);
  const routes = bossAtlasRoutes(recommendations);
  for (const fight of rotation.encounters) {
    assert.equal(routes.get(fight.id), bossEncounterPath(fight.bossId, fight.id));
    assert.ok(fight.affinityVerified && fight.affinitySources.length && fight.recommendations.length);
    assert.ok(fight.effects.length === 3 && fight.effectMode === 'choose-one');
    const shown = when => activeAppearances(appearances, when).some(row => row.encounterId === fight.id);
    assert.ok(!shown(start - 1) && shown(start) && shown(Date.parse(event.end) - 1) && !shown(Date.parse(event.end)));
  }
});

test('다른 회차 갱신으로 시유의 확인일이나 당시 교체 후보가 바뀌지 않는다', () => {
  const atlasData = structuredClone(require('../site/zzz-boss-atlas-rotations.json'));
  const id = 'zzz-34-shiyu-defense-20261211';
  const shiyu = atlasData.rotations.find(r => r.id === id);
  const snapshot = () => loadRecommendations({ atlasData }).rotations.find(r => r.id === id);
  const before = snapshot();
  atlasData.verifiedAt = '2027-01-01T05:00:00+09:00';
  assert.deepEqual(snapshot(), before);
  shiyu.sources.push('da34-2-guide');
  assert.throws(snapshot, /확인 기준 이후 출처 da34-2-guide/);
  shiyu.verifiedAt = '2027-01-01T05:00:01+09:00';
  assert.throws(snapshot, /회차 확인 시각이 도감 확인 시각보다 늦습니다/);
});

test('개방 시각은 포함하고 종료 시각은 제외하며 겹치는 출현과 난이도를 보존한다', () => {
  const candidates = bossAtlasAppearances({
    rotations: [
      { mode: 'deadly-assault', start: '2026-12-02T05:00:00+09:00', end: '2026-12-18T05:00:00+09:00', encounters: [
        { id: 'battle-a', bossId: 'same', difficulty: '시련', position: 3 },
        { id: 'battle-b', bossId: 'same', difficulty: '절망', position: 1 },
      ] },
      { mode: 'shiyu-defense', start: '2026-11-27T05:00:00+09:00', end: '2026-12-11T05:00:00+09:00', encounters: [
        { id: 'battle-c', bossId: 'same', frontier: 6, room: 1 },
        { id: 'skip-earlier', bossId: 'same', frontier: 5, room: 1 },
        { id: 'skip-no-boss', bossId: null, frontier: 6, room: 2 },
      ] },
    ],
  });
  const at = value => activeAppearances(candidates, Date.parse(value)).map(x => x.encounterId);
  assert.deepEqual(at('2026-12-02T04:59:59.999+09:00'), ['battle-c']);
  assert.deepEqual(at('2026-12-02T05:00:00+09:00'), ['battle-a', 'battle-b', 'battle-c']);
  assert.deepEqual(at('2026-12-11T05:00:00+09:00'), ['battle-a', 'battle-b']);
  assert.deepEqual(at('2026-12-18T05:00:00+09:00'), []);
  assert.deepEqual(candidates.map(item => item.slot), ['trial-3', 'despair-1', 'shiyu-1']);
});

test('확인된 한국 첫 출현을 버전·날짜 최신순으로, 같으면 한국 이름순으로 묶는다', () => {
  const bosses = [
    { id: 'unknown', gameId: '10', name: '가장 앞' },
    { id: 'two', gameId: '20', name: '마지막' },
    { id: 'earlier', gameId: '30', name: '가장 앞' },
    { id: 'latest-b', gameId: '40', name: '나중' },
    { id: 'latest-a', gameId: '50', name: '가장 앞' },
    { id: 'no-day', gameId: '60', name: '가장 앞' },
    { id: 'unbacked', gameId: '70', name: '하나' },
  ];
  const source = 'https://example.test/verified';
  const releases = {
    20: { version: '3.2', date: '2026-01-02', source },
    30: { version: '3.10', date: '2026-05-01', source },
    40: { version: '3.10', date: '2026-05-02', source },
    50: { version: '3.10', date: '2026-05-02', source },
    60: { version: '3.10', source },
    70: { version: '4.0' },
  };
  const ordered = orderedBosses(bosses, releases);
  assert.deepEqual(ordered.map(({ boss }) => boss.id), ['latest-a', 'latest-b', 'earlier', 'no-day', 'two', 'unknown', 'unbacked']);
  assert.ok(ordered.slice(-2).every(({ release }) => release === null));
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

test('3.4 시유 11전의 전후반, 방별 효과와 실제 보스 상성은 시즌 63 기록을 따른다', () => {
  const recommendations = load();
  const current = recommendations.rotations.find(row => row.id === 'zzz-34-shiyu-defense-20261211');
  const bosses = new Map(listedBosses(recommendations).map(boss => [boss.id, boss]));
  const fights = current.encounters;
  assert.deepEqual(fights.map(row => row.id.slice('sd-20261211-'.length)), [
    '1-front', '1-back', '2-front', '2-back', '3-front', '3-back',
    '4-front', '4-back', '5-1', '5-2', '5-3',
  ]);
  assert.ok(fights.slice(0, 6).every(row => row.bossId === null && row.otherEnemies.length));
  assert.deepEqual(fights.map(row => row.effects.map(effect => effect.name).join('/')),
    [...Array(9).fill('갑옷을 녹이는 칼날'), '잉걸불 연쇄', '강풍 돌파']);
  assert.deepEqual(fights.slice(6).map(row => [bosses.get(row.bossId).gameId,
    row.bossAffinity.weaknesses, row.bossAffinity.resistances]), [
    ['30039', ['불', '얼음'], ['전기']], ['30027', ['전기'], ['얼음']],
    ['30056', ['불', '전기'], ['얼음']], ['930169', ['불', '에테르'], ['얼음']],
    ['30048', ['얼음', '바람'], ['에테르']],
  ]);
  assert.ok(fights.slice(6).every(row => row.affinityVerified && row.affinitySources.length));
  assert.ok(fights.slice(8).every(row => row.recommendations.every(rec =>
    rec.evidence === 'clear' && rec.sources.some(source => source.url.startsWith('https://www.youtube.com/watch?v=')))));
  assert.ok(bosses.get('enemy-30056').contents.includes('시유 방어전'));
  for (const boss of bosses.values()) assert.doesNotMatch(boss.contentNote ?? '', /스테이지를 특정할 자료는 미확인/);
  const rows = bossAtlasAppearances(recommendations);
  const at = time => activeAppearances(rows, time).filter(row => row.kind === 'shiyu').map(row => row.encounterId);
  assert.deepEqual(at(Date.parse(current.start) - 1), ['sd-20261127-5-1', 'sd-20261127-5-2', 'sd-20261127-5-3']);
  assert.deepEqual(at(Date.parse(current.start)), ['sd-20261211-5-1', 'sd-20261211-5-2', 'sd-20261211-5-3']);
  assert.deepEqual(at(Date.parse(current.end)), ['sd-20261225-5-1', 'sd-20261225-5-2', 'sd-20261225-5-3']);
});

test('시유 시즌 64는 11전과 방별 고정 효과를 연결하고 감전 조건을 약점과 구분한다', () => {
  const recommendations = load();
  const season = recommendations.rotations.find(row => row.id === 'zzz-34-shiyu-defense-20261225');
  assert.deepEqual(season.encounters.map(row => row.id), [
    ...[1,2,3,4].flatMap(n => ['front','back'].map(side => 'sd-20261225-' + n + '-' + side)),
    'sd-20261225-5-1','sd-20261225-5-2','sd-20261225-5-3'
  ]);
  assert.deepEqual(season.encounters.map(row => row.effects.map(effect => effect.name).join('/')),
    [...Array(8).fill('극염의 지옥'), '혼란의 뇌전', '극염의 지옥', '괴멸과 숨결']);
  assert.deepEqual(season.encounters.slice(6).map(row => [row.bossId, row.bossAffinity.weaknesses, row.bossAffinity.resistances]), [
    ['enemy-30050', ['바람','전기'], ['얼음']], ['enemy-30035', ['물리','전기'], ['에테르']],
    ['enemy-30015', ['물리','에테르'], ['불']], ['enemy-30056', ['불','전기'], ['얼음']],
    ['miasmic-thracian', ['에테르','바람'], ['전기']]
  ]);
  assert.match(season.encounters[8].effects[0].description, /감전/);
  assert.ok(season.encounters.slice(0, 8).every(row => row.recommendations.length && row.recommendations.every(rec => rec.evidence === 'interaction')));
  for (const room of season.encounters.slice(8)) {
    assert.equal(room.recommendations[0].evidence, 'clear');
    assert.ok(room.recommendations[0].sources.some(src => src.url.includes('guildmeta.com/zenless-zone-zero/endgame/shiyu-defense')));
  }
  const expired = activeAppearances(bossAtlasAppearances(recommendations), Date.parse(season.end));
  assert.ok(!expired.some(row => row.encounterId.startsWith('sd-20261225-')));
});

test('시유는 최신 회차의 지점부터 보여 주고 이전 보스·전투 북마크를 보존한다', () => {
  const recommendations = load();
  assert.equal(bossAtlasRoutes(recommendations).get('scorched-phaethon'), bossDetailPath('scorched-phaethon'));
  assert.equal(bossAtlasRoutes(recommendations).get('da-20261120-trial-3'),
    bossEncounterPath('scorched-phaethon', 'da-20261120-trial-3'));
  assert.equal(bossEncounterPath(null, 'sd-20261127-1-front'), bossAtlasPath + '#sd-20261127-1-front');
  const html = bossAtlasPage({ recommendations, agents: roster.agents, prefix: '../../../', escape });
  assert.match(html, /class="zzz-boss-grid zzz-atlas-grid"/);
  assert.match(html, /<section hidden class="zzz-atlas-current"[^>]*data-zzz-current-section/);
  assert.match(html, /id="zzz-history-title">출현 기록/);
  assert.deepEqual([...html.matchAll(/data-zzz-current-slot="([^"]+)"/g)].map(match => match[1]),
    ['shiyu-1', 'shiyu-2', 'shiyu-3', 'trial-1', 'trial-2', 'trial-3', 'despair-1']);
  assert.ok(html.indexOf('data-zzz-boss-search') < html.indexOf('data-zzz-boss-positions'));
  assert.ok(html.indexOf('data-zzz-boss-active') < html.indexOf('data-zzz-boss-card'));
  for (const { bossId, encounterId } of activeAppearances(bossAtlasAppearances(recommendations), day)) {
    assert.equal([...html.matchAll(new RegExp('<li data-zzz-boss-card[^>]* id="' + bossId + '">', 'g'))].length, 1);
    assert.ok(html.includes('href="../../../' + bossEncounterPath(bossId, encounterId) + '" hidden data-zzz-current-card'));
  }
  const positions = html.match(/<details class="zzz-stage-index"[\s\S]*?<\/details>/)[0];
  assert.ok(positions.indexOf('#sd-20261211-1-front') < positions.indexOf('#sd-20261127-1-front'));
  const shiyu = recommendations.rotations.filter(rotation => rotation.mode === 'shiyu-defense');
  for (const encounter of shiyu.flatMap(row => row.encounters)) {
    const href = encounter.bossId ? '../../../' + bossEncounterPath(encounter.bossId, encounter.id) : '#' + encounter.id;
    assert.ok(positions.includes('href="' + href + '"'), href);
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
  assert.ok(html.indexOf('이번 위험한 강습전') < html.indexOf('도감 고정 상성'));
  assert.ok(html.indexOf('도감 고정 상성') < html.indexOf('대응'));
  assert.ok(html.indexOf('대응') < html.indexOf('출현 회차와 편성'));
  assert.match(html, /id="da-20261202-despair-1"/);
  const anchored = html.slice(html.indexOf('id="da-20261202-despair-1"'));
  assert.match(anchored, /실제 보스 약점<\/dt><dd>.*불<\/span><\/dd>/);
  assert.match(anchored, /실제 보스 저항<\/dt><dd>없음<\/dd>/);
  assert.match(html, /32,329점/);
});

test('미확인 고정 상성은 없음으로 보이지 않는다', () => {
  const recommendations = { bosses: [{ id: 'unknown', name: '미확인 보스', weaknesses: null, tips: [] }] };
  const html = bossDetailPage({ recommendations, agents: [], prefix: '../../../../', escape, bossId: 'unknown' });
  assert.match(html, /<dt>고정 약점<\/dt><dd>미확인<\/dd>/);
  assert.match(html, /<dt>고정 저항<\/dt><dd>미확인<\/dd>/);
  assert.match(html, /등록된 시유 방어전·위험한 강습전 회차 편성이 없습니다/);
});

test('시유 마지막 방의 약점·저항은 단계 권장 속성 앞에, 미확인 과거 강습은 미확인으로 표시한다', () => {
  const options = { recommendations: load(), agents: roster.agents, prefix: '../../../../', escape };
  const shiyu = bossDetailPage({ ...options, bossId: 'miasmic-terror-raptor' }).split('id="sd-20261127-5-2"')[1];
  assert.ok(shiyu.indexOf('실제 보스 약점') >= 0);
  assert.ok(shiyu.indexOf('실제 보스 약점') < shiyu.indexOf('지점 권장 속성'));
  assert.match(shiyu, /실제 보스 약점<\/dt><dd>.*불.*전기.*<\/dd>/);
  assert.match(shiyu, /실제 보스 저항<\/dt><dd>.*에테르.*<\/dd>/);
  const previousTrial = options.recommendations.rotations.flatMap(rotation => rotation.encounters)
    .find(encounter => encounter.id === 'da-20261120-trial-3');
  assert.equal(previousTrial.affinityVerified, false);
  assert.deepEqual(previousTrial.bossAffinity, { weaknesses: ['얼음', '바람'], resistances: ['물리'] });
  const past = bossDetailPage({ ...options, bossId: 'scorched-phaethon' }).split('id="da-20261120-trial-3"')[1];
  assert.match(past, /실제 보스 약점<\/dt><dd>미확인<\/dd>/);
  assert.match(past, /실제 보스 저항<\/dt><dd>미확인<\/dd>/);
});

test('검색·현재 토글·URL이 교차하고 열린 탭에서 마지막 출현 종료 때만 역사 카드가 돌아온다', () => {
  const url = new URL('https://example.test/games/zzz/bosses/index.html');
  const events = {};
  const searchEvents = {};
  const toggleEvents = {};
  let clock = day;
  let scheduled;
  const search = { value: '', addEventListener: (name, handler) => { searchEvents[name] = handler; } };
  const toggle = { checked: true, addEventListener: (name, handler) => { toggleEvents[name] = handler; } };
  const count = { textContent: '' };
  const empty = {};
  const label = { hidden: true };
  const current = { hidden: true };
  const archive = {};
  const candidate = (id, names, start, end) => ({
    dataset: { zzzAppearance: (day + start) + ' ' + (day + end), zzzBossLink: id, search: names }, hidden: true,
  });
  const hit = candidate('new', '융합·쿠사리쿠|Integrated', 0, 10);
  const hitAnotherMode = candidate('new', '융합·쿠사리쿠|Integrated', -10, 20);
  const oldOverlap = candidate('old', '쿠사리쿠|Kusarikku', -10, 10);
  const makeSlot = (...links) => ({ querySelectorAll: () => links, querySelector: () => ({}) });
  const slots = [makeSlot(hit, oldOverlap), makeSlot(hitAnotherMode)];
  const cards = [
    { id: 'old', dataset: { search: '쿠사리쿠|Kusarikku' } },
    { id: 'new', dataset: { search: '융합·쿠사리쿠|Integrated' } },
    { id: 'other', dataset: { search: '제인 도' } },
  ];
  const group = { querySelectorAll: () => cards };
  const elements = new Map([
    ['[data-zzz-boss-search]', search], ['[data-zzz-boss-active]', toggle], ['[data-zzz-boss-toggle-label]', label],
    ['[data-zzz-boss-count]', count], ['[data-zzz-boss-empty]', empty],
    ['[data-zzz-current-section]', current], ['[data-zzz-boss-history]', archive],
  ]);
  const lists = new Map([
    ['[data-zzz-current-slot]', slots], ['[data-zzz-boss-group]', [group]],
  ]);
  const context = {
    document: {
      querySelector: key => elements.get(key),
      querySelectorAll: key => lists.get(key) || [],
      addEventListener() {},
    },
    window: { addEventListener: (name, handler) => { events[name] = handler; } },
    URL, URLSearchParams, Date: { now: () => clock },
    location: url, history: { state: { preserved: true }, replaceState(state, _, next) { assert.equal(state.preserved, true); url.href = next.href; } },
    setTimeout(handler) { scheduled = handler; return 1; },
    clearTimeout() {},
  };
  vm.runInNewContext(readFileSync(require.resolve('../site/zzz-bosses.js'), 'utf8'), context);
  assert.equal(toggle.checked, false);
  assert.equal(label.hidden, false);
  assert.equal(count.textContent, '3종');
  assert.equal(current.hidden, false);
  assert.equal(oldOverlap.hidden, true);
  assert.equal(hit.hidden, false);
  assert.equal(hitAnotherMode.hidden, false);
  assert.equal(cards[0].hidden, false);
  assert.equal(cards[1].hidden, true);

  search.value = 'Kusarikku';
  toggle.checked = true;
  toggleEvents.change();
  assert.equal(count.textContent, '0종');
  assert.equal(oldOverlap.hidden, true, '검색으로 최신 슬롯을 구 회차 후보로 대체하지 않는다');

  search.value = 'ㅋㅅㄹㅋ';
  toggle.checked = false;
  searchEvents.input();
  assert.equal(count.textContent, '2종');
  assert.equal(url.searchParams.get('q'), 'ㅋㅅㄹㅋ');
  toggle.checked = true;
  toggleEvents.change();
  assert.equal(count.textContent, '1종');
  assert.equal(archive.hidden, true);
  assert.equal(url.searchParams.get('current'), '1');
  url.searchParams.delete('current');
  events.popstate();
  assert.equal(toggle.checked, false);
  assert.equal(count.textContent, '2종');
  clock += 10;
  scheduled();
  assert.equal(hit.hidden, true);
  assert.equal(hitAnotherMode.hidden, false);
  assert.equal(cards[1].hidden, true);
  clock += 10;
  events.pageshow({ persisted: true });
  assert.equal(current.hidden, true);
  assert.equal(hitAnotherMode.hidden, true);
  assert.equal(cards[1].hidden, false);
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
  vm.runInNewContext(readFileSync(require.resolve('../site/zzz-bosses.js'), 'utf8'), context);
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
  const audit = require('../qa/zzz-boss-encounter-evidence.json');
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
