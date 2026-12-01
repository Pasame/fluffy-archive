const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const roster = require('./site/zzz-agents.json');
const history = require('./site/zzz-agent-releases.json');
const docs = require('./site/content.json');
const html = fs.readFileSync(path.join(__dirname, 'games/zzz/index.html'), 'utf8');

const expected = new Map();
assert.equal(roster.verifiedAt, history.checkedAt);
assert.match(history.checkedAt, /\+09:00$/);
for (const release of history.releases) {
  assert.equal(new URL(release.source).protocol, 'https:');
  assert.ok(release.date <= history.checkedAt.slice(0, 10));
  for (const rank of ['S', 'A']) {
    for (const name of release[rank] || []) {
      assert.ok(!expected.has(name), '중복 출시 기록 ' + name);
      expected.set(name, [rank, release.date]);
    }
  }
}
const names = roster.agents.map(agent => agent.name);
assert.deepEqual([...names].sort(), [...expected.keys()].sort());
assert.equal(new Set(roster.agents.map(agent => agent.id)).size, names.length);
for (const name of history.nextUpdate.excluded) assert.ok(!expected.has(name), name);

for (const [attribute, field] of [['element', 'element'], ['path', 'specialty']]) {
  const shown = [...html.matchAll(new RegExp('data-character-' + attribute + '="([^"]+)"', 'g'))];
  assert.deepEqual(shown.map(match => match[1]).sort(), [...new Set(roster.agents.map(agent => agent[field]))].sort());
}

const portraitHashes = new Set();
for (const agent of roster.agents) {
  assert.deepEqual([agent.rank, agent.released], expected.get(agent.name), agent.name);
  assert.match(agent.id, /^\d+$/);
  assert.ok(agent.element && agent.specialty && agent.faction);
  for (const file of [agent.portrait, agent.detailPortrait].filter(Boolean)) {
    assert.match(file, /^site\/assets\/[\w/-]+\.webp$/);
    assert.ok(fs.statSync(path.join(__dirname, file)).size > 0);
  }
  assert.equal(new URL(agent.portraitSource).protocol, 'https:');
  if (agent.detailPortrait) assert.equal(new URL(agent.detailPortraitSource).protocol, 'https:');
  const bytes = fs.readFileSync(path.join(__dirname, agent.portrait));
  assert.match(bytes.toString('ascii', 8, 12), /^WEBP$/);
  portraitHashes.add(createHash('sha256').update(bytes).digest('hex'));
  if (agent.guide) assert.ok(docs.some(doc => doc.id === agent.guide && doc.game === 'zzz'));
}
assert.equal(portraitHashes.size, names.length, '편성 버전마다 고유한 얼굴');
assert.deepEqual([...html.matchAll(/data-agent="(\d+)"/g)].map(match => match[1]).sort(),
  roster.agents.map(agent => agent.id).sort());
console.log(`PASS ZZZ: ${expected.size} Korean releases, ${roster.agents.filter(agent => agent.rank === 'S').length} S / ${roster.agents.filter(agent => agent.rank === 'A').length} A, portraits and guide targets`);
