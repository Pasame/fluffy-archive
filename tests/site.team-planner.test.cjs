const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { teamPlannerPage } = require('../site/team-planner.cjs');
const { readDraft, saveTeam, saveSlot, deploymentKey, createTeam, findConflicts, replacementConflict, selectReplacement, slotDescription, pickerChoices,
  comparisonChoices, isCurrentComparisonChoice } = require('../site/team-planner.js');
const profiles = require('../site/profiles.json');
const docs = require('../site/content.json');
const assets = require('../site/assets-manifest.json');
const partyGroups = require('../site/party-groups.json');
const roster = require('../site/hsr-roster.json').characters;
const escape = text => text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

const html = teamPlannerPage({ profiles, assets, docs, escape, prefix: '../../', partyGroups });
const parties = JSON.parse(html.match(/<script type="application\/json" data-team-data>(.*?)<\/script>/s)[1]);
const characters = new Map(JSON.parse(html.match(/<script type="application\/json" data-team-characters>(.*?)<\/script>/s)[1]).map(character => [character.id, character]));
const byId = new Map(parties.map(party => [party.id, party]));
const sourceParties = docs.filter(doc => doc.game === 'hsr' && doc.party);
assert.deepEqual([...byId.keys()].sort(), sourceParties.map(doc => doc.id).sort());
assert.equal(new Set(parties.map(party => party.label)).size, parties.length, 'different choices have distinct labels');
assert.equal((html.match(/data-team-select="[012]"/g) || []).length, 3);
assert.equal((html.match(/<option value="free">/g) || []).length, 3);
assert.equal((html.match(/<dialog [^>]+ data-team-picker>/g) || []).length, 1);
assert.match(html, /data-team-half="2"[^>]+ hidden>/);
assert.match(html, /<h1>엔드게임 파티 편성<\/h1>/);
assert.match(html, /<p[^>]+role="status" data-team-status>/);
assert.match(html, /<p[^>]+role="status" data-team-compare-status>/);
assert.deepEqual([...characters.keys()].sort(), roster.map(character => character.id).sort(), 'all released characters and only released characters can be selected');
const localPath = relative => path.resolve(__dirname, '..', 'tools', 'hsr-teams', relative);
for (const [id, character] of characters) {
  assert.equal(character.image, `../../${assets.characters[id].path}`);
  assert.ok(fs.existsSync(localPath(character.image)), `${character.name} portrait exists`);
  assert.ok(fs.existsSync(localPath(character.guide)), `${character.name} guide exists`);
}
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
      assert.equal(member.image, characters.get(member.id).image);
      assert.ok(fs.existsSync(localPath(member.guide)), `${member.name} preset guide exists`);
    }
  }
}
assert.equal(byId.get('hsr-evanescia-elation').guide, '../../guides/hsr-elation-hypercarry/index.html?party=hsr-evanescia-elation');
console.log(`PASS ${parties.length} archived parties, ${characters.size} released characters, local portraits and guides`);

const front = byId.get('hsr-jing-yuan-team');
const back = byId.get('hsr-imbibitor-lunae-skill-points');
{
  const teams = [createTeam(front), createTeam(back), createTeam()];
  const candidate = (half, slot, count) => comparisonChoices(teams, half, slot, characters, count)
    .map(choice => [choice.character.id, choice.blocker, choice.reason]);
  const request = { half: 1, slot: 2, memberId: '1512', partyId: back.id, id: '1215' };
  assert.deepEqual(candidate(0, 2), front.slots[2].alternatives.map(alt => [alt.id, '', alt.reason]));
  assert.deepEqual(candidate(1, 2), back.slots[2].alternatives.map(alt => [alt.id, alt.id === '1313' ? 'other' : '', alt.reason]));
  assert.equal(isCurrentComparisonChoice(teams, { ...request, id: '1313' }, characters), false);
  assert.equal(isCurrentComparisonChoice(teams, { ...request, id: '1002' }, characters), false, 'arbitrary roster members are not verified substitutes');
  assert.equal(isCurrentComparisonChoice(teams, { ...request, partyId: front.id }, characters), false, 'changed preset invalidates the request');
  assert.equal(isCurrentComparisonChoice(teams, request, characters), true);
  teams[2].selected[0] = characters.get('1215');
  assert.equal(isCurrentComparisonChoice(teams, request, characters), false, 'a visible third party blocks an occupied candidate');
  assert.equal(isCurrentComparisonChoice(teams, request, characters, 2), true, 'a hidden third party does not affect comparisons');
  assert.deepEqual(candidate(2, 0), [], 'free compositions do not get invented recommendations');
  teams[1].selected[3] = characters.get('1301');
  assert.deepEqual(candidate(1, 2, 2), [], 'one other change invalidates the single-slot recommendation');
  teams[1].selected[3] = characters.get('1217');
  assert.equal(selectReplacement(teams, 1, 2, request.id, characters, 2), true);
  assert.equal(isCurrentComparisonChoice(teams, request, characters, 2), false, 'reject an already-resolved request');
  assert.equal(findConflicts(teams, 2).length, 0);
  assert.equal(findConflicts(teams, 3).length, 1, 'the hidden third party is preserved and rechecked when visible');
  const restored = candidate(1, 2, 3).find(choice => choice[0] === '1512');
  assert.match(restored[2], /^기본 편성/);
  assert.equal(restored[1], 'other', 'original slot restoration cannot create a cross-party conflict');
}
{
  const competing = [createTeam(front), createTeam(front), createTeam()];
  competing[2].selected[0] = characters.get('1202');
  const request = { half: 0, slot: 2, memberId: '1512', partyId: front.id, id: '1218' };
  assert.equal(findConflicts(competing).length, 4);
  assert.equal(isCurrentComparisonChoice(competing, request, characters), true);
  assert.equal(selectReplacement(competing, 0, 2, request.id, characters), true);
  assert.equal(findConflicts(competing).length, 3, 'applying one comparison only resolves the selected conflict');
}
console.log('PASS both conflict sides, sourced replacements, visible and hidden blockers, and isolated conflict resolution');

const teams = [createTeam(front), createTeam(back)];
const memberIds = team => team.selected.map(member => member?.id || null);
assert.deepEqual(findConflicts([null, teams[1]]), []);
assert.deepEqual(findConflicts(teams).map(entries => entries.map(entry => entry.member.id)), [['1512', '1512']]);
assert.equal(replacementConflict(teams, 0, 1, '1306'), 'other', 'back-half Sparkle blocks the front-half alternative');
assert.equal(selectReplacement(teams, 1, 2, '1313', characters), false, 'front-half Sunday blocks the back-half alternative');
const suggestions = pickerChoices(teams[0], 2, characters);
assert.deepEqual(suggestions.slice(0, 4).map(choice => choice.character.id), ['1512', '1202', '1218', '1106']);
assert.equal(suggestions.length, characters.size);
assert.equal(selectReplacement(teams, 0, 2, '1202', characters), true, 'Tingyun replaces Robin•Summeretto in the front half');
assert.equal(slotDescription(teams[0], 2).reason, front.slots[2].alternatives[0].reason);
assert.equal(selectReplacement(teams, 0, 0, '1102', characters), true, 'any roster character may replace the preset lead in this tool');
assert.deepEqual(slotDescription(teams[0], 2), {}, 'a second change hides context-dependent recommendations');
assert.equal(pickerChoices(teams[0], 2, characters).some(choice => choice.reason), false);
assert.equal(selectReplacement(teams, 0, 0, '1204', characters), true, 'the original lead can be restored alone');
assert.equal(slotDescription(teams[0], 2).reason, front.slots[2].alternatives[0].reason);
assert.equal(selectReplacement(teams, 0, 2, '1512', characters), false, 'slot restore cannot add a new cross-team conflict');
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
const triple = [createTeam(front), createTeam(back), createTeam(front)];
const tripleConflict = findConflicts(triple).find(entries => entries[0].member.id === '1512');
assert.deepEqual(tripleConflict.map(entry => entry.half), [0, 1, 2]);
assert.equal(findConflicts(triple, 2).length, 1, 'a hidden third team is excluded');
assert.equal(replacementConflict(triple, 1, 2, '1313', 2), 'other', 'active conflicts are still checked');
const free = [createTeam(), createTeam(), createTeam()];
assert.deepEqual(memberIds(free[0]), [null, null, null, null]);
assert.equal(selectReplacement(free, 2, 3, '8008', characters, 3), true);
assert.equal(selectReplacement(free, 0, 0, '8010', characters, 3), false, 'different Trailblazer paths still conflict');
assert.equal(selectReplacement(free, 0, 0, '8010', characters, 2), true, 'the third team can be kept inactive during edits');
assert.deepEqual(findConflicts(free, 2), []);
assert.equal(findConflicts(free, 3).length, 1, 'reenabling the third team recomputes conflicts while retaining its lineup');
assert.equal(selectReplacement(free, 0, 2, '8002', characters, 2), false, 'one party cannot use two Trailblazer paths');
assert.ok(characters.has('1514') && characters.has('1515'), '4.8 collaboration characters are playable');
assert.equal(selectReplacement(free, 0, 3, 'hearthlorn', characters), false, 'unreleased characters cannot be placed');
assert.equal(selectReplacement(free, 0, 4, '1102', characters), false, 'editing is confined to the existing four slots');
assert.equal(selectReplacement(free, 0, 0, '', characters), true, 'clearing the slot resolves the conflict');
assert.deepEqual(findConflicts(free, 3), []);
assert.deepEqual(memberIds(free[2]), [null, null, null, '8008']);
console.log('PASS free and preset editing, context-safe recommendations, three-team duplicates, hidden draft preservation and restore');

const stored = new Map();
const view = { localStorage: { removeItem: key => stored.delete(key), getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) } };
const firstTab = readDraft(view, byId, characters).teams[0];
const secondTab = readDraft(view, byId, characters).teams[0];
firstTab.selected[0] = characters.get('1005');
secondTab.selected[1] = characters.get('1102');
saveSlot(view, 0, firstTab, 0);
saveSlot(view, 0, secondTab, 1);
assert.deepEqual(memberIds(readDraft(view, byId, characters).teams[0]), ['1005', '1102', null, null]);
saveTeam(view, 0, createTeam());
saveSlot(view, 0, firstTab, 0);
assert.deepEqual(memberIds(readDraft(view, byId, characters).teams[0]), [null, null, null, null]);
assert.equal(stored.size, 1, 'reset removes obsolete slot edits');
const partial = createTeam(front);
partial.selected[1] = null;
const hidden = createTeam();
hidden.selected[3] = characters.get('1102');
[partial, null, hidden].forEach((team, half) => saveTeam(view, half, team));
const restored = readDraft(view, byId, characters);
assert.equal(restored.activeCount, 2);
assert.equal(restored.teams[0].party, front);
assert.deepEqual(memberIds(restored.teams[0]), memberIds(partial));
assert.equal(restored.teams[1], null);
assert.deepEqual(memberIds(restored.teams[2]), [null, null, null, '1102']);

const smallerRoster = new Map(characters);
smallerRoster.delete(front.slots[0].member.id);
const retiredPreset = readDraft(view, new Map(), smallerRoster);
assert.equal(retiredPreset.teams[0].party, undefined);
assert.deepEqual(memberIds(retiredPreset.teams[0]), [null, null, ...memberIds(partial).slice(2)]);
const key = 'fluffy-team-planner-draft-v1';
stored.clear();
stored.set(key, JSON.stringify({ activeCount: 3, teams: [{ slots: ['1005', '1005', '8006', '8008'] }, null, { slots: ['1005'] }] }));
const legacy = readDraft(view, byId, characters);
assert.equal(legacy.activeCount, 3);
assert.deepEqual(memberIds(legacy.teams[0]), ['1005', null, '8006', null]);
assert.equal(legacy.teams[1], null);
assert.equal(findConflicts(legacy.teams).length, 1, 'duplicates between parties remain visible');
for (const invalid of ['{', 'null', '{"activeCount":4,"teams":{}}']) {
  stored.set(key, invalid);
  const fallback = readDraft(view, byId, characters);
  assert.equal(fallback.activeCount, 2);
  assert.deepEqual(fallback.teams.map(memberIds), Array(3).fill([null, null, null, null]));
}
// All previously supported storage formats permanently discard losing slots.
for (const format of ['legacy', 'party', 'slot']) {
  stored.clear();
  const saved = {slots: ['1005', '1005', '8006', '8008']};
  if (format === 'legacy') stored.set(key, JSON.stringify({teams:[saved]}));
  if (format === 'party') stored.set(key + ':0', JSON.stringify(saved));
  if (format === 'slot') saved.slots.forEach((id, i) => stored.set(key + ':0:original:' + i, JSON.stringify(id)));
  const team = readDraft(view, byId, characters).teams[0];
  assert.deepEqual(memberIds(team), ['1005', null, '8006', null]);
  for (const i of [0, 2]) {
    team.selected[i] = null;
    saveSlot(view, 0, team, i, characters);
  }
  assert.deepEqual(memberIds(readDraft(view, byId, characters).teams[0]), [null, null, null, null], format);
  team.selected[1] = characters.get('1005');
  saveSlot(view, 0, team, 1, characters);
  assert.deepEqual(memberIds(readDraft(view, byId, characters).teams[0]), [null, '1005', null, null], format);
}
const blocked = { get localStorage() { throw Error('storage blocked'); } };
assert.equal(readDraft(blocked, byId, characters).activeCount, 2);
assert.doesNotThrow(() => saveTeam(blocked, 0, partial));
console.log('PASS draft persistence, empty slots, hidden teams, retired IDs and inaccessible storage');

function storageTabs() {
  const entries = new Map();
  function openTab() {
    let rejectedWrites = 0;
    let unreadableKey;
    return {
      view: { localStorage: {
        getItem(key) {
          if (key === unreadableKey) throw new Error('storage read rejected');
          return entries.get(key) ?? null;
        },
        setItem(key, value) {
          if (rejectedWrites > 0) {
            rejectedWrites--;
            throw new Error('storage write rejected');
          }
          entries.set(key, value);
        },
        removeItem: key => entries.delete(key),
      } },
      rejectReadOf(key) { unreadableKey = key; },
      rejectWrites(count = 1) { rejectedWrites = count; },
    };
  }
  return [openTab(), openTab()];
}

const read = tab => readDraft(tab.view, byId, characters);
{
  const [editing, other] = storageTabs();
  saveTeam(editing.view, 0, createTeam(front));
  saveTeam(editing.view, 1, createTeam(back));
  const request = { half: 1, slot: 2, memberId: '1512', partyId: back.id, id: '1215' };
  const before = read(editing);
  assert.equal(isCurrentComparisonChoice(before.teams, request, characters, 2), true);
  const newer = read(other);
  assert.equal(selectReplacement(newer.teams, 0, 3, '1215', characters, 2), true);
  saveSlot(other.view, 0, newer.teams[0], 3, characters);
  assert.equal(isCurrentComparisonChoice(read(editing).teams, request, characters, 2), false,
    'an occupied candidate in another tab cannot be applied from stale options');
  assert.equal(read(editing).teams[1].selected[2].id, '1512');

  const fresh = read(other);
  assert.equal(selectReplacement(fresh.teams, 0, 3, '1414', characters, 2), true);
  saveSlot(other.view, 0, fresh.teams[0], 3, characters);
  const confirmed = read(editing);
  assert.equal(isCurrentComparisonChoice(confirmed.teams, request, characters, 2), true);
  assert.equal(selectReplacement(confirmed.teams, request.half, request.slot, request.id, characters, 2), true);
  saveSlot(editing.view, request.half, confirmed.teams[request.half], request.slot, characters);
  assert.equal(read(other).teams[1].selected[2].id, '1215');
  assert.equal(findConflicts(read(other).teams, 2).length, 0);
}

function editSlot(tab, draft, index, id) {
  assert.equal(selectReplacement(draft.teams, 0, index, id, characters), true);
  saveSlot(tab.view, 0, draft.teams[0], index, characters);
}

{
  const [editing, other] = storageTabs();
  saveTeam(editing.view, 0, createTeam());
  const draft = read(editing), otherDraft = read(other);
  editing.rejectWrites();
  editSlot(editing, draft, 0, '1005');
  assert.equal(memberIds(read(other).teams[0])[0], null, 'a rejected edit is absent from shared storage');
  editSlot(other, otherDraft, 1, '1102');
  editSlot(editing, draft, 2, '1202');
  assert.deepEqual(memberIds(read(other).teams[0]), ['1005', '1102', '1202', null],
    'the next edit saves the failed slot and the new slot while preserving the second tab’s edit');
}

{
  const [editing, other] = storageTabs();
  const draft = read(editing);
  editSlot(editing, draft, 0, '1002');
  const otherDraft = read(other);
  editing.rejectReadOf(key + ':0:original:0');
  editing.rejectWrites(Infinity);
  editSlot(editing, draft, 0, '1005');
  assert.equal(read(other).teams[0].selected[0]?.id, '1002');
  editSlot(other, otherDraft, 0, '1102');
  editing.rejectReadOf();
  editing.rejectWrites(0);
  editSlot(editing, draft, 1, '1202');
  assert.deepEqual(memberIds(read(other).teams[0]), ['1102', '1202', null, null],
    'a newer same-slot save survives a retry after the earlier slot read and write both failed');
}

for (const latestChoice of ['1102', '']) {
  const [editing, other] = storageTabs();
  const draft = read(editing);
  editSlot(editing, draft, 0, '1002');
  editing.rejectWrites(Infinity);
  editSlot(editing, draft, 0, '1005');
  editSlot(editing, draft, 0, latestChoice);
  assert.equal(read(other).teams[0].selected[0]?.id, '1002');
  editing.rejectWrites(0);
  editSlot(editing, draft, 2, '1202');
  assert.deepEqual(memberIds(read(other).teams[0]), [latestChoice || null, null, '1202', null],
    'reselecting or clearing a failed slot supersedes the earlier edit');
}

{
  const [editing, other] = storageTabs();
  const draft = read(editing);
  editing.rejectWrites();
  editSlot(editing, draft, 0, '1005');
  saveTeam(other.view, 0, createTeam(front));
  editSlot(editing, draft, 1, '1102');
  const current = read(editing);
  assert.equal(current.teams[0].party, front);
  assert.deepEqual(memberIds(current.teams[0]), memberIds(createTeam(front)), 'a new party invalidates edits to the old revision');
}

{
  const [editing, other] = storageTabs();
  other.view.localStorage.setItem(key, JSON.stringify({teams: [null]}));
  assert.equal(read(editing).teams[0], null, 'older drafts can explicitly have no party');
  const pending = createTeam(front);
  editing.rejectWrites();
  saveTeam(editing.view, 0, pending);
  assert.equal(read(other).teams[0], null);
  saveTeam(other.view, 0, createTeam(back));
  assert.equal(read(editing).teams[0].party, back);
  saveTeam(other.view, 0, null);
  assert.equal(other.view.localStorage.getItem(key + ':0'), 'null', 'previously open versions still recognize an explicit clear');
  assert.equal(read(editing).teams[0], null);
  saveTeam(editing.view, 0, pending);
  assert.equal(read(other).teams[0], null, 'a delayed party save cannot undo a newer clear');
}

// An existing bare null may first be read while storage is read-only.
{
  const [editing, other] = storageTabs();
  editing.view.localStorage.setItem(key + ':0', 'null');
  editing.rejectWrites(Infinity);
  assert.equal(read(editing).teams[0], null);
  const pending = createTeam(front);
  saveTeam(editing.view, 0, pending);
  editing.rejectWrites(0);
  pending.selected[0] = characters.get('1102');
  saveSlot(editing.view, 0, pending, 0, characters);
  assert.deepEqual(memberIds(read(other).teams[0]), memberIds(pending), 'recovery from read-only legacy null preserves the new party');
}

// Replay the previous release's two writes without delivering a storage event in between.
for (const legacy of [true, false]) {
  const [editing, other] = storageTabs();
  const storage = other.view.localStorage, partyKey = key + ':0';
  if (legacy) storage.setItem(partyKey, 'null');
  else saveTeam(other.view, 0, null);
  assert.equal(read(editing).teams[0], null);
  const pending = createTeam(front);
  editing.rejectWrites();
  saveTeam(editing.view, 0, pending);
  for (const previousClientValue of [{ revision: 'older-tab', party: back.id, slots: memberIds(createTeam(back)) }, null]) {
    const previous = JSON.parse(storage.getItem(partyKey))?.revision || 'original';
    storage.setItem(partyKey, JSON.stringify(previousClientValue));
    for (let i = 0; i < 4; i++) {
      const slot = `${partyKey}:${previous}:${i}`;
      storage.removeItem(slot);
      storage.removeItem(slot + ':discard');
    }
  }
  saveTeam(editing.view, 0, pending);
  assert.equal(read(other).teams[0], null, 'retries respect clears from a still-open older tab');
}

{
  const [editing, other] = storageTabs();
  saveTeam(editing.view, 0, createTeam(front));
  const storage = editing.view.localStorage;
  const write = storage.setItem;
  storage.setItem = (name, value) => {
    if (name === key + ':0' && value === 'null') throw new Error('cannot commit clear');
    write(name, value);
  };
  saveTeam(editing.view, 0, null);
  assert.equal(read(other).teams[0].party, front, 'an interrupted clear keeps the last saved party');
  storage.setItem = write;
  saveTeam(editing.view, 0, null);
  assert.equal(read(other).teams[0], null);
}

{
  const [editing, other] = storageTabs();
  const draft = read(editing);
  editing.rejectWrites(Infinity);
  editSlot(editing, draft, 0, '1005');
  editSlot(editing, draft, 1, '1102');
  assert.deepEqual(memberIds(draft.teams[0]), ['1005', '1102', null, null], 'editing continues while writes keep failing');
  assert.deepEqual(memberIds(read(other).teams[0]), [null, null, null, null]);
}

console.log('PASS slot write retries, other-tab edits, latest slot choice and stale revisions');
