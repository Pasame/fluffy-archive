const { loadAgentProfiles } = require('./zzz-agent-profile-data.cjs');
const { agentMetaIcons, zzzCatalogTabs } = require('./zzz-catalog-icons.cjs');

const sections = [
  ['setup', '세팅'],
  ['w-engines', 'W-엔진'],
  ['drive-discs', '드라이브 디스크'],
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

function itemImage(item, prefix, escape, size) {
  if (!item.image) return '';
  return `<img src="${prefix}${escape(item.image)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

function choiceSection(group, label, options, context, render) {
  if (!options?.length) return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';
  const { prefix, escape } = context;
  return `<div data-profile-choice="${group}">
    <div class="zzz-profile-options" role="group" aria-label="${label}" data-profile-options hidden>
      ${options.map(option => `<button type="button" data-profile-option="${escape(option.id)}" aria-controls="${group}-${escape(option.id)}" aria-pressed="false">
        ${itemImage(option, prefix, escape, 36)}<span>${escape(option.name)}${option.kind ? `<small>${escape(option.kind)}</small>` : ''}</span>
      </button>`).join('')}
    </div>
    ${options.map(option => `<article class="zzz-profile-panel" id="${group}-${escape(option.id)}" data-profile-panel="${escape(option.id)}">
      <h3>${escape(option.name)}${option.kind ? `<small>${escape(option.kind)}</small>` : ''}</h3>
      ${render(option, context)}
      ${sourceLinks(option.sources, escape)}
    </article>`).join('')}
  </div>`;
}

function statTable(stats, escape) {
  if (!stats.length) return '<p class="zzz-profile-empty">이 세팅의 목표 스탯 자료가 없습니다.</p>';
  return `<div class="zzz-profile-stats">
      <table><thead><tr><th scope="col">스탯</th><th scope="col">추천</th><th scope="col">준종결</th><th scope="col">종결</th></tr></thead>
        <tbody>${stats.map(stat => `<tr><th scope="row">${escape(stat.name)}${stat.condition ? `<small>${escape(stat.condition)}</small>` : ''}${sourceLinks(stat.sources, escape)}</th>
          <td>${escape(stat.recommended || '—')}</td><td>${escape(stat.nearFinal || '—')}</td><td>${escape(stat.final || '—')}</td></tr>`).join('')}</tbody>
      </table>
    </div>`;
}

function setup(profile, escape) {
  const stats = profile?.stats || [];
  const tips = profile?.guideTips || [];
  if (!profile?.role && !profile?.skills?.length && !profile?.summary && !stats.length && !tips.length) {
    return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';
  }
  const builds = profile?.discBuilds || [];
  const targets = builds.length > 1 && stats.some(stat => stat.profileId)
    ? builds.map(build => `<div data-profile-stat-panel="${escape(build.id)}">
        <h3>${escape(build.name)} 목표 스탯</h3>
        ${statTable(stats.filter(stat => !stat.profileId || stat.profileId === build.id), escape)}
      </div>`).join('') : stats.length ? statTable(stats, escape) : '';
  return `${profile.role ? `<p><strong>역할</strong> ${escape(profile.role)}</p>` : ''}
    ${profile.skills?.length ? `<p><strong>스킬 우선순위</strong> ${profile.skills.map(escape).join(' → ')}</p>` : ''}
    ${profile.summary ? `<p>${escape(profile.summary)}</p>` : ''}
    ${tips.length ? `<ul class="zzz-profile-tips">${tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul>` : ''}
    ${targets}
    ${sourceLinks(profile.sources, escape)}`;
}

function weapon(option, { prefix, escape }) {
  return `<div class="zzz-profile-weapon">
    ${itemImage(option, prefix, escape, 60)}
    <div>
      <p>${escape(option.reason)}</p>
      ${option.condition && option.condition !== option.kind ? `<p class="zzz-profile-condition">${escape(option.condition)}</p>` : ''}
      ${option.refinement ? `<p class="zzz-profile-condition">${escape(option.refinement)}</p>` : ''}
      ${option.detail ? `<p>${escape(option.detail)}</p>` : ''}
    </div>
  </div>`;
}

function discs(build, { prefix, escape }) {
  const slots = new Map(build.slots.map(slot => [slot.slot, slot]));
  return `<p>${escape(build.reason)}</p>
    ${build.condition ? `<p class="zzz-profile-condition">${escape(build.condition)}</p>` : ''}
    ${build.setItems?.length ? `<ul class="zzz-profile-disc-sets">${build.setItems.map(set => `<li data-disc-set="${escape(set.id)}">
      ${itemImage(set, prefix, escape, 44)}<div><strong>${escape(set.name)} ${set.pieces}세트</strong>${set.effect ? `<p>${escape(set.effect)}</p>` : ''}</div>
    </li>`).join('')}</ul>` : build.sets.length ? `<p>${build.sets.map(escape).join(' + ')}</p>` : ''}
    <ol class="zzz-profile-discs">${Array.from({ length: 6 }, (_, index) => {
      const number = index + 1;
      const slot = slots.get(number);
      return `<li data-disc-slot="${number}">
        ${slot ? itemImage(slot, prefix, escape, 42) : ''}
        <div><h4>${number}번${slot?.name ? ` · ${escape(slot.name)}` : ''}</h4>
          <dl><div><dt>주 옵션</dt><dd>${escape(slot?.mainStat || '—')}</dd></div>
            ${slot?.substats.length ? `<div><dt>부 옵션</dt><dd>${slot.substats.map(escape).join(' · ')}</dd></div>` : ''}
          </dl>
        </div>
      </li>`;
    }).join('')}</ol>
    ${build.substats.length ? `<p class="zzz-profile-condition">부 옵션 우선순위 ${build.substats.map(escape).join(' → ')}</p>` : ''}`;
}

function mindscape(levels, note, escape) {
  if (!levels?.length) return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';
  const byLevel = new Map(levels.map(item => [item.level, item]));
  const recommended = levels.filter(item => item.recommended && item.effect);
  return `${recommended.length ? `<ul class="zzz-profile-tips">${recommended.map(item => `<li><strong>추천 M${item.level}</strong> · ${escape(item.effect)}${item.reason && item.reason !== item.effect
    ? `<small class="zzz-profile-condition zzz-profile-cinema-reason">${escape(item.reason)}</small>` : ''}</li>`).join('')}</ul>` : ''}
    ${note ? `<p class="zzz-profile-condition">${escape(note)}</p>` : ''}
    <details class="zzz-profile-cinema">
      <summary>M1–M6 효과 보기</summary>
      <ol>${Array.from({ length: 6 }, (_, i) => {
        const level = i + 1;
        const item = byLevel.get(level);
        const effect = item?.effect || (item ? '미공개' : '미확인');
        return `<li data-mindscape="${level}"><strong>M${level}${item ? ` · ${escape(item.name)}` : ''}</strong>
          <p>${escape(effect)}</p>
          ${item ? sourceLinks(item.sources, escape) : ''}
        </li>`;
      }).join('')}</ol>
    </details>`;
}

function agentProfilePage({ agent, profile, teamHtml = '', docs = [], hrefFor, prefix, escape, scriptVersion, catalogAssets }) {
  const guide = docs.find(doc => doc.game === 'zzz' && (doc.id === agent.guide || doc.id === profile?.guideId));
  const context = { prefix, escape };
  const contents = [
    setup(profile, escape),
    choiceSection('w-engine', 'W-엔진 선택', profile?.weaponOptions, context, weapon),
    choiceSection('disc', '드라이브 디스크 세팅 선택', profile?.discBuilds, context, discs),
    mindscape(profile?.cinema, profile?.cinemaNote, escape),
    teamHtml || '<p class="zzz-profile-empty">확인된 편성이 없습니다.</p>',
  ];
  return `<article class="zzz-profile" data-zzz-agent-profile="${escape(agent.id)}">
    <a class="back-link zzz-profile-back" data-zzz-catalog-return href="${prefix}games/zzz/index.html">← 에이전트 도감</a>
    ${zzzCatalogTabs({ active: 'agents', prefix })}
    <header class="zzz-profile-heading">
      <img src="${prefix}${escape(agent.portrait)}" alt="" width="100" height="100" decoding="async">
      <div>
        <h1>${escape(agent.name)}</h1>
        <div class="zzz-profile-meta">${agentMetaIcons(agent, { catalogAssets, prefix, escape, showLabels: true })}</div>
        <dl class="zzz-profile-facts">
          <div><dt>소속</dt><dd>${escape(agent.faction)}</dd></div>
          <div><dt>한국 출시일</dt><dd><time datetime="${escape(agent.released)}">${escape(agent.released)}</time></dd></div>
        </dl>
      </div>
    </header>
    ${agent.rankNote ? `<p class="zzz-rank-note">${escape(agent.rankNote)}</p>` : ''}
    <nav class="zzz-profile-nav" aria-label="육성 상세 바로가기">
      ${sections.map(([id, title]) => `<a href="#${id}">${title}</a>`).join('')}
    </nav>
    ${sections.map(([id, title], i) => `<section class="zzz-profile-section" id="${id}" aria-labelledby="heading-${id}">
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
