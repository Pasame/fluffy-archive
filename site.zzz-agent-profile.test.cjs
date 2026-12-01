const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const roster = require('./site/zzz-agents.json');
const docs = require('./site/content.json');
const { loadAgentProfiles, agentProfilePage, agentProfilePath } = require('./site/zzz-agent-profile.cjs');

const agent = roster.agents.find(agent => agent.id === '1011');
const source = { label: '테스트 출처', url: 'https://example.com/build' };
const picture = 'site/assets/calendar/pickups/zzz-chief-sidekick.webp';
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function fixture() {
  const option = (id, name, reason) => ({ id, name, reason, sources: [source] });
  return { profiles: [{
    agentId: agent.id,
    summary: '확인한 육성 설명',
    sources: [source],
    weaponOptions: [
      { ...option('fixture-a', '테스트 엔진 A', '첫 선택 이유'), image: picture },
      option('fixture-b', '테스트 엔진 B', '다른 선택 이유'),
      { id: 'unverified', name: '미확인 엔진', reason: '출처 없음' },
      { ...option('withheld', '비공개 엔진', '검증 보류'), verified: false },
    ],
    discBuilds: [
      { ...option('speed', '세팅 A', '세팅 A의 이유'), slots: [{ slot: 4, name: 'A 디스크', image: picture, mainStat: '옵션 A', substats: ['부 옵션 A'] }] },
      { ...option('damage', '세팅 B', '세팅 B의 이유'), slots: [{ slot: 4, name: 'B 디스크', mainStat: '옵션 B', substats: ['부 옵션 B'] }] },
    ],
    cinema: [{ level: 2, name: '시네마 이름', effect: '효과 설명', recommended: true, reason: '추천 이유', sources: [source] }],
  }] };
}

function render(profile, catalogAssets) {
  return agentProfilePage({
    agent, profile, docs, hrefFor: doc => `guides/${doc.id}/index.html`,
    prefix: '../../../../', escape, scriptVersion: 'fixture', catalogAssets,
    teamHtml: '<a href="../../../../games/zzz/bosses/index.html#kusarikku">쿠사리쿠</a>',
  });
}

test('원본이 없어도 출시 프로필과 실제 입문 가이드, 편성 링크를 정적으로 표시한다', () => {
  const root = path.join(os.tmpdir(), randomUUID());
  const profiles = loadAgentProfiles({ root, roster, docs });
  const html = render(profiles.get(agent.id));
  assert.deepEqual([...profiles.keys()].sort(), ['1011', '1031', '1081']);
  assert.equal(agentProfilePath(agent.id), 'games/zzz/agents/1011/index.html');
  assert.throws(() => agentProfilePath('../1011'));
  assert.match(html, /<h1>엔비 데마라<\/h1>/);
  assert.match(html, /class="zzz-meta-label">A급<\/span>/);
  assert.match(html, /class="sr-only">속성 <\/span>전기<\/span>/);
  assert.match(html, /class="sr-only">특성 <\/span>격파<\/span>/);
  assert.match(html, /<time datetime="2024-07-04"/);
  assert.match(html, /data-zzz-catalog-return/);
  assert.match(html, /엔비의 격파 W-엔진과 6번 디스크/);
  assert.match(html, /guides\/zzz-first-squad\/index\.html/);
  assert.match(html, /#kusarikku/);
  assert.doesNotMatch(html, /data-profile-option=/);
});

test('사진이 있는 상세 메타 정보는 아이콘 옆에 텍스트를 쓰고 목록 모양은 기본값으로 유지한다', () => {
  const { agentMetaIcons } = require('./site/zzz-catalog-icons.cjs');
  const catalogAssets = { ranks: { A: picture }, elements: { 전기: picture }, specialties: { 격파: picture } };
  const html = render(undefined, catalogAssets);
  assert.equal((html.match(/data-zzz-icon-value=/g) || []).length, 3);
  assert.equal((html.match(/class="zzz-meta-label"/g) || []).length, 3);
  assert.match(html, /aria-hidden="true"><span class="zzz-icon zzz-icon--ranks"/);
  const tile = agentMetaIcons(agent, { catalogAssets, escape });
  assert.equal((tile.match(/data-zzz-icon-value=/g) || []).length, 3);
  assert.doesNotMatch(tile, /zzz-meta-entry|zzz-meta-label/);
});

test('출처가 붙은 자료에서 선택별 이유·1~6번·옵션·시네마를 보여 준다', () => {
  const profile = loadAgentProfiles({ roster, docs, data: fixture() }).get(agent.id);
  const html = render(profile);
  for (const key of ['setup', 'w-engines', 'drive-discs', 'mindscape', 'recommended-teams']) {
    assert.ok(html.includes(`href="#${key}"`) && html.includes(`id="${key}"`));
  }
  assert.deepEqual(profile.weaponOptions.map(option => option.id), ['fixture-a', 'fixture-b']);
  assert.match(html, /data-profile-option="fixture-b"/);
  assert.match(html, /다른 선택 이유/);
  assert.match(html, /zzz-chief-sidekick\.webp/);
  assert.match(html, /data-profile-panel="speed"[\s\S]*옵션 A[\s\S]*부 옵션 A/);
  assert.match(html, /data-profile-panel="damage"[\s\S]*옵션 B[\s\S]*부 옵션 B/);
  for (let i = 1; i <= 6; i++) assert.equal(html.split(`data-disc-slot="${i}"`).length, 3);
  assert.match(html, /추천 M2<\/strong> · 효과 설명<small class="zzz-profile-condition zzz-profile-cinema-reason">추천 이유<\/small><\/li><\/ul>[\s\S]*<details class="zzz-profile-cinema">/);
  assert.match(html, /M1–M6 효과 보기/);
  assert.doesNotMatch(html, /미확인 엔진|비공개 엔진/);
});

test('도감 ID, 디스크 슬롯 중복 및 확인할 수 없는 이미지 경로를 거부한다', () => {
  let data = fixture();
  data.profiles[0].agentId = 1011;
  assert.throws(() => loadAgentProfiles({ roster, data }), /도감에 없는 에이전트/);
  data = fixture();
  const slots = data.profiles[0].discBuilds[0].slots;
  slots.push({ ...slots[0] });
  assert.throws(() => loadAgentProfiles({ roster, data }), /중복 디스크 번호/);
  data = fixture();
  data.profiles[0].weaponOptions[0].image = 'site/assets/zzz/unknown.webp';
  assert.throws(() => loadAgentProfiles({ roster, data }), /존재하는 로컬 이미지/);
});

test('분류·보스 썸네일은 Pages와 동일한 대소문자의 실제 로컬 파일을 사용한다', () => {
  const { loadCatalogAssets } = require('./site/zzz-catalog-icons.cjs');
  const temp = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, 'fluffy-catalog-image-'));
  try {
    const relative = 'site/assets/zzz/RankA.webp';
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.copyFileSync(path.join(__dirname, picture), path.join(root, relative));
    const file = path.join(root, 'site/zzz-catalog-assets.json');
    const write = value => fs.writeFileSync(file, JSON.stringify({ ranks: { A: value } }));
    write({ path: relative });
    assert.equal(loadCatalogAssets(root).ranks.A.path, relative);
    for (const invalid of [relative.toLowerCase(), 'site/assets/zzz/missing.webp', '../RankA.webp']) {
      write(invalid);
      assert.throws(() => loadCatalogAssets(root), /이미지 파일/);
    }
  } finally {
    assert.equal(path.dirname(root), temp);
    assert.ok(path.basename(root).startsWith('fluffy-catalog-image-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('장비 선택은 두 그룹을 독립 복원하고 공유 주소의 다른 상태와 앵커를 보존한다', () => {
  const group = (name, ids) => {
    const controls = { hidden: true };
    const options = ids.map(id => ({
      dataset: { profileOption: id },
      setAttribute(name, value) { this[name] = value; },
      addEventListener(name, handler) { this[name] = handler; },
    }));
    const panels = ids.map(id => ({ dataset: { profilePanel: id }, hidden: false }));
    const section = {
      dataset: { profileChoice: name },
      querySelector: () => controls,
      querySelectorAll: selector => selector === '[data-profile-option]' ? options : panels,
    };
    return { controls, options, panels, section };
  };
  const weapons = group('w-engine', ['a', 'b']);
  const discs = group('disc', ['standard', 'alternate']);
  const stats = ['standard', 'alternate'].map(id => ({ dataset: { profileStatPanel: id }, hidden: false }));
  const window = {
    location: new URL('https://example.com/games/zzz/agents/1011/?w-engine=b&disc=unknown&return=1#drive-discs'),
    history: {
      state: { scroll: 8 },
      replaceState(state, _, url) { assert.equal(state.scroll, 8); window.location = url; },
    },
    addEventListener(name, handler) { this[name] = handler; },
  };
  const document = { querySelectorAll: selector => selector === '[data-profile-stat-panel]' ? stats : [weapons.section, discs.section] };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'site/zzz-agent-profile.js'), 'utf8'),
    { document, window, URL, URLSearchParams });
  assert.deepEqual(weapons.panels.map(panel => panel.hidden), [true, false]);
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [false, true]);
  assert.deepEqual(stats.map(panel => panel.hidden), [false, true]);
  discs.options[1].click();
  assert.equal(discs.controls.hidden, false);
  assert.equal(discs.options[1]['aria-pressed'], 'true');
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [true, false]);
  assert.deepEqual(stats.map(panel => panel.hidden), [true, false]);
  assert.equal(window.location.searchParams.get('w-engine'), 'b');
  assert.equal(window.location.searchParams.get('disc'), 'alternate');
  assert.equal(window.location.searchParams.get('return'), '1');
  assert.equal(window.location.hash, '#drive-discs');
  window.location.searchParams.set('w-engine', 'a');
  window.popstate();
  assert.deepEqual(weapons.panels.map(panel => panel.hidden), [false, true]);
});

const realRoot = path.resolve(process.env.ZZZ_PROFILE_DATA_ROOT || __dirname);
const realProfileFile = path.join(realRoot, 'site/zzz-agent-profiles.json');
test('Cloud 원본의 모든 출시 ID·엔진·디스크·형상과 해당 이미지 경로를 보존한다', { skip: !fs.existsSync(realProfileFile) }, () => {
  const raw = JSON.parse(fs.readFileSync(realProfileFile, 'utf8'));
  const manifests = JSON.parse(fs.readFileSync(path.join(realRoot, 'site/zzz-catalog-assets.json'), 'utf8'));
  const profiles = loadAgentProfiles({ root: realRoot, roster, docs, catalogAssets: manifests });
  assert.deepEqual([...profiles.keys()].sort(), roster.agents.map(agent => agent.id).sort());
  for (const record of raw.profiles) {
    const profile = profiles.get(record.agentId);
    assert.equal(profile.role, record.role);
    assert.deepEqual(profile.skills, record.skills);
    assert.deepEqual(profile.weaponOptions.map(({ id, kind, image }) => [id, kind, image]),
      record.weaponOptions.map(({ id, kind, image }) => [id, kind, image]));
    for (const build of profile.discBuilds) {
      const expected = record.discBuilds.find(item => item.id === build.id);
      assert.deepEqual(build.slots, expected.slots);
      assert.deepEqual(build.setItems.map(({ id, pieces, image }) => [id, pieces, image]),
        [[expected.fourPiece, 4, manifests.discs[expected.fourPiece].path], [expected.twoPiece, 2, manifests.discs[expected.twoPiece].path]]);
    }
    assert.equal(profile.discBuilds.length, record.discBuilds.length);
    assert.deepEqual(profile.stats.map(({ profileId, name }) => [profileId, name]), record.stats.map(({ profileId, name }) => [profileId, name]));
    assert.deepEqual(profile.cinema.map(({ name, level, effect, recommended }) => [name, level, effect, recommended]),
      record.cinema.map(({ name, level, effect, recommended }) => [name, level, effect, Boolean(recommended)]));
  }

  const pyrois = roster.agents.find(agent => agent.id === '1551');
  const html = agentProfilePage({ agent: pyrois, profile: profiles.get(pyrois.id), prefix: '../../../../', escape });
  assert.match(html, /M6 · 여명의 샛별<\/strong>\s*<p>미공개<\/p>/);
  const ben = roster.agents.find(agent => agent.name === '벤 비거');
  const benHtml = agentProfilePage({ agent: ben, profile: profiles.get(ben.id), prefix: '../../../../', escape });
  assert.match(benHtml, /data-profile-stat-panel="counter"[\s\S]*반격 피해 목표 스탯/);
});
