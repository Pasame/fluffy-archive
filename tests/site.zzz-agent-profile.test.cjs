const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const roster = require('../site/zzz-agents.json');
const docs = require('../site/content.json');
const { loadAgentProfiles, agentProfilePage, agentProfilePath } = require('../site/zzz-agent-profile.cjs');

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
    stats: [
      {
        profileId: 'speed', name: '스탯 A', recommended: '1–2', final: '4',
        annotations: { recommended: '추천 조건', final: '출처가 제시한 상한' }, sources: [source],
      },
      { profileId: 'damage', name: '스탯 B', final: '3–4', condition: '출처가 명시한 공통 조건', annotations: { final: '별도 최종 조건' }, sources: [source] },
      { name: '공통 스탯', recommended: '1', condition: '공통 스탯 조건', sources: [source] },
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
  assert.match(html, /class="character-rank-label">A급<\/span>/);
  assert.match(html, /class="sr-only">속성 <\/span><span>전기<\/span>/);
  assert.match(html, /class="sr-only">특성 <\/span><span>격파<\/span>/);
  assert.match(html, /<time datetime="2024-07-04"/);
  assert.match(html, /data-zzz-catalog-return/);
  assert.match(html, /엔비의 격파 W-엔진과 6번 디스크/);
  assert.match(html, /guides\/zzz-first-squad\/index\.html/);
  assert.match(html, /#kusarikku/);
  assert.doesNotMatch(html, /data-profile-option=/);
});

test('도감과 상세가 공통 등급·분류를 쓰고, 상세에서 등급 아이콘 옆에 라벨도 표시한다', () => {
  const { agentClassification } = require('../site/zzz-catalog-icons.cjs');
  const catalogAssets = { ranks: { A: picture }, elements: { 전기: picture }, specialties: { 격파: picture } };
  const html = render(undefined, catalogAssets);
  assert.equal((html.match(/data-zzz-icon-value=/g) || []).length, 3);
  assert.equal((html.match(/class="character-rank-label"/g) || []).length, 1);
  assert.equal((html.match(/class="character-facet-label"/g) || []).length, 2);
  assert.match(html, /<span class="character-classification"><span class="character-rank"><span class="zzz-icon zzz-icon--ranks" data-zzz-icon-value="A" aria-hidden="true">[\s\S]*?<span class="character-rank-label">A급<\/span><\/span><span class="character-traits">/);
  const tile = agentClassification(agent, { catalogAssets, escape });
  assert.equal((tile.match(/data-zzz-icon-value=/g) || []).length, 3);
  assert.match(tile, /class="character-rank"><span[^>]*aria-label="A급"/);
  assert.doesNotMatch(tile, /character-rank-label/);
});

test('에이전트 65명의 확인된 진영 로고가 각 상세의 소속 이름 왼쪽에 하나만 들어간다', () => {
  const { loadCatalogAssets } = require('../site/zzz-catalog-icons.cjs');
  const catalogAssets = loadCatalogAssets(path.resolve(__dirname, '..'));
  const rows = Object.values(catalogAssets.factions);
  assert.equal(new Set(rows.map(row => row.profileName)).size, 22);
  assert.equal(new Set(rows.map(row => row.path)).size, 23);
  const byAgent = new Map();
  const checkedArt = new Set();
  for (const row of rows) {
    const source = new URL(row.profileArtworkSource || row.source);
    const identity = new URL(row.profileIdentitySource);
    assert.equal(source.hostname, 'i.gachabase.net');
    assert.equal(identity.hostname, 'zzz.gachabase.net');
    assert.match(identity.pathname, new RegExp('^/agents/' + row.profileAgents[0] + '/[^/]+/release/3[.]4[.]0/?$'));
    assert.equal(identity.searchParams.get('lang'), 'ko');
    assert.ok(!checkedArt.has(source.href), row.profileName);
    checkedArt.add(source.href);
    const image = fs.readFileSync(path.join(__dirname, '..', row.path));
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    assert.equal(createHash('sha256').update(image).digest('hex'), row.sha256);
    for (const id of row.profileAgents) {
      assert.ok(!byAgent.has(id), id);
      byAgent.set(id, row);
    }
  }
  assert.equal(byAgent.size, 65);
  assert.deepEqual([...byAgent.keys()].sort(), roster.agents.map(member => member.id).sort());
  for (const member of roster.agents) {
    const row = byAgent.get(member.id);
    const html = agentProfilePage({ agent: member, prefix: '../../../../', escape, catalogAssets });
    const affiliation = html.match(/<dt>소속<\/dt><dd class="zzz-profile-affiliation">([^]*?)<\/dd>/)?.[1];
    assert.ok(affiliation?.startsWith(`<img class="zzz-profile-faction-mark" data-zzz-profile-faction="${row.id}" src="../../../../${row.path}" alt=""`), member.name);
    assert.ok(affiliation?.endsWith(`<span>${escape(member.faction)}</span>`), member.name);
    assert.ok(html.includes('<h1>' + escape(member.name) + '</h1>'), member.name);
    assert.equal((html.match(/data-zzz-profile-faction=/g) || []).length, 1, member.name);
  }
  for (const [id, paths] of [
    ['5', ['defense-force', 'silver-squad']],
    ['7', ['pubsec', 'pubsec-undercover', 'city-administration']],
    ['16', ['external-strategy', 'airspace-patrol', 'roskaelifer', 'flint-workshop']],
  ]) {
    assert.deepEqual(rows.filter(row => row.gameId === id).map(row => path.basename(row.path, '.webp')).sort(), paths.sort());
  }
  assert.deepEqual(byAgent.get('1261').profileAgents, ['1261']);
  assert.equal(byAgent.get('1261').profileName, byAgent.get('1241').profileName);
  const futureMark = faction => agentProfilePage({ agent: { ...agent, id: '9001', faction }, prefix: '../../../../', escape, catalogAssets });
  assert.match(futureMark('AOD'), /소속<\/dt><dd class="zzz-profile-affiliation"><img[^>]+factions-aod/);
  assert.match(futureMark('형사특수팀'), /data-zzz-profile-faction="factions-pubsec"/);
  assert.match(futureMark('치안국·형사특수팀'), /data-zzz-profile-faction="factions-pubsec"/);
  assert.doesNotMatch(futureMark('형사특수팀'), /factions-pubsec-undercover/);
  assert.match(futureMark('검증되지 않은 소속'), /<dt>소속<\/dt><dd>검증되지 않은 소속<\/dd>/);
  const noFaction = render(undefined, { factions: { [agent.faction]: picture } });
  assert.match(noFaction, /<h1>엔비 데마라<\/h1>/);
  assert.match(noFaction, /<dt>소속<\/dt><dd>교활한 토끼굴<\/dd>/);
  assert.doesNotMatch(noFaction, /zzz-profile-faction-mark/);
});

test('추가 능력 눈·입 표정의 원본 좌표와 무손실 로컬 이미지 해시가 일치한다', () => {
  const { source, article, sourceSize, sourceSha256, indicators } = require('../site/zzz-ability-indicator-assets.json');
  assert.equal(new URL(source).hostname, 'www.gamespot.com');
  assert.equal(new URL(article).hostname, 'www.gamespot.com');
  assert.deepEqual(sourceSize, [1280, 720]);
  assert.match(sourceSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(indicators.met.center, [447, 622]);
  assert.deepEqual(indicators.unmet.center, [130, 622]);
  for (const [state, row] of Object.entries(indicators)) {
    assert.equal(row.path, 'site/assets/zzz/abilities/' + state + '.webp');
    assert.deepEqual(row.crop, { left: row.center[0] - 17, top: row.center[1] - 17, width: 35, height: 35 });
    assert.equal(row.maskRadius, 16);
    const image = fs.readFileSync(path.join(__dirname, '..', row.path));
    assert.equal(image.toString('ascii', 8, 16), 'WEBPVP8L');
    assert.equal(createHash('sha256').update(image).digest('hex'), row.sha256);
  }
  assert.notEqual(indicators.met.sha256, indicators.unmet.sha256);
});

test('W-엔진 선택 카드와 상세는 중앙 장비 자료의 S·A·B 등급과 전용·대체를 함께 표시한다', () => {
  const data = fixture();
  const weapons = data.profiles[0].weaponOptions;
  weapons[0].kind = '전용';
  weapons[1].kind = '대체';
  weapons.unshift({ ...weapons[1], id: 'fixture-c', name: '테스트 엔진 C' });
  const expected = [[weapons[0], 'B'], [weapons[1], 'S'], [weapons[2], 'A']];
  data.engines = expected.map(([{ id, name }, rank]) => ({ gameId: id, name, rank }));
  const profile = loadAgentProfiles({ roster, docs, data }).get(agent.id);
  assert.deepEqual(profile.weaponOptions.map(({ id, rank }) => [id, rank]), expected.map(([{ id }, rank]) => [id, rank]));
  const html = render(profile);
  for (const [{ id, kind }, rank] of expected) {
    const card = html.match(new RegExp(`data-profile-option="${id}"[\\s\\S]*?<\\/button>`))[0];
    const heading = html.match(new RegExp(`id="w-engine-${id}"[\\s\\S]*?<\\/h3>`))[0];
    for (const area of [card, heading]) {
      assert.ok(area.includes(`data-engine-rank="${rank}">${rank}급</span>`));
      assert.ok(area.includes(`<small>${kind}</small>`));
    }
  }
  assert.doesNotMatch(render(loadAgentProfiles({ roster, docs, data: fixture() }).get(agent.id)), /data-engine-rank/);
  data.engines[1].rank = '전용';
  assert.throws(() => loadAgentProfiles({ roster, docs, data }), /engines\[1\]\.rank.*S·A·B/);
});

test('예고 에이전트 상세는 예정 한국 시간과 자료에서 지정한 버전으로 출시 여부를 표시한다', () => {
  const upcoming = { ...agent, releaseStatus: 'upcoming', releaseVersion: '3.4', released: '2027-01-01', releaseAt: '2027-01-01T13:00:00+09:00' };
  const html = agentProfilePage({ agent: upcoming, prefix: '../../../../', escape });
  assert.match(html, /class="zzz-profile-status">3\.4 미출시<\/p>/);
  assert.match(html, /출시 예정<\/dt><dd><time datetime="2027-01-01T13:00:00\+09:00">2027-01-01 13:00 KST<\/time>/);
  assert.doesNotMatch(html, /한국 출시일/);
});

test('출처가 붙은 자료에서 선택별 이유·1~6번·옵션·시네마를 보여 준다', () => {
  const profile = loadAgentProfiles({ roster, docs, data: fixture() }).get(agent.id);
  const html = render(profile);
  const sections = ['setup', 'w-engines', 'drive-discs', 'mindscape', 'recommended-teams'];
  assert.deepEqual([...html.matchAll(/<section class="zzz-profile-section" id="([^"]+)"/g)].map(match => match[1]), sections);
  const toc = html.match(/<nav class="profile-nav zzz-profile-nav"[^>]*>(.*?)<\/nav>/s)[1];
  const links = [...toc.matchAll(/<a href="#([^"]+)"(?: aria-label="([^"]+)")?>([^<]+)<\/a>/g)].map(([, id, name, label]) => [id, name || label]);
  assert.deepEqual(links, [
    ['setup', '목표 스탯(이잘키)'], ['w-engines', '추천 W-엔진'], ['drive-discs', '추천 드라이브 디스크'],
    ['zzz-profile-operations', '기본 운영'], ['mindscape', '형상 시네마'], ['recommended-teams', '추천 편성'],
  ]);
  for (const [id, label] of links) {
    if (id === 'zzz-profile-operations') continue;
    assert.ok(html.includes(`id="${id}"`) && html.includes(`<h2 id="heading-${id}">${label}</h2>`));
  }
  assert.deepEqual(profile.weaponOptions.map(option => option.id), ['fixture-a', 'fixture-b']);
  assert.match(html, /data-profile-option="fixture-b"/);
  assert.match(html, /다른 선택 이유/);
  assert.match(html, /zzz-chief-sidekick\.webp/);
  assert.match(html, /data-profile-panel="speed"[\s\S]*옵션 A[\s\S]*부 옵션 A/);
  assert.match(html, /data-profile-panel="damage"[\s\S]*옵션 B[\s\S]*부 옵션 B/);
  assert.match(html, /data-profile-stat-option="damage" aria-controls="disc-damage target-damage"/);
  assert.match(html, /id="target-speed" data-profile-stat-panel="speed"[\s\S]*스탯 A[\s\S]*1–2/);
  assert.match(html, /id="target-damage" data-profile-stat-panel="damage"[\s\S]*스탯 B[\s\S]*—[\s\S]*3–4/);
  assert.match(html, /id="setup"[\s\S]*id="w-engines"[\s\S]*id="drive-discs"[\s\S]*<\/section>\s*<details class="profile-operations zzz-profile-operations" id="zzz-profile-operations">\s*<summary>기본 운영<\/summary>[\s\S]*id="mindscape"/);
  assert.equal(html.match(/id="substats"/g).length, 1);
  for (let i = 1; i <= 6; i++) assert.equal(html.split(`data-disc-slot="${i}"`).length, 3);
  assert.match(html, /추천 형상<\/h3>[\s\S]*?<dt>M2<\/dt><dd>추천 이유<\/dd>/);
  const stages = [...html.matchAll(/data-mindscape="(\d)"/g)].map(match => Number(match[1]));
  assert.deepEqual(stages, [1, 2, 3, 4, 5, 6]);
  assert.match(html, /<details class="zzz-mindscape-step" data-mindscape="2">\s*<summary>[\s\S]*?효과 설명[\s\S]*?추천<\/span>[\s\S]*?<\/summary>\s*<p><strong>시네마 이름<\/strong> · 효과 설명<\/p>/);
  assert.doesNotMatch(html, /미확인 엔진|비공개 엔진/);
});

test('목표 스탯 각주는 공통과 단계별 조건이 맞는 칸에만 나오고 세팅끼리 주소가 겹치지 않는다', () => {
  const profile = loadAgentProfiles({ roster, docs, data: fixture() }).get(agent.id);
  const html = render(profile);
  const speedPanel = html.slice(html.indexOf('id="target-speed"'), html.indexOf('id="target-damage"'));
  const damagePanel = html.slice(html.indexOf('id="target-damage"'), html.indexOf('id="zzz-profile-operations"'));
  assert.match(speedPanel, /<th scope="row"[^>]*>스탯 A<\/th>/);
  assert.match(speedPanel, /data-tier="권장"><span class="stat-annotated">1–2[\s\S]*?href="#zzz-target-speed-stat-note-1"/);
  assert.match(speedPanel, /data-tier="종결"><span class="stat-annotated">4[\s\S]*?aria-label="스탯 A · 종결 각주 2"/);
  assert.match(speedPanel, /id="zzz-target-speed-stat-note-2" tabindex="-1"><strong>스탯 A · 종결<\/strong> 출처가 제시한 상한 <a href="#zzz-target-speed-stat-ref-2"/);
  assert.match(damagePanel, /<th scope="row"[^>]*><span class="stat-annotated">스탯 B[\s\S]*?출처가 명시한 공통 조건[\s\S]*?<\/th>/);
  assert.match(damagePanel, /data-tier="권장" class="stat-unlisted" aria-label="스탯 B 권장 수치 미확인">—<\/td><td [^>]*data-tier="종결"><span class="stat-annotated">3–4/);
  for (const panel of [speedPanel, damagePanel]) assert.doesNotMatch(panel, /준종결|목표 스탯 출처|href="#profile-source/);
  assert.equal((html.match(/href="https:\/\/example\.com\/build"/g) || []).length, 1);
  const footer = html.split('id="profile-source-list"')[1];
  for (const scope of ['육성 개요', '목표 스탯', '형상 시네마']) assert.ok(footer.includes(scope), scope);
  const ids = [...html.matchAll(/ id="(zzz-target-[^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of html.matchAll(/href="#(zzz-target-[^"]+)"/g)) assert.ok(ids.includes(id), id);
});

test('한 단계와 완전히 같은 공통 조건만 스탯명에서 반복하지 않는다', () => {
  const data = fixture();
  data.profiles[0].stats[0].condition = data.profiles[0].stats[0].annotations.recommended;
  const html = render(loadAgentProfiles({ roster, docs, data }).get(agent.id));
  assert.match(html, /<th scope="row"[^>]*>스탯 A<\/th>/);
  assert.match(html, /스탯 A · 권장<\/strong> 추천 조건/);
  assert.match(html, /<strong>공통 스탯<\/strong> 공통 스탯 조건/);
});

test('출시 적용 범위와 계산 여부는 해당 값 옆에만 표시하고, 값 없는 세팅에서 있는 세팅으로 연결한다', () => {
  const books = require('../site/skill-guides/zzz.json');
  const profiles = loadAgentProfiles({ roster, docs });
  const agentHtml = (id, profile = profiles.get(id)) => agentProfilePage({
    agent: roster.agents.find(agent => agent.id === id), profile,
    prefix: '../../../../', escape, skillBook: books,
  });
  const kafka = agentHtml('1651');
  assert.match(kafka, /<td colspan="2" class="stat-trigger">초당 <span class="stat-annotated">2\.88[\s\S]*?<small class="calculated-stat">출시 전 자체 계산<\/small>/);
  assert.match(kafka, /지원 또는 다른 이상[\s\S]*?상한 \+140/);
  assert.doesNotMatch(kafka, /data-tier="(권장|종결)"/);
  assert.match(kafka, /id="disc-preview"[\s\S]*?자유의 블루스[\s\S]*?달빛 기사의 칭송/);
  const ben = agentHtml('1121');
  const shield = ben.slice(ben.indexOf('id="target-default"'), ben.indexOf('id="target-counter"'));
  assert.match(shield, /방어력[\s\S]*?data-tier="권장"[^>]*>[^<]*(?:<[^>]+>)*2,?000/);
  assert.doesNotMatch(shield, /1,400–2,600|목표 스탯 보기/);
  const benProfile = profiles.get('1121');
  const noShieldTargets = agentHtml('1121', {
    ...benProfile, stats: benProfile.stats.filter(stat => stat.profileId === 'counter'),
  });
  assert.match(noShieldTargets, /href="\?disc=counter#setup">반격 피해 목표 스탯 보기/);
  assert.match(ben, /id="target-counter"[\s\S]*?1,400–2,600\+/);
  const lucy = agentHtml('1151');
  assert.doesNotMatch(lucy, /<summary>운영 자세히<\/summary>/);
  const duplicated = 'https://www.prydwen.gg/zenless/characters/lucy';
  assert.equal(lucy.split(`href="${duplicated}"`).length - 1, 1);
});

test('출처가 있는 각주라도 값 없는 단계, 빈 설명, 알 수 없는 단계 키에 연결할 수 없다', () => {
  for (const [annotations, error] of [
    [{ recommended: '추천 값이 공란이다.' }, /값이 없는 단계/],
    [{ nearFinal: '삭제된 단계' }, /권장·종결 단계만/],
    [{ final: '   ' }, /각주 설명/],
    [{ unofficial: '알 수 없는 단계' }, /권장·종결 단계만/],
    [[], /각주 객체/],
  ]) {
    const data = fixture();
    const row = data.profiles[0].stats[1];
    row.annotations = annotations;
    assert.throws(() => loadAgentProfiles({ roster, docs, data }), error);
  }
});

test('순서가 다른 부옵션은 근거 없는 공통 우선순위로 합치지 않고 슬롯별로 구분한다', () => {
  const data = fixture();
  const build = data.profiles[0].discBuilds[0];
  build.slots = [1, 2, 3, 4, 5, 6].map(slot => ({
    ...build.slots[0], slot, substats: slot === 5 ? ['공격력%', '치명타 확률'] : ['치명타 확률', '공격력%'],
  }));
  const profile = loadAgentProfiles({ roster, docs, data }).get(agent.id);
  const html = render(profile).match(/data-profile-panel="speed">[\s\S]*?<\/article>/)[0];
  assert.doesNotMatch(html, /data-disc-substat-priority/);
  assert.match(html, /data-disc-substat-slots="1 2 3 4 6">치명타 확률 → 공격력%<\/dd>/);
  assert.match(html, /data-disc-substat-slots="5">공격력% → 치명타 확률<\/dd>/);
});

test('공통 부옵션 아래에는 원본 순서에서 실제로 달라지는 디스크만 구분한다', () => {
  const data = fixture();
  const build = data.profiles[0].discBuilds[0];
  const general = ['치명타 확률', '공격력%', '치명타 피해'];
  build.slots = [1, 2, 3, 4, 5, 6].map(slot => ({
    ...build.slots[0], slot,
    mainStat: slot === 4 || slot === 5 ? '공격력%' : '옵션 A',
    substats: slot === 4 || slot === 5 ? general.filter(option => option !== '공격력%') : general,
  }));
  const profile = loadAgentProfiles({ roster, docs, data }).get(agent.id);
  const html = render(profile).match(/data-profile-panel="speed">[\s\S]*?<\/article>/)[0];
  assert.match(html, /<\/ol>\s*<div class="profile-substats">\s*<h4>공통 부옵션<\/h4>\s*<p data-disc-substat-priority>치명타 확률 → 공격력% → 치명타 피해<\/p>/);
  assert.match(html, /<summary>부위별 예외 보기<\/summary>/);
  assert.deepEqual([...html.matchAll(/data-disc-substat-slots="([^"]+)">([^<]+)/g)].map(([, ids, stats]) => [ids, stats]),
    [['4 5', '치명타 확률 → 치명타 피해']]);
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
  const { loadCatalogAssets } = require('../site/zzz-catalog-icons.cjs');
  const temp = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, 'fluffy-catalog-image-'));
  try {
    const relative = 'site/assets/zzz/RankA.webp';
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', picture), path.join(root, relative));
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
  const statClick = group('disc', ['standard', 'alternate']);
  for (const button of statClick.options) button.dataset.profileStatOption = button.dataset.profileOption;
  const note = { dataset: { active: 'true' } };
  const stats = ['standard', 'alternate'].map(id => ({ dataset: { profileStatPanel: id }, hidden: false, querySelectorAll: () => [note] }));
  const window = {
    location: new URL('https://example.com/games/zzz/agents/1011/?w-engine=b&disc=unknown&return=1#drive-discs'),
    history: {
      state: { scroll: 8 },
      replaceState(state, _, url) { assert.equal(state.scroll, 8); window.location = url; },
    },
    addEventListener(name, handler) { this[name] = handler; },
  };
  const document = {
    querySelectorAll: selector => ({
      '[data-profile-stat-panel]': stats,
      '[data-profile-stat-options]': [statClick.controls],
      '[data-profile-stat-option]': statClick.options,
      '[data-profile-choice]': [weapons.section, discs.section],
    })[selector],
    getElementById: id => id === 'zzz-target-alternate-stat-note-1' ? { closest: () => stats[1] } : null,
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'site/zzz-agent-profile.js'), 'utf8'),
    { document, window, URL, URLSearchParams });
  assert.deepEqual(weapons.panels.map(panel => panel.hidden), [true, false]);
  assert.equal(weapons.section.dataset.profileChoiceReady, 'true');
  assert.equal(note.dataset.active, undefined);
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [false, true]);
  assert.deepEqual(stats.map(panel => panel.hidden), [false, true]);
  discs.options[1].click();
  assert.equal(discs.controls.hidden, false);
  assert.equal(discs.options[1]['aria-pressed'], 'true');
  assert.equal(statClick.controls.hidden, false);
  assert.equal(statClick.options[1]['aria-pressed'], 'true');
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [true, false]);
  assert.deepEqual(stats.map(panel => panel.hidden), [true, false]);
  assert.equal(window.location.searchParams.get('w-engine'), 'b');
  assert.equal(window.location.searchParams.get('disc'), 'alternate');
  assert.equal(window.location.searchParams.get('return'), '1');
  assert.equal(window.location.hash, '#drive-discs');
  statClick.options[0].click();
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [false, true]);
  assert.deepEqual(stats.map(panel => panel.hidden), [false, true]);
  assert.equal(discs.options[0]['aria-pressed'], 'true');
  assert.equal(window.location.searchParams.get('disc'), 'standard');
  assert.equal(window.location.searchParams.get('w-engine'), 'b');
  assert.equal(window.location.hash, '#drive-discs');
  window.location.hash = '#zzz-target-alternate-stat-note-1';
  window.hashchange();
  assert.deepEqual(discs.panels.map(panel => panel.hidden), [true, false]);
  assert.deepEqual(stats.map(panel => panel.hidden), [true, false]);
  assert.equal(window.location.searchParams.get('disc'), 'standard');
  statClick.options[0].click();
  assert.equal(window.location.hash, '#setup');
  assert.deepEqual(stats.map(panel => panel.hidden), [false, true]);
  window.location.searchParams.set('w-engine', 'a');
  window.popstate();
  assert.deepEqual(weapons.panels.map(panel => panel.hidden), [false, true]);
});

const realRoot = path.resolve(process.env.ZZZ_PROFILE_DATA_ROOT || path.resolve(__dirname, '..'));
const realProfileFile = path.join(realRoot, 'site/zzz-agent-profiles.json');
test('Cloud 원본의 모든 출시 ID·엔진·디스크·형상과 해당 이미지 경로를 보존한다', { skip: !fs.existsSync(realProfileFile) }, () => {
  const raw = JSON.parse(fs.readFileSync(realProfileFile, 'utf8'));
  const engineRanks = new Map(raw.engines.map(({ gameId, rank }) => [gameId, rank]));
  const manifests = JSON.parse(fs.readFileSync(path.join(realRoot, 'site/zzz-catalog-assets.json'), 'utf8'));
  const profiles = loadAgentProfiles({ root: realRoot, roster, docs, catalogAssets: manifests });
  assert.deepEqual([...profiles.keys()].sort(), roster.agents.map(agent => agent.id).sort());
  for (const record of raw.profiles) {
    const profile = profiles.get(record.agentId);
    assert.equal(profile.role, record.role);
    assert.deepEqual(profile.skills, record.skills);
    assert.deepEqual(profile.weaponOptions.map(({ id, kind, image, rank }) => [id, kind, image, rank]),
      record.weaponOptions.map(({ id, kind, image }) => [id, kind, image, engineRanks.get(id)]));
    for (const build of profile.discBuilds) {
      const expected = record.discBuilds.find(item => item.id === build.id);
      assert.deepEqual(build.slots, expected.slots);
      assert.deepEqual(build.setItems.map(({ id, pieces, image }) => [id, pieces, image]),
        [[expected.fourPiece, 4, manifests.discs[expected.fourPiece].path], [expected.twoPiece, 2, manifests.discs[expected.twoPiece].path]]);
    }
    assert.equal(profile.discBuilds.length, record.discBuilds.length);
    assert.deepEqual(profile.stats.map(({ profileId, name }) => [profileId, name]), record.stats.map(({ profileId, name }) => [profileId, name]));
    assert.deepEqual(profile.stats.map(({ annotations }) => annotations), record.stats.map(({ annotations }) => annotations || {}));
    assert.deepEqual(profile.cinema.map(({ name, level, effect, recommended }) => [name, level, effect, recommended]),
      record.cinema.map(({ name, level, effect, recommended }) => [name, level, effect, Boolean(recommended)]));
    const active = roster.agents.find(agent => agent.id === record.agentId);
    const html = agentProfilePage({ agent: active, profile, prefix: '../../../../', escape });
    const panels = new Map([...html.matchAll(/<article class="zzz-profile-panel" id="disc-([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)].map(([, id, panel]) => [id, panel]));
    for (const build of profile.discBuilds) {
      const panel = panels.get(build.id);
      assert.match(panel, /<\/ol>\s*<div class="profile-substats">/, `${record.name}/${build.id} describes substats below the slots`);
      const tiles = [...panel.matchAll(/<li data-disc-slot="(\d)">([\s\S]*?)<\/li>/g)];
      assert.equal(tiles.length, 6, `${record.name}/${build.id}`);
      for (const [, number, tile] of tiles) {
        const slot = build.slots[Number(number) - 1];
        assert.ok(tile.includes(`src="../../../../${slot.image}"`) && tile.includes(`<strong data-disc-main-stat>${escape(slot.mainStat)}</strong>`));
        assert.match(tile, new RegExp(`profile-gear-slot-label">${number}번.*<img.*profile-gear-stat-label">주옵션`, 's'));
        assert.doesNotMatch(tile, /<h4|<dl|부옵션/);
        const priorities = [...panel.matchAll(/data-disc-substat-slots="([\d ]+)">([^<]+)<\/dd>/g)];
        const displayed = priorities.find(([, numbers]) => numbers.split(' ').includes(number))?.[2]
          || panel.match(/data-disc-substat-priority>([^<]+)<\/p>/)?.[1];
        assert.equal(displayed, slot.substats.map(escape).join(' → '));
      }
    }
  }

  const pyrois = roster.agents.find(agent => agent.id === '1551');
  const html = agentProfilePage({ agent: pyrois, profile: profiles.get(pyrois.id), prefix: '../../../../', escape });
  assert.match(html, /class="character-rank-label">전용 등급 \(∞\)<\/span>/);
  assert.match(html, /class="zzz-rank-note">[^<]*내부 분류는 S입니다\.<\/p>/);
  const lastStage = html.split('data-mindscape="6"')[1].split('</summary>')[0];
  assert.match(lastStage, /M6<\/span><span>파티가 오염을 일으키면 첨예 1스택/);
  assert.match(html.split('data-mindscape="6"')[1], /<strong>여명의 샛별<\/strong>/);
  assert.doesNotMatch(lastStage, /효과 미공개/);
  assert.match(html.split('data-mindscape="6"')[1], /공격력의 510%.*그로기를 3초 연장/);
  assert.doesNotMatch(lastStage, /recommend-tag/);
  const ben = roster.agents.find(agent => agent.name === '벤 비거');
  const benHtml = agentProfilePage({ agent: ben, profile: profiles.get(ben.id), prefix: '../../../../', escape });
  assert.match(benHtml, /data-profile-stat-panel="counter"[\s\S]*반격 피해 목표 스탯/);
});
