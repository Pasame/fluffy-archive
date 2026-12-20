const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const roster = require('../site/zzz-agents.json');
const { catalogAgents } = require('../site/zzz-agents.cjs');
const { agentProfilePath } = require('../site/zzz-agent-profile.cjs');
const history = require('../site/zzz-agent-releases.json');
const docs = require('../site/content.json');
const html = fs.readFileSync(path.join(__dirname, '..', 'games/zzz/index.html'), 'utf8');
const iconFile = path.join(__dirname, '..', 'site/zzz-catalog-assets.json');
const catalogAssets = fs.existsSync(iconFile) ? JSON.parse(fs.readFileSync(iconFile, 'utf8')) : {};
const encodeHtml = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const expected = new Map();
const upcoming = new Map();
assert.equal(roster.verifiedAt, history.checkedAt);
assert.match(history.checkedAt, /\+09:00$/);
for (const release of history.releases) {
  assert.equal(new URL(release.source).protocol, 'https:');
  assert.ok(release.date <= history.checkedAt.slice(0, 10));
  for (const [key, rank] of [['S', 'S'], ['A', 'A'], ['special', '∞']]) {
    for (const name of release[key] || []) {
      assert.ok(!expected.has(name), '중복 출시 기록 ' + name);
      expected.set(name, { rank, date: release.date, version: release.version });
    }
  }
}
for (const release of history.upcoming) {
  assert.equal(new URL(release.source).protocol, 'https:');
  assert.ok(release.date >= history.checkedAt.slice(0, 10));
  assert.match(release.at, /\+09:00$/);
  assert.equal(release.at.slice(0, 10), release.date);
  assert.ok(Date.parse(release.at) > Date.parse(history.checkedAt));
  for (const [key, rank] of [['S', 'S'], ['A', 'A'], ['special', '∞']]) {
    for (const name of release[key] || []) {
      assert.ok(!expected.has(name) && !upcoming.has(name), '중복 출시 예정 기록 ' + name);
      upcoming.set(name, { rank, date: release.date, at: release.at, version: release.version });
    }
  }
}
const names = roster.agents.map(agent => agent.name);
assert.deepEqual([...names].sort(), [...expected.keys(), ...upcoming.keys()].sort());
assert.equal(expected.size, 64);
assert.equal(upcoming.size, 1);
assert.equal(new Set(roster.agents.map(agent => agent.id)).size, names.length);
assert.deepEqual(roster.announced.map(agent => [agent.id, agent.name, agent.element, agent.specialty, agent.faction]), [
  ['cecilia', '세실리아 로레이', '바람', '지원', 'AOD'],
  ['hugie', '휴기 허먼드', '얼음', '명파', '리두 타임즈'],
]);
assert.equal(catalogAgents.length, 67);
assert.equal(new Set(catalogAgents.map(agent => agent.id)).size, catalogAgents.length);
assert.throws(() => agentProfilePath('unregistered'), /공식 발표 도감 ID/);
assert.throws(() => agentProfilePath('../cecilia'), /공식 발표 도감 ID/);

const facets = [...html.matchAll(/<fieldset class="character-facet"><legend>([^<]+)<\/legend><div class="facet-options" data-character-filter-row="([^"]+)"/g)];
assert.deepEqual(facets.map(match => match.slice(1)), [['속성', 'element'], ['특성', 'path'], ['등급', 'rarity']]);
assert.match(html, /placeholder="이름 또는 초성 검색"[^>]*data-character-query/);
assert.match(html, /data-character-empty hidden>이 조건에 맞는 캐릭터가 없어요\. 검색어나 필터를 바꿔 주세요\.<\/p>/);
for (const [attribute, field, grouped] of [['element', 'element', 'baseElement'], ['path', 'specialty'], ['rarity', 'rank', 'internalRank']]) {
  const shown = [...html.matchAll(new RegExp('data-character-' + attribute + '="([^"]+)"', 'g'))];
  assert.deepEqual(shown.map(match => match[1]).sort(), [...new Set(roster.agents.map(agent => agent[grouped] || agent[field]))].sort());
}

const portraitHashes = new Set();
for (const agent of roster.agents) {
  const scheduled = upcoming.get(agent.name);
  const row = scheduled || expected.get(agent.name);
  assert.deepEqual([agent.rank, agent.released], [row.rank, row.date], agent.name);
  if (scheduled) {
    assert.equal(agent.releaseStatus, 'upcoming');
    assert.equal(agent.releaseAt, row.at);
    assert.equal(agent.releaseVersion, row.version);
  } else {
    assert.notEqual(agent.releaseStatus, 'upcoming');
    if (agent.releaseVersion) assert.equal(agent.releaseVersion, row.version);
  }
  assert.match(agent.id, /^\d+$/);
  assert.ok(agent.element && agent.specialty && agent.faction);
  assert.equal(agent.portrait, `site/assets/zzz/agents/${agent.id}.webp`);
  assert.equal(new URL(agent.portraitSource).protocol, 'https:');
  const bytes = fs.readFileSync(path.join(__dirname, '..', agent.portrait));
  assert.match(bytes.toString('ascii', 8, 12), /^WEBP$/);
  portraitHashes.add(createHash('sha256').update(bytes).digest('hex'));
  if (agent.guide) assert.ok(docs.some(doc => doc.id === agent.guide && doc.game === 'zzz'));
}
assert.equal(portraitHashes.size, names.length, '편성 버전마다 고유한 얼굴');
const cards = [...html.matchAll(/<a class="character-tile zzz-agent"[^>]+data-agent="([a-z0-9-]+)"[^>]*>[\s\S]*?<\/a>/g)];
const byName = new Intl.Collator('ko').compare;
const latest = [...catalogAgents].sort((a, b) =>
  Number(b.releaseStatus === 'upcoming') - Number(a.releaseStatus === 'upcoming') ||
  (b.released || '').localeCompare(a.released || '') || byName(a.name.replace(/[「」]/g, ''), b.name.replace(/[「」]/g, '')));
assert.deepEqual(cards.map(match => match[1]), latest.map(agent => agent.id), 'all released and scheduled agents appear once in the default date order');
const byId = new Map(catalogAgents.map(agent => [agent.id, agent]));
for (const [card, id] of cards) {
  const agent = byId.get(id);
  assert.ok(card.includes(`href="../../games/zzz/agents/${id}/index.html"`), `${agent.name} uses a usable profile link`);
  assert.ok(card.includes(`data-element="${agent.element}"`) && card.includes(`data-path="${agent.specialty}"`), `${agent.name} remains filterable by confirmed traits`);
  assert.equal(card.includes('data-rarity="'), Boolean(agent.rank));
  if (agent.rank) assert.ok(card.includes(`data-rarity="${agent.rank}"`));
  assert.ok(card.includes(`<img class="character-portrait" src="../../${agent.portrait}"`), `${agent.name} uses its current roster portrait`);
  assert.ok(card.includes(`<span class="character-name">${encodeHtml(agent.name)}</span>`));
  const rows = ['character-portrait', 'character-name', ...(card.includes('class="character-rank"') ? ['character-rank'] : []), 'character-traits'];
  if (agent.rank) assert.ok(rows.includes('character-rank'));
  if (agent.releaseStatus === 'upcoming') {
    assert.match(card, /data-upcoming/);
    assert.match(card, agent.releaseVersion ? /3\.4 미출시/ : /class="character-release">미출시</);
    rows.push('character-release');
  } else {
    assert.doesNotMatch(card, /data-upcoming|미출시/);
  }
  assert.deepEqual([...card.matchAll(/class="(character-(?:portrait|name|rank|traits|release))"/g)].map(match => match[1]), rows);
  const rank = agent.rank === '∞' ? '전용 등급 (∞)' : agent.rank + '급';
  const labels = [...card.matchAll(/role="img" aria-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, agent.rank ? [rank] : [], `${agent.name} only shows a named rank image if verified`);
  const traitLabels = [...card.matchAll(/<span class="sr-only">([^<]+) <\/span><span>([^<]+)<\/span>/g)];
  assert.deepEqual(traitLabels.map(match => match.slice(1)), [['속성', agent.element], ['특성', agent.specialty]], `${agent.name} has readable traits`);
  for (const [kind, value] of [['ranks', agent.rank], ['elements', agent.element], ['specialties', agent.specialty]].filter(([, value]) => value)) {
    const entry = catalogAssets[kind]?.[value];
    const asset = typeof entry === 'string' ? entry : entry?.path;
    const markup = card.split(`class="zzz-icon zzz-icon--${kind}"`)[1]?.split('class="zzz-icon zzz-icon--')[0];
    if (asset) {
      if (kind !== 'ranks') assert.ok(markup?.startsWith(` data-zzz-icon-value="${value}" aria-hidden="true"`), `${agent.name}: decorative ${kind} icon`);
      assert.ok(markup.includes(`src="../../${asset}"`) && fs.statSync(path.join(__dirname, '..', asset)).size > 0, `${agent.name}: installed ${kind} asset`);
    } else if (kind === 'ranks') {
      assert.ok(markup.includes(`<span aria-hidden="true">${value}</span>`), `${agent.name}: accessible rank text fallback`);
    } else {
      assert.equal(markup, undefined, `${agent.name}: visible trait label is sufficient without the icon`);
    }
  }
}
for (const agent of roster.announced) {
  assert.equal(agent.releaseStatus, 'upcoming');
  assert.equal(agent.announcementDate, '2026-11-28');
  assert.ok(agent.aliases.some(alias => /^[A-Za-z]+ [A-Za-z]+$/.test(alias)));
  for (const field of ['released', 'releaseAt', 'releaseVersion', 'rank']) assert.equal(Object.hasOwn(agent, field), false);
  assert.equal(new URL(agent.portraitSource).hostname, 'fastcdn.hoyoverse.com');
  const bytes = fs.readFileSync(path.join(__dirname, '..', agent.portrait));
  assert.match(bytes.toString('ascii', 8, 12), /^WEBP$/);
  portraitHashes.add(createHash('sha256').update(bytes).digest('hex'));
  const profile = fs.readFileSync(path.join(__dirname, '..', agentProfilePath(agent.id)), 'utf8');
  assert.ok(profile.includes(agent.portrait));
  assert.match(profile, /zzz-profile-status">미출시|zzz-profile-status">출시 예정/);
  assert.match(profile, /출시일 미정/);
  assert.doesNotMatch(profile, /class="character-rank-label"|class="profile-nav zzz-profile-nav"|datetime="(?:undefined|)"/);
  assert.equal(profile.includes('data-zzz-profile-faction='), Boolean(catalogAssets.factions[agent.faction]?.profileName));
  assert.ok(profile.includes(agent.summary));
  for (const source of agent.sources) {
    assert.equal(new URL(source.url).protocol, 'https:');
    assert.ok(profile.includes(encodeHtml(source.url)));
  }
}
assert.equal(portraitHashes.size, catalogAgents.length, '예고 초상도 실제로 구별된다');
assert.doesNotMatch(html, /<dialog id="agent-detail"|id="zzz-team-template-|data-zzz-team-ref=/, 'the catalog links to standalone profiles');
assert.deepEqual([...html.matchAll(/<(?:button|a) [^>]*data-zzz-catalog-tab="([^"]+)"/g)].map(match => match[1]), ['agents', 'party', 'tool', 'bosses', 'bangboo', 'guide']);
const pyrois = roster.agents.find(agent => agent.id === '1551');
assert.equal(pyrois.rank, '∞');
assert.equal(pyrois.internalRank, 'S');
assert.equal(new URL(pyrois.rankSource).hostname, 'zenless.hoyoverse.com');
assert.match(pyrois.rankNote, /내부 분류는 S/);
assert.match(html, /data-character-rarity="S" data-character-aliases="∞"/);
assert.match(html, /data-agent="1551"[^>]*data-rank="전용 등급 \(∞\)"/);
assert.match(html, /data-agent="1551"[^>]*data-rarity="∞"/);
assert.doesNotMatch(html, /data-agent="1551"[^>]*data-rarity="S"/);
assert.doesNotMatch(html, /data-detail-portrait=/);
const sun = byId.get('1601');
assert.equal(sun.name, '태양을 가져온 자');
assert.equal(sun.element, '요원');
assert.equal(sun.baseElement, '불');
assert.equal(sun.specialty, '단조');
assert.ok(sun.aliases.includes('선브링어'));
assert.match(html, /data-character-element="불"[^>]*data-character-aliases="요원"/);
assert.equal(byId.get('1581').element, '루멘');
assert.equal(byId.get('1581').baseElement, undefined);
assert.ok(cards.find(([, id]) => id === '1601')[0].includes('태양을 가져온 자|선브링어'));
assert.match(html, /data-character-element="얼음"[^>]*data-character-aliases="서리"/);
assert.notEqual(byId.get('1661').releaseStatus, 'upcoming');

const guidePanel = '<div id="catalog-guide" data-view-panel="guide" class="doc-grid">';
assert.ok(html.includes(guidePanel) && html.indexOf(guidePanel) < html.indexOf('id="catalog-agents"'));
assert.match(html.slice(html.indexOf(guidePanel), html.indexOf('id="catalog-agents"')),
  /<a[^>]+href="\.\.\/\.\.\/guides\/zzz-first-squad\/index\.html"/);

const countRank = rank => roster.agents.filter(agent => agent.rank === rank).length;
console.log(`PASS ZZZ: ${expected.size} Korean releases + ${upcoming.size} scheduled + ${roster.announced.length} announced, ${countRank('S')} S / ${countRank('A')} A / ${countRank('∞')} special, profile links and guide fallback`);
if (!fs.existsSync(iconFile)) console.log('INFO ZZZ icon manifest absent; metadata checks used text fallbacks.');
