// Fast source-only checks. Do not read generated HTML or refresh dates here.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { existsSync } = require('node:fs');
const { stamp, TYPES } = require('../site/calendar-window.js');
const { compactEvent } = require('../site/calendar.cjs');
const { codeInterval } = require('../qa/time-boundaries.cjs');
const { games } = require('../site/build.cjs');
const calendar = require('../site/calendar.json');
const pickups = require('../site/calendar-pickups.json');
const redeem = require('../site/redeem-codes.json');
const materials = require('../site/materials.json');
const gameIds = games.map(g => g.id);
let registry;
const registeredCatalogs = () => registry ||= require('../site/registered-catalog.cjs').loadRegisteredCatalogs(join(__dirname, '..'), games);

test('검색 · 자주 쓰는 별칭은 올바른 캐릭터와 재료표에만 연결된다', () => {
  const { hsrAliases } = require('../site/character-aliases.cjs');
  const profiles = require('../site/profiles.json');
  for (const [alias, expected] of Object.entries({
    환척자:['8010'], 삼칠이:['1001','1224'], 검칠이:['1224'], 아하:['1511'],
  })) {
    const targets = profiles.filter(doc => hsrAliases(doc.characterId).includes(alias));
    assert.deepEqual(targets.map(doc => doc.characterId).sort(),expected,'붕스 · '+alias);
    for (const target of targets) assert.ok(materials.hsr.characters[target.characterId], '붕스 · '+target.name+' 돌파 재료');
  }
});

test('검색 · 재료별 사용 인원과 수량은 레벨 공유를 적용한 계산기와 일치한다', () => {
  const { materialUsers, recipes, totals } = require('../site/materials.js');
  for (const [game, table] of Object.entries(materials)) {
    const items = recipes({ ...table, people:{} });
    const goals = new Map([...items].filter(([,item]) =>
      item.type === 'character' && item.family === item.id).map(([key])=>[key,[0,table.caps.length-1]]));
    const costs = totals(items,goals);
    const index = materialUsers(table);
    assert.equal(index.size,costs.length,game);
    for (const {name,targets} of costs) {
      const byId = new Map([...targets].map(([key,qty]) => [key.slice(2),qty]));
      assert.deepEqual(index.get(name),byId,game+' · '+name);
    }
  }
  assert.deepEqual(materialUsers(materials.genshin).get('휴대용 베어링'),new Map([['aino',168],['jahoda',168]]));
});
const local = file => file?.startsWith('site/assets/') && existsSync(join(__dirname, '..', file));

// Date.parse normalizes invalid dates such as February 30. Reject those before comparing cutoffs.
function time(value, label, precision = 'either') {
  assert.match(value, /^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-]\d\d:\d\d))?$/, label);
  const day = value.slice(0, 10);
  assert.ok(Number.isFinite(stamp(value)) && new Date(day).toISOString().startsWith(day), label);
  if (precision !== 'either') assert.equal(value.length === 10, precision === 'date', label);
  return stamp(value);
}

test('일정 · 실제 날짜, 한국 시간 경계, 분류 및 계산기에 반영되는 보상', () => {
  time(calendar.checkedAt, 'calendar.checkedAt', 'date');
  for (const game of gameIds) {
    let previous = -Infinity;
    for (const row of calendar.versionTimeline[game]) {
      const label = game + ' ' + row.version;
      const start = time(row.start, label + ' start');
      assert.ok(start > previous, label + ' 버전 시작 순서');
      if (row.end) assert.ok(time(row.end, label + ' end') > start, label);
      previous = start;
    }
  }
  const ids = new Set();
  for (const event of calendar.events) {
    const { id, game, type, rewards } = event;
    assert.ok(id && !ids.has(id), '일정 ID 누락 또는 중복 ' + id);
    ids.add(id);
    assert.ok(gameIds.includes(game) && Object.hasOwn(TYPES, type), id + ' game/type');
    assert.ok(event.title && event.sourceLabel && event.sourceUrl?.startsWith('https://'), id + ' 제목·원문');
    const start = time(event.start, id + ' start');
    assert.equal([event.end, event.endUnknown, event.instant].filter(Boolean).length, 1, id + ' 종료 상태');
    if (event.end) assert.ok(time(event.end, id + ' end') > start, id + ' 종료 시각');
    for (const key of ['redemptionEnd', 'purchaseEnd', 'webPurchaseEnd', 'ongoingAsOf']) {
      if (event[key] != null) time(event[key], id + ' ' + key);
    }
    assert.ok(Array.isArray(rewards), id + ' rewards');
    const built = compactEvent(event);
    for (const [i, prize] of rewards.entries()) {
      assert.ok(prize.name && (prize.quantity === null || (Number.isFinite(prize.quantity) && prize.quantity > 0)), id + ' 보상 ' + i);
      if (prize.image) assert.ok(local(prize.image), id + ' ' + prize.image);
      if (prize.drawPreview) assert.equal(built.rewards[i].drawPreview, true, id + ' 가챠 계산기 대상과 수량 확인');
    }
  }
});

test('픽업 · 같은 게임의 픽업 일정과 검증된 5성·S급 이미지 연결', () => {
  const events = new Map(calendar.events.map(row => [row.id, row]));
  const agents = require('../site/zzz-agents.json').agents;
  for (const [id, rows] of Object.entries(pickups)) {
    const event = events.get(id);
    assert.equal(event?.type, 'gacha', id);
    assert.ok(rows.length, id);
    for (const row of rows) {
      const label = id + ' ' + row.name;
      assert.ok([5, 'S'].includes(row.rarity) && row.name && local(row.image), label);
      // A reused portrait can have its provenance in the game's asset manifest.
      for (const key of ['sourceUrl', 'imageUrl']) {
        if (row[key] !== undefined) assert.match(row[key], /^https:\/\//, label + ' ' + key);
      }
      if (row.agentId != null) {
        const agent = agents.find(a => a.id === row.agentId);
        // Older banners use unique short names such as 노르마 for 노르마·할로웰.
        const short = agents.filter(a => a.name.split(/[ ·]/, 1)[0] === row.name);
        const matches = agent && (agent.name === row.name || agent.aliases?.includes(row.name) ||
          (short.length === 1 && short[0] === agent));
        assert.ok(event.game === 'zzz' && matches, label + ' agentId ' + row.agentId);
      }
      if (row.characterId != null) {
        assert.ok(!['hsr', 'zzz'].includes(event.game), label + ' characterId');
        const { characters } = require('../site/game-catalogs/' + event.game + '.json');
        const person = characters.find(c => c.id === row.characterId);
        assert.ok(person && [person.name, ...(person.aliases || [])].includes(row.name), label + ' characterId ' + row.characterId);
      }
    }
  }
});

test('픽업 · 장비 ID와 실제 역검색 종류·이름, 계산기 대상·마감 시각 일치', t => {
  const root = join(__dirname, '..');
  const docs = require('../site/content.json');
  const roster = require('../site/zzz-agents.json');
  const { pickupPreviews } = require('../site/calendar-gear.cjs');
  const { pickupDeadlines } = require('../site/limited-draws.cjs');
  const { renderDetails, windowFor } = require('../site/calendar.js');
  const registered = registeredCatalogs();
  const catalogAssets = require('../site/zzz-catalog-icons.cjs').loadCatalogAssets(root);
  const agentProfiles = require('../site/zzz-agent-profile.cjs').loadAgentProfiles({ root, docs, roster, catalogAssets });
  for (const game of gameIds) {
    const index = game === 'hsr' ? require('../site/equipment.cjs').equipmentIndex({
      docs, profiles: require('../site/profiles.json'), assets: require('../site/assets-manifest.json'), prefix: '',
    }) : game === 'zzz' ? require('../site/zzz-equipment.cjs').zzzEquipmentIndex({ roster, agentProfiles, catalogAssets, prefix: '' })
      : require('../site/registered-equipment.cjs').registeredEquipmentIndex(game, registered.get(game));
    const previews = pickupPreviews(game, index, { events: calendar.events, validate: true });
    const issues = new Set(previews.map(item => item.name + '(픽업 정보만)'));
    const deadlines = new Map(pickupDeadlines(game, calendar.events).map(d => [d.id, d]));
    for (const event of calendar.events.filter(e => e.game === game && e.type === 'gacha')) {
      const row = compactEvent(event, pickups[event.id], registered);
      const details = renderDetails(row, games, windowFor(stamp(row.start)));
      const kinds = new Set();
      for (const item of row.pickups || []) {
        kinds.add(item.kind);
        if (item.kind !== 'weapon') continue;
        if (!item.equipmentId) issues.add(item.name + '(장비 ID 미확인)');
        else assert.ok(details.includes('href="tools/' + game + '-equipment/index.html?equipment=' + item.equipmentId + '"'), event.id + ' ' + item.name);
      }
      const deadline = deadlines.get(event.id);
      if (event.drawBanner) {
        const expected = kinds.has('character') ? (kinds.has('weapon') ? 'both' : 'character') : kinds.has('weapon') ? 'motive' : null;
        assert.equal(event.drawBanner, expected, event.id + ' 대상과 입장권');
      }
      const eligible = event.drawBanner && event.end?.length > 10 && !event.cancelled &&
        !event.startEstimated && !event.endEstimated && !event.endPrecision;
      assert.equal(!!deadline, !!eligible, event.id + ' 확정 마감');
      assert.equal(details.includes('data-draw-for="' + event.id + '"'), !!deadline, event.id + ' 마감 링크');
      if (deadline) {
        assert.equal(deadline.end, stamp(event.end), event.id + ' 배타 종료');
        assert.equal(deadline.target, event.drawBanner, event.id + ' 뽑기 대상');
        assert.doesNotMatch(renderDetails(row, games, windowFor(deadline.end)), /data-draw-for=/, event.id + ' 종료 후');
      } else if (!event.cancelled && row.pickups?.length && (event.endUnknown || event.endPrecision || event.endEstimated)) {
        issues.add(event.id + '(한국 종료 시각 미확정)');
      }
    }
    if (issues.size) t.diagnostic(game + ' · ' + [...issues].join(', '));
  }
});

test('리딤 · 게임별 코드, 공개 기한과 마지막 유효 일·초', () => {
  time(redeem.checkedAt, 'redeem-codes.checkedAt', 'date');
  const seen = new Set();
  for (const row of redeem.codes) {
    const { game, code, availability, sources, validFrom, validThrough } = row;
    const key = game + '/' + code;
    assert.ok(gameIds.includes(game) && code && code.trim() === code && !seen.has(key), key);
    seen.add(key);
    assert.ok(sources?.length && sources.every(url => url.startsWith('https://')), key + ' 출처');
    assert.ok(['date-limited', 'no-published-deadline', 'permanent'].includes(availability), key + ' 배포 유형');
    assert.equal(validThrough != null, availability === 'date-limited', key + ' 기한과 유형 불일치');
    if (validFrom !== undefined) time(validFrom, key + ' validFrom', 'timestamp');
    if (validThrough != null) time(validThrough, key + ' validThrough');
    const { start, end } = codeInterval(row);
    assert.ok(start < end, key + ' 교환 기간');
  }
});

function sameIds(actual, expected, label) {
  const ids = new Set(actual);
  const wanted = new Set(expected);
  assert.deepEqual([...actual].sort(), [...expected].sort(),
    label + ' 누락 [' + [...wanted].filter(id => !ids.has(id)) +
    '] 초과 [' + [...ids].filter(id => !wanted.has(id)) + ']');
}

test('스타레일 · 예고와 출시 명단, 가이드 ID와 캐릭터 ID 연결', () => {
  const docs = require('../site/content.json').filter(d => d.game === 'hsr' && d.kind === 'character');
  const profiles = require('../site/profiles.json');
  const released = require('../site/hsr-roster.json').characters.map(c => c.id);
  const assets = require('../site/assets-manifest.json').characters;
  sameIds(profiles.map(p => p.id), docs.filter(d => !d.upcoming).map(d => d.id), 'content ↔ profiles');
  sameIds(profiles.map(p => p.characterId), released, 'profiles ↔ hsr-roster');
  sameIds(Object.keys(require('../site/hsr-release-order.json').dates), released, 'hsr-release-order');
  sameIds(Object.keys(materials.hsr.characters), released, 'materials.hsr');
  sameIds(Object.keys(require('../site/skill-guides/hsr.json').characters), docs.map(d => d.id), 'skill-guides/hsr');
  const all = [...released, ...docs.filter(d => d.upcoming).map(d => d.upcoming.characterId)];
  assert.equal(new Set(all).size, all.length, '예고와 출시 ID 중복');
  for (const id of all) assert.ok(local(assets[id]?.path), '스타레일 초상 ' + id);
});

test('젠레스 · 공개만 된 에이전트, 출시 예정, 획득 가능한 명단 구별', () => {
  const { agents, announced = [], verifiedAt } = require('../site/zzz-agents.json');
  const history = require('../site/zzz-agent-releases.json');
  const ids = agents.map(c => c.id);
  const released = agents.filter(c => c.releaseStatus !== 'upcoming');
  const scheduled = agents.filter(c => c.releaseStatus === 'upcoming');
  const all = [...agents, ...announced];
  assert.equal(new Set(all.map(c => c.id)).size, all.length, '젠레스 발표·예정·출시 ID 중복');
  assert.equal(history.checkedAt, verifiedAt, '에이전트·출시 공지 확인 시각');
  const checked = time(verifiedAt, 'zzz-agents.verifiedAt', 'timestamp');
  const names = rows => rows.flatMap(row => [...(row.S || []), ...(row.A || []), ...(row.special || [])]);
  sameIds(names(history.releases), released.map(c => c.name), 'releases');
  sameIds(names(history.upcoming), scheduled.map(c => c.name), 'upcoming');
  for (const agent of scheduled) {
    const release = history.upcoming.find(row => names([row]).includes(agent.name));
    assert.equal(release.at, agent.releaseAt, agent.name + ' releaseAt');
    assert.ok(time(agent.releaseAt, agent.name + ' releaseAt', 'timestamp') > checked, agent.name + ' 개방 상태 재확인');
  }
  sameIds(Object.keys(materials.zzz.characters), released.map(c => c.id), 'materials.zzz');
  sameIds(require('../site/zzz-agent-profiles.json').profiles.map(p => p.agentId), ids, 'zzz-agent-profiles');
  sameIds(Object.keys(require('../site/skill-guides/zzz.json').characters), ids, 'skill-guides/zzz');
  sameIds(Object.keys(require('../site/zzz-additional-abilities.json').agents), ids, 'zzz-additional-abilities');
  sameIds(Object.keys(require('../site/zzz-catalog-assets.json').announcedAgents || {}), announced.map(c => c.id), 'announcedAgents');
  for (const c of all) assert.ok(local(c.portrait), '젠레스 초상 ' + c.id);
});

test('등록형 도감 · 실제 등록 스키마와 출시 캐릭터별 육성 재료', () => {
  const catalogs = registeredCatalogs();
  for (const game of gameIds.filter(id => !['hsr', 'zzz'].includes(id))) {
    assert.ok(catalogs.has(game), game);
    const { characters } = require('../site/game-catalogs/' + game + '.json');
    const live = characters.filter(c => c.releaseStatus !== 'upcoming');
    sameIds(Object.keys(materials[game].characters), live.map(c => c.id), 'materials.' + game);
  }
});

test('안내와 계산 · 브로냐 후행 목표와 편성 변경의 자리 이동', () => {
  const { comparisons, relativeGoal } = require('../site/stat-difference.js');
  const bronya = require('../site/profiles.json').find(p => p.id === 'hsr-bronya');
  const build = bronya.targetBuilds.find(row => row.id === 'bronya-minus-one');
  const speed = build.targetStats.find(stat => stat.label === '속도');
  const target = comparisons(speed.final)[0].target;
  assert.equal(target.relative, '딜러');
  assert.deepEqual(relativeGoal(target, '135'), { kind:'range', low:133, high:134, unit:'', reference:true });
  const { seatDiff } = require('../site/party-collection.js');
  const { teams } = registeredCatalogs().get('genshin');
  const ids = id => teams.find(t => t.id === id).members.map(m => m.character.id);
  const change = seatDiff(ids('party-arlecchino'), ids('party-lan-yan'));
  assert.deepEqual(change.joined, ['lan-yan']);
  assert.deepEqual(change.moved, [{ id:'yelan', from:2, to:3 }]);
});
