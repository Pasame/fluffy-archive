const { renderEquipmentPage } = require('./equipment.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const defaultCatalogData = require('./zzz-agent-profiles.json');

const categories = { engine: 'W-엔진', disc: '드라이브 디스크' };
const byName = (a, b) => a.name.localeCompare(b.name, 'ko') || a.id.localeCompare(b.id);

function zzzEquipmentIndex({ roster, agentProfiles, catalogAssets, prefix, catalogData = defaultCatalogData }) {
  const byAgent = new Map(roster.agents.map(agent => [agent.id, agent]));
  const characters = {};
  const byId = new Map();

  function addItem(kind, records, assets) {
    for (const record of records) {
      const id = `${kind}-${record.gameId}`;
      const asset = assets[record.gameId];
      if (byId.has(id) || !asset?.path || asset.name !== record.name) throw new Error(`젠레스 장비 목록·그림 불일치: ${id}`);
      const owner = record.ownerAgentId ? byAgent.get(record.ownerAgentId) : null;
      if (record.ownerAgentId && !owner) throw new Error(`젠레스 W-엔진 주인 미등록: ${id}`);
      const ownerLabel = owner ? `${owner.name} W-엔진` : record.ownerAgentId === null ? '공용 W-엔진' : '';
      const detail = kind === 'engine' ? [record.rank && `${record.rank}급`, ownerLabel].filter(Boolean).join(' · ') : '';
      const aliases = [...(record.aliases || []), ...(owner ? [owner.name, ...(owner.aliases || [])] : [])];
      byId.set(id, { id, kind, name: record.name, image: prefix + asset.path, aliases, detail,
        ...(kind === 'engine' && { weaponType: record.specialty }),
        ...(owner && { owner: owner.name, ownerAliases: owner.aliases }), matches: new Map() });
    }
  }

  function addMatch(match, kind, id, recommendation) {
    const item = byId.get(`${kind}-${id}`);
    if (!item) throw new Error(`젠레스 추천 장비 미등록: ${kind}-${id} (${match})`);
    if (!item.matches.has(match)) item.matches.set(match, []);
    item.matches.get(match).push(recommendation);
  }

  addItem('engine', catalogData.engines, catalogAssets.engines);
  addItem('disc', catalogData.discSets, catalogAssets.discs);
  for (const agent of roster.agents) {
    const profile = agentProfiles.get(agent.id);
    if (!profile?.weaponOptions?.length && !profile?.discBuilds?.length) continue;
    characters[agent.id] = {
      id: agent.id, name: agent.name, aliases: agent.aliases, image: prefix + agent.portrait,
      href: prefix + agentProfilePath(agent.id), weaponType: agent.specialty, buildSlots: {},
      ...(agent.releaseStatus === 'upcoming' && { status: `${agent.releaseVersion ? agent.releaseVersion + ' ' : ''}미출시` }),
    };
    for (const option of profile.weaponOptions || []) {
      const detail = [option.rank && `${option.rank}급`, option.kind, option.ownerLabel, option.refinement].filter(Boolean).join(' · ');
      addMatch(agent.id, 'engine', option.id, { name: option.reason, detail, suffix: `?w-engine=${encodeURIComponent(option.id)}#w-engines` });
    }
    for (const build of profile.discBuilds || []) {
      const suffix = `?disc=${encodeURIComponent(build.id)}#drive-discs`;
      characters[agent.id].buildSlots[suffix] = build.slots.filter(row => row.slot >= 4)
        .map(row => [row.slot + '번', row.mainStat, prefix + row.image]);
      for (const set of build.setItems || []) {
        addMatch(agent.id, 'disc', set.id, { name: build.name, detail: `${set.pieces}세트`, suffix });
      }
    }
  }

  const items = [...byId.values()].sort(byName).map(item => ({
    ...item,
    matches: [...item.matches].sort(([a], [b]) => byName(characters[a], characters[b]))
      .map(([character, recommendations]) => ({ character, recommendations })),
  }));
  return { categories, characters, items };
}

function zzzEquipmentPage({ escape, prefix, calendar, ...context }) {
  return renderEquipmentPage({ game: 'zzz', prefix, calendar, data: zzzEquipmentIndex({ ...context, prefix }), escape,
    gameHref: prefix + 'games/zzz/index.html', gameLabel: '젠레스 존 제로 자료실', resultLabel: '추천 에이전트',
    description: 'W-엔진과 드라이브 디스크를 골라 추천 에이전트와 실제 육성 세팅을 찾아보세요.' });
}

module.exports = { zzzEquipmentIndex, zzzEquipmentPage };
