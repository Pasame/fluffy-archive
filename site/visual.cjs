const upgrades = require('./character-upgrades.json');
const partyCosts = require('./party-costs.json');
const { characterCost, twoEidolonGoalCost, resolvePartyInvestments } = require('./party-costs.cjs');
const characterFilters = require('./character-filters.json');
const rarityById = new Map(require('./hsr-roster.json').characters.map(character => [character.id, character.rarity]));
const releaseDates = require('./hsr-release-order.json').dates;
const buildConditions = require('./build-conditions.json');
const { coneDisplay } = require('./cone-labels.cjs');
const { weaponIdentity } = require('./weapon-card.cjs');
const { skillGuide } = require('./skill-guide.cjs');
const { partyFinderLink, guideSections, profileEquipmentSlot, profileHeading, profileNavigation, profileOperations, profileReferences, profileSubstats, targetTable } = require('./character-guide.cjs');
const { characterCard, characterCatalogContent, characterRarityStars, characterClassification: classificationMarkup } = require('./character-catalog.cjs');
const AhaEngine = require('../engine.js');
const { gameCatalog } = require('./game-catalog.cjs');
const { partyBrowser, hsrCategories: categories } = require('./party-browser.cjs');
const { partyIndex } = require('./my-parties.cjs');
const CALCULATOR_SLOTS = {
  '1217': { id: 'huohuo', speed: 160 },
  '1306': { id: 'sparkle', speed: 160 },
  '1409': { id: 'hyacine', speed: 160 },
  '1501': { id: 'sparxie', speed: 134 },
  '1502': { id: 'yao', speed: 200 },
  '1503': { id: 'pearl', speed: 160 },
  '1505': { id: 'eva', speed: 134 },
  '1506': { id: 'wolf', speed: 200 },
  '1511': { id: 'aeon', speed: 160 },
  '1513': { id: 'wave', speed: 134 },
  '8010': { id: 'trail', speed: 160 },
};

function calculatorForParty(party, prefix) {
  if (party.category !== 'elation' || party.members.length !== 4) return null;
  const slots = {};
  for (const member of [...party.members, ...(party.alternatives || [])]) {
    const slot = CALCULATOR_SLOTS[member.id];
    if (slot && Object.hasOwn(AhaEngine.CHARACTERS, slot.id)) {
      slots[member.id] = `${slot.id}.${slot.speed}`;
    }
  }
  return { href: `${prefix}tools/aha/index.html?preview=guide#guide-party=`, slots };
}
const slots = {
  head: '머리', hands: '손', body: '몸통', feet: '다리', sphere: '구체', rope: '매듭',
};

function substatsForSlot(mainStat, substats) {
  const mainOptions = mainStat.split(/\s*\/\s*/);
  return substats.flatMap(stat => {
    const options = stat.split(/\s*\/\s*/);
    const isMainStat = option => mainOptions.includes(option.replace(/\s+\d.*$/, '').trim());
    if (!options.some(isMainStat)) return [stat];
    if (mainOptions.length > 1) return [`${stat} (주옵션 제외)`];
    const remaining = options.filter(option => !isMainStat(option));
    return remaining.length ? [remaining.join(' / ')] : [];
  });
}

function createVisuals({ profiles, assets, docs, escape, partyGroups = [], skillBook }) {
  let starRailIndex;
  const partyData = () => starRailIndex ||= partyIndex('hsr', {
    profiles: require('./profiles.json'), assets, docs, partyGroups, hsrRoster: require('./hsr-roster.json'),
  });
  const groupForParty = new Map(partyGroups.flatMap(group => group.variants.map(id => [id, group])));
  const byName = new Intl.Collator('ko').compare;
  function partyReleaseDate(doc) {
    const variants = doc.partyGroup
      ? doc.partyGroup.variants.map(id => docs.find(item => item.id === id))
      : [doc];
    const dates = variants.flatMap(variant => variant.party.coreMemberIds.map(id => {
      if (!releaseDates[id]) throw new Error(`Missing party core release date: ${variant.id}/${id}`);
      return releaseDates[id];
    }));
    return dates.sort().at(-1);
  }

  function newestPartyFirst(left, right) {
    return partyReleaseDate(right).localeCompare(partyReleaseDate(left))
      || byName(left.party.lead, right.party.lead);
  }
  function image(group, id, prefix, className = '', alt = '', size = 256) {
    const asset = assets[group][id];
    if (!asset) throw new Error(`Missing ${group} image: ${id}`);
    return `<img class="${className}" src="${prefix}${asset.path}" alt="${escape(alt)}" loading="lazy" width="${size}" height="${size}">`;
  }

  const profileById = new Map(profiles.map(profile => [profile.id, profile]));
  const guideByMemberId = new Map(docs.filter(doc => doc.game === 'hsr' && (doc.upcoming || profileById.has(doc.id)))
    .map(doc => [(doc.upcoming || profileById.get(doc.id)).characterId, doc.id]));

  const characterFacets = [
    { key: 'element', legend: '속성', labels: 'elements' },
    { key: 'path', legend: '운명의 길', labels: 'paths' },
  ];
  const characterFacetIcon = (prefix, kind, value, size) => image('filters', `${kind}-${value}`, prefix, '', '', size);

  function characterClassification(profile, rarity, prefix, filters) {
    const traits = filters ? characterFacets.map(({ key, legend, labels }) => ({
      label: filters[labels][profile[key]], category: legend, icon: characterFacetIcon(prefix, key, profile[key], 16),
    })) : [];
    return classificationMarkup({ rank: characterRarityStars(rarity), traits }, escape);
  }

  function characterTile(doc, prefix) {
    const profile = doc.upcoming || profileById.get(doc.id);
    if (!profile) throw new Error(`Missing character profile: ${doc.id}`);
    const filters = characterFilters[doc.game];
    if (filters && (!Object.hasOwn(filters.elements, profile.element) || !Object.hasOwn(filters.paths, profile.path))) {
      throw new Error(`Invalid character classification: ${doc.id}`);
    }
    const releaseDate = profile.released || releaseDates[profile.characterId];
    if (!doc.upcoming && doc.game === 'hsr' && !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate || '')) throw new Error(`Missing release date: ${profile.id}`);
    const rarity = doc.upcoming ? profile.rarity : rarityById.get(profile.characterId);
    if (![4, 5].includes(rarity)) throw new Error(`Invalid character rarity: ${doc.id}`);
    return characterCard({
      href: `${prefix}guides/${doc.id}/index.html`,
      data: {
        character: true, 'roster-id': profile.characterId, search: [profile.name, ...(doc.tags || [])].join(' '), name: profile.name,
        'release-date': releaseDate || '', element: profile.element, path: profile.path, rarity,
        ...(doc.upcoming ? { 'preview-version': profile.version } : {}),
      },
      portrait: image('characters', profile.characterId, prefix, 'character-portrait', '', 100),
      name: profile.name,
      classification: characterClassification(profile, rarity, prefix, filters),
      upcomingVersion: doc.upcoming ? profile.version : undefined,
    }, escape);
  }

  function characterPreviewHeading(doc, prefix) {
    const profile = doc.upcoming;
    return profileHeading({
      name: profile.name,
      portrait: image('characters', profile.characterId, prefix, 'profile-portrait'),
      classification: characterClassification(profile, profile.rarity, prefix, characterFilters[doc.game]),
      status: `<small class="character-release">${escape(profile.version)} 미출시</small>`,
      facts: profile.released ? `<p class="profile-release-date">출시 예정 <time datetime="${escape(profile.released)}">${escape(profile.released)}</time></p>` : '',
      extraClass: 'profile-preview',
      preview: true,
    }, escape);
  }

  function partyDestination(doc, prefix, pinned) {
    const group = groupForParty.get(doc.id);
    const params = new URLSearchParams();
    if (group) params.set('party', doc.id);
    if (pinned) {
      params.set('member', pinned.character.id);
      if (pinned.slot.id !== pinned.character.id) params.set('slot', pinned.slot.id);
      if (pinned.character.lineupOnly) params.set('lineup', partyRoster(doc.party, pinned).map(person => person.id).join(','));
    }
    return `${prefix}guides/${group?.id || doc.id}/index.html${params.size ? '?' + params : ''}`;
  }

  function partyRoster(party, pinned) {
    if (pinned?.character.lineupOnly) {
      const row = party.lineups.find(item => item.members[party.members.indexOf(pinned.slot)] === pinned.character.id);
      return row.members.map((id, i) => slotMember(party, i, id));
    }
    return party.members.map(member => pinned?.slot.id === member.id ? pinned.character : member);
  }

  function slotMember(party, index, id) {
    const slot = party.members[index];
    return id === slot.id ? slot : party.alternatives?.find(option => option.replaces === slot.id && option.id === id);
  }

  function allowedAlternative(party, roster, candidate) {
    return party.members.some(member => member.id === candidate.replaces) &&
      !party.coreMemberIds.includes(candidate.replaces) &&
      !roster.some(member => member.id !== candidate.replaces && (
        member.id === candidate.id || Number(member.id) >= 8000 && Number(candidate.id) >= 8000
      ));
  }

  function partyTile(doc, prefix, pinned, variants) {
    const roster = partyRoster(doc.party, pinned);
    const label = pinned.slot.id === pinned.character.id ? '기본 멤버' : pinned.slot.name + ' 대체';
    const preview = {
      id: doc.id, pinned: pinned.character.id, lead: doc.party.coreMemberIds[0], tag: categories[doc.party.category],
      members: roster.map(m => m.id), variants,
      roles: roster.map((member, i) => Object.fromEntries([...new Set([member.id, ...variants.map(row => row[i])])]
        .map(id => [id, slotMember(doc.party, i, id)?.role || '']))),
      ...(doc.party.lineups && { labels: Object.fromEntries(doc.party.lineups.map(row => [row.members.join(','), row.label])) }),
    };
    return `<a class="party-tile" href="${escape(partyDestination(doc, prefix, pinned))}" data-party="${doc.party.category}" data-party-open data-guide-party="${escape(JSON.stringify(preview))}">
      <div class="party-faces">${roster.map(member => image('characters', member.id, prefix, 'member-face', member.name)).join('')}</div>
      <strong>${escape(doc.title)}</strong><span>${escape(label)}</span>
      <span class="pinned-party-roster">${roster.map(member => escape(member.name)).join(' · ')}</span><span>편성 보기 <span aria-hidden="true">→</span></span>
    </a>`;
  }

  function characterParties(profile, prefix) {
    const tiles = [];
    const used = new Set();
    const current = profile.characterId;
    const rows = (partyData()?.teams || []).filter(team => team.members.includes(current));
    const indexed = new Map();
    for (const team of rows) {
      const id = new URLSearchParams(team.href.split('?')[1] || '').get('party') || team.group;
      if (!indexed.has(id)) indexed.set(id, []);
      indexed.get(id).push(team.members);
    }
    for (const doc of docs.filter(item => item.game === 'hsr' && item.party).sort(newestPartyFirst)) {
      const member = doc.party.members.find(item => item.id === current);
      const pins = member ? [{ character: member, slot: member }] : (doc.party.alternatives || [])
        .filter(candidate => candidate.id === current && allowedAlternative(doc.party, doc.party.members, candidate))
        .map(character => ({ character, slot: doc.party.members.find(item => item.id === character.replaces) }));
      for (const pin of pins) {
        const position = doc.party.members.indexOf(pin.slot);
        const base = partyRoster(doc.party, pin).map(m => m.id);
        const more = (indexed.get(doc.id) || []).filter(ids =>
          ids[position] === current && ids.some((id, i) => id !== base[i]));
        for (const id of [...base, ...more.flat()]) used.add(id);
        tiles.push(partyTile(doc, prefix, pin, more));
      }
    }
    if (!tiles.length) return '<p class="profile-stat-condition">확인된 편성이 없습니다.</p>';
    const people = Object.fromEntries(partyData().roster.filter(p => used.has(p.id)).map(p => {
      const guide = p.detail.split('/')[1];
      const path = p.path;
      return [p.id, { name:p.name, face:p.portrait, guide, role:characterFilters.hsr.paths[path],
        icon:assets.filters['path-' + path].path }];
    }));
    return `<p class="sr-only">이 캐릭터와 자리를 고정한 편성입니다.</p>
      <div class="party-grid" data-guide-rows aria-label="추천 편성 선택">${tiles.join('')}</div>
      <script type="application/json" data-guide-people>${JSON.stringify(people).replace(/</g, '\\u003c')}</script>
      <a class="text-link party-browse-link" href="${prefix}games/hsr/index.html?view=party&amp;with=${current}">${escape(profile.name)} 파티 모아보기 →</a>`;
  }

  function partyMemberProfile(person, prefix, slot, context) {
    const guide = guideByMemberId.get(person.id);
    const face = image('characters', person.id, prefix, 'member-face');
    const identity = `${face}<strong>${escape(person.name)}</strong>`;
    const memberKey = `${slot}:${context}:${person.id}`;
    return guide ? `<a class="hsr-party-member-profile text-link" href="${prefix}guides/${escape(guide)}/index.html" data-party-member="${escape(memberKey)}">${identity}<span class="sr-only" data-formation-profile-action> 육성 보기</span>${context === 'roster' ? '<small data-current-party-member hidden>현재 캐릭터</small>' : ''}</a>`
      : `<span class="hsr-party-member-profile">${identity}<small>육성 자료 준비 중</small></span>`;
  }

  function partyReplacementBadges(member, alternatives, prefix) {
    return alternatives.length ? `<div class="portrait-options" role="group" aria-label="${escape(member.name)} 빠른 교체"><small aria-hidden="true">빠른 교체</small>${alternatives.map(candidate => {
      const label = `${member.name} 자리 교체 · ${candidate.name}`;
      return `<button type="button" class="replacement-badge" title="${escape(label)}" aria-label="${escape(label)}" data-party-option="${candidate.id}" data-slot="${member.id}" aria-pressed="false" data-replacement-badge="${member.id}">${image('characters', candidate.id, prefix, 'alternative-face')}</button>`;
    }).join('')}</div>` : '';
  }

  function starRailCatalog({ docs: ownDocs, prefix, guideCards, toolCards, partyData: finder }) {
    const entries = ownDocs.filter(doc => doc.kind === 'character');
    const parties = ownDocs.filter(doc => doc.party).sort(newestPartyFirst);
    if (finder) starRailIndex = finder;
    entries.sort((left, right) => {
      if (Boolean(left.upcoming) !== Boolean(right.upcoming)) return left.upcoming ? -1 : 1;
      const a = left.upcoming || profileById.get(left.id);
      const b = right.upcoming || profileById.get(right.id);
      if (left.upcoming) return b.version.localeCompare(a.version, 'ko', { numeric: true }) || byName(a.name, b.name);
      return (releaseDates[b.characterId] || '').localeCompare(releaseDates[a.characterId] || '') || byName(a.name, b.name);
    });
    const filters = characterFilters[entries[0]?.game];
    const facets = filters ? [
      ...characterFacets.map(({ key, legend, labels }) => ({ key, legend,
        choices: Object.entries(filters[labels]).map(([value, label]) => ({
          value, label, icon: characterFacetIcon(prefix, key, value, 24),
        })),
      })),
      { key: 'rarity', legend: '성급', choices: [5, 4].map(value => ({
        value, label: `${value}성`, icon: characterRarityStars(value), iconOnly: true,
      })) },
    ] : [];
    const characters = characterCatalogContent({
      queryId: 'character-query', facets, count: entries.length,
      hasUpcoming: entries.some(doc => doc.upcoming), tiles: entries.map(doc => characterTile(doc, prefix)),
    }, escape);
    const index = partyData();
    const guides = new Set(parties.map(doc => doc.id));
    const partyPanel = partyBrowser('hsr', index.teams.filter(team => guides.has(team.group)), prefix, escape,
      null, 'parties', '', { guides: parties, docs, index });
    return gameCatalog({ game: 'hsr', prefix, characters, parties: partyPanel, toolCards, guideCards });
  }

  function isPublicProfileSource(source) {
    const path = new URL(source.url).pathname;
    return source.topic !== 'equipment' && !/\/(?:light_cone_ranks\.json|relic_sets\.json|relic-sets)\/?$/.test(path);
  }

  function publicProfileSources(doc, profile) {
    const all = [...doc.sources, ...(profile?.sources || [])];
    return profile ? all.filter(isPublicProfileSource) : all;
  }

  function partyReferences(doc, costReferences) {
    const unique = new Map(doc.sources.map(source => [source.url, source.label]));
    return `<details class="article-sources"><summary>기준과 출처 · ${escape(doc.updated)}</summary>
      <p>${escape(doc.basis)}</p><ul>${[...unique].map(([url, label]) => `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a></li>`).join('')}</ul>${costReferences}</details>`;
  }

  function detailedSections(sections) {
    return sections.map(section => {
      const paragraphs = (section.paragraphs || []).map(text => `<p>${escape(text)}</p>`).join('');
      const bullets = section.bullets?.length
        ? `<ul>${section.bullets.map(text => `<li>${escape(text)}</li>`).join('')}</ul>`
        : '';
      return `<h3>${escape(section.title)}</h3>${paragraphs}${bullets}`;
    }).join('');
  }

  function statTable(profile, build, idPrefix, references) {
    for (const stat of build.targetStats) {
      if (Object.hasOwn(stat, 'nearFinal') || [stat.value, stat.final].some(value => typeof value !== 'string' || !value.trim())
        || stat.calculated?.some(tier => !['value', 'final'].includes(tier) || stat[tier] === '—' || !stat.notes?.[tier])
        || (stat.breakpoint && (!stat.breakpoint.value || !stat.breakpoint.note))) {
        throw new Error(`Missing stat tier: ${profile.id}/${stat.label}`);
      }
    }
    const conditions = buildConditions[profile.id]?.[build.id] || [];
    references.add((build.sources || []).filter(isPublicProfileSource), '목표 스탯');
    return `${conditions.length ? `<ul class="build-conditions" aria-label="세팅 조건">${conditions.map(condition => `<li>${escape(condition)}</li>`).join('')}</ul>` : ''}
      ${build.summary ? `<p class="build-summary">${escape(build.summary)}</p>` : ''}
      ${targetTable({ rows: build.targetStats, caption: `${profile.name} ${build.name || ''}`,
        prefix: idPrefix + 'stat', finalCondition: build.finalCondition }, escape)}
      ${build.targetNote ? `<p class="profile-stat-condition">${escape(build.targetNote)}</p>` : ''}`;
  }

  function upgradeComparison(profile, doc, references) {
    const data = upgrades.characters[profile.characterId];
    if (!data) return '';
    const affinitive = data.kind === 'affinitive';
    const section = affinitive && doc.sections.find(section => section.title.includes('기연 성혼'));
    const changes = affinitive ? [{
      label: section.title,
      before: '미개방 · 일반 성혼 단계에 따른 효과만 적용됩니다.',
      after: [...section.paragraphs, ...section.bullets].join(' '),
    }] : data.changes;
    const label = affinitive ? '기연 성혼' : '정련된 새 빛 (AS)';
    references.add([
      { label: '공식 업데이트 안내', url: upgrades.sources[data.version] },
      ...(!affinitive ? [{ label: '4.7 한국어 스킬·행적·성혼 원본', url: 'https://github.com/Mar-7th/StarRailRes/tree/03907e798b46f9eb109a1f882055cdf49ce3d374/index_new/kr' }] : []),
    ], `${label} 전후`);
    const states = (before, after) => `<span class="upgrade-before">${escape(before)}</span><span class="upgrade-after">${escape(after)}</span>`;
    return `<section class="upgrade-comparison visual-section" aria-label="${label} 전후 비교">
      <div class="section-heading"><h2>${label}</h2>
        <label class="upgrade-switch"><input type="checkbox" role="switch" checked aria-controls="upgrade-effects operations eidolons"> ${label} 적용</label></div>
      <div id="upgrade-effects"><p class="eyebrow">${escape(data.version)} 버전 · ${states('적용 전', '적용 후')}</p>
        <p>${states(data.before, data.after)}</p>
        <details class="equipment-reason"><summary>변경 효과 자세히</summary>
${affinitive ? '' : '<p>일반 공격 Lv.6 · 전투 스킬·필살기·특성 Lv.10 기준</p>'}
          <dl>${changes.map(change => `<dt>${escape(change.label)}</dt><dd>${states(change.before, change.after)}</dd>`).join('')}</dl>
        </details>
      </div><p class="upgrade-before eyebrow">아래 육성 세팅과 추천 파티는 ${label} 적용 후 기준입니다.</p>
    </section>`;
  }

  function partyInvestmentPlan(plan, prefix, isVariant = false) {
    const rows = plan.ladder.map(step => {
      const member = plan.members.find(entry => entry.id === step.member);
      const title = member.name + (step.cone ? ' 전광' : ' ' + step.eidolon + '돌');
      const artwork = step.cone ? image('cones', step.cone, prefix) : image('characters', member.id, prefix);
      return `<li><details class="cost-step"><summary><span class="cost-total">${step.total}코</span>${artwork}<strong>${escape(title)}</strong>${step.extra === 0 ? '<small>+0코</small>' : step.extra > 1 ? `<small>+${step.extra}코</small>` : ''}</summary>
        <div class="cost-reason">${step.cone ? `<strong>${escape(assets.cones[step.cone].name)} · 1재</strong>` : ''}<p>${escape(step.reason)}</p></div></details></li>`;
    });
    return `<h3>추천 투자 순서</h3>
        ${rows.length ? `<ol class="cost-ladder" aria-label="${isVariant ? '선택' : '기본'} 편성 누적 코스트">${rows.slice(0, 3).join('')}</ol>` : '<p>명함 편성으로 시작하세요.</p>'}
${rows.length > 3 ? `        <details class="cost-more"><summary>이후 투자 ${rows.length - 3}단계</summary><ol start="4" class="cost-ladder" aria-label="이후 누적 코스트">${rows.slice(3).join('')}</ol></details>` : ''}
        ${plan.note ? `<p class="cost-note">${escape(plan.note)}</p>` : ''}`;
  }

  function partyInvestmentReferences(plan, isVariant = false) {
    const urls = new Map();
    function register(url, label) {
      if (!urls.has(url)) urls.set(url, new Set());
      urls.get(url).add(label);
    }
    for (const url of plan.sources || []) register(url, '편성');
    for (const step of plan.ladder) {
      const member = plan.members.find(entry => entry.id === step.member);
      const label = member.name + (step.cone ? ' 전광' : ' ' + step.eidolon + '돌');
      for (const url of [step.source, ...(step.sources || [])]) register(url, label);
    }
    const links = [...urls].map(([url, labels]) =>
      `<li><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape([...labels].join(' · '))} ↗</a></li>`).join('');
    return links ? `<ul data-cost-${isVariant ? 'variant' : 'default'}-references>${links}</ul>` : '';
  }

  function partyCostGuide(doc, prefix) {
    const plan = partyCosts.parties[doc.id];
    if (!plan) throw new Error(`Missing party cost recommendation: ${doc.id}`);
    const { base, variants } = resolvePartyInvestments(doc.party, plan);
    const { members } = base;
    const candidates = [...members, ...(doc.party.alternatives || [])];
    const costs = Object.fromEntries(candidates.map(member => [member.id, characterCost(member.id)]));
    const goals = Object.fromEntries(candidates.map(member => [member.id, twoEidolonGoalCost(member.id)]));
    const baseCost = members.reduce((sum, member) => sum + costs[member.id], 0);
    const goal = members.reduce((sum, member) => sum + goals[member.id], 0);
    const exchangeNames = partyCosts.exchange.flatMap(update => update.characters).map(id => assets.characters[id].name);
    const offBannerNames = partyCosts.offBanner.flatMap(update => update.characters).map(id => assets.characters[id].name);
    const citations = new Map(partyCosts.exchange.map(update => [update.source, update.version + ' 상점']));
    for (const update of partyCosts.offBanner) citations.set(update.source, update.version + (citations.has(update.source) ? ' 종합' : ' 픽뚫'));
    const references = [...citations].map(([url, label]) => `<a href="${escape(url)}">${escape(label)} ↗</a>`).join(' · ');
    const variantChoices = variants.length ? `<details class="cost-variant-choices" data-cost-variant-choices><summary>투자 순서가 있는 대체 편성 ${variants.length}개</summary><ul>${variants.map(variant => {
      const label = variant.members.flatMap((member, index) => {
        const original = members[index];
        return original.id === member.id ? [] : [`${original.name} → ${member.name}`];
      }).join(' · ');
      return `<li><button type="button" data-cost-variant-choice="${escape(variant.key)}" aria-pressed="false">${escape(label)}</button></li>`;
    }).join('')}</ul></details>` : '';
    const variantTemplates = variants.map(variant => `<template data-cost-variant-key="${escape(variant.key)}">${partyInvestmentPlan(variant, prefix, true)}${partyInvestmentReferences(variant, true)}</template>`).join('');
    const html = `<section class="visual-section party-cost" data-party-costs="${escape(JSON.stringify(costs))}" data-party-goals="${escape(JSON.stringify(goals))}"><h2>파티 코스트</h2>
      <p class="cost-base">선택 편성 명함 <strong data-cost-base>${baseCost}</strong>코스트</p>
      <p class="cost-breakdown" data-cost-breakdown>${members.map(m => escape(m.name) + ' ' + costs[m.id]).join(' + ')}</p>
      <details class="cost-goal"><summary>전원 2돌 · 전광 1재 <strong data-cost-goal>${goal}</strong>코스트</summary>
        <p class="cost-breakdown" data-cost-goal-breakdown>${members.map(m => escape(m.name) + ' ' + goals[m.id]).join(' + ')}</p>
        <p class="cost-note">전용 5성 광추가 있는 캐릭터만 광추 비용을 합산합니다.</p></details>
${variantChoices}
      <p class="party-note" data-cost-variant hidden>이 조합은 비용만 계산합니다.</p>
      <div data-cost-plan><div data-cost-default>${partyInvestmentPlan(base, prefix)}</div>${variants.length ? '<div data-cost-selected hidden></div>' : ''}</div>
      <details class="equipment-reason cost-rules"><summary>코스트 계산 기준</summary>
        <p>한정 캐릭터 1코 · 돌파당 +1코 · 한정 전광 장당 +1코</p>
        <p>4성·개척자·상시 5성·금빛 영혼 교환·픽뚫 선택 캐릭터는 모든 돌파 0코. 상점 교환 전광도 모든 재련 0코.</p>
        <p>금빛 영혼 교환 · ${escape(exchangeNames.join(', '))}<br>별빛 인연의 초대 추가 캐릭터 · ${escape(offBannerNames.join(', '))}</p>
        <p>4.7 기준 · 일회성 배포는 원래 획득처 기준 · 기연 성혼 별도</p>
      </details>${variantTemplates}</section>`;
    return { html, references: `<p>${references}</p>${partyInvestmentReferences(base)}${variants.length ? '<div data-cost-selected-references hidden></div>' : ''}` };
  }

  function characterDetail(doc, prefix) {
    const sections = guideSections.hsr;
    const profile = profiles.find(item => item.id === doc.id);
    const upgrade = upgrades.characters[profile.characterId];
    const affinitive = upgrade?.kind === 'affinitive';
    const enhanced = upgrade?.kind === 'novaflare';
    const references = profileReferences(escape);
    references.add(publicProfileSources(doc, profile), '캐릭터 가이드');
    const operations = detailedSections(doc.sections.filter(section =>
      (!affinitive || !section.title.includes('기연 성혼')) && (section.paragraphs?.length || section.bullets?.length)));
    const entry = skillBook?.characters[doc.id];
    const visualGuide = skillGuide(skillBook, entry, prefix, escape);
    references.add(entry?.sources, '스킬·운용');
    const basicGuide = enhanced && entry ? skillGuide(skillBook, entry, prefix, escape, {
      skills: entry.beforeSkills || [],
      flows: entry.beforeFlows || [],
      priorityNote: !entry.beforeSkills?.length ? '정련 미적용 스킬 우선순위는 확인되지 않았습니다.' : '',
    }) : '';
    const classification = characterFilters[doc.game];
    const classificationPrefix = `${classification.elements[profile.element]} · ${classification.paths[profile.path]}. `;
    const builds = profile.targetBuilds;
    if (builds && (!builds.length || new Set(builds.map(build => build.id)).size !== builds.length || builds.some(build => !/^[a-z0-9-]+$/.test(build.id)))) {
      throw new Error(`Invalid target builds: ${doc.id}`);
    }
    const buildChoices = section => builds.length > 1 ? `<div class="filter-chips build-choices" role="group" aria-label="${section === 'relic' ? '유물' : '스탯'} 육성 세팅">${builds.map((build, index) => `<button type="button" data-build-choice="${build.id}" aria-controls="build-relic-${build.id} build-target-${build.id}" aria-pressed="${index === 0}">${escape(build.name)}</button>`).join('')}</div>` : '';
    const coneIdentities = profile.cones.map(cone => {
      const { rarity, kind, ownerLabel, refinementLabel } = coneDisplay(cone, profile.name);
      return weaponIdentity({
        name: cone.name, imageHtml: image('cones', cone.id, prefix, '', '', 80),
        rankHtml: `<span class="cone-stars" role="img" aria-label="${rarity}성">${'★'.repeat(rarity)}</span>`,
        kind, ownerLabel, refinement: refinementLabel,
      }, escape);
    });
    const coneButtons = profile.cones.map((cone, index) => `<button class="weapon-choice" type="button" data-choice="cone-${index}" data-cone-id="${escape(cone.id)}" aria-controls="cone-${index}" aria-pressed="${index === 0}">${coneIdentities[index]}</button>`).join('');
    const conePanels = profile.cones.map((cone, index) => `<div class="weapon-panel" id="cone-${index}" data-choice-panel>
      <h3>${coneIdentities[index]}</h3><p>${escape(cone.short)}</p><details><summary>효과 자세히</summary><p>${escape(cone.detail)}</p></details></div>`).join('');
    function relicContents(build) {
      const cavern = build.cavernSets.flatMap(set => Array(set.pieces).fill(set.id));
      const entries = Object.entries(slots);
      const pieces = entries.map(([slot, label], slotIndex) => {
        const setId = slotIndex < 4 ? cavern[slotIndex] : build.planarSet;
        const set = assets.relicSets[setId];
        if (!set?.pieces[slot]) throw new Error(`Missing relic piece: ${setId}/${slot}`);
        return profileEquipmentSlot({
          attrs: `class="relic-piece" data-relic-slot="${slot}"`,
          slotLabel: label,
          image: `<img src="${prefix}${set.pieces[slot]}" alt="${escape(set.name)} · ${label}" width="128" height="128" loading="lazy">`,
          mainStat: build.mainStats[slot],
          mainStatAttrs: 'data-relic-main-stat',
        }, escape);
      }).join('');
      const substats = profileSubstats({
        general: build.substats,
        slots: entries.map(([id, label]) => ({ id, label, stats: substatsForSlot(build.mainStats[id], build.substats) })),
        attrsPrefix: 'relic', separator: ' · ', escape,
      });
      return `<p class="set-names">${build.cavernSets.map(set => `${escape(assets.relicSets[set.id].name)} ${set.pieces}`).join(' + ')} · ${escape(assets.relicSets[build.planarSet].name)} 2</p>
        <ul class="relic-grid profile-gear-slots" role="list" aria-label="유물 부위별 주옵션">${pieces}</ul>
        ${substats}
        <details class="equipment-reason"><summary>이 조합을 추천하는 이유</summary><p>${escape(build.reason)}</p></details>`;
    }
    const relicSection = builds
      ? `<section class="visual-section" id="${sections.equipment.id}"><h2>${sections.equipment.label}</h2>${buildChoices('relic')}<div id="substats" class="profile-substat-anchor">${builds.map(build => {
        const relic = build.relicBuild || profile.relicBuilds.find(item => item.id === build.relicBuildId);
        if (!relic) throw new Error(`Missing build equipment: ${doc.id}/${build.id}`);
        return `<div id="build-relic-${build.id}" data-build-panel="${build.id}">${relicContents(relic)}</div>`;
      }).join('')}</div></section>`
      : `<section class="visual-section" id="${sections.equipment.id}" data-choice-group data-relic-group><h2>${sections.equipment.label}</h2>${profile.relicBuilds.length > 1 ? `<div class="filter-chips build-choices" role="group" aria-label="유물 세팅">${profile.relicBuilds.map((build, index) => `<button type="button" data-choice="relic-${index}" data-relic-id="${escape(build.id)}" aria-controls="relic-${index}" aria-pressed="${index === 0}">${escape(build.name)}</button>`).join('')}</div>` : ''}<div id="substats" class="profile-substat-anchor">${profile.relicBuilds.map((build, index) => `<div id="relic-${index}" data-choice-panel>${relicContents(build)}</div>`).join('')}</div></section>`;
    const targetPanels = builds
      ? `${buildChoices('target')}${builds.map(build => `<div id="build-target-${build.id}" data-build-panel="${build.id}">${statTable(profile, build, `build-${build.id}-`, references)}</div>`).join('')}`
      : statTable(profile, profile, '', references);
    const role = upgrade?.commonRole || (profile.role.startsWith(classificationPrefix) ? profile.role.slice(classificationPrefix.length) : profile.role);
    return `<div class="character-guide">
      <a class="back-link" data-catalog-return href="${prefix}games/hsr/index.html?view=character">← 캐릭터 목록</a>
      ${profileHeading({
        prefix, name: profile.name, owner: { game: doc.game, id: profile.characterId },
        portrait: image('characters', profile.characterId, prefix, 'profile-portrait'),
        classification: characterClassification(profile, rarityById.get(profile.characterId), prefix, characterFilters[doc.game]),
        facts: releaseDates[profile.characterId] ? `<p class="profile-release-date">출시일 <time datetime="${releaseDates[profile.characterId]}">${releaseDates[profile.characterId]}</time></p>` : '',
        role,
      }, escape)}
      ${profileNavigation(sections)}
${upgradeComparison(profile, doc, references)}
      <article class="visual-article character-guide-sections">
        <section class="visual-section" id="${sections.stats.id}">
          <h2>${sections.stats.label}</h2>
${targetPanels}
        </section>
        <section class="visual-section" id="${sections.weapons.id}" data-choice-group data-cone-group>
          <h2>${sections.weapons.label}</h2>
          <div class="weapon-grid" role="group" aria-label="광추 선택">${coneButtons}</div>
          ${conePanels}
        </section>
        ${relicSection}
        ${profileOperations(sections.operations, `
          ${enhanced ? `<div class="operation-after">${visualGuide}</div><div class="operation-before">${basicGuide || `<p>${escape(upgrade.before)}</p>`}</div>` : visualGuide}
          ${operations ? `<details class="equipment-reason${enhanced ? ' operation-after' : ''}"><summary>운영 자세히</summary>${operations}</details>` : ''}
          ${CALCULATOR_SLOTS[profile.characterId] ? `<a class="text-link" href="${prefix}tools/aha/index.html">아하 속도 계산기 →</a>` : ''}
        `, '', Boolean(visualGuide))}
        <section class="visual-section" id="${sections.upgrades.id}"><h2>${sections.upgrades.label}</h2>
          <p class="investment-note${upgrade ? ' operation-after' : ''}">${escape(profile.eidolonAdvice)}</p>
          ${upgrade ? `<p class="investment-note operation-before">${escape(upgrade.beforeEidolonAdvice || '정련 미적용 성혼 효과입니다. 미적용 투자 우선순위는 확인되지 않았습니다.')}</p>` : ''}
          <div class="eidolon-list">${profile.eidolons.map(eidolon => {
          const changed = upgrade?.changes?.find(change => change.rank === eidolon.level);
          const tag = eidolon.recommended ? `<span class="recommend-tag${upgrade ? ' operation-after' : ''}">추천</span>` : '';
          const description = `<span class="eidolon-number">${eidolon.level}</span>${changed ? `<span class="rank-before">${escape(changed.originalName)}</span>` : ''}<span${changed ? ' class="rank-after"' : ''}>${escape(eidolon.short)}</span>${tag}`;
          const repeats = !eidolon.detail || eidolon.detail.trim().replace(/[.!?]+$/, '') === eidolon.short.trim().replace(/[.!?]+$/, '');
          if (!changed && repeats) return `<div class="eidolon-static">${description}</div>`;
          return `<details><summary>${description}</summary>${changed ? `<p class="rank-before">${escape(changed.before)}</p>` : ''}${!repeats ? `<p${changed ? ' class="rank-after"' : ''}>${escape(eidolon.detail)}</p>` : ''}</details>`;
        }).join('')}</div></section>
        <section class="visual-section" id="${sections.teams.id}"><div class="guide-party-heading"><h2>추천 편성</h2>${partyFinderLink(prefix, 'hsr', profile.characterId)}</div>${characterParties(profile, prefix)}</section>
        ${references.render({ heading: `기준과 출처 · ${doc.updated}`, basis: doc.basis })}
      </article></div>`.replace(/^[ \t]+$/gm, '');
  }

  let peerGuides;
  function equivalentGuides(doc, prefix) {
    if (!peerGuides) {
      // Index unordered sets for discovery only. Links keep the actual order,
      // pinned seat, primary damage dealer and investment rules of each guide.
      peerGuides = new Map();
      const bySet = new Map();
      const byId = new Map(docs.map(item => [item.id, item]));
      for (const team of partyData()?.teams || []) {
        const key = [...team.members].sort().join(',');
        const id = new URLSearchParams(team.href.split('?')[1] || '').get('party') || team.group;
        const target = byId.get(id);
        if (!target?.party) continue;
        const entry = { team, target };
        const same = bySet.get(key) || [];
        for (const other of same) {
          if (other.target === target) continue;
          for (const [from, to] of [[other, entry], [entry, other]]) {
            if (!peerGuides.has(from.target.id)) peerGuides.set(from.target.id, []);
            peerGuides.get(from.target.id).push({ key: from.team.members.join(','), ...to });
          }
        }
        same.push(entry);
        bySet.set(key, same);
      }
    }
    return (peerGuides.get(doc.id) || []).map(({ key, team, target }) =>
      `<a class="text-link" data-peer-lineup="${key}" data-peer-members="${team.members.join(',')}" data-peer-slots="${target.party.members.map(m => m.id).join(',')}" hidden href="${prefix}${escape(team.href)}">같은 멤버, 다른 운용 · ${escape(target.party.lead)} →</a>`).join('');
  }

  function partyDetail(doc, prefix) {
    const party = doc.party;
    const memberIds = new Set(party.members.map(member => member.id));
    if (party.members.length !== 4 || memberIds.size !== 4) {
      throw new Error(`Invalid party members: ${doc.id}`);
    }
    if (party.members.filter(member => Number(member.id) >= 8000).length > 1) {
      throw new Error(`Duplicate Trailblazer: ${doc.id}`);
    }
    const coreIds = new Set(party.coreMemberIds);
    if (!coreIds.size || coreIds.size !== party.coreMemberIds.length || [...coreIds].some(id => !memberIds.has(id))) {
      throw new Error(`Invalid party core: ${doc.id}`);
    }
    const replacementPairs = new Set();
    for (const alternative of party.alternatives || []) {
      if (!memberIds.has(alternative.replaces)) {
        throw new Error(`Missing replacement target: ${doc.id}/${alternative.name}`);
      }
      if (coreIds.has(alternative.replaces)) {
        throw new Error(`Cannot replace party core: ${doc.id}/${alternative.name}`);
      }
      const pair = `${alternative.replaces}:${alternative.id}`;
      if (memberIds.has(alternative.id) || replacementPairs.has(pair) || !alternative.reason?.trim()) {
        throw new Error(`Invalid replacement: ${doc.id}/${alternative.name}`);
      }
      if (Number(alternative.id) >= 8000 && party.members.some(member => Number(member.id) >= 8000 && member.id !== alternative.replaces)) {
        throw new Error(`Duplicate Trailblazer replacement: ${doc.id}/${alternative.name}`);
      }
      replacementPairs.add(pair);
    }
    // A published multi-seat rotation can have evidence without a cost plan.
    // Its members may only be offered together unless verified independently.
    const lineups = party.lineups || [];
    const linked = new Map();
    const keys = new Set([party.members.map(member => member.id).join(',')]);
    for (const row of lineups) {
      const ids = row.members;
      if (!Array.isArray(ids) || ids.length !== 4 || new Set(ids).size !== 4 ||
        ids.filter(id => Number(id) >= 8000).length > 1 || ids.filter(id => ['1001','1224'].includes(id)).length > 1 ||
        ids.some((id, i) => !slotMember(party, i, id)) || keys.has(ids.join(',')) ||
        !row.label?.trim() || !row.note?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(row.checked) ||
        !doc.sources.some(source => source.url === row.source)) {
        throw new Error(`Invalid published lineup: ${doc.id}/${row.label}`);
      }
      keys.add(ids.join(','));
      ids.forEach((id, i) => {
        const choice = slotMember(party, i, id);
        if (choice.lineupOnly && !linked.has(choice)) linked.set(choice, ids.join(','));
      });
    }
    if (party.alternatives?.some(option => option.lineupOnly && !linked.has(option))) {
      throw new Error(`Missing published lineup: ${doc.id}`);
    }
    const presets = lineups.flatMap(row => {
      const changes = row.members.flatMap((id, i) => id === party.members[i].id ? [] : [slotMember(party, i, id).name]);
      return changes.length < 2 ? [] : [`<li><button type="button" data-preset-lineup="${escape(row.members.join(','))}" aria-pressed="false">함께 교체 · ${escape(changes.join(' · '))}</button></li>`];
    });
    const known = new Set([doc.summary, party.note, ...party.steps]);
    const details = doc.sections.map(section => ({
      title: section.title,
      paragraphs: (section.paragraphs || []).filter(text => !known.has(text)),
      bullets: (section.bullets || []).filter(text => !known.has(text)),
    })).filter(section => section.paragraphs.length || section.bullets.length);
    const roster = party.members.map(member => {
      const alternatives = (party.alternatives || []).filter(alternative => alternative.replaces === member.id);
      const card = `<div class="roster-member" data-member-preview="${member.id}">
        ${partyMemberProfile(member, prefix, member.id, 'roster')}<span>${escape(member.role)}</span>
        ${partyReplacementBadges(member, alternatives.filter(option => !option.lineupOnly), prefix)}
        ${coreIds.has(member.id) ? '<small>메인 고정</small>' : ''}</div>`;
      const previewCards = alternatives.map(alternative => `<div class="roster-member" data-member-preview="${alternative.id}" hidden>
        ${partyMemberProfile(alternative, prefix, member.id, 'roster')}<span>${escape(alternative.role || member.name + ' 대체')}</span></div>`).join('');
      const alternativesHtml = alternatives.length ? `
        <details class="slot-alternatives" data-slot-alternatives>
          <summary data-alternative-summary><span class="sr-only">${escape(member.name)} </span><span data-choice-count>대체 후보 ${alternatives.length}명</span> <span class="replacement-selection" data-selected-replacement hidden></span></summary>
          <button type="button" class="restore-member" data-party-option="${member.id}" data-slot="${member.id}" aria-pressed="true">${escape(member.name)}로 복원</button>
          <ul${alternatives.length >= 5 ? ` class="many-alternatives" tabindex="0" aria-label="${escape(member.name)} 대체 후보 목록"` : ''}>${alternatives.map(alternative => `<li data-replaces="${member.id}">
            <div class="replacement-actions">
              ${partyMemberProfile(alternative, prefix, member.id, 'candidate')}
              ${alternative.lineupOnly
                ? `<button type="button" class="replacement-character" data-preset-lineup="${escape(linked.get(alternative))}" aria-pressed="false" aria-label="${escape(alternative.name)} 포함 편성으로 함께 교체">함께 교체</button>`
                : `<button type="button" class="replacement-character" data-party-option="${alternative.id}" data-slot="${member.id}" aria-pressed="false" aria-label="${escape(member.name)} 자리 교체 · ${escape(alternative.name)}">교체</button>`}
            </div>
            ${alternative.role ? `<small>${escape(alternative.role)}</small>` : ''}
            <details><summary>교체 조건</summary><p>${escape(alternative.reason)}</p></details>
          </li>`).join('')}</ul>
        </details>` : '';
      return `<div class="roster-slot" data-member-id="${member.id}">${card}${previewCards}<small data-guide-fixed hidden>캐릭터 고정</small>${alternativesHtml}</div>`;
    }).join('');
    const cost = partyCostGuide(doc, prefix);
    const calculator = calculatorForParty(party, prefix);
    const previewData = JSON.stringify({ members: party.members, alternatives: party.alternatives || [], coreMemberIds: party.coreMemberIds,
      ...(lineups.length && { lineups: lineups.map(({ members, label, note }) => ({ members, label, note })) }),
      ...(calculator && { calculator }) }).replace(/</g, '\\u003c');
    const unsupported = calculator ? party.members.filter(member => !calculator.slots[member.id]) : [];
    const calculatorCta = calculator ? `<div class="party-calc-cta">
      <p>아하 속도 계산기에서 현재 편성의 행동 순서를 확인해 보세요. 마을 속도는 예시값입니다.</p>
      <a class="button primary"${unsupported.length ? ' hidden' : ` href="${calculator.href}${party.members.map(member => calculator.slots[member.id]).join(',')}"`} data-calculator-link="${doc.id}">현재 편성으로 열기 <span aria-hidden="true">↗</span></a>
      <p role="status" data-calculator-unavailable${unsupported.length ? '' : ' hidden'}>${unsupported.length ? `계산기 미지원 캐릭터 · ${escape(unsupported.map(member => member.name).join(', '))}` : ''}</p>
    </div>` : '';
    const grouped = groupForParty.has(doc.id);
    const heading = grouped ? `<h2>${escape(party.lead)}</h2>` : `<h1>${escape(party.lead)}</h1>`;
    return `${grouped ? '' : `<a class="back-link" data-party-return href="${prefix}games/hsr/index.html?view=party&category=${party.category}">← ${categories[party.category]} 파티</a>`}
      <article class="visual-article" data-party-preview="${doc.id}">
        <script type="application/json" data-preview-data>${previewData}</script>
        <header class="party-header">${heading}<p data-base-summary>${escape(doc.summary)}</p></header>
        <section class="visual-section">
          <div class="section-heading"><h2>추천 편성</h2><button type="button" data-party-reset hidden>기본 편성</button></div>
          <p class="party-note" data-preview-status role="status">슬롯별 대체 후보를 펼쳐 교체 조건을 확인할 수 있습니다.</p>
          <div class="roster-grid">${roster}</div>
          ${presets.length ? `<div class="cost-variant-choices"><ul>${presets.join('')}</ul></div>` : ''}
          ${equivalentGuides(doc, prefix)}
          <p class="party-note" data-base-note>${escape(party.note)}</p>${calculatorCta}
        </section>
        ${cost.html}
        <section class="visual-section">
          <h2 data-operation-heading>이렇게 운영하세요</h2>
          <div data-preview-operation hidden><p class="party-note" data-preview-scope></p><ul class="replacement-operation"></ul></div>
          <div data-base-operation><ol class="rotation-steps">${party.steps.map(step => `<li>${escape(step)}</li>`).join('')}</ol>${details.length ? `
          <details class="equipment-reason"><summary>편성과 운영 자세히</summary>${detailedSections(details)}</details>` : ''}
          </div>
        </section>
        ${partyReferences(doc, cost.references)}
      </article>`.replace(/^[ \t]+$/gm, '');
  }
  function partyGroupDetail(group, prefix) {
    const variants = group.variants.map(id => docs.find(doc => doc.id === id));
    const buttons = variants.map((doc, index) => {
      const member = doc.party.members.find(item => item.id === doc.party.coreMemberIds[0]);
      return `<button type="button" class="party-lead-choice" data-choice="party-${doc.id}" aria-controls="party-${doc.id}" aria-pressed="${index === 0}">${image('characters', member.id, prefix)}<span>${escape(doc.party.lead)}</span></button>`;
    }).join('');
    const panels = variants.map((doc, index) => `<div id="party-${doc.id}" data-choice-panel${index ? ' hidden' : ''}>${partyDetail(doc, prefix)}</div>`).join('');
    return `<a class="back-link" data-party-return href="${prefix}games/hsr/index.html?view=party&category=${group.category}">← ${categories[group.category]} 파티</a>
      <header class="party-header"><h1>${escape(group.title)}</h1><p>효광 · 아하 · 펄 기본 편성</p></header>
      <section data-choice-group data-party-group aria-label="메인 딜러별 파티">
        <div class="party-lead-choices" role="group" aria-label="메인 딜러 선택">${buttons}</div>${panels}
      </section>`;
  }
  return { characterTile, partyTile, starRailCatalog, characterDetail, characterPreviewHeading, partyDetail, partyGroupDetail };
}

module.exports = { characterRarityStars, createVisuals, categories, slots, substatsForSlot };
