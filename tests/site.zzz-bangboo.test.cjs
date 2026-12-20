const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const {
  bangbooEntries, bangbooCatalogPath, bangbooPath, gameMatch, recommendBangboo, conditionText,
  renderBangbooCatalog, renderBangbooDetail, renderBangbooTeamCard,
} = require('../site/zzz-bangboo.cjs');
const { gameVersion, excludes } = require('../site/zzz-bangboo.json');
const manifest = require('../site/zzz-bangboo-assets.json');
const { resolveParty } = require('../site/zzz-bangboo.js');

const get = id => bangbooEntries.find(item => item.id === id);
const ids = result => [result.representative, ...result.alternatives].filter(Boolean).map(({item}) => item.id);
const chipIds = html => [...html.matchAll(/data-zzz-bangboo-id="(\d+)"/g)].map(([, id]) => id);
const chipConditions = html => [...html.matchAll(/<small>([\s\S]*?)<\/small>/g)].map(([, value]) => value.replace(/<[^>]+>/g, ''));
const payload = id => JSON.parse(renderBangbooDetail(id).match(/data-zzz-bangboo-context>([^<]+)</)[1]);

test('the Korean live 3.4 combat roster includes both newcomers and all event Bangboo, with no placeholder rows', () => {
  const expected = [
    '53001','53002','53003','53004','53005','53006','53007','53008','53009','53010','53011','53012','53013','53014','53015','53016','53017','53019','53021',
    '54001','54002','54003','54004','54005','54006','54008','54009','54010','54011','54012','54013','54014','54015','54016','54017','54018','54019','54020','54021','54022','54023','54024','54025',
  ];
  assert.equal(gameVersion, '3.4');
  assert.deepEqual(bangbooEntries.map(item => item.id).sort(), expected);
  assert.equal(bangbooEntries.filter(item => item.rank === 'S').length, 22);
  assert.equal(bangbooEntries.filter(item => item.rank === 'A').length, 21);
  assert.equal(get('54003').rank, 'A', 'game ID prefix does not determine rank');
  assert.equal(get('54024').name, '몽유부');
  assert.equal(get('54025').name, '「폼폼」');
  assert.equal(get('54024').releaseDate, '2026-12-02');
  assert.equal(get('54025').releaseDate, '2026-12-02');
  assert.match(get('54025').availability, /연극 같은 꿈에 빠지다/);
  assert.equal(excludes[0].id, '55098');
  for (const item of bangbooEntries) {
    assert.ok(item.summary && item.effect && item.englishName);
    assert.match(item.source, /\/release\/3\.4\.0\/20966653\?lang=ko$/);
    assert.ok(item.alternatives.length && item.alternatives.every(id => id !== item.id && get(id)));
  }
});

test('방부마다 출처가 있는 대표 얼굴과 개별 육성 링크를 보존한다', function testPartners() {
  const { entries } = require('../site/zzz-bangboo-partners.json');
  const { agents } = require('../site/zzz-agents.json');
  const images = require('../site/zzz-catalog-assets.json');
  const roster = new Map(agents.map(agent => [agent.id, agent]));
  assert.deepEqual(Object.keys(entries).sort(), bangbooEntries.map(item => item.id).sort());
  for (const item of bangbooEntries) {
    const groups = entries[item.id];
    const html = renderBangbooDetail(item.id);
    assert.doesNotMatch(html, /<a[^>]+href="https?:/);
    for (const group of groups) {
      assert.ok(group.label && group.agents.length > 0 && group.agents.length <= 5);
      assert.equal(new Set(group.agents).size, group.agents.length);
      assert.ok(group.sources.length && group.sources.every(url => new URL(url).protocol === 'https:'));
      if (group.icon) assert.ok(images[group.icon[0]][group.icon[1]]?.path);
      for (const id of group.agents) {
        assert.ok(roster.has(id) && roster.get(id).releaseStatus !== 'upcoming');
        assert.ok(html.includes(`href="games/zzz/agents/${id}/index.html"`));
        assert.ok(html.includes(`src="${roster.get(id).portrait}"`));
      }
    }
  }
  assert.deepEqual(entries['54019'].map(g => [g.label, g.agents]), [
    ['방위군', ['1041','1361','1301','1461','1381']], ['여진 연계', ['1381','1361','1301']],
  ]);
});

test('every published entry resolves to a real local non-duplicate WebP pinned by source and checksum', () => {
  assert.equal(manifest.gameVersion, '3.4');
  assert.deepEqual(Object.keys(manifest.assets).sort(), bangbooEntries.map(row => row.id).sort());
  assert.match(manifest.attribution, /HoYoverse/);
  const unique = new Set();
  for (const item of bangbooEntries) {
    const asset = manifest.assets[item.id];
    const bytes = fs.readFileSync(path.resolve(__dirname, '..', item.image));
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert.equal(asset.path, item.image);
    assert.equal(asset.identitySource, item.source);
    assert.equal(asset.sha256, hash);
    assert.equal(asset.bytes, bytes.length);
    assert.match(asset.source, /^https:\/\//);
    assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
    assert.match(bytes.subarray(12, 16).toString(), /^VP8[ LX]$/);
    assert.equal(unique.has(hash), false, `reused unrelated image for ${item.name}`);
    unique.add(hash);
  }
});

test('AOD members and upgrade-dependent conditions apply to the actual three agents', () => {
  const aod = ['1501', '1511', '1491'];
  const replacement = ['1501', '1511', '1411'];
  const noSecondAod = ['1501', '1411', '1171'];
  assert.equal(recommendBangboo(aod).representative.item.id, '54010');
  assert.equal(recommendBangboo(replacement).representative.item.id, '54010');
  assert.ok(ids(recommendBangboo(aod)).includes('54009'));
  assert.ok(!ids(recommendBangboo(noSecondAod)).includes('54010'));
  assert.equal(gameMatch('54010', noSecondAod, { star: 2 }), false);
  assert.equal(gameMatch('54010', noSecondAod, { star: 3 }), true);
  assert.equal(recommendBangboo(noSecondAod, { stars: { 54010: 3 } }).representative.item.id, '54010');
  for (const [id, agent, partner] of [['54017', '1371', '1391'], ['54018', '1401', '1411'], ['54019', '1381', '1361'], ['54020', '1341', '1541']]) {
    assert.equal(gameMatch(id, [agent, '1011', '1021']), false);
    assert.equal(gameMatch(id, [agent, '1011', '1021'], { star: 3 }), true);
    assert.equal(gameMatch(id, [agent, partner, '1021']), true);
  }
});

test('changing just one of the three agents changes the situational recommendation', () => {
  const phoenix = recommendBangboo(['1581', '1641', '1561']);
  const promeia = recommendBangboo(['1581', '1541', '1561']);
  assert.deepEqual(ids(phoenix).slice(0, 2), ['54022', '54023']);
  assert.deepEqual(ids(promeia).slice(0, 2), ['54023', '54022']);
  assert.match(phoenix.representative.reason, /불 이상/);
  assert.equal(phoenix.representative.evidence, '실전 가이드');
  assert.equal(recommendBangboo(['1581', '1511', '1411']).representative.item.id, '54023');
  assert.equal(recommendBangboo(['1601', '1621', '1661']).representative.item.id, '54024');
  assert.ok(ids(recommendBangboo(['1601', '1621', '1661'])).includes('54025'));
  assert.equal(recommendBangboo(['1661', '1081', '1491']).representative.item.id, '54025');
  assert.equal(recommendBangboo(['1431', '1481', '1491']).representative.item.id, '54021');
  assert.equal(gameMatch('54025', ['1651', '1081', '1491']), false, 'unreleased Kafka is not selectable');
});

test('Mercury needs both eligible Defense Force members and native Aftershock, Plugboo counts Electric regardless of specialty', () => {
  const both = ['1381', '1361', '1301'];
  const mercuryOnly = ['1381', '1301', '1491'];
  const plugbooOnly = ['1381', '1251', '1311'];
  const pulchra = ['1041', '1461', '1351'];
  const seedWithoutAftershock = ['1041', '1461', '1311'];
  const sunbringer = ['1381', '1361', '1601'];

  assert.equal(gameMatch('54008', both), true);
  assert.equal(gameMatch('54008', mercuryOnly), false);
  assert.equal(gameMatch('54019', both), true);
  assert.equal(gameMatch('54019', plugbooOnly), false);
  assert.equal(gameMatch('54019', plugbooOnly, { star: 3 }), true);
  assert.equal(gameMatch('54019', seedWithoutAftershock), true, 'Seed counts for faction eligibility');
  assert.ok(!ids(recommendBangboo(seedWithoutAftershock)).includes('54019'), 'Seed does not supply Aftershock without Mindscape 2');
  assert.equal(recommendBangboo(pulchra).representative.item.id, '54019', 'Pulchra supplies Aftershock independently of faction');
  assert.equal(recommendBangboo(both).featuredAlternative.item.id, '54008');
  assert.match(recommendBangboo(both).representative.reason, /「머큐리」의 다음 액티브 피해/);
  assert.match(recommendBangboo(both).featuredAlternative.reason, /전기 이상 축적.*여진 자체를 강화하지는 않습니다/);
  assert.deepEqual(chipIds(renderBangbooTeamCard(both)), ['54019', '54008']);
  assert.deepEqual(chipIds(renderBangbooTeamCard(mercuryOnly)), ['54019']);
  assert.deepEqual(chipIds(renderBangbooTeamCard(plugbooOnly)), ['54008']);
  assert.deepEqual(chipIds(renderBangbooTeamCard(sunbringer)), ['54024']);
  assert.deepEqual(chipIds(renderBangbooTeamCard(['1041', '1361', '1461'])), ['54019'], 'no featured alternative without Soldier 0');
  const upgraded = renderBangbooTeamCard(plugbooOnly, { stars: { 54019: 3 } });
  assert.deepEqual(chipIds(upgraded), ['54019', '54008']);
  assert.match(upgraded, /bstar=54019\.3/);
  assert.deepEqual(chipConditions(upgraded), ['발동 조건 · 방위군 1명', '발동 조건 · 전기 2명']);
  assert.match(upgraded, /방위군 소속 1명 이상과 여진 명중 · 3★ 기준/);
});

test('base elements, additional factions and attack type use game conditions, but no generic recommended spam', () => {
  assert.equal(gameMatch('54009', ['1581', '1501', '1411']), false, 'Lumiflux never fills an Ether slot');
  assert.equal(gameMatch('54009', ['1371', '1501', '1411']), true, 'Auric Ink fills an Ether condition');
  assert.equal(gameMatch('54001', ['1091', '1131', '1411']), true);
  assert.equal(gameMatch('54006', ['1601', '1571', '1661']), true);
  assert.equal(gameMatch('54012', ['1241', '1521', '1411']), true);
  for (const ros of ['1561', '1571', '1591', '1601', '1611', '1621']) assert.equal(gameMatch('54022', [ros, '1411', '1171']), true);
  assert.equal(gameMatch('54022', ['1581', '1631', '1171']), false);
  assert.equal(gameMatch('53009', ['1081', '1011', '1491']), true);
  assert.equal(gameMatch('53009', ['1011', '1261', '1491']), false);
  assert.equal(gameMatch('53012', ['1011', '1171', '1491']), true);
  const util = recommendBangboo(['1011', '1171', '1491']);
  assert.deepEqual(ids(util), ['53004', '53012']);
  assert.ok([util.representative, ...util.alternatives].every(row => row.type === 'fallback'));
  const damageOnly = ['1051', '1371', '1611'];
  assert.equal(gameMatch('53016', damageOnly), true);
  assert.deepEqual(ids(recommendBangboo(damageOnly)), [], 'mere conditioned Bangboo damage is not a generic recommendation');
  assert.equal(recommendBangboo(['1581', '1581', '1641']).representative, null);
  assert.equal(recommendBangboo(['1581', '1561', 'unknown']).representative, null);
});

test('generic options cover specific needs while leaving Sharpness and Adrenaline untouched', () => {
  const claret = recommendBangboo(['1611', '1571', '1031']);
  assert.deepEqual(ids(claret), ['53004', '53012']);
  assert.match(claret.alternatives[0].reason, /노르마.*니콜.*단조의 예리에는 적용되지 않습니다\./);
  assert.doesNotMatch(claret.alternatives[0].reason, /클라렛/);
  assert.match(claret.representative.reason, /50%를 넘긴 적/);
  const rupture = recommendBangboo(['1371', '1481', '1451']);
  assert.match(rupture.alternatives.find(row => row.item.id === '53012').reason, /명파의 아드레날린에는 적용되지 않습니다\./);
  const defensive = recommendBangboo(['1071', '1081', '1461']);
  assert.equal(defensive.representative.item.id, '53005');
  assert.match(defensive.representative.reason, /방부 콤보 명중/);
  const fewEnergyUsers = recommendBangboo(['1051', '1371', '1311']);
  assert.ok(!ids(fewEnergyUsers).includes('53012'));
  const html = renderBangbooTeamCard(['1611', '1571', '1031']);
  assert.deepEqual(chipIds(html), ['53004']);
  assert.deepEqual(chipConditions(html), ['발동 조건 · 격파 1명']);
  assert.match(html, /data-zzz-bangboo-kind="fallback"/);
  assert.doesNotMatch(html, /대표|대체 ·|스킬 근거|https:/);
});

test('catalog layout links to shareable details and explains conditional alternatives', () => {
  const prefix = '../../../';
  const list = renderBangbooCatalog({ prefix });
  assert.equal((list.match(/data-zzz-bangboo-id=/g) || []).length, 43);
  const tabs = html => [...html.matchAll(/<(?:button|a) [^>]*data-zzz-catalog-tab="([^"]+)"/g)].map(match => match[1]);
  const expected = ['agents', 'party', 'tool', 'bosses', 'bangboo', 'guide'];
  assert.deepEqual(tabs(list), expected);
  assert.match(list, /data-zzz-catalog-return href="\.\.\/\.\.\/\.\.\/games\/zzz\/index.html"/);
  assert.match(list, /data-zzz-bangboo-filters/);
  for (const item of bangbooEntries) {
    const detail = renderBangbooDetail(item.id, { prefix });
    assert.ok(list.includes(prefix + bangbooPath(item.id)));
    assert.ok(detail.includes(prefix + bangbooCatalogPath));
    assert.ok(detail.includes(conditionText(item)));
    assert.deepEqual(tabs(detail), expected);
    for (const alt of item.alternatives) assert.ok(detail.includes(prefix + bangbooPath(alt)));
  }
  assert.match(renderBangbooDetail('54010'), /3★부터.*AOD 소속 1명 이상/);
  assert.match(renderBangbooDetail('54021'), /검을 추가 생성하지 않습니다/);
  assert.equal(renderBangbooDetail('unknown'), '');
});

test('formation header chips link from both portrait and name and preserve the selected trio and contextual alternatives', () => {
  const prefix = '../../../';
  const single = renderBangbooTeamCard([{ agentId: '1501' }, { agentId: '1511' }, { agentId: '1411' }], { prefix, teamId: 'aria-yuzuha' });
  assert.match(single, /data-zzz-bangboo-team-id="aria-yuzuha"/);
  assert.deepEqual(chipIds(single), ['54010']);
  assert.match(single, /54010\/index.html\?party=1501%2C1511%2C1411&amp;boos=54010%2C54009[^\"]*/);
  assert.match(single, /<a [^>]+aria-label="팬팬 추천 방부 상세[^\"]+AOD 소속 2명 이상"[^>]*><img [^>]+alt=""[^>]*><span [^>]+><strong>팬팬<\/strong>/);
  assert.deepEqual(chipConditions(single), ['발동 조건 · AOD 2명']);
  const { factions } = require('../site/zzz-catalog-assets.json');
  assert.ok(single.includes(`class="zzz-bangboo-faction-icon" src="${prefix + factions.AOD.path}" alt=""`));
  assert.ok(renderBangbooDetail('54010', { prefix }).includes(`class="zzz-bangboo-faction-icon" src="${prefix + factions.AOD.path}" alt=""`));
  assert.doesNotMatch(single, /대표|대체 ·|https:|tabindex=/);
  assert.doesNotMatch(renderBangbooTeamCard(['1501', '1171', '1411']), /data-zzz-bangboo-id="54010"/);

  const duo = renderBangbooTeamCard(['1381', '1361', '1301'], { prefix, teamId: 's0-aftershock' });
  assert.match(duo, /data-zzz-bangboo-team-id="s0-aftershock"/);
  assert.deepEqual(chipIds(duo), ['54019', '54008']);
  const links = [...duo.matchAll(/href="([^"]+)"/g)].map(([, href]) => new URL(href.replaceAll('&amp;', '&'), 'https://example.invalid/'));
  assert.equal(links.length, 2);
  for (const link of links) {
    assert.equal(link.searchParams.get('party'), '1381,1361,1301');
    assert.equal(link.searchParams.get('boos'), '54019,54008');
  }
  assert.deepEqual(chipConditions(duo), ['발동 조건 · 방위군 2명', '발동 조건 · 전기 2명']);
  assert.ok(duo.includes(`src="${prefix + factions['방위군'].path}" alt=""`));
  assert.match(duo, /방위군 소속 2명 이상과 여진 명중/);
  assert.match(duo, /전기 속성 2명 이상/);
  assert.doesNotMatch(duo, /https:|tabindex=/);
  assert.equal(renderBangbooTeamCard(['1051', '1371', '1611']), '');
  const remielle = renderBangbooTeamCard(['1581', '1411', '1511']);
  assert.match(remielle, /<strong>아리엘<\/strong>/);
  assert.deepEqual(chipConditions(remielle), ['발동 조건 · 레미엘 댄 1명']);
  assert.doesNotMatch(remielle, /zzz-bangboo-faction-icon/);
});

test('클라렛의 전기 2명 편성에서만 감전 축적용 플러그부를 제시한다', () => {
  for (const second of ['1621', '1571']) {
    const withRina = ['1611', second, '1211'];
    const comparison = recommendBangboo(withRina);
    assert.equal(comparison.representative.item.id, '54022');
    assert.equal(comparison.featuredAlternative.item.id, '54008');
    assert.deepEqual(chipIds(renderBangbooTeamCard(withRina)), ['54022', '54008']);
    assert.match(comparison.featuredAlternative.reason, /플러그부 자신의 콤보 스킬.*전기 이상 축적만/);
    assert.match(comparison.featuredAlternative.reason, /절상·예리를 직접 강화하지 않습니다/);
    assert.match(comparison.featuredAlternative.source[1], /prydwen\.gg\/zenless\/characters\/claret$/);
    const detail = resolveParty(payload('54008'), new URLSearchParams({ party: withRina.join(',') }));
    assert.equal(detail.selected.matching, 2);
    assert.equal(detail.alternatives[0].id, '54022');
    assert.ok(!detail.alternatives[0].recipients.includes('클라렛'));
  }
  const withRobin = ['1611', '1621', '1661'];
  assert.equal(gameMatch('54008', withRobin, { star: 3 }), false);
  assert.deepEqual(chipIds(renderBangbooTeamCard(withRobin)), ['54025']);
  assert.ok(!ids(recommendBangboo(withRobin)).includes('54008'));
  assert.equal(resolveParty(payload('54008'), new URLSearchParams({ party: withRobin.join(',') })).selected.reason, undefined);
});

test('현재 조건을 못 채운 방부는 3★로 실제 적용되는 경우에만 별도로 비교한다', () => {
  const party = '1381,1251,1311';
  const plugboo = resolveParty(payload('54008'), new URLSearchParams({ party }));
  assert.deepEqual(plugboo.alternatives, []);
  assert.deepEqual(plugboo.upgradedAlternatives.map(row => row.id), ['54019']);
  const mercury = plugboo.upgradedAlternatives[0];
  assert.deepEqual([mercury.required, mercury.matching, mercury.star], [1, 1, 3]);
  assert.match(mercury.query, /bstar=54019\.3/);
  const follow = resolveParty(payload('54019'), new URLSearchParams(mercury.query));
  assert.deepEqual(follow.alternatives.map(row => row.id), ['54008']);
  assert.deepEqual(follow.upgradedAlternatives.map(row => row.id), []);
  assert.equal(gameMatch('54008', party.split(','), { star: 3 }), true, '3★ does not alter Plugboo’s two Electric condition');
});

test('detail routes preserve the chosen trio and only show usable alternatives', () => {
  const phoenix = resolveParty(payload('54022'), new URLSearchParams({ party: '1581,1641,1561', boos: '54022,54023' }));
  assert.equal(phoenix.selected.matching, 1);
  assert.deepEqual(phoenix.alternatives.map(row => row.id), ['54023']);
  assert.match(phoenix.query, /party=1581%2C1641%2C1561/);
  const follow = resolveParty(payload('54023'), new URLSearchParams(phoenix.query));
  assert.ok(follow.alternatives.some(row => row.id === '54022'));
  assert.equal(follow.names.length, 3);
  const fan = resolveParty(payload('54010'), new URLSearchParams({ party: '1501,1411,1171', boos: '54010,54009,53008', bstar: '54010.3' }));
  assert.deepEqual(fan.alternatives.map(row => row.id), ['53008']);
  assert.equal(fan.selected.required, 1);
  assert.match(fan.query, /bstar=54010.3/);
  assert.equal(resolveParty(payload('54025'), new URLSearchParams({ party: '1651,1411,1171' })), null);
  assert.equal(resolveParty(payload('54022'), new URLSearchParams({ party: '1581,1581,1641' })), null);
});

test('몽유부의 세 더블 단조 편성에서 단독 에너지 수혜자에게 울트라 제이크를 그대로 제안한다', () => {
  const { teams } = require('../site/zzz-boss-teams.json');
  for (const [teamId, beneficiary] of [
    ['sunbringer-claret-robin', '로빈'], ['sunbringer-claret-roxy', '록시'], ['sunbringer-claret-rina', '리나'],
  ]) {
    const members = teams.find(team => team.id === teamId).members;
    const results = recommendBangboo(members);
    assert.equal(results.representative.item.id, '54024', teamId);
    const link = renderBangbooTeamCard(members).match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
    const landing = resolveParty(payload('54024'), new URL(link, 'file:///archive/').searchParams);
    assert.ok(landing.alternatives.some(row => row.id === '54022'));
    const alternate = landing.alternatives.find(row => row.id === '54022');
    assert.equal(alternate.recipients.length, 1, teamId);
    assert.ok(alternate.energyHint.startsWith('에너지 회복 · ' + beneficiary), teamId);
    const follow = resolveParty(payload('54022'), new URLSearchParams(landing.query));
    assert.equal(follow.selected.energyHint, alternate.energyHint, teamId);
    assert.ok(follow.alternatives.some(row => row.id === '54024'), teamId);
    if (beneficiary === '리나') assert.equal(alternate.energyHint, '에너지 회복 · 리나만');
  }
});

test('편성 조건을 충족해도 에너지 수혜자가 없으면 해당 효과로 추천하지 않는다', () => {
  const team = ['1601', '1611', '1371'];
  assert.equal(gameMatch('54022', team), true, '로스캘리퍼 1명 조건은 충족');
  assert.ok(!ids(recommendBangboo(team)).includes('54022'));
  const direct = resolveParty(payload('54022'), new URLSearchParams({ party: team.join(','), boos: '54022,53016,garbage' }));
  assert.ok(direct.selected.matching >= direct.selected.required);
  assert.equal(direct.selected.reason, undefined);
  assert.equal(direct.selected.energyHint, '에너지 회복 대상 없음');
  assert.deepEqual(direct.alternatives.map(row => row.id), ids(recommendBangboo(team)));
  assert.doesNotMatch(direct.query, /53016|garbage/);
  for (const invalid of ['', team.slice(0, 2).join(','), '1601,1601,1371', '1601,1651,1371', '1601,xxxx,1371']) {
    assert.equal(resolveParty(payload('54022'), new URLSearchParams({ party: invalid })), null);
  }
});

test('all registered trios use unique and eligible candidates, never global filler', () => {
  const { teams } = require('../site/zzz-boss-teams.json');
  assert.ok(teams.length >= 547);
  const data = new Map(bangbooEntries.map(item => [item.id, payload(item.id)]));
  let dual = 0;
  for (const team of teams) {
    const { representative, alternatives, featuredAlternative } = recommendBangboo(team.members, { teamId: team.id });
    assert.ok(representative, `${team.id}: a meaningful Bangboo option must be identified`);
    const items = [representative, ...alternatives].filter(Boolean);
    assert.equal(new Set(items.map(row => row.item.id)).size, items.length);
    assert.ok(items.length <= 3);
    const double = representative.item.id !== '54008' && gameMatch('54008', team.members) &&
      (team.members.some(member => member.agentId === '1611') ||
        (representative.item.id === '54019' && team.members.some(member => member.agentId === '1381')));
    if (double) dual++;
    assert.equal(Boolean(featuredAlternative), double, team.id);
    assert.deepEqual(chipIds(renderBangbooTeamCard(team.members)), double ? [representative.item.id, '54008'] : [representative.item.id], team.id);
    for (const row of items) {
      assert.ok(gameMatch(row.item.id, team.members), `${team.id}: ${row.item.name} condition must match`);
      assert.ok(row.reason && row.evidence);
      assert.equal(row.type, representative.type, `${team.id}: generic fallbacks cannot be conflated with recommendations`);
      const property = resolveParty(data.get(row.item.id), new URLSearchParams({
        party: team.members.map(member => member.agentId).join(','),
      }));
      assert.equal(property.selected.reason, row.reason, team.id);
      assert.equal(property.selected.energyHint, row.effect.energyHint, team.id);
      assert.deepEqual(property.alternatives.map(option => option.id),
        items.filter(option => option !== row).map(option => option.item.id), team.id);
      if (row.type === 'fallback') {
        assert.ok(['53004', '53005', '53008', '53012'].includes(row.item.id));
        assert.ok(row.use && row.evidence === '게임 스킬 기반 활용');
      }
    }
  }
  assert.equal(dual, 23, '0호·엔비의 여진 및 클라렛의 전기 2명 예외만 두 칩으로 표시되는 등록 편성');
});
