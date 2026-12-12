const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { test } = require('node:test');
const { loadRegisteredCatalogs } = require('./site/registered-catalog.cjs');
const { games } = require('./site/build.cjs');
const { image, installFixture, makeCatalog, createTemporaryRoot, prepareCatalogFixture } = require('./qa/fixtures/catalog/fixture.cjs');

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
function tempRoot(t) {
  const { root, cleanup } = createTemporaryRoot();
  t.after(cleanup);
  return root;
}

test('원신·이환·명조는 분류별 원본과 대조한 아이콘을 카드와 필터에 함께 쓴다', () => {
  const manifest = require('./site/catalog-facet-assets.json');
  const hashes = new Set();
  for (const id of ['genshin', 'nte', 'wuwa']) {
    const { facets } = require(`./site/game-catalogs/${id}.json`);
    const { icons } = manifest.games[id];
    const page = fs.readFileSync(path.join(__dirname, 'games', id, 'index.html'), 'utf8');
    for (const key of ['element', 'path']) {
      for (const { id: value, icon, label } of facets[key].values) {
        const asset = icons[value];
        assert.deepEqual([asset.facet, asset.name, asset.path], [key, label, icon]);
        assert.match(asset.source, /^https:\/\//);
        assert.match(asset.identitySource, /^https:\/\//);
        const actual = createHash('sha256').update(fs.readFileSync(path.join(__dirname, icon))).digest('hex');
        assert.equal(actual, asset.sha256);
        assert.ok(!hashes.has(actual), `${id} ${label} 아이콘 중복`);
        hashes.add(actual);
        assert.ok(page.split(icon).length >= 3, `${id} ${label} 필터와 카드의 아이콘`);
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
  data.characters = [preview];
  data.teams = [];
  data.slots = [];
  for (const facet of Object.values(data.facets)) facet.values = [];
  installFixture(root, data);
  const catalog = loadRegisteredCatalogs(root, games).get('wuwa');
  const hub = catalog.hub({ prefix: '', escape, guideCards: [] });
  const html = catalog.profiles[0].render({ prefix: '', escape });
  assert.match(hub, /data-upcoming>/);
  assert.match(hub, />출시 예정</);
  assert.doesNotMatch(hub, /data-character-filter-row=|class="character-rank"/);
  assert.ok(catalog.entries[0].tags.includes('미출시'));
  assert.match(html, /출시일 미정/);
  assert.match(html, /catalog-fixture\.example\/announcement/);
  assert.doesNotMatch(html, /<time |id="parties"|>null<|>undefined</);
  preview.released = '2027-02-30';
  installFixture(root, data);
  assert.throws(() => loadRegisteredCatalogs(root, games), /YYYY-MM-DD/);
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
    ['weapons', 'equipment', 'targets', 'operations', 'upgrades', 'parties']);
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
  assert.match(render, /games\/wuwa\/characters\/test-echo\/index\.html" data-party-member="fixture-trio:2:test-echo"/);
  assert.match(render, /games\/wuwa\/characters\/test-rest\/index\.html" data-party-member="fixture-phase:1:test-rest"/);
  assert.equal([...render.matchAll(/--registered-team-size:3/g)].length, 2);
  assert.match(render, /https:\/\/catalog-fixture\.example\/stats-damage/);
  assert.doesNotMatch(render, /https:\/\/catalog-fixture\.example\/(?:weapon|equipment)/);
  const statsPanel = render.match(/<section class="visual-section" id="targets">([\s\S]+?)<\/section>/)[1];
  assert.doesNotMatch(statsPanel, /피해 목표 근거|profile-reference-links/);
  assert.match(render.split('id="profile-source-list"')[1], /피해 목표 근거/);
  assert.doesNotMatch(render.match(/<section class="visual-section" id="equipment">([\s\S]+?)<\/section>/)[1], /피해 목표 근거/);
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
  assert.match(result.profiles[2].render({ prefix: '', escape }), /id="parties"><h2>추천 편성<\/h2><p class="profile-guide-empty">/);
});

for (const [title, change, expected] of [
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
  const search = read('search/index.html');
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
