const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { catalogAssetPath } = require('./zzz-catalog-icons.cjs');
const { manualBangbooData, recommendBangboo, gameMatch } = require('./zzz-bangboo.cjs');
const { formationSeatNotes } = require('./zzz-formation-seat-notes.cjs');

function renderFormationSelector(catalog, { agent, agents, prefix, escape, teamCard, catalogAssets }) {
  const groups = catalog.groups.filter(group => group.entries.length);
  if (!groups.length) return '';
  const entries = [...new Map(groups.flatMap(group => group.entries.map(entry =>
    [entry.team.id, { ...entry, fixedAgentIds: group.fixedAgentIds || [] }]))).values()];
  const manual = agent.id === '1581'
    ? agents.filter(item => item.id !== agent.id && item.specialty === '이상' && item.releaseStatus !== 'upcoming')
    : [];
  const people = new Set([
    ...manual.map(item => item.id),
    ...entries.flatMap(entry => entry.team.members.map(member => member.agentId)),
    ...groups.flatMap(group => group.entries.flatMap(entry => entry.picks || [])).filter(Boolean),
  ]);
  const recommendations = new Map(), buddies = new Map();
  for (const { team } of entries) {
    const { representative, alternatives } = recommendBangboo(team.members,{ agents, teamId:team.id });
    const items = [representative,...alternatives].filter(row=>row && row.type!=='fallback').map(row=>row.item);
    recommendations.set(team.id,items.map(item=>item.id));
    for (const item of items) buddies.set(item.id,item.name);
  }
  const payload = {
    agent: agent.id,
    buddies:Object.fromEntries(buddies),
    ...(manual.length && { manualBangboo: manualBangbooData(prefix, [agent.id, ...manual.map(item => item.id)]) }),
    roleIcons: Object.fromEntries(Object.entries({ damage: '강공', stun: '격파', support: '지원', defense: '방어', anomaly: '이상', rupture: '명파', shatter: '단조' }).map(([key, name]) =>
      [key, catalogAssetPath(catalogAssets, 'specialties', name)]).filter(([, file]) => file).map(([key, file]) => [key, prefix + file])),
    groups: groups.map(group => ({
      id: group.id, label: group.label, note: group.note, findBy: group.findBy,
      mode: group.mode, axes: group.axes, fixedAgentIds: group.fixedAgentIds || [agent.id],
      entries: group.entries.map(entry => ({
        id: entry.team.id, picks: entry.picks || [], flexible: !!entry.flexible,
        alternatePicks: entry.alternatePicks,
        transitions: entry.transitions?.map(({ fromTeamId, condition, sourceCondition, slots, changes }) => ({
          fromTeamId, condition, covered: condition === entry.team.reason || condition === entry.team.formationNote,
          sourceCondition: sourceCondition && {
            condition: sourceCondition.condition,
            covered: sourceCondition.condition === entry.team.reason || sourceCondition.condition === entry.team.formationNote,
          },
          slots, changes,
        })),
      })),
    })),
    teams: Object.fromEntries(entries.map(({team}) => [team.id, {
      name: team.name, members: team.members.map(({agentId}) => agentId),
      roleKinds: team.members.map(({roleKind}) => roleKind),
      roles: team.members.map(({role}) => role),
      specialties: team.members.map(({specialty}) => specialty),
      recommended:recommendations.get(team.id),
      activeBuddies:[...buddies.keys()].filter(id=>gameMatch(id,team.members,{agents})),
      positions:formationSeatNotes(team.members).map(({agentId,targetId,direction,potential})=>
        ({agentId,targetId,direction,potential})),
      lumen:team.lumen?.agentId,
    }])),
    people: Object.fromEntries(agents.filter(item => people.has(item.id)).map(item => [
      item.id, { name: item.name, portrait: prefix + item.portrait },
    ])),
  };
  const first = entries[0];
  const data = JSON.stringify(payload).replace(/</g, '\\u003c');
  const asCard = entry => teamCard(entry.team, {
    viewedAgent: agent.id, compact: true, fixedAgentIds: entry.fixedAgentIds, operation: entry.operation,
  });
  const peopleById = new Map(agents.map(item => [item.id, item]));
  const link = id => id === agent.id ? escape(agent.name)
    : '<a class="text-link" href="' + prefix + agentProfilePath(id) + '">' + escape(peopleById.get(id).name) + '</a>';
  const manualChoices = name => '<label>' + name + '<span class="zzz-manual-choice"><img alt="" width="32" height="32" hidden><select data-zzz-formation-manual-pick><option value="">선택 안 함</option>' +
    manual.map(item => '<option value="' + escape(item.id) + '">' + escape(item.name) + '</option>').join('') + '</select></span></label>';
  return '<div class="zzz-formation-selector" data-zzz-formation data-zzz-formation-count="' + entries.length + '">' +
    '<script type="application/json" data-zzz-formation-data>' + data + '</script>' +
    '<div data-zzz-formation-groups hidden></div>' +
    '<p class="zzz-formation-note" data-zzz-formation-group-note hidden></p>' +
    '<div data-zzz-formation-leads hidden></div>' +
    '<div data-zzz-formation-active>' + asCard(first) + '</div>' +
    '<div data-zzz-formation-controls hidden></div>' +
    '<p class="sr-only" aria-live="polite" data-zzz-formation-status></p>' +
    (manual.length ? '<details class="zzz-formation-manual" data-zzz-formation-manual hidden><summary>다른 이상 직접 선택</summary>' +
      '<p>추천 편성을 바꾸지 않고, 직접 고른 세 명의 3이상·추가 능력·방부 조건을 확인합니다.</p><div class="zzz-formation-manual-picks">' +
      manualChoices('다른 이상 1') + manualChoices('다른 이상 2') +
      '</div><p role="status" data-zzz-formation-manual-status>다른 이상 두 명을 선택하세요.</p>' +
      '<div data-zzz-formation-manual-abilities hidden></div><div data-zzz-formation-manual-bangboo hidden></div></details>' : '') +
    entries.map(entry => '<template data-zzz-formation-template="' + escape(entry.team.id) + '">' + asCard(entry) + '</template>').join('') +
    (entries.length > 1 ? '<noscript><details class="zzz-formation-static"><summary>다른 추천 편성 보기</summary><ul>' +
    entries.slice(1).map(({team, operation}) => '<li><strong>' + escape(team.name) + '</strong>' +
      (operation ? ' · ' + escape(operation) : '') + ' · ' + team.members.map(member => link(member.agentId)).join(' · ') + '</li>').join('') +
    '</ul></details></noscript>' : '') + '</div>';
}

module.exports = { renderFormationSelector };
