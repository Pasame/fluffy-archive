const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const roster = require('./site/zzz-agents.json');
const history = require('./site/zzz-agent-releases.json');
const docs = require('./site/content.json');
const html = fs.readFileSync(path.join(__dirname, 'games/zzz/index.html'), 'utf8');
const iconFile = path.join(__dirname, 'site/zzz-catalog-assets.json');
const catalogAssets = fs.existsSync(iconFile) ? JSON.parse(fs.readFileSync(iconFile, 'utf8')) : {};

const expected = new Map();
assert.equal(roster.verifiedAt, history.checkedAt);
assert.match(history.checkedAt, /\+09:00$/);
for (const release of history.releases) {
  assert.equal(new URL(release.source).protocol, 'https:');
  assert.ok(release.date <= history.checkedAt.slice(0, 10));
  for (const [key, rank] of [['S', 'S'], ['A', 'A'], ['special', '∞']]) {
    for (const name of release[key] || []) {
      assert.ok(!expected.has(name), '중복 출시 기록 ' + name);
      expected.set(name, [rank, release.date]);
    }
  }
}
const names = roster.agents.map(agent => agent.name);
assert.deepEqual([...names].sort(), [...expected.keys()].sort());
assert.equal(new Set(roster.agents.map(agent => agent.id)).size, names.length);
for (const name of history.nextUpdate.excluded) assert.ok(!expected.has(name), name);

for (const [attribute, field] of [['element', 'element'], ['path', 'specialty'], ['rarity', 'rank']]) {
  const shown = [...html.matchAll(new RegExp('data-character-' + attribute + '="([^"]+)"', 'g'))];
  assert.deepEqual(shown.map(match => match[1]).sort(), [...new Set(roster.agents.map(agent => agent[field]))].sort());
}

const portraitHashes = new Set();
for (const agent of roster.agents) {
  assert.deepEqual([agent.rank, agent.released], expected.get(agent.name), agent.name);
  assert.match(agent.id, /^\d+$/);
  assert.ok(agent.element && agent.specialty && agent.faction);
  assert.equal(agent.portrait, `site/assets/zzz/agents/${agent.id}.webp`);
  assert.equal(new URL(agent.portraitSource).protocol, 'https:');
  const bytes = fs.readFileSync(path.join(__dirname, agent.portrait));
  assert.match(bytes.toString('ascii', 8, 12), /^WEBP$/);
  portraitHashes.add(createHash('sha256').update(bytes).digest('hex'));
  if (agent.guide) assert.ok(docs.some(doc => doc.id === agent.guide && doc.game === 'zzz'));
}
assert.equal(portraitHashes.size, names.length, '편성 버전마다 고유한 얼굴');
const cards = [...html.matchAll(/<a class="character-tile zzz-agent"[^>]+data-agent="(\d+)"[^>]*>[\s\S]*?<\/a>/g)];
const byName = new Intl.Collator('ko').compare;
const latest = [...roster.agents].sort((a, b) =>
  b.released.localeCompare(a.released) || byName(a.name.replace(/[「」]/g, ''), b.name.replace(/[「」]/g, '')));
assert.deepEqual(cards.map(match => match[1]), latest.map(agent => agent.id), 'all released agents appear once in the default date order');
const byId = new Map(roster.agents.map(agent => [agent.id, agent]));
for (const [card, id] of cards) {
  const agent = byId.get(id);
  assert.ok(card.includes(`href="../../games/zzz/agents/${id}/index.html"`), `${agent.name} uses a usable profile link`);
  assert.ok(card.includes(`data-rarity="${agent.rank}"`) && card.includes(`data-element="${agent.element}"`)
    && card.includes(`data-path="${agent.specialty}"`), `${agent.name} remains filterable by all three traits`);
  assert.ok(card.includes(`src="../../${agent.portrait}"`), `${agent.name} uses its current roster portrait`);
  const rank = agent.rank === '∞' ? '전용 등급 (∞)' : agent.rank + '급';
  const labels = [...card.matchAll(/role="img" aria-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, [rank, '속성 ' + agent.element, '특성 ' + agent.specialty], `${agent.name} has three named icons`);
  for (const [kind, value] of [['ranks', agent.rank], ['elements', agent.element], ['specialties', agent.specialty]]) {
    const entry = catalogAssets[kind]?.[value];
    const asset = typeof entry === 'string' ? entry : entry?.path;
    const markup = card.split(`class="zzz-icon zzz-icon--${kind}"`)[1].split('class="zzz-icon zzz-icon--')[0];
    if (asset) {
      assert.ok(markup.includes(`src="../../${asset}"`) && fs.statSync(path.join(__dirname, asset)).size > 0, `${agent.name}: installed ${kind} asset`);
    } else {
      assert.ok(markup.includes(`<span aria-hidden="true">${value}</span>`), `${agent.name}: accessible ${kind} text fallback`);
    }
  }
}
assert.doesNotMatch(html, /<dialog id="agent-detail"|id="zzz-team-template-|data-zzz-team-ref=/, 'the catalog links to standalone profiles');
assert.deepEqual([...html.matchAll(/data-zzz-catalog-tab="([^"]+)"/g)].map(match => match[1]), ['agents', 'bosses', 'guide']);
const pyrois = roster.agents.find(agent => agent.id === '1551');
assert.equal(pyrois.rank, '∞');
assert.equal(pyrois.internalRank, 'S');
assert.equal(new URL(pyrois.rankSource).hostname, 'zenless.hoyoverse.com');
assert.match(pyrois.rankNote, /내부 분류는 S/);
assert.match(html, /data-agent="1551"[^>]*data-rank="전용 등급 \(∞\)"/);
assert.match(html, /data-agent="1551"[^>]*data-rarity="∞"/);
assert.doesNotMatch(html, /data-agent="1551"[^>]*data-rarity="S"/);
assert.doesNotMatch(html, /data-detail-portrait=/);

const guidePanel = '<div id="catalog-guide" data-view-panel="guide">';
assert.ok(html.includes(guidePanel) && html.indexOf(guidePanel) < html.indexOf('id="catalog-agents"'));
assert.match(html.slice(html.indexOf(guidePanel), html.indexOf('id="catalog-agents"')),
  /<a[^>]+href="\.\.\/\.\.\/guides\/zzz-first-squad\/index\.html"/);

const countRank = rank => roster.agents.filter(agent => agent.rank === rank).length;
console.log(`PASS ZZZ: ${expected.size} Korean releases, ${countRank('S')} S / ${countRank('A')} A / ${countRank('∞')} special, profile links and guide fallback`);
if (!fs.existsSync(iconFile)) console.log('INFO ZZZ icon manifest absent; metadata checks used text fallbacks.');
