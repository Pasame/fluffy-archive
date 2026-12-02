const commonSections = { stats: '목표 스탯(이잘키)', operations: '기본 운영', teams: '추천 편성' };
const guideSections = {
  hsr: {
    weapons: { id: 'cones', label: '추천 광추' },
    equipment: { id: 'relics', label: '추천 유물' },
    stats: { id: 'targets', label: commonSections.stats },
    operations: { id: 'operations', label: commonSections.operations },
    upgrades: { id: 'eidolons', label: '성혼과 추천 돌파' },
    teams: { id: 'parties', label: commonSections.teams },
  },
  zzz: {
    weapons: { id: 'w-engines', label: '추천 W-엔진' },
    equipment: { id: 'drive-discs', label: '추천 드라이브 디스크' },
    stats: { id: 'setup', label: commonSections.stats },
    operations: { id: 'zzz-profile-operations', label: commonSections.operations },
    upgrades: { id: 'mindscape', label: '형상 시네마' },
    teams: { id: 'recommended-teams', label: commonSections.teams },
  },
};

function profileHeading({ name, portrait, classification, status = '', facts = '', role, extraClass = '', roleClass = '', preview = false }, escape) {
  const tag = preview ? 'div' : 'header';
  return `<${tag} class="profile-header${extraClass ? ` ${extraClass}` : ''}">${portrait}
    <div class="profile-heading-copy">
      <p class="eyebrow">캐릭터 육성</p>
      <h1>${escape(name)}</h1>
      ${classification}
      ${status}
      ${facts}
      ${role ? `<p class="profile-role${roleClass ? ` ${roleClass}` : ''}">${escape(role)}</p>` : ''}
    </div>
  </${tag}>`.replace(/^[ \t]+$/gm, '');
}

function profileNavigation(sections, extraClass = '') {
  return `<nav class="profile-nav${extraClass ? ` ${extraClass}` : ''}" aria-label="육성 상세 바로가기">${Object.values(sections).map(({ id, label }) => `<a href="#${id}">${label}</a>`).join('')}</nav>`;
}

function profileOperations({ id, label }, content, extraClass = '', open = false) {
  return `<details${open ? ' open' : ''} class="profile-operations${extraClass ? ` ${extraClass}` : ''}" id="${id}">
    <summary>${label}</summary>
    ${content || '<p class="profile-guide-empty">확인된 운영 자료가 없습니다.</p>'}
  </details>`;
}

function profileReferences(escape, prefix = 'profile-source') {
  const references = new Map();
  function add(sources = [], scope) {
    return [...new Set(sources.filter(source => source?.url && source.label).map(({ label, url }) => {
      if (!references.has(url)) references.set(url, { id: `${prefix}-${references.size + 1}`, label, url, scopes: new Set() });
      const reference = references.get(url);
      if (scope) reference.scopes.add(scope);
      return reference;
    }))];
  }
  function cite(sources, scope) {
    const entries = add(sources, scope);
    return entries.length ? `<p class="profile-reference-links">${entries.map(({ id, label }) => `<a class="text-link" href="#${id}">${escape(label)}</a>`).join(' · ')}</p>` : '';
  }
  function render({ heading = '기준과 출처', basis = '' } = {}) {
    if (!basis && !references.size) return '';
    return `<details class="article-sources profile-sources" id="${prefix}s"><summary>${escape(heading)}</summary>${basis ? `<p>${escape(basis)}</p>` : ''}${references.size ? `
      <ul id="${prefix}-list">${[...references.values()].map(({ id, label, url, scopes }) => `<li id="${id}"><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>${scopes.size ? `<small>${[...scopes].map(escape).join(' · ')}</small>` : ''}</li>`).join('')}</ul>` : ''}</details>`;
  }
  return { add, cite, render };
}

function statContext(text, escape, calculated = false) {
  return `${text ? `<small class="stat-value-context">${escape(text)}</small>` : ''}${calculated ? `<small class="calculated-stat">${calculated === true ? '자체 계산' : escape(calculated)}</small>` : ''}`;
}

function profileEquipmentSlot({ slotLabel, labelContext = '', image, mainStat, attrs = '', mainStatAttrs = '' }, escape) {
  return `<li${attrs ? ` ${attrs}` : ''}>
    <span class="profile-gear-slot-label">${escape(slotLabel)}${labelContext ? `<span class="sr-only"> ${escape(labelContext)}</span>` : ''}</span>
    ${image || '<span class="profile-gear-no-image" aria-hidden="true"></span>'}
    <span class="profile-gear-stat-label">주옵션</span>
    <strong${mainStatAttrs ? ` ${mainStatAttrs}` : ''}>${escape(mainStat || '—')}</strong>
  </li>`;
}

function sameOrder(first, second) {
  return first.length === second.length && first.every((value, index) => value === second[index]);
}

function profileSubstats({ general, slots, separator, heading = 'h3', attrsPrefix, escape }) {
  if (!general?.length && !slots.length) return '';
  const grouped = new Map();
  for (const slot of slots) {
    if (general?.length && sameOrder(general, slot.stats)) continue;
    const key = JSON.stringify(slot.stats);
    if (!grouped.has(key)) grouped.set(key, { stats: slot.stats, slots: [] });
    grouped.get(key).slots.push(slot);
  }
  const order = stats => stats.map(escape).join(separator) || '—';
  return `<div class="profile-substats">
    <${heading}>${general?.length ? '공통 부옵션' : '부옵션'}</${heading}>
    ${general?.length ? `<p data-${attrsPrefix}-substat-priority>${order(general)}</p>` : ''}
    ${grouped.size ? `<details class="profile-substat-details" data-${attrsPrefix}-substat-details>
      <summary>${general?.length ? '부위별 예외 보기' : '부위별 부옵션 보기'}</summary>
      <dl>${[...grouped.values()].map(({ stats, slots }) => `<div>
        <dt>${slots.map(slot => escape(slot.label)).join(' · ')}</dt>
        <dd data-${attrsPrefix}-substat-slots="${slots.map(slot => escape(slot.id)).join(' ')}">${order(stats)}</dd>
      </div>`).join('')}</dl>
    </details>` : ''}
  </div>`;
}

module.exports = { guideSections, profileEquipmentSlot, profileHeading, profileNavigation, profileOperations, profileReferences, profileSubstats, sameOrder, statContext };
