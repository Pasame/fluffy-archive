const commonSections = { stats: '목표 스탯(이잘키)', operations: '기본 운영', teams: '추천 편성' };
const guideSections = {
  hsr: {
    stats: { id: 'targets', label: commonSections.stats },
    weapons: { id: 'cones', label: '추천 광추' },
    equipment: { id: 'relics', label: '추천 유물' },
    operations: { id: 'operations', label: commonSections.operations },
    upgrades: { id: 'eidolons', label: '성혼과 추천 돌파' },
    teams: { id: 'parties', label: commonSections.teams },
  },
  zzz: {
    stats: { id: 'setup', label: commonSections.stats },
    weapons: { id: 'w-engines', label: '추천 W-엔진' },
    equipment: { id: 'drive-discs', label: '추천 드라이브 디스크' },
    operations: { id: 'zzz-profile-operations', label: commonSections.operations },
    upgrades: { id: 'mindscape', label: '형상 시네마' },
    teams: { id: 'recommended-teams', label: commonSections.teams },
  },
};

function partyFinderLink(prefix, game, member) {
  return `<a class="text-link profile-finder" href="${prefix}tools/${game}-parties/index.html?member=${encodeURIComponent(member)}" data-finder-link>내 파티 찾기 →</a>`;
}

function profileHeading({ owner, prefix, name, portrait, classification, status = '', facts = '', role, extraClass = '', roleClass = '', preview = false }, escape) {
  const tag = preview ? 'div' : 'header';
  // The catalogue and the heading share icon renderers. Only the first
  // screen of an individual guide needs the full identity immediately.
  const immediate = (html = '') => html.replaceAll(' loading="lazy"', '');
  const favorite = `<button type="button" hidden data-favorite-guide aria-label="${escape(name)} 즐겨찾기" aria-pressed="false">♡ 즐겨찾기</button><small role="status" hidden>이 화면에서만 유지</small>`;
  return `<${tag} class="profile-header${extraClass ? ` ${extraClass}` : ''}">${immediate(portrait)}
    <div class="profile-heading-copy">
      <h1>${escape(name)}</h1>
      ${immediate(classification)}
      ${status}
      ${facts}
      ${role ? `<p class="profile-role${roleClass ? ` ${roleClass}` : ''}">${escape(role)}</p>` : ''}
      <p class="eyebrow profile-owner">${owner ? `<a class="text-link" data-material-link href="${prefix}tools/materials/index.html?game=${owner.game}&amp;member=${encodeURIComponent(owner.id)}">육성 재료 →</a><button type="button" hidden data-owner-game="${escape(owner.game)}" data-owner-id="${escape(owner.id)}" aria-label="${escape(name)} 보유" aria-pressed="false">＋ 보유</button><small role="status" hidden>이 화면에서만 유지</small>` : '<span>캐릭터 육성</span>'}${favorite}</p>
    </div>
  </${tag}>`.replace(/^[ \t]+$/gm, '');
}

function profileNavigation(sections, extraClass = '', escape = String) {
  const compact = { '추천 동기': '동기', '추천 장비': '장비', '기본 운영': '운용', '수법과 운용': '운용',
    '특성 우선순위': '운용', '스킬 우선순위': '운용', '추천 편성': '편성', '추천 파티': '편성',
    '운명의 자리': '운명의 자리', '공명 체인': '공명 체인', '각성 효과': '각성', '추천 무기': '무기', '추천 성유물': '성유물', '추천 에코': '에코', '추천 아크': '아크', '카트리지와 드라이브 모듈': '카트리지',
    '추천 광추': '광추', '추천 유물': '유물', '목표 스탯(이잘키)': '목표 스탯',
    '성혼과 추천 돌파': '성혼', '추천 W-엔진': 'W-엔진', '추천 드라이브 디스크': '디스크', '형상 시네마': '형상' };
  return `<nav class="profile-nav${extraClass ? ` ${extraClass}` : ''}" aria-label="육성 상세 바로가기">${Object.values(sections).map(({ id, label }) =>
    `<a href="#${id}"${compact[label] ? ` aria-label="${escape(label)}"` : ''}>${escape(compact[label] || label)}</a>`).join('')}</nav>`;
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
  function render({ heading = '기준과 출처', basis = '' } = {}) {
    if (!basis && !references.size) return '';
    return `<details class="article-sources profile-sources" id="${prefix}s"><summary>${escape(heading)}</summary>${basis ? `<p>${escape(basis)}</p>` : ''}${references.size ? `
      <ul id="${prefix}-list">${[...references.values()].map(({ id, label, url, scopes }) => `<li id="${id}"><a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>${scopes.size ? `<small>${[...scopes].map(escape).join(' · ')}</small>` : ''}</li>`).join('')}</ul>` : ''}</details>`;
  }
  return { add, render };
}

const tierLabels = { recommended: '권장', final: '종결' };

function targetTable({ rows, caption, prefix, finalCondition, upcoming = false, registered = false, extraClass = '' }, escape) {
  const notes = [];
  const format = value => String(value)
    .replace(/(?<![\d.,])\d{4,}(?![\d,])/g, digits => Number(digits).toLocaleString('ko-KR'))
    .replace(/(\d%?)\s*[~～∼]\s*(?=\d)/g, '$1 ~ ');
  const annotate = (value, text, label) => {
    if (!text) return escape(value);
    const number = notes.length + 1;
    const ref = `${prefix}-ref-${number}`;
    const note = `${prefix}-note-${number}`;
    const tooltip = `${prefix}-tooltip-${number}`;
    notes.push({ ref, note, text, label });
    // Keep the superscript with the final number when a multi-word target wraps.
    const split = label === value ? 0 : String(value).lastIndexOf(' ') + 1;
    return `${escape(String(value).slice(0, split))}<span class="stat-annotated">${escape(String(value).slice(split))}<span class="stat-note" data-stat-note><a class="stat-note-link" id="${ref}" href="#${note}" aria-label="${escape(label)} 각주 ${number}" aria-describedby="${tooltip}"><sup>[${number}]</sup></a><span class="stat-tooltip" id="${tooltip}" role="tooltip">${escape(text)}</span></span></span>`;
  };
  const context = (text, className = 'stat-value-context') => text ? `<small class="${className}">${escape(text)}</small>` : '';
  const combine = (...texts) => [...new Set(texts.filter(Boolean))].join(' · ');
  const basis = (row, key) => (row.basis?.[key] || '').replace(/^(세팅표|Prydwen|Game8|GameWith|게임 내 효과) · /, '');
  const annotation = (row, key) => (row.annotations || row.notes)?.[key] || '';
  const columns = Object.entries(tierLabels).map(([tier, title]) => {
    const key = tier === 'recommended' && Object.hasOwn(rows[0], 'value') ? 'value' : tier;
    const populated = rows.filter(row => row[key] && row[key] !== '—');
    const bases = new Set(populated.map(row => basis(row, key)));
    const common = key === 'final' && finalCondition || (bases.size === 1 ? [...bases][0] : '');
    const shared = populated.length > 1 && populated.every(row => annotation(row, key) === annotation(populated[0], key))
      ? annotation(populated[0], key) : '';
    return { key, title, common, shared, present: populated.length > 0 };
  });
  const triggerOnly = rows.every(row => row.breakpoint && !columns.some(({ key }) => row[key] && row[key] !== '—'));
  const present = columns.filter(column => column.present);
  if (!present.length && !triggerOnly && !rows.some(row=>row.breakpoint)) return '';
  const headings = triggerOnly ? '<th scope="col" colspan="2">발동 조건</th>' : present.map(({ title, common, shared }) => {
    const long = common.length > 18;
    const note = combine(long && common, shared);
    return `<th scope="col">${title}${annotate('', note, title + ' 공통')}${context(long ? '' : common)}</th>`;
  }).join('');
  const contents = rows.map((row, index) => {
    const name = row.label || row.name;
    const id = `${prefix}-${registered ? '' : 'row-'}${index + 1}`;
    const annotations = row.annotations || row.notes || {};
    const condition = Object.values(annotations).includes(row.condition) ? '' : row.condition;
    const point = row.breakpoint;
    const hasTarget = columns.some(({ key }) => row[key] && row[key] !== '—');
    // A trigger or rotation threshold is not a recommendation, even if it is the only published number.
    const tip = point && hasTarget ? combine(`${point.value} 기준`, point.note) : '';
    const trigger = point ? ` data-stat-trigger="${escape(combine(point.value, point.note))}" data-stat-point="${escape(point.value)}"` : '';
    const heading = `<th scope="row" data-stat-name="${escape(name)}" id="${id}-${row.label ? 'label' : 'name'}"${trigger}>${annotate(name, combine(condition, tip), name)}</th>`;
    const cells = !hasTarget && point
      ? `<td colspan="${present.length || 2}" class="stat-trigger">${annotate(point.value, point.note, name)}${context(upcoming ? '출시 전 자체 계산' : '발동 조건', 'calculated-stat')}</td>`
      : present.map(({ key, title, common, shared }) => {
        const value = row[key] || '—';
        if (value === '—') return `<td id="${id}-${key}" data-tier="${title}" class="stat-unlisted" aria-label="${escape(name)} ${title} 수치 미확인">—</td>`;
        const calculation = row.calculated?.includes(key) ? (upcoming ? '출시 전 자체 계산' : '자체 계산') : '';
        const extra = basis(row, key);
        const detail = combine(!shared && annotations[key], extra !== common && extra);
        return `<td id="${id}-${key}" data-stat-value="${escape(value)}" data-tier="${title}">${annotate(format(value), detail, `${name} · ${title}`)}${context(row.inlineConditions?.[key])}${context(calculation, 'calculated-stat')}</td>`;
      }).join('');
    return `<tr id="${id}">${heading}${cells}</tr>`;
  }).join('');
  return `<table class="stat-tier-table${extraClass ? ' ' + extraClass : ''}">
    <caption class="sr-only">${escape(caption)} ${triggerOnly ? '발동 조건' : present.map(c=>c.title).join('·') + ' 비교'}</caption>
    <thead><tr><th scope="col">스탯</th>${headings}</tr></thead>
    <tbody>${contents}</tbody>
  </table>${notes.length ? `<details class="stat-footnotes"><summary>조건·각주 ${notes.length}</summary>
    <ol>${notes.map(({ ref, note, text, label }) => `<li id="${note}" tabindex="-1"><strong>${escape(label)}</strong> ${escape(text)} <a href="#${ref}" aria-label="${escape(label)} 스탯으로 돌아가기">↑</a></li>`).join('')}</ol></details>` : ''}`;
}

function profileEquipmentSlot({ slotLabel, labelContext = '', image, mainStat, statLabel = '주옵션', attrs = '', mainStatAttrs = '' }, escape) {
  return `<li${attrs ? ` ${attrs}` : ''}>
    <span class="profile-gear-slot-label">${escape(slotLabel)}${labelContext ? `<span class="sr-only"> ${escape(labelContext)}</span>` : ''}</span>
    ${image || '<span class="profile-gear-no-image" aria-hidden="true"></span>'}
    <span class="profile-gear-stat-label">${escape(statLabel)}</span>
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

module.exports = { partyFinderLink, guideSections, profileEquipmentSlot, profileHeading, profileNavigation, profileOperations, profileReferences, profileSubstats, sameOrder, targetTable, tierLabels };
