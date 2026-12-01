const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { teamPlannerPage } = require('./site/team-planner.cjs');
const { deploymentKey, createTeam, findConflicts, replacementConflict, selectReplacement } = require('./site/team-planner.js');
const profiles = require('./site/profiles.json');
const docs = require('./site/content.json');
const assets = require('./site/assets-manifest.json');
const partyGroups = require('./site/party-groups.json');
const escape = text => text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

const html = teamPlannerPage({ profiles, assets, docs, escape, prefix: '../../', partyGroups });
const parties = JSON.parse(html.match(/<script type="application\/json" data-team-data>(.*?)<\/script>/s)[1]);
const byId = new Map(parties.map(party => [party.id, party]));
const sourceParties = docs.filter(doc => doc.game === 'hsr' && doc.party);
assert.deepEqual([...byId.keys()].sort(), sourceParties.map(doc => doc.id).sort());
assert.equal(new Set(parties.map(party => party.label)).size, parties.length, 'different choices have distinct labels');
assert.equal((html.match(/data-team-select="[01]"/g) || []).length, 2);
assert.match(html, /<p[^>]+role="status" data-team-status>/);
for (const { id, party } of sourceParties) {
  const payload = byId.get(id);
  assert.deepEqual(payload.slots.map(slot => slot.member.id), party.members.map(member => member.id), `${id} keeps the default lineup`);
  assert.equal(new Set(payload.slots.map(slot => deploymentKey(slot.member.id))).size, 4, `${id} fits in one team`);
  for (const slot of payload.slots) {
    assert.equal(slot.core, party.coreMemberIds.includes(slot.member.id));
    assert.deepEqual(slot.alternatives.map(({ id, reason }) => ({ id, reason })),
      (party.alternatives || []).filter(item => item.replaces === slot.member.id).map(({ id, reason }) => ({ id, reason })));
    assert.ok(!slot.core || slot.alternatives.length === 0);
    for (const member of [slot.member, ...slot.alternatives]) {
      const localPath = relative => path.resolve(__dirname, 'tools', 'hsr-teams', relative);
      assert.equal(member.image, `../../${assets.characters[member.id].path}`);
      assert.ok(fs.existsSync(localPath(member.image)), `${member.name} portrait exists`);
      assert.ok(fs.existsSync(localPath(member.guide)), `${member.name} guide exists`);
    }
  }
}
assert.equal(byId.get('hsr-evanescia-elation').guide, '../../guides/hsr-elation-hypercarry/index.html?party=hsr-evanescia-elation');
console.log(`PASS team planner renders all ${parties.length} archived parties with their portraits, guides and replacement conditions`);

const front = byId.get('hsr-jing-yuan-team');
const back = byId.get('hsr-imbibitor-lunae-skill-points');
const teams = [createTeam(front), createTeam(back)];
const memberIds = team => team.selected.map(member => member.id);
assert.deepEqual(findConflicts([null, teams[1]]), []);
assert.deepEqual(findConflicts(teams).map(conflict => conflict.members.map(member => member.id)), [['1512', '1512']]);
assert.equal(replacementConflict(teams, 0, 1, '1306'), 'other', 'back-half Sparkle blocks the front-half alternative');
assert.equal(selectReplacement(teams, 1, 2, '1313'), false, 'front-half Sunday blocks the back-half alternative');
assert.equal(selectReplacement(teams, 0, 0, '1202'), false, 'the lead cannot be replaced');
assert.equal(selectReplacement(teams, 0, 2, '1409'), false, 'an unrelated character cannot be selected');
assert.equal(selectReplacement(teams, 0, 2, '1202'), true, 'Tingyun replaces Robin•Summeretto in the front half');
assert.equal(teams[0].selected[2].reason, front.slots[2].alternatives[0].reason);
assert.equal(selectReplacement(teams, 0, 2, '1512'), false, 'slot restore cannot add a new cross-team conflict');
assert.deepEqual(memberIds(teams[1]), back.slots.map(slot => slot.member.id));
assert.deepEqual(findConflicts(teams), []);
assert.equal(findConflicts([createTeam(front), teams[1]]).length, 1, 'reselecting restores the base lineup');
assert.equal(findConflicts([createTeam(front), createTeam(front)]).length, 4);

const variantTeam = (...ids) => ({ selected: ids.map(id => ({ id })) });
assert.equal(deploymentKey('8002'), deploymentKey('8010'));
assert.equal(deploymentKey('1001'), deploymentKey('1224'));
assert.equal(findConflicts([variantTeam('8006', '1001'), variantTeam('8008', '1224')]).length, 2);
assert.equal(replacementConflict([variantTeam('8002', '1001'), null], 0, 0, '1224'), 'same');
assert.equal(replacementConflict([variantTeam('8002'), variantTeam('1001')], 0, 0, '1224'), 'other');
assert.deepEqual(findConflicts([variantTeam('1002', '1001', '1309', '1306'), variantTeam('1213', '1413', '1512', '1501')]), [],
  'separately obtained Dan Heng, Evernight, Robin and Sparkle versions do not share deployment keys');
console.log('PASS cross-team duplicates, protected slots, allowed replacements, path switches and separate characters');
