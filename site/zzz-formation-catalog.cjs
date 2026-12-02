// This is a presentation index, not a team builder. Every entry is an existing ordered trio.
const damageSpecialties = new Set(['강공', '이상', '명파', '단조']);
const supportSpecialties = new Set(['방어', '지원']);
const veilProviders = new Set(['1491', '1341', '1451']); // 수나, 자오, 루시아: 등록 편성에서 장막을 발동.

// These are authored role labels, not guesses from a character's name, team title or specialty.
// A secondary character can deal damage without being the team's second field attacker.
const assistedDamageRoles = new Set([
  '1301/대기 중 불 여진', '1301/대기 중 여진·강공',
  '1331/대기 중 에테르 이상', '1171/대기 중 연소 축적', '1171/연소·잿불', '1171/대기 중 연소',
  '1541/얼음 이상·난개 지원', '1561/바람 이상·난류',
  '1581/이상 변이 지원', '1581/오른쪽 동료의 속성·이상 변이',
]);
const roleKind = (member, index) => {
  if (member.specialty === '격파') return 'stun';
  if (supportSpecialties.has(member.specialty)) return 'support';
  if (!damageSpecialties.has(member.specialty)) return 'other';
  return index > 0 && assistedDamageRoles.has(member.agentId + '/' + member.role) ? 'other' : 'damage';
};

const axis = (id, label, kind = 'other') => ({ id, label, kind });
const lead = axis('lead', '함께 쓸 딜러', 'damage');
const stun = axis('stun', '격파 선택', 'stun');
const support = axis('support', '피해 지원 선택', 'support');
const companion = axis('companion', '함께 쓸 동료');
const first = axis('first', '첫 번째 동료');
const second = axis('second', '두 번째 동료');
const anomaly = axis('anomaly', '이상 동료 선택');

function entryGroup(id, label, mode, axes, picks, extra) {
  return { id, label, mode, axes, picks, ...extra };
}

function normalizedTeam(source, agent, roster) {
  if (!source?.id || !Array.isArray(source.members) || source.members.length !== 3) return null;
  if (new Set(source.members.map(m => m.agentId)).size !== 3 ||
      !source.members.some(m => m.agentId === agent.id) || (source.scope && source.scope !== 'general')) return null;
  const members = source.members.map((member, index) => {
    const identity = roster.get(member.agentId);
    if (!identity || identity.releaseStatus === 'upcoming') return null;
    const { agentId, role } = member;
    const { specialty, element } = identity;
    return { agentId, role, specialty, element, roleKind: roleKind({ agentId, role, specialty }, index) };
  });
  if (members.some(member => member === null)) return null;
  const { id, name, reason, sources, formationNote, bangboo, guideId, recordedScope, recordedRotationId } = source;
  const remielle = members.findIndex(({ agentId }) => agentId === '1581');
  const next = remielle === -1 ? null : members[(remielle + 1) % members.length];
  return {
    id, name, members, reason, sources: sources || [], scope: source.scope || 'general',
    ...(formationNote && { formationNote }), ...(bangboo && { bangboo }), ...(guideId && { guideId }),
    ...(recordedScope && { recordedScope, recordedRotationId }),
    ...(next && { lumen: { agentId: next.agentId, element: next.element } }),
  };
}

function publishedTeams(cards, agent, roster) {
  const rows = new Map();
  const materialized = cards.flatMap(card => card.branches ? card.branches.map(row => row.team) : [card]);
  const add = team => {
    if (team && !rows.has(team.id)) rows.set(team.id, { team, transitions: [] });
  };
  // Keep the authored representative order, including legacy featured choices.
  for (const card of materialized) add(normalizedTeam(card, agent, roster));
  for (const card of materialized) {
    const base = normalizedTeam(card, agent, roster);
    if (!base) continue;
    const options = [...card.members.flatMap(member => member.alternatives || []), ...(card.variants || [])];
    for (const option of options) {
      const registered = option.team || materialized.find(team => team.id === option.teamId);
      // Outside the real loader a fixture may give only explicitly ordered targetMembers.
      // Never manufacture a target from a list of replacement candidates.
      const team = normalizedTeam(registered || (option.targetMembers && {
        id: option.teamId, name: option.teamName, members: option.targetMembers,
        reason: option.condition, sources: option.sources, formationNote: option.formationNote,
      }), agent, roster);
      if (!team || base.id === team.id) continue;
      add(team);
      const { condition, sources, sourceCondition } = option;
      const changes = team.members.flatMap(({ agentId }, index) => base.members[index].agentId === agentId ? [] : [{
        slot: index + 1, fromAgentId: base.members[index].agentId, toAgentId: agentId,
      }]);
      const transitions = rows.get(team.id).transitions;
      if (!transitions.some(row => row.fromTeamId === base.id)) transitions.push({
        fromTeamId: base.id, fromTeamName: base.name, condition, sources: sources || [],
        slots: changes.map(row => row.slot), changes, ...(sourceCondition && { sourceCondition }),
      });
    }
  }
  return [...rows.values()];
}

function remielleGroup(team, mates, has) {
  if (team.id === 'guide-1091-1511-1581') {
    return entryGroup('miyabi-nangong', '미야비 · 남궁우', 'fixed', [], []);
  }
  if (team.id === 'guide-1511-1561-1581') {
    return entryGroup('velina-nangong', '벨리나 · 남궁우', 'fixed', [], []);
  }
  if (!mates.every(member => member.specialty === '이상')) return null;
  if (has('1561')) {
    return entryGroup('velina-anomaly', '벨리나 · 3이상', 'companions', [anomaly],
      [mates.find(({ agentId }) => agentId !== '1561').agentId], { fixedMates: ['1561'] });
  }
  return entryGroup('other-anomaly', '벨리나 없는 3이상', 'companions', [first, second], mates.map(m => m.agentId), { flexible: true });
}

function severianGroup(team, mates) {
  if (team.id === 'guide-1141-1211-1631') return entryGroup('pen-ratio', '관통률 특화', 'fixed', [], []);
  if (team.id === 'guide-1571-1621-1631') return entryGroup('double-stun', '이중 격파', 'fixed', [], []);
  const breaker = mates.find(member => member.roleKind === 'stun');
  const helper = mates.find(member => member.roleKind === 'support');
  return breaker && helper ? entryGroup('stun-support', '격파 + 지원', 'roles', [stun, support], [breaker.agentId, helper.agentId]) : null;
}

function yeGroup(mates, has) {
  if (has('1461')) return entryGroup('assault-swap', '시드와 교대 강공', 'companions', [companion],
    mates.filter(({ agentId }) => agentId !== '1461').map(member => member.agentId), { fixedMates: ['1461'] });
  if (has('1481')) return entryGroup('ultimate', '궁극기 연계', 'companions', [companion],
    mates.filter(({ agentId }) => agentId !== '1481').map(member => member.agentId), { fixedMates: ['1481'] });
  const veil = mates.filter(member => veilProviders.has(member.agentId));
  if (!veil.length) return entryGroup('other', '다른 운용', 'companions', [first, second], mates.map(m => m.agentId), { flexible: true });
  const provider = veil[0];
  const other = mates.find(({ agentId }) => agentId !== provider.agentId);
  const extra = veil.length > 1 ? { alternatePicks: [[other.agentId, provider.agentId]] } : {};
  return entryGroup('veil', '장막 공급', 'roles', [axis('veil', '장막 공급 선택', 'support'), companion],
    [provider.agentId, other.agentId], extra);
}

function robinGroup(mates) {
  const shatter = mates.filter(member => member.specialty === '단조');
  if (shatter.length === 2) return entryGroup('double-shatter', '더블 단조', 'fixed', [], []);
  if (shatter.length !== 1) return null;
  const [primary] = shatter;
  const other = mates.find(member => member !== primary);
  if (other.roleKind === 'stun') return entryGroup('lead-shatter', '주력 단조 선택', 'lead',
    [axis('lead', '주력 단조 선택', 'damage'), stun], [primary.agentId, other.agentId]);
  if (other.roleKind === 'support') return entryGroup('no-stun', '무격파 2지원', 'fixed', [], []);
  return null;
}

function standardGroup(team, viewed, mates) {
  const [firstMember] = team.members;
  // Registered lineups normally place their lead first. A non-attacking first slot
  // is not a license to guess the lead from another member's class or name.
  const primary = firstMember.roleKind === 'damage' ? firstMember : null;
  const attackers = team.members.filter(m => m.roleKind === 'damage');
  const specialists = team.members.filter(m => m.specialty === '이상');
  const shatter = team.members.filter(m => m.specialty === '단조');
  const mateIds = mates.map(m => m.agentId);
  if (specialists.length === 3) {
    return entryGroup('triple-anomaly', '3이상', 'companions', [first, second], mateIds, { flexible: true });
  }
  if (shatter.length === 2) {
    return entryGroup('dual-shatter', '더블 단조', 'companions', [first, second], mateIds, { flexible: true });
  }
  if (primary && primary !== viewed &&
      (!damageSpecialties.has(viewed.specialty) || viewed.roleKind === 'other')) {
    const other = mates.find(m => m !== primary);
    const operation = specialists.length === 2 ? '이상 연계' : attackers.length > 1 ? '복수 딜러 연계' : '';
    return entryGroup('lead', '딜러별 편성', 'lead', [lead, companion], [primary.agentId, other.agentId], { operation });
  }
  const breaker = mates.find(m => m.roleKind === 'stun');
  const helper = mates.find(m => m.roleKind === 'support');
  if (primary === viewed && breaker && helper) return entryGroup('stun-support', '격파 + 지원', 'roles',
    [stun, support], [breaker.agentId, helper.agentId]);
  if (mates.every(m => m.roleKind === 'stun')) return entryGroup('double-stun', '이중 격파', 'companions',
    [first, second], mateIds, { flexible: true });
  if (primary === viewed && mates.every(m => m.roleKind === 'support')) return entryGroup('double-support', '무격파 2지원', 'companions',
    [first, second], mateIds, { flexible: true });
  if (specialists.length === 2) return entryGroup('anomaly', '이상 연계', 'companions', [first, second], mateIds, { flexible: true });
  if (attackers.length > 1) return entryGroup('paired-damage', '복수 딜러 연계', 'companions', [first, second], mateIds, { flexible: true });
  if (primary === viewed && breaker) return entryGroup('stun-partner', '격파 연계', 'roles',
    [stun, companion], [breaker.agentId, mates.find(m => m !== breaker).agentId]);
  if (primary === viewed && helper) return entryGroup('support-partner', '피해 지원 연계', 'roles',
    [support, companion], [helper.agentId, mates.find(m => m !== helper).agentId]);
  // When the registered roles don't identify a principal attacker, keep both actors legible.
  return entryGroup('other', '다른 운용', 'companions', [first, second], mateIds, { flexible: true });
}

const groupOrders = {
  '1581': ['velina-anomaly', 'other-anomaly', 'miyabi-nangong', 'velina-nangong'],
  '1631': ['stun-support', 'double-stun', 'pen-ratio'],
  '1431': ['veil', 'ultimate', 'assault-swap', 'other'],
  '1661': ['lead-shatter', 'double-shatter', 'no-stun'],
};
const generalOrder = ['lead', 'stun-support', 'triple-anomaly', 'anomaly',
  'paired-damage', 'dual-shatter', 'double-stun', 'double-support', 'stun-partner', 'support-partner', 'other'];

function formationCatalog({ agent, cards = [], agents = [] }) {
  const agentId = agent.id;
  const groups = new Map();
  if (agent.releaseStatus === 'upcoming') return { agentId, total: 0, groups: [] };
  const roster = new Map(agents.map(row => [row.id, row]));
  const rows = publishedTeams(cards, agent, roster);
  for (const { team, transitions } of rows) {
    const viewed = team.members.find(m => m.agentId === agentId);
    const mates = team.members.filter(m => m !== viewed);
    const has = id => mates.some(m => m.agentId === id);
    const specialized = agentId === '1581' ? remielleGroup(team, mates, has)
      : agentId === '1631' ? severianGroup(team, mates)
      : agentId === '1431' ? yeGroup(mates, has)
      : agentId === '1661' ? robinGroup(mates)
      : null;
    const chosen = specialized || standardGroup(team, viewed, mates);
    const { id, label, mode, axes, picks, alternatePicks, flexible, note, operation, fixedMates = [] } = chosen;
    if (!groups.has(id)) groups.set(id, { id, label, mode, axes, fixedAgentIds: [agentId, ...fixedMates],
      ...(note && { note }), entries: [] });
    const [option] = transitions;
    groups.get(id).entries.push({
      team, picks, ...(flexible && { flexible }), ...(alternatePicks && { alternatePicks }), ...(operation && { operation }),
      ...(option && { transitions, optionCondition: option.condition, optionSources: option.sources,
        ...(option.sourceCondition && { sourceCondition: option.sourceCondition }), changes: option.changes }),
    });
  }
  const order = [...new Set([...(groupOrders[agentId] || []), ...generalOrder])];
  const priority = id => order.includes(id) ? order.indexOf(id) : order.length;
  return { agentId, total: rows.length, groups: [...groups.values()].sort((a, b) => priority(a.id) - priority(b.id)) };
}

module.exports = { formationCatalog };
