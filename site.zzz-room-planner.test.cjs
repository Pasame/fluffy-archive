const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { agents } = require('./site/zzz-agents.json');
const { bossAtlasPage, bossDetailPage, bossEncounterPath } = require('./site/zzz-boss-atlas.cjs');
const { buildRoomPlannerData } = require('./site/zzz-room-planner.cjs');
const { loadRecommendations } = require('./site/zzz-recommendation-data.cjs');
const { activeRotation, nextBoundary, solveRotation } = require('./site/zzz-room-planner.js');

const recommendations = loadRecommendations();
const prefix = '../../../';
const options = {
  recommendations, agents, prefix, escape: value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
  encounterHref: (boss, fight) => prefix + bossEncounterPath(boss, fight),
};
const data = buildRoomPlannerData(options);
const now = Date.parse('2026-12-03T12:00:00+09:00');
const shiyu = activeRotation(data.rotations, 'shiyu', now);
const trial = activeRotation(data.rotations, 'trial', now);
const ids = picks => picks.map(({ team, bangboo }) => [team.id, bangboo.id]);

test('12/03 실제 회차의 첫 추천 중복을 피하면서 9명과 서로 다른 방부 3마리를 배정한다', () => {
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
  assert.deepEqual(ids(solveRotation(shiyu).picks), [['s0-aftershock', '54019'], ['claret-sharp', '53004'], ['angels', '54010']]);
  assert.deepEqual(ids(solveRotation(trial).picks), [['claret-norma', '53004'], ['phoenix-triple', '54022'], ['sunbringer-koleda-robin', '54024']]);
});

test('직접 출전이 우선하고 고정한 팀은 바꾸지 않으며 중복 원인과 해제를 판정한다', () => {
  const substitute = solveRotation(trial, { 2: 'promeia-anomaly' });
  assert.deepEqual(ids(substitute.picks), [['claret-norma', '53004'], ['promeia-anomaly', '54023'], ['sunbringer-koleda-robin', '54024']]);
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
  assert.equal(activeRotation(data.rotations, 'shiyu', shiyu.end), undefined);
  assert.equal(activeRotation(data.rotations, 'trial', trial.end), undefined);
  assert.equal(nextBoundary(data.rotations, now), shiyu.end);
  assert.equal(nextBoundary(data.rotations, shiyu.end), trial.end);
  assert.equal(nextBoundary(data.rotations, trial.end), Infinity);
  const collision = { ...trial, id: 'newer', start: trial.start + 1, end: trial.end - 1 };
  assert.equal(activeRotation([...data.rotations, collision], 'trial', now).id, 'newer');
  assert.equal(activeRotation([...data.rotations, collision], 'trial', collision.end).id, trial.id);
});

test('보스 목록의 현재 줄과 출현 기록 사이에만 조합판과 유효한 회차 링크를 넣는다', () => {
  const html = bossAtlasPage(options);
  assert.match(html, /data-zzz-current-strip[\s\S]+id="zzz-room-planner"[\s\S]+data-zzz-boss-history/);
  const payload = JSON.parse(html.match(/data-zzz-room-data>([^<]+)<\/script>/)[1]);
  assert.deepEqual(payload.rotations.find(row => row.id === trial.id).rooms.map(room => room.href),
    trial.rooms.map(room => room.href));
  assert.ok(!payload.rotations.flatMap(row => row.rooms).some(room => room.id.includes('despair')));
  assert.match(html, /role="status" aria-atomic="true"/);
  assert.ok(!bossDetailPage({ ...options, bossId: 'newborn-chain' }).includes('data-zzz-room-planner'));
});

test('현재 모드, 고정·해제, 키보드 초점, 열린 화면의 회차 종료를 한 번에 확인한다', () => {
  let clock = now, timer, focused;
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
    focus() { focused = this; }
    querySelectorAll(selector) {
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
  payload.textContent = JSON.stringify(data);
  const shiyuMode = add('zzzRoomMode', 'shiyu'), trialMode = add('zzzRoomMode', 'trial');
  add('zzzRoomPeriod');
  const live = add('zzzRoomStatus'), rooms = add('zzzRoomRooms');
  const doc = new Element('document');
  doc.createElement = tag => new Element(tag);
  Object.defineProperty(doc, 'activeElement', { get: () => focused });
  doc.querySelector = selector => selector === '[data-zzz-room-planner]' ? root : undefined;
  const storage = new Map();
  vm.runInNewContext(readFileSync(require.resolve('./site/zzz-room-planner.js'), 'utf8'), {
    document: doc, Option, window: new Element('window'), Date: { now: () => clock },
    clearTimeout: () => { timer = undefined; }, setTimeout: (fn, delay) => { timer = { fn, delay }; return 1; },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  });
  const controls = name => rooms.querySelectorAll('[data-zzz-room-control]').find(child => child.dataset.zzzRoomControl === name);
  const roomTeam = number => rooms.children[number - 1].dataset.zzzPlannerTeam;
  assert.equal(shiyuMode.attributes['aria-pressed'], 'true');
  assert.equal(roomTeam(1), 's0-aftershock');
  trialMode.trigger('click');
  assert.equal(roomTeam(1), 'claret-norma');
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
  assert.equal(focused, controls('select-3'));
  controls('pin-1').trigger('click');
  assert.equal(root.dataset.zzzRoomResult, 'ready');
  assert.equal(roomTeam(3), 'sunbringer-koleda-robin');
  assert.equal(timer.delay, shiyu.end - now);
  clock = shiyu.end;
  timer.fn();
  assert.equal(roomTeam(3), 'sunbringer-koleda-robin');
  assert.equal(timer.delay, trial.end - shiyu.end);
  clock = trial.end;
  timer.fn();
  assert.equal(root.dataset.zzzRoomResult, 'no-round');
  assert.match(live.textContent, /현재 강습 시련에 등록된 회차가 없습니다/);
  assert.equal(rooms.children.length, 0);
});
