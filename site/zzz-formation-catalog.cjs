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
const windPartner = axis('wind-partner', '난류 동료 선택');

const leadFamily = (id, label, primary, mates, extra) => entryGroup(id, label, 'lead',
  [lead, companion], [primary.agentId, mates.find(member => member !== primary).agentId], extra);
const companionFamily = (id, label, mates, extra) => entryGroup(id, label, 'companions', [first, second],
  mates.map(member => member.agentId), { flexible: true, ...extra });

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

function remielleHypercarry(viewed) {
  return entryGroup('remielle-hypercarry', '레미엘 휘광 집중', 'fixed', [], [], {
    fixedMates: ['1411', '1511', '1581'].filter(id => id !== viewed), operation: '고투자 실전 예시',
    note: '남궁우·유즈하를 쓴 고투자 실전 예시입니다. 다른 이상이나 같은 진영 동료가 없어 레미엘의 추가 능력이 발동하지 않습니다.',
  });
}

function remielleGroup(team, mates, has) {
  const triple = mates.every(member => member.specialty === '이상');
  const variant = has('1511') && !triple ? '2이상 + 격파' : '';
  if (team.id === 'guide-1411-1511-1581') {
    return remielleHypercarry('1581');
  }
  if (has('1561') && (triple || team.id === 'guide-1511-1561-1581')) {
    return entryGroup('remielle-vortex', '풍화·난류', 'companions', [windPartner],
      [mates.find(({ agentId }) => agentId !== '1561').agentId], {
        fixedMates: ['1561'], operation: variant,
        note: '레미엘과 벨리나를 유지합니다. 벨리나의 풍화와 다른 속성 이상을 이어 난류를 일으킵니다.',
      });
  }
  if ((triple && mates[0].element !== mates[1].element) || team.id === 'guide-1091-1511-1581') {
    return companionFamily('remielle-disorder', '혼돈·변이', mates, {
      operation: variant, findBy: '동료로 편성 찾기',
      note: '벨리나 없이 서로 다른 속성의 이상을 잇습니다. 미야비·남궁우는 등록된 2이상 + 격파 변형입니다.',
    });
  }
  return null;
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

function mechanicsGroup(team, viewed, mates, primary, canPickLead, specialists) {
  const includes = agentId => team.members.some(member => member.agentId === agentId);
  const fixed = ids => ids.filter(id => id !== viewed.agentId);
  const forRoles = (id, label, extra) => canPickLead ? leadFamily(id, label, primary, mates, extra)
    : companionFamily(id, label, mates, extra);

  if (team.id === 'guide-1411-1511-1581') return remielleHypercarry(viewed.agentId);
  // AOD's actual pair of linked formations uses a distinct fixed core. A
  // character sharing the faction does not by itself establish this operation.
  if (team.id === 'angels' || team.id === 'aria-yuzuha') {
    const fixedMates = fixed(['1501', '1511']);
    const selectable = mates.filter(({ agentId }) => !fixedMates.includes(agentId));
    return entryGroup('aod-aria', '응원 에너지', selectable.length ? 'companions' : 'fixed',
      selectable.length ? [companion] : [], selectable.map(m => m.agentId), {
        operation: team.id === 'angels' ? 'AOD 3인' : '유즈하 교체',
        fixedMates, note: '아리아·남궁우를 유지합니다. 등록된 수나·유즈하 편성마다 장막을 여는 요원이 다릅니다.',
      });
  }
  if (includes('1561') && specialists.length > 1 && specialists.some(member => member.agentId !== '1561' && member.element !== '바람')) {
    return forRoles('wind-vortex', '풍화·난류', { fixedMates: fixed(['1561']) });
  }
  if (includes('1431') && includes('1461')) {
    return forRoles('swap-assault', '교대 강공', { fixedMates: fixed(['1431', '1461']) });
  }
  if (includes('1431') && includes('1481')) {
    return forRoles('ye-ultimate', '궁극기 연계', { fixedMates: fixed(['1431', '1481']) });
  }
  if (includes('1431') && team.members.some(member => veilProviders.has(member.agentId))) {
    return forRoles('veil-support', '장막 연계', { fixedMates: fixed(['1431']) });
  }
  if (primary?.role.includes('여진') && team.members.some(member => member !== primary && member.role.includes('여진'))) {
    return forRoles('aftershock', '여진 연계');
  }
  // Double Shatter and no-stun double support are independent constructions,
  // even when a teammate also happens to provide Sharpness or Lesion support.
  if (primary?.specialty === '단조' && team.members.some(member => member !== primary && /절상 피해 지원|예리 회복/.test(member.role)) &&
      team.members.filter(member => member.specialty === '단조').length === 1 &&
      team.members.filter(member => member.roleKind === 'support').length !== 2) {
    return forRoles('shatter-support', '단조 · 예리·절상 지원');
  }
  if (primary?.specialty === '명파' && team.members.some(member => member !== primary && /관입(력)?(·[^ ]+)? 지원|앞자리 관입력|명파 지원/.test(member.role))) {
    return forRoles('rupture-support', '명파 · 관입 지원');
  }
  if (primary?.agentId === '1291' && primary.role.includes('결산') && team.members.filter(m => m.roleKind === 'stun').length === 2) {
    return forRoles('finale-stun', '결산 · 이중 격파', { fixedMates: fixed(['1291']) });
  }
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
  const canPickLead = primary && primary !== viewed && (!damageSpecialties.has(viewed.specialty) || viewed.roleKind === 'other');
  const mechanics = mechanicsGroup(team, viewed, mates, primary, canPickLead, specialists);
  if (mechanics) return mechanics;
  if (specialists.length === 3) {
    return companionFamily('triple-anomaly', '3이상', mates);
  }
  if (shatter.length === 2) {
    return companionFamily('dual-shatter', '더블 단조', mates);
  }
  if (canPickLead) {
    if (specialists.length === 2) return leadFamily('anomaly', '이상 연계', primary, mates);
    if (attackers.length > 1) return leadFamily('paired-damage', '복수 딜러 연계', primary, mates);
    if (team.members.filter(member => member.roleKind === 'stun').length === 2) {
      return leadFamily('double-stun', '이중 격파', primary, mates);
    }
    if (team.members.filter(member => member.roleKind === 'support').length === 2) {
      return leadFamily('double-support', '무격파 2지원', primary, mates);
    }
    if (team.members.some(member => member.roleKind === 'stun') && team.members.some(member => member.roleKind === 'support')) {
      return leadFamily('stun-support', '격파 + 지원', primary, mates);
    }
    return leadFamily('lead', '딜러별 편성', primary, mates);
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
  '1581': ['remielle-vortex', 'remielle-disorder', 'remielle-hypercarry'],
  '1631': ['stun-support', 'double-stun', 'pen-ratio'],
  '1431': ['veil', 'ultimate', 'assault-swap', 'other'],
  '1661': ['lead-shatter', 'double-shatter', 'no-stun'],
};
const generalOrder = ['aod-aria', 'aftershock', 'wind-vortex', 'swap-assault', 'ye-ultimate', 'veil-support',
  'rupture-support', 'shatter-support', 'finale-stun',
  'stun-support', 'triple-anomaly', 'anomaly', 'paired-damage', 'dual-shatter', 'double-stun', 'double-support', 'lead',
  'stun-partner', 'support-partner', 'remielle-hypercarry', 'other'];

function formationCatalog({ agent, cards = [], agents = [] }) {
  const agentId = agent.id;
  const groups = new Map();
  if (agent.releaseStatus === 'upcoming') return { agentId, total: 0, groups: [] };
  const roster = new Map(agents.map(row => [row.id, row]));
  const rows = publishedTeams(cards, agent, roster);
  const modes = new Map();
  const assignments = [];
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
    const familyModes = modes.get(chosen.id) || new Set();
    familyModes.add(chosen.mode);
    modes.set(chosen.id, familyModes);
    assignments.push({ team, transitions, mates, chosen });
  }
  for (const { team, transitions, mates, chosen } of assignments) {
    // If the viewed agent alternates between lead and support in one mechanic,
    // keep one operation and offer a neutral companion finder instead of guessing.
    const classification = modes.get(chosen.id).size === 1 ? chosen : companionFamily(chosen.id, chosen.label, mates, {
      fixedMates: chosen.fixedMates, operation: chosen.operation, note: chosen.note, findBy: '동료로 편성 찾기',
    });
    const { id, label, mode, axes, picks, alternatePicks, flexible, note, operation, findBy, fixedMates = [] } = classification;
    const locked = mode === 'fixed' ? mates.map(({ agentId }) => agentId) : fixedMates;
    if (!groups.has(id)) groups.set(id, { id, label, mode, axes, fixedAgentIds: [agentId, ...locked],
      ...(note && { note }), ...(findBy && { findBy }), entries: [] });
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

// The catalog and ownership finder must link to exactly the same formations.
// A guide can classify a team differently for each member. Use its first slot
// for the shared tag, but preserve all three characters in their original order.
function guideLineups(agents, recommendations) {
  const teams = new Map();
  for (const agent of agents) {
    const cards = recommendations?.agentGuideTeams?.get(agent.id);
    if (!cards?.length) continue;
    for (const group of formationCatalog({ agent, cards, agents }).groups) {
      for (const { team } of group.entries) {
        if (teams.has(team.id) && agent.id !== team.members[0].agentId) continue;
        teams.set(team.id, { ...team, tag: group.label, guideAgent: agent.id });
      }
    }
  }
  const orders = new Set();
  return [...teams.values()].filter(team => {
    const key = team.members.map(m => m.agentId).join(',');
    if (orders.has(key)) return false;
    orders.add(key);
    return true;
  });
}

module.exports = { formationCatalog, guideLineups };
