const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const roster = require('../site/zzz-agents.json').agents;
const data = require('../site/zzz-additional-abilities.json');
const { evaluateSquad, squadPotential } = require('../site/zzz-additional-abilities.js');

const team = (ids, options) => evaluateSquad(ids.map(id => roster.find(a => a.id === id) || id), data, options);
const result = (t, id) => t.members.find(member => member.id === id);
const matched = (t, id) => result(t, id).matchedMembers.map(member => member.id);

test('3.4.0 release evidence covers all roster IDs and keeps Kafka upcoming', () => {
  assert.equal(data.version, '3.4.0');
  assert.equal(data.revision, '21131851');
  assert.equal(data.locale, 'ko');
  assert.deepEqual(Object.keys(data.agents).sort(), roster.map(a => a.id).sort());
  const upcoming = [];
  for (const {id, name} of roster) {
    const a = data.agents[id];
    assert.equal(a.name, name);
    assert.match(a.sourceUrl, new RegExp('/agents/'+id+'/[a-z0-9-]+/release/3\\.4\\.0/21131851\\?lang=ko'));
    assert(a.classification.elementIds.every(Number.isInteger));
    for (const field of ['specialtyId', 'factionId', 'subElementId']) assert(Number.isInteger(a.classification[field]), id);
    assert(['parry', 'evade'].includes(a.classification.assistType), id);
    if (a.status === 'upcoming') {
      upcoming.push(id);
      assert.equal(a.base.alternatives.length, 0);
      assert.equal(a.base.effects.length, 0);
      continue;
    }
    assert.equal(a.status, 'verified');
    assert(a.base.title && a.base.alternatives.length && a.base.effects.length, id);
    for (const variant of [a.base, a.enhanced].filter(Boolean)) {
      for (const alternatives of variant.alternatives) {
        assert(alternatives.length);
        for (const rule of alternatives) {
          assert(['element', 'subElement', 'specialty', 'faction', 'assist', 'attackType', 'id'].includes(rule.field), id);
          assert(rule.same || rule.values.length, id);
        }
      }
      for (const effect of variant.effects) assert(effect.trigger && effect.target && effect.description, id);
    }
  }
  assert.deepEqual(upcoming, ['1651']);
  assert.equal(roster.length - upcoming.length, 64);
});

test('Remielle/Nangong Yu/Yuzuha is 2 out of 3 without activating Remielle', () => {
  const squad = team(['1581', '1511', '1411']);
  assert.equal(squad.metCount, 2);
  assert.equal(squad.verifiedCount, 3);
  assert.equal(squad.occupiedCount, 3);
  assert.equal(result(squad, '1581').eligible, false);
  assert.deepEqual(matched(squad, '1581'), []);
  for (const id of ['1511', '1411']) {
    assert.equal(result(squad, id).eligible, true);
    assert.deepEqual(result(squad, id).matchedMembers, [{id:'1581',name:'레미엘 댄'}]);
  }
});

test('Miyabi/Nangong Yu/Remielle is 3 out of 3 in the 3.4.0 release', () => {
  const squad = team(['1091', '1511', '1581']);
  assert.equal(squad.metCount, 3);
  assert.deepEqual(matched(squad, '1091'), ['1581']);
  assert.deepEqual(matched(squad, '1511'), ['1091', '1581']);
  assert.deepEqual(matched(squad, '1581'), ['1091']);
  assert.match(result(squad, '1581').effects[0].description, /12%.*2명/);
  assert.match(result(squad, '1581').effects[1].description, /12%.*2명/);
  const three = team(['1091', '1581', '1401']);
  assert.match(result(three, '1581').effects[0].description, /40%.*3명/);
  assert.match(result(three, '1581').effects[1].description, /35%.*3명/);
});

test('Claret requires another agent and does not apply a combat buff before the battle event', () => {
  const alone = result(team(['1611']), '1611');
  assert.equal(alone.eligible, false);
  const squad = team(['1611', '1601', '1011']);
  const claret = result(squad, '1611');
  assert.equal(claret.state, 'met');
  assert.deepEqual(matched(squad, '1611'), ['1601','1011']);
  assert(claret.effects.some(({trigger,target,description}) =>
    /파상 발동/.test(trigger) && /모든 단조/.test(target) && /절상 피해 \+25%\(40초/.test(description)));
  assert(claret.effects.some(({trigger,description}) => /오염 발동/.test(trigger) && /300pt.*18초/.test(description)));
  assert(!claret.active);
});

test('uses underlying element and faction IDs without treating independent Lumen as Ether or Electric', () => {
  assert.deepEqual(matched(team(['1191','1091']), '1191'), ['1091']); // Ice / Frost
  assert.deepEqual(matched(team(['1031','1371']), '1031'), ['1371']); // Ether / Auric Ink
  assert.deepEqual(matched(team(['1021','1431']), '1021'), ['1431']); // Physical / Honed Edge
  assert.deepEqual(matched(team(['1041','1601']), '1041'), ['1601']); // Fire / Scorching light
  assert.deepEqual(matched(team(['1031','1581']), '1031'), []); // Ether / Lumen
  assert.deepEqual(matched(team(['1041','1381']), '1041'), ['1381']); // Obol / Silver
  assert.deepEqual(matched(team(['1271','1631']), '1271'), ['1631']); // CID / MOD
  assert.deepEqual(matched(team(['1571','1561','1611']), '1571'), ['1561','1611']); // Roscaelifer branches
});

test('base and potential records distinguish rule changes, effect-only changes and no changes', () => {
  for (const [owner, partner] of [
    ['1021','1311'], ['1101','1611'], ['1141','1171'], ['1181','1171'], ['1191','1251'],
  ]) {
    assert.equal(result(team([owner,partner]), owner).state, 'unmet', owner);
    assert.equal(result(team([owner,partner], { enhancedIds: [owner] }), owner).state, 'met', owner);
  }
  for (const [owner, partner, added] of [['1381','1011',/여진 공격으로 판정/], ['1391','1041',/그로기 약체화 배율/]]) {
    const off = result(team([owner,partner]), owner);
    const on = result(team([owner,partner], { enhancedIds: [owner] }), owner);
    assert.equal(off.state, on.state);
    assert.doesNotMatch(off.effectText, added);
    assert.match(on.effectText, added);
  }
  for (const owner of ['1171','1201','1211','1261','1331']) {
    assert.equal(data.agents[owner].sameWithPotential, true);
    assert.deepEqual(team([owner,'1091']), team([owner,'1091'], { enhancedIds: [owner] }));
  }
  const eleven = team(['1041','1161'], { enhancedIds: ['1041'] });
  const ellen = team(['1191','1251'], { enhancedIds: ['1191'] });
  const anby = team(['1381','1011'], { enhancedIds: ['1381'] });
  assert.match(result(eleven, '1041').effectText, /치명타 피해 \+48%/);
  assert.match(result(ellen, '1191').effectText, /치명타 피해 \+4\.8%.*얼음 속성 피해 저항 10%/);
  assert.match(result(anby, '1381').effectText, /여진 공격 피해 \+50%/);
  assert.doesNotMatch(result(anby, '1381').effectText, /여진 공격 피해 \+25%/);
});

test('Caesar checks the companion’s actual parry assist and still accepts an evasive same-faction ally', () => {
  assert.equal(result(team(['1071','1081','1211']), '1071').state, 'unmet');
  assert.deepEqual(matched(team(['1071','1351']), '1071'), ['1351']);
  assert.deepEqual(matched(team(['1071','1031']), '1071'), ['1031']);
});

test('Nangong Yu’s Aria-specific combat effect is not a separate prerequisite', () => {
  const without = result(team(['1511','1091']), '1511');
  const withAria = result(team(['1511','1501']), '1511');
  assert.equal(without.state, 'met');
  assert.equal(withAria.state, 'met');
  assert.doesNotMatch(without.effectText, /절대 음감/);
  assert.match(withAria.effectText, /아리아의 절대 음감.*극성 혼돈/);
});

test('empty, identical and unreleased occupants cannot silently satisfy a condition', () => {
  for (const id of Object.keys(data.agents).filter(id => data.agents[id].status === 'verified')) {
    const squad = team([null, id, id]);
    assert.equal(squad.occupiedCount, 1, id);
    assert.equal(squad.metCount, 0, id);
    assert.equal(result(squad, id).eligible, false, id);
  }
  const invalid = team(['1411','1651','unavailable-id']);
  assert.equal(invalid.verifiedCount, 0);
  assert.equal(invalid.metCount, 0);
  assert(invalid.members.every(m => m.eligible === null && m.state === 'unknown'));
  assert.equal(result(team(['1411','1651','1581']), '1411').state, 'met');
});

test('squad orders stay isolated, and multiple alternatives only name a companion once', () => {
  const first = team(['1021','1081','1061']);
  const second = team(['1021','1161','1491']);
  assert.deepEqual(matched(first, '1021'), ['1081','1061']);
  assert.deepEqual(matched(second, '1021'), ['1491']);
  assert.deepEqual(matched(team(['1021','1061','1081']), '1021'), ['1061','1081']);
  assert.deepEqual(matched(first, '1021'), ['1081','1061']);
});

test('same pure evaluator runs in the static build and the browser global', () => {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../site/zzz-additional-abilities.js'), 'utf8'), ctx);
  const ids = ['1581','1511','1411'];
  assert.equal(JSON.stringify(ctx.zzzAdditionalAbilities.evaluateSquad(ids, data)), JSON.stringify(team(ids)));
  assert.equal(JSON.stringify(ctx.zzzAdditionalAbilities.squadPotential(ids, data)), JSON.stringify(squadPotential(ids, data)));
});

test('멤버를 바꿔 읽어도 전원의 잠재력 상태가 같으면 추가 능력 판정이 같다', () => {
  const { guideLineups } = require('../site/zzz-formation-catalog.cjs');
  const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
  const rows = guideLineups(roster, loadRecommendations());
  assert.equal(rows.length, 549);
  const changed = {};
  for (const row of rows) {
    const ids = row.members.map(member => member.agentId);
    const on = squadPotential(ids, data);
    const off = squadPotential(ids, data, ids);
    assert.deepEqual(on.members, team(ids, { enhancedIds: ids }).members, row.id);
    assert.deepEqual(off.members, team(ids).members, row.id);
    const affected = ids.filter((id, i) => on.members[i].state !== off.members[i].state);
    assert.deepEqual(on.switches.map(m => m.id), affected, row.id);
    assert.deepEqual(off.switches.map(m => m.id), affected, row.id);
    if (!affected.length) continue;
    const change = off.metCount + '→' + on.metCount;
    changed[change] = (changed[change] || 0) + 1;
    for (let i = 0; i < ids.length; i++) {
      const order = [...ids.slice(i), ...ids.slice(0,i)];
      assert.equal(squadPotential(order, data).metCount, on.metCount);
      assert.equal(squadPotential(order, data, affected).metCount, off.metCount);
    }
  }
  assert.deepEqual(changed, {'1→2':1, '2→3':24});
  const claret = ['1611', '1101', '1661'];
  assert.equal(squadPotential(claret, data).metCount, 3);
  assert.equal(squadPotential(claret, data, ['1101']).metCount, 2);
  assert.equal(squadPotential(claret, data, ['1611', '1661']).metCount, 3);
});
