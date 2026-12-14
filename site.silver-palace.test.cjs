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
