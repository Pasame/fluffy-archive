const fs = require('node:fs');
const path = require('node:path');

const dataPath = 'site/zzz-agent-profiles.json';
const optionId = /^[a-z0-9][a-z0-9_-]*$/i;
const assetPath = /^site\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:avif|webp|png|jpe?g)$/i;
const starterNames = new Map([['1081', '빌리'], ['1011', '엔비'], ['1031', '니콜']]);

function readProfiles(root) {
  const file = path.join(root, dataPath);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { profiles: [] };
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

function sourced(rows, at, normalize) {
  const seen = new Set();
  return collection(rows, at, (record, where) => {
    const references = sources(record.sources, `${where}.sources`);
    if (!references.length || record.verified === false) return null;
    const value = normalize(record, where);
    const key = value.id ?? value.level ?? value.name;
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

function normalizeProfile(record, root, at) {
  const overviewSources = sources(record.sources, `${at}.sources`);
  const weaponOptions = sourced(record.weaponOptions, `${at}.weaponOptions`, (option, where) => ({
    ...choice(option, where), detail: text(option.detail), refinement: text(option.refinement),
    image: image(root, option.image, `${where}.image`),
  }));
  const discBuilds = sourced(record.discBuilds, `${at}.discBuilds`, (build, where) => {
    const slots = collection(build.slots, `${where}.slots`, (slot, key) => {
      if (!Number.isInteger(slot.slot) || slot.slot < 1 || slot.slot > 6) fail(key, '디스크는 1~6번입니다.');
      return { slot: slot.slot, name: text(slot.name), image: image(root, slot.image, `${key}.image`), mainStat: text(slot.mainStat),
        substats: strings(slot.substats, `${key}.substats`) };
    }).sort((a, b) => a.slot - b.slot);
    if (new Set(slots.map(slot => slot.slot)).size !== slots.length) fail(`${where}.slots`, '중복 디스크 번호');
    return { ...choice(build, where), sets: strings(build.sets, `${where}.sets`), slots, substats: strings(build.substats, `${where}.substats`) };
  });
  const cinema = sourced(record.cinema, `${at}.cinema`, (item, where) => {
    if (!Number.isInteger(item.level) || item.level < 1 || item.level > 6 || !text(item.name) || !text(item.effect)) {
      fail(where, 'M1~M6 번호, 이름과 효과가 필요합니다.');
    }
    return { level: item.level, name: text(item.name), effect: text(item.effect),
      recommended: item.recommended === true && Boolean(text(item.reason)), reason: text(item.reason) };
  }).sort((a, b) => a.level - b.level);
  const stats = sourced(record.stats, `${at}.stats`, (stat, where) => {
    if (!text(stat.name) || ![stat.recommended, stat.nearFinal, stat.final].some(text)) {
      fail(where, '스탯 이름과 확인한 목표가 필요합니다.');
    }
    return { name: text(stat.name), recommended: text(stat.recommended), nearFinal: text(stat.nearFinal),
      final: text(stat.final), condition: text(stat.condition) };
  });
  return { summary: overviewSources.length ? text(record.summary) : '', sources: overviewSources, weaponOptions, discBuilds, cinema, stats };
}

function loadAgentProfiles({ root = path.join(__dirname, '..'), roster, docs = [], data = readProfiles(root) }) {
  if (!data || !Array.isArray(data.profiles)) fail(dataPath, 'profiles 배열이 필요합니다.');
  const known = new Set(roster.agents.map(agent => agent.id));
  const profiles = new Map();
  for (const [i, record] of data.profiles.entries()) {
    const at = `profiles[${i}]`;
    const id = record?.agentId;
    if (typeof id !== 'string' || !known.has(id)) fail(at, `도감에 없는 에이전트 ID ${id}`);
    if (profiles.has(id)) fail(at, `중복 에이전트 ID ${id}`);
    profiles.set(id, normalizeProfile(record, root, at));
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

module.exports = { loadAgentProfiles };
