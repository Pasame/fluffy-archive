const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const docs = require('./site/content.json');
const roster = require('./site/zzz-agents.json').agents;
const hsr = require('./site/skill-guides/hsr.json');
const zzz = require('./site/skill-guides/zzz.json');
const potential = require('./site/zzz-potential.json');
const hsrUpgrades = require('./site/character-upgrades.json').characters;
const { skillGuide } = require('./site/skill-guide.cjs');
const read = relative => fs.readFileSync(path.join(__dirname, relative), 'utf8');

function checkBook(book, ids) {
  assert.deepEqual(Object.keys(book.characters).sort(), [...ids].sort());
  for (const [key, icon] of Object.entries(book.icons)) {
    assert.ok(icon.path.startsWith('site/assets/skills/') && !icon.path.includes('..'), key);
    assert.ok(fs.statSync(path.join(__dirname, icon.path)).size > 20, key);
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
  const profiles = require('./site/profiles.json');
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
      assert.ok(!html.includes('href="#drive-discs"') && !html.includes('href="#recommended-teams"'));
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
