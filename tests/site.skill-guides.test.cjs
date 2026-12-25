const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const docs = require('../site/content.json');
const roster = require('../site/zzz-agents.json').agents;
const hsr = require('../site/skill-guides/hsr.json');
const zzz = require('../site/skill-guides/zzz.json');
const potential = require('../site/zzz-potential.json');
const hsrUpgrades = require('../site/character-upgrades.json').characters;
const { skillGuide } = require('../site/skill-guide.cjs');
const { createVisuals } = require('../site/visual.cjs');
const profiles = require('../site/profiles.json');
const partyGroups = require('../site/party-groups.json');
const hsrAssets = require('../site/assets-manifest.json');
const encode = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const read = relative => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

function checkBook(book, ids) {
  assert.deepEqual(Object.keys(book.characters).sort(), [...ids].sort());
  for (const [key, icon] of Object.entries(book.icons)) {
    assert.ok(icon.path.startsWith('site/assets/skills/') && !icon.path.includes('..'), key);
    assert.ok(fs.statSync(path.join(__dirname, '..', icon.path)).size > 20, key);
    assert.equal(new URL(icon.source).protocol, 'https:');
  }
  for (const [id, entry] of Object.entries(book.characters)) {
    assert.ok(entry.sources.length);
    for (const ref of entry.sources) assert.equal(new URL(ref.url).protocol, 'https:', id);
    for (const skills of [entry.skills, entry.beforeSkills || []]) {
      assert.equal(new Set(skills.map(skill => skill.key)).size, skills.length, id);
      for (const skill of skills) {
        assert.ok(skill.label && book.icons[skill.icon || skill.key], id);
        assert.ok(Number.isInteger(skill.tier) && skill.tier > 0 || skill.tier === null && skill.max, id);
        if (skill.max) assert.equal(new URL(skill.maxSource).protocol, 'https:', id);
      }
    }
    for (const flow of [...entry.flows, ...(entry.beforeFlows || [])]) {
      assert.ok(flow.steps.length >= 2 && flow.steps.length <= 5, id);
      for (const step of flow.steps) assert.ok(step.label && book.icons[step.icon || step.key], id);
    }
  }
}
test('스타레일·젠레스의 모든 캐릭터와 실제 로컬 스킬 아이콘을 대응한다', () => {
  checkBook(hsr, docs.filter(doc => doc.game === 'hsr' && doc.kind === 'character').map(doc => doc.id));
  checkBook(zzz, roster.map(agent => agent.id));
  for (const doc of docs.filter(doc => hsr.characters[doc.id])) {
    const entry = hsr.characters[doc.id];
    const html = read(`guides/${doc.id}/index.html`);
    if (doc.upcoming) {
      assert.equal(entry.skills.length, 0);
      assert.ok(!html.includes('class="skill-priority"'));
    } else {
      assert.ok(entry.skills.length && entry.flows.length);
      assert.ok(html.includes('class="skill-flow"') && html.includes('class="skill-priority"'));
    }
  }
  for (const profile of profiles.filter(p => hsrUpgrades[p.characterId] && hsrUpgrades[p.characterId].kind !== 'affinitive')) {
    assert.ok(hsr.characters[profile.id].beforeFlows.length);
    assert.notDeepEqual(hsr.characters[profile.id].beforeFlows, hsr.characters[profile.id].flows);
  }
});

test('젠레스 3.4 잠재력 대상만 전후 스위치와 해당 상태의 운용을 제공한다', () => {
  const ids = ['1021','1041','1101','1141','1171','1181','1191','1201','1211','1261','1331','1381','1391'];
  assert.deepEqual(Object.keys(potential).sort(), ids);
  for (const agent of roster) {
    const html = read(`games/zzz/agents/${agent.id}/index.html`);
    const entry = zzz.characters[agent.id];
    assert.ok(entry.flows.length && html.includes('class="skill-flow"'));
    assert.equal(html.includes('aria-label="잠재력 전후 비교"'), ids.includes(agent.id));
    if (agent.releaseStatus === 'upcoming') {
      assert.equal(entry.skills.length, 0);
      assert.ok(html.includes('href="#drive-discs"') && html.includes('id="disc-preview"'));
      assert.ok(!html.includes('href="#recommended-teams"'));
    } else if (agent.id !== '1151') assert.equal(entry.skills.find(s => s.key === 'core')?.target, 'F', agent.name);
    if (!potential[agent.id]) continue;
    const as = potential[agent.id];
    assert.notEqual(as.before, as.after);
    assert.ok(new URL(as.source).protocol === 'https:' && html.includes(as.source));
    assert.ok(entry.beforeSkills.length && html.includes('잠재력 6단계'));
    for (const flow of as.flows) {
      assert.ok(html.includes(flow.name));
      for (const step of flow.steps) assert.ok(step.label && zzz.icons[step.key]);
    }
  }
  const lucy = zzz.characters['1151'].skills;
  assert.equal(lucy[0].key, 'special');
  assert.match(lucy.find(s => s.key === 'core').condition, /멧돼지.*F/);
});

test('동순위, 순위 미지정 만렙, 조건부 발동은 이미지 옆에 글로도 읽힌다', () => {
  const entry = { skills: [
    { key: 'basic', label: '일반', tier: 1 }, { key: 'special', label: '특수', tier: 1 },
    { key: 'assist', label: '지원', tier: null, max: true },
  ], flows: [{ steps: [{ key: 'core', label: '추격', condition: '대기 중 자동' }] }] };
  const html = skillGuide(zzz, entry, '../', String);
  assert.equal(html.match(/1순위/g).length, 1);
  assert.match(html, /1순위[\s\S]+순위 미지정[\s\S]+만렙 추천/);
  assert.match(html, /대기 중 자동/);
  assert.doesNotMatch(html, /null순위|undefined/);
});

test('스타레일 상세에서 기연 EX와 일반 성혼을 분리하고, 정련 미확인 우선순위와 출처 범위를 보존한다', () => {
  const visual = createVisuals({ docs, profiles, partyGroups, assets: hsrAssets, escape: encode, skillBook: hsr });
  const detail = id => visual.characterDetail(docs.find(doc => doc.id === id), '../../');
  for (const profile of profiles.filter(profile => hsrUpgrades[profile.characterId])) {
    const upgrade = hsrUpgrades[profile.characterId];
    const html = detail(profile.id);
    const operations = html.slice(html.indexOf('id="operations"'), html.indexOf('id="eidolons"'));
    assert.match(html, /class="profile-role"/, profile.id);
    if (upgrade.kind === 'affinitive') {
      assert.doesNotMatch(operations, /EX|역린 보유 상한|신군 상한 30단|공격력 300%의 번개/);
      assert.match(html, /class="investment-note operation-before">일반 성혼/);
      if (profile.eidolons.some(eidolon => eidolon.short === eidolon.detail)) assert.match(html, /class="eidolon-static"/);
    } else {
      assert.match(operations, /class="operation-before">[\s\S]*정련 미적용 스킬 우선순위는 확인되지 않았습니다./);
    }
    const referenceUrls = [...html.matchAll(/href="(https:[^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(referenceUrls).size, referenceUrls.length, profile.id);
    assert.match(html, /id="profile-source-list"[\s\S]*스킬·운용/);
    const equipment = html.slice(html.indexOf('id="cones"'), html.indexOf('id="targets"'));
    assert.doesNotMatch(equipment, /href="https:/, profile.id);
  }
  assert.match(detail('hsr-topaz'), /2500[\s\S]*?<small class="stat-value-context">화염 구체 기준<\/small>/);
});

test('스타레일 목록 검색과 상세에서 실제 기본 멤버와 교체 자리를 연결한다', () => {
  const visual = createVisuals({ docs, profiles, partyGroups, assets: hsrAssets, escape: encode, skillBook: hsr });
  const [group] = partyGroups;
  const firstVariant = docs.find(doc => doc.id === group.variants[0]);
  const catalog = visual.starRailCatalog({ prefix: '../../', docs: [
    { id: group.id, title: group.title, kind: 'party', party: { category: group.category }, partyGroup: group },
    ...docs.filter(doc => doc.party && doc.party.category !== group.category).slice(0, 1),
  ] });
  const rows = [...catalog.matchAll(/data-party-variants="([^"]+)"/g)].map(([, json]) =>
    JSON.parse(json.replaceAll('&quot;', '"').replaceAll('&amp;', '&')));
  assert.equal(rows.length, 2);
  const grouped = rows.find(variants => variants[0].href.includes(group.id));
  assert.equal(grouped.slice(0, group.variants.length).filter(row => !row.label).length, group.variants.length);
  const searchable = grouped.find(row => row.label === '펄 대체 · 곽향' && row.href.includes(firstVariant.id));
  assert.ok(searchable, firstVariant.id);
  assert.match(searchable.href, /lineup=1505,1502,1511,1217$/);
  assert.doesNotMatch(searchable.href, /(?:member|slot)=/);
  assert.match(searchable.search, /곽향/);
  assert.doesNotMatch(searchable.search, /펄/);
  assert.equal((catalog.match(/data-party-match/g) || []).length, 2);
  const profile = visual.characterDetail(docs.find(doc => doc.id === 'hsr-huohuo'), '../../');
  assert.match(profile, /data-guide-rows aria-label="추천 편성 선택"/);
  assert.match(profile, /이 캐릭터와 자리를 고정한 편성/);
  assert.match(profile, /기본 멤버/);
  assert.match(profile, /펄 대체/);
  assert.match(profile, /party=hsr-evanescia-elation&amp;member=1217&amp;slot=1503/);
});
