const roster = require('./zzz-agents.json');
const { agentMetaIcons, rankLabels, zzzCatalogTabs, zzzIcon } = require('./zzz-catalog-icons.cjs');

const elements = ['물리', '불', '얼음', '전기', '에테르', '바람', '루멘'];
const specialties = ['강공', '격파', '이상', '지원', '방어', '명파', '단조'];
const sortName = name => name.replace(/[「」]/g, '');
const byName = new Intl.Collator('ko').compare;

function agentCatalog({ docs, card, escape, prefix, catalogAssets }) {
  const iconOptions = { catalogAssets, prefix, escape };
  const agents = [...roster.agents].sort((a, b) =>
    b.released.localeCompare(a.released) || byName(sortName(a.name), sortName(b.name)));

  function tile(agent) {
    const search = [agent.name, ...(agent.aliases || [])].join('|');
    const rank = rankLabels[agent.rank] || agent.rank;
    const upcoming = agent.releaseStatus === 'upcoming';
    return `<a class="character-tile zzz-agent" href="${prefix}games/zzz/agents/${escape(agent.id)}/index.html"
        data-agent="${agent.id}" data-character data-name="${escape(sortName(agent.name))}" data-search="${escape(search)}"
        data-element="${escape(agent.element)}" data-path="${escape(agent.specialty)}" data-rarity="${escape(agent.rank)}" data-rank="${escape(rank)}" data-faction="${escape(agent.faction)}"
        data-release-date="${agent.released}"${upcoming ? ' data-upcoming' : ''}${agent.rankNote ? ` data-rank-note="${escape(agent.rankNote)}"` : ''}>
        <img class="zzz-agent-portrait" src="${prefix}${escape(agent.portrait)}" width="100" height="100" alt="" decoding="async">
        <span class="zzz-agent-title"><span class="zzz-agent-name">${escape(agent.name)}</span>${upcoming ? `<small class="character-release">${escape(agent.releaseVersion)} 미출시</small>` : ''}</span>
        ${agentMetaIcons(agent, iconOptions)}
      </a>`;
  }

  function facet(label, values, key, iconKind, baseKey, displayKey) {
    return `<fieldset class="character-facet"><legend>${label}</legend><div class="facet-options" data-character-filter-row="${key}">
      ${values.map(value => {
        const text = iconKind === 'ranks' ? rankLabels[value] : value;
        const variants = baseKey ? agents.filter(agent => agent[baseKey] === value && agent[displayKey] !== value) : [];
        const aliases = [...new Set(variants.map(agent => agent[displayKey]))];
        const grouped = aliases.length ? ` data-character-aliases="${escape(aliases.join('|'))}"` : '';
        return `<button type="button" data-character-${key}="${escape(value)}"${grouped} aria-pressed="false"><span aria-hidden="true">${zzzIcon(iconKind, value, { ...iconOptions, fallback: false })}</span><span>${escape(text)}</span></button>`;
      }).join('')}
    </div></fieldset>`;
  }

  return `<section class="visual-catalog zzz-catalog" data-game-catalog data-default-kind="agents" aria-label="젠레스 존 제로 자료">
    ${zzzCatalogTabs({ active: 'agents', prefix, interactive: true })}
    <div id="catalog-guide" data-view-panel="guide"><div class="doc-grid">${docs.map(doc => card(doc, prefix)).join('')}</div></div>
    <div id="catalog-agents" data-view-panel="agents">
      <div class="search-box character-search"><label class="sr-only" for="zzz-character-query">에이전트 이름 또는 초성 검색</label>
        <span aria-hidden="true">⌕</span><input id="zzz-character-query" type="search" data-character-query maxlength="80" placeholder="이름 또는 초성 검색"><button type="button" data-character-clear hidden>조건 초기화</button></div>
      <div class="character-filters zzz-filters" role="group" aria-label="에이전트 필터">
        ${facet('등급', ['S', 'A'], 'rarity', 'ranks', 'internalRank', 'rank')}${facet('속성', elements, 'element', 'elements', 'baseElement', 'element')}${facet('특성', specialties, 'path', 'specialties')}
      </div>
      <div class="character-results">
        <p class="result-count" role="status" data-character-count>${agents.length}명</p>
        ${agents.some(agent => agent.releaseStatus === 'upcoming') ? '<label class="upcoming-switch"><input type="checkbox" role="switch" data-show-upcoming checked> 미출시 포함</label>' : ''}
        <label class="character-sort"><span>정렬</span><select data-character-sort>
          <option value="release-desc">최신 출시순</option><option value="release-asc">오래된 출시순</option>
          <option value="name-asc">가나다순</option><option value="name-desc">가나다 역순</option>
        </select></label>
      </div>
      <div class="character-grid" data-character-grid>${agents.map(tile).join('\n')}</div>
      <p class="empty-state" data-character-empty hidden>이 조건에 맞는 에이전트가 없습니다.</p>
    </div>
  </section>`;
}

function agentSourceBoard() {
  const cutoff = roster.verifiedAt.slice(0, 16).replace('T', ' ');
  return `<h2>한국 서버 출시 기준</h2>
    <p><time datetime="${roster.verifiedAt}">${cutoff} KST</time></p>
    <a class="text-link" href="${roster.directory}" target="_blank" rel="noopener noreferrer">공식 에이전트 소개 <span aria-hidden="true">↗</span></a>`;
}

module.exports = { agentCatalog, agentSourceBoard };
