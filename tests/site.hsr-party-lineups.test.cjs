const test = require('node:test');
const assert = require('node:assert/strict');
const { createVisuals } = require('../site/visual.cjs');
const { partyIndex } = require('../site/my-parties.cjs');
const { resolvePartyInvestments } = require('../site/party-costs.cjs');
const costs = require('../site/party-costs.json');
const input = {
  docs: require('../site/content.json'),
  profiles: require('../site/profiles.json'),
  partyGroups: require('../site/party-groups.json'),
  assets: require('../site/assets-manifest.json'),
  hsrRoster: require('../site/hsr-roster.json'),
  escape: String,
};
const { partyDetail } = createVisuals(input);
const { teams } = partyIndex('hsr', input);
const parties = input.docs.filter(doc => doc.party);

test('같은 운용의 추가 4인 공략은 정확한 편성만 노출하고 기본 투자표를 물려받지 않는다', () => {
  const expected = new Set([
    '1514,1515,1403,1217', '1514,1306,1313,1217',
    '1220,1224,1101,1301', '1213,1306,1202,1203', '1102,1202,1306,1208', '1212,1205,1106,1110',
  ]);
  for (const doc of parties.filter(doc => doc.party.lineups)) {
    const html = partyDetail(doc,'../../');
    const { party } = doc;
    const variants = resolvePartyInvestments(party, costs.parties[doc.id]).variants;
    for (const row of party.lineups) {
      const key = row.members.join(',');
      assert.equal(expected.delete(key), true);
      assert.equal(teams.filter(team => team.members.join(',') === key).length, 1);
      assert.ok(doc.sources.some(source => source.url === row.source && new URL(source.url).protocol === 'https:'));
      assert.ok(html.includes(row.note));
      assert.ok(!variants.some(variant => variant.key === key));
      if (row.members.filter((id,i) => party.members[i].id !== id).length > 1) {
        assert.ok(html.includes('data-preset-lineup="' + key + '"'));
      }
    }
    for (const choice of party.alternatives.filter(item => item.lineupOnly)) {
      const single = party.members.map(member => member.id === choice.replaces ? choice.id : member.id).join(',');
      assert.ok(!teams.some(team => team.members.join(',') === single), single + ' is not a stand-alone recommendation');
      assert.ok(!html.includes('data-party-option="' + choice.id + '" data-slot="' + choice.replaces + '"'));
    }
  }
  assert.equal(expected.size, 0);
});

test('미등록 자리·누락된 근거·중복·단독으로 남은 묶음 후보는 배포하지 않는다', () => {
  const sample = parties.find(doc => doc.id === 'hsr-jingliu-hp');
  for (const corrupt of [
    party => { party.lineups[0].members.reverse(); },
    party => { party.lineups[0].source = 'https://example.invalid/'; },
    party => { party.lineups.push(party.lineups[0]); },
    party => { party.lineups = []; },
  ]) {
    const copy = structuredClone(sample);
    corrupt(copy.party);
    assert.throws(() => partyDetail(copy,'../../'), /published lineup/);
  }
});

test('교체 역할·운용 조건을 남기고 같은 네 명의 다른 운용은 양방향으로 연결한다', () => {
  const links = [];
  for (const doc of parties) {
    const html = partyDetail(doc,'../../');
    for (const option of doc.party.alternatives) {
      assert.ok(option.role?.trim() && option.reason?.trim());
      const card = html.split('data-member-id="' + option.replaces + '"')[1]
        .split('data-member-preview="' + option.id + '"')[1].split('</div>')[0];
      assert.ok(card.includes('<span>' + option.role + '</span>'), doc.id + '/' + option.name);
    }
    const repeated = new Set([doc.summary, doc.party.note, ...doc.party.steps]);
    const extras = doc.sections.flatMap(section => [...section.paragraphs, ...section.bullets])
      .filter(line => !repeated.has(line));
    assert.equal(html.includes('편성과 운영 자세히'), extras.length > 0);
    for (const [, from, to] of html.matchAll(/data-peer-lineup="([^"]+)" data-peer-members="([^"]+)"/g)) {
      assert.notEqual(from, to);
      assert.deepEqual(from.split(',').sort(),to.split(',').sort());
      links.push([from, to]);
    }
  }
  assert.equal(links.length, 6);
  for (const [from, to] of links) assert.ok(links.some(([a,b]) => a === to && b === from));
});
