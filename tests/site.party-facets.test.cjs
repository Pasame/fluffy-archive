const test = require('node:test');
const assert = require('node:assert/strict');
const { facets, familyInfo } = require('../site/party-facets.cjs');
const { facetMatch, seatDiff } = require('../site/party-collection.js');
const { partyGroups } = require('../site/party-browser.cjs');
const reviewed = require('../site/party-facets.json');

const catalogs = Object.fromEntries(['genshin', 'nte', 'wuwa', 'silverpalace'].map(game => {
  const { characters, teams } = require('../site/game-catalogs/' + game + '.json');
  const people = new Map(characters.map(c => [c.id, c]));
  return [game, teams.map(team => ({ ...team,
    members:team.members.map(m => ({...m, character:people.get(m.id)})),
  }))];
}));
const ids = team => team.members.map(m => m.id);

test('편성별 검토한 구성과 전투 방식은 별개이며 목록에서 한 번만 도달한다', () => {
  for (const [game, teams] of Object.entries(catalogs)) {
    const groups = partyGroups(game, teams);
    const expected = teams.map(t => t.id).sort();
    assert.deepEqual(groups.flatMap(group => group.variants.map(t => t.id)).sort(), expected);
    assert.deepEqual(Object.keys(reviewed[game]).sort(), expected);
    for (const group of groups) {
      for (const team of group.variants) {
        const fields = familyInfo(game, team, group.tag);
        assert.ok(fields.structures.length && fields.methods.length, team.id);
        const row = {...fields, members:ids(team)};
        assert.equal(facetMatch(row, fields.structures[0], fields.methods[0], ''), true);
        for (const id of row.members) assert.equal(facetMatch(row, '', '', id), false);
        assert.equal(group.key, fields.key);
        assert.ok(team.sources.some(s => /^https?:/.test(s.url)), team.id);
      }
    }
  }
});

test('방랑자 공중 공격은 검증한 마도 두 자리와 보호막 한 자리 교체를 구분한다', () => {
  const groups = partyGroups('genshin', catalogs.genshin);
  const family = groups.find(g => g.variants.some(t => t.id === 'party-wanderer'));
  const [magic, shield] = family.variants;
  assert.deepEqual(ids(magic), ['wanderer', 'faruzan', 'durin', 'nicole']);
  assert.deepEqual(ids(shield), ['wanderer', 'faruzan', 'bennett', 'zhongli']);
  assert.deepEqual(seatDiff(ids(magic), ids(shield)).joined, ['bennett', 'zhongli']);
  const layla = family.variants.find(t => t.id === 'party-layla');
  assert.deepEqual(seatDiff(ids(shield), ids(layla)), {left:['zhongli'], joined:['layla'], moved:[]});
  assert.ok(!family.variants.some(t => t.id === 'party-wanderer-odette'));
  const results = catalogs.genshin.filter(t => facetMatch({
    ...familyInfo('genshin', t, ''), members:ids(t),
  }, '하이퍼캐리', '공중 공격', 'bennett'));
  assert.ok(results.includes(magic));
  assert.ok(!results.includes(shield));
});

test('인원 한 명을 교체해도 남아 있는 캐릭터가 이동하면 기존 위치와 바뀐 위치를 함께 보낸다', () => {
  const team = id => ids(catalogs.genshin.find(t => t.id === id));
  assert.deepEqual(seatDiff(team('party-arlecchino'),team('party-lan-yan')), {
    left:['xilonen'], joined:['lan-yan'], moved:[{id:'yelan',from:2,to:3}],
  });
});

test('젠레스는 같은 특성이 여러 명인 경우에도 전투 방식과 실제 특성 인원을 분리한다', () => {
  const members = ['1171','1401','1581'];
  const values = facets('zzz','guide-1171-1401-1581',members,'3이상');
  assert.ok(values.structures.includes('이상 3명'));
  assert.ok(values.methods.includes('혼돈·변이'));
  assert.ok(!values.structures.includes('하이퍼캐리'));
});
