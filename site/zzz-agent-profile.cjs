const { loadAgentProfiles } = require('./zzz-agent-profile-data.cjs');
const { announced = [] } = require('./zzz-agents.json');
const { mindscape } = require('./zzz-mindscape.cjs');
const { agentClassification } = require('./zzz-catalog-icons.cjs');
const { skillGuide, zzzPotentialSwitch } = require('./skill-guide.cjs');
const { weaponIdentity } = require('./weapon-card.cjs');
const { partyFinderLink, guideSections, profileEquipmentSlot, profileHeading, profileNavigation, profileOperations, profileReferences, profileSubstats, sameOrder, targetTable } = require('./character-guide.cjs');

const sections = guideSections.zzz;
const announcedIds = new Set(announced.filter(agent => typeof agent.id === 'string' && /^[a-z]+(?:-[a-z0-9]+)*$/.test(agent.id)).map(agent => agent.id));

function agentProfilePath(id) {
  if (typeof id !== 'string' || (!/^\d+$/.test(id) && !announcedIds.has(id))) {
    throw new Error('젠레스 에이전트의 게임 ID 또는 공식 발표 도감 ID가 필요합니다.');
  }
  return `games/zzz/agents/${id}/index.html`;
}

function itemImage(item, prefix, escape, size, label = '') {
  if (!item.image) return '';
  return `<img src="${prefix}${escape(item.image)}" alt="${escape(label)}" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

function profileFactionMark(agent, { catalogAssets, prefix, escape }) {
  const confirmed = Object.values(catalogAssets?.factions || {}).filter(row =>
    Array.isArray(row?.profileAgents) && typeof row.profileName === 'string' && row.path);
  const observed = confirmed.find(row => row.profileAgents.includes(agent.id));
  const matchingName = confirmed.filter(row => !row.profileVariant &&
    (row.profileName === agent.faction || row.profileAliases?.includes(agent.faction)));
  const asset = observed || (matchingName.length === 1 ? matchingName[0] : null);
  return asset?.path ? `<img class="zzz-profile-faction-mark" data-zzz-profile-faction="${escape(asset.id)}" src="${prefix}${escape(asset.path)}" alt="" width="22" height="22" decoding="async">` : '';
}

function engineIdentity(option, { prefix, escape }) {
  return weaponIdentity({
    imageHtml: itemImage(option, prefix, escape, 80),
    name: option.name,
    rankHtml: option.rank ? `<span class="weapon-grade" data-engine-rank="${escape(option.rank)}">${escape(option.rank)}급</span>` : '',
    kind: option.kind,
    ownerLabel: option.ownerLabel,
  }, escape);
}

function optionButtons(group, label, options, context, { artwork = false, statChoices = false, statOnly = false } = {}) {
  const { escape } = context;
  return `<div class="${artwork ? 'weapon-grid' : 'filter-chips build-choices zzz-profile-options'}" role="group" aria-label="${label}" ${statOnly ? 'data-profile-stat-options' : 'data-profile-options'} hidden>
      ${options.map(option => `<button type="button"${artwork ? ' class="weapon-choice"' : ''} ${statOnly ? 'data-profile-stat-option' : 'data-profile-option'}="${escape(option.id)}" aria-controls="${group}-${escape(option.id)}${statChoices ? ` target-${escape(option.id)}` : ''}" aria-pressed="false">
        ${artwork ? engineIdentity(option, context) : escape(option.name)}
      </button>`).join('')}
    </div>`;
}

function choiceSection(group, label, options, context, render, { artwork = false, statChoices = false } = {}) {
  if (!options?.length) return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';
  const { escape } = context;
  const panels = options.map(option => `<article class="${artwork ? 'weapon-panel' : 'zzz-profile-panel'}" id="${group}-${escape(option.id)}" data-profile-panel="${escape(option.id)}">
      <h3>${artwork ? engineIdentity(option, context) : escape(option.name)}</h3>
      ${render(option, context)}
    </article>`).join('');
  return `<div data-profile-choice="${group}">
    ${artwork || options.length > 1 ? optionButtons(group, label, options, context, { artwork, statChoices }) : ''}
    ${group === 'disc' ? `<div id="substats" class="profile-substat-anchor">${panels}</div>` : panels}
  </div>`;
}

function statTable(stats, { escape, references, upcoming }, build = null, otherBuilds = []) {
  if (!stats.length) return `<p class="zzz-profile-empty">이 세팅의 목표 스탯 자료가 없습니다.</p>${otherBuilds.map(option =>
    `<a class="text-link" href="?disc=${escape(encodeURIComponent(option.id))}#setup">${escape(option.name)} 목표 스탯 보기 →</a>`).join('')}`;
  for (const stat of stats) references.add(stat.sources, '목표 스탯');
  return targetTable({ rows: stats, prefix: build ? `zzz-target-${escape(build.id)}-stat` : 'zzz-target-stat',
    caption: build?.name || '목표 스탯', upcoming, extraClass: 'zzz-stat-table' }, escape);
}

function setup(profile, context, statChoices) {
  const { escape } = context;
  const stats = profile?.stats || [];
  if (!stats.length) return statTable(stats, context);
  return statChoices
    ? `${optionButtons('disc', '목표 스탯 세팅 선택', profile.discBuilds, context, { statChoices, statOnly: true })}${profile.discBuilds.map(build => `<div class="zzz-profile-target" id="target-${escape(build.id)}" data-profile-stat-panel="${escape(build.id)}">
        <h3 class="sr-only">${escape(build.name)} 목표 스탯</h3>
         ${statTable(stats.filter(stat => !stat.profileId || stat.profileId === build.id), context, build,
           profile.discBuilds.filter(option => option.id !== build.id && stats.some(stat => stat.profileId === option.id)))}
       </div>`).join('')}` : statTable(stats, context);
}

function playNotes(profile, escape, visual) {
  const tips = profile?.guideTips || [];
  if ((!profile?.skills?.length || visual) && !profile?.summary && !tips.length) return '';
  return `${!visual && profile?.skills?.length ? `<p><strong>스킬 우선순위</strong> ${profile.skills.map(escape).join(' → ')}</p>` : ''}
    ${profile?.summary ? `<p>${escape(profile.summary)}</p>` : ''}
    ${tips.length ? `<ul class="zzz-profile-tips">${tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul>` : ''}`;
}

function weapon(option, { escape }) {
  return `<p>${escape(option.reason)}</p>
    ${option.condition && option.condition !== option.kind && option.condition !== option.reason ? `<p class="zzz-profile-condition">${escape(option.condition)}</p>` : ''}
    ${option.refinement ? `<p class="zzz-profile-condition">${escape(option.refinement)}</p>` : ''}
    ${option.detail && option.detail !== option.reason ? `<details class="zzz-profile-disclosure"><summary>효과 자세히</summary><p>${escape(option.detail)}</p></details>` : ''}`;
}

function discSubstats(build, escape) {
  const slots = build.slots.filter(slot => slot.substats.length);
  // A source-provided slot list can represent the common priority only when the other lists
  // agree with it as written or differ solely by excluding their own main stat.
  const inferred = slots.length === 6 ? slots.find(candidate => slots.every(slot =>
    sameOrder(candidate.substats, slot.substats) || sameOrder(candidate.substats.filter(value => value !== slot.mainStat), slot.substats))) : undefined;
  return profileSubstats({
    general: build.substats.length ? build.substats : inferred?.substats,
    slots: slots.map(slot => ({ id: slot.slot, label: `${slot.slot}번`, stats: slot.substats })),
    attrsPrefix: 'disc', heading: 'h4', separator: ' → ', escape,
  });
}

function discs(build, { prefix, escape }) {
  const slots = new Map(build.slots.map(slot => [slot.slot, slot]));
  const setItems = build.setItems || [];
  const setNames = setItems.length ? setItems.map(set => `${escape(set.name)} ${set.pieces}세트`) : build.sets.map(escape);
  return `${setNames.length ? `<p class="zzz-profile-set-names">${setNames.join(' + ')}</p>` : ''}
    <ol class="zzz-profile-discs profile-gear-slots" role="list" aria-label="디스크별 주옵션">${Array.from({ length: 6 }, (_, index) => {
      const number = index + 1;
      const slot = slots.get(number);
      return profileEquipmentSlot({
        attrs: `data-disc-slot="${number}"`,
        slotLabel: `${number}번`,
        labelContext: '디스크',
        image: slot && itemImage(slot, prefix, escape, 80, slot.name),
        mainStat: slot?.mainStat,
        mainStatAttrs: 'data-disc-main-stat',
      }, escape);
    }).join('')}</ol>
    ${discSubstats(build, escape)}
    <details class="zzz-profile-disclosure" data-disc-reason>
      <summary>이 조합을 추천하는 이유</summary>
      <p>${escape(build.reason)}</p>
      ${build.condition && build.condition !== build.reason ? `<p class="zzz-profile-condition">${escape(build.condition)}</p>` : ''}
      ${setItems.some(set => set.effect) ? `<dl class="zzz-profile-disc-sets">${setItems.filter(set => set.effect).map(set => `<div data-disc-set="${escape(set.id)}">
        <dt>${escape(set.name)} ${set.pieces}세트</dt><dd>${escape(set.effect)}</dd>
      </div>`).join('')}</dl>` : ''}
    </details>`;
}

function agentProfilePage({ agent, profile, teamHtml = '', docs = [], hrefFor, prefix, escape, scriptVersion, catalogAssets, skillBook, potential }) {
  const guide = docs.find(doc => doc.game === 'zzz' && (doc.id === agent.guide || doc.id === profile?.guideId));
  const upcoming = agent.releaseStatus === 'upcoming';
  const references = profileReferences(escape);
  const announcementOnly = announcedIds.has(agent.id);
  const factionMark = profileFactionMark(agent, { catalogAssets, prefix, escape });
  const context = { prefix, escape, references, upcoming };
  const releaseDateTime = upcoming && agent.releaseAt ? agent.releaseAt : agent.released;
  const releaseDate = upcoming && agent.releaseAt ? agent.releaseAt.slice(0, 16).replace('T', ' ') + ' KST' : agent.released;
  const statChoices = profile?.discBuilds?.length > 1 && profile.stats?.some(stat => stat.profileId);
  const entry = skillBook?.characters[agent.id];
  references.add(agent.sources, '공식 에이전트 공개');
  if (upcoming) references.add(agent.releaseSources?.map((url, index) => ({
    url, label: index === 0 ? '공식 한국 출시 일정' : '공식 출시 참고 ' + index,
  })), '한국 출시');
  references.add(profile?.sources, '육성 개요');
  references.add(entry?.sources, '스킬·운용');
  const visualGuide = potential && entry
    ? `<div class="operation-after">${skillGuide(skillBook, entry, prefix, escape, { flows: potential.flows })}</div>
        <div class="operation-before">${skillGuide(skillBook, entry, prefix, escape, {
          skills: entry.beforeSkills || [],
          priorityNote: !entry.beforeSkills?.length ? '잠재력 미적용 스킬 우선순위는 확인되지 않았습니다.'
            : entry.beforeSkills.length < entry.skills.length ? '잠재력 미적용 우선순위는 확인된 스킬만 표시했습니다.' : '',
        })}</div>`
    : skillGuide(skillBook, entry, prefix, escape);
  const notes = playNotes(profile, escape, Boolean(visualGuide));
  const operationContent = `${visualGuide}${visualGuide && notes ? `<details class="equipment-reason${potential ? ' operation-after' : ''}"><summary>운영 자세히</summary>${notes}</details>` : notes}`;
  const available = {
    weapons: profile?.weaponOptions?.length, equipment: profile?.discBuilds?.length, stats: profile?.stats?.length,
    operations: operationContent, upgrades: profile?.cinema?.length, teams: teamHtml,
  };
  const visibleSections = upcoming ? Object.fromEntries(Object.entries(sections).filter(([key]) => available[key])) : sections;
  const contents = {
    weapons: choiceSection('w-engine', 'W-엔진 선택', profile?.weaponOptions, context, weapon, { artwork: true }),
    equipment: choiceSection('disc', '드라이브 디스크 세팅 선택', profile?.discBuilds, context, discs, { statChoices }),
    stats: setup(profile, context, statChoices),
    upgrades: mindscape(profile?.cinema, profile?.cinemaNote, { escape,
      sourceLinks: sources => { references.add(sources, '형상 시네마'); return ''; } }),
    teams: teamHtml || '<p class="zzz-profile-empty">확인된 편성이 없습니다.</p>',
  };
  const introduction = announcementOnly && agent.summary ? `<section class="zzz-profile-section" aria-labelledby="zzz-profile-announcement">
      <h2 id="zzz-profile-announcement">에이전트 소개</h2><p>${escape(agent.summary)}</p>
    </section>` : '';
  return `<article class="zzz-profile" data-zzz-agent-profile="${escape(agent.id)}">
    <a class="back-link zzz-profile-back" data-zzz-catalog-return href="${prefix}games/zzz/index.html">← 캐릭터 목록</a>
    ${profileHeading({
      prefix, name: agent.name, owner: !upcoming && { game: 'zzz', id: agent.id },
      portrait: `<img class="profile-portrait" src="${prefix}${escape(agent.portrait)}" alt="" width="100" height="100" decoding="async">`,
      classification: agentClassification(agent, { catalogAssets, prefix, escape, showRankLabel: true }),
      status: upcoming ? `<p class="zzz-profile-status">${agent.releaseVersion ? `${escape(agent.releaseVersion)} ` : ''}미출시</p>` : '',
      facts: `<dl class="zzz-profile-facts">
          ${agent.faction ? `<div><dt>소속</dt>${factionMark
            ? `<dd class="zzz-profile-affiliation">${factionMark}<span>${escape(agent.faction)}</span></dd>`
            : `<dd>${escape(agent.faction)}</dd>`}</div>` : ''}
          <div><dt>${upcoming ? '출시 예정' : '출시일'}</dt><dd>${releaseDateTime
            ? `<time datetime="${escape(releaseDateTime)}">${escape(releaseDate)}</time>` : '출시일 미정'}</dd></div>
        </dl>`,
      role: profile?.role,
      extraClass: 'zzz-profile-heading',
      roleClass: 'zzz-profile-role',
    }, escape)}
    ${agent.rankNote ? `<p class="zzz-rank-note">${escape(agent.rankNote)}</p>` : ''}
    ${Object.keys(visibleSections).length ? profileNavigation(visibleSections, 'zzz-profile-nav') : introduction}
    ${potential ? zzzPotentialSwitch(agent.id, potential, escape, references) : ''}
    ${Object.entries(visibleSections).map(([key, { id, label }]) => key === 'operations'
      ? profileOperations(sections.operations, operationContent, 'zzz-profile-operations', Boolean(visualGuide))
      : `<section class="zzz-profile-section" id="${id}" aria-labelledby="heading-${id}">
      ${key === 'teams' && teamHtml && !upcoming
        ? `<div class="guide-party-heading"><h2 id="heading-${id}">${label}</h2>${partyFinderLink(prefix, 'zzz', agent.id)}</div>`
        : `<h2 id="heading-${id}">${label}</h2>`}
      ${contents[key]}
      ${key === 'teams' && !upcoming && teamHtml?.includes('data-zzz-formation-data')
        ? `<a class="text-link party-browse-link" href="${prefix}games/zzz/index.html?view=party&amp;with=${escape(agent.id)}">${escape(agent.name)} 파티 모아보기 →</a>` : ''}
    </section>`).join('')}
    ${upcoming && !announcementOnly && Object.keys(visibleSections).length < Object.keys(sections).length ? `<p class="profile-stat-condition">공개 대기 · ${Object.entries(sections).filter(([key]) => !available[key]).map(([, section]) => section.label).join(' · ')}</p>` : ''}
    ${guide && hrefFor ? `<section class="zzz-profile-section" aria-labelledby="zzz-profile-related">
      <h2 id="zzz-profile-related">관련 가이드</h2>
      <a class="text-link" href="${prefix}${escape(hrefFor(guide))}">${escape(guide.title)} <span aria-hidden="true">→</span></a>
    </section>` : ''}
    ${references.render(profile?.reviewedOn ? { heading: `기준과 출처 · ${profile.reviewedOn}` } : {})}
  </article>
  <script src="${prefix}site/zzz-agent-profile.js${scriptVersion ? `?v=${escape(scriptVersion)}` : ''}" defer></script>`;
}

module.exports = { loadAgentProfiles, agentProfilePage, agentProfilePath };
