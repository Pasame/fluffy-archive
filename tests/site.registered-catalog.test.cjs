const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { test } = require('node:test');
const { loadRegisteredCatalogs } = require('../site/registered-catalog.cjs');
const { games } = require('../site/build.cjs');
const { image, installFixture, makeCatalog, createTemporaryRoot, prepareCatalogFixture } = require('../qa/fixtures/catalog/fixture.cjs');

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
function tempRoot(t) {
  const { root, cleanup } = createTemporaryRoot();
  t.after(cleanup);
  return root;
}

test('원신·이환·명조·실팰은 분류별 원본과 대조한 아이콘을 카드와 필터에 함께 쓴다', () => {
  const manifest = require('../site/catalog-facet-assets.json');
  const hashes = new Set();
  for (const id of ['genshin', 'nte', 'wuwa', 'silverpalace']) {
    const { facets } = require(`../site/game-catalogs/${id}.json`);
    const { icons } = manifest.games[id];
    const page = fs.readFileSync(path.join(__dirname, '..', 'games', id, 'index.html'), 'utf8');
    for (const key of ['element', 'path']) {
      for (const { id: value, icon, label } of facets[key].values) {
        const asset = icons[value];
        assert.deepEqual([asset.facet, asset.name, asset.path], [key, label, icon]);
        assert.match(asset.source, /^https:\/\//);
        assert.match(asset.identitySource, /^https:\/\//);
        const actual = createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', icon))).digest('hex');
        assert.equal(actual, asset.sha256);
        assert.ok(!hashes.has(actual), `${id} ${label} 아이콘 중복`);
        hashes.add(actual);
        assert.ok(page.split(icon).length >= 3, `${id} ${label} 필터와 카드의 아이콘`);
      }
    }
  }
});

test('명조는 메인 에코 순서와 코스트 조합을 구분하고 모든 화음 이펙트를 실제로 충족한다', () => {
  const { characters } = require('../site/game-catalogs/wuwa.json');
  const echoes = new Map(require('../site/catalog-assets/wuwa.json').assets.filter(row => row.path.includes('/echoes/')).map(item => [item.path, item]));
  const totals = new Map();
  for (const person of characters.filter(c => c.releaseStatus !== 'upcoming')) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'games/wuwa/characters', person.id, 'index.html'), 'utf8');
    const choices = new Set();
    for (const build of person.builds) {
      const key = `${person.id}/${build.id}`;
      const slots = build.slots;
      assert.equal(slots.length, 5, key);
      assert.equal(new Set(slots.map(s => s.name)).size, 5, key);
      const wanted = build.name.split(' + ').flatMap(text => {
        const [, name, count] = text.match(/^(.+) (\d)세트$/);
        return Array(Number(count)).fill(name);
      });
      const selected = slots.map(slot => {
        const asset = echoes.get(slot.image);
        assert.equal(asset.name, slot.name, key);
        assert.equal(asset.cost, slot.cost, key);
        assert.ok([1, 3, 4].includes(asset.cost), key);
        const harmony = slot.harmony || wanted[0];
        assert.ok(asset.harmonies.includes(harmony), key + ' ' + harmony);
        return harmony;
      });
      assert.deepEqual(selected.sort(), wanted.sort(), key);
      const pattern = slots.map(s => s.cost).sort((a, b) => b - a).join('');
      totals.set(pattern, (totals.get(pattern) || 0) + 1);
      const panel = html.split(`id="build-equipment-${build.id}"`)[1].split('</ul>')[0];
      assert.ok(panel.includes(`data-echo-pattern="${pattern}"`), key);
      assert.ok(panel.includes(`메인 · ${slots[0].cost}코`), key);
      assert.deepEqual([...panel.matchAll(/src="[^"]*\/echoes\/(\d+\.webp)"/g)].map(m => m[1]), slots.map(s => path.basename(s.image)), key);
      if (person.builds.length > 1) {
        assert.ok(build.usage && !choices.has(pattern + build.usage), key);
        choices.add(pattern + build.usage);
        assert.ok(html.includes(`data-build-choice="${build.id}"`) && html.includes(build.usage), key);
        if (!build.targetStats?.length) assert.ok(build.targetStatsNote && html.includes(build.targetStatsNote), key);
      }
    }
  }
  assert.deepEqual([...totals.keys()].sort(), ['33111', '43311', '44111']);
  for (const id of ['lily', 'suisui']) {
    const builds = characters.find(row => row.id === id).builds;
    assert.deepEqual(builds[0].slots.map(s => s.cost), [3, 4, 3, 1, 1]);
    assert.ok(builds.some(b => b.slots.map(s => s.cost).join('') === '33111'));
  }
});

test('출시 캐릭터별 초상·장비·스킬 원본과 해시가 일치하고 모든 기본 편성을 열 수 있다', () => {
  for (const game of ['genshin', 'wuwa', 'nte']) {
    const data = require(`../site/game-catalogs/${game}.json`);
    const manifest = require(`../site/catalog-assets/${game}.json`);
    assert.equal(manifest.game, game);
    const files = new Set(), hashes = new Set();
    for (const asset of manifest.assets) {
      assert.ok(asset.path.startsWith(`site/assets/${game}/`) && !files.has(asset.path), asset.path);
      assert.equal(new URL(asset.source).protocol, 'https:');
      const digest = createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', asset.path))).digest('hex');
      assert.equal(asset.sha256, digest, asset.path);
      assert.ok(!hashes.has(digest), `중복 파일은 같은 경로로 참조합니다. ${asset.path}`);
      files.add(asset.path);
      hashes.add(digest);
    }
    const released = data.characters.filter(p => p.releaseStatus !== 'upcoming');
    const images = new Set();
    const members = new Set(data.teams.flatMap(team => team.members.map(member => member.id)));
    for (const person of released) {
      const key = `${game} / ${person.name}`;
      assert.ok(person.weapons.length && person.builds.length && person.skills.skills.length, key);
      assert.ok(members.has(person.id), key);
      images.add(person.portrait);
      for (const option of person.weapons) images.add(option.image);
      for (const build of person.builds) {
        assert.equal(build.slots.length, data.slots.length, key);
        for (const slot of build.slots) images.add(slot.image);
        if (game === 'wuwa') {
          assert.ok(build.slots.reduce((n, item) => n + item.cost, 0) <= 12, key);
          assert.equal(new Set(build.slots.map(slot => slot.image)).size, build.slots.length, key);
        }
      }
      const html = fs.readFileSync(path.join(__dirname, '..', 'games', game, 'characters', person.id, 'index.html'), 'utf8');
      assert.doesNotMatch(html, /\bundefined\b|\bNaN\b|준종결/);
      assert.ok(html.includes(`data-registered-member="${person.id}" data-formation-current`), key);
      assert.equal(html.includes('id="targets"'), person.builds.some(b => b.targetStats?.length), key);
      for (const [, id] of html.matchAll(/aria-controls="([^"]+)"/g)) {
        for (const part of id.split(/\s+/)) assert.ok(html.includes(`id="${part}"`), `${key} / ${part}`);
      }
    }
    for (const icon of Object.values(data.icons)) images.add(icon.path);
    assert.deepEqual(files, images, game);
  }
});

test('세트 수를 생략한 이름으로도 단일 세트와 혼합 세트의 해당 세팅에 도착한다', () => {
  const catalogs = loadRegisteredCatalogs(path.resolve(__dirname, '..'), games);
  for (const game of ['genshin', 'wuwa']) {
    const entries = catalogs.get(game).entries;
    for (const person of require(`../site/game-catalogs/${game}.json`).characters) {
      const entry = entries.find(item => item.id === `${game}-character-${person.id}`);
      for (const build of person.builds || []) {
        for (const part of build.name.split(' + ')) {
          const name = part.replace(/ \d세트$/, '');
          assert.ok(entry.equipmentLinks.some(([key, target]) => key === name &&
            target === `?build=${build.id}#equipment`), `${person.name} / ${name}`);
        }
        const page = fs.readFileSync(path.join(__dirname, '..', 'games', game, 'characters', person.id, 'index.html'), 'utf8');
        for (const row of build.targetStats) {
          for (const condition of Object.values(row.inlineConditions || {})) {
            assert.ok(page.includes(`<small class="stat-value-context">${condition}</small>`));
          }
        }
      }
    }
  }
});

test('등록 파일이 없으면 기존 허브와 섞지 않고 빈 Map을 반환한다', t => {
  const root = tempRoot(t);
  assert.deepEqual(loadRegisteredCatalogs(root, games), new Map());
});

test('날짜와 분류가 미공개인 공식 캐릭터를 예고 카드·검색·상세에만 노출한다', t => {
  const root = tempRoot(t);
  const data = makeCatalog();
  const preview = { id: 'official-preview', name: '공식 예고', portrait: image, summary: '공식 등장 예고',
    releaseStatus: 'upcoming', sources: [{ label: '공식 소개', url: 'https://catalog-fixture.example/announcement' }] };
  delete data.teamSize;
  data.characters = [preview];
  data.teams = [];
  data.slots = [];
  for (const facet of Object.values(data.facets)) facet.values = [];
  installFixture(root, data);
  const catalog = loadRegisteredCatalogs(root, games).get('wuwa');
  const hub = catalog.hub({ prefix: '', escape, guideCards: [] });
  const html = catalog.profiles[0].render({ prefix: '', escape });
  assert.match(hub, /data-upcoming>/);
  assert.match(hub, /class="character-release">미출시</);
  assert.doesNotMatch(hub, /data-character-filter-row=|class="character-rank"/);
  assert.ok(catalog.entries[0].tags.includes('미출시'));
  assert.match(html, /출시일 미정/);
  assert.match(html, /catalog-fixture\.example\/announcement/);
  assert.doesNotMatch(html, /<time |id="parties"|>null<|>undefined</);
  preview.released = '2027-02-30';
  installFixture(root, data);
  assert.throws(() => loadRegisteredCatalogs(root, games), /YYYY-MM-DD/);
});

test('같은 날의 한정 정렬은 다음 실제 출시일까지 유지하고 장비 중복 등록은 거부한다', t => {
  const root = tempRoot(t);
  const data = makeCatalog();
  const [lead, limited, newcomer] = data.characters;
  limited.released = lead.released;
  limited.limited = true;
  newcomer.released = '2030-01-01';
  const read = () => {
    installFixture(root, data);
    return loadRegisteredCatalogs(root, games).get('wuwa').hub({ prefix: '', escape, guideCards: [] });
  };
  const ids = html => [...html.matchAll(/data-registered-character="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids(read()), [newcomer.id, limited.id, lead.id]);
  newcomer.released = '2020-01-01';
  assert.deepEqual(ids(read()), [limited.id, lead.id, newcomer.id]);
  const weapon = lead.weapons[0];
  data.unassignedWeapons = [{ ...weapon, path: lead.path, effect: weapon.reason }];
  assert.throws(read, /추천이 있는 무기/);
});

test('가상 등록 3인에 게임별 분류·검색 항목과 동일 6섹션의 상세를 만든다', t => {
  const root = tempRoot(t);
  installFixture(root);
  const catalogs = loadRegisteredCatalogs(root, games);
  assert.deepEqual([...catalogs.keys()], ['wuwa']);
  const catalog = catalogs.get('wuwa');
  assert.equal(catalog.profiles.length, 3);
  const [entry] = catalog.entries;
  assert.equal(entry.id, 'wuwa-character-test-needle');
  assert.equal(entry.game, 'wuwa');
  assert.equal(entry.kind, 'character');
  assert.equal(entry.title, '나침 반주');
  assert.equal(entry.portrait, image);
  assert.ok(entry.tags.includes('가상 직검'));
  assert.ok(entry.equipmentNames.includes('등록 시험 직검'));
  assert.deepEqual(entry.searchAliases, ['침반', 'Needle Cue']);
  assert.equal(entry.href, 'games/wuwa/characters/test-needle/index.html');
  assert.equal(catalog.profiles[0].path, entry.href);

  const hub = catalog.hub({ prefix: '../../', escape, guideCards: ['<a id="existing-guide">기존 입문 글</a>'] });
  assert.match(hub, /data-game-catalog data-default-kind="character"/);
  assert.match(hub, /data-view="character" aria-controls="catalog-character"/);
  assert.match(hub, /id="catalog-character" data-view-panel="character"/);
  assert.match(hub, /공명 속성[\s\S]+무기 종류[\s\S]+희귀도/);
  assert.match(hub, /data-view="guide"[\s\S]+id="catalog-guide"[^>]*><a id="existing-guide"/);
  assert.match(hub, /data-character-query[\s\S]+data-character-sort/);
  assert.match(hub, /data-search="나침 반주\|침반\|Needle Cue"[^>]+data-element="fixture-light" data-path="fixture-sword" data-rarity="five"/);
  assert.deepEqual([...hub.matchAll(/data-registered-character="(test-[^"]+)"/g)].map(match => match[1]),
    ['test-needle', 'test-echo', 'test-rest']);

  const render = catalog.profiles[0].render({ prefix: '../../../../', escape });
  const nav = render.match(/<nav class="profile-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/href="#([^"]+)"/g)].map(match => match[1]),
    ['targets', 'weapons', 'equipment', 'operations', 'upgrades', 'parties']);
  assert.match(render, /data-catalog-return href="\.\.\/\.\.\/\.\.\/\.\.\/games\/wuwa\/index\.html\?view=character"/);
  assert.match(render, /data-choice-param="weapon"[\s\S]+data-choice-id="fixture-common"/);
  assert.match(render, /data-build-choice="rotation" aria-controls="build-equipment-rotation build-target-rotation"/);
  assert.equal([...render.matchAll(/id="build-equipment-(?:damage|rotation)" data-build-panel/g)].length, 2);
  assert.equal([...render.matchAll(/data-registered-slot="[^"]+"/g)].length, 10);
  assert.match(render, /COST 합계 12/);
  assert.match(render, /build-damage-stat-1-final[^>]*><span class="stat-annotated">240%[\s\S]*?자체 계산/);
  assert.doesNotMatch(render, /준종결|nearFinal/);
  assert.match(render, /build-target-rotation[\s\S]+130%/);
  assert.match(render, /가상 전투 진입 전/);
  assert.match(render, /class="skill-flow"[\s\S]+변주 스킬로 진입[\s\S]+반주 스킬로 교대/);
  assert.match(render, /class="skill-priority"/);
  assert.match(render, /공명 체인[\s\S]+시험 체인/);
  assert.match(render, /data-choice-param="formation"[\s\S]+data-choice-id="fixture-phase"/);
  assert.match(render, /data-formation-scope="scenario"[\s\S]+가상 시험 장면에서만/);
  const fixed = [...render.matchAll(/data-registered-member="test-needle" data-formation-current>([^\n]*?)<\/li>/g)];
  assert.equal(fixed.length, 2);
  assert.ok(fixed.every(match => !match[1].includes('href=')));
  assert.match(render, /games\/wuwa\/characters\/test-echo\/index\.html\?formation=fixture-trio" data-party-member="fixture-trio:2:test-echo"/);
  assert.match(render, /games\/wuwa\/characters\/test-rest\/index\.html\?formation=fixture-phase" data-party-member="fixture-phase:1:test-rest"/);
  assert.equal([...render.matchAll(/--registered-team-size:3/g)].length, 2);
  assert.match(render, /https:\/\/catalog-fixture\.example\/stats-damage/);
  assert.doesNotMatch(render, /https:\/\/catalog-fixture\.example\/(?:weapon|equipment)/);
  const statsPanel = render.match(/<section class="visual-section" id="targets">([\s\S]+?)<\/section>/)[1];
  assert.doesNotMatch(statsPanel, /피해 목표 근거|profile-reference-links/);
  assert.match(render.split('id="profile-source-list"')[1], /피해 목표 근거/);
  assert.doesNotMatch(render.match(/<section class="visual-section" id="equipment">([\s\S]+?)<\/section>/)[1], /피해 목표 근거/);
});

test('조건 한 개로 권장·종결을 채우지 않고 여러 스탯에 같은 조건이 붙으면 단계 제목에 한 번 표시한다', t => {
  const root = tempRoot(t);
  const data = makeCatalog();
  const [first, second] = data.characters[0].builds;
  const sources = first.targetStats[0].sources;
  first.targetStats = [{ name: '발동점', breakpoint: { value: '50%', note: '발동 조건만 확인' }, sources }];
  second.targetStats = ['체력', '방어'].map(name => ({
    name, final: '100+', notes: { final: '비전투 상태' }, sources,
  }));
  installFixture(root, data);
  const html = loadRegisteredCatalogs(root, games).get('wuwa').profiles[0].render({ prefix: '../../../../', escape });
  const trigger = html.split('id="build-target-damage"')[1].split('</table>')[0];
  assert.match(trigger, /class="stat-trigger"[\s\S]*?50%/);
  assert.doesNotMatch(trigger, /data-tier=/);
  const targets = html.split('id="build-target-rotation"')[1].split('</table>')[0];
  assert.match(targets.split('</thead>')[0], /종결 공통 각주 1[\s\S]*비전투 상태/);
  assert.equal((targets.match(/비전투 상태/g) || []).length, 1);
  assert.doesNotMatch(targets, /class="stat-unlisted"|data-tier="권장"/);
  assert.equal((targets.match(/data-tier="종결"/g) || []).length, 2);
});

test('세팅만 확인된 캐릭터는 빈 목표 표나 잘못 연결된 장비 탭을 표시하지 않는다', t => {
  const root = tempRoot(t);
  const data = makeCatalog();
  const lead = data.characters[0];
  for (const build of lead.builds) delete build.targetStats;
  data.labels.weaponName = '아크';
  data.labels.weapons = '추천 아크';
  delete lead.skills;
  delete lead.upgrades;
  data.teams = [];
  installFixture(root, data);
  const html = loadRegisteredCatalogs(root, games).get('wuwa').profiles[0].render({ prefix: '', escape });
  assert.doesNotMatch(html, /id="targets"|href="#targets"|build-target-|profile-guide-empty|공용 무기/);
  assert.match(html, /aria-controls="build-equipment-damage"/);
  assert.match(html, /aria-label="추천 아크">아크<\/a>/);
  assert.match(html, /나침 반주 아크/);
  assert.match(html, /aria-label="5성">★★★★★/);
  assert.match(html, /aria-label="4성">★★★★/);
  assert.doesNotMatch(html, /data-choice-panel hidden/);
});

test('게임 규칙이 바뀌면 고정 3인·5부위를 사용하지 않고 등록된 인원과 장비 슬롯을 따른다', t => {
  const root = tempRoot(t);
  const data = makeCatalog();
  data.teamSize = 2;
  data.slots = data.slots.slice(0, 4);
  for (const build of data.characters[0].builds) build.slots.pop();
  data.teams = data.teams.slice(0, 1);
  data.teams[0].members.pop();
  installFixture(root, data);
  const result = loadRegisteredCatalogs(root, games).get('wuwa');
  const first = result.profiles[0].render({ prefix: '', escape });
  assert.equal([...first.matchAll(/data-registered-slot="[^"]+"/g)].length, 8);
  assert.match(first, /--registered-team-size:2/);
  assert.equal([...first.matchAll(/data-registered-member="[^"]+"/g)].length, 2);
  const solo = result.profiles[2].render({ prefix: '', escape });
  assert.doesNotMatch(solo, /id="parties"|href="#parties"|profile-guide-empty|class="profile-nav"/);
  assert.match(solo, /id="profile-sources"/);
});

for (const [title, change, expected] of [
  ['출시 캐릭터의 편성 인원 누락', data => { delete data.teamSize; data.teams = []; }, /정수 편성 인원/],
  ['게임 ID 불일치', data => { data.game = 'nte'; }, /게임 ID/],
  ['캐릭터 ID 중복', data => data.characters.push(data.characters[0]), /중복 값 test-needle/],
  ['경로가 아닌 ID', data => { data.characters[0].id = '../test'; }, /소문자 ID/],
  ['잘못된 필터', data => { data.characters[0].path = 'unpublished'; }, /등록되지 않은 path/],
  ['잘못된 날짜', data => { data.characters[0].released = '2025-02-30'; }, /YYYY-MM-DD/],
  ['누락 이미지', data => { data.characters[0].portrait = 'site/assets/no-test-image.png'; }, /이미지를 찾을 수 없습니다/],
  ['외부 이미지', data => { data.characters[0].portrait = 'https://catalog-fixture.example/mark.svg'; }, /로컬 이미지/],
  ['알 수 없는 무기 주인', data => { data.characters[0].weapons[0].ownerId = 'not-in-roster'; }, /무기 소유자/],
  ['중복 장비 부위', data => { data.characters[0].builds[0].slots[1].id = 'main'; }, /중복 값 main/],
  ['사용하지 않는 중간 단계', data => { data.characters[0].builds[0].targetStats[0].nearFinal = '200%'; }, /권장·종결/],
  ['목표 수치 없는 단계', data => { data.characters[0].builds[1].targetStats[0].notes = { final: '근거 없음' }; }, /목표 수치가 없는 단계/],
  ['첨부되지 않은 스킬 이미지', data => { data.characters[0].skills.skills[0].icon = 'not-an-icon'; }, /등록되지 않은 스킬 이미지/],
  ['잘못된 팀 인원', data => data.teams[0].members.pop(), /지정한 3인/],
  ['팀에서 같은 멤버 두 번', data => { data.teams[0].members[1].id = 'test-needle'; }, /중복 값 test-needle/],
  ['출시 전을 추천에 넣기', data => Object.assign(data.characters[2], { releaseStatus: 'upcoming', releaseVersion: '시험' }), /출시 명단에 없는 편성 멤버/],
  ['미등록 동료', data => { data.teams[0].members[2].id = 'mock-not-registered'; }, /출시 명단에 없는 편성 멤버/],
  ['같은 범위에 같은 조합 두 번', data => data.teams.push({ ...data.teams[0], id: 'duplicated-trio' }), /중복 값/],
  ['안전하지 않은 자료 링크', data => { data.teams[0].sources[0].url = 'javascript:alert(1)'; }, /HTTPS/],
  ['목표 스탯 직접 출처 누락', data => { delete data.characters[0].builds[0].targetStats[0].sources; }, /targetStats|\.sources/],
]) {
  test(`잘못된 등록 거부 · ${title}`, t => {
    const root = tempRoot(t);
    const data = makeCatalog();
    change(data);
    installFixture(root, data);
    assert.throws(() => loadRegisteredCatalogs(root, games), expected);
  });
}

test('격리된 실제 빌드에서 가상 허브·상세·검색·사이트맵을 만들고 기존 자료를 유지한다', t => {
  const { root, cleanup } = prepareCatalogFixture();
  t.after(cleanup);
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');
  const hub = read('games/wuwa/index.html');
  const detail = read('games/wuwa/characters/test-needle/index.html');
  const search = require('./helpers/search-page.cjs').searchPage(root);
  const sitemap = read('sitemap.xml');
  assert.match(hub, /data-catalog-game="wuwa"/);
  assert.match(hub, /id="catalog-character"[\s\S]+test-needle\/index\.html/);
  assert.match(hub, /id="catalog-guide"/);
  assert.match(detail, /<h1>나침 반주<\/h1>/);
  assert.match(detail, /data-catalog-game="wuwa"/);
  assert.match(detail, /https:\/\/pasame\.github\.io\/fluffy-archive\/games\/wuwa\/characters\/test-needle\/index\.html/);
  const resultCard = search.match(/<a[^>]+href="[^"]*games\/wuwa\/characters\/test-needle\/index\.html"[^>]*>/)?.[0];
  assert.ok(resultCard, '통합 검색의 가상 캐릭터 링크');
  assert.match(resultCard, /data-entry data-game="wuwa" data-kind="character" data-search-name="나침 반주" data-search-aliases="침반\|Needle Cue"/);
  const searchWords = new Set(resultCard.match(/data-search="([^"]+)"/)[1].split(/\s+/));
  assert.ok(['등록', '시험', '직검'].every(word => searchWords.has(word)), resultCard);
  for (const id of ['test-needle', 'test-echo', 'test-rest']) {
    assert.ok(sitemap.includes(`/fluffy-archive/games/wuwa/characters/${id}/index.html`), id);
  }
  assert.match(read('games/hsr/index.html'), /data-catalog-game="hsr"/);
  assert.match(read('games/zzz/index.html'), /data-catalog-game="zzz"/);
});
