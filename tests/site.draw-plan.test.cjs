const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { plan, poolRefund } = require('../site/limited-draws.js');
const { gameRule } = require('../site/limited-draws.cjs');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');
const { games } = require('../site/build.cjs');
const options = {
  catalogs: loadRegisteredCatalogs(require('node:path').resolve(__dirname, '..'), games),
  assets: require('../site/assets-manifest.json'),
  hsrRoster: require('../site/hsr-roster.json'), zzzRoster: require('../site/zzz-agents.json'),
};
const rules = Object.fromEntries(games.map(g => [g.id, gameRule(g.id, options)]));
const run = (game, extras) => plan(rules[game], {
  goal: 'both', current: -1, target: 0, weaponCopies: 1, charCount: 0, weaponCount: 0,
  charMode: 'half', weaponMode: 'half', arcSince: 0, tickets: 0, charTickets: 0, weaponTickets: 0,
  crystals: 0, paid: 0, convert: false, exchange: true, credit: 0, full: 0, unowned: 0,
  lowStack: 0, gearStack: 0, off: rules[game].refund?.pool.map(() => -1) || [], ...extras,
});

test('6게임 통합 · 현물과 스택이 없을 때 천장, 중복 지급, 확인일과 출처', () => {
  for (const [game, raw] of Object.entries({ hsr: 340, zzz: 340, genshin: 340, wuwa: 240, nte: 170, silverpalace: 180 })) {
    const r = rules[game], v = run(game);
    assert.equal(v.draws, raw);
    assert.equal(v.missing, raw);
    assert.equal(v.shortfall, raw * 160);
    assert.ok(fs.existsSync(r.icon));
    assert.match(r.checked, /^\d{4}-\d\d-\d\d$/);
    assert.ok(r.sources.length >= 2 && r.sources.every(source => new URL(source).protocol === 'https:'));
    if (game === 'silverpalace') { assert.equal(v.estimate, null); continue; }
    assert.ok(r.refund);
    assert.equal(v.estimate.error, undefined);
    assert.equal(new Set(r.people.map(x => x.id)).size, r.people.length);
    assert.ok(r.people.every(x => fs.existsSync(x.portrait)));
    assert.ok(r.lowAll >= r.lowSize && r.lowSize > 0);
  }
  assert.deepEqual(['hsr','zzz','genshin','wuwa','nte'].map(k => [rules[k].lowAll, rules[k].lowSize]),
    [[22,22],[13,13],[52,48],[12,12],[6,3]]);
});

test('공유 티켓·교환·무료·유료 재화는 한 번만 차감하고 다음 확정은 첫 목표에만 적용', () => {
  for (const g of ['hsr', 'zzz', 'genshin']) {
    const request = { charCount: 89, charMode: 'guaranteed', weaponCount: 79, weaponMode: 'guaranteed',
      tickets: 1, crystals: 100, paid: 60, convert: true };
    assert.equal(run(g, request).shortfall, 0);
    assert.equal(run(g, { ...request, convert: false }).shortfall, 60);
    assert.equal(run(g, { ...request, paid: 0, credit: rules[g].refund.unit }).surplus, 100);
    assert.equal(run(g, { ...request, target: 1, weaponCopies: 2 }).missing, 340);
    assert.equal(run(g, { ...request, current: 2, target: 5, goal: 'character' }).draws, 361);
    assert.equal(run(g, { ...request, goal: 'motive', charCount: 90 }).draws, 1);
    assert.equal(run(g, { ...request, weaponCount: 80 }), null);
  }
  assert.equal(run('genshin', { goal: 'motive', weaponCount: 42, weaponMode: 'featured' }).draws, 118);
  assert.equal(run('genshin', { goal: 'motive', weaponCount: 42, weaponMode: 'guaranteed' }).draws, 38);
  assert.equal(run('hsr', { weaponMode: 'featured' }), null);
});

test('전용 티켓·이환 연구 모집 10연·유료 환산 직접 입력', () => {
  assert.equal(run('wuwa', { charTickets: 200, charMode: 'guaranteed', weaponCount: 76 }).missing, 4);
  assert.equal(run('wuwa', { charCount: 79, charMode: 'guaranteed', weaponTickets: 100 }).missing, 1);
  const ten = run('nte', { weaponCount: 7, weaponTickets: 9, goal: 'motive', arcSince: 1 });
  assert.equal(ten.draws, 10);
  assert.equal(ten.shortfall, 160);
  assert.equal(ten.estimate.tokens, 0, '마지막 연구는 10개 모두 결과 지급 전 결제');
  assert.equal(run('nte', { arcSince: 1, weaponCount: 0 }), null);
  assert.equal(run('silverpalace', { charCount: 91, charTickets: 15, weaponCount: 74, weaponTickets: 1, crystals: 300 }).shortfall, 500);
  assert.equal(run('silverpalace', { paid: 1050, convert: true }), null);
  assert.equal(run('silverpalace', { paid: 1050, convert: true, paidEquivalent: 560 }).shortfall, 28240);
});

test('풀돌·미보유·픽뚫 후보의 환급 시나리오는 천장과 분리되고 마지막 지급은 선사용하지 않는다', () => {
  const h = { goal: 'character', lowHits: 11, gearHits: 1 };
  assert.equal(run('hsr', { ...h, full: 11, unowned: 11 }).estimate.tokens, 118);
  assert.equal(run('hsr', { ...h, full: 22, unowned: 1 }).estimate.error, 'full');
  assert.equal(run('hsr', { ...h, off: [1, 1] }).estimate.error, 'pool');
  const a = run('zzz', { ...h, full: 13, off: [6,6,6,6,6,6], credit: 12 });
  assert.equal(a.estimate.high, 100);
  assert.equal(a.estimate.tokens, 328);
  assert.equal(a.estimate.extra, 17);
  assert.equal(a.missing, 180);
  assert.equal(a.estimate.missing, 163);
  const c = run('wuwa', { ...h, unowned: 12 });
  assert.equal(c.estimate.high, 45);
  assert.equal(c.estimate.low, 36);
  assert.equal(run('wuwa', { ...h, off: [6,6,6,6,6] }).estimate.high, 70);
  assert.equal(run('genshin', { goal: 'character', off: Array(8).fill(6), full: 48 }).estimate.extra, 22);
  assert.equal(run('hsr', { goal: 'character', current: 5, target: 6, charMode: 'guaranteed', charCount: 89, lowStack: 9 }).estimate.tokens, 0);
  assert.equal(run('hsr', { goal: 'character', current: 5, target: 6, charMode: 'guaranteed', charCount: 89,
    lowHits: 1, gearHits: 0 }).estimate.error, 'drops');
  assert.equal(run('nte', { goal: 'character', charCount: 79, full: 3 }).estimate.tokens, 5);
});

test('픽뚫 시 동일 후보가 연속 등장하면 입력한 돌파에서 한 단계씩 오른다', () => {
  assert.equal(poolRefund([-1], 2, [0,40,100]), 40);
  assert.equal(poolRefund([5], 2, [0,40,100]), 140);
  // 4가지 동일 확률 순열의 직접 합. 0+40, 0+40, 40+0, 40+100.
  assert.equal(poolRefund([-1,5], 2, [0,40,100]), 65);
});

test('월간·버전 교환은 한도와 미충당 티켓만 소모하고 같은 재화를 두 번 쓸 수 없다', () => {
  assert.equal(run('hsr', { coins: 450, shopChar: 2 }).shop, 2);
  assert.equal(run('zzz', { coins: 449 }).shop, 4);
  assert.equal(run('genshin', { coins: 1500, tickets: 339 }).shop, 1);
  assert.equal(run('genshin', { goal: 'motive', coins: 375 }).required, 155);
  assert.equal(run('wuwa', { coins: 700, charTickets: 159 }).shop, 8);
  assert.equal(run('wuwa', { coins: 350, shopChar: 2, shopWeapon: 5, credit: 8 }).required, 234);
  assert.equal(run('nte', { coins: 1750, charTickets: 90 }).shop, 20);
  assert.equal(run('nte', { coins: 1750, exchange: false }).shop, 0);
  assert.equal(run('nte', { coins: 1750, shopChar: 6 }), null);
  assert.equal(run('hsr', { coins: -1 }), null);
});

test('교환분을 꺼도 계산되며 모든 유효 스택에서 차액과 잔액이 일치한다', () => {
  for (const [game, rule] of Object.entries(rules)) {
    for (let i = 0; i < rule.charLimit; i++) for (const goal of ['character','motive','both']) {
      const weaponCount = i % rule.weaponLimit;
      const v = run(game, { goal, charCount: i, weaponCount, charTickets: i, weaponTickets: i + 2,
        tickets: i, credit: 2000, exchange: false, crystals: i * 131 });
      assert.equal(v.exchange, 0);
      assert.equal(v.shortfall - v.surplus, v.required * rule.price - i * 131);
      assert.equal(v.missing, Math.ceil(v.shortfall / rule.price));
      if (rule.refund) assert.equal(v.estimate.shortfall, v.shortfall);
    }
  }
});
