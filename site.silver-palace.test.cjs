const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { amount, calculate } = require('./site/limited-draws.js');
const { banners, crystalsPerPull, image } = require('./site/silver-palace.json');
const catalog = require('./site/game-catalogs/silverpalace.json');
const manifest = require('./site/catalog-assets/silverpalace.json');
const calendar = require('./site/calendar.js');

const pull = (count, tickets, index = 0) => ({ count, tickets, guarantee: banners[index].limit });

test('한정 개막은 유형별 확정·전용 탄환을 따로 계산하고 결정 잔액은 한 번만 쓴다', () => {
  assert.deepEqual(banners.map(b => [b.id, b.limit, b.ticket]), [
    ['character', 100, '판별 탄환'], ['motive', 80, '추리 탄환'],
  ]);
  assert.equal(crystalsPerPull, 160);
  assert.equal(calculate([pull(0, 0), pull(0, 0, 1)], 0, crystalsPerPull).shortfall, 28800);
  const mix = calculate([pull(91, 15), pull(74, 1, 1)], 300, crystalsPerPull);
  assert.deepEqual(mix, {
    parts: [{ remaining: 9, exchange: 0 }, { remaining: 6, exchange: 5 }],
    total: 5, cost: 800, shortfall: 500, surplus: 0,
  });
  assert.equal(calculate([pull(99, 0)], 160, 160).shortfall, 0);
  assert.equal(calculate([pull(79, 0, 1)], 199, 160).surplus, 39);
  assert.equal(calculate([pull(95, 1), pull(74, 4, 1)], 640, 160).shortfall, 320);
});

test('개막 수량의 빈칸·범위 초과·잘못된 단위는 0으로 계산하지 않는다', () => {
  assert.equal(amount(' 12,345 '), 12345);
  assert.equal(amount('0'), 0);
  assert.equal(amount('100', 99), null);
  for (const value of ['', ' ', '-1', '1,2', '1e3', '1.5', '12회', '9007199254740992']) {
    assert.equal(amount(value), null, value);
  }
  for (const value of [pull(-1, 0), pull(0, null), pull(100, 0), pull(80, 0, 1), pull(1.2, 0)]) {
    assert.equal(calculate([value], 100, 160), null);
  }
  assert.equal(calculate([], 0, 160), null);
  assert.equal(calculate([pull(0, 0)], null, 160), null);
  assert.equal(calculate([pull(0, 0)], 0, Number.MAX_SAFE_INTEGER), null);
});

test('실버 팰리스 초상·공명·동기는 모두 원본이 기록된 로컬 파일을 쓴다', () => {
  const paths = new Set();
  for (const asset of manifest.assets) {
    assert.ok(asset.path.startsWith('site/assets/silverpalace/') && !paths.has(asset.path), asset.path);
    assert.equal(new URL(asset.source).protocol, 'https:');
    const buffer = fs.readFileSync(path.join(__dirname, asset.path));
    assert.equal(createHash('sha256').update(buffer).digest('hex'), asset.sha256, asset.path);
    paths.add(asset.path);
  }
  assert.ok(paths.has(image));
  const rule = require('./site/draw-rules.json').silverpalace;
  for (const icon of [rule.ticketIcon, rule.weaponTicketIcon]) assert.ok(paths.has(icon), icon);
  assert.notEqual(rule.ticketIcon, rule.weaponTicketIcon);
  for (const banner of banners) {
    assert.ok(paths.has(banner.image));
    assert.equal(new URL(banner.source).protocol, 'https:');
  }
  const elements = catalog.facets.element.values;
  assert.equal(elements.length, 7);
  assert.ok(elements.every(x => x.tip && paths.has(x.icon)));
  assert.ok(catalog.characters.length >= 22);
  assert.equal(new Set(catalog.characters.map(x => x.portrait)).size, catalog.characters.length);
  for (const c of catalog.characters) {
    assert.ok(paths.has(c.portrait), c.name);
    assert.ok(elements.some(x => x.id === c.element) && c.sources.length, c.name);
  }
  const cinderella = catalog.characters.find(c => c.id === 'cinderella');
  assert.equal(cinderella.released, '2026-12-14');
  assert.equal(cinderella.rarity, 'five');
  assert.equal(catalog.characters.find(c => c.id === 'cordelia').rarity, 'four');
});

test('실팰 캐릭터별 동기와 4부위 세팅, 깨달음·촉매제, 수법·천성을 원본 이미지와 대조한다', () => {
  const art = new Map(manifest.assets.map(a => [a.path, a.name]));
  const motives = new Map();
  const sets = new Map();
  for (const c of catalog.characters) {
    const preview = c.releaseStatus === 'upcoming';
    if (!preview) assert.ok(c.weapons.length >= 2 && c.builds.length >= 1, c.name);
    for (const w of c.weapons || []) {
      assert.equal(art.get(w.image), w.name);
      assert.match(w.rank, /^[345]성$/);
      const identity = [c.path, w.name, w.rank, w.image, w.ownerId];
      if (motives.has(w.id)) assert.deepEqual(motives.get(w.id), identity, w.name);
      motives.set(w.id, identity);
      if (w.kind === '전용') assert.equal(w.ownerId, c.id, w.name);
      if (w.ownerId) assert.equal(catalog.characters.find(p => p.id === w.ownerId).path, c.path);
    }
    for (const b of c.builds || []) {
      assert.match(b.name, / 4세트$/);
      assert.deepEqual(b.slots.map(s => s.id), ['head', 'neck', 'secondary', 'accessory']);
      assert.equal(new Set(b.slots.map(s => s.image)).size, 4);
      for (const s of b.slots) {
        assert.equal(art.get(s.image), s.name);
        assert.equal(s.mainStat.split('\n').length, 2, s.name);
      }
      if (sets.has(b.id)) assert.deepEqual(sets.get(b.id), b.slots);
      sets.set(b.id, b.slots);
    }
    if (preview && !c.skills) continue;
    assert.deepEqual(c.equipmentGroups.map(g => g.id), ['epiphany', 'catalyst']);
    for (const g of c.equipmentGroups) for (const row of g.items) assert.ok(art.has(row.image) && row.detail);
    assert.deepEqual(c.skills.skills.map(s => s.tier), [1, 2, 3, 4]);
    const icons = new Set(c.skills.skills.map(s => s.icon));
    assert.equal(icons.size, 4);
    for (const icon of icons) assert.ok(art.has(catalog.icons[icon].path), icon);
    for (const { steps } of c.skills.flows) assert.ok(steps.length && steps.every(s => icons.has(s.icon)), c.name);
    assert.deepEqual(c.upgrades.map(step => step.label), [1, 2, 3, 4, 5, 6].map(n => n + '단계'));
    for (const step of c.upgrades) if (step.recommended) assert.ok(step.sources.length >= 2, c.name);
  }
  for (const w of catalog.unassignedWeapons) {
    assert.ok(!motives.has(w.id) && w.effect && w.sources.length, w.name);
    assert.equal(art.get(w.image), w.name);
    motives.set(w.id, [w.path, w.name, w.rank, w.image]);
  }
  assert.ok(motives.size >= 71 && sets.size >= 16);
  assert.equal(new Set([...motives.values()].map(v => v[3])).size, motives.size);
  const allGroups = catalog.characters.flatMap(c => c.equipmentGroups || []);
  for (const [id, count] of [['epiphany', 29], ['catalyst', 21]]) {
    const ids = new Set(allGroups.filter(g => g.id === id).flatMap(g => g.items.map(item => item.id)));
    assert.ok(ids.size >= count, id);
  }
  assert.equal(motives.get('cinderella')[1], '돌 속의 흐르는 불 수수께끼');
  assert.equal(motives.get('cinderella-mystery')[0], 'guardian');
});

test('실팰 최신순은 미출시 먼저, 출시 캐릭터는 같은 날에만 한정 우선', () => {
  const page = fs.readFileSync(path.join(__dirname, 'games/silverpalace/index.html'), 'utf8');
  const ids = [...page.matchAll(/data-registered-character="([^"]+)"/g)].map(m => m[1]);
  const released = catalog.characters.filter(c => c.releaseStatus === 'released');
  const previews = catalog.characters.filter(c => c.releaseStatus === 'upcoming');
  const byDate = released.sort((a, b) => b.released.localeCompare(a.released)
    || Number(!!b.limited) - Number(!!a.limited) || a.name.localeCompare(b.name, 'ko'));
  assert.equal(catalog.characters.find(c => c.id === 'cinderella').limited, true);
  assert.deepEqual(ids.slice(0, previews.length).sort(), previews.map(c => c.id).sort());
  assert.deepEqual(ids.slice(previews.length), byDate.map(c => c.id));
});

test('서버 시각·교체일만 알려진 일정은 임의의 한국 시각으로 마감 알림을 만들지 않는다', () => {
  const now = Date.parse('2027-01-03T12:00:00+09:00');
  const event = { id: 'server', type: 'gacha', game: 'silverpalace', version: '1.0',
    start: '2026-12-14T12:00:00+09:00', end: '2027-01-05', endDisplay: '1/4 11:59 (서버 시간)', endPrecision: 'server' };
  const other = { ...event, id: 'next', endPrecision: 'rotation', endDisplay: '1/4 교체' };
  const confirmed = { ...event, id: 'kst', endPrecision: undefined, endDisplay: undefined };
  const events = [event, other, confirmed];
  const alerts = calendar.deadlinesWithin72h(events, now, new Set(['silverpalace']), new Set(['gacha']));
  assert.deepEqual(alerts.map(alert => alert.event.id), ['kst']);
  assert.equal(calendar.groupEvents(events, calendar.windowFor(now).today).length, 3);
  assert.equal(calendar.groupEvents([event, { ...event, id: 'motive' }], calendar.windowFor(now).today).length, 1);
  assert.match(calendar.period(event), /1\/4 11:59 \(서버 시간\)$/);
  assert.ok(calendar.dDay(confirmed, calendar.windowFor(now)));
  assert.equal(calendar.dDay(event, calendar.windowFor(now)), '');
});
