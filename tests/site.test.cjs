const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildArchive, games } = require('../site/build.cjs');
const art = require('../art.json');
const root = path.resolve(__dirname, '..');
const encodeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const result = buildArchive(root, art);
assert.equal(result.games, 6);
assert.deepEqual(games.map(g => g.id), ['hsr', 'zzz', 'genshin', 'nte', 'wuwa', 'silverpalace']);
assert.ok(result.documents >= 9, 'initial published guides exist');
const docs = require('../site/content.json');
const gameImages = require('../site/game-images.json');
const { catalogAgents: zzzAgents } = require('../site/zzz-agents.cjs');
const announcementIds = new Set(require('../site/zzz-agents.json').announced.map(agent => agent.id));
const registered = require('../site/registered-catalog.cjs').loadRegisteredCatalogs(root, games);
const zzzProfilePages = zzzAgents.map(agent => `games/zzz/agents/${agent.id}/index.html`);
const { bosses: bossRoster, listed: listedBosses } = require('../qa/field-guide.cjs');
const bossPages = bossRoster.map(boss => `games/zzz/bosses/${boss.id}/index.html`);
const { entries: bangboos } = require('../site/zzz-bangboo.json');
const bangbooCatalog = 'games/zzz/bangboo/index.html';
const bangbooPages = bangboos.map(item => `games/zzz/bangboo/${item.id}/index.html`);
const squadDataAsset = 'zzz-squad-data.generated.js';
const squadRuntime = ['zzz-additional-abilities.js', squadDataAsset, 'zzz-squad-badges.js'];
const squadExport = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'site', squadDataAsset), 'utf8'), squadExport);
assert.equal(JSON.stringify(squadExport.window.zzzSquadAbilityData),
  JSON.stringify(require('../site/zzz-additional-abilities.json')), 'offline squad data exports the build input unchanged');
const squadProfile = fs.readFileSync(path.join(root, 'games/zzz/agents/1581/index.html'), 'utf8');
assert.ok(squadProfile.indexOf('site/zzz-bangboo.js?v=') > 0 &&
  squadProfile.indexOf('site/zzz-bangboo.js?v=') < squadProfile.indexOf('site/zzz-formation-selector.js?v='),
  'the manual picker can use the shared Bangboo rules on initial load');
for (const page of ['games/zzz/agents/1581/index.html', 'games/zzz/bosses/index.html', 'games/zzz/bosses/integrated-kusarikku/index.html',
  'games/zzz/index.html', 'tools/zzz-parties/index.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  let offset = -1;
  for (const asset of ['zzz-squad-badges.css', ...squadRuntime]) {
    const hash = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, 'site', asset))).digest('hex').slice(0, 12);
    const link = html.indexOf(`site/${asset}?v=${hash}`);
    assert.ok(link > offset && link >= 0, `${page} loads current ${asset} in dependency order`);
    offset = link;
  }
}
for (const page of [bangbooCatalog, 'games/zzz/agents/1651/index.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(!html.includes(squadDataAsset), `${page} has no squad rules to load`);
}
console.log('PASS squad rules ship as versioned offline assets only on lineup pages');
const partyGroups = require('../site/party-groups.json');
const groupForParty = new Map(partyGroups.flatMap(group => group.variants.map(id => [id, group])));
const known = new Set([...docs.map(doc => doc.id), ...partyGroups.map(group => group.id), 'aha', 'gacha', 'materials']);
for (const doc of docs) {
  for (const related of doc.related || []) assert.ok(known.has(related), `${doc.id} has valid related document ${related}`);
}
console.log('PASS archive content has unique IDs, valid related documents and six games');

const equipmentGames = ['hsr', 'zzz', 'genshin', 'wuwa', 'nte', 'silverpalace'];
const finderPages = games.map(({id}) => `tools/${id}-parties/index.html`);
const archiveToolPages = [...finderPages, 'tools/hsr-teams/index.html', ...equipmentGames.map(id => `tools/${id}-equipment/index.html`)];
const registeredPages = [...registered.values()].flatMap(catalog => catalog.profiles.map(page => page.path));
const pages = ['index.html', 'search/index.html', 'tools/index.html', 'tools/gacha/index.html', 'tools/materials/index.html', 'games/zzz/bosses/index.html', ...bossPages, bangbooCatalog, ...bangbooPages, ...archiveToolPages, ...games.map(game => `games/${game.id}/index.html`), ...zzzProfilePages, ...registeredPages, ...docs.map(doc => `guides/${doc.id}/index.html`), ...partyGroups.map(group => `guides/${group.id}/index.html`)];
const checkedTargets = new Set();
const expectedVersions = ['styles.css','app.js'].map(asset=>[asset,
  require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, 'site', asset))).digest('hex').slice(0,12)]);
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(html.includes('lang="ko"'));
  for (const [asset,version] of expectedVersions) {
    assert.ok(html.includes(`site/${asset}?v=${version}`), `${page} loads the matching ${asset} version`);
  }
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|data:|#)/.test(link)) continue;
    const relative = link.split(/[?#]/)[0];
    const target = path.resolve(root, path.dirname(page), relative);
    assert.ok(target.startsWith(root + path.sep), `${page} link stays in project`);
    if (!checkedTargets.has(target)) {
      assert.ok(fs.existsSync(target), `${page} has existing relative target ${link}`);
      checkedTargets.add(target);
    }
  }
}
console.log('PASS generated pages have valid links and assets under a Pages project path');

const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.deepEqual(new Set(Object.keys(gameImages)), new Set(games.map(game => game.id)));
const englishTitles = {
  hsr: 'Honkai: Star Rail', zzz: 'Zenless Zone Zero', genshin: 'Genshin Impact',
  nte: 'Neverness to Everness', wuwa: 'Wuthering Waves', silverpalace: 'Silver Palace',
};
for (const game of games) {
  const { local } = gameImages[game.id];
  const gamePage = fs.readFileSync(path.join(root, `games/${game.id}/index.html`), 'utf8');
  const heading = gamePage.match(/<div class="game-title">[\s\S]*?<h1>([^<]+)<\/h1>/);
  assert.equal(heading?.[1], encodeHtml(game.name), game.id);
  assert.equal(heading[0].match(/<p class="eyebrow" lang="en">([^<]+)<\/p>/)?.[1], englishTitles[game.id], game.id);
  const board = gamePage.match(/<aside class="info-board">([\s\S]*?)<\/aside>/)?.[1];
  assert.ok(board?.includes('<h2>빠른 이동</h2>') && board.includes('data-game-recent') &&
    board.includes('data-game-live') && board.includes('data-game-deadline') && board.includes(`href="${game.official}"`), game.id);
  for (const name of [englishTitles[game.id], game.name, game.short, game.compact].filter(Boolean)) {
    assert.ok(game.searchNames.includes(name), name);
  }
  assert.ok(heading[0].includes(`<img class="game-symbol" src="../../${local}" alt=""`), `${game.id} heading uses the shared icon`);
  const homeCard = home.split(`href="games/${game.id}/index.html"`)[1]?.split('</a>')[0];
  assert.ok(homeCard?.includes(`<img class="game-cover" src="${local}" alt=""`), `${game.id} home uses the same icon`);
  assert.ok(fs.statSync(path.join(root, local)).size > 0, `${game.id} icon is local and nonempty`);
}
console.log('PASS all six game headings use the same local icon as the home cards');
const redeemCodes = require('../site/redeem-codes.json');
const htmlAttribute = (attributes, name) => attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const renderedCodes = [...home.matchAll(/<li\b([^>]*\bdata-game="[^" ]+"[^>]*)>([\s\S]*?)<\/li>/g)];
const codeFilters = [...home.matchAll(/<button\b([^>]*\bdata-code-filter="[^" ]+"[^>]*)>([\s\S]*?)<\/button>/g)];
assert.deepEqual(codeFilters.map(([, attributes]) => [htmlAttribute(attributes, 'data-code-filter'), htmlAttribute(attributes, 'aria-pressed')]),
  games.map(({id}) => [id, String(id === 'hsr')]), 'exactly one game starts selected, with no all-games filter');
for (const {id, name} of games) {
  const [, attributes, button] = codeFilters.find(([, attrs]) => htmlAttribute(attrs, 'data-code-filter') === id);
  assert.equal(htmlAttribute(attributes, 'aria-label'), encodeHtml(name));
  assert.ok(button.includes(`src="${gameImages[id].local}"`) && button.includes(encodeHtml(name)), id);
}
assert.equal(renderedCodes.length, redeemCodes.codes.length);
const kstDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const seenCodes = new Set();
const permanentCodes = new Set(['STARRAILGIFT', 'ZENLESSGIFT', 'GENSHINGIFT', 'WUTHERINGGIFT']);
assert.deepEqual(new Set(redeemCodes.codes.filter(x => x.availability === 'permanent').map(x => x.code)), permanentCodes);
for (const {game, code, sources, validFrom, validThrough, redeemUrl, deadlineNote} of redeemCodes.codes) {
  assert.ok(games.some(entry => entry.id === game));
  assert.ok(code && !seenCodes.has(game + ':' + code));
  seenCodes.add(game + ':' + code);
  assert.ok(sources.length && sources.every(url => new URL(url).protocol === 'https:'));
  if (redeemUrl) assert.equal(new URL(redeemUrl).searchParams.get('code'), code);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(validThrough);
  const permanent = permanentCodes.has(code);
  let end = '', date = permanent ? '영구' : '??/??', time;
  if (permanent) assert.ok(!validThrough, code);
  if (validThrough) {
    if (dateOnly) {
      end = Date.parse(validThrough + 'T15:00:00Z');
      date = validThrough.slice(5).replace('-', '/');
    } else {
      assert.match(validThrough, /T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z)$/);
      end = Date.parse(validThrough) + 1000;
      const kst = Object.fromEntries(kstDateTime.formatToParts(new Date(validThrough)).map(({type, value}) => [type, value]));
      date = `${kst.month}/${kst.day}`;
      time = `${kst.hour}:${kst.minute}:${kst.second}`;
    }
    assert.ok(Number.isFinite(end));
  }
  const value = `<code>${encodeHtml(code)}</code>`;
  const row = renderedCodes.find(([, attributes, content]) => htmlAttribute(attributes, 'data-game') === game && content.includes(value));
  assert.ok(row, `${game}/${code} appears in the home panel`);
  const [, attributes, content] = row;
  assert.equal(htmlAttribute(attributes, 'data-end'), String(end), `${code} has its own exclusive KST cutoff`);
  if (validFrom) {
    assert.match(validFrom, /T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z)$/);
    assert.ok(!end || Date.parse(validFrom) < end);
    assert.equal(htmlAttribute(attributes, 'data-start'), String(Date.parse(validFrom)));
  }
  if (redeemUrl) assert.ok(content.includes(`href="${encodeHtml(redeemUrl)}"`), `${code} keeps its official redeem link`);
  const deadline = content.match(/<(\w+)\b([^>]*\bclass="(?:[^" ]+ )*code-deadline(?: [^"]+)?"[^>]*)>([^<]*)<\/\1>/);
  const clock = time && !time.startsWith('23:59') ? ' ' + time.slice(0, 5) : '';
  assert.equal(deadline?.[3], '~' + date + clock, `${code} distinguishes timed, dated, permanent, and unannounced deadlines`);
  assert.ok(!content.includes('data-code-used') && !home.includes('data-code-unused'));
  assert.ok(content.includes('class="code-expiry"'));
  const detail = htmlAttribute(deadline[2], 'title') || '';
  if (validThrough) {
    assert.ok(detail.includes(date) && detail.includes('까지'), `${code} has the full date in its deadline title`);
    if (time) assert.ok(detail.includes(time) && detail.includes('KST'), `${code} keeps its last valid KST second in the title`);
  } else if (permanent) {
    assert.match(detail, /영구/);
    assert.doesNotMatch(content, /기한 미공개|마감 시각/);
    if (code === 'GENSHINGIFT') assert.match(detail, /한도/);
    if (deadlineNote) assert.ok(content.includes('교환 조건') && detail.includes(deadlineNote));
  } else {
    assert.ok(detail.includes('기한 미공개'), `${code} explains the unknown-date marker`);
    assert.doesNotMatch(content, /영구/);
  }
  assert.ok(content.includes(`aria-label="${encodeHtml(code)} 복사"`), `${code} has its own copy button`);
}
console.log('PASS home redeem codes have six single-game filters, compact dates, sources and correct KST cutoffs');

const redirect = home.match(/<script>\s*(function forwardCalculatorShare[\s\S]*?)<\/script>/)[1];
for (const base of ['https://pasame.github.io/fluffy-archive/', 'https://pasame.github.io/fluffy-archive/index.html']) {
  let destination;
  const location = { href: base + '?from=old#aha=encoded-value', hash: '#aha=encoded-value', search: '?from=old', replace(value) { destination = value; } };
  vm.runInNewContext(redirect, { location, URL, addEventListener() {} });
  assert.equal(destination, 'https://pasame.github.io/fluffy-archive/tools/aha/index.html?from=old#aha=encoded-value');
}
let redirected = false;
let onHashChange;
const location = { href: 'https://pasame.github.io/fluffy-archive/', hash: '#games', search: '', replace() { redirected = true; } };
vm.runInNewContext(redirect, { location, URL, addEventListener(name, callback) { if (name === 'hashchange') onHashChange = callback; } });
assert.equal(redirected, false, 'normal archive hash does not open calculator');
location.hash = '#aha=another-share';
onHashChange();
assert.equal(redirected, true, 'shares opened on the already loaded home still reach the calculator');
console.log('PASS legacy Aha shares preserve query and hash without redirecting normal visitors');

const calculator = fs.readFileSync(path.join(root, 'tools/aha/index.html'), 'utf8');
for (const source of ['engine.js', 'state.js', 'app.js']) {
  assert.ok(calculator.includes(fs.readFileSync(path.join(root, source), 'utf8')), `standalone calculator contains current ${source}`);
}
assert.ok(!/<script[^>]+src=/.test(calculator));
assert.ok(!/<link[^>]+rel="stylesheet"/.test(calculator));
console.log('PASS moved calculator remains self-contained and includes unmodified source modules');

const profiles = require('../site/profiles.json');
const releasedRoster = require('../site/hsr-roster.json');
const assets = require('../site/assets-manifest.json');
const conditionTags = require('../site/build-conditions.json');
const coneLabels = require('../site/cone-labels.json').cones;
for (const [profileId, builds] of Object.entries(conditionTags)) {
  const profile = profiles.find(item => item.id === profileId);
  assert.ok(profile, `condition profile ${profileId} exists`);
  for (const [buildId, tags] of Object.entries(builds)) {
    assert.ok(profile.targetBuilds.some(build => build.id === buildId));
    assert.ok(tags.length > 0 && tags.length <= 4 && tags.every(tag => tag.trim()));
    assert.equal(new Set(tags).size, tags.length);
  }
}
assert.equal(coneLabels['23044'].owner, '파이논');
assert.equal(coneLabels['24000'].owner, undefined, 'Herta shop cones are not character signatures');
assert.equal(new Set(profiles.map(profile => profile.characterId)).size, profiles.length, 'one guide per playable form');
assert.deepEqual(new Set(profiles.map(profile => profile.characterId)), new Set(releasedRoster.characters.map(character => character.id)), 'all released character forms have guides');
for (const character of releasedRoster.characters) {
  const profile = profiles.find(item => item.characterId === character.id);
  assert.equal(profile.path, character.path, `${character.id} Path matches game data`);
  assert.equal(profile.element, character.element, `${character.id} element matches game data`);
  assert.ok(profile.related.length, `${profile.id} links to a party or replacement role`);
}
const tierCases = [
  ['hsr-xueyi', 'hybrid', '치명타 피해', '140%', '120~140%+'],
  ['hsr-xueyi', 'hybrid', '치명타 확률', '—', '60~70%+'],
  ['hsr-xueyi', 'break', '속도', '145', '145+'],
  ['hsr-xueyi', 'break', '격파 특수효과', '200%', '200%+'],
  ['hsr-sunday', 'sync', '치명타 피해', '200%', '180~220%+'],
  ['hsr-march-7th', 'march-7th-shield', '방어력', '3000', '2800~3400+'],
  ['hsr-march-7th', 'march-7th-freeze', '방어력', '—', '1800~2200+'],
  ['hsr-trailblazer-preservation', 'trailblazer-preservation-shield', '방어력', '—', '2500+'],
];
for (const [id, buildId, label, value, final] of tierCases) {
  const build = profiles.find(p => p.id === id).targetBuilds.find(b => b.id === buildId);
  const row = build.targetStats.find(stat => stat.label === label);
  assert.deepEqual([row.value, row.final], [value, final], `${id} ${buildId} ${label} 단계와 원문 범위`);
  assert.ok(build.sources.some(source => source.url.startsWith('https://')));
}
const xueyiBuilds = profiles.find(p => p.id === 'hsr-xueyi').targetBuilds;
const xueyiBreak = xueyiBuilds.find(b => b.id === 'break');
assert.ok(xueyiBreak.sources.some(source => source.url === 'https://riragamehub.com/gallery/hsr/character/xueyi/guide'));
assert.ok(xueyiBreak.targetStats.every(row => row.notes.final.includes('치명타 확률 몸통') && row.notes.final.includes('공격력 구체')));
assert.ok(xueyiBreak.targetStats.every(row => !row.label.includes('치명타') && row.final !== '100~150%'),
  '혼합 딜러의 치명타·격파 종결 범위를 슈퍼 격파에 적용하지 않는다');
assert.ok(xueyiBuilds.find(b => b.id === 'hybrid').sources.some(source =>
  source.url === 'https://hsr-navigator.github.io/star-rail-builds/en/xueyi/'));

const { createVisuals, categories, slots, substatsForSlot } = require('../site/visual.cjs');
assert.deepEqual(substatsForSlot('속도', ['속도', '격파 특수효과']), ['격파 특수효과']);
assert.deepEqual(substatsForSlot('속도', ['속도 145까지', 'HP%']), ['HP%']);
assert.deepEqual(substatsForSlot('에너지 회복효율 / 격파 특수효과', ['속도', '격파 특수효과']), ['속도', '격파 특수효과 (주옵션 제외)']);
assert.deepEqual(substatsForSlot('HP%', ['속도', 'HP% / 방어력%']), ['속도', '방어력%']);
for (const profile of profiles) {
  assert.ok(known.has(profile.id));
  assert.ok(assets.characters[profile.characterId]);
  assert.ok(profile.cones.length >= 2 && profile.cones.length <= 5, `${profile.id} has two to five sourced equipment choices`);
  assert.equal(new Set(profile.cones.map(cone => cone.id)).size, profile.cones.length);
  for (const cone of profile.cones) assert.ok(assets.cones[cone.id]);
  for (const cone of profile.cones) assert.ok([3, 4, 5].includes(coneLabels[cone.id]?.rarity));
  const allRelicBuilds = [...profile.relicBuilds, ...(profile.targetBuilds || []).map(build => build.relicBuild).filter(Boolean)];
  for (const build of allRelicBuilds) {
    assert.equal(build.cavernSets.reduce((sum, set) => sum + set.pieces, 0), 4);
    const cavern = build.cavernSets.flatMap(set => Array(set.pieces).fill(set.id));
    const pieces = Object.keys(slots).map((slot, index) => {
      assert.ok(build.mainStats[slot], `${profile.id}: ${slot} has a main stat`);
      const set = assets.relicSets[index < 4 ? cavern[index] : build.planarSet];
      assert.ok(set?.pieces[slot], `${profile.id}: actual ${slot} image exists`);
      return set.pieces[slot];
    });
    assert.equal(new Set(pieces).size, 6, 'six distinct relic pieces, not repeated set icons');
    assert.ok(build.substats.length);
  }
  assert.deepEqual(profile.eidolons.map(item => item.level), [1, 2, 3, 4, 5, 6]);
  assert.ok(profile.related.every(id => docs.some(doc => doc.id === id && doc.party)));
}
const parties = docs.filter(doc => doc.party);
for (const profile of profiles) {
  for (const partyId of profile.related) {
    const party = parties.find(doc => doc.id === partyId)?.party;
    assert.ok(party && [...party.members, ...party.alternatives].some(member => member.id === profile.characterId), `${profile.id} actually appears in ${partyId}`);
  }
}
const invalidTarget = structuredClone(parties[0]);
invalidTarget.party.alternatives[0].replaces = 'missing-party-member';
assert.throws(
  () => createVisuals({ profiles, assets, docs, escape: String }).partyDetail(invalidTarget, '../../'),
  /Missing replacement target/,
  'unassigned alternatives must fail the build rather than silently disappear',
);
const multipleReplacements = structuredClone(parties[0]);
const occupiedIds = multipleReplacements.party.members.map(member => member.id);
const replaceableId = occupiedIds.find(id => !multipleReplacements.party.coreMemberIds.includes(id));
const replacementIds = profiles.filter(profile => !occupiedIds.includes(profile.characterId)).slice(0, 3);
multipleReplacements.party.alternatives = replacementIds.map(profile => ({ id: profile.characterId, name: profile.name, replaces: replaceableId, reason: '검증용 교체 조건' }));
const replacementHtml = createVisuals({ profiles, assets, docs, escape: String }).partyDetail(multipleReplacements, '../../');
assert.equal((replacementHtml.match(/data-replacement-badge=/g) || []).length, 3, 'every replacement gets a small portrait');
assert.equal((replacementHtml.match(/data-replaces=/g) || []).length, 3, 'every replacement retains its detail');
multipleReplacements.party.alternatives[0].id = occupiedIds[1];
assert.throws(() => createVisuals({ profiles, assets, docs, escape: String }).partyDetail(multipleReplacements, '../../'), /Invalid replacement/, 'replacement cannot duplicate another occupied slot');
const invalidCoreReplacement = structuredClone(parties.find(doc => doc.id === 'hsr-evanescia-elation'));
invalidCoreReplacement.party.alternatives = [{ id: '1506', name: '은랑 LV.999', replaces: '1505', reason: '다른 메인 딜러' }];
assert.throws(() => createVisuals({ profiles, assets, docs, escape: String }).partyDetail(invalidCoreReplacement, '../../'), /Cannot replace party core/, 'an Evanescia party cannot replace Evanescia');
assert.equal(parties.filter(doc => doc.party.lead === '스파키').length, 1, 'Sparxie has one canonical party guide');
const partyIdentities = parties.map(doc => `${doc.party.category}:${[...doc.party.coreMemberIds].sort().join(',')}`);
assert.equal(new Set(partyIdentities).size, parties.length, 'same core and category are not duplicated');
assert.deepEqual(new Set(parties.map(doc => doc.party.category)), new Set(Object.keys(categories)));
for (const doc of parties) {
  assert.equal(doc.party.members.length, 4);
  assert.equal(new Set(doc.party.members.map(member => member.id)).size, 4);
  for (const member of [...doc.party.members, ...doc.party.alternatives]) {
    if (member.id) assert.ok(assets.characters[member.id], `portrait ${member.id} exists`);
    if (member.guideId) assert.ok(known.has(member.guideId));
  }
  const group = groupForParty.get(doc.id);
  const pageHtml = fs.readFileSync(path.join(root, `guides/${group?.id || doc.id}/index.html`), 'utf8');
  const html = group ? pageHtml.split(`id="party-${doc.id}"`)[1].split('data-choice-panel')[1].split('<div id="party-')[0] : pageHtml;
  const memberLinks = new Map([...html.matchAll(/<a class="hsr-party-member-profile text-link" href="([^"]+)" data-party-member="([^"]+)">([\s\S]*?)<\/a>/g)]
    .map(([, href, key, content]) => [key, { href, content }]));
  assert.equal(memberLinks.size, 4 + doc.party.alternatives.length * 2, doc.id + ' has one profile link per mentor and candidate occurrence');
  for (const [key, { href, content }] of memberLinks) {
    const id = key.split(':').at(-1);
    const profile = profiles.find(item => item.characterId === id);
    assert.equal(href, `../../guides/${profile.id}/index.html`, doc.id + '/' + key);
    assert.ok(content.includes('<img') && content.includes(encodeHtml(profile.name)));
    assert.doesNotMatch(content, /<(?:button|summary)\b/);
  }
  for (const alternative of doc.party.alternatives) {
    assert.ok(!doc.party.coreMemberIds.includes(alternative.replaces), `${doc.id}: fixed damage dealers are not replaced`);
    assert.ok(doc.party.members.some(member => member.id === alternative.replaces), `${doc.id} replacement target exists`);
    const slot = html.split(`data-member-id="${alternative.replaces}"`)[1]?.split('data-member-id=')[0];
    assert.ok(slot?.includes(`data-replaces="${alternative.replaces}"`), `${alternative.name} sits under their replacement target`);
    const escapedName = alternative.name.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    assert.ok(slot.includes(escapedName), `${doc.id}: ${alternative.name} is displayed in its replacement slot`);
    const hasSingle = doc.party.alternatives.some(alt => alt.replaces === alternative.replaces && !alt.lineupOnly);
    assert.equal(slot.includes(`data-replacement-badge="${alternative.replaces}"`), hasSingle,
      'only independently selectable replacements receive portrait buttons');
    if (alternative.lineupOnly) assert.ok(!slot.includes(`data-party-option="${alternative.id}"`));
  }
  for (const alias of doc.aliases || []) {
    assert.ok(!known.has(alias), 'merged parties are not searchable duplicate guides');
    const redirect = fs.readFileSync(path.join(root, `guides/${alias}/index.html`), 'utf8');
    const destination = group ? `../${group.id}/index.html?party=${doc.id}` : `../${doc.id}/index.html`;
    assert.ok(redirect.includes(`content="0;url=${destination}"`), 'old party links redirect to the canonical guide');
    assert.ok(redirect.includes(`href="${destination}"`), 'redirect has a usable fallback link');
  }
}
const hsr = fs.readFileSync(path.join(root, 'games/hsr/index.html'), 'utf8');
const starRailFamilies = [...hsr.matchAll(/data-party-variants="([^"]+)"/g)].map(([,raw])=>
  JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')));
const publishedRows = starRailFamilies.flat();
assert.equal(starRailFamilies.length,parties.length-partyGroups.reduce((n,g)=>n+g.variants.length-1,0));
assert.equal(publishedRows.length,288);
assert.deepEqual(new Set(publishedRows.filter(row=>row.members.includes('1514')).map(row=>row.id)),
  new Set(['1514-1515-1512-1409','1514-1515-1403-1217','1514-1306-1313-1217']));
assert.equal(new Set(publishedRows.map(row=>row.id)).size,publishedRows.length);
assert.ok(publishedRows.every(row=>row.members.length===4 && row.members.includes(row.lead) &&
  row.id===row.members.join('-') && row.guide.startsWith('../../guides/')));
for (const [newer, older] of [
  ['hsr-hysilens-dot', 'hsr-kafka-black-swan-dot'],
  ['hsr-aventurine-waveflair-team', 'hsr-jing-yuan-team'],
  ['hsr-gilgamesh-team', 'hsr-himeko-nova-team'],
]) {
  assert.ok(hsr.indexOf(`guides/${newer}/index.html`) < hsr.indexOf(`guides/${older}/index.html`), `${newer} precedes older damage dealers`);
}
for (const group of partyGroups) {
  const linked = starRailFamilies.filter(rows=>rows.some(row=>row.guide.startsWith(`../../guides/${group.id}/index.html?`)));
  assert.equal(linked.length,1,'one catalog card per party group');
  assert.deepEqual(new Set(linked[0].map(row=>new URL(row.guide,'https://example.org/').searchParams.get('party'))),
    new Set(group.variants),'all four dealer guides resolve from the same catalog card');
  const groupPage = fs.readFileSync(path.join(root, `guides/${group.id}/index.html`), 'utf8');
  assert.equal((groupPage.match(/data-choice="party-/g) || []).length, group.variants.length, 'every damage dealer has a selector');
  for (const id of group.variants) {
    assert.ok(!hsr.includes(`href="../../guides/${id}/index.html"`), 'group variants are not duplicate catalog cards');
    const variant = parties.find(doc => doc.id === id);
    assert.deepEqual(new Set(variant.party.members.filter(member => !variant.party.coreMemberIds.includes(member.id)).map(member => member.id)), new Set(['1502', '1511', '1503']));
    assert.ok(groupPage.includes(`id="party-${id}"`));
    const redirect = fs.readFileSync(path.join(root, `guides/${id}/index.html`), 'utf8');
    assert.ok(redirect.includes(`?party=${id}`), 'old variant links preserve the selected dealer');
  }
}
const evaAlternatives = parties.find(doc => doc.id === 'hsr-evanescia-elation').party.alternatives;
assert.ok(evaAlternatives.some(item => item.id === '8010' && item.replaces === '1502'), 'Trailblazer can replace Yao Guang for Evanescia');
assert.ok(evaAlternatives.some(item => item.id === '8010' && item.replaces === '1511'), 'Trailblazer can replace Aha for Evanescia');
assert.ok(evaAlternatives.some(item => item.id === '1415' && item.replaces === '1503' && item.reason.includes('생존')), 'Cyrene replacement states the sustain tradeoff');
assert.ok(!/>전체<\/button>/.test(hsr));
assert.ok(hsr.includes('data-character-query'));
const previews = docs.filter(doc => doc.upcoming);
const characterTiles = new Map([...hsr.matchAll(/<a class="character-tile" href="[^"]*\/guides\/([^/]+)\/index\.html"[^>]*>[\s\S]*?<\/a>/g)].map(([tile, id]) => [id, tile]));
assert.equal(characterTiles.size, profiles.length + previews.length);
function assertCharacterStars(markup, rarity, context) {
  const stars = markup?.match(/<span class="character-stars" role="img" aria-label="([45])성">(★+)<\/span>/);
  assert.ok(stars, `${context} exposes a named star rating`);
  assert.equal(Number(stars[1]), rarity, `${context} accessible rarity`);
  assert.equal(stars[2].length, rarity, `${context} star count`);
}
const hsrFacets = require('../site/character-filters.json').hsr;
function assertCharacterClassification(markup, profile, rarity, context) {
  assertCharacterStars(markup, rarity, context);
  for (const [kind, id, label] of [
    ['element', profile.element, hsrFacets.elements[profile.element]],
    ['path', profile.path, hsrFacets.paths[profile.path]],
  ]) {
    const asset = assets.filters[`${kind}-${id}`].path;
    assert.ok(markup.includes(`src="../../${asset}" alt=""`), `${context} uses the existing ${kind} icon`);
    assert.ok(markup.includes(`<span>${encodeHtml(label)}</span>`), `${context} names the ${kind}`);
  }
}
for (const rarity of [4, 5]) {
  const filter = hsr.match(new RegExp(`<button[^>]*data-character-rarity="${rarity}"[^>]*>[\\s\\S]*?</button>`))?.[0];
  assert.match(filter, new RegExp(`aria-label="${rarity}성"[^>]*>`));
  assertCharacterStars(filter, rarity, `${rarity}-star filter`);
}
const preview50 = {
  'hsr-firefly-afterflare': ['반디•끝빛', 'fire', 'finality', '반디 이격'],
  'hsr-hearthlorn': ['실향객', 'physical', 'harmony', '미샤 이격'],
  'hsr-trailblazer-finality': ['개척자•종말', 'wind', 'finality', '종척자'],
};
assert.deepEqual(previews.map(doc => doc.upcoming.name).sort(), Object.values(preview50).map(row=>row[0]).sort());
for (const doc of previews) {
  const tile = characterTiles.get(doc.id);
  const portrait = assets.characters[doc.upcoming.characterId];
  assert.ok(tile.includes(portrait.path) && doc.sources.some(source => source.url === portrait.officialSource));
  assert.ok(tile.includes('data-upcoming') && tile.includes(`${doc.upcoming.version} 미출시`));
  assertCharacterClassification(tile, doc.upcoming, doc.upcoming.rarity, `${doc.id} tile`);
  const page = fs.readFileSync(path.join(root, `guides/${doc.id}/index.html`), 'utf8');
  assertCharacterClassification(page.match(/<div class="profile-header profile-preview">[\s\S]*?<small class="character-release">/)?.[0],
    doc.upcoming, doc.upcoming.rarity, `${doc.id} preview header`);
  assert.ok(page.includes('class="character-guide"') && page.includes('aria-label="육성 상세 바로가기"'));
  assert.ok(page.includes(`<h1>${doc.upcoming.name}</h1>`));
  assert.ok(!page.includes('<dt>성급</dt>'), `${doc.id} shows the named rating once, in the shared header`);
  assert.equal(portrait.name, doc.upcoming.name);
  if (doc.upcoming.version === '5.0') {
    const [name, element, pathId, alias] = preview50[doc.id];
    assert.equal(doc.upcoming.name, name);
    assert.equal(doc.upcoming.element, element);
    assert.equal(doc.upcoming.path, pathId);
    assert.equal(doc.upcoming.rarity, 5);
    assert.equal(doc.upcoming.released, undefined);
    assert.equal(doc.upcoming.coneId, undefined);
    assert.ok(tile.includes('data-preview-version="5.0"') && tile.includes(alias));
    assert.doesNotMatch(page, /id="preview-cone"|<time datetime=|undefined/);
    for (const source of [portrait, assets.filters['path-finality']]) {
      assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, source.path))).digest('hex'), source.sha256);
    }
    continue;
  }
  assert.fail('unrecognized preview ' + doc.id);
}
for (const [id, characterId, coneId] of [['hsr-ellen-joe','1514','23066'], ['hsr-astra-yao','1515','23067']]) {
  const profile = profiles.find(p => p.id === id);
  const page = fs.readFileSync(path.join(root, `guides/${id}/index.html`), 'utf8');
  const cone = assets.cones[coneId];
  assert.equal(profile.characterId, characterId);
  assert.equal(profile.cones[0].id, coneId);
  assert.equal(coneLabels[coneId].owner, profile.name);
  assert.equal(new URL(cone.source).protocol, 'https:');
  assert.ok(!characterTiles.get(id).includes('data-upcoming'));
  assert.ok(page.includes('<time datetime="2026-12-23">') && !page.includes('id="preview-cone"'));
  assert.ok(page.includes(cone.path) && page.includes(cone.name) && page.includes('class="skill-priority"'));
}
const searchPage = require('./helpers/search-page.cjs').searchPage(root);
const gallagherSearch = searchPage.match(/<a class="doc-card"[^>]+href="[^\"]*hsr-gallagher[^>]+>/)[0];
assert.ok(gallagherSearch.includes('알맞은 타이밍'));
assert.ok(gallagherSearch.includes('태양과 번개의 여전사'));
for (const profile of profiles) {
  const page = fs.readFileSync(path.join(root, `guides/${profile.id}/index.html`), 'utf8');
  const partyCards = page.match(/<section[^>]+id="parties"[\s\S]*?<\/section>/)[0];
  const reachable = new Set();
  for (const [,payload] of partyCards.matchAll(/data-guide-party="([^"]+)"/g)) {
    const card = JSON.parse(payload.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
    assert.equal(card.pinned,profile.characterId);
    const fixed = card.members.indexOf(card.pinned);
    assert.ok(fixed>=0);
    for (const seats of [card.members,...card.variants]) {
      assert.equal(seats[fixed],card.pinned,profile.id+' keeps the viewed member in that exact seat');
      reachable.add(seats.join('-'));
    }
  }
  for (const row of publishedRows.filter(t=>t.members.includes(profile.characterId))) {
    assert.ok(reachable.has(row.id),profile.id+' opens the published formation '+row.id+' without reordering');
  }
  const linkedSlots = new Set();
  for (const [, href, card] of partyCards.matchAll(/<a class="party-tile" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    assert.ok(card.includes('편성 보기'));
    assert.doesNotMatch(card, /data-replacement-badge|<button\b/, 'read-only summary cards do not mimic replacement controls');
    const target = new URL(href.replaceAll('&amp;', '&'), 'https://example.org/guides/' + profile.id + '/');
    const teamId = target.searchParams.get('party') || target.pathname.split('/')[2];
    const viewed = target.searchParams.get('member');
    const slot = target.searchParams.get('slot') || viewed;
    assert.equal(viewed, profile.characterId, `${profile.id}/${teamId} links with the viewed member`);
    const team = parties.find(item => item.id === teamId).party;
    const option = team.alternatives.find(candidate => candidate.replaces === slot && candidate.id === viewed);
    const position = team.members.findIndex(member => member.id === slot);
    const members = option?.lineupOnly
      ? team.lineups.find(row => row.members[position] === viewed).members
      : team.members.map(member => member.id === slot ? viewed : member.id);
    if (option?.lineupOnly) assert.equal(target.searchParams.get('lineup'), members.join(','));
    assert.deepEqual([...card.matchAll(/<img class="member-face" src="([^"]+)"/g)].map(match => match[1]),
      members.map(id => '../../' + assets.characters[id].path), `${profile.id}/${teamId} has the four linked portraits`);
    assert.ok(members.includes(viewed));
    const key = teamId + '/' + slot;
    assert.ok(!linkedSlots.has(key), key);
    linkedSlots.add(key);
  }
  const expectedSlots = parties.flatMap(doc => doc.party.members.some(member => member.id === profile.characterId)
    ? [doc.id + '/' + profile.characterId]
    : doc.party.alternatives.filter(choice => choice.id === profile.characterId).map(choice => doc.id + '/' + choice.replaces));
  assert.deepEqual(linkedSlots, new Set(expectedSlots), profile.id + ' preserves every verified slot');
  const rarity = releasedRoster.characters.find(character => character.id === profile.characterId).rarity;
  assert.ok([4, 5].includes(rarity));
  assertCharacterClassification(characterTiles.get(profile.id), profile, rarity, `${profile.id} tile`);
  assertCharacterClassification(page.match(/<header class="profile-header">[\s\S]*?<\/header>/)?.[0], profile, rarity, `${profile.id} guide header`);
  assert.match(page, /id="operations">\s*<summary>기본 운영<\/summary>/);
  if (profile.path === 'elation' || ['곽향', '스파클', '히아킨'].includes(profile.name)) assert.ok(page.includes('tools/aha/index.html'));
  if (profile.id === 'hsr-robin') assert.ok(!page.includes('tools/aha/index.html'));
  assert.ok(!page.includes('undefined'));
  const coneSection = page.split('id="cones"')[1].split('<section')[0];
  for (const [index, cone] of profile.cones.entries()) {
    const choice = coneSection.match(new RegExp(`<button[^>]+data-choice="cone-${index}"[^>]*>([\\s\\S]*?)</button>`))[1];
    const metadata = coneLabels[cone.id];
    assert.ok(choice.includes('★'.repeat(metadata.rarity)));
    if (metadata.owner === '파이논' && profile.name !== '파이논') {
      assert.ok(choice.includes('<small>대체</small>') && choice.includes('class="weapon-owner">파이논 광추<'));
    }
    if (metadata.rarity === 5) assert.ok(!choice.includes('1재') && !choice.includes('1중첩'));
  }
  let totalNotes = 0;
  for (const build of profile.targetBuilds || [profile]) {
    const panel = page.split(`id="build-target-${build.id}"`)[1]?.split('data-build-panel')[1];
    for (const tag of conditionTags[profile.id]?.[build.id] || []) assert.ok(panel.includes(tag), `${profile.id}/${build.id} exposes its setup condition`);
    const idPrefix = profile.targetBuilds ? `build-${build.id}-` : '';
    const header = panel.split('<thead>')[1].split('</thead>')[0];
    const headerCells = header.match(/<th scope="col"[^>]*>[\s\S]*?<\/th>/g);
    let noteCount = (header.match(/data-stat-note/g) || []).length;
    for (let i = 1; i <= noteCount; i++) {
      assert.ok(header.includes(`href="#${idPrefix}stat-note-${i}"`));
      assert.ok(page.includes(`href="#${idPrefix}stat-ref-${i}"`));
    }
    for (const [index, stat] of build.targetStats.entries()) {
      for (const field of ['value', 'final']) assert.ok(stat[field]?.trim());
      assert.ok(!Object.hasOwn(stat, 'nearFinal') && !Object.hasOwn(stat.notes || {}, 'nearFinal'));
      const triggerOnly = stat.value === '—' && stat.final === '—';
      const fields = [['label', stat.condition || (!triggerOnly && stat.breakpoint?.note)]];
      if (triggerOnly) {
        assert.ok(stat.breakpoint?.value && stat.breakpoint.note);
        assert.ok(panel.includes('class="stat-trigger"') && panel.includes(stat.breakpoint.value));
        fields.push(['trigger', stat.breakpoint.note]);
      } else {
        const visible = ['value', 'final'].filter(k => build.targetStats.some(row => row[k] !== '—'));
        assert.equal(headerCells.length, visible.length + 1);
        for (const [column, key] of visible.entries()) {
          const basis = stat.basis?.[key]?.replace(/^(세팅표|Prydwen|게임 내 효과) · /, '');
          const details = [stat.notes?.[key], basis].filter(Boolean);
          const heading = headerCells[column + 1];
          const specific = details.filter(detail => !heading.includes(encodeHtml(detail)));
          fields.push([key, specific.length > 0]);
          for (const detail of specific) {
            const rowId = `${idPrefix}stat-row-${index + 1}-${key}`;
            assert.ok(panel.split(`id="${rowId}"`)[1].split('</td>')[0].includes(encodeHtml(detail)), rowId);
          }
        }
      }
      for (const [key, text] of fields) {
        const cellId = `${idPrefix}stat-row-${index + 1}-${key}`;
        const cell = key === 'trigger' ? panel.match(/class="stat-trigger">([\s\S]*?)<\/td>/)[1] : page.match(new RegExp(`<t[hd][^>]*id="${cellId}"[^>]*>([\\s\\S]*?)</t[hd]>`))[1];
        assert.equal(cell.includes('data-stat-note'), Boolean(text), `${profile.id}/${cellId} only has a note when needed`);
        if (!text) continue;
        noteCount++;
        assert.ok(cell.includes(`<sup>[${noteCount}]</sup>`));
        assert.ok(cell.includes(`href="#${idPrefix}stat-note-${noteCount}"`));
        assert.ok(page.includes(`id="${idPrefix}stat-note-${noteCount}"`));
        assert.ok(cell.includes(`aria-describedby="${idPrefix}stat-tooltip-${noteCount}"`));
        assert.ok(cell.includes(`id="${idPrefix}stat-ref-${noteCount}"`));
        assert.ok(page.includes(`href="#${idPrefix}stat-ref-${noteCount}"`), 'footnote returns focus to its exact numbered link');
      }
    }
    totalNotes += noteCount;
  }
  assert.equal((page.match(/data-stat-note/g) || []).length, totalNotes);
  assert.equal(page.includes('<details class="stat-footnotes">'), totalNotes > 0);
  assert.doesNotMatch(page, /준종결|class="profile-reference-links"|목표 스탯 출처 ↓|스킬·운용 근거 ↓/);
  assert.equal((page.match(/id="profile-sources"/g) || []).length, 1);
  assert.ok(page.includes('<th scope="col">권장') && page.includes('<th scope="col">종결'));
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, `${profile.id} has unique IDs across build panels`);
}
console.log('PASS visual guides have real equipment pieces, complete stats, linked parties and no all-category tab');

const noteFixture = {
  ...profiles[0],
  targetBuilds: undefined,
  targetStats: [
    { label: '속도', value: '134', final: '160', condition: '동일 파티 기준', notes: { final: '특정 행동 순서 조건' } },
    { label: '공격력', value: '3000', final: '—' },
  ],
};
const fixturePage = createVisuals({ profiles: [noteFixture], assets, docs, escape: String })
  .characterDetail(docs.find(doc => doc.id === noteFixture.id), '../../');
assert.equal((fixturePage.match(/data-stat-note/g) || []).length, 2, 'common and value-specific notes are numbered without empty notes');
assert.match(fixturePage, /id="stat-row-1-label"[^>]*><span class="stat-annotated">속도<span class="stat-note"/);
assert.match(fixturePage, /id="stat-row-1-final"[^>]*><span class="stat-annotated">160<span class="stat-note"/);
assert.match(fixturePage, /id="stat-row-1-value"[^>]*>134<\/td>/);
assert.ok(fixturePage.includes('href="#stat-ref-2"'), 'value-specific footnote returns to the value link');
assert.ok(!fixturePage.includes('[*]'), 'numbered superscripts replace large generic markers');
console.log('PASS optional footnotes attach to the exact value or common stat label');

const buildFixture = {
  ...noteFixture,
  targetBuilds: ['slow', 'fast'].map(id => ({
    id, name: id, summary: `${id} 세팅`,
    relicBuildId: noteFixture.relicBuilds[0].id,
    targetStats: [{ label: '속도', value: '134', final: '160', breakpoint: { value: '143', note: '자체 계산 · 첫 350AV에 자연 5행동.' } }],
    targetNote: '버프와 행동 당김 없는 기준', sources: [],
  })),
};
const buildsHtml = createVisuals({ profiles: [buildFixture], assets, docs, escape: String })
  .characterDetail(docs.find(doc => doc.id === buildFixture.id), '../../');
for (const id of ['slow', 'fast']) {
  assert.equal((buildsHtml.match(new RegExp(`data-build-choice="${id}"`, 'g')) || []).length, 2, 'equipment and stat sections each have a selector');
  assert.equal((buildsHtml.match(new RegExp(`data-build-panel="${id}"`, 'g')) || []).length, 2);
  assert.ok(buildsHtml.includes(`id="build-${id}-stat-note-1"`));
  assert.ok(buildsHtml.includes(`href="#build-${id}-stat-ref-1"`));
}
assert.equal((buildsHtml.match(/143 기준 · 자체 계산/g) || []).length, 4, 'each breakpoint is on the stat name and its matching footnote');
assert.doesNotMatch(buildsHtml, /data-tier="준종결"|>143<\/td>/);
assert.throws(() => createVisuals({ profiles: [{ ...buildFixture, targetBuilds: [buildFixture.targetBuilds[0], buildFixture.targetBuilds[0]] }], assets, docs, escape: String })
  .characterDetail(docs.find(doc => doc.id === buildFixture.id), '../../'), /Invalid target builds/);
console.log('PASS build panels keep equipment and footnotes unique and label calculated thresholds');

// Detail pages do not have a catalog. Their equipment controls must still work,
// and changing one group must not change another group's selection.
function choiceGroup(ids) {
  const buttons = ids.map(id => ({
    dataset: { choice: id },
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this[name] = callback; },
  }));
  const panels = ids.map((id, index) => ({ id, hidden: index !== 0 }));
  return {
    buttons, panels,
    querySelectorAll(selector) { return selector === '[data-choice]' ? buttons : panels; },
  };
}
const cones = choiceGroup(['cone-0', 'cone-1']);
const relics = choiceGroup(['relic-0', 'relic-1']);
vm.runInNewContext(fs.readFileSync(path.join(root, 'site/app.js'), 'utf8'), {
  document: { querySelectorAll(selector) { return selector === '[data-choice-group]' ? [cones, relics] : []; }, querySelector() { return null; } },
});
cones.buttons[1].click();
assert.deepEqual(cones.panels.map(panel => panel.hidden), [true, false]);
assert.deepEqual(relics.panels.map(panel => panel.hidden), [false, true]);
assert.equal(cones.buttons[1].attributes['aria-pressed'], 'true');
relics.buttons[1].click();
cones.buttons[0].click();
assert.deepEqual(relics.panels.map(panel => panel.hidden), [true, false]);
assert.deepEqual(cones.panels.map(panel => panel.hidden), [false, true]);
console.log('PASS equipment choices work without a catalog and keep cone/relic selections independent');

function catalogControl(dataset = {}) {
  return {
    dataset, value: '', hidden: false, events: {}, attributes: {},
    addEventListener(name, callback) { this.events[name] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() { this.focused = true; },
  };
}
const filterData = require('../site/character-filters.json').hsr;
const characterSearch = catalogControl();
const elementFilters = Object.keys(filterData.elements).map(characterElement => catalogControl({characterElement}));
const pathFilters = Object.keys(filterData.paths).map(characterPath => catalogControl({characterPath}));
const fireButton = elementFilters.find(button => button.dataset.characterElement === 'fire');
const abundanceButton = pathFilters.find(button => button.dataset.characterPath === 'abundance');
const resetFilters = catalogControl();
const resultCount = {};
const emptyResults = {};
const tiles = profiles.map(profile => catalogControl({ search: profile.name, element: profile.element, path: profile.path, id: profile.id }));
const viewButtons = ['character','party'].map(view => catalogControl({view}));
const viewPanels = ['character','party'].map(viewPanel => catalogControl({viewPanel}));
const fields = {
  '[data-character-query]': characterSearch,
  '[data-character-clear]': resetFilters,
  '[data-character-count]': resultCount,
  '[data-character-empty]': emptyResults,
};
const catalog = {
  dataset: {defaultKind:'character'},
  querySelector(selector) { return fields[selector] || null; },
  querySelectorAll(selector) {
    return ({'[data-view]':viewButtons, '[data-view-panel]':viewPanels, '[data-character]':tiles, '[data-character-element]':elementFilters, '[data-character-path]':pathFilters})[selector] || [];
  },
};
const filterLocation = {pathname:'/games/hsr/index.html',search:'?view=character&element=fire&path=abundance'};
const browserEvents = {};
let savedFilterUrl;
vm.runInNewContext(fs.readFileSync(path.join(root, 'site/app.js'), 'utf8'), {
  document: {querySelectorAll() { return []; },querySelector(selector) { return selector === '[data-game-catalog]' ? catalog : null; }},
  location: filterLocation,
  history: {replaceState(state, title, url) { savedFilterUrl = url; }},
  window: {addEventListener(name, callback) { browserEvents[name] = callback; }},
  URLSearchParams,
});
const visibleCharacters = () => tiles.filter(tile => !tile.hidden).map(tile => tile.dataset.id);
const matchingProfiles = (element, path) => profiles.filter(profile => (!element || profile.element === element) && (!path || profile.path === path)).map(profile => profile.id);
assert.deepEqual(visibleCharacters(), matchingProfiles('fire', 'abundance'), 'URL restores element AND path');
abundanceButton.events.click();
assert.deepEqual(visibleCharacters(), matchingProfiles('fire'), 'clicking the selected path clears only that group');
abundanceButton.events.click();
fireButton.events.click();
assert.deepEqual(visibleCharacters(), matchingProfiles(null, 'abundance'), 'element toggle preserves the chosen path');
fireButton.events.click();
characterSearch.value = '반디';
characterSearch.events.input();
assert.deepEqual(visibleCharacters(), [], 'name search also applies to both filters');
assert.equal(emptyResults.hidden, false);
assert.equal(resultCount.textContent, '0명');
assert.ok(savedFilterUrl.includes('element=fire') && savedFilterUrl.includes('path=abundance'));
viewButtons[1].events.click();
viewButtons[0].events.click();
assert.equal(fireButton.attributes['aria-pressed'], 'true', 'switching categories keeps character filters');
resetFilters.events.click();
assert.equal(visibleCharacters().length, profiles.length);
assert.equal(characterSearch.focused, true);
assert.equal(resetFilters.hidden, true);
assert.ok(!savedFilterUrl.includes('element=') && !savedFilterUrl.includes('path='));
filterLocation.search = '?view=character&element=quantum&path=elation';
browserEvents.popstate();
assert.deepEqual(visibleCharacters(), matchingProfiles('quantum', 'elation'), 'newly published combinations are included');
filterLocation.search = '?element=unknown&path=unknown';
browserEvents.popstate();
assert.equal(visibleCharacters().length, profiles.length, 'invalid URL filters fall back to all');
tiles.push(catalogControl({id:'future-fire-erudition',search:'신규 캐릭터',element:'fire',path:'erudition'}));
filterLocation.search = '?element=fire&path=erudition';
browserEvents.popstate();
assert.deepEqual(visibleCharacters(), [...matchingProfiles('fire', 'erudition'), 'future-fire-erudition'], 'future fire erudition characters match both filters');
const invalidProfile = {...profiles[0], element:'unknown'};
assert.throws(() => createVisuals({profiles:[invalidProfile],assets,docs,escape:String}).characterTile(docs.find(doc => doc.id === invalidProfile.id), '../../'), /Invalid character classification/);
console.log('PASS character filters combine name, element and path, restore URLs and reset safely');

const note = catalogControl();
const tooltip = { style: {}, getBoundingClientRect: () => ({ width: 240, height: 80 }) };
note.getBoundingClientRect = () => ({ left: 240, top: 20, bottom: 40, height: 20 });
note.querySelector = selector => selector === 'a' ? note : tooltip;
const secondNote = catalogControl();
secondNote.querySelector = note.querySelector;
secondNote.getBoundingClientRect = note.getBoundingClientRect;
const noteDocumentEvents = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'site/app.js'), 'utf8'), {
  document: {
    documentElement: { clientWidth: 320 },
    querySelectorAll(selector) { return selector === '[data-stat-note]' ? [note, secondNote] : []; },
    querySelector() { return null; },
    addEventListener(name, callback) { noteDocumentEvents[name] = callback; },
  },
});
note.events.pointerenter({ pointerType: 'touch' });
assert.equal(note.dataset.active, undefined, 'touch opens the linked note without a hover preview');
note.events.pointerenter();
assert.equal(tooltip.style.left, '-176px', 'mobile tooltip stays inside the viewport');
assert.equal(tooltip.style.top, '20px', 'tooltip appears below a trigger near the viewport top');
secondNote.events.pointerenter();
assert.equal(note.dataset.active, undefined, 'hovering another note does not retain a competing focus tooltip');
assert.equal(secondNote.dataset.active, 'true');
secondNote.events.pointerleave();
assert.equal(secondNote.dataset.active, undefined);
noteDocumentEvents.keydown({key:'Escape', target:{tagName:'INPUT'}});
assert.equal(note.dataset.dismissed, 'true', 'Escape dismisses hover tooltips even when another element has focus');
note.events.focusin();
noteDocumentEvents.keydown({key:'Escape'});
assert.equal(note.dataset.dismissed, 'true');
note.events.focusin();
assert.equal(note.dataset.dismissed, undefined);
for (const key of Object.keys(filterData.elements)) assert.ok(assets.filters['element-' + key]);
for (const key of Object.keys(filterData.paths)) assert.ok(assets.filters['path-' + key]);
console.log('PASS stat tiers have linked footnotes and dismissible keyboard tooltips; all filter icons exist');

const searchPageHtml = searchPage;
assert.ok(!/fetch\(/.test(searchPageHtml), 'search page stays offline file:// compatible');
const gallagherCard = searchPageHtml.slice(searchPageHtml.indexOf('href="../guides/hsr-gallagher/index.html"')).split('</a>')[0];
assert.ok(gallagherCard.includes('알맞은 타이밍'), 'Gallagher search data keeps signature/recommended cone');
assert.ok(gallagherCard.includes('태양과 번개의 여전사'), 'Gallagher search data keeps relic set');
const bodyOnlyDoc = docs.find(doc => doc.sections?.some(section => (section.bullets || []).some(text => text.includes('격파'))));
const bodyOnlyCard = searchPageHtml.slice(searchPageHtml.indexOf(`href="../guides/${bodyOnlyDoc.id}/index.html"`)).split('</a>')[0];
assert.ok(bodyOnlyCard.includes('격파'), 'search data keeps body-only section terms after deduplication');
console.log('PASS deduplicated search page preserves equipment, body-only terms and offline compatibility');

const searchCards = [...searchPageHtml.matchAll(/<a class="doc-card" href="\.\.\/([^"]+)" data-entry[^>]*>[\s\S]*?<\/a>/g)];
const searchByPath = new Map(searchCards.map(([markup, href]) => [href, markup]));
assert.equal(searchByPath.size, searchCards.length, 'search does not duplicate a canonical result');
const hsrCharacterIds = new Map(profiles.map(profile => [profile.id, profile.characterId]));
const expectedSearchImages = new Map();
for (const id of Object.keys(require('../site/endgame.json'))) {
  expectedSearchImages.set(`games/${id}/endgame/index.html`, [gameImages[id].local]);
}
const queryKey = token => token.normalize('NFKC').toLocaleLowerCase('ko');
for (const doc of docs.filter(item => !groupForParty.has(item.id))) {
  const characterId = doc.upcoming?.characterId || hsrCharacterIds.get(doc.id);
  const image = characterId ? assets.characters[characterId].path
    : doc.party ? art[doc.art] || assets.characters[doc.party.coreMemberIds[0]].path
      : gameImages[doc.game].local;
  expectedSearchImages.set(`guides/${doc.id}/index.html`, [image]);
}
for (const group of partyGroups) {
  const first = docs.find(doc => doc.id === group.variants[0]);
  expectedSearchImages.set(`guides/${group.id}/index.html`, [art[first.art] || assets.characters[first.party.coreMemberIds[0]].path]);
}
for (const {id: game} of games) expectedSearchImages.set(`tools/${game}-parties/index.html`, [gameImages[game].local]);
expectedSearchImages.set('tools/aha/index.html', [assets.characters['1511'].path]);
expectedSearchImages.set('tools/hsr-equipment/index.html', [assets.relicSets['308'].pieces.sphere]);
expectedSearchImages.set('tools/zzz-equipment/index.html', [require('../site/zzz-catalog-assets.json').engines['13004'].path]);
for (const game of ['genshin', 'wuwa', 'nte', 'silverpalace']) expectedSearchImages.set(`tools/${game}-equipment/index.html`, [gameImages[game].local]);
expectedSearchImages.set('tools/hsr-teams/index.html', ['1204', '1213'].map(id => assets.characters[id].path));
for (const game of ['zzz', 'genshin', 'wuwa', 'nte', 'silverpalace']) {
  expectedSearchImages.set('games/' + game + '/index.html?view=party', [gameImages[game].local]);
}
expectedSearchImages.set('games/zzz/bosses/index.html#zzz-room-planner', [gameImages.zzz.local]);
expectedSearchImages.set('tools/materials/index.html', ['site/assets/calendar/audit-hz/hsr-travelers-guide.png']);
expectedSearchImages.set('tools/gacha/index.html', ['site/assets/silverpalace/items/770002.png']);
for (const [index, agent] of zzzAgents.entries()) {
  const href = zzzProfilePages[index];
  expectedSearchImages.set(href, [agent.portrait]);
  const openingTag = searchByPath.get(href)?.split('>')[0];
  assert.match(openingTag, /data-game="zzz" data-kind="character"/, `${agent.name} is indexed as a ZZZ character`);
  const searchTokens = new Set(openingTag.match(/data-search="([^"]+)"/)[1].split(/\s+/).map(queryKey));
  for (const alias of agent.aliases || []) {
    assert.ok(alias.split(/\s+/).every(token => searchTokens.has(queryKey(encodeHtml(token)))), `${agent.name} alias in search`);
  }
}
const bossPortraits = require('../site/zzz-catalog-assets.json').bosses;
for (const boss of listedBosses) {
  const href = `games/zzz/bosses/${boss.id}/index.html`;
  expectedSearchImages.set(href, [bossPortraits[boss.id]?.path || boss.image || gameImages.zzz.local]);
  const opening = searchByPath.get(href)?.split('>')[0];
  assert.match(opening, /data-kind="boss"/, boss.name);
  if (boss.variant && boss.variant !== '기본') assert.ok(opening.includes(encodeHtml(boss.variant)), boss.id);
}
assert.ok(!searchByPath.has('games/zzz/bosses/enemy-30022/index.html'), '스토리 전용 제인 도를 보스 전역 검색에서 제외한다');
for (const [index, item] of bangboos.entries()) {
  const href = bangbooPages[index];
  expectedSearchImages.set(href, [item.image]);
  assert.match(searchByPath.get(href)?.split('>')[0], /data-game="zzz" data-kind="bangboo"/, item.name);
}
for (const catalog of registered.values()) {
  for (const doc of catalog.entries) expectedSearchImages.set(doc.href, [doc.portrait]);
}
assert.deepEqual(new Set(searchByPath.keys()), new Set(expectedSearchImages.keys()), 'search lists all and only the expected canonical entries');
for (const [href, expectedImages] of expectedSearchImages) {
  const actualImages = [...searchByPath.get(href).matchAll(/<img class="doc-avatar" src="([^"]+)" alt=""/g)].map(match => match[1]);
  assert.deepEqual(actualImages, expectedImages.map(src => encodeHtml(src.startsWith('data:') ? src : '../' + src)), `${href} search thumbnails`);
}
console.log(`PASS ${searchCards.length} search entries use the expected character, party, game or tool thumbnails`);

const elationGroupHtml = fs.readFileSync(path.join(root, 'guides/hsr-elation-hypercarry/index.html'), 'utf8');
const expectedElationTeams = {
  'hsr-evanescia-elation': 'eva.134,yao.200,aeon.160,pearl.160',
  'hsr-silver-wolf-lv-999-team': 'wolf.200,yao.200,aeon.160,pearl.160',
  'hsr-sparxie-team': 'sparxie.134,yao.200,aeon.160,pearl.160',
  'hsr-aventurine-waveflair-elation': 'wave.134,yao.200,aeon.160,pearl.160',
};
for (const [partyId, expectedSlots] of Object.entries(expectedElationTeams)) {
  assert.ok(elationGroupHtml.includes(`href="../../tools/aha/index.html?preview=guide#guide-party=${expectedSlots}" data-calculator-link="${partyId}">현재 편성으로 열기`), `${partyId} links to Aha preview with the four slots in guide order`);
}
assert.ok(calculator.includes('id="previewBanner"') && calculator.includes('id="applyPreview"') && calculator.includes('id="discardPreview"'), 'standalone calculator includes preview banner and explicit apply controls');
const nonElationHtml = fs.readFileSync(path.join(root, 'guides/hsr-firefly-super-break/index.html'), 'utf8');
assert.ok(!nonElationHtml.includes('data-calculator-link='), 'non-Elation parties do not attach Aha calculator links');
console.log('PASS Elation party guides link verified 4-member default formations to the Aha calculator');

// P2-3: OpenGraph metadata under /fluffy-archive/, redirect og:url == canonical destination, and canonical-only sitemap.xml.
const homeOg = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.match(homeOg, /property="og:url" content="https:\/\/pasame\.github\.io\/fluffy-archive\/"/);
assert.match(homeOg, /property="og:image" content="https:\/\/pasame\.github\.io\/fluffy-archive\/site\/raccoon\.png"/);
const ahaGuideOg = fs.readFileSync(path.join(root, 'guides/hsr-aha/index.html'), 'utf8');
assert.match(ahaGuideOg, /property="og:url" content="https:\/\/pasame\.github\.io\/fluffy-archive\/guides\/hsr-aha\/index\.html"/);
assert.match(ahaGuideOg, /property="og:image" content="https:\/\/pasame\.github\.io\/fluffy-archive\/site\/assets\/hsr\/characters\/1511\.png"/);
for (const group of partyGroups) {
  for (const variantId of group.variants) {
    const redirectHtml = fs.readFileSync(path.join(root, `guides/${variantId}/index.html`), 'utf8');
    const canonicalHref = redirectHtml.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
    const ogUrl = redirectHtml.match(/<meta property="og:url" content="([^"]+)">/)?.[1];
    assert.ok(canonicalHref && ogUrl, `${variantId} redirect has canonical and og:url`);
    assert.equal(ogUrl, new URL(canonicalHref, `https://pasame.github.io/fluffy-archive/guides/${variantId}/`).href, `${variantId} redirect og:url matches canonical destination`);
  }
}
for (const doc of docs) {
  for (const alias of doc.aliases || []) {
    const redirectHtml = fs.readFileSync(path.join(root, `guides/${alias}/index.html`), 'utf8');
    const canonicalHref = redirectHtml.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
    const ogUrl = redirectHtml.match(/<meta property="og:url" content="([^"]+)">/)?.[1];
    assert.ok(canonicalHref && ogUrl, `${alias} alias redirect has canonical and og:url`);
    assert.equal(ogUrl, new URL(canonicalHref, `https://pasame.github.io/fluffy-archive/guides/${alias}/`).href, `${alias} alias og:url matches canonical destination`);
  }
}
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
assert.ok(sitemap.includes('<loc>https://pasame.github.io/fluffy-archive/</loc>'));
assert.ok(sitemap.includes('<loc>https://pasame.github.io/fluffy-archive/tools/aha/index.html</loc>'));
assert.ok(sitemap.includes('<loc>https://pasame.github.io/fluffy-archive/games/zzz/bosses/index.html</loc>'));
const siteUrl = 'https://pasame.github.io/fluffy-archive/';
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
const profileSections = ['setup', 'w-engines', 'drive-discs', 'mindscape', 'recommended-teams'];
assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, 'canonical sitemap URLs are unique');
const atlasPath = 'games/zzz/bosses/index.html';
const bossSitemapPaths = sitemapUrls.filter(url => url.startsWith(siteUrl + 'games/zzz/bosses/'));
assert.deepEqual(new Set(bossSitemapPaths), new Set([siteUrl + atlasPath, ...listedBosses.map(boss => siteUrl + `games/zzz/bosses/${boss.id}/index.html`)]),
  'only the atlas and exact verified appearance IDs are published in the boss sitemap');
for (const [i, page] of bossPages.entries()) {
  const boss = bossRoster[i];
  const detail = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(detail.includes(`id="zzz-boss-heading">${encodeHtml(boss.name)}</h1>`), boss.id);
  assert.ok(detail.includes(`<meta property="og:url" content="${siteUrl}${page}">`), boss.id);
}
assert.deepEqual(new Set(sitemapUrls.filter(url => url.startsWith(siteUrl + 'games/zzz/bangboo/'))),
  new Set([bangbooCatalog, ...bangbooPages].map(page => siteUrl + page)), '방부 목록과 등록 개체의 각 canonical URL');
for (const [i, page] of bangbooPages.entries()) {
  const item = bangboos[i];
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(html.includes(`data-zzz-bangboo-id="${item.id}"`) && html.includes(`<h1>${encodeHtml(item.name)}</h1>`), item.name);
  assert.ok(html.includes(`<meta property="og:url" content="${siteUrl}${page}">`), item.name);
  assert.ok(html.includes(`<meta property="og:image" content="${siteUrl}${item.image}">`), item.name);
}
assert.deepEqual(
  new Set(sitemapUrls.filter(url => url.startsWith(siteUrl + 'games/zzz/agents/'))),
  new Set(zzzProfilePages.map(page => siteUrl + page)),
  'all catalogued ZZZ agents have one canonical profile URL',
);
for (const [index, page] of zzzProfilePages.entries()) {
  const agent = zzzAgents[index];
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert.ok(html.includes(`data-zzz-agent-profile="${agent.id}"`) && html.includes(`<h1>${encodeHtml(agent.name)}</h1>`), `${page} has the right profile`);
  assert.ok(html.includes(`<meta property="og:url" content="${siteUrl}${page}">`), `${page} publishes its own URL`);
  assert.ok(html.includes(`<meta property="og:image" content="${siteUrl}${agent.portrait}">`), `${page} uses its own portrait`);
  const sections = [...html.matchAll(/<section class="zzz-profile-section" id="([^"]+)"/g)].map(match => match[1]);
  const expectedSections = announcementIds.has(agent.id) ? [] : agent.releaseStatus === 'upcoming' ? ['setup', 'w-engines', 'drive-discs', 'mindscape'] : profileSections;
  assert.deepEqual(sections, expectedSections, `${page} provides confirmed profile sections in order`);
  for (const section of expectedSections) assert.ok(html.includes(`href="#${section}"`), `${page} links to ${section}`);
  const teamCard = /<section[^>]+id="recommended-teams"[^>]*>[\s\S]*?<article[^>]+data-zzz-team=/;
  if (agent.releaseStatus === 'upcoming') {
    assert.doesNotMatch(html, teamCard, `${page} has no live-team recommendations before release`);
    assert.ok(html.includes(agent.released || '출시일 미정') && html.includes('미출시'), `${page} identifies its announced release`);
    if (!agent.released) assert.doesNotMatch(html, /<time datetime=/);
  } else {
    assert.match(html, teamCard, `${page} contains its static recommendations`);
  }
  assert.doesNotMatch(html, /id="zzz-team-template-|data-zzz-team-ref=/, `${page} recommendations are readable without JS`);
  assert.doesNotMatch(html, /http-equiv="refresh"/, `${page} is a real detail page`);
}
const directory = fs.readFileSync('tools/index.html', 'utf8');
assert.ok(homeOg.includes('href="tools/index.html"') && !homeOg.includes('href="index.html#tools"'));
assert.equal(games.find(g => g.id === 'silverpalace').compact, '실팰');
assert.ok(directory.includes('href="../tools/aha/index.html"'));
assert.equal(searchCards.filter(([markup]) => markup.includes('data-game="all"')).length, 2);
for (const { id } of games) {
  for (const name of ['gacha','materials']) {
    const url = 'tools/' + name + '/index.html?game=' + id;
    assert.ok(directory.includes('href="../' + url + '"'));
    assert.ok(fs.readFileSync('games/' + id + '/index.html', 'utf8').includes('href="../../' + url + '"'));
  }
}
assert.ok(fs.readFileSync('tools/silverpalace-draws/index.html', 'utf8').includes('tools/gacha/index.html?game=silverpalace'));
for (const page of archiveToolPages) {
  const game = page.split('/')[1].split('-')[0];
  const gameHub = fs.readFileSync(`games/${game}/index.html`, 'utf8');
  assert.ok(directory.includes(`href="../${page}"`), `directory links to ${page}`);
  assert.ok(gameHub.includes(`href="../../${page}"`), `${game} catalog links to ${page}`);
  assert.ok(searchPageHtml.includes(`href="../${page}" data-entry data-game="${game}" data-kind="tool"`), `search indexes ${page}`);
  assert.ok(sitemap.includes(`<loc>https://pasame.github.io/fluffy-archive/${page}</loc>`));
}
assert.ok(sitemap.includes('<loc>https://pasame.github.io/fluffy-archive/guides/hsr-elation-hypercarry/index.html</loc>'));
for (const group of partyGroups) {
  for (const variantId of group.variants) {
    assert.ok(!sitemap.includes(`guides/${variantId}/index.html`), `sitemap excludes dealer redirect ${variantId}`);
  }
}
for (const doc of docs) {
  for (const alias of doc.aliases || []) {
    assert.ok(!sitemap.includes(`guides/${alias}/index.html`), `sitemap excludes alias redirect ${alias}`);
  }
}
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
assert.ok(serverSource.includes("'.xml': 'application/xml; charset=utf-8'"), 'local server maps .xml MIME type');
console.log('PASS OpenGraph metadata uses /fluffy-archive/ URLs, redirect og:url matches canonical, and sitemap.xml lists canonical pages only');

// P2-1 & P3-1: Theme toggle, HEX defaults with @supports light-dark(), single :root, and Canvas host theme isolation.
const stripLightDarkSupports = css => css.replace(/@supports\s*\(\s*color:\s*light-dark\([^)]*\)\s*\)\s*\{(?:[^{}]*|\{[^{}]*\})*\}/g, '');
const siteStyles = fs.readFileSync(path.join(root, 'site/styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
assert.ok(!stripLightDarkSupports(siteStyles).includes('light-dark('), 'site/styles.css places all light-dark() declarations inside @supports');
assert.ok(!stripLightDarkSupports(appSource).includes('light-dark('), 'app.html places all light-dark() declarations inside @supports');
assert.equal((appSource.match(/:root\{/g) || []).length, 2, 'app.html keeps one base :root and one @supports light-dark :root');
assert.equal((appSource.match(/@media\(max-width:768px\)/g) || []).length, 1, 'app.html consolidates mobile breakpoint rules');
assert.ok(homeOg.includes('data-theme-toggle'), 'archive header includes manual theme toggle');
assert.ok(calculator.includes('data-theme-toggle'), 'standalone calculator includes manual theme toggle');
const canvasFile = path.join(root, 'aha-speed.canvas.tsx');
if (fs.existsSync(canvasFile)) {
  const canvasSource = fs.readFileSync(canvasFile, 'utf8');
  assert.ok(canvasSource.includes('/*__HOST_THEME__*/'), 'Canvas wrapper injects host theme variables');
  assert.ok(canvasSource.includes('data-canvas-host'), 'Canvas wrapper marks host-themed document');
  assert.ok(!canvasSource.includes(':root[data-theme=dark]'), 'Canvas wrapper strips standalone dark theme overrides');
  assert.ok(!canvasSource.includes('light-dark('), 'Canvas wrapper strips standalone light-dark() overrides');
  assert.ok(canvasSource.includes(':root[data-canvas-host] body{--path-bg:var(--canvas-path-bg)}'), 'Canvas path badges use a host color override');
  assert.ok(canvasSource.includes("theme.kind === 'dark' ? '#151a22' : '#414956'"), 'Canvas defines both path badge colors as HEX values');
  assert.ok(canvasSource.includes('--canvas-path-bg:${pathBadgeBackground};'), 'Canvas injects the resolved path badge color');
}
console.log('PASS calculator CSS consolidated and HEX/@supports light-dark/Canvas themes isolated cleanly');

const upgrades = require('../site/character-upgrades.json').characters;
const novaIds = ['1004','1005','1006','1102','1205','1212','1217','1306','1307','1310'];
const exIds = ['1204','1213','1308'];
assert.deepEqual(Object.keys(upgrades).sort(), [...novaIds, ...exIds].sort());
for (const profile of profiles) {
  const page = fs.readFileSync(path.join(root, 'guides', profile.id, 'index.html'), 'utf8');
  const comparison = upgrades[profile.characterId];
  assert.equal(page.includes('class="upgrade-switch"'), Boolean(comparison));
  if (!comparison) continue;
  assert.match(page, /type="checkbox" role="switch" checked/);
  assert.ok(page.includes(comparison.before) && page.includes(comparison.after));
  for (const effect of comparison.changes || []) {
    assert.ok(effect.before && effect.after && effect.before !== effect.after);
    assert.doesNotMatch(effect.before + effect.after, /#\d+\[/);
  }
}
const plans = require('../site/party-costs.json');
const { characterCost, coneCost, twoEidolonGoalCost, investmentLadder, resolvePartyInvestments } = require('../site/party-costs.cjs');
assert.deepEqual(Object.keys(plans.parties).sort(), parties.map(p => p.id).sort());
for (const profile of profiles) {
  const isFiveStar = releasedRoster.characters.find(character => character.id === profile.characterId)?.rarity === 5;
  if (isFiveStar && !profile.name.startsWith('개척자(')) {
    assert.equal(Object.values(coneLabels).filter(cone => cone.rarity === 5 && cone.owner === profile.name).length, 1, `unique signature for the full-team goal: ${profile.name}`);
  }
}
const shopAndOffBanner = ['1203','1303','1112','1217','1309','1218','1102','1205','1208','1221','1302','1006'];
for (const id of [...shopAndOffBanner, '1101', '1106', '8010']) {
  assert.deepEqual([0, 1, 2, 4, 6].map(rank => characterCost(id, rank)), [0, 0, 0, 0, 0], `all copies free for ${id}`);
}
for (const id of ['1506','1507','1512','1511','1204','1213','1308']) {
  assert.deepEqual([0, 1, 2, 4].map(rank => characterCost(id, rank)), [1, 2, 3, 5], `separate form or limited pool: ${id}`);
}
for (const id of ['23000','23001','23003','23007','23008','23009','23011','23016','23017','23018','23019','23026','23029','23030','24000','20000']) {
  assert.equal(coneCost(id, 1), 0);
  assert.equal(coneCost(id, 5), 0);
}
assert.deepEqual([1, 2, 5].map(rank => coneCost('23058', rank)), [1, 2, 5]);
assert.deepEqual(['1102','1006','1506','8010','1213'].map(twoEidolonGoalCost), [0, 0, 4, 0, 4]);
assert.throws(() => characterCost('unreleased'), RangeError);
assert.throws(() => coneCost('23058', 6), RangeError);
const exampleMembers = ['1505', '1502', '1511', '1503'].map(id => ({id}));
const stepTo = eidolon => ({member: '1505', eidolon});
assert.deepEqual(investmentLadder(exampleMembers, [stepTo(1), stepTo(2), stepTo(4)]).map(step => step.total), [5, 6, 8], 'a justified E4 also pays for E3');
assert.throws(() => investmentLadder(exampleMembers, [stepTo(2)]), /eidolon/);
assert.throws(() => investmentLadder(exampleMembers, [stepTo(1), stepTo(1)]), /eidolon/);
assert.throws(() => investmentLadder(exampleMembers, [{member:'1505', cone:'23065'}]), /signature/);
assert.throws(() => investmentLadder(exampleMembers, [{member:'1006', eidolon:1}]), /outside/);
const renderedTotals = html => [...html.matchAll(/class="cost-total">(\d+)코</g)].map(match => Number(match[1]));
for (const doc of parties) {
  const plan = plans.parties[doc.id];
  const base = doc.party.members.reduce((sum, member) => sum + characterCost(member.id), 0);
  const html = createVisuals({profiles, assets, docs, escape: String}).partyDetail(doc, '../../');
  assert.ok(html.includes(`data-cost-base>${base}</strong>`));
  const goal = doc.party.members.reduce((sum, member) => sum + twoEidolonGoalCost(member.id), 0);
  assert.ok(html.includes(`data-cost-goal>${goal}</strong>`));
  assert.ok(plan.steps.length > 0, doc.id);
  const ladder = investmentLadder(doc.party.members, plan.steps);
  const templatePattern = /<template data-cost-variant-key="([^"]+)">([\s\S]*?)<\/template>/g;
  const defaultHtml = html.replace(templatePattern, '');
  assert.doesNotMatch(defaultHtml.split('<details class="article-sources">')[0], /<a href="https:/, 'cost steps contain no external source links');
  assert.ok(defaultHtml.split('<details class="article-sources">')[1].includes('data-cost-default-references'));
  assert.deepEqual(renderedTotals(defaultHtml), ladder.map(step => step.total), doc.id);
  for (const step of ladder) {
    assert.ok(step.reason.trim() && new URL(step.source).protocol === 'https:');
    assert.ok(defaultHtml.includes(step.reason) && defaultHtml.includes(step.source));
    if (step.cone) assert.equal(coneLabels[step.cone].owner, profiles.find(p => p.characterId === step.member).name);
  }
  const templates = new Map([...html.matchAll(templatePattern)].map(([, key, fragment]) => [key, fragment]));
  const { variants } = resolvePartyInvestments(doc.party, plan);
  assert.equal(templates.size, (plan.variants || []).length, doc.id);
  for (const [index, variant] of variants.entries()) {
    const definition = plan.variants[index];
    const ids = doc.party.members.map(m => definition.replacements[m.id] || m.id);
    assert.deepEqual(variant.members.map(m => m.id), ids);
    const fragment = templates.get(ids.join(','));
    assert.ok(fragment && fragment.includes(variant.note), `${doc.id} has its own note for ${ids}`);
    for (const url of variant.sources) assert.ok(fragment.includes(url));
    let total = ids.reduce((sum, id) => sum + characterCost(id), 0);
    const previous = new Map();
    const expected = variant.ladder.map(step => {
      assert.ok(ids.includes(step.member) && step.reason.trim() && new URL(step.source).protocol === 'https:');
      assert.ok(fragment.includes(step.reason) && fragment.includes(step.source));
      if (step.cone) {
        assert.equal(coneLabels[step.cone].owner, profiles.find(p => p.characterId === step.member).name);
        total += coneCost(step.cone);
      } else {
        total += characterCost(step.member, step.eidolon) - characterCost(step.member, previous.get(step.member) || 0);
        previous.set(step.member, step.eidolon);
      }
      return total;
    });
    assert.deepEqual(renderedTotals(fragment), expected, `${doc.id}/${variant.key}`);
  }
}
const evaParty = parties.find(p => p.id === 'hsr-evanescia-elation').party;
const evaPlan = plans.parties['hsr-evanescia-elation'];
const documented = { replacements: {1502: '8010'}, steps: ['1505:E1'], note: '테스트', sources: ['https://example.com'] };
const withVariants = (variants, party = evaParty) => resolvePartyInvestments(party, {...evaPlan, variants});
assert.deepEqual(withVariants([documented]).variants[0].ladder.map(step => step.total), [4], 'calculate from three limited starting characters');
assert.throws(() => withVariants([documented, documented]), /duplicate/i);
assert.throws(() => withVariants([{...documented, replacements: {1505: '8010'}}]), /core/i);
assert.throws(() => withVariants([{...documented, replacements: {1503: '8010'}}]), /replacement/i);
assert.throws(() => withVariants([{...documented, replacements: {1502: '8010', 1511: '8010'}}]), /duplicate/i);
const twoPaths = {...evaParty, alternatives: [...evaParty.alternatives, {replaces: '1511', id: '8008'}]};
assert.throws(() => withVariants([{...documented, replacements: {1502: '8010', 1511: '8008'}}], twoPaths), /trailblazer/i);
assert.throws(() => withVariants([{...documented, steps: ['1502:E1']}]), /outside/i, 'a removed character cannot inherit its base investment');
assert.throws(() => withVariants([{...documented, steps: ['8010:S1']}]), /unknown/i);
assert.throws(() => withVariants([{...documented, steps: ['1505:E2']}]), /eidolon/i);
assert.throws(() => withVariants([{...documented, sources: []}]), /evidence/i);
assert.throws(() => withVariants([{...documented, steps: [{member:'8010', eidolon:1, reason:'테스트'}]}]), /evidence/i);
const trailStep = {...documented, steps: ['@8010:E1']};
assert.equal(withVariants([trailStep]).variants[0].ladder[0].total, 3, 'shared Trailblazer E1 adds zero copies at this base cost');
assert.throws(() => withVariants([{...documented, steps: ['@1505:S1']}]), /unknown/i, 'shared and base step keys are distinct');
assert.throws(() => resolvePartyInvestments(evaParty, {...evaPlan, variants:[trailStep]},
  {'8010:E1': {...plans.sharedSteps['8010:E1'], member:'1505'}}), /shared/i);
const evaSteps = investmentLadder(exampleMembers, plans.parties['hsr-evanescia-elation'].steps);
assert.deepEqual(evaSteps.slice(0, 3).map(step => [step.member, step.eidolon || step.cone, step.total]), [['1505',1,5],['1505','23058',6],['1505',2,7]]);
assert.equal(evaSteps.at(-1).total, 16);
for (const [id, member] of [['hsr-qingque-team','1201'],['hsr-misha-freeze','1106']]) {
  const doc = parties.find(p => p.id === id);
  const step = investmentLadder(doc.party.members, plans.parties[id].steps).find(step => step.member === member && step.eidolon === 4);
  assert.equal(step.extra, 0, 'all intervening copies of a four-star are free');
}
console.log('PASS character-specific before/after effects and every party investment plan');
