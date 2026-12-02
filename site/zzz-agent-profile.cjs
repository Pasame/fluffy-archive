const { loadAgentProfiles, statTiers } = require('./zzz-agent-profile-data.cjs');
const { mindscape } = require('./zzz-mindscape.cjs');
const { agentMetaIcons, zzzCatalogTabs } = require('./zzz-catalog-icons.cjs');
const { weaponIdentity } = require('./weapon-card.cjs');

const sections = [
  ['w-engines', 'W-엔진', '추천 W-엔진'],
  ['drive-discs', '드라이브 디스크', '추천 드라이브 디스크'],
  ['setup', '목표 스탯'],
  ['mindscape', '형상 시네마'],
  ['recommended-teams', '추천 편성'],
];

function agentProfilePath(id) {
  if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error('젠레스 에이전트의 게임 ID가 필요합니다.');
  return `games/zzz/agents/${id}/index.html`;
}

function sourceLinks(sources, escape) {
  if (!sources?.length) return '';
  return `<details class="zzz-profile-sources">
    <summary>출처</summary>
    <ul>${sources.map(({ label, url }) => `<li><a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} <span aria-hidden="true">↗</span></a></li>`).join('')}</ul>
  </details>`;
}

function itemImage(item, prefix, escape, size, label = '') {
  if (!item.image) return '';
  return `<img src="${prefix}${escape(item.image)}" alt="${escape(label)}" width="${size}" height="${size}" loading="lazy" decoding="async">`;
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
  return `<div class="${artwork ? 'weapon-grid' : 'zzz-profile-options'}" role="group" aria-label="${label}" ${statOnly ? 'data-profile-stat-options' : 'data-profile-options'} hidden>
      ${options.map(option => `<button type="button"${artwork ? ' class="weapon-choice"' : ''} ${statOnly ? 'data-profile-stat-option' : 'data-profile-option'}="${escape(option.id)}" aria-controls="${group}-${escape(option.id)}${statChoices ? ` target-${escape(option.id)}` : ''}" aria-pressed="false">
        ${artwork ? engineIdentity(option, context) : escape(option.name)}
      </button>`).join('')}
    </div>`;
}

function choiceSection(group, label, options, context, render, { artwork = false, statChoices = false } = {}) {
  if (!options?.length) return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';
  const { escape } = context;
  return `<div data-profile-choice="${group}">
    ${optionButtons(group, label, options, context, { artwork, statChoices })}
    ${options.map(option => `<article class="${artwork ? 'weapon-panel' : 'zzz-profile-panel'}" id="${group}-${escape(option.id)}" data-profile-panel="${escape(option.id)}">
      <h3>${artwork ? engineIdentity(option, context) : escape(option.name)}</h3>
      ${render(option, context)}
    </article>`).join('')}
  </div>`;
}

function statSourceLinks(stats, escape) {
  const byUrl = new Map();
  for (const stat of stats) {
    for (const source of stat.sources || []) {
      if (!byUrl.has(source.url)) byUrl.set(source.url, { ...source, names: new Set() });
      byUrl.get(source.url).names.add(stat.name);
    }
  }
  if (!byUrl.size) return '';
  return `<details class="zzz-profile-sources zzz-stat-sources">
    <summary>목표 스탯 출처</summary>
    <ul>${[...byUrl.values()].map(({ label, url, names }) => `<li><a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} <span aria-hidden="true">↗</span></a><small>${[...names].map(escape).join(' · ')}</small></li>`).join('')}</ul>
  </details>`;
}

function statTable(stats, escape, build = null) {
  if (!stats.length) return '<p class="zzz-profile-empty">이 세팅의 목표 스탯 자료가 없습니다.</p>';
  const prefix = build ? `zzz-target-${escape(build.id)}-stat` : 'zzz-target-stat';
  const notes = [];
  function mark(value, text, label) {
    if (!text) return escape(value);
    const number = notes.length + 1;
    const reference = `${prefix}-ref-${number}`;
    const note = `${prefix}-note-${number}`;
    const tooltip = `${prefix}-tooltip-${number}`;
    notes.push({ note, reference, label, text });
    return `<span class="zzz-stat-value">${escape(value)}<span class="stat-note" data-stat-note><a class="stat-note-link" href="#${note}" id="${reference}" aria-label="${escape(label)} 각주 ${number}" aria-describedby="${tooltip}"><sup>[${number}]</sup></a><span class="stat-tooltip" role="tooltip" id="${tooltip}">${escape(text)}</span></span></span>`;
  }
  return `<table class="stat-tier-table zzz-stat-table" role="table">
      <caption class="sr-only">${build ? `${escape(build.name)} ` : ''}추천 스탯·준종결·종결 비교</caption>
      <thead role="rowgroup"><tr role="row"><th scope="col">스탯</th>${statTiers.map(([, title]) => `<th scope="col">${title}</th>`).join('')}</tr></thead>
      <tbody role="rowgroup">${stats.map(stat => {
        const annotations = stat.annotations || {};
        const common = Object.values(annotations).includes(stat.condition) ? '' : stat.condition;
        return `<tr role="row">
          <th scope="row">${mark(stat.name, common, stat.name)}</th>
          ${statTiers.map(([key, title]) => `<td data-tier="${title}">${mark(stat[key] || '—', annotations[key], `${stat.name} · ${title}`)}</td>`).join('')}
        </tr>`;
      }).join('')}</tbody>
    </table>
    ${statSourceLinks(stats, escape)}
    ${notes.length ? `<div class="stat-footnotes"><h3>스탯 조건과 각주</h3><ol>${notes.map(({ note, reference, label, text }) => `<li id="${note}" tabindex="-1"><strong>${escape(label)}</strong> ${escape(text)} <a href="#${reference}" aria-label="${escape(label)} 스탯으로 돌아가기">↑</a></li>`).join('')}</ol></div>` : ''}`;
}

function setup(profile, context, statChoices) {
  const { escape } = context;
  const stats = profile?.stats || [];
  if (!stats.length) return statTable(stats, escape);
  return `<p class="zzz-profile-condition">${statChoices ? '선택한 세팅 기준 · ' : ''}—는 확인된 수치 없음</p>${statChoices
    ? `${optionButtons('disc', '목표 스탯 세팅 선택', profile.discBuilds, context, { statChoices, statOnly: true })}${profile.discBuilds.map(build => `<div class="zzz-profile-target" id="target-${escape(build.id)}" data-profile-stat-panel="${escape(build.id)}">
        <h3>${escape(build.name)} 목표 스탯</h3>
        ${statTable(stats.filter(stat => !stat.profileId || stat.profileId === build.id), escape, build)}
      </div>`).join('')}` : statTable(stats, escape)}`;
}

function playNotes(profile, escape) {
  const tips = profile?.guideTips || [];
  if (!profile?.skills?.length && !profile?.summary && !tips.length && !profile?.sources?.length) return '';
  return `<details class="zzz-profile-disclosure zzz-profile-operations" id="zzz-profile-operations">
    <summary>기본 운영과 스킬 우선순위</summary>
    ${profile.skills?.length ? `<p><strong>스킬 우선순위</strong> ${profile.skills.map(escape).join(' → ')}</p>` : ''}
    ${profile.summary ? `<p>${escape(profile.summary)}</p>` : ''}
    ${tips.length ? `<ul class="zzz-profile-tips">${tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul>` : ''}
    ${sourceLinks(profile.sources, escape)}
  </details>`;
}

function weapon(option, { escape }) {
  return `<p>${escape(option.reason)}</p>
    ${option.condition && option.condition !== option.kind && option.condition !== option.reason ? `<p class="zzz-profile-condition">${escape(option.condition)}</p>` : ''}
    ${option.refinement ? `<p class="zzz-profile-condition">${escape(option.refinement)}</p>` : ''}
    ${option.detail && option.detail !== option.reason ? `<details class="zzz-profile-disclosure"><summary>효과 자세히</summary><p>${escape(option.detail)}</p></details>` : ''}`;
}

function discSubstats(build, escape) {
  const sameOrder = (first, second) => first.length === second.length && first.every((value, index) => value === second[index]);
  const slots = build.slots.filter(slot => slot.substats.length);
  // A source-provided slot list can represent the common priority only when the other lists
  // agree with it as written or differ solely by excluding their own main stat.
  const inferred = slots.length === 6 ? slots.find(candidate => slots.every(slot =>
    sameOrder(candidate.substats, slot.substats) || sameOrder(candidate.substats.filter(value => value !== slot.mainStat), slot.substats))) : undefined;
  const general = build.substats.length ? build.substats : inferred?.substats;
  if (!general?.length && !slots.length) return '';
  const showPerSlot = slots.some(slot => !general || !sameOrder(general, slot.substats));
  const order = stats => stats.map(escape).join(' → ');
  const grouped = new Map();
  if (showPerSlot) {
    for (const slot of slots) {
      const key = JSON.stringify(slot.substats);
      if (!grouped.has(key)) grouped.set(key, { stats: slot.substats, numbers: [] });
      grouped.get(key).numbers.push(slot.slot);
    }
  }
  return `<div class="zzz-profile-substats">
      <h4>부옵션 우선순위</h4>
      ${general?.length ? `<p data-disc-substat-priority>${order(general)}</p>` : ''}
      ${showPerSlot ? `<details class="zzz-profile-disclosure" data-disc-substat-details>
        <summary>슬롯별 부옵션 보기</summary>
        <dl>${[...grouped.values()].map(({ stats, numbers }) => `<div><dt>${numbers.map(number => `${number}번`).join('·')}</dt><dd data-disc-substat-slots="${numbers.join(' ')}">${order(stats)}</dd></div>`).join('')}</dl>
      </details>` : ''}
    </div>`;
}

function discs(build, { prefix, escape }) {
  const slots = new Map(build.slots.map(slot => [slot.slot, slot]));
  const setItems = build.setItems || [];
  const setNames = setItems.length ? setItems.map(set => `${escape(set.name)} ${set.pieces}세트`) : build.sets.map(escape);
  return `${setNames.length ? `<p class="zzz-profile-set-names">${setNames.join(' + ')}</p>` : ''}
    <ol class="zzz-profile-discs" role="list" aria-label="디스크별 주옵션">${Array.from({ length: 6 }, (_, index) => {
      const number = index + 1;
      const slot = slots.get(number);
      return `<li data-disc-slot="${number}">
        <span class="zzz-profile-disc-number">${number}<span class="sr-only">번 디스크</span></span>
        ${slot ? itemImage(slot, prefix, escape, 80, slot.name) : ''}
        <strong data-disc-main-stat>${escape(slot?.mainStat || '—')}</strong>
      </li>`;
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

function agentProfilePage({ agent, profile, teamHtml = '', docs = [], hrefFor, prefix, escape, scriptVersion, catalogAssets }) {
  const guide = docs.find(doc => doc.game === 'zzz' && (doc.id === agent.guide || doc.id === profile?.guideId));
  const context = { prefix, escape };
  const upcoming = agent.releaseStatus === 'upcoming';
  const releaseDateTime = upcoming && agent.releaseAt ? agent.releaseAt : agent.released;
  const releaseDate = upcoming && agent.releaseAt ? agent.releaseAt.slice(0, 16).replace('T', ' ') + ' KST' : agent.released;
  const statChoices = profile?.discBuilds?.length > 1 && profile.stats?.some(stat => stat.profileId);
  const contents = [
    choiceSection('w-engine', 'W-엔진 선택', profile?.weaponOptions, context, weapon, { artwork: true }),
    choiceSection('disc', '드라이브 디스크 세팅 선택', profile?.discBuilds, context, discs, { statChoices }),
    setup(profile, context, statChoices) + playNotes(profile, escape),
    mindscape(profile?.cinema, profile?.cinemaNote, { escape, sourceLinks }),
    teamHtml || '<p class="zzz-profile-empty">확인된 편성이 없습니다.</p>',
  ];
  return `<article class="zzz-profile" data-zzz-agent-profile="${escape(agent.id)}">
    <a class="back-link zzz-profile-back" data-zzz-catalog-return href="${prefix}games/zzz/index.html">← 에이전트 도감</a>
    ${zzzCatalogTabs({ active: 'agents', prefix })}
    <header class="zzz-profile-heading">
      <img src="${prefix}${escape(agent.portrait)}" alt="" width="100" height="100" decoding="async">
      <div>
        <h1>${escape(agent.name)}</h1>
        ${upcoming ? `<p class="zzz-profile-status">${agent.releaseVersion ? `${escape(agent.releaseVersion)} ` : ''}미출시</p>` : ''}
        <div class="zzz-profile-meta">${agentMetaIcons(agent, { catalogAssets, prefix, escape, showLabels: true })}</div>
        <dl class="zzz-profile-facts">
          <div><dt>소속</dt><dd>${escape(agent.faction)}</dd></div>
          <div><dt>${upcoming ? '한국 출시 예정' : '한국 출시일'}</dt><dd><time datetime="${escape(releaseDateTime)}">${escape(releaseDate)}</time></dd></div>
        </dl>
        ${profile?.role ? `<p class="zzz-profile-role">${escape(profile.role)}</p>` : ''}
      </div>
    </header>
    ${agent.rankNote ? `<p class="zzz-rank-note">${escape(agent.rankNote)}</p>` : ''}
    <nav class="zzz-profile-nav" aria-label="육성 상세 바로가기">
      ${sections.map(([id, title]) => `<a href="#${id}">${title}</a>`).join('')}
    </nav>
    ${sections.map(([id, label, title = label], i) => `<section class="zzz-profile-section" id="${id}" aria-labelledby="heading-${id}">
      <h2 id="heading-${id}">${title}</h2>
      ${contents[i]}
    </section>`).join('')}
    ${guide && hrefFor ? `<section class="zzz-profile-section" aria-labelledby="zzz-profile-related">
      <h2 id="zzz-profile-related">관련 가이드</h2>
      <a class="text-link" href="${prefix}${escape(hrefFor(guide))}">${escape(guide.title)} <span aria-hidden="true">→</span></a>
    </section>` : ''}
  </article>
  <script src="${prefix}site/zzz-agent-profile.js${scriptVersion ? `?v=${escape(scriptVersion)}` : ''}" defer></script>`;
}

module.exports = { loadAgentProfiles, agentProfilePage, agentProfilePath };
