const fs = require('node:fs');
const path = require('node:path');
const lookups = require('./zzz-boss-teams.cjs');

const starterGuideId = 'zzz-first-squad';
const starterIds = ['1081', '1011', '1031'];
const identifier = /^[a-z0-9][a-z0-9_-]*$/i;
const kstDate = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\+09:00)?$/;
const assetPath = /^site\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:avif|webp|png|jpe?g)$/i;
const modes = new Map([['deadly-assault', 'deadly-assault'], ['shiyu-critical', 'shiyu-defense']]);
const bossModeLabels = new Map([['shiyu-defense', '시유 방어전'], ['deadly-assault', '위험한 강습전']]);

function invalid(at, message) {
  throw new Error(`ZZZ 추천 자료 ${at}: ${message}`);
}

function readJson(file, optional = false) {
  let contents;
  try {
    contents = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (optional && error.code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    return JSON.parse(contents);
  } catch (error) {
    invalid(file, error.message);
  }
}

function object(value, at) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(at, '객체가 필요합니다.');
  return value;
}

function list(value, at) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalid(at, '배열이 필요합니다.');
  return value;
}

function string(value, at) {
  if (typeof value !== 'string' || !value.trim()) invalid(at, '값이 있는 문자열이 필요합니다.');
  return value.trim();
}

function id(value, at) {
  if (typeof value !== 'string' || !identifier.test(value)) invalid(at, '문자열 ID가 필요합니다.');
  return value;
}

function requireUnique(values, at) {
  const used = new Set();
  for (const value of values) {
    if (used.has(value)) invalid(at, `중복 값 ${value}`);
    used.add(value);
  }
}

function records(value, at) {
  const rows = list(value, at).map((row, i) => object(row, `${at}[${i}]`));
  requireUnique(rows.map((row, i) => id(row.id, `${at}[${i}].id`)), `${at}.id`);
  return rows;
}

function date(value, at) {
  if (typeof value !== 'string' || !kstDate.test(value)) invalid(at, '한국 날짜 또는 +09:00이 붙은 한국 시각이 필요합니다.');
  const day = value.slice(0, 10);
  const parsed = new Date(day);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    invalid(at, '실제 달력에 있는 날짜가 필요합니다.');
  }
  return value;
}

function timestamp(value, at) {
  if (date(value, at).length === 10) invalid(at, '확인 시각이 필요합니다.');
  return Date.parse(value);
}

function startsBeforeEnd(start, end) {
  if (start.length > 10 && end.length > 10) return Date.parse(start) < Date.parse(end);
  return start.slice(0, 10) <= end.slice(0, 10);
}

function sourceCheckedBy(source, asOf) {
  const checked = source.checkedOnKst;
  if (!checked || !asOf) return true;
  return checked.length === 10 ? checked <= asOf.slice(0, 10) : Date.parse(checked) <= Date.parse(asOf);
}

function composition(team) {
  return team.members.map(member => member.agentId).sort().join('/');
}

function textList(values, at) {
  if (values === null || values === undefined) return values;
  const items = list(values, at).map(value => string(value, at));
  requireUnique(items, at);
  return items;
}

function httpsUrl(value, at) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || !URL.canParse(value)) {
    invalid(at, 'HTTPS 출처 주소가 필요합니다.');
  }
  return value;
}

function resolveSources(data) {
  const all = new Map(records(data.sources, 'sources').map(source => {
    const at = `sources.${source.id}`;
    httpsUrl(source.url, `${at}.url`);
    if (source.checkedOnKst !== undefined) date(source.checkedOnKst, `${at}.checkedOnKst`);
    return [source.id, { ...source, label: string(source.label, `sources.${source.id}.label`) }];
  }));
  return (row, at, asOf) => {
    if (row.sources === undefined) return undefined;
    const ids = list(row.sources, `${at}.sources`);
    requireUnique(ids, `${at}.sources`);
    return ids.map(ref => {
      if (!all.has(ref)) invalid(`${at}.sources`, `정의되지 않은 출처 ${ref}`);
      const source = all.get(ref);
      if (!sourceCheckedBy(source, asOf)) {
        invalid(`${at}.sources`, `확인 기준 이후 출처 ${ref}`);
      }
      return source;
    });
  };
}

function selectBoss(boss, sources) {
  const at = `bosses.${boss.id}`;
  const { gameId, name, variant, variantOf, baseEnemy, counter, affinityNote, image, weaknesses, resistances, contents, contentNote, intelSource } = boss;
  if (image !== undefined && (typeof image !== 'string' || !assetPath.test(image))) {
    invalid(`${at}.image`, '로컬 사이트 이미지 경로가 필요합니다.');
  }
  return {
    id: boss.id, gameId: gameId === undefined ? undefined : id(gameId, `${at}.gameId`),
    name: string(name, `${at}.name`), aliases: textList(boss.aliases, `${at}.aliases`), variant, affinityNote, image,
    variantOf: variantOf === undefined ? undefined : id(variantOf, `${at}.variantOf`),
    baseEnemy: baseEnemy === undefined ? undefined : {
      name: string(baseEnemy?.name, `${at}.baseEnemy.name`),
      source: baseEnemy?.source === undefined ? undefined : httpsUrl(baseEnemy.source, `${at}.baseEnemy.source`),
    },
    weaknesses: textList(weaknesses, `${at}.weaknesses`), resistances: textList(resistances, `${at}.resistances`),
    contents: textList(contents, `${at}.contents`), contentNote,
    intelSource: intelSource === undefined ? undefined : httpsUrl(intelSource, `${at}.intelSource`),
    tips: counter === undefined ? [] : [string(counter, `${at}.counter`)],
    sources: sources(boss, at),
  };
}

function selectBossCodex(value, sources) {
  const at = 'bossCodex';
  const { version, verifiedAt, storyRule } = object(value, at);
  timestamp(verifiedAt, `${at}.verifiedAt`);
  const result = { version: string(version, `${at}.version`), verifiedAt };
  if (storyRule !== undefined) {
    const where = `${at}.storyRule`;
    const { fromVersion, content, weaknesses, resistances, note } = object(storyRule, where);
    result.storyRule = {
      fromVersion: string(fromVersion, `${where}.fromVersion`), content: string(content, `${where}.content`),
      weaknesses: textList(weaknesses, `${where}.weaknesses`), resistances: textList(resistances, `${where}.resistances`),
      note: string(note, `${where}.note`), sources: sources(storyRule, where),
    };
  }
  return result;
}

function selectTeam(team, data, lookups, agents, rotations, sources) {
  const at = `teams.${team.id}`;
  const { id: teamId, scope, rotationId, bangboo } = team;
  if (scope !== 'general' && (scope !== 'rotation' || !rotations.has(rotationId))) invalid(`${at}.scope`, '정의되지 않은 편성 범위 또는 회차입니다.');
  if (scope === 'general' && rotationId !== undefined) invalid(`${at}.rotationId`, '범용 편성에는 회차를 지정할 수 없습니다.');
  const members = list(team.members, `${at}.members`).map((value, i) => {
    const where = `${at}.members[${i}]`;
    const { agentId, role } = object(value, where);
    if (!agents.has(id(agentId, `${where}.agentId`))) invalid(`${where}.agentId`, `미출시 또는 한국 출시 명단에 없는 에이전트 ${agentId}`);
    return { agentId, role: string(role, `${where}.role`), alternatives: [] };
  });
  requireUnique(members.map(member => member.agentId), `${at}.members`);

  const options = lookups.alternativesForTeam(data, teamId);
  requireUnique(options.map(option => option.team?.id), `${at}.alternatives`);
  const variants = [];
  for (const option of options) {
    const other = option.team;
    if (!other) invalid(`${at}.alternatives`, '정의되지 않은 대체 편성입니다.');
    const where = `${at}.alternatives.${other.id}`;
    if (other.scope === 'rotation' && other.rotationId !== rotationId) invalid(where, '같은 회차에서 사용할 수 있는 대체 편성이 필요합니다.');
    if (other.members.some(member => !agents.has(id(member.agentId, where)))) {
      invalid(where, '미출시 또는 확인 기준 이후 에이전트가 있는 대체 편성입니다.');
    }
    const changed = lookups.changedTeamSlots(members, other.members);
    const slots = list(option.slots, `${where}.slots`);
    if (changed.length < 1 || changed.length > 2 || slots.length !== changed.length ||
        changed.some((slot, i) => slots[i] !== slot)) {
      invalid(`${where}.slots`, '대체 슬롯이 두 편성의 실제 차이와 일치해야 합니다.');
    }
    const details = { teamId: other.id, condition: string(option.condition, `${where}.condition`), sources: sources(option, where) };
    if (changed.length === 1) {
      const i = changed[0] - 1;
      members[i].alternatives.push({ ...details, agentId: other.members[i].agentId });
    } else {
      const targetMembers = other.members.map(({ agentId, role }) => ({ agentId, role }));
      const changes = changed.map(slot => ({ fromAgentId: members[slot - 1].agentId, toAgentId: targetMembers[slot - 1].agentId }));
      const reordered = targetMembers.some(({ agentId }, index) => members.some((member, before) =>
        before !== index && member.agentId === agentId));
      variants.push({ ...details, slots: changed, changes, targetMembers, ...(reordered && { reordered }) });
    }
  }
  return {
    id: teamId, name: string(team.name, `${at}.name`), scope, rotationId, reason: string(team.rationale, `${at}.rationale`),
    members, ...(variants.length ? { variants } : {}),
    ...(bangboo === undefined ? {} : { bangboo: {
      gameId: bangboo?.gameId === undefined ? undefined : id(bangboo.gameId, `${at}.bangboo.gameId`),
      name: string(bangboo?.name, `${at}.bangboo.name`),
      condition: string(bangboo?.condition, `${at}.bangboo.condition`), sources: sources(bangboo, `${at}.bangboo`),
    } }),
    sources: sources(team, at),
  };
}

function uniqueSources(...lists) {
  return [...new Map(lists.flatMap(sources => (sources || []).map(source => [source.id, source]))).values()];
}

// A family groups published trios, rather than supplying independent slot candidates.
function agentGuideCatalog(teams, families, rawTeams, resolve, switches) {
  const choices = new Map([...teams.values()].map(team => [team.id, new Map([
    ...team.members.flatMap(member => member.alternatives),
    ...(team.variants || []),
  ].map(option => [option.teamId, option]))]));
  const primaryByTeam = new Map();
  const familiesByPrimary = new Map();
  for (const [index, family] of list(families, 'teamFamilies').entries()) {
    const at = `teamFamilies[${index}]`;
    const { primaryTeamId, variantTeamIds } = object(family, at);
    const primary = teams.get(id(primaryTeamId, at));
    if (primary?.scope !== 'general') invalid(at, '대표 편성은 등록된 범용 편성이어야 합니다.');
    const ids = list(variantTeamIds, at);
    if (!ids.length) invalid(at, '대표 편성에 묶을 대체 편성이 필요합니다.');
    const allIds = [primaryTeamId, ...ids];
    for (const teamId of allIds) {
      if (primaryByTeam.has(teamId)) invalid(at, `여러 번 묶인 편성 ${teamId}`);
      primaryByTeam.set(teamId, primaryTeamId);
    }
    for (const teamId of ids) {
      if (teams.get(teamId)?.scope !== 'general' || !choices.get(primaryTeamId).has(teamId)) {
        invalid(at, `대표 편성의 정확한 교체 자리가 등록되지 않은 범용 편성 ${teamId}`);
      }
    }
    familiesByPrimary.set(primaryTeamId, allIds);
  }
  for (const row of rawTeams) {
    if (row.guideSources === undefined && row.guideFormationNote === undefined) continue;
    const team = teams.get(row.id);
    const extra = resolve({ sources: row.guideSources }, `teams.${row.id}.guideSources`);
    const note = row.guideFormationNote === undefined ? undefined : string(row.guideFormationNote, `teams.${row.id}.guideFormationNote`);
    teams.set(row.id, { ...team, sources: uniqueSources(team.sources, extra), ...(note && { formationNote: note }) });
  }

  const contains = (team, agentId) => team?.members.some(member => member.agentId === agentId);
  function profileTeam(primary, alternatives, family) {
    const members = primary.members.map(({ agentId, role }) => ({ agentId, role, alternatives: [] }));
    const variants = [];
    for (const target of alternatives) {
      const slots = lookups.changedTeamSlots(members, target.members);
      const targetMembers = target.members.map(({ agentId, role }) => ({ agentId, role }));
      const direct = choices.get(primary.id).get(target.id);
      const original = choices.get(family.id).get(target.id);
      const option = {
        teamId: target.id, slots, targetMembers,
        team: target,
        condition: direct?.condition ?? target.reason,
        sources: uniqueSources(direct?.sources ?? original?.sources, target.sources),
        ...(target.formationNote && { formationNote: target.formationNote }),
        ...(!direct && original?.condition && original.condition !== target.reason && {
          sourceCondition: { teamName: family.name, condition: original.condition },
        }),
      };
      if (slots.length === 1) {
        const first = slots[0] - 1;
        members[first].alternatives.push({ ...option, agentId: targetMembers[first].agentId });
      } else {
        const changes = slots.map(slot => ({ fromAgentId: members[slot - 1].agentId, toAgentId: targetMembers[slot - 1].agentId }));
        const reordered = targetMembers.some(({ agentId }, index) => members.some((member, before) =>
          before !== index && member.agentId === agentId));
        variants.push({ ...option, changes, reordered });
      }
    }
    return { ...primary, members, variants };
  }

  const byAgent = new Map();
  for (const family of teams.values()) {
    if (primaryByTeam.has(family.id) && primaryByTeam.get(family.id) !== family.id) continue;
    const pool = (familiesByPrimary.get(family.id) || [family.id]).map(id => teams.get(id));
    const agentIds = new Set(pool.flatMap(team => team.members.map(member => member.agentId)));
    for (const agentId of agentIds) {
      let eligible = pool.filter(team => contains(team, agentId));
      if (!byAgent.has(agentId)) byAgent.set(agentId, []);
      while (eligible.length) {
        const [primary, ...others] = eligible;
        const attached = others.filter(team => lookups.changedTeamSlots(primary.members, team.members).length <= 2);
        eligible = others.filter(team => !attached.includes(team));
        // Keep authored atomic links to other families where the profile agent is still on that team.
        const external = [...choices.get(primary.id).values()].filter(option =>
          !pool.some(team => team.id === option.teamId) && (!families || option.changes) && contains(teams.get(option.teamId), agentId)
        ).map(option => teams.get(option.teamId));
        byAgent.get(agentId).push(profileTeam(primary, [...attached, ...external], family));
      }
    }
  }

  // Existing primary appearances come first, followed by lineups promoted for this agent.
  const promoted = ({ id }) => primaryByTeam.has(id) && primaryByTeam.get(id) !== id;
  for (const cards of byAgent.values()) cards.sort((a, b) => Number(promoted(a)) - Number(promoted(b)));

  for (const choice of records(switches, 'agentTeamChoices')) {
    const at = `agentTeamChoices.${choice.id}`;
    const agentId = id(choice.agentId, `${at}.agentId`);
    const cards = byAgent.get(agentId);
    if (!cards?.length || cards.some(card => card.branches)) invalid(at, '한 에이전트의 범용 편성 선택기 하나만 지원합니다.');
    const teamFor = ref => {
      const team = cards.find(team => team.id === id(ref, at));
      if (!team) invalid(at, `현재 에이전트가 고정된 대표 편성이 필요합니다. ${ref}`);
      return team;
    };
    const branches = list(choice.branches, `${at}.branches`).map(row => {
      const { teamId, label } = object(row, `${at}.branches`);
      return { team: teamFor(teamId), label: string(label, `${at}.branches.label`) };
    });
    if (branches.length !== 2) invalid(at, '주력 에이전트 선택지 두 개가 필요합니다.');
    const [defaultBranch, alternateBranch] = branches;
    const slots = lookups.changedTeamSlots(defaultBranch.team.members, alternateBranch.team.members);
    if (slots.length !== 1) invalid(at, '다른 두 멤버의 순서를 유지하며 주력 한 자리만 바꿔야 합니다.');
    const next = list(choice.nextTeamIds, `${at}.nextTeamIds`).map(teamFor);
    const featured = [...branches.map(({ team }) => team), ...next];
    requireUnique(featured.map(team => team.id), at);
    for (const branch of branches) branch.leadId = branch.team.members[slots[0] - 1].agentId;
    byAgent.set(agentId, [
      { id: choice.id, label: string(choice.label, `${at}.label`), branches },
      ...next, ...cards.filter(team => !featured.includes(team)),
    ]);
  }
  return byAgent;
}

function encounterLabel(battle, mode, at) {
  const position = mode === 'deadly-assault' ? battle.position : battle.frontier;
  if (!Number.isInteger(position) || position < 1) invalid(at, '전투 위치가 필요합니다.');
  if (mode === 'deadly-assault') return `${string(battle.difficulty, at)} ${position}`;
  if (battle.side === 'front' || battle.side === 'back') return `${position}지점 · ${battle.side === 'front' ? '전반' : '후반'}`;
  if (!Number.isInteger(battle.room) || battle.room < 1) invalid(at, '전후반 또는 방을 지정하세요.');
  return `${position}지점 · ${battle.room}번 방`;
}

function rotationTeamSnapshot(team, teams, availableMember, verifiedAt) {
  const permitted = option => {
    const alternative = teams.get(option.teamId);
    return alternative.members.every(availableMember) &&
      [...(option.sources || []), ...(alternative.sources || [])].every(source => sourceCheckedBy(source, verifiedAt));
  };
  let changed = false;
  const members = team.members.map(member => {
    const alternatives = member.alternatives.filter(permitted);
    if (alternatives.length === member.alternatives.length) return member;
    changed = true;
    return { ...member, alternatives };
  });
  const variants = team.variants?.filter(permitted);
  if (!changed && variants?.length === team.variants?.length) return undefined;
  return { ...team, members, ...(variants && { variants }) };
}

// Index the exact options the encounter exposes, not the modern agent guide
// family or an independent combination of per-seat candidates.
function battleReplacementTeams(team, teams) {
  const memberIds = members => members?.map(member => member.agentId);
  const before = memberIds(team.members);
  function check(option, slots) {
    const target = teams.get(option.teamId);
    const after = memberIds(target?.members);
    if (!after || after.length !== 3 || new Set(after).size !== 3) return null;
    if (option.targetMembers && memberIds(option.targetMembers).join('/') !== after.join('/')) return null;
    const changed = lookups.changedTeamSlots(team.members, target.members);
    if (slots.length !== changed.length || slots.some((slot, i) => slot !== changed[i])) return null;
    return { slots, teamId: target.id, newAgents: after.filter(agentId => !before.includes(agentId)), target };
  }
  const singles = team.members.flatMap((member, index) => (member.alternatives || []).flatMap(option => {
    const match = check(option, [index + 1]);
    return match && match.target.members[index].agentId === option.agentId ? [{ ...match, kind: 'single' }] : [];
  }));
  const paired = (team.variants || []).flatMap(option => {
    const target = teams.get(option.teamId);
    if (!target || option.changes?.length !== 2) return [];
    const slots = lookups.changedTeamSlots(team.members, target.members);
    if (slots.length !== 2 || (option.slots && option.slots.join('/') !== slots.join('/')) ||
        slots.some((position, index) => before[position - 1] !== option.changes[index].fromAgentId ||
          target.members[position - 1]?.agentId !== option.changes[index].toAgentId)) return [];
    const match = check(option, slots);
    return match ? [{ ...match, kind: option.reordered ? 'reorder' : 'pair' }] : [];
  });
  return [...singles, ...paired];
}

function selectRotation(rotation, data, lookups, agents, openings, sources, teams, verifiedAt) {
  const at = `rotations.${rotation.id}`;
  const mode = modes.get(rotation.kind);
  if (!mode) invalid(`${at}.kind`, '정의되지 않은 전투 모드입니다.');
  const start = rotation.start === undefined ? undefined : date(rotation.start, `${at}.start`);
  const end = rotation.end === undefined ? undefined : date(rotation.end, `${at}.end`);
  if (start && end && !startsBeforeEnd(start, end)) invalid(`${at}.end`, '종료는 시작보다 뒤여야 합니다.');
  if (!Number.isInteger(rotation.phase) || rotation.phase < 1) invalid(`${at}.phase`, '기수가 필요합니다.');
  const availableMember = ({ agentId }) => {
    const agent = agents.get(agentId);
    return agent && (!end || startsBeforeEnd(openings.get(agentId) || agent.releaseAt || agent.released, end));
  };

  const encounters = rotation.battles.map(battle => {
    const where = `${at}.battles.${battle.id}`;
    const { boss, bossAffinity, effects, recommendations } = lookups.battleGuide(data, rotation.id, battle.id);
    if (!boss && battle.bossId !== null) invalid(`${where}.bossId`, `정의되지 않은 보스 ${battle.bossId}`);
    const battleSources = sources(battle, where);
    requireUnique(battle.effectIds, `${where}.effectIds`);
    const resolvedEffects = effects.map((effect, i) => {
      if (!effect) invalid(`${where}.effectIds`, `이 회차에 정의되지 않은 효과 ${battle.effectIds[i]}`);
      return { ...effect, sources: sources(effect, `${where}.effects.${effect.id}`) };
    });
    requireUnique(battle.recommendations.map(item => item.teamId), `${where}.recommendations`);
    const links = recommendations.map(({ team, reason, evidence, ...link }, i) => {
      const ref = `${where}.recommendations[${i}]`;
      if (!team) invalid(ref, '정의되지 않은 편성입니다.');
      if (team.scope === 'rotation' && team.rotationId !== rotation.id) invalid(ref, '다른 회차의 한정 편성입니다.');
      if (!team.members.every(availableMember)) {
        invalid(ref, '회차 종료까지 출시되지 않은 에이전트가 있는 편성입니다.');
      }
      if (!['clear', 'guide', 'interaction'].includes(evidence)) invalid(`${ref}.evidence`, '정의되지 않은 추천 근거입니다.');
      let support = sources(link, ref);
      if (!support?.length) {
        if (evidence !== 'interaction') invalid(`${ref}.sources`, '추천의 직접 출처가 필요합니다.');
        support = [...new Set([...(battleSources ?? []), ...(sources(team, `teams.${team.id}`) ?? [])])];
      }
      const teamSnapshot = rotationTeamSnapshot(teams.get(team.id), teams, availableMember, verifiedAt);
      return { teamId: team.id, reason: string(reason, `${ref}.reason`), evidence, sources: support,
        ...(teamSnapshot && { teamSnapshot }) };
    });
    const { id, bossId, modifier, score, effectMode, recommendedAttributes, resistances, otherEnemies, frontier, position, difficulty, room } = battle;
    return {
      id, bossId, label: encounterLabel(battle, mode, where), modifier, score, effectMode,
      frontier, position, difficulty, room, bossAffinity, affinityVerified: battle.affinity != null,
      affinitySources: battle.affinity == null ? undefined : battleSources,
      recommendedAttributes: textList(recommendedAttributes, `${where}.recommendedAttributes`),
      resistances: textList(resistances, `${where}.resistances`), otherEnemies: textList(otherEnemies, `${where}.otherEnemies`),
      effects: resolvedEffects, recommendations: links, sources: battleSources,
    };
  });
  return {
    id: rotation.id, mode, version: string(rotation.version, `${at}.version`),
    label: `제${rotation.phase}기`, phase: rotation.phase,
    ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }),
    encounters, sources: sources(rotation, at),
  };
}

function loadRecommendations({
  root = path.join(__dirname, '..'),
  docs = readJson(path.join(root, 'site', 'content.json')),
  roster = readJson(path.join(root, 'site', 'zzz-agents.json')),
  data,
  atlasData = data === undefined ? readJson(path.join(root, 'site', 'zzz-boss-atlas-rotations.json'), true) : undefined,
} = {}) {
  if (data === undefined) data = readJson(path.join(root, 'site', 'zzz-boss-teams.json'), true);
  const guide = docs.find(doc => doc.id === starterGuideId && doc.game === 'zzz' && doc.kind === 'guide');
  const rosterTime = timestamp(roster.verifiedAt, 'roster.verifiedAt');
  const agents = new Map(roster.agents.map(agent => [agent.id, agent]));
  const result = { teams: [], bosses: [], rotations: [] };

  if (data !== undefined) {
    object(data, 'root');
    const resolve = resolveSources(data);
    const verifiedAt = data.verifiedAt ?? roster.verifiedAt;
    const cutoff = timestamp(verifiedAt, 'verifiedAt');
    const cutoffDate = verifiedAt.slice(0, 10);
    const generalVerifiedAt = data.generalVerifiedAt ?? verifiedAt;
    const generalCutoff = timestamp(generalVerifiedAt, 'generalVerifiedAt');
    if (generalCutoff < cutoff) {
      invalid('generalVerifiedAt', '범용 편성 확인 시각이 전투 확인 시각보다 빠릅니다.');
    }
    const sources = (row, at) => resolve(row, at, verifiedAt);
    const generalSources = (row, at) => resolve(row, at, generalVerifiedAt);
    const openings = new Map();
    for (const opening of list(data.openingsOnCutoffDate, 'openingsOnCutoffDate')) {
      const at = `openingsOnCutoffDate.${opening.agentId}`;
      timestamp(opening.at, at);
      if (openings.has(opening.agentId) || opening.at.slice(0, 10) !== cutoffDate ||
          agents.get(opening.agentId)?.released !== cutoffDate) invalid(at, '확인 당일의 고유한 도감 개방 시각이 필요합니다.');
      openings.set(opening.agentId, opening.at);
    }
    const availableAt = (time, day) => new Map([...agents].filter(([agentId, agent]) => {
      if (agent.releaseStatus === 'upcoming') return false;
      const exact = openings.get(agentId) || agent.releaseAt;
      if (exact) return Date.parse(exact) <= time;
      return agent.released < day || (agent.released === day && rosterTime <= time);
    }));
    const available = availableAt(cutoff, cutoffDate);
    const rosterCutoff = generalCutoff < rosterTime ? generalVerifiedAt : roster.verifiedAt;
    const generalAvailable = availableAt(Math.min(generalCutoff, rosterTime), rosterCutoff.slice(0, 10));
    const raw = {
      teams: records(data.teams, 'teams'),
      bosses: records(data.bosses, 'bosses'),
      rotations: records(data.rotations, 'rotations').map(rotation => ({
        ...rotation,
        effects: records(rotation.effects, `rotations.${rotation.id}.effects`),
        battles: records(rotation.battles, `rotations.${rotation.id}.battles`).map(battle => ({
          ...battle, effectIds: list(battle.effectIds, 'effectIds'), recommendations: list(battle.recommendations, 'recommendations'),
        })),
      })),
    };
    const rotationIds = new Set(raw.rotations.map(rotation => rotation.id));
    requireUnique([...raw.teams, ...raw.bosses, ...raw.rotations, ...raw.rotations.flatMap(rotation => rotation.battles)]
      .map(row => row.id), '공유 ID');
    for (const team of raw.teams) {
      const at = `teams.${team.id}.members`;
      const members = list(team.members, at);
      if (members.length !== 3) invalid(at, '기본 편성은 에이전트 3명이 필요합니다.');
      members.forEach((member, i) => object(member, `${at}[${i}]`));
      list(team.alternatives, `teams.${team.id}.alternatives`).forEach((option, i) => object(option, `teams.${team.id}.alternatives[${i}]`));
      if (team.generalGuide !== undefined) {
        const where = `teams.${team.id}.generalGuide`;
        const guide = object(team.generalGuide, where);
        if (team.scope !== 'rotation' || !list(guide.sources, where).length) invalid(where, '회차 편성에는 별도의 범용 공략 근거가 필요합니다.');
      }
    }
    const currentTeams = { teams: raw.teams.map(lookups.generalTeam).filter(Boolean) };
    result.teams = raw.teams.map(team => team.scope === 'general'
      ? selectTeam(team, currentTeams, lookups, generalAvailable, rotationIds, generalSources)
      : selectTeam(team, raw, lookups, available, rotationIds, sources));
    requireUnique(result.teams.map(composition), 'teams.members');
    result.bosses = raw.bosses.map(boss => selectBoss(boss, sources));
    if (data.bossCodex !== undefined) result.bossCodex = selectBossCodex(data.bossCodex, sources);
    const teams = new Map(result.teams.map(team => [team.id, team]));
    const currentViews = new Map(currentTeams.teams.map(row => {
      const recorded = teams.get(row.id);
      if (recorded.scope === 'general') return [row.id, recorded];
      const general = selectTeam(row, currentTeams, lookups, generalAvailable, rotationIds, generalSources);
      return [row.id, { ...general, recordedScope: recorded.scope, recordedRotationId: recorded.rotationId }];
    }));
    result.agentGuideTeams = agentGuideCatalog(currentViews, data.teamFamilies, currentTeams.teams, generalSources, data.agentTeamChoices);
    result.rotations = raw.rotations.map(rotation => selectRotation(rotation, raw, lookups, available, openings, sources, teams, verifiedAt));
    result.verifiedAt = verifiedAt;
    if (atlasData !== undefined) {
      const at = 'bossAtlas';
      object(atlasData, at);
      const atlasTime = timestamp(atlasData.verifiedAt, at + '.verifiedAt');
      if (atlasTime < cutoff) invalid(at, '도감 추가 자료는 기존 전투 자료보다 오래될 수 없습니다.');
      const atlasResolve = resolveSources({ sources: [...list(data.sources, 'sources'), ...list(atlasData.sources, at + '.sources')] });
      const atlasSources = (row, label) => atlasResolve(row, label, atlasData.verifiedAt);
      const atlasBosses = records(atlasData.bosses, at + '.bosses');
      const atlasRotations = records(atlasData.rotations, at + '.rotations').map(rotation => ({
        ...rotation, effects: records(rotation.effects, at + '.effects'),
        battles: records(rotation.battles, at + '.battles').map(battle => ({
          ...battle, effectIds: list(battle.effectIds, 'effectIds'), recommendations: list(battle.recommendations, 'recommendations'),
        })),
      }));
      const combined = { ...raw, bosses: [...raw.bosses, ...atlasBosses], rotations: [...raw.rotations, ...atlasRotations] };
      requireUnique([...combined.teams, ...combined.bosses, ...combined.rotations, ...combined.rotations.flatMap(rotation => rotation.battles)]
        .map(row => row.id), at + '.id');
      requireUnique(combined.bosses.map(boss => boss.gameId).filter(Boolean), at + '.gameId');
      result.bosses.push(...atlasBosses.map(boss => selectBoss(boss, atlasSources)));
      for (const rotation of atlasRotations) {
        // Updating another mode must not admit later substitutions into a reviewed encounter.
        const asOf = rotation.verifiedAt ?? atlasData.verifiedAt;
        const key = `${at}.rotations.${rotation.id}.verifiedAt`;
        const time = timestamp(asOf, key);
        if (time > atlasTime) invalid(key, '회차 확인 시각이 도감 확인 시각보다 늦습니다.');
        const rosterAt = availableAt(time, asOf.slice(0, 10));
        const sourcesAt = (row, label) => atlasResolve(row, label, asOf);
        result.rotations.push(selectRotation(rotation, combined, lookups, rosterAt, openings, sourcesAt, teams, asOf));
      }
      if (data.bossCodex) result.bossCodex = selectBossCodex({
        ...data.bossCodex, version: atlasData.version, verifiedAt: atlasData.verifiedAt,
      }, atlasSources);

      const bossById = new Map(result.bosses.map(boss => [boss.id, boss]));
      const encounters = new Map(result.rotations.flatMap(rotation => rotation.encounters.map(encounter => [encounter.id, encounter])));
      for (const evidence of records(atlasData.encounterAffinities, at + '.encounterAffinities')) {
        const where = at + '.encounterAffinities.' + evidence.id;
        const battle = encounters.get(evidence.id);
        if (!battle?.bossId || battle.bossId !== evidence.bossId) invalid(where, '기존 전투의 동일 보스가 필요합니다.');
        const sources = atlasSources(evidence, where);
        if (!sources?.length) invalid(where, '실제 회차 상성 근거가 필요합니다.');
        battle.bossAffinity = {
          weaknesses: textList(evidence.weaknesses, where + '.weaknesses'),
          resistances: textList(evidence.resistances, where + '.resistances'),
        };
        battle.affinityVerified = true;
        battle.affinitySources = sources;
        battle.sources = uniqueSources(battle.sources, sources);
      }
      result.bossHistory = list(atlasData.historyAppearances, at + '.historyAppearances').map((value, index) => {
        const where = at + '.historyAppearances[' + index + ']';
        const evidence = object(value, where);
        const bossId = id(evidence.bossId, where);
        const sources = atlasSources(evidence, where);
        if (!bossById.has(bossId) || (evidence.gameId !== undefined && bossById.get(bossId).gameId !== id(evidence.gameId, where)) ||
            !bossModeLabels.has(evidence.mode) || !sources?.length) {
          invalid(where, '도감 개체 및 출현 기록이 필요합니다.');
        }
        return { bossId, mode: evidence.mode, sources };
      });
    }

    result.bossHistory ??= [];
    const historyByBoss = new Map();
    const verifiedModes = new Map();
    function verifyMode(bossId, mode) {
      if (!bossId || !bossModeLabels.has(mode)) return;
      if (!verifiedModes.has(bossId)) verifiedModes.set(bossId, new Set());
      verifiedModes.get(bossId).add(bossModeLabels.get(mode));
    }
    for (const record of result.bossHistory) {
      verifyMode(record.bossId, record.mode);
      if (!historyByBoss.has(record.bossId)) historyByBoss.set(record.bossId, []);
      historyByBoss.get(record.bossId).push(...record.sources);
    }
    for (const rotation of result.rotations) for (const encounter of rotation.encounters) verifyMode(encounter.bossId, rotation.mode);
    const assertedLabels = [...bossModeLabels.values()];
    for (const boss of result.bosses) {
      const known = verifiedModes.get(boss.id) ?? new Set();
      // An older card may still say no stage is known after an encounter was verified.
      if (known.size && !boss.contents?.length) delete boss.contentNote;
      if (boss.contents !== undefined || known.size) {
        boss.contents = [...new Set([...(boss.contents ?? []).filter(label => !assertedLabels.includes(label)), ...known])];
      }
      if (historyByBoss.has(boss.id)) boss.sources = uniqueSources(boss.sources, historyByBoss.get(boss.id));
    }
  }

  if (guide && !result.teams.some(team => composition(team) === [...starterIds].sort().join('/'))) {
    if (result.teams.some(team => team.id === starterGuideId)) invalid('teams.id', `중복 값 ${starterGuideId}`);
    const starter = {
      id: starterGuideId, name: '교활한 토끼굴 입문 편성', scope: 'general', guideId: guide.id,
      reason: string(guide.summary, starterGuideId).split(/(?<=\.)\s/, 1)[0],
      ...(guide.sources?.length ? { sources: guide.sources } : {}),
      members: starterIds.map(agentId => {
        const agent = agents.get(agentId);
        if (!agent) invalid(starterGuideId, `한국 출시 명단에 없는 에이전트 ${agentId}`);
        return { agentId, role: agent.specialty, alternatives: [] };
      }),
    };
    result.teams.push(starter);
    result.agentGuideTeams ??= new Map();
    for (const agentId of starterIds) {
      const cards = result.agentGuideTeams.get(agentId) || [];
      result.agentGuideTeams.set(agentId, [...cards, starter]);
    }
  }
  return result;
}

module.exports = { loadRecommendations, battleReplacementTeams };
