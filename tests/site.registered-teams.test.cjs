const test = require('node:test');
const assert = require('node:assert/strict');
const genshin = require('../site/game-catalogs/genshin.json');
const nte = require('../site/game-catalogs/nte.json');
const wuwa = require('../site/game-catalogs/wuwa.json');
const silver = require('../site/game-catalogs/silverpalace.json');
const facets = require('../site/party-facets.json');

const role = (team, id) => team.members.find(member => member.id === id)?.role;

test('베넷의 6돌은 평타·낙하·원소폭발의 원소 부여를 구분한다', () => {
  const party = id => genshin.teams.find(team => team.id === 'party-' + id);
  const eula = party('eula');
  assert.match(role(eula, 'bennett'), /6돌.*평타 불 전환/);
  assert.match(eula.reason, /빛의 검.*물리 피해/);
  assert.match(party('diluc').reason, /5돌 이하.*다이루크.*원소폭발/);
  assert.match(party('chongyun').reason, /6돌.*얼음 부여보다 우선/);
  assert.match(party('gaming').reason, /6돌.*평타 대신 대시/);
});

test('닐루 편성에서 풍요의 핵을 여는 자리와 필드 역할을 분리한다', () => {
  for (const team of genshin.teams.filter(team => team.members[0].id === 'nilou')) {
    assert.match(role(team, 'nilou'), /풍요의 핵/);
    assert.equal(team.members.filter(member => member.role.includes('필드')).length, 1, team.id);
  }
});

test('이환의 각 반응은 해당 편성에 필요한 속성이 모두 있을 때만 안내한다', () => {
  const elements = new Map(nte.characters.map(row => [row.id, row.element]));
  const needs = {
    노바: ['chaos', 'psyche'], 스코치: ['incantation', 'chaos'], 스테인: ['psyche', 'lakshana'],
    레모라: ['cosmos', 'lakshana'], 블라썸: ['anima', 'cosmos'], 헥스: ['anima', 'incantation'],
    차지: ['anima', 'cosmos', 'lakshana'], 디스코드: ['incantation', 'chaos', 'psyche'],
  };
  for (const team of nte.teams) {
    const methods = facets.nte[team.id].methods;
    const present = new Set(team.members.map(member => elements.get(member.id)));
    for (const [name, required] of Object.entries(needs)) {
      if (!methods.includes(name) && !team.reason.includes(name)) continue;
      assert.ok(required.every(element => present.has(element)), team.id + ' · ' + name);
    }
    if (methods.includes('차지')) assert.ok(methods.includes('블라썸') && methods.includes('레모라'), team.id);
    if (methods.includes('악몽')) assert.ok(role(team, 'lacrimosa'), team.id);
  }
  const both = facets.nte['team-akane-rin-raven-elyms-iroi'].methods;
  assert.ok(both.includes('레모라') && both.includes('스테인'));
});

test('명조 제목은 반복 명단을 피하고 유노의 역할은 반주를 받는 방향과 맞는다', () => {
  assert.equal(new Set(wuwa.teams.map(team => team.name)).size, wuwa.teams.length);
  for (const team of wuwa.teams) {
    assert.doesNotMatch(team.name, / \/ .* \/ /);
    if (team.members[0].id === 'iuno') assert.match(role(team, 'iuno'), /공명 해방 딜러/);
    if (team.id === 'team-jingran') assert.match(role(team, 'iuno'), /강공격 지원/);
  }
});

test('실팰은 같은 주력이라도 생존·제압 방식이 다르면 별도 설명을 둔다', () => {
  const guides = new Set();
  for (const team of silver.teams) {
    const key = team.members[0].id + '|' + team.reason;
    assert.ok(!guides.has(key), team.id);
    guides.add(key);
    if (role(team, 'skink') && team.members[0].id.startsWith('detective-')) {
      assert.match(team.reason, /중력 공격에는 방사 버프가 적용되지 않습니다/);
    }
  }
  const options = silver.teams.filter(team =>
    team.members.slice(0, 3).map(m => m.id).join('/') === 'cinderella/cordelia/cynthia-ii');
  assert.deepEqual(options.map(team => team.members[3].id).sort(), ['feys', 'firtho', 'gratia']);
  for (const team of options) {
    const fourth = silver.characters.find(row => row.id === team.members[3].id);
    assert.ok(team.reason.includes(fourth.name), team.id);
  }
});
