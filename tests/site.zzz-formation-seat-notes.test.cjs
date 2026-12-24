const assert = require('node:assert/strict');
const { test } = require('node:test');
const { formationSeatNotes } = require('../site/zzz-formation-seat-notes.cjs');
const { exchangeEffects } = require('../site/zzz-formation-selector.js');
const { evaluateSquad } = require('../site/zzz-additional-abilities.js');
const abilityData = require('../site/zzz-additional-abilities.json');
const { agentRecommendationContent } = require('../site/zzz-recommendation-views.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { agents } = require('../site/zzz-agents.json');
const { teams } = require('../site/zzz-boss-teams.json');

const team = id => teams.find(row => row.id === id);
const members = (...ids) => ids.map(agentId => ({ agentId }));
const original = ids => Object.freeze(ids.map(id => Object.freeze({ agentId: id })));
const notesFor = id => formationSeatNotes(team(id).members);
const externalLink = /<a\b[^>]*\bhref="https?:\/\//i;
const targets = rows => rows.map(({ agentId, from, target, targetId, wraps }) => [agentId, from, target, targetId, wraps]);
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const recommendations = loadRecommendations();
const agentContent = id => agentRecommendationContent({
  agent: agents.find(row => row.id === id), recommendations, agents, prefix: '../../../../', escape,
});
const teamTemplate = (html, id) => html.split(`<template data-zzz-formation-template="${id}">`)[1]?.split('</template>')[0];

test('로빈 한 자리 교체는 실제 방부 조건·빠른 지원 변화만 표시하고 이전 도감 HTML도 허용한다',()=>{
  const data = JSON.parse(agentContent('1661').match(/data-zzz-formation-data>(.*?)<\/script>/)[1]);
  const before = data.teams['sunbringer-roxy-robin'];
  const after = data.teams['claret-roxy-robin'];
  const evaluate = ids=>evaluateSquad(ids,abilityData);
  const changes = exchangeEffects(before,after,data,evaluate);
  assert.ok(changes.some(text=>text.includes('몽유부 1★ 해제')));
  assert.ok(changes.some(text=>text.includes('빠른 지원 · 로빈 · 뒤 태양을 가져온 자 → 뒤 클라렛')));
  assert.equal(changes.some(text=>text.includes('울트라제이크')),false);
  assert.deepEqual(exchangeEffects(before,before,data,evaluate),[]);
  assert.deepEqual(exchangeEffects(before,{...after,members:[...after.members].reverse()},data,evaluate),[]);
  const legacy = exchangeEffects({members:before.members},{members:after.members},data,evaluate);
  assert.deepEqual(legacy,changes.filter(text=>text.startsWith('추가 능력')));
  const uncertain = exchangeEffects(before,after,data,()=>undefined);
  assert.ok(uncertain.filter(text=>text.startsWith('추가 능력')).every(text=>text.endsWith('미확인')));
});

test('앞자리·뒷자리의 1↔3 순환과 등록된 순서를 유지한다', () => {
  const order = original(['1571', '1441', '1661']);
  assert.deepEqual(targets(formationSeatNotes(order)), [
    ['1571', 1, 3, '1661', true],
    ['1661', 3, 1, '1571', true],
  ]);
  assert.deepEqual(order.map(row => row.agentId), ['1571', '1441', '1661']);
  assert.deepEqual(targets(formationSeatNotes(members('1131', '1041', '1641'))), [
    ['1131', 1, 2, '1041', false],
    ['1641', 3, 1, '1131', true],
  ]);
  assert.deepEqual(formationSeatNotes(members('1571', '1441')), []);
  assert.deepEqual(formationSeatNotes(members('1571', '1441', '1441')), []);
  assert.deepEqual(formationSeatNotes(members('1571', '', '1441')), []);
});

test('노르마의 모자 트릭 대상은 편성에 따라 달라지고 딜러 권장은 별도다', () => {
  const cases = [
    ['severian-norma', 2, 1, '1631'],
    ['guide-1571-1621-1631', 3, 2, '1621'],
    ['guide-1421-1471-1571', 3, 2, '1421'],
  ];
  for (const [id, from, target, targetId] of cases) {
    const norma = notesFor(id).find(item => item.agentId === '1571');
    assert.deepEqual(targets([norma]), [['1571', from, target, targetId, false]]);
    assert.match(norma.trigger, /동행하는 모자를 쓴 상태에서 일반 공격 홀드 · 모자 트릭 적중/);
    assert.match(norma.detail, /5초당 1회.*약실 예열 80% 이상.*콤보 스킬/);
    assert.match(norma.placement, /^딜러에게 넘기려면 /);
  }
});

test('조건부 효과와 레미엘의 기존 루멘 기준을 혼동하지 않는다', () => {
  const lycaon = formationSeatNotes(members('1091', '1141', '1131'))[0];
  assert.equal(lycaon.targetId, '1091');
  assert.equal(lycaon.potential, 6);
  assert.match(lycaon.trigger, /포위 사냥.*얼음의 춤 적중/);
  const dialyn = formationSeatNotes(members('1481', '1151', '1311'))[0];
  assert.equal(dialyn.targetId, '1311');
  assert.match(dialyn.trigger, /고객 배웅/);
  assert.match(dialyn.detail, /앞자리 요원이 강공·명파라면/);
  const nangong = notesFor('guide-1091-1511-1581');
  assert.deepEqual(targets(nangong), [['1511', 3, 2, '1581', false]]);
  assert.match(nangong[0].trigger, /그로기·이상.*극성 혼돈/);
  assert.deepEqual(formationSeatNotes(members('1581', '1631', '1041')), []);
});

test('등록된 편성의 자리·조건은 카드에 표시하고 해당 출처는 원본에 보존한다', () => {
  const known = new Set(agents.filter(agent => agent.releaseStatus !== 'upcoming').map(agent => agent.id));
  const applicable = new Set();
  for (const row of teams.filter(row => row.scope === 'general' || row.generalGuide)) {
    const notes = formationSeatNotes(row.members);
    for (const note of notes) {
      applicable.add(note.agentId);
      assert.ok(known.has(note.agentId));
      assert.equal(note.agentId, row.members[note.from - 1].agentId);
      assert.equal(note.targetId, row.members[note.target - 1].agentId);
      assert.notEqual(note.from, note.target);
      assert.match(note.kit, /^https:\/\/github\.com\/EnkaNetwork\/API-docs\/blob\//);
      if (note.guide) assert.equal(new URL(note.guide).protocol, 'https:');
    }
  }
  assert.deepEqual([...applicable].sort(), ['1131','1141','1271','1341','1351','1361','1421','1481','1511','1561','1571','1641','1661']);
  const severian = agentContent('1631');
  const norma = teamTemplate(severian, 'severian-norma');
  assert.ok(norma, '등록된 노르마 대체 편성 카드');
  assert.deepEqual([...norma.matchAll(/data-zzz-formation-seat="([^"]+)"/g)].map(hit => hit[1]), ['1631', '1571', '1491']);
  assert.match(norma, /data-zzz-slot-rule="1571" data-zzz-slot-from="2" data-zzz-slot-target="1"[\s\S]*?앞자리 <strong>1번 세베리안 로웰<\/strong>/);
  const brief = norma.match(/<p[^>]+data-zzz-slot-rule="1571"[^>]*>[\s\S]*?<\/p>/)[0];
  assert.match(brief, /빠른 지원/);
  assert.doesNotMatch(brief, /모자 트릭|5초|80%|딜러에게/);
  assert.match(norma, /<details class="zzz-team-evidence"><summary>운용 자세히<\/summary>[\s\S]+?모자 트릭[\s\S]+?약실 예열 80%[\s\S]+?딜러에게 넘기려면/);
  assert.doesNotMatch(norma, externalLink);
  const normaNote = notesFor('severian-norma').find(note => note.agentId === '1571');
  assert.equal(normaNote.kit,
    'https://github.com/EnkaNetwork/API-docs/blob/26b4ddcd045a1264d0a8ef3ef5a3a3e33cbe16ce/tooltip-data/zzz/KR/Avatars/1571.json');
  assert.equal(normaNote.guide, 'https://www.prydwen.gg/zenless/characters/norma');
  const dual = teamTemplate(severian, 'guide-1571-1621-1631');
  assert.match(dual, /data-zzz-slot-rule="1571" data-zzz-slot-from="3" data-zzz-slot-target="2"[\s\S]*?앞자리 <strong>2번 록시·이프리타·프라이스<\/strong>/);
  assert.doesNotMatch(dual, /딜러에게 넘기려면/);
  const relay = teamTemplate(agentContent('1571'), 'guide-1421-1471-1571');
  assert.match(relay, /data-zzz-slot-rule="1571"[\s\S]*?data-zzz-slot-target="2"[\s\S]*?data-zzz-slot-rule="1421"[\s\S]*?data-zzz-slot-target="1"[\s\S]*?강화 특수 적중 후/);
  assert.doesNotMatch(relay, /딜러에게 넘기려면/);

  const remielle = teamTemplate(agentContent('1581'), 'promeia-anomaly');
  assert.equal((remielle.match(/class="zzz-formation-lumen"/g) || []).length, 1);
  assert.doesNotMatch(remielle, /data-zzz-slot-rule="1581"/);
});

test('리카온의 잠재력 전용 안내만 본인 AS 토글에 종속되고 동료에게는 조건을 표시한다', () => {
  const teamId = 'guide-1141-1211-1631';
  const owner = teamTemplate(agentContent('1141'), teamId);
  const companion = teamTemplate(agentContent('1631'), teamId);
  assert.match(owner, /zzz-formation-seat-note operation-after" data-zzz-slot-rule="1141"/);
  assert.match(owner, /zzz-formation-seat-details operation-after"[\s\S]*?포위 사냥/);
  assert.match(companion, /zzz-formation-seat-note" data-zzz-slot-rule="1141"[\s\S]*?잠재력 6단계면/);
  assert.doesNotMatch(companion, /zzz-formation-seat-note operation-after" data-zzz-slot-rule="1141"/);
  assert.doesNotMatch(owner, externalLink);
  assert.doesNotMatch(companion, externalLink);
  assert.equal(notesFor(teamId).find(note => note.agentId === '1141').kit,
    'https://github.com/EnkaNetwork/API-docs/blob/20f2a252183db70a06bcd4efe80e3ec1e4a45492/tooltip-data/zzz/KR/Avatars/1141-6.json');
});
