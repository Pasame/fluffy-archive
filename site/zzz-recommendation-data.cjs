const fs = require('node:fs');
const path = require('node:path');

const starterGuideId = 'zzz-first-squad';
const starterIds = ['1081', '1011', '1031'];
const identifier = /^[a-z0-9][a-z0-9_-]*$/i;
const kstDate = /^\d{4}-\d{2}-\d{2}$/;
const kstDateTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\+09:00$/;
const assetPath = /^site\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:avif|webp|png|jpe?g)$/i;

function invalid(at, message) {
  throw new Error(`ZZZ 추천 자료 ${at}: ${message}`);
}

function readJson(file, optional = false) {
  let contents;
  try {
    contents = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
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

function date(value, at) {
  if (typeof value !== 'string' || (!kstDate.test(value) && !kstDateTime.test(value))) {
    invalid(at, '한국 날짜 또는 +09:00이 붙은 한국 시각이 필요합니다.');
  }
  const day = value.slice(0, 10);
  const parsed = new Date(day);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    invalid(at, '실제 달력에 있는 날짜가 필요합니다.');
  }
  return value;
}

function sources(value, at) {
  if (value === undefined) return undefined;
  return list(value, at).map((entry, i) => {
    const ref = `${at}[${i}]`;
    const { label, url } = object(entry, ref);
    if (typeof url !== 'string' || !/^https:\/\//i.test(url) || !URL.canParse(url)) {
      invalid(`${ref}.url`, 'HTTPS 출처 주소가 필요합니다.');
    }
    return { label: string(label, `${ref}.label`), url };
  });
}

function namedCollection(items, name, normalize) {
  const entries = list(items, name).map((item, i) => normalize(object(item, `${name}[${i}]`), `${name}[${i}]`));
  requireUnique(entries.map(entry => entry.id), `${name}.id`);
  return entries;
}

function composition(ids) {
  return [...ids].sort().join('/');
}

function normalizeTeam(team, at, agentId) {
  const members = list(team.members, `${at}.members`).map((value, i) => {
    const slot = `${at}.members[${i}]`;
    const member = object(value, slot);
    const alternatives = list(member.alternatives === undefined ? [] : member.alternatives, `${slot}.alternatives`)
      .map((entry, j) => {
        const option = `${slot}.alternatives[${j}]`;
        const { agentId: replacement, condition } = object(entry, option);
        return { agentId: agentId(replacement, `${option}.agentId`), condition: string(condition, `${option}.condition`) };
      });
    requireUnique(alternatives.map(option => option.agentId), `${slot}.alternatives`);
    return { agentId: agentId(member.agentId, `${slot}.agentId`), role: string(member.role, `${slot}.role`), alternatives };
  });
  const base = members.map(member => member.agentId);
  if (base.length !== 3) invalid(`${at}.members`, '기본 편성은 에이전트 3명이 필요합니다.');
  requireUnique(base, `${at}.members`);
  for (const member of members) {
    if (member.alternatives.some(option => base.includes(option.agentId))) {
      invalid(`${at}.members.alternatives`, '기본 편성의 에이전트를 단독 대체로 다시 넣을 수 없습니다.');
    }
  }

  const variants = list(team.variants === undefined ? [] : team.variants, `${at}.variants`).map((value, i) => {
    const variant = `${at}.variants[${i}]`;
    const { changes, condition } = object(value, variant);
    const replacements = list(changes, `${variant}.changes`).map((entry, j) => {
      const change = `${variant}.changes[${j}]`;
      const { fromAgentId, toAgentId } = object(entry, change);
      if (!base.includes(fromAgentId)) invalid(`${change}.fromAgentId`, '기본 편성 슬롯을 지정하세요.');
      if (fromAgentId === toAgentId) invalid(`${change}.toAgentId`, '다른 에이전트가 필요합니다.');
      return { fromAgentId, toAgentId: agentId(toAgentId, `${change}.toAgentId`) };
    });
    if (replacements.length < 2) invalid(`${variant}.changes`, '연계 교체에는 서로 다른 슬롯 두 개 이상이 필요합니다.');
    requireUnique(replacements.map(change => change.fromAgentId), `${variant}.changes`);
    return { changes: replacements, condition: string(condition, `${variant}.condition`) };
  });
  const results = variants.map(({ changes }, i) => {
    const replacements = new Map(changes.map(change => [change.fromAgentId, change.toAgentId]));
    const result = base.map(member => replacements.get(member) || member);
    requireUnique(result, `${at}.variants[${i}]`);
    return composition(result);
  });
  requireUnique([composition(base), ...results], `${at}.variants`);

  return {
    id: id(team.id, `${at}.id`),
    name: string(team.name, `${at}.name`),
    reason: string(team.reason, `${at}.reason`),
    members,
    ...(variants.length ? { variants } : {}),
    ...(team.guideId !== undefined ? { guideId: id(team.guideId, `${at}.guideId`) } : {}),
    ...(team.sources !== undefined ? { sources: sources(team.sources, `${at}.sources`) } : {}),
  };
}

function normalizeBoss(boss, at) {
  const result = { id: id(boss.id, `${at}.id`), name: string(boss.name, `${at}.name`) };
  for (const key of ['weaknesses', 'resistances', 'tips']) {
    if (boss[key] === undefined) continue;
    result[key] = list(boss[key], `${at}.${key}`).map((value, i) => string(value, `${at}.${key}[${i}]`));
    requireUnique(result[key], `${at}.${key}`);
  }
  if (boss.image !== undefined) {
    if (typeof boss.image !== 'string' || !assetPath.test(boss.image)) invalid(`${at}.image`, '로컬 사이트 이미지 경로가 필요합니다.');
    result.image = boss.image;
  }
  if (boss.sources !== undefined) result.sources = sources(boss.sources, `${at}.sources`);
  return result;
}

function normalizeRotation(rotation, at, bossesById, teamsById, agentsById) {
  const start = rotation.start === undefined ? undefined : date(rotation.start, `${at}.start`);
  const end = rotation.end === undefined ? undefined : date(rotation.end, `${at}.end`);
  if (start && end && (start.slice(0, 10) > end.slice(0, 10) ||
      (start.length > 10 && end.length > 10 && Date.parse(start) >= Date.parse(end)))) {
    invalid(`${at}.end`, '종료는 시작보다 뒤여야 합니다.');
  }
  const encounters = namedCollection(rotation.encounters === undefined ? [] : rotation.encounters, `${at}.encounters`, (encounter, where) => {
    const bossId = id(encounter.bossId, `${where}.bossId`);
    if (!bossesById.has(bossId)) invalid(`${where}.bossId`, `정의되지 않은 보스 ${bossId}`);
    const recommendations = list(encounter.recommendations === undefined ? [] : encounter.recommendations, `${where}.recommendations`)
      .map((value, i) => {
        const ref = `${where}.recommendations[${i}]`;
        const recommendation = object(value, ref);
        const teamId = id(recommendation.teamId, `${ref}.teamId`);
        const team = teamsById.get(teamId);
        if (!team) invalid(`${ref}.teamId`, `정의되지 않은 편성 ${teamId}`);
        if (end && team.members.some(member => agentsById.get(member.agentId).released.slice(0, 10) > end.slice(0, 10))) {
          invalid(`${ref}.teamId`, '회차 종료까지 출시되지 않은 에이전트가 있는 편성입니다.');
        }
        return {
          teamId,
          reason: string(recommendation.reason, `${ref}.reason`),
          ...(recommendation.sources !== undefined ? { sources: sources(recommendation.sources, `${ref}.sources`) } : {}),
        };
      });
    requireUnique(recommendations.map(entry => entry.teamId), `${where}.recommendations`);
    return {
      id: id(encounter.id, `${where}.id`),
      bossId,
      label: string(encounter.label, `${where}.label`),
      ...(encounter.modifier !== undefined ? { modifier: string(encounter.modifier, `${where}.modifier`) } : {}),
      recommendations,
      ...(encounter.sources !== undefined ? { sources: sources(encounter.sources, `${where}.sources`) } : {}),
    };
  });
  return {
    id: id(rotation.id, `${at}.id`),
    mode: string(rotation.mode, `${at}.mode`),
    version: string(rotation.version, `${at}.version`),
    label: string(rotation.label, `${at}.label`),
    ...(start ? { start } : {}),
    ...(end ? { end } : {}),
    encounters,
    ...(rotation.sources !== undefined ? { sources: sources(rotation.sources, `${at}.sources`) } : {}),
  };
}

function loadRecommendations({
  root = path.join(__dirname, '..'),
  docs = readJson(path.join(root, 'site', 'content.json')),
  roster = readJson(path.join(root, 'site', 'zzz-agents.json')),
  data = readJson(path.join(root, 'site', 'zzz-recommendations.json'), true),
} = {}) {
  const input = object(data, 'root');
  if (Object.keys(input).length && !['teams', 'bosses', 'rotations'].some(key => Object.hasOwn(input, key))) {
    invalid('root', 'teams, bosses, rotations 가운데 하나가 필요합니다.');
  }
  const { teams: inputTeams = [], bosses: inputBosses = [], rotations: inputRotations = [] } = input;
  const guides = new Map(docs.filter(doc => doc.game === 'zzz' && doc.kind === 'guide').map(doc => [doc.id, doc]));
  const agentsById = new Map(roster.agents.map(agent => [agent.id, agent]));
  const cutoff = date(roster.verifiedAt, 'roster.verifiedAt').slice(0, 10);
  function agentId(value, at) {
    const agent = agentsById.get(id(value, at));
    if (!agent) invalid(at, `한국 출시 명단에 없는 에이전트 ${value}`);
    if (date(agent.released, `roster.agents.${value}.released`).slice(0, 10) > cutoff) {
      invalid(at, `확인 시점에 미출시인 에이전트 ${value}`);
    }
    return value;
  }

  const teams = namedCollection(inputTeams, 'teams', (team, at) => normalizeTeam(team, at, agentId));
  const compositions = teams.map(team => composition(team.members.map(member => member.agentId)));
  requireUnique(compositions, 'teams.members');
  const guide = guides.get(starterGuideId);
  if (guide && !compositions.includes(composition(starterIds))) {
    teams.push(normalizeTeam({
      id: starterGuideId,
      name: '교활한 토끼굴 입문 편성',
      reason: '엔비로 그로기를 쌓고, 니콜로 방어력을 낮춘 뒤 빌리로 공격합니다.',
      guideId: guide.id,
      members: starterIds.map(agent => ({ agentId: agent, role: agentsById.get(agent)?.specialty })),
    }, '입문 가이드', agentId));
  }
  requireUnique(teams.map(team => team.id), 'teams.id');
  for (const team of teams) {
    if (team.guideId && !guides.has(team.guideId)) invalid(`teams.${team.id}.guideId`, '정의되지 않은 젠레스 가이드');
  }

  const bosses = namedCollection(inputBosses, 'bosses', normalizeBoss);
  const bossesById = new Map(bosses.map(boss => [boss.id, boss]));
  const teamsById = new Map(teams.map(team => [team.id, team]));
  const rotations = namedCollection(inputRotations, 'rotations', (rotation, at) =>
    normalizeRotation(rotation, at, bossesById, teamsById, agentsById));
  return { teams, bosses, rotations };
}

module.exports = { loadRecommendations };
