const fs = require('node:fs');
const path = require('node:path');

const dataPath = 'site/zzz-agent-profiles.json';
const optionId = /^[a-z0-9][a-z0-9_-]*$/i;
const assetPath = /^site\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:avif|webp|png|jpe?g)$/i;
const starterNames = new Map([['1081', '빌리'], ['1011', '엔비'], ['1031', '니콜']]);
const statTiers = [['recommended', '권장'], ['final', '종결']];
const engineRanks = new Set(['S', 'A', 'B']);

function readOptional(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function fail(at, reason) {
  throw new Error(`젠레스 육성 자료 ${at}: ${reason}`);
}

function collection(value, at, normalize) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(at, '배열이 필요합니다.');
  return value.map((row, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail(`${at}[${i}]`, '객체가 필요합니다.');
    return normalize(row, `${at}[${i}]`);
  });
}

function sources(value, at) {
  return collection(value, at, ({ label, url }, where) => {
    if (!text(label) || typeof url !== 'string' || !url.startsWith('https://') || !URL.canParse(url)) {
      fail(where, '출처 이름과 HTTPS 주소가 필요합니다.');
    }
    return { label: text(label), url };
  });
}

function image(root, value, at) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !assetPath.test(value) || !fs.statSync(path.join(root, value), { throwIfNoEntry: false })?.isFile()) {
    fail(at, '존재하는 로컬 이미지가 필요합니다.');
  }
  return value;
}

function strings(value, at) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => !text(item))) fail(at, '텍스트 목록이 필요합니다.');
  return value.map(text);
}

function sourced(rows, at, normalize, { allowUnverified = false, keyOf = value => value.id ?? value.level ?? value.name } = {}) {
  const seen = new Set();
  return collection(rows, at, (record, where) => {
    const references = sources(record.sources, `${where}.sources`);
    if (!references.length || (!allowUnverified && record.verified === false)) return null;
    const value = normalize(record, where);
    const key = keyOf(value);
    if (seen.has(key)) fail(where, `중복 값 ${key}`);
    seen.add(key);
    return { ...value, sources: references };
  }).filter(Boolean);
}

function choice(record, at) {
  if (typeof record.id !== 'string' || !optionId.test(record.id) || !text(record.name) || !text(record.reason)) {
    fail(at, '선택 ID, 이름과 추천 이유가 필요합니다.');
  }
  return { id: record.id, name: text(record.name), reason: text(record.reason), condition: text(record.condition) };
}

function statAnnotations(value, values, at) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(at, '단계별 각주 객체가 필요합니다.');
  return Object.fromEntries(Object.entries(value).map(([key, note]) => {
    const where = `${at}.${key}`;
    if (!Object.hasOwn(values, key)) fail(where, '권장·종결 단계만 각주를 붙일 수 있습니다.');
    if (!values[key] || values[key] === '—') fail(where, '값이 없는 단계에는 각주를 붙일 수 없습니다.');
    if (!text(note)) fail(where, '단계별 각주 설명이 필요합니다.');
    return [key, text(note)];
  }));
}

function normalizeProfile(record, { root, engines, discSets, catalogAssets, agentNames }, at) {
  const overviewSources = sources(record.sources, `${at}.sources`);
  const weaponOptions = sourced(record.weaponOptions, `${at}.weaponOptions`, (option, where) => {
    const engine = engines.get(option.id);
    if (engines.size && (!engine || engine.name !== option.name)) fail(where, 'W-엔진 ID와 카탈로그 이름을 확인하세요.');
    const asset = catalogAssets?.engines?.[option.id];
    if (asset?.path && option.image && asset.path !== option.image) fail(`${where}.image`, 'W-엔진 이미지 목록과 경로가 다릅니다.');
    const ownerLabel = engine?.ownerAgentId ? `${agentNames.get(engine.ownerAgentId)} W-엔진`
      : engine?.ownerAgentId === null ? '공용 W-엔진' : '';
    return { ...choice(option, where), ...(engine?.rank ? { rank: engine.rank } : {}), ownerLabel,
      kind: text(option.kind), detail: text(option.detail), refinement: text(option.refinement),
      image: image(root, asset?.path ?? option.image, `${where}.image`) };
  });
  const discBuilds = sourced(record.discBuilds, `${at}.discBuilds`, (build, where) => {
    const slots = collection(build.slots, `${where}.slots`, (slot, key) => {
      if (!Number.isInteger(slot.slot) || slot.slot < 1 || slot.slot > 6) fail(key, '디스크는 1~6번입니다.');
      const asset = catalogAssets?.discs?.[slot.setId];
      if (asset?.path && slot.image && asset.path !== slot.image) fail(`${key}.image`, '디스크 이미지 목록과 경로가 다릅니다.');
      return { slot: slot.slot, setId: slot.setId, name: text(slot.name), image: image(root, asset?.path ?? slot.image, `${key}.image`), mainStat: text(slot.mainStat),
        substats: strings(slot.substats, `${key}.substats`) };
    }).sort((a, b) => a.slot - b.slot);
    if (new Set(slots.map(slot => slot.slot)).size !== slots.length) fail(`${where}.slots`, '중복 디스크 번호');
    const setItems = [['fourPiece', 4], ['twoPiece', 2]].flatMap(([key, pieces]) => {
      const id = build[key];
      if (id === undefined) return [];
      const set = discSets.get(id);
      if (!set) fail(`${where}.${key}`, `정의되지 않은 디스크 세트 ${id}`);
      const asset = catalogAssets?.discs?.[id];
      return [{ id, name: set.name, pieces, effect: text(set[key]), image: image(root, asset?.path ?? slots.find(slot => slot.setId === id)?.image, `${where}.${key}.image`) }];
    });
    return { ...choice(build, where), sets: strings(build.sets, `${where}.sets`), setItems, slots, substats: strings(build.substats, `${where}.substats`) };
  });
  const cinema = sourced(record.cinema, `${at}.cinema`, (item, where) => {
    const verified = item.verified !== false;
    if (!Number.isInteger(item.level) || item.level < 1 || item.level > 6 || !text(item.name) || (verified && !text(item.effect))) {
      fail(where, 'M1~M6 번호, 이름과 효과가 필요합니다.');
    }
      return { level: item.level, name: text(item.name), effect: verified ? text(item.effect) : null, short: verified ? text(item.short) : '',
      recommended: verified && item.recommended === true && Boolean(text(item.reason)), reason: verified ? text(item.reason) : '' };
  }, { allowUnverified: true }).sort((a, b) => a.level - b.level);
  const stats = sourced(record.stats, `${at}.stats`, (stat, where) => {
    if (Object.hasOwn(stat, 'nearFinal')) fail(where, '권장·종결 단계만 사용할 수 있습니다.');
    const values = Object.fromEntries(statTiers.map(([key]) => [key, text(stat[key])]));
    const hasTarget = Object.values(values).some(value => value && value !== '—');
    const breakpoint = stat.breakpoint === undefined ? undefined
      : { value: text(stat.breakpoint?.value), note: text(stat.breakpoint?.note) };
    if (breakpoint && (hasTarget || !breakpoint.value || breakpoint.value === '—' || !breakpoint.note)) {
      fail(`${where}.breakpoint`, '목표가 없는 스탯에만 발동 조건의 수치와 설명을 함께 적어 주세요.');
    }
    if (!text(stat.name) || (!hasTarget && !breakpoint)) {
      fail(where, '스탯 이름과 확인한 목표가 필요합니다.');
    }
    if (stat.profileId !== undefined && !discBuilds.some(build => build.id === stat.profileId)) fail(where, '목표 스탯과 연결된 디스크 세팅이 없습니다.');
    const calculated = [...new Set(strings(stat.calculated, `${where}.calculated`))];
    if (calculated.some(key => !Object.hasOwn(values, key) || !values[key] || values[key] === '—')) {
      fail(where, '값이 있는 목표 스탯 단계만 자체 계산으로 표시할 수 있습니다.');
    }
    return { name: text(stat.name), profileId: stat.profileId, ...values, breakpoint, condition: text(stat.condition), calculated,
      basis: statAnnotations(stat.basis, values, `${where}.basis`),
      annotations: statAnnotations(stat.annotations, values, `${where}.annotations`),
      inlineConditions: statAnnotations(stat.inlineConditions, values, `${where}.inlineConditions`) };
  }, { keyOf: value => `${value.profileId ?? ''}/${value.name}` });
  const role = overviewSources.length ? text(record.role) : '';
  const skills = overviewSources.length ? strings(record.skills, `${at}.skills`) : [];
  const cinemaNote = cinema.length ? text(record.cinemaNote) : '';
  let summary = overviewSources.length ? text(record.summary) : '';
  const roleSummary = `${role}. 스킬 우선순위는 ${skills.join(' → ')} 순이다.`;
  if (role && skills.length && summary.startsWith(roleSummary)) summary = summary.slice(roleSummary.length).trim();
  if (summary === cinemaNote) summary = '';
  return { role, skills, summary, sources: overviewSources, weaponOptions, discBuilds, cinema, cinemaNote, stats };
}

function loadAgentProfiles({ root = path.join(__dirname, '..'), roster, docs = [],
  data = readOptional(path.join(root, dataPath), { profiles: [] }),
  catalogAssets = readOptional(path.join(root, 'site/zzz-catalog-assets.json'), undefined),
}) {
  if (!data || !Array.isArray(data.profiles)) fail(dataPath, 'profiles 배열이 필요합니다.');
  const known = new Map(roster.agents.map(agent => [agent.id, agent.name]));
  const catalog = { root, catalogAssets, agentNames: known,
    engines: new Map((data.engines ?? []).map((engine, index) => {
      if (engine.rank !== undefined && !engineRanks.has(engine.rank)) fail(`engines[${index}].rank`, 'W-엔진 등급은 S·A·B 중 하나여야 합니다.');
      if (engine.ownerAgentId != null && !known.has(engine.ownerAgentId)) fail(`engines[${index}].ownerAgentId`, '도감에 없는 전용 에이전트입니다.');
      return [engine.gameId, engine];
    })),
    discSets: new Map((data.discSets ?? []).map(set => [set.gameId, set])),
  };
  const profiles = new Map();
  for (const [i, record] of data.profiles.entries()) {
    const at = `profiles[${i}]`;
    const id = record?.agentId;
    if (typeof id !== 'string' || !known.has(id)) fail(at, `도감에 없는 에이전트 ID ${id}`);
    if (record.name !== undefined && record.name !== known.get(id)) fail(at, `도감과 다른 에이전트 이름 ${record.name}`);
    if (profiles.has(id)) fail(at, `중복 에이전트 ID ${id}`);
    const profile = normalizeProfile(record, catalog, at);
    if (data.guideReviewedOnKst) profile.reviewedOn = text(data.guideReviewedOnKst);
    profiles.set(id, profile);
  }

  const guide = docs.find(doc => doc.id === 'zzz-first-squad' && doc.game === 'zzz');
  const equipment = guide?.sections?.find(section => section.title === '첫 강화는 W-엔진과 디스크 주 옵션');
  const tips = [...(equipment?.paragraphs ?? []), ...(equipment?.bullets ?? [])];
  if (guide && equipment) {
    for (const [id, name] of starterNames) {
      if (!known.has(id)) continue;
      const guideTips = tips.filter(tip => tip.includes(name));
      profiles.set(id, { ...profiles.get(id), guideTips, guideId: guide.id });
    }
  }
  return profiles;
}

module.exports = { loadAgentProfiles, statTiers };
