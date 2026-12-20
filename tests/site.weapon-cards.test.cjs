const assert = require('node:assert/strict');
const { test } = require('node:test');
const { agentProfilePage, loadAgentProfiles } = require('../site/zzz-agent-profile.cjs');
const { createVisuals } = require('../site/visual.cjs');
const roster = require('../site/zzz-agents.json');
const zzzData = require('../site/zzz-agent-profiles.json');
const profiles = require('../site/profiles.json');
const docs = require('../site/content.json');
const assets = require('../site/assets-manifest.json');
const cones = require('../site/cone-labels.json').cones;

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function section(html, id) {
  return html.split(`id="${id}"`)[1].split('</section>')[0];
}

function equipmentArea(html, id) {
  const area = section(html, id);
  assert.doesNotMatch(area, /href="https?:|<summary>[^<]*출처/);
  return area;
}

function checkIdentity(html, option, detailId, name, rank, kind, owner) {
  const button = html.split(option)[1].split('</button>')[0];
  const header = html.split(`id="${detailId}"`)[1].split('</h3>')[0];
  for (const area of [button, header]) {
    assert.ok(area.includes(`class="weapon-name">${escape(name)}</span>`));
    assert.ok(area.includes(rank));
    assert.ok(area.includes(`<small>${escape(kind)}</small>`));
    assert.ok(area.includes(`class="weapon-owner">${escape(owner)}</span>`));
    assert.match(area, /class="weapon-identity"><img[^>]+alt=""/);
  }
  assert.doesNotMatch(header.split('<h3>')[0], /\bhidden\b/, 'each recommendation is readable before JS runs');
}

test('젠레스 추천에서 W-엔진의 실제 주인·등급과 현재 에이전트의 추천 구분을 양쪽에 표시한다', () => {
  const agents = new Map(roster.agents.map(agent => [agent.id, agent]));
  const engines = new Map(zzzData.engines.map(engine => [engine.gameId, engine]));
  const normalized = loadAgentProfiles({ roster, data: zzzData });
  for (const record of zzzData.profiles) {
    const html = agentProfilePage({ agent: agents.get(record.agentId), profile: normalized.get(record.agentId), prefix: '../../../../', escape });
    const weapons = equipmentArea(html, 'w-engines');
    if (record.discBuilds.length) equipmentArea(html, 'drive-discs');
    else assert.doesNotMatch(html, /href="#drive-discs"/);
    assert.doesNotMatch(section(html, 'setup'), /href="#profile-source|목표 스탯 출처/);
    assert.match(html, /id="profile-source-list"[\s\S]*목표 스탯/);
    assert.equal(html.match(/id="profile-sources"/g).length, 1);
    for (const option of record.weaponOptions) {
      const engine = engines.get(option.id);
      const ownerLabel = engine.ownerAgentId === null ? '공용 W-엔진' : `${agents.get(engine.ownerAgentId).name} W-엔진`;
      checkIdentity(weapons, `data-profile-option="${option.id}"`, `w-engine-${option.id}`, engine.name,
        `data-engine-rank="${engine.rank}">${engine.rank}급`, option.kind, ownerLabel);
    }
  }
});

test('스타레일 광추 선택 전후에 별·추천 구분·소유자를 표시하고 장비 전용 출처를 숨긴다', () => {
  const visual = createVisuals({ profiles, docs, assets, escape });
  for (const profile of profiles) {
    const doc = docs.find(doc => doc.id === profile.id);
    const html = visual.characterDetail(doc, '../../');
    const weapons = equipmentArea(html, 'cones');
    equipmentArea(html, 'relics');
    const sources = html.split('<summary>기준과 출처')[1].split('</details>')[0];
    assert.doesNotMatch(sources, /light_cone_ranks\.json|relic_sets\.json|\/guides\/relic-sets|47375599\?reply=1/);
    for (const [index, cone] of profile.cones.entries()) {
      const { owner, rarity } = cones[cone.id];
      const kind = owner ? (owner === profile.name ? '전광' : '대체') : '추천';
      checkIdentity(weapons, `data-cone-id="${cone.id}"`, `cone-${index}`, cone.name,
        `aria-label="${rarity}성">${'★'.repeat(rarity)}`, kind, owner ? `${owner} 광추` : '공용 광추');
    }
  }
});
