const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { collection, matchTeams } = require('../site/party-collection.js');
const saves = require('../site/stat-saves.js');
const { plan, rewardPlan } = require('../site/limited-draws.js');
const { rewardChoices } = require('../site/limited-draws.cjs');
const { rewardSummary, groupEvents, renderDetails, windowFor } = require('../site/calendar.js');
const { calendarEvents } = require('../site/calendar.cjs');
const { games } = require('../site/build.cjs');
const rules = require('../site/draw-rules.json');
const calendar = require('../site/calendar.json');
const groups = require('../site/party-groups.json');
const docs = require('../site/content.json');
const profileNames = new Map(require('../site/profiles.json').map(p => [p.characterId, p.name]));
const guides = new Map(docs.filter(doc => doc.party).map(doc => [doc.id, doc.party]));
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function memory() {
  const items = new Map();
  return {
    setItem: (id, value) => items.set(id, value),
    getItem: id => items.get(id) ?? null,
    removeItem: id => items.delete(id),
    get length() { return items.size; },
    key: index => [...items.keys()][index],
  };
}

test('보유 목록은 게임별로 분리되고, 다른 탭에서 추가한 캐릭터와 실행 취소가 충돌하지 않는다', () => {
  const db = memory();
  const first = collection('hsr', () => db);
  const other = collection('hsr', () => db);
  const zzz = collection('zzz', () => db);
  first.change(['1101'], []);
  const undo = other.change(['1101', '1001', '1002'], []);
  first.change(['1102'], []);
  other.change(undo.put, undo.remove);
  first.read();
  assert.ok(first.has('1101') && first.has('1102') && !first.has('1001'));
  zzz.read();
  assert.equal(zzz.has('1101'), false);
  db.setItem(first.key, 'invalid');
  const blocked = collection('hsr', () => { throw new Error('blocked'); });
  assert.equal(collection('hsr', () => db).has('1001'), false);
  blocked.change(['1001'], []);
  assert.ok(blocked.has('1001') && !blocked.saved);
  blocked.change([], ['1001']);
  assert.equal(blocked.has('1001'), false);
});

test('필수 캐릭터, 실제 보유 인원과 한 명 부족 시 겹치는 후보 수를 구분한다', () => {
  const teams = ['abc', 'abd', 'bcd', 'bef', 'acf'].map(s => ({ members: s.split('') }));
  const owned = new Set(['a', 'b', 'c']);
  const { matches, counts } = matchTeams(teams, owned);
  assert.deepEqual(matches.ready.map(row => row.team), [teams[0]]);
  assert.deepEqual(matches.near.map(row => row.team), [teams[1], teams[2], teams[4]]);
  assert.equal(counts.get('d'), 2);
  assert.deepEqual(matches.all.at(-1).missing, ['e', 'f']);
  assert.equal(matchTeams(teams, owned, 'b').matches.near.length, 2);
  assert.equal(matchTeams(teams, owned, 'd').matches.ready.length, 0);
  assert.equal(matchTeams(teams, new Set()).matches.near.length, 0);
});

test('여섯 게임의 모든 내 파티 링크가 실제 공략의 멤버 및 순서와 일치한다', () => {
  const directory = read('tools/index.html');
  const registered = new Set();
  for (const { id } of games) {
    assert.ok(directory.includes(id + '-parties/index.html'), id);
    const file = 'tools/' + id + '-parties/index.html';
    const html = read(file);
    const teams = JSON.parse(html.match(/data-party-index>(.+?)<\/script>/)[1]);
    const people = new Set([...html.matchAll(/data-own-id="([^"]+)"/g)].map(m => m[1]));
    const pages = new Map();
    const size = ['wuwa', 'zzz'].includes(id) ? 3 : 4;
    assert.ok(teams.length > 0 && people.size >= size);
    assert.equal(new Set(teams.map(team => team.members.join())).size, teams.length);
    for (const { href, members, name, condition } of teams) {
      const url = new URL(href, 'https://archive.test/');
      assert.equal(url.origin, 'https://archive.test');
      const file = url.pathname.slice(1);
      assert.equal(new Set(members).size, size, href);
      assert.ok(members.every(member => people.has(member)), href);
      const key = url.searchParams.get('formation');
      if (!pages.has(file)) {
        const output = read(file);
        assert.ok(!url.hash || output.includes('id="' + url.hash.slice(1) + '"'), href);
        if (id === 'zzz') pages.set(file, JSON.parse(output.match(/data-zzz-formation-data>(.+?)<\/script>/)[1]).teams);
        else if (id === 'hsr') pages.set(file, [...output.matchAll(/data-party-preview="([^"]+)"/g)].map(m => m[1]));
        else pages.set(file, Object.fromEntries([...output.matchAll(/data-registered-team="([^"]+)" data-formation-scope="general"[^>]*>([\s\S]*?)<\/article>/g)]
          .map(m => [m[1], [...m[2].matchAll(/data-registered-member="([^"]+)"/g)].map(match => match[1])])));
      }
      const guide = pages.get(file);
      if (id === 'hsr') {
        const documentId = url.searchParams.get('party') || file.split('/')[1];
        registered.add(documentId);
        assert.ok(guide.includes(documentId), href);
        if (url.searchParams.has('party')) assert.ok(groups.find(g => g.id === file.split('/')[1])?.variants.includes(documentId));
        const party = guides.get(documentId);
        const base = party.members.map(row => row.id);
        const changes = base.filter((member, idx) => {
          if (member === members[idx]) return false;
          assert.ok(!party.coreMemberIds.includes(member));
          assert.ok(party.alternatives.some(option => option.replaces === member && option.id === members[idx]));
          return true;
        });
        if (changes.length) {
          const labels = changes.map(member => {
            const key = members[base.indexOf(member)];
            return profileNames.get(member) + ' → ' + profileNames.get(key);
          });
          if (labels.length > 1) assert.equal(condition, labels.join(' · '));
          else assert.ok(name.endsWith(labels[0]), href);
        }
        if (changes.length > 1) {
          const { variants = [] } = require('../site/party-costs.json').parties[documentId];
          assert.ok(variants.some(v => base.map(p => v.replacements[p] || p).join() === members.join()) ||
            party.lineups?.some(row => row.members.join() === members.join() && row.note && row.source), href);
        }
        assert.ok(members.filter(member => +member >= 8000).length <= 1);
        assert.deepEqual(url.searchParams.get('lineup')?.split(',') || base, members);
      } else if (id === 'zzz') assert.deepEqual(guide[key]?.members, members, href);
      else assert.deepEqual(guide[key], members, href);
    }
    console.log('검증', id, people.size + '명', teams.length + '편성');
  }
  assert.equal(registered.size, guides.size);
});

test('젠레스 파티와 내 파티 찾기에서 세 멤버 각각의 실제 편성으로 연결한다', () => {
  const hub = read('games/zzz/index.html');
  const data = JSON.parse(hub.match(/data-squad-rows>(.+?)<\/script>/)[1]);
  const finder = JSON.parse(read('tools/zzz-parties/index.html').match(/data-party-index>(.+?)<\/script>/)[1]);
  const orderById = new Map(finder.map(team => [new URL(team.href, 'https://archive.test/').searchParams.get('formation'), team.members]));
  const guides = new Map();
  assert.equal(data.section, 'recommended-teams');
  const teams = data.rows.flatMap(row => row.variants);
  assert.equal(teams.length, finder.length);
  assert.equal(new Set(teams.map(t => t.id)).size, finder.length);
  for (const group of data.rows) {
    assert.ok(group.tag);
    assert.equal(new Set(group.variants.map(t => t.members[0])).size, 1);
    const html = require('../site/party-browser.js').squadRows(group, data.people, data.section);
    for (const {id, members, roles} of group.variants) {
      assert.deepEqual(members, orderById.get(id), id);
      assert.ok(roles.length === 3 && roles.every(Boolean));
      for (const agent of members) {
        const file = 'games/zzz/agents/' + agent + '/index.html';
        assert.ok(html.includes(`href="../../${file}?formation=${id}#recommended-teams"`), id + ' ' + agent);
        if (!guides.has(agent)) guides.set(agent, JSON.parse(read(file).match(/data-zzz-formation-data>(.+?)<\/script>/)[1]).teams);
        assert.deepEqual(guides.get(agent)[id]?.members, members, id + ' ' + agent);
      }
    }
  }
});

test('내 파티 보유 목록과 실제 캐릭터 상세가 양방향으로 연결된다', () => {
  const index = read('tools/index.html').match(/<details data-stat-library[^>]*>[\s\S]*?<script type="application\/json">(.+?)<\/script>/);
  const seen = new Set();
  for (const href of Object.keys(JSON.parse(index[1]))) {
    const html = read(href);
    const owner = html.match(/data-owner-game="([^"]+)" data-owner-id="([^"]+)"/);
    if (!owner) continue;
    const [, game, member] = owner;
    assert.ok(html.includes('party-collection.js?v='), href);
    assert.ok(html.includes('tools/' + game + '-parties/index.html?member=' + member + '"'), href);
    if (html.includes('data-stat-value=')) {
      assert.ok(html.includes('data-stat-page="' + href + '"') && html.includes('stat-saves.js?v='), href);
    }
    assert.ok(!seen.has(game + '/' + member), href);
    seen.add(game + '/' + member);
  }
  const expected = new Set();
  for (const game of games) {
    const html = read('tools/' + game.id + '-parties/index.html');
    for (const [, id] of html.matchAll(/data-own-id="([^"]+)"/g)) expected.add(game.id + '/' + id);
  }
  assert.deepEqual(seen, expected);
});

test('기기 내 스탯 저장은 공략·세팅·권장/종결을 분리하고 원본에 없는 경로는 열지 않는다', () => {
  const db = memory();
  const page = 'guides/hsr-pearl/index.html';
  const first = { page, build: 'example', tier: '권장', time: 1, label: '예시',
    rows: [{ id: 'spd', value: '142', basis: '속도', index: 0 }] };
  const items = [first, { ...first, build: 'reverse' }, { ...first, tier: '종결', time: 2 },
    { ...first, page: 'games/zzz/agents/1011/index.html', time: 3 },
    { ...first, page: 'https://bad.test/index.html' }, { ...first, build: '&path=trap' }];
  for (const item of items) db.setItem(saves.keyFor(item), JSON.stringify(item));
  db.setItem(saves.keyFor({ ...first, build: 'broken' }), '{');
  db.setItem('fluffy-theme', 'dark');
  const pages = { [page]: ['펄', 'pearl.png'], [items[3].page]: ['엔비', 'image.png'] };
  const links = saves.list(db, pages);
  assert.equal(links.length, 4);
  assert.equal(links[0].href, '../games/zzz/agents/1011/index.html?disc=example&compare=recommended#setup');
  assert.equal(links[1].href, '../guides/hsr-pearl/index.html?build=example&compare=final#targets');
  assert.ok(links.every(row => !row.href.includes('142')));
});

test('일정 예산은 명시된 보상만 사용하고 중복·패스·기한 불명·일반 티켓·게임 혼용을 거른다', () => {
  const rule = { ...rules.hsr, id: 'hsr' };
  const event = { id: 'reward', title: '보상', game: 'hsr', start: '2026-12-01', end: '2026-12-25T05:00:00+09:00', type: 'login' };
  const gift = { name: rule.ticket, quantity: 3, drawPreview: true };
  const original = { ...event, rewards: [gift] };
  const choices = rewardChoices(rule, [original, original, { ...original, game: 'zzz', id: 'other' },
    { ...original, id: 'premium', type: 'pass' }, { ...original, id: 'web', type: 'web' },
    { ...original, id: 'unknown', endEstimated: true }, { ...original, id: 'unclear', end: '2026-12-24' },
    { ...event, id: 'unreviewed', rewards: [{ ...gift, drawPreview: false }, { ...gift, quantity: null },
      { ...gift, name: '별의 궤도 티켓' }] }]);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].type, 'tickets');
  assert.equal(choices[0].time, '12/25 04:59');
  const tagged = calendar.events.flatMap(e => (e.rewards || []).filter(r => r.drawPreview));
  assert.equal(games.reduce((sum, { id }) => sum + rewardChoices({ ...rules[id], id }, calendar.events).length, 0), tagged.length);
  assert.ok(tagged.every(r => r.image && fs.existsSync(path.join(__dirname, '..', r.image))));
});

test('일정 보상은 별도 가정으로만 계산하며 전용 티켓·실제 잔액·선택 한도를 지킨다', () => {
  const input = Object.freeze({ goal: 'both', current: -1, target: 0, weaponCopies: 1, charCount: 0,
    weaponCount: 0, charMode: 'half', weaponMode: 'half', tickets: 0, charTickets: 0, weaponTickets: 0,
    crystals: 10, paid: 0, convert: false, exchange: false, credit: 0, full: 0, unowned: 0,
    lowStack: 0, gearStack: 0, off: [], arcSince: 0 });
  const gift = { id: 'one', type: 'crystals', count: 70, cap: 100 };
  const tickets = { id: 'two', type: 'tickets', count: 5, cap: 5 };
  const before = plan(rules.hsr, input);
  const after = rewardPlan(rules.hsr, input, [gift, tickets]);
  assert.equal(after.shortfall, before.shortfall - 70 - 5 * rules.hsr.price);
  assert.deepEqual(plan(rules.hsr, input), before);
  for (const invalid of [null, -1, 0.1, 101]) assert.equal(rewardPlan(rules.hsr, input, [{ ...gift, count: invalid }]), null);
  assert.equal(rewardPlan(rules.hsr, input, [gift, gift]), null);
  assert.equal(rewardPlan(rules.wuwa, input, [tickets]), null);
  assert.equal(rewardPlan(rules.wuwa, { ...input, goal: 'motive' }, [{ ...tickets, type: 'charTickets' }]), null);
  assert.equal(rewardPlan(rules.wuwa, input, [{ ...tickets, type: 'charTickets' }]).shortfall,
    plan(rules.wuwa, input).shortfall - 5 * rules.wuwa.price);
});

test('공개 일정은 보상과 개별 공유 링크를 보존하고 종료 시 가챠 미리보기를 끈다', () => {
  const at = windowFor(Date.parse('2026-12-12T10:00:00+09:00'));
  const base = { id: 'eve', game: 'hsr', type: 'event', version: '4.7', start: '2026-12-10', end: '2026-12-18T05:00:00+09:00',
    title: '연습', rewards: [{ quantity: 10, name: '성옥', drawPreview: true }] };
  const events = [base, { ...base, id: 'two', title: '다음' }];
  const grouped = groupEvents(events, at.today);
  assert.equal(grouped.length,1);
  const detail = renderDetails(grouped[0],games,at);
  assert.deepEqual([...detail.matchAll(/data-calendar-share="([^"]+)"/g)].map(match=>match[1]),['eve','two']);
  assert.doesNotMatch(detail,/data-check-event|type="checkbox"|참여 완료|수령 완료/);
  assert.deepEqual(rewardSummary(events,{now:at.now}).limited.map(row=>row.id),['eve','two']);
  assert.equal(rewardSummary(events,{now:Date.parse(base.end)}).limited.length,0);
  const item = calendarEvents([base])[0];
  assert.match(renderDetails(item, games, at), /tools\/gacha\/index.html\?game=hsr&amp;event=eve#draw-rewards/);
  assert.doesNotMatch(renderDetails(item, games, at), /calendar-battle-link/);
  assert.doesNotMatch(renderDetails(item, games, windowFor(Date.parse(base.end))), /draw-rewards/);
  for (const invalid of [{ endEstimated: true }, { type: 'pass' }, { end: '2026-12-24' }]) {
    assert.ok(!calendarEvents([{ ...base, ...invalid }])[0].drawPreview);
  }
  assert.doesNotMatch(renderDetails({ ...item, type: 'endgame', endgameMode: '../bad' }, games, at), /href=/);
  assert.doesNotMatch(renderDetails({ ...item, type: 'endgame', game: 'zzz', battles: [{ href: 'https://example.org/' }] }, games, at), /href=/);
});
