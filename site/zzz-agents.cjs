const roster = require('./zzz-agents.json');
const { agentClassification, rankLabels, zzzIcon } = require('./zzz-catalog-icons.cjs');
const { characterCard, characterCatalogContent } = require('./character-catalog.cjs');
const { gameCatalog } = require('./game-catalog.cjs');
const { partyBrowser } = require('./party-browser.cjs');
const { guideSections } = require('./character-guide.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { splitTeamReason } = require('./zzz-recommendation-views.cjs');

const catalogAgents = [...roster.agents, ...(roster.announced || [])];

const traitFacets = [
  { key: 'element', legend: '속성', values: ['물리', '불', '얼음', '전기', '에테르', '바람', '루멘'], iconKind: 'elements', field: 'element', group: 'baseElement' },
  { key: 'path', legend: '특성', values: ['강공', '격파', '이상', '지원', '방어', '명파', '단조'], iconKind: 'specialties', field: 'specialty' },
];
const rankFacet = { key: 'rarity', legend: '등급', values: ['S', 'A'], iconKind: 'ranks', field: 'rank', group: 'internalRank' };
const sortName = name => name.replace(/[「」]/g, '');
const byName = new Intl.Collator('ko').compare;

function agentTeams(lineups, agents = catalogAgents) {
  const rosterById = new Map(agents.map(agent => [agent.id, agent]));
  return lineups.map(({ id, name, tag, members, reason }) => ({
    id, name, tag, reason: reason && splitTeamReason(reason)[0], members: members.map(({ agentId, role }) => ({ character: rosterById.get(agentId), role })),
  }));
}

function agentCatalog({ escape, prefix, catalogAssets, lineups, toolCards, guideCards }) {
  const iconOptions = { catalogAssets, prefix, escape };
  const agents = [...catalogAgents].sort((a, b) =>
    Number(b.releaseStatus === 'upcoming') - Number(a.releaseStatus === 'upcoming') ||
    (b.released || '').localeCompare(a.released || '') || byName(sortName(a.name), sortName(b.name)));

  function tile(agent) {
    const search = [agent.name, ...(agent.aliases || [])].join('|');
    const rank = rankLabels[agent.rank] || agent.rank;
    const upcoming = agent.releaseStatus === 'upcoming';
    return characterCard({
      href: `${prefix}games/zzz/agents/${agent.id}/index.html`, variant: 'zzz-agent',
      data: {
        agent: agent.id, character: true, name: sortName(agent.name), search,
        element: agent.element, path: agent.specialty, ...(agent.rank ? { rarity: agent.rank, rank } : {}),
        ...(agent.faction ? { faction: agent.faction } : {}),
        'release-date': agent.released || '', ...(agent.rankNote ? { 'rank-note': agent.rankNote } : {}),
      },
      portrait: `<img class="character-portrait" src="${prefix}${escape(agent.portrait)}" width="100" height="100" alt="" decoding="async">`,
      name: agent.name,
      classification: agentClassification(agent, iconOptions),
      upcomingVersion: upcoming ? (agent.releaseVersion || '') : undefined,
    }, escape);
  }

  const facets = [...traitFacets, rankFacet].map(({ key, legend, values, iconKind, group, field }) => ({
    key, legend, choices: values.map(value => ({
      value, label: iconKind === 'ranks' ? rankLabels[value] : value,
      icon: zzzIcon(iconKind, value, { ...iconOptions, fallback: false, decorative: true }),
      aliases: group ? [...new Set(agents.filter(agent => agent[group] === value && agent[field] !== value).map(agent => agent[field]))] : [],
    })),
  }));

  const characters = characterCatalogContent({
    queryId: 'zzz-character-query', facets, count: agents.length,
    hasUpcoming: agents.some(agent => agent.releaseStatus === 'upcoming'), tiles: agents.map(tile),
  }, escape);
  const teams = agentTeams(lineups, agents);
  const parties = partyBrowser('zzz', teams, prefix, escape, (_, id) => agentProfilePath(id), guideSections.zzz.teams.id)
    || '<div id="catalog-party" data-view-panel="party"><p>아직 확인된 추천 파티가 없습니다.</p></div>';
  return gameCatalog({ game: 'zzz', prefix, variant: 'zzz-catalog', characters, parties, toolCards, guideCards });
}

function agentSourceBoard() {
  const cutoff = roster.verifiedAt.slice(0, 16).replace('T', ' ');
  return `<h2>한국 서버 출시 기준</h2>
    <p><time datetime="${roster.verifiedAt}">${cutoff} KST</time></p>
    <a class="text-link" href="${roster.directory}" target="_blank" rel="noopener noreferrer">공식 에이전트 소개 <span aria-hidden="true">↗</span></a>
    <a class="text-link" href="https://github.com/Pasame/fluffy-archive/blob/main/site/zzz-library.README.md#자료-출처" target="_blank" rel="noopener noreferrer">자료 출처 <span aria-hidden="true">↗</span></a>`;
}

module.exports = { agentCatalog, agentTeams, agentSourceBoard, catalogAgents };
