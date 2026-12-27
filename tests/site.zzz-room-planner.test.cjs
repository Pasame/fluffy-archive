const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { lastPlayableMinute } = require('../site/zzz-boss-teams.cjs');

test('회차의 종료 경계와 마지막 플레이 가능 분을 구분하고 자정에 전날로 넘긴다', () => {
  assert.equal(lastPlayableMinute('2027-01-08T05:00:00+09:00'), '2027-01-08T04:59:00+09:00');
  assert.equal(lastPlayableMinute('2027-01-01T00:00:00+09:00'), '2026-12-31T23:59:00+09:00');
  assert.equal(lastPlayableMinute('2027-01-01'), '2026-12-31');
});
const { agents } = require('../site/zzz-agents.json');
const { bossAtlasPage, bossDetailPage, bossEncounterPath } = require('../site/zzz-boss-atlas.cjs');
const { buildRoomPlannerData } = require('../site/zzz-room-planner.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { activeRotation, nextBoundary, solveRotation, pickDespair } = require('../site/zzz-room-planner.js');

const recommendations = loadRecommendations();
const prefix = '../../../';
const options = {
  recommendations, agents, prefix, escape: value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
  encounterHref: (boss, fight) => prefix + bossEncounterPath(boss, fight),
};
const data = buildRoomPlannerData(options);
const now = Date.parse('2026-12-09T12:00:00+09:00');
const shiyu = activeRotation(data.rotations, 'shiyu', now);
const trial = activeRotation(data.rotations, 'trial', now);
const ids = picks => picks.map(({ team, bangboo }) => [team.id, bangboo.id]);

test('같은 방에서 제목과 기록 분류가 같은 팀은 달라지는 멤버로 구분한다', () => {
  const rooms = data.rotations.flatMap(round => [...round.rooms, round.despair].filter(Boolean));
  const room = rooms.find(row => row.id === 'sd-20261211-5-3');
  assert.deepEqual(room.teams.filter(team => team.name === '세베리안 그로기 집중' && !team.direct)
    .map(team => team.choice).sort(), ['귤복복·아스트라','트리거·리나']);
  for (const room of rooms) {
    const labels = room.teams.map(team => [team.direct, team.choice || team.name].join(':'));
    assert.equal(new Set(labels).size, labels.length, room.id);
  }
});

test('12/09 실제 회차의 첫 추천 중복을 피하면서 9명과 서로 다른 방부 3마리를 배정한다', () => {
  assert.deepEqual(shiyu.rooms.map(room => room.id), ['sd-20261127-5-1', 'sd-20261127-5-2', 'sd-20261127-5-3']);
  assert.deepEqual(trial.rooms.map(room => room.id), ['da-20261202-trial-1', 'da-20261202-trial-2', 'da-20261202-trial-3']);
  const base = new Map(recommendations.teams.map(team => [team.id, team]));
  for (const round of [shiyu, trial]) {
    const first = round.rooms.flatMap(room => room.teams[0].members);
    assert.ok(new Set(first).size < 9, round.id);
    const { picks, failure } = solveRotation(round);
    assert.equal(failure, '');
    assert.equal(new Set(picks.flatMap(pick => pick.team.members)).size, 9);
    assert.equal(new Set(picks.map(pick => pick.bangboo.id)).size, 3);
    picks.forEach(({ team, bangboo }, i) => {
      assert.ok(team.direct && team.sources.length, team.id);
      assert.deepEqual(team.members, base.get(team.id).members.map(member => member.agentId));
      assert.ok(round.rooms[i].teams.includes(team));
      const query = new URL(bangboo.href, 'https://localhost/games/zzz/bosses/').searchParams;
      assert.equal(query.get('party'), team.members.join(','));
      assert.ok(query.get('boos').split(',').includes(bangboo.id));
    });
  }
  assert.deepEqual(solveRotation(shiyu).picks.map(({ team }) => team.id), ['s0-aftershock', 'claret-sharp', 'angels']);
  assert.deepEqual(solveRotation(trial).picks.map(({ team }) => team.id), ['claret-norma', 'phoenix-triple', 'sunbringer-koleda-robin']);
});

test('절망은 이번 회차의 실전 편성만 쓰고 시련의 에이전트·방부를 그대로 재사용할 수 있다', () => {
  assert.equal(shiyu.despair, undefined);
  assert.equal(trial.despair.id, 'da-20261202-despair-1');
  assert.equal(trial.despair.boss, '융합·쿠사리쿠');
  const cases = [
    ['sunbringer-roxy-robin', '32,329', 'QcF3f0rcQmc'],
    ['phoenix-triple', '33,843', 'jI1ArFD2j38'],
    ['sunbringer-norma-robin', '31,364', 'wZcWkNBADgg'],
    ['sunbringer-claret-rina', '30,124', 'Ir2ajJnImdU'],
  ];
  assert.deepEqual(trial.despair.teams.map(({ id, reason, sources }) =>
    [id, reason.match(/[\d,]+(?=점)/)?.[0], new URL(sources[0].url).searchParams.get('v')]), cases);
  assert.ok(trial.despair.teams.every(team => team.direct));
  const initial = pickDespair(trial.despair);
  assert.equal(initial.team.id, 'sunbringer-roxy-robin');
  assert.equal(initial.locked, undefined);
  assert.equal(pickDespair(trial.despair, 'invalid').team.id, initial.team.id);
  const locked = pickDespair(trial.despair, 'phoenix-triple');
  const trialPicks = solveRotation(trial).picks;
  const chosenForTrial = trialPicks[1];
  assert.equal(locked.team, locked.locked);
  assert.deepEqual(locked.team.members, chosenForTrial.team.members);
  assert.ok(trialPicks.some(({ bangboo }) => bangboo.id === locked.bangboo.id));
  assert.ok(!locked.team.reason.includes('24,263'));
  assert.ok(!locked.team.reason.includes('32,013'));
  assert.equal(pickDespair({ teams: [] }), null);
});

test('직접 출전이 우선하고 고정한 팀은 바꾸지 않으며 중복 원인과 해제를 판정한다', () => {
  const substitute = solveRotation(trial, { 2: 'promeia-anomaly' });
  assert.deepEqual(substitute.picks.map(({ team }) => team.id), ['claret-norma', 'promeia-anomaly', 'sunbringer-koleda-robin']);
  assert.equal(substitute.picks[1].team.direct, false);
  assert.ok(substitute.picks[1].team.from && substitute.picks[1].team.reason);
  const both = solveRotation(trial, { 1: 'sunbringer-norma-robin', 3: 'sunbringer-koleda-robin' });
  assert.equal(both.picks, null);
  assert.equal(both.failure, 'locked-agents');
  assert.deepEqual(both.conflicts, ['1601', '1661']);
  assert.equal(both.locked[0].id, 'sunbringer-norma-robin');
  assert.equal(solveRotation(trial, { 1: 'sunbringer-roxy-robin' }).failure, 'agent-overlap');
  assert.deepEqual(ids(solveRotation(trial, { 3: 'sunbringer-koleda-robin' }).picks), ids(solveRotation(trial).picks));
  assert.deepEqual(ids(solveRotation(trial, { 1: 'unregistered-team' }).picks), ids(solveRotation(trial).picks));
});

test('방부가 겹치면 등록된 대체를 쓰고 불가능하면 원인별 빈 상태를 반환한다', () => {
  const buddy = id => ({ id });
  const team = (id, members, list, direct = true) => ({ id, members, direct, bangboos: list.map(buddy) });
  const a = team('a', ['1', '2', '3'], ['x']);
  const b = team('b', ['4', '5', '6'], ['x', 'y']);
  const c = team('c', ['7', '8', '9'], ['z']);
  const round = { rooms: [a, b, c].map((row, i) => ({ number: i + 1, teams: [row] })) };
  assert.deepEqual(ids(solveRotation(round).picks), [['a', 'x'], ['b', 'y'], ['c', 'z']]);
  b.bangboos = [buddy('x')];
  assert.equal(solveRotation(round).failure, 'bangboo-overlap');
  round.rooms[1].teams.push(team('b-alt', ['A', 'B', 'C'], ['y'], false));
  assert.deepEqual(ids(solveRotation(round).picks), [['a', 'x'], ['b-alt', 'y'], ['c', 'z']]);
  c.bangboos = [];
  assert.equal(solveRotation(round).failure, 'missing-bangboos');
  round.rooms[2].teams = [];
  const missing = solveRotation(round);
  assert.equal(missing.failure, 'missing-rooms');
  assert.deepEqual(missing.missing.map(room => room.number), [3]);
});

test('출처 없는 추천과 교체, 과거 회차에 승인되지 않은 교체는 제외하고 범용 후보를 채워넣지 않는다', () => {
  const modified = structuredClone(recommendations);
  const active = modified.rotations.find(round => round.id === trial.id);
  const current = active.encounters.find(encounter => encounter.id === trial.rooms[0].id);
  const candidate = current.recommendations.find(row => row.teamId === 'sunbringer-roxy-robin');
  const original = candidate.teamSnapshot || modified.teams.find(team => team.id === candidate.teamId);
  candidate.teamSnapshot = structuredClone(original);
  const removed = 'sunbringer-anby-nicole';
  candidate.teamSnapshot.variants = candidate.teamSnapshot.variants.filter(v => v.teamId !== removed);
  const one = candidate.teamSnapshot.members.flatMap(member => member.alternatives).find(v => v.teamId === 'sunbringer-trigger-robin');
  assert.ok(one);
  one.sources = [];
  current.recommendations.find(row => row.teamId === 'claret-norma').sources = [];
  active.encounters.find(encounter => encounter.id === trial.rooms[1].id).recommendations[0].sources = [];
  const compiled = buildRoomPlannerData({ ...options, recommendations: modified });
  const round = compiled.rotations.find(row => row.id === trial.id);
  assert.ok(!round.rooms[0].teams.some(row => [removed, 'sunbringer-trigger-robin', 'claret-norma', 'claret-sharp'].includes(row.id)));
  assert.equal(round.rooms[1].teams.length, 0);
  assert.equal(solveRotation(round).failure, 'missing-rooms');
});

test('KST 개방을 포함하고 종료를 제외하며 최신 시유·시련을 독립적으로 고른다', () => {
  const older = activeRotation(data.rotations, 'trial', trial.start - 1);
  assert.notEqual(older.id, trial.id);
  assert.equal(activeRotation(data.rotations, 'trial', trial.start).id, trial.id);
  assert.equal(activeRotation(data.rotations, 'trial', trial.end - 1).id, trial.id);
  const next = activeRotation(data.rotations, 'shiyu', shiyu.end);
  assert.equal(next.id, 'zzz-34-shiyu-defense-20261211');
  assert.deepEqual(next.rooms.map(room => room.id), ['sd-20261211-5-1', 'sd-20261211-5-2', 'sd-20261211-5-3']);
  const { picks } = solveRotation(next);
  assert.deepEqual(picks.map(({ team }) => team.id), ['sunbringer-rina-robin', 'phoenix-triple', 'severian-roxy']);
  assert.equal(new Set(picks.flatMap(pick => pick.team.members)).size, 9);
  assert.equal(new Set(picks.map(pick => pick.bangboo.id)).size, 3);
  assert.ok(picks.every(pick => pick.team.direct && pick.team.evidence === '실전 기록'));
  assert.equal(activeRotation(data.rotations, 'shiyu', next.end - 1), next);
  const season64 = activeRotation(data.rotations, 'shiyu', next.end);
  assert.equal(season64.id, 'zzz-34-shiyu-defense-20261225');
  const updated = solveRotation(season64).picks;
  assert.equal(new Set(updated.flatMap(pick => pick.team.members)).size, 9);
  assert.equal(new Set(updated.map(pick => pick.bangboo.id)).size, 3);
  assert.equal(activeRotation(data.rotations, 'shiyu', season64.end), undefined);
  const following = activeRotation(data.rotations, 'trial', trial.end);
  assert.equal(following.id, 'zzz-34-deadly-assault-20261218');
  const withoutNextTrial = data.rotations.filter(r => r.mode !== 'trial' || r.start < trial.end);
  assert.equal(activeRotation(withoutNextTrial, 'trial', trial.end), undefined);
  assert.equal(nextBoundary(data.rotations, now), shiyu.end);
  assert.equal(nextBoundary(data.rotations, shiyu.end), trial.end);
  assert.equal(nextBoundary(data.rotations, trial.end), next.end);
  assert.equal(nextBoundary(data.rotations, next.end), following.end);
  assert.equal(nextBoundary(withoutNextTrial, next.end), season64.end);
  assert.equal(nextBoundary(withoutNextTrial, season64.end), Infinity);
  const collision = { ...trial, id: 'newer', start: trial.start + 1, end: trial.end - 1 };
  assert.equal(activeRotation([...data.rotations, collision], 'trial', now).id, 'newer');
  assert.equal(activeRotation([...data.rotations, collision], 'trial', collision.end).id, trial.id);
});

test('강습 3.4 제2기 시련은 세 파티를 함께 편성하고 절망은 변종 전용 추천만 쓴다', () => {
  const round = activeRotation(data.rotations, 'trial', Date.parse('2026-12-20T12:00:00+09:00'));
  assert.deepEqual(round.rooms.map(room => room.id), ['da-20261218-trial-1', 'da-20261218-trial-2', 'da-20261218-trial-3']);
  const { picks, failure } = solveRotation(round);
  assert.equal(failure, '');
  assert.ok(picks.every(pick => pick.team.direct));
  assert.equal(new Set(picks.flatMap(pick => pick.team.members)).size, 9);
  assert.equal(new Set(picks.map(pick => pick.bangboo.id)).size, 3);
  assert.equal(round.despair.href, '../../../games/zzz/bosses/enemy-40014/index.html#da-20261218-despair-1');
  assert.deepEqual(round.despair.fixed.weaknesses, []);
  assert.deepEqual(round.despair.affinity.weaknesses, ['불', '전기']);
  assert.ok(round.despair.teams.length && round.despair.teams.every(team => team.direct && team.sources.length));
});

test('보스 목록의 현재 줄과 출현 기록 사이에만 조합판과 유효한 회차 링크를 넣는다', () => {
  const html = bossAtlasPage(options);
  assert.match(html, /data-zzz-current-strip[\s\S]+id="zzz-room-planner"[\s\S]+data-zzz-boss-history/);
  const payload = JSON.parse(html.match(/data-zzz-room-data>([^<]+)<\/script>/)[1]);
  assert.deepEqual(payload.rotations.find(row => row.id === trial.id).rooms.map(room => room.href),
    trial.rooms.map(room => room.href));
  assert.ok(!payload.rotations.flatMap(row => row.rooms).some(room => room.id.includes('despair')));
  const despair = payload.rotations.find(row => row.id === trial.id).despair;
  assert.equal(despair.href, '../../../games/zzz/bosses/integrated-kusarikku/index.html#da-20261202-despair-1');
  assert.match(bossDetailPage({ ...options, bossId: 'integrated-kusarikku' }), /id="da-20261202-despair-1"/);
  assert.match(html, /data-zzz-room-toggle aria-expanded="false" aria-controls="zzz-room-planner-body">세 방 함께 짜기/);
  assert.match(html, /id="zzz-room-planner-body" data-zzz-room-body hidden/);
  assert.match(html, /위험한 강습전<\/button>/);
  assert.match(html, /시련 9★ 달성 시 개방/);
  assert.match(html, /data-zzz-room-sources hidden><summary>선택 편성 출처/);
  assert.match(html, /role="status" aria-atomic="true"/);
  assert.ok(!bossDetailPage({ ...options, bossId: 'newborn-chain' }).includes('data-zzz-room-planner'));
});

function createPlanner({ input = data, clock = now, storage = new Map(), history = {}, hash = '', search = '' } = {}) {
  let timer, focused, frame, scrolled = null;
  const childrenOf = node => node.children.flatMap(child => [child, ...childrenOf(child)]);
  class Element {
    constructor(tag) {
      this.tagName = tag;
      this.dataset = {};
      this.children = [];
      this.listeners = {};
      this.hidden = false;
      this.attributes = {};
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, val) { this.attributes[key] = val; }
    addEventListener(event, callback) { this.listeners[event] = callback; }
    dispatchEvent(event) { this.events = [...(this.events || []), event]; }
    contains(node) { return this === node || childrenOf(this).includes(node); }
    focus() { focused = this; }
    scrollIntoView() { scrolled = this; }
    querySelectorAll(selector) {
      if (selector === 'ul') return childrenOf(this).filter(node => node.tagName === selector);
      const dataName = selector.slice(6, -1).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      return childrenOf(this).filter(node => Object.hasOwn(node.dataset, dataName));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
    trigger(event) { this.listeners[event](); }
  }
  class Option extends Element {
    constructor(label, value) { super('option'); this.textContent = label; this.value = value; }
  }
  const root = new Element('section');
  const add = (key, value = '') => {
    const hit = new Element('fixture');
    hit.dataset[key] = value;
    root.append(hit);
    return hit;
  };
  const payload = add('zzzRoomData');
  payload.textContent = JSON.stringify(input);
  const toggle = add('zzzRoomToggle'), body = add('zzzRoomBody');
  body.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  const shiyuMode = add('zzzRoomMode', 'shiyu'), trialMode = add('zzzRoomMode', 'trial');
  const period = add('zzzRoomPeriod'), title = add('zzzRoomTrialTitle');
  const live = add('zzzRoomStatus'), rooms = add('zzzRoomRooms'), despair = add('zzzRoomDespair');
  const despairContent = add('zzzRoomDespairContent');
  const sources = add('zzzRoomSources');
  sources.append(new Element('ul'));
  body.append(shiyuMode, trialMode, period, title, live, rooms, despair, sources);
  despair.append(despairContent);
  root.replaceChildren(payload, toggle, body);
  const doc = new Element('document');
  doc.createElement = tag => new Element(tag);
  Object.defineProperty(doc, 'activeElement', { get: () => focused });
  doc.querySelector = selector => selector === '[data-zzz-room-planner]' ? root : undefined;
  const win = new Element('window'), location = { hash, search };
  win.requestAnimationFrame = fn => { frame = fn; };
  const historyApi = { state: history, replaceState(value) { this.state = value; } };
  class CustomEvent {
    constructor(type, options) { this.type = type; this.bubbles = options.bubbles; }
  }
  vm.runInNewContext(readFileSync(require.resolve('../site/zzz-room-planner.js'), 'utf8'), {
    document: doc, Option, CustomEvent, URLSearchParams, window: win, location, history: historyApi, Date: { now: () => clock },
    clearTimeout: () => { timer = undefined; }, setTimeout: (fn, delay) => { timer = { fn, delay }; return 1; },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  });
  const controls = name => root.querySelectorAll('[data-zzz-room-control]').find(child => child.dataset.zzzRoomControl === name);
  const roomTeam = number => rooms.children[number - 1].dataset.zzzPlannerTeam;
  return { root, body, toggle, period, live, rooms, despair, despairContent, sources, title, controls, roomTeam,
    shiyuMode, trialMode, win, location, historyApi, storage,
    get focused() { return focused; }, get timer() { return timer; }, get scrolled() { return scrolled; },
    flushFrame() { frame?.(); frame = undefined; }, markTime(next) { clock = next; timer?.fn(); },
  };
}

test('엔드 콘텐츠의 직접 링크는 선택한 모드를 우선하며 잘못된 값은 무시한다', () => {
  const ui = createPlanner({ search: '?mode=trial', hash: '#zzz-room-planner' });
  assert.equal(ui.trialMode.attributes['aria-pressed'], 'true');
  assert.equal(ui.despair.hidden, false);
  const shiyu = createPlanner({ search: '?mode=shiyu', hash: '#zzz-room-planner', storage: ui.storage });
  assert.equal(shiyu.shiyuMode.attributes['aria-pressed'], 'true');
  assert.equal(createPlanner({ search: '?mode=constructor' }).shiyuMode.attributes['aria-pressed'], 'true');
});

test('기본 접힘, 직접 주소, 전투 상세에서 복귀할 때 공개 상태와 고정을 복원한다', () => {
  const initial = createPlanner();
  assert.ok(initial.body.hidden);
  assert.equal(initial.toggle.attributes['aria-expanded'], 'false');
  initial.toggle.trigger('click');
  assert.equal(initial.body.hidden, false);
  assert.equal(initial.toggle.attributes['aria-expanded'], 'true');
  initial.trialMode.trigger('click');
  const pin = initial.controls('select-despair');
  pin.value = 'phoenix-triple';
  pin.trigger('change');
  const returning = createPlanner({ storage: initial.storage, history: initial.historyApi.state });
  assert.equal(returning.body.hidden, false);
  assert.equal(returning.controls('select-despair').value, 'phoenix-triple');
  assert.equal(returning.trialMode.attributes['aria-pressed'], 'true');
  assert.equal(returning.scrolled, null);
  const direct = createPlanner({ hash: '#zzz-room-planner' });
  assert.equal(direct.body.hidden, false);
  direct.flushFrame();
  assert.equal(direct.focused, direct.toggle);
  assert.equal(direct.scrolled, direct.root);
  direct.controls('select-1').focus();
  direct.toggle.trigger('click');
  assert.equal(direct.body.hidden, true);
  assert.equal(direct.focused, direct.toggle);
  direct.win.trigger('hashchange');
  assert.equal(direct.body.hidden, false);
  const elsewhere = createPlanner({ hash: '#da-20261202-despair-1' });
  assert.ok(elsewhere.body.hidden);
  elsewhere.location.hash = '#zzz-room-planner';
  elsewhere.win.trigger('hashchange');
  assert.equal(elsewhere.body.hidden, false);
});

test('열어 둔 시유 편성은 12월 11일 05시부터 이전 고정을 해제하고 새 세 방으로 바뀐다', () => {
  const ui = createPlanner({ hash: '#zzz-room-planner' });
  const select = ui.controls('select-1');
  select.value = 'severian-norma';
  select.trigger('change');
  assert.equal(ui.roomTeam(1), 'severian-norma');
  ui.markTime(shiyu.end);
  assert.equal(ui.controls('select-1').value, '');
  assert.deepEqual([1, 2, 3].map(ui.roomTeam), ['sunbringer-rina-robin', 'phoenix-triple', 'severian-roxy']);
  assert.equal(ui.body.hidden, false);
  assert.match(ui.period.textContent, /2026-12-11 05:00 ~ 2026-12-25 04:59 KST/);
});

test('현재 모드, 고정·해제, 초점, 시련과 절망의 독립 및 열린 화면의 회차 종료를 확인한다', () => {
  const ui = createPlanner({ hash: '#zzz-room-planner' });
  ui.flushFrame();
  const { root, shiyuMode, trialMode, roomTeam, controls, live, rooms, despair, despairContent, period, title } = ui;
  assert.equal(shiyuMode.attributes['aria-pressed'], 'true');
  assert.equal(roomTeam(1), 's0-aftershock');
  assert.ok(despair.hidden && title.hidden);
  const sourceUrls = () => ui.sources.querySelector('ul').children.map(li => li.children[0].href);
  const shiyuSources = sourceUrls();
  assert.ok(!ui.sources.hidden && shiyuSources.length && shiyuSources.every(url => /^https:/.test(url)));
  assert.equal(shiyuSources.length, new Set(shiyuSources).size);
  assert.equal(rooms.querySelectorAll('[data-zzz-room-evidence]').some(details => details.children.some(child => child.tagName === 'a')), false);
  trialMode.trigger('click');
  assert.ok(!despair.hidden && !title.hidden);
  assert.equal(rooms.children.length, 3);
  assert.match(period.textContent, /3\.4 · 제1기 · 2026-12-02 05:00 ~ 2026-12-18 04:59 KST/);
  assert.equal(roomTeam(1), 'claret-norma');
  assert.notDeepEqual(sourceUrls(), shiyuSources);
  const chooseDespair = controls('select-despair');
  chooseDespair.focus();
  chooseDespair.value = 'phoenix-triple';
  chooseDespair.trigger('change');
  assert.equal(ui.focused, controls('select-despair'));
  assert.equal(despairContent.children[0].dataset.zzzPlannerTeam, 'phoenix-triple');
  assert.equal(roomTeam(2), 'phoenix-triple');
  assert.equal(rooms.children[1].dataset.zzzSquadMembers, despairContent.children[0].dataset.zzzSquadMembers);
  const count = despairContent.querySelector('[data-zzz-squad-count]');
  assert.ok(count);
  assert.equal(despairContent.querySelectorAll('[data-zzz-squad-seat]').length, 3);
  assert.ok(root.events.every(event => event.type === 'zzz:room-change' && event.bubbles));
  const pick = controls('select-1');
  pick.focus();
  pick.value = 'sunbringer-norma-robin';
  pick.trigger('change');
  const pick3 = controls('select-3');
  pick3.focus();
  pick3.value = 'sunbringer-koleda-robin';
  pick3.trigger('change');
  assert.equal(root.dataset.zzzRoomResult, 'locked-agents');
  assert.match(live.textContent, /태양을 가져온 자, 로빈/);
  assert.equal(ui.focused, controls('select-3'));
  assert.equal(despairContent.children[0].dataset.zzzPlannerTeam, 'phoenix-triple');
  assert.equal(controls('select-despair').value, 'phoenix-triple');
  controls('pin-1').trigger('click');
  assert.equal(root.dataset.zzzRoomResult, 'ready');
  assert.equal(roomTeam(3), 'sunbringer-koleda-robin');
  assert.equal(ui.timer.delay, shiyu.end - now);
  ui.markTime(shiyu.end);
  assert.equal(roomTeam(3), 'sunbringer-koleda-robin');
  assert.equal(ui.timer.delay, trial.end - shiyu.end);
  controls('pin-despair').focus();
  ui.markTime(trial.end);
  const nextTrial = activeRotation(data.rotations, 'trial', trial.end);
  assert.equal(root.dataset.zzzRoomResult, 'ready');
  assert.match(period.textContent, /3\.4 · 제2기 · 2026-12-18 05:00 ~ 2027-01-01 04:59 KST/);
  assert.equal(rooms.children.length, 3);
  assert.equal(roomTeam(3), 'phoenix-triple', '제1기의 고정은 새 회차에 적용하지 않는다');
  assert.equal(controls('boss-despair').href, nextTrial.despair.href);
  assert.ok(!despair.hidden);
  assert.equal(ui.focused, controls('pin-despair'));
  ui.markTime(nextTrial.end);
  assert.equal(root.dataset.zzzRoomResult, 'no-round');
  assert.match(live.textContent, /현재 위험한 강습전에 등록된 회차가 없습니다/);
  assert.equal(rooms.children.length, 0);
  assert.ok(despair.hidden);
  assert.equal(despairContent.children.length, 0);
  assert.equal(ui.focused, trialMode);
});

test('절망 추천 없음과 절망 보스 미등록을 구분하고 시련 세 팀은 유지한다', () => {
  const input = structuredClone(data);
  const current = input.rotations.find(row => row.id === trial.id);
  current.despair.teams = [];
  let ui = createPlanner({ input, hash: '#zzz-room-planner' });
  ui.trialMode.trigger('click');
  assert.equal(ui.root.dataset.zzzRoomResult, 'ready');
  assert.equal(ui.despair.dataset.zzzRoomDespairResult, 'no-teams');
  assert.equal(ui.despairContent.children[0].dataset.zzzPlannerTeam, undefined);
  assert.match(ui.despairContent.children[0].children[1].textContent, /근거가 등록된 편성이 없습니다/);
  assert.equal(ui.controls('boss-despair').href, trial.despair.href);
  delete current.despair;
  ui = createPlanner({ input });
  ui.trialMode.trigger('click');
  assert.equal(ui.root.dataset.zzzRoomResult, 'ready');
  assert.equal(ui.despair.dataset.zzzRoomDespairResult, 'no-encounter');
  assert.match(ui.despairContent.children[0].textContent, /^이번 회차 절망 정보 없음$/);
});
