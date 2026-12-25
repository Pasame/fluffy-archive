const fs = require('node:fs');
const path = require('node:path');
const { characterCard, characterCatalogContent, characterClassification, characterRelease, characterRarityStars } = require('./character-catalog.cjs');
const { partyFinderLink, profileHeading, profileNavigation, profileOperations, profileEquipmentSlot, profileSubstats, profileReferences, targetTable, tierLabels } = require('./character-guide.cjs');
const { weaponIdentity } = require('./weapon-card.cjs');
const { skillGuide } = require('./skill-guide.cjs');
const { verifiedEquipment, verifiedPartyData, verifiedFlows, verifiedSetReason, verifiedTriggerComparison } = require('./verified-guides.cjs');
const { energyGuide, guides: energyGuides } = require('./genshin-energy.cjs');
const { partyBrowser, partyGroups } = require('./party-browser.cjs');
const { familyInfo, visibleMethods, displayTitle } = require('./party-facets.cjs');
const { gameCatalog } = require('./game-catalog.cjs');

const facetsInOrder = ['element', 'path', 'rarity'];
const sections = {
  stats: { id: 'targets', label: '목표 스탯' },
  weapons: { id: 'weapons', label: '추천 무기' },
  equipment: { id: 'equipment', label: '추천 장비' },
  operations: { id: 'operations', label: '기본 운영' },
  upgrades: { id: 'upgrades', label: '성장 단계' },
  teams: { id: 'parties', label: '추천 편성' },
};
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const byName = new Intl.Collator('ko').compare;
const profilePath = (game, character) => `games/${game}/characters/${character}/index.html`;

function invalid(where, message) {
  throw new Error(`Registered catalog ${where}: ${message}`);
}

function object(value, where) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(where, '객체가 필요합니다.');
  return value;
}

function list(value, where, { nonempty = false, optional = false } = {}) {
  if (value === undefined && optional) return [];
  if (!Array.isArray(value) || (nonempty && !value.length)) invalid(where, '목록을 확인하세요.');
  return value;
}

function text(value, where, optional = false) {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || !value.trim()) invalid(where, '비어 있지 않은 문자열이 필요합니다.');
  return value.trim();
}

function ownId(value, where) {
  if (typeof value !== 'string' || !slug.test(value)) invalid(where, '경로에 쓸 수 있는 소문자 ID가 필요합니다.');
  return value;
}

function unique(rows, where, key = row => row.id) {
  const keys = new Set();
  for (const row of rows) {
    const id = key(row);
    if (keys.has(id)) invalid(where, `중복 값 ${id}`);
    keys.add(id);
  }
  return rows;
}

function references(value, where, optional = false) {
  const rows = list(value, where, { nonempty: !optional, optional }).map((entry, index) => {
    const at = `${where}[${index}]`;
    const { label, url } = object(entry, at);
    let target;
    try { target = new URL(url); } catch { invalid(at, '출처 URL이 유효하지 않습니다.'); }
    if (target.protocol !== 'https:' || target.username || target.password) invalid(at, '출처는 인증정보 없는 HTTPS 주소여야 합니다.');
    return { label: text(label, at), url: target.href };
  });
  return unique(rows, where, row => row.url);
}

function readAsset(root) {
  const known = new Set();
  const realRoot = fs.realpathSync(root);
  return (value, where, optional = false) => {
    if (value === undefined && optional) return '';
    if (typeof value !== 'string' || !/^site\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:avif|png|jpe?g|webp|svg)$/i.test(value)) {
      invalid(where, 'site/assets 아래의 로컬 이미지가 필요합니다.');
    }
    if (!known.has(value)) {
      try {
        const absolute = path.join(root, ...value.split('/'));
        const real = fs.realpathSync(absolute);
        const relative = path.relative(realRoot, real);
        if (!relative || relative.split(path.sep).includes('..') || path.isAbsolute(relative) || !fs.statSync(absolute).isFile() ||
            relative.split(path.sep).join('/') !== value) invalid(where, `경로와 대소문자를 확인하세요: ${value}`);
      } catch (error) {
        if (error.message?.startsWith('Registered catalog')) throw error;
        invalid(where, `이미지를 찾을 수 없습니다: ${value}`);
      }
      known.add(value);
    }
    return value;
  };
}

function snippets(value, where) {
  return unique(list(value, where, { optional: true }).map(entry => text(entry, where)), where, String);
}

function named(row, where) {
  const { id, name } = object(row, where);
  return { id: ownId(id, where), name: text(name, where) };
}

function statRows(value, where) {
  return unique(list(value, where, { optional: true }).map((row, index) => {
    const at = `${where}[${index}]`;
    const { name, condition, notes, calculated } = object(row, at);
    if (Object.hasOwn(row, 'nearFinal')) invalid(at, '권장·종결만 입력하세요.');
    const tiers = Object.fromEntries(Object.keys(tierLabels).map(key => [key, text(row[key], `${at}.${key}`, true)]));
    const breakpoint = row.breakpoint === undefined ? null : {
      value: text(object(row.breakpoint, at).value, `${at}.breakpoint.value`),
      note: text(row.breakpoint.note, `${at}.breakpoint.note`),
    };
    if (!breakpoint && !Object.values(tiers).some(value => value && value !== '—')) invalid(at, '확인된 목표 수치가 필요합니다.');
    const details = notes === undefined ? {} : object(notes, at);
    const inline = row.inlineConditions === undefined ? {} : object(row.inlineConditions, at);
    const computed = snippets(calculated, `${at}.calculated`);
    for (const key of [...Object.keys(details), ...Object.keys(inline), ...computed]) {
      if (!Object.hasOwn(tierLabels, key) || !tiers[key] || tiers[key] === '—') invalid(at, `목표 수치가 없는 단계 ${key}`);
    }
    return {
      name: text(name, at), ...tiers, breakpoint, condition: text(condition, at, true),
      notes: Object.fromEntries(Object.entries(details).map(([key, value]) => [key, text(value, at)])),
      inlineConditions: Object.fromEntries(Object.entries(inline).map(([key, value]) => [key, text(value, at)])),
      calculated: computed, sources: references(row.sources, `${at}.sources`),
    };
  }), where, row => row.name);
}

function skillEntry(value, where, icons) {
  if (value === undefined) return null;
  const row = object(value, where);
  const item = (entry, at) => {
    const { key, icon, label, condition, detail } = object(entry, at);
    const id = ownId(key, at);
    const asset = icon === undefined ? id : ownId(icon, at);
    if (!Object.hasOwn(icons, asset)) invalid(at, `등록되지 않은 스킬 이미지 ${asset}`);
    return { key: id, icon: asset, label: text(label, at),
      condition: text(condition, at, true), detail: text(detail, at, true) };
  };
  const skills = unique(list(row.skills, `${where}.skills`, { optional: true }).map((skill, index) => {
    const at = `${where}.skills[${index}]`;
    const result = item(skill, at);
    const { tier, max, target } = skill;
    if (!((Number.isInteger(tier) && tier > 0) || (tier === null && max === true))) invalid(at, '지원하지 않는 스킬 투자 순위입니다.');
    if (max === true && !skill.maxSource) invalid(at, '만렙 추천의 출처가 필요합니다.');
    if (skill.maxSource) references([{ label: '만렙 추천 근거', url: skill.maxSource }], at);
    return { ...result, tier, max: max === true, target: text(target, at, true), ...(skill.maxSource && { maxSource: skill.maxSource }) };
  }), where, skill => skill.key);
  const flows = list(row.flows, `${where}.flows`, { optional: true }).map((flow, index) => {
    const at = `${where}.flows[${index}]`;
    object(flow, at);
    return { name: text(flow.name, at),
      steps: list(flow.steps, at, { nonempty: true }).map((step, i) => item(step, `${at}.steps[${i}]`)) };
  });
  if (!skills.length && !flows.length) invalid(where, '스킬 투자 또는 운용 순서를 채우세요.');
  return { skills, flows, sources: references(row.sources, `${where}.sources`) };
}

function normalize(file, game, root) {
  const where = game.id;
  const data = object(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), where);
  const { schemaVersion, characters, teamSize } = data;
  if (schemaVersion !== 1 || data.game !== game.id) invalid(where, 'schemaVersion 또는 게임 ID가 일치하지 않습니다.');
  const records = list(characters, `${where}.characters`, { nonempty: true });
  const previewsOnly = records.every(record => record?.releaseStatus === 'upcoming');
  // A reveal can precede confirmation of the size of a playable team.
  if (!(previewsOnly && teamSize === undefined && Array.isArray(data.teams) && data.teams.length === 0)
    && (!Number.isInteger(teamSize) || teamSize < 1)) invalid(where, '게임의 정수 편성 인원이 필요합니다.');
  const image = readAsset(root);
  const labels = object(data.labels, `${where}.labels`);
  const weaponName = text(labels.weaponName, `${where}.labels.weaponName`, true) || '무기';
  const slotStats = text(labels.slotStats, `${where}.labels.slotStats`, true) || '주옵션';
  const guideSections = Object.fromEntries(Object.entries(sections).map(([key, section]) => [key,
    { ...section, label: key === 'teams' ? '추천 편성' : text(labels[key], `${where}.labels.${key}`, true) || section.label },
  ]));
  const facetSpec = object(data.facets, `${where}.facets`);
  const facets = facetsInOrder.map(key => {
    const at = `${where}.facets.${key}`;
    const { label, values, tipLabel } = object(facetSpec[key], at);
    return { key, label: text(label, at), tipLabel: text(tipLabel, at, true), values: unique(list(values, at, { nonempty: !previewsOnly }).map(row => {
      const face = object(row, at);
      return { id: ownId(face.id, at), label: text(face.label, at), tip: text(face.tip, at, true), icon: image(face.icon, at, true) };
    }), at) };
  });
  const hasEquipment = !previewsOnly || records.some(row => row.builds?.length);
  const slots = unique(list(data.slots, `${where}.slots`, { nonempty: hasEquipment }).map(row => {
    const slot = object(row, where);
    return { id: ownId(slot.id, where), label: text(slot.label, where) };
  }), `${where}.slots`);
  const icons = Object.fromEntries(Object.entries(data.icons === undefined ? {} : object(data.icons, `${where}.icons`)).map(([key, row]) => {
    const at = `${where}.icons.${key}`;
    const asset = object(row, at);
    return [ownId(key, at), { path: image(asset.path, at), sources: references(asset.sources, at, true) }];
  }));

  const roster = unique(records.map((record, index) => {
    const at = `${where}.characters[${index}]`;
    const { id, name } = named(record, at);
    const releaseStatus = record.releaseStatus ?? 'released';
    if (!['released', 'upcoming'].includes(releaseStatus)) invalid(at, '출시 상태를 확인하세요.');
    const upcoming = releaseStatus === 'upcoming';
    const classification = Object.fromEntries(facets.map(({ key, values }) => {
      if (upcoming && record[key] == null) return [key, null];
      const entry = values.find(item => item.id === record[key]);
      if (!entry) invalid(at, `등록되지 않은 ${key} 필터 값 ${record[key]}`);
      return [key, entry];
    }));
    const released = text(record.released ?? undefined, `${at}.released`, upcoming);
    if (released) {
      const stamp = Date.parse(`${released}T00:00:00.000Z`);
      if (!/^\d{4}-\d\d-\d\d$/.test(released) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== released) {
        invalid(at, '유효한 YYYY-MM-DD 출시일이 필요합니다.');
      }
    }
    const releaseVersion = text(record.releaseVersion ?? undefined, `${at}.releaseVersion`, true);
    if (record.limited !== undefined && typeof record.limited !== 'boolean') invalid(at, '한정 여부는 true 또는 false로 입력하세요.');
    const weapons = unique(list(record.weapons, `${at}.weapons`, { optional: true }).map(weapon => {
      const label = `${at}.weapons`;
      return { ...named(weapon, label), image: image(weapon.image, label), rank: text(weapon.rank, label),
        kind: text(weapon.kind, label, true), ...(weapon.ownerId !== undefined && { ownerId: ownId(weapon.ownerId, label) }),
        reason: text(weapon.reason, label), detail: text(weapon.detail, label, true),
        refinement: text(weapon.refinement, label, true), sources: references(weapon.sources, label) };
    }), `${at}.weapons`);
    const builds = unique(list(record.builds, `${at}.builds`, { optional: true }).map(build => {
      const label = `${at}.builds`;
      const identity = named(build, label);
      const changes = unique(list(build.slots, label, { nonempty: true }).map(slot => {
        const piece = named(slot, label);
        if (slot.cost !== undefined && (!Number.isInteger(slot.cost) || slot.cost < 0)) invalid(label, '장비 코스트는 0 이상의 정수여야 합니다.');
        return { ...piece, image: image(slot.image, label), mainStat: text(slot.mainStat, label),
          substats: snippets(slot.substats, label), cost: slot.cost, harmony: text(slot.harmony, label, true) };
      }), label);
      if (changes.length !== slots.length || !slots.every(slot => changes.some(piece => slot.id === piece.id))) {
        invalid(label, `지정한 장비 부위를 정확히 한 번씩 사용해야 합니다: ${identity.id}`);
      }
      let echoPattern = '';
      if (game.id === 'wuwa') {
        const costs = changes.map(slot => slot.cost);
        if (costs.some(n => ![1, 3, 4].includes(n)) || costs.reduce((a, b) => a + b, 0) > 12) {
          invalid(label, `에코 코스트는 각각 1·3·4, 합계는 12 이하여야 합니다: ${identity.id}`);
        }
        if (new Set(changes.map(slot => slot.image)).size !== costs.length) invalid(label, `중복 에코: ${identity.id}`);
        // 코스트 표기만 큰 값부터 정렬합니다. 장착 순서는 메인 에코가 항상 첫 칸입니다.
        echoPattern = costs.sort((a, b) => b - a).join('');
      }
      return { ...identity, echoPattern, usage: text(build.usage, label, true), reason: text(build.reason, label), substats: snippets(build.substats, label),
        targetStatsNote: text(build.targetStatsNote, label, true),
        slots: slots.map(slot => ({ ...changes.find(piece => piece.id === slot.id), label: slot.label })),
        targetStats: statRows(build.targetStats, label), sources: references(build.sources, label) };
    }), `${at}.builds`);
    // Some equipment (e.g. Epiphanies) is chosen independently of a four-piece set.
    const equipmentGroups = unique(list(record.equipmentGroups, `${at}.equipmentGroups`, { optional: true }).map(group => {
      const label = `${at}.equipmentGroups`;
      return { ...named(group, label), note: text(group.note, label, true), sources: references(group.sources, label),
        items: unique(list(group.items, label, { nonempty: true }).map(item => ({
          ...named(item, label), image: image(item.image, label), detail: text(item.detail, label),
        })), label) };
    }), `${at}.equipmentGroups`);
    const upgrades = unique(list(record.upgrades, `${at}.upgrades`, { optional: true }).map(upgrade => {
      const label = `${at}.upgrades`;
      return { ...named(upgrade, label), label: text(upgrade.label, label), summary: text(upgrade.summary, label),
        detail: text(upgrade.detail, label, true), recommended: upgrade.recommended === true, sources: references(upgrade.sources, label) };
    }), `${at}.upgrades`);
    return { id, name, classification, released, releaseStatus, releaseVersion, limited: record.limited === true, weapons, builds, equipmentGroups, upgrades,
      skills: skillEntry(record.skills, `${at}.skills`, icons),
      summary: text(record.summary, at), role: text(record.role, at, true), portrait: image(record.portrait, at),
      aliases: snippets(record.aliases, `${at}.aliases`), tags: snippets(record.tags, `${at}.tags`), sources: references(record.sources, at) };
  }), `${where}.characters`);

  const byId = new Map(roster.map(character => [character.id, character]));
  const weaponIdentities = new Map();
  for (const character of roster) for (const weapon of character.weapons) {
    if (weapon.ownerId && !byId.has(weapon.ownerId)) invalid(where, `무기 소유자 ${weapon.ownerId}가 도감에 없습니다.`);
    const identity = JSON.stringify([weapon.name, weapon.image, weapon.rank, weapon.ownerId || '']);
    if (weaponIdentities.has(weapon.id) && weaponIdentities.get(weapon.id) !== identity) invalid(where, `무기 ID ${weapon.id}의 정체성이 다릅니다.`);
    weaponIdentities.set(weapon.id, identity);
  }
  // The item index can cover a released weapon before a build recommends it.
  const unassignedWeapons = unique(list(data.unassignedWeapons, `${where}.unassignedWeapons`, { optional: true }).map(row => {
    const at = `${where}.unassignedWeapons`;
    const item = named(row, at);
    const weaponClass = facets.find(f => f.key === 'path').values.find(v => v.id === row.path);
    if (!weaponClass) invalid(at, `등록되지 않은 클래스: ${row.path}`);
    if (weaponIdentities.has(item.id)) invalid(at, `추천이 있는 무기: ${item.id}`);
    return { ...item, image: image(row.image, at), rank: text(row.rank, at), weaponClass: weaponClass.label,
      effect: text(row.effect, at), sources: references(row.sources, at) };
  }), `${where}.unassignedWeapons`);
  const teams = unique(list(data.teams, `${where}.teams`, { optional: true }).map((row, index) => {
    const at = `${where}.teams[${index}]`;
    const identity = named(row, at);
    const scope = row.scope;
    if (!['general', 'scenario'].includes(scope)) invalid(at, '편성의 근거 범위를 확인하세요.');
    const condition = text(row.condition, at, scope !== 'scenario');
    const members = unique(list(row.members, at, { nonempty: true }).map(member => {
      const { id, role } = object(member, at);
      const participant = byId.get(id);
      if (!participant || participant.releaseStatus === 'upcoming') invalid(at, `출시 명단에 없는 편성 멤버 ${id}`);
      return { character: participant, role: text(role, at) };
    }), at, item => item.character.id);
    if (members.length !== teamSize) invalid(at, `편성에는 지정한 ${teamSize}인이 필요합니다.`);
    return { ...identity, scope, condition, members, reason: text(row.reason, at), sources: references(row.sources, at) };
  }), `${where}.teams`);
  unique(teams, `${where}.teams`, team =>
    JSON.stringify([team.scope, team.scope === 'scenario' ? team.condition : '', team.members.map(member => member.character.id).sort()]));
  return { facets, roster, previewsOnly, byId, guideSections, icons, teams, weaponName, unassignedWeapons,
    slotStats, costLabel: text(data.costLabel, where, true) || '코스트' };
}

function iconTag(source, prefix, escape, size, className = '') {
  return `<img${className ? ` class="${className}"` : ''} src="${escape(prefix + source)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

function createCatalog(file, game, root) {
  const { facets, roster, previewsOnly, byId, guideSections, icons, teams, weaponName, unassignedWeapons,
    slotStats, costLabel } = normalize(file, game, root);
  const catalogLabel = game.catalogLabel || (previewsOnly ? '출시 예정 캐릭터' : '캐릭터 육성');
  const strategies = new Map(partyGroups(game.id, teams).flatMap(({ tag, variants }) =>
    variants.map(team => {
      const fields = familyInfo(game.id,team,tag);
      const label = team.scope === 'scenario' ? '조건부 편성' : fields.methods[0];
      const heading = displayTitle(game.id,fields.title || team.name,team.members[0].character.name,fields);
      const badges = [...fields.structures, ...visibleMethods(fields.methods), fields.note]
        .filter(value => value && !heading.includes(value));
      return [team.id, { ...fields, label, heading, badges }];
    })));
  const stars = rank => !rank.icon && /^[1-5]성$/.test(rank.label) ? characterRarityStars(Number(rank.label[0])) : '';
  const classification = (character, prefix, escape) => {
    const rank = character.classification.rarity;
    const traits = facets.slice(0, 2).flatMap(({ key, label }) => {
      const value = character.classification[key];
      return value ? [{ category: label, label: value.label, icon: value.icon && iconTag(value.icon, prefix, escape, 16) }] : [];
    });
    if (!rank && !traits.length) return '';
    return characterClassification({
      rank: rank ? stars(rank) || `${rank.icon ? iconTag(rank.icon, prefix, escape, 18) : ''}<span class="character-rank-label">${escape(rank.label)}</span>` : '',
      traits,
    }, escape);
  };
  const entries = roster.map(character => ({
    id: `${game.id}-character-${character.id}`, game: game.id, kind: 'character',
    title: character.name, summary: character.summary, portrait: character.portrait, href: profilePath(game.id, character.id),
    searchAliases: character.aliases,
    equipmentLinks: [
      ...character.weapons.map(weapon => [weapon.name, `?weapon=${weapon.id}#weapons`]),
      ...character.equipmentGroups.flatMap(group => group.items.map(item => [item.name, `#${group.id}-${item.id}`])),
      ...character.builds.flatMap(build => [
        build.name, ...(build.echoPattern ? [build.echoPattern] : []), ...build.name.split(' + ').flatMap(part => / \d세트$/.test(part) ? [part.replace(/ \d세트$/, '')] : []),
        ...build.slots.map(slot => slot.name),
      ].map(name => [name, `?build=${build.id}#equipment`])),
    ],
    tags: [...new Set([...character.tags, ...Object.values(character.classification).filter(Boolean).map(row => row.label),
      ...(character.releaseStatus === 'upcoming' ? ['출시 예정', '미출시', character.releaseVersion].filter(Boolean) : [])])],
  }));

  for (const entry of entries) entry.equipmentNames = [...new Set(entry.equipmentLinks.map(([name]) => name))];

  function resonanceGuide(prefix, escape) {
    const element = facets.find(facet => facet.key === 'element');
    const groups = element.values.filter(value => value.tip && roster.some(row => row.classification.element?.id === value.id));
    if (!groups.length) return '';
    return `<details class="preview-parties" data-resonance-guide><summary>${escape(element.label)}별 ${escape(element.tipLabel || '효과')} · 동료 찾기</summary>
        <div class="resonance-picker" aria-label="공명 기준 캐릭터" role="group">
          <button type="button" data-resonator="" aria-pressed="true">전체</button>
          ${roster.filter(row => groups.some(v => v.id === row.classification.element?.id)).map(row =>
            `<button type="button" data-resonator="${row.id}" data-resonance="${row.classification.element.id}" aria-pressed="false" title="${escape(row.name)}" aria-label="${escape(row.name)}">${iconTag(row.portrait, prefix, escape, 38)}</button>`
          ).join('')}
        </div>
        <p data-resonance-caption role="status"></p>
        <div class="preview-groups">${groups.map(value => `<article data-resonance-group="${value.id}">
          <h3>${value.icon ? iconTag(value.icon, prefix, escape, 24) : ''}${escape(value.label)}</h3>
          <p>${escape(value.tip)}</p>
          <div>${roster.filter(row => row.classification.element?.id === value.id).map(row =>
            `<a href="${escape(prefix + profilePath(game.id, row.id))}" data-squad-link="${row.id}">${iconTag(row.portrait, prefix, escape, 40)}${escape(row.name)}</a>`
          ).join('')}</div></article>`).join('')}</div>
    </details>`;
  }

  function hub({ prefix, escape, guideCards, toolCards }) {
    const resonance = resonanceGuide(prefix, escape);
    const parties = (partyBrowser(game.id, teams, prefix, escape, profilePath, 'parties', resonance) ||
      `<section id="catalog-party" data-view-panel="party">${resonance || '<p>아직 확인된 추천 파티가 없습니다.</p>'}</section>`) + verifiedPartyData(game.id, teams, prefix);
    const tiles = [...roster].sort((a, b) =>
      Number(b.releaseStatus === 'upcoming') - Number(a.releaseStatus === 'upcoming') ||
      Number(Boolean(b.released)) - Number(Boolean(a.released)) ||
      (previewsOnly ? a.released.localeCompare(b.released) : b.released.localeCompare(a.released)) ||
      Number(b.limited) - Number(a.limited) ||
      byName(a.name, b.name)).map(character => characterCard({
      href: prefix + profilePath(game.id, character.id), name: character.name,
      data: { character: true, 'registered-character': character.id, name: character.name,
        search: [character.name, ...character.aliases].join('|'),
        element: character.classification.element?.id || '', path: character.classification.path?.id || '',
        rarity: character.classification.rarity?.id || '', 'release-date': character.released,
        ...(character.limited && { limited: true }) },
      portrait: iconTag(character.portrait, prefix, escape, 100, 'character-portrait'),
      classification: classification(character, prefix, escape),
      upcomingVersion: character.releaseStatus === 'upcoming' ? character.releaseVersion : undefined,
    }, escape));
    const characters = characterCatalogContent({
      queryId: `${game.id}-character-query`, count: roster.length, tiles,
      previewsOnly, hasUpcoming: roster.some(character => character.releaseStatus === 'upcoming'),
      releaseSort: !previewsOnly || new Set(roster.map(character => character.released)).size > 1,
      facets: facets.filter(facet => facet.values.length).map(({ key, label, values }) => ({ key, legend: label,
        choices: values.map(item => {
          const rank = key === 'rarity' && stars(item);
          return { value: item.id, label: item.label, icon: rank || (item.icon && iconTag(item.icon, prefix, escape, 16)), iconOnly: Boolean(rank) };
        }) })),
    }, escape);
    return gameCatalog({ game: game.id, prefix, variant: 'registered-catalog', characterLabel: escape(catalogLabel),
      characters, parties, guideCards, toolCards });
  }

  function profile(character, { prefix, escape }) {
    const sources = profileReferences(escape);
    sources.add(character.sources, '프로필');
    const equipment = guideSections.equipment;
    const stats = guideSections.stats;
    const hasTargets = character.builds.some(build => build.targetStats.length);
    const buttonGroup = label => character.builds.length > 1
      ? `<div class="filter-chips build-choices" role="group" aria-label="${escape(label)} 세팅">${character.builds.map((build, index) =>
        `<button type="button" data-build-choice="${build.id}" aria-controls="build-equipment-${build.id}${hasTargets ? ` build-target-${build.id}` : ''}" aria-pressed="${index === 0}">${build.echoPattern ? `<b class="echo-pattern">${build.echoPattern}</b> ` : ''}<span>${escape(build.usage || build.name)}</span></button>`).join('')}</div>` : '';
    const weaponRows = character.weapons.map((weapon, index) => ({
      id: `weapon-${index}`, weapon,
      identity: weaponIdentity({ name: weapon.name, imageHtml: iconTag(weapon.image, prefix, escape, 64),
        rankHtml: stars({ label: weapon.rank }) || `<span class="weapon-grade">${escape(weapon.rank)}</span>`,
        kind: weapon.ownerId ? (weapon.ownerId === character.id ? '전용' : '대체') :
          (['nte', 'wuwa'].includes(game.id) ? '추천' : weapon.kind),
        refinement: weapon.refinement,
        ownerLabel: weapon.ownerId ? `${byId.get(weapon.ownerId).name} ${weaponName}` :
          (['nte', 'wuwa'].includes(game.id) ? weapon.kind : character.classification.path?.label) }, escape),
    }));
    const weapons = weaponRows.length ? `<div data-choice-group data-choice-param="weapon">
      ${weaponRows.length > 1 ? `<div class="weapon-grid" role="group" aria-label="${escape(guideSections.weapons.label)}">${weaponRows.map(({ id, identity, weapon }, index) =>
        `<button type="button" class="weapon-choice" data-choice="${id}" data-choice-id="${weapon.id}" aria-controls="${id}" aria-pressed="${index === 0}">${identity}</button>`).join('')}</div>` : ''}
      ${weaponRows.map(({ id, identity, weapon }) => `<div class="weapon-panel" id="${id}" data-choice-panel><h3>${identity}</h3><p>${escape(weapon.reason)}</p>
        ${weapon.detail && weapon.detail !== weapon.reason ? `<details class="equipment-reason"><summary>효과 자세히</summary><p>${escape(weapon.detail)}</p></details>` : ''}</div>`).join('')}</div>` : '';
    const buildInfo = build => {
      const total = build.slots.reduce((sum, slot) => sum + (slot.cost ?? 0), 0);
      if (!build.echoPattern) {
        return `<p>${verifiedSetReason(game.id, build, escape)}${build.slots.some(slot => slot.cost !== undefined) ? ` <small>${escape(costLabel)} 합계 ${total}</small>` : ''}</p>`;
      }
      return `<div class="echo-summary" data-echo-pattern="${build.echoPattern}">
        ${character.builds.length > 1 ? '' : `<b class="echo-pattern">${build.echoPattern}</b>`}
        <small>${escape(costLabel)} 합계 ${total}/12</small><span>${escape(build.reason)}</span>
        <a href="${escape(prefix)}tools/wuwa-equipment/index.html?member=${escape(character.id)}&amp;build=${escape(build.id)}#echo-plan">에코 배치 비교 →</a></div>`;
    };
    const equipmentPanels = character.builds.map(build =>
      `<div id="build-equipment-${build.id}" data-build-panel="${build.id}"><h3${character.builds.length > 1 && !build.usage ? ' class="sr-only"' : ''}>${escape(build.name)}</h3>
      ${buildInfo(build)}
      <ul class="profile-gear-slots${build.echoPattern ? ' echo-slots' : ''}" style="--gear-columns:${build.slots.length}" role="list" aria-label="${escape(equipment.label)} ${escape(slotStats)}">${build.slots.map((slot, index) =>
        profileEquipmentSlot({ slotLabel: build.echoPattern ? `${index ? '' : '메인 · '}${slot.cost}코` : slot.label,
          labelContext: build.echoPattern ? slot.label : '', mainStat: slot.mainStat, statLabel: slotStats,
          attrs: `data-registered-slot="${slot.id}"` + (build.echoPattern ? ` data-echo-cost="${slot.cost}" data-echo-harmony="${escape(slot.harmony || build.name.replace(/ 5세트$/, ''))}" data-echo-name="${escape(slot.name)}"` : ''),
          image: iconTag(slot.image, prefix, escape, 80) +
            `<small class="registered-slot-name">${escape(slot.name)}${slot.harmony ? `<span class="echo-harmony">${escape(slot.harmony)}</span>` : ''}${slot.cost === undefined || build.echoPattern ? '' : ` · ${escape(costLabel)} ${slot.cost}`}</small>`,
        }, escape)).join('')}</ul>
      ${profileSubstats({ general: build.substats, slots: build.slots.map(slot => ({ ...slot, stats: slot.substats })).filter(slot => slot.stats.length),
        attrsPrefix: 'registered', separator: ' → ', escape })}${verifiedEquipment(game.id, build, escape)}</div>`).join('');
    const otherGear = character.equipmentGroups.map(group => `<div class="registered-gear-group">
      <h3>${escape(group.name)}</h3>${group.note ? `<p>${escape(group.note)}</p>` : ''}
      <ul role="list">${group.items.map(item => `<li id="${group.id}-${item.id}">
        ${iconTag(item.image, prefix, escape, 44)}<span><strong>${escape(item.name)}</strong><small>${escape(item.detail)}</small></span>
      </li>`).join('')}</ul></div>`).join('');
    const energy = game.id === 'genshin' && Object.hasOwn(energyGuides, character.id)
      ? energyGuide(character, escape, sources, stats.label) : '';
    const scoped = energy && energyGuides[character.id].builds;
    const statPanels = hasTargets ? character.builds.map(build => {
      sources.add(build.targetStats.flatMap(row => row.sources), stats.label);
      return `<div id="build-target-${build.id}" data-build-panel="${build.id}">
        <h3 class="sr-only">${escape(build.name)} 목표 스탯</h3>
        ${build.targetStats.length ? targetTable({ rows: build.targetStats, caption: build.name, registered: true,
          prefix: `build-${build.id}-stat` }, escape) : `<p class="profile-guide-empty">${escape(build.targetStatsNote || '확인된 목표 스탯이 없습니다.')}</p>`}
        ${scoped && scoped.includes(build.id) ? energy : ''}</div>`;
    }).join('') : '';
    if (character.skills) sources.add([...character.skills.sources,
      ...character.skills.skills.flatMap(skill => skill.maxSource ? [{ label: '만렙 추천 근거', url: skill.maxSource }] : []),
      ...[...new Set([...character.skills.skills, ...character.skills.flows.flatMap(flow => flow.steps)].map(item => item.icon))]
        .flatMap(icon => icons[icon].sources)], guideSections.operations.label);
    const flows = character.skills ? verifiedFlows(game.id, character, icons, teams) : [];
    const operations = character.skills ? skillGuide({ icons }, character.skills, prefix, escape, { flows }) : '';
    for (const upgrade of character.upgrades) sources.add(upgrade.sources, guideSections.upgrades.label);
    const upgrades = character.upgrades.map(upgrade => `<details><summary><span class="eidolon-number">${escape(upgrade.label)}</span>
      <span>${escape(upgrade.summary)}</span>${upgrade.recommended ? '<span class="recommend-tag">추천</span>' : ''}</summary>
      <p><strong>${escape(upgrade.name)}</strong>${upgrade.detail ? ` · ${escape(upgrade.detail)}` : ''}</p></details>`).join('');
    const relevant = teams.filter(team => team.members.some(({ character: member }) => member.id === character.id));
    relevant.sort((a,b) => Number(a.scope !== 'general') - Number(b.scope !== 'general') ||
      Number(b.members[0].character.id === character.id) - Number(a.members[0].character.id === character.id) ||
      strategies.get(a.id).priority - strategies.get(b.id).priority ||
      Number(b.id === flows[0]?.formation) - Number(a.id === flows[0]?.formation));
    for (const team of relevant) sources.add(team.sources, guideSections.teams.label);
    const teamSelection = relevant.map((team, index) => {
      const info = strategies.get(team.id);
      return `<article class="registered-team" data-registered-team="${team.id}" data-formation-scope="${team.scope}" data-team-strategy="${escape(info.label)}" data-seat-family="${escape(info.key)}"${relevant.length > 1 ? ` id="team-${index}" data-choice-panel` : ''}>
      <h3>${escape(info.heading)}${team.scope === 'scenario' ? ' <small>조건부 편성</small>' : ''}</h3>
      <div class="team-signature">${info.badges.map(value => '<span>' + escape(value) + '</span>').join('')}</div>
      <ol class="registered-team-members" style="--registered-team-size:${team.members.length}">${team.members.map(({ character: member, role }, slot) => {
        const fixed = member.id === character.id;
        const identity = `<span class="formation-portrait" data-portrait-game="${game.id}">${iconTag(member.portrait, prefix, escape, 64)}</span><strong>${escape(member.name)}</strong>`;
        return `<li data-registered-member="${member.id}"${fixed ? ' data-formation-current' : ''}>${fixed ? `<span>${identity}<small>현재 캐릭터</small></span>` :
          `<a class="text-link" href="${escape(prefix + profilePath(game.id, member.id))}?formation=${team.id}" data-party-member="${team.id}:${slot + 1}:${member.id}">${identity}<span class="sr-only"> 육성 보기</span></a>`}<p>${escape(role)}</p>${info.caution?.member === member.id && !role.includes('6돌') ? '<small class="seat-caution">' + escape(info.caution.text) + '</small>' : ''}</li>`;
      }).join('')}</ol><p>${escape(team.reason)}</p>${team.condition ? `<p>${escape(team.condition)}</p>` : ''}
      </article>`;
    }).join('');
    const choices = relevant.length < 2 ? '' : `<div class="registered-team-choices" role="group" aria-label="${escape(guideSections.teams.label)}">
      ${relevant.map((team, index) => {
        const others = team.members.map(row => row.character).filter(member => member.id !== character.id);
        return `<button type="button" data-choice="team-${index}" data-choice-id="${team.id}" aria-controls="team-${index}" aria-pressed="${index === 0}">
          <span>${escape(team.name)}</span><span class="registered-companions">${others.map(member =>
            iconTag(member.portrait, prefix, escape, 28)).join('')}</span></button>`;
      }).join('')}</div>`;
    const browse = relevant.length ? `<a class="text-link party-browse-link" href="${prefix}games/${game.id}/index.html?view=party&amp;with=${character.id}">${escape(character.name)} 파티 모아보기 →</a>` : '';
    const teamHtml = choices ? `<div data-choice-group data-choice-param="formation">${choices}${teamSelection}</div>` : teamSelection;
    const content = { weapons, equipment: buttonGroup(equipment.label) + equipmentPanels +
      verifiedTriggerComparison(game.id, character.builds, escape) + otherGear,
      stats: (statPanels ? buttonGroup(stats.label) + statPanels : '') + (scoped ? '' : energy), operations,
      upgrades: upgrades ? `<div class="eidolon-list">${upgrades}</div>` : '', teams: teamHtml + browse + verifiedPartyData(game.id, relevant, prefix) };
    const upcoming = character.releaseStatus === 'upcoming';
    const visible = Object.fromEntries(Object.entries(guideSections).filter(([key]) => content[key]));
    const nav = Object.keys(visible).length ? profileNavigation(visible, '', escape) : '';
    const facts = character.released
      ? `<p class="profile-release-date">${upcoming ? '출시 예정' : '출시일'} <time datetime="${character.released}">${character.released}</time></p>`
      : '<p class="profile-release-date">출시일 미정</p>';
    const element = character.classification.element;
    const tipTitle = [element?.label, facets.find(f => f.key === 'element')?.tipLabel].filter(Boolean).join(' ');
    const resonanceLink = element?.tip
      ? `<a class="text-link" href="${prefix}games/${game.id}/index.html?view=party&amp;resonance=${character.id}">같은 속성 동료 →</a>` : '';
    const tip = element?.tip ? `<div class="element-tip">
      ${element.icon ? iconTag(element.icon, prefix, escape, 28) : ''}
      <div><strong>${escape(tipTitle)}</strong><p>${escape(element.tip)}</p>${resonanceLink}</div>
    </div>` : '';
    return `<div class="character-guide registered-character-guide" data-guide-game="${game.id}">
      <a class="back-link" data-catalog-return href="${escape(prefix + `games/${game.id}/index.html?view=character`)}">← 캐릭터 목록</a>
      ${profileHeading({ prefix, name: character.name, owner: !upcoming && teams.length && { game: game.id, id: character.id }, portrait: iconTag(character.portrait, prefix, escape, 100, 'profile-portrait'),
        classification: classification(character, prefix, escape), status: upcoming ? characterRelease(character.releaseVersion, escape) : '',
        role: character.role || character.summary, facts }, escape)}
      ${!upcoming && teams.length && !relevant.length ? partyFinderLink(prefix, game.id, character.id) : ''}
      ${nav}<article class="visual-article character-guide-sections">${tip}
      ${Object.entries(visible).map(([key, section]) => key === 'operations'
        ? profileOperations({ ...section, label: escape(section.label) }, content[key], '', true)
        : `<section class="visual-section" id="${section.id}">${key === 'teams' ? `<div class="guide-party-heading"><h2>${escape(section.label)}</h2>${partyFinderLink(prefix, game.id, character.id)}</div>`
          : `<h2>${escape(section.label)}</h2>`}${content[key]}</section>`).join('')}
      ${sources.render()}</article></div>`;
  }

  return { entries, hub, previewsOnly, roster, teams, weaponName, unassignedWeapons, profiles: roster.map(character => ({
    path: profilePath(game.id, character.id), title: character.name, description: character.summary,
    portrait: character.portrait, render: options => profile(character, options),
  })) };
}

function loadRegisteredCatalogs(root, games) {
  const dir = path.join(root, 'site', 'game-catalogs');
  let files;
  try {
    files = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
  const supported = new Map(games.map(game => [game.id, game]));
  const result = new Map();
  for (const file of files) {
    if (!file.name.endsWith('.json')) continue;
    const id = ownId(file.name.slice(0, -5), file.name);
    const game = supported.get(id);
    if (!file.isFile() || !game || id === 'hsr' || id === 'zzz') invalid(file.name, '새 게임의 실제 ID와 일치하는 등록 파일이 필요합니다.');
    result.set(id, createCatalog(path.join(dir, file.name), game, root));
  }
  return result;
}

module.exports = { loadRegisteredCatalogs };
