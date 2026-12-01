const roster = require('./zzz-agents.json');
const { agentRecommendationTemplates, bossPath, hasBossRecommendations } = require('./zzz-recommendation-views.cjs');

const elements = ['물리', '불', '얼음', '전기', '에테르', '바람', '루멘', '서리', '현묵', '서슬'];
const specialties = ['강공', '격파', '이상', '지원', '방어', '명파', '단조'];
const sortName = name => name.replace(/[「」]/g, '');
const byName = new Intl.Collator('ko').compare;

function agentCatalog({ docs, card, escape, hrefFor, prefix, scriptVersion, recommendations }) {
  const guides = new Map(docs.map(doc => [doc.id, doc]));
  const agents = [...roster.agents].sort((a, b) =>
    b.released.localeCompare(a.released) || byName(sortName(a.name), sortName(b.name)));

  function tile(agent) {
    const guide = agent.guide && guides.get(agent.guide);
    const search = [agent.name, ...(agent.aliases || [])].join('|');
    const rank = agent.rank === '∞' ? '전용 등급 (∞)' : agent.rank + '급';
    return `<button type="button" class="character-tile zzz-agent" aria-haspopup="dialog" aria-controls="agent-detail"
        data-agent="${agent.id}" data-character data-name="${escape(sortName(agent.name))}" data-search="${escape(search)}"
        data-element="${escape(agent.element)}" data-path="${escape(agent.specialty)}" data-rank="${rank}" data-faction="${escape(agent.faction)}"
        data-release-date="${agent.released}"${agent.rankNote ? ` data-rank-note="${escape(agent.rankNote)}"` : ''}${guide ? ` data-guide-href="${prefix}${hrefFor(guide)}" data-guide-title="${escape(guide.title)}"` : ''}>
        <img src="${prefix}${escape(agent.portrait)}" width="100" height="100" alt="" decoding="async">
        <span class="zzz-agent-name">${escape(agent.name)}</span>
      </button>`;
  }

  function facet(label, values, key) {
    return `<fieldset class="character-facet"><legend>${label}</legend><div class="facet-options">
      ${values.map(value => `<button type="button" data-character-${key}="${value}" aria-pressed="false">${value}</button>`).join('')}
    </div></fieldset>`;
  }

  return `<section class="visual-catalog zzz-catalog" data-game-catalog data-default-kind="agents" aria-label="젠레스 존 제로 자료">
    <div class="filter-chips catalog-tabs" role="group" aria-label="자료 종류">
      <button type="button" data-view="agents" aria-controls="catalog-agents" aria-pressed="true">에이전트 도감</button>
      <button type="button" data-view="guide" aria-controls="catalog-guide" aria-pressed="false">입문 가이드</button>
    </div>
    <div id="catalog-guide" data-view-panel="guide"><div class="doc-grid">${docs.map(doc => card(doc, prefix)).join('')}</div></div>
    <div id="catalog-agents" data-view-panel="agents">
      <label class="search-box character-search"><span class="sr-only">에이전트 이름 또는 초성 검색</span>
        <span aria-hidden="true">⌕</span><input type="search" data-character-query maxlength="80" placeholder="이름 또는 초성 검색"></label>
      <details class="zzz-filters"><summary>속성·특성 필터</summary>
        <div class="character-filters">${facet('속성', elements, 'element')}${facet('특성', specialties, 'path')}</div>
      </details>
      <div class="character-results">
        <p class="result-count" role="status" data-character-count>${agents.length}명</p>
        <label class="character-sort"><span>정렬</span><select data-character-sort>
          <option value="release-desc">출시순 (최신 먼저)</option><option value="release-asc">출시순 (오래된 먼저)</option>
          <option value="name-asc">가나다순 (오름차순)</option><option value="name-desc">가나다순 (내림차순)</option>
        </select></label>
        <button type="button" data-character-clear hidden>조건 초기화</button>
      </div>
      <div class="character-grid" data-character-grid>${agents.map(tile).join('\n')}</div>
      <p class="empty-state" data-character-empty hidden>이 조건에 맞는 에이전트가 없습니다.</p>
    </div>
    <dialog id="agent-detail" class="zzz-detail" aria-labelledby="agent-name">
      <div class="zzz-detail-heading"><div data-agent-face></div><h2 id="agent-name"></h2>
        <form method="dialog"><button type="submit" autofocus>닫기</button></form></div>
      <dl>${[['등급', 'rank'], ['속성', 'element'], ['특성', 'path'], ['소속', 'faction'], ['한국 출시일', 'releaseDate']]
        .map(([label, key]) => `<div><dt>${label}</dt><dd data-agent-field="${key}"></dd></div>`).join('')}</dl>
      <p class="zzz-rank-note" data-agent-rank-note hidden></p>
      <a class="text-link zzz-guide-link" data-agent-guide hidden></a>
      <section class="zzz-agent-recommendations" data-agent-recommendations aria-label="추천 편성" hidden></section>
    </dialog>
    ${agentRecommendationTemplates({ recommendations, agents, prefix, escape }).replace(/^[ \t]+$/gm, '')}
  </section>
  <script src="${prefix}site/zzz-agents.js?v=${scriptVersion}" defer></script>`;
}

function agentSourceBoard({ recommendations, schedules = [], prefix = '../../' } = {}) {
  const cutoff = roster.verifiedAt.slice(0, 16).replace('T', ' ');
  const bossLink = hasBossRecommendations(recommendations) ? '보스 공략' : schedules.length ? '강습전·시유 방어전 일정' : '';
  return `<h2>한국 서버 출시 기준</h2>
    <p><time datetime="${roster.verifiedAt}">${cutoff} KST</time></p>
    <a class="text-link" href="${roster.directory}" target="_blank" rel="noopener noreferrer">공식 에이전트 소개 <span aria-hidden="true">↗</span></a>
    ${bossLink ? `<div class="board-note"><a class="text-link" href="${prefix}${bossPath}">${bossLink} <span aria-hidden="true">→</span></a></div>` : ''}`;
}

module.exports = { agentCatalog, agentSourceBoard };
