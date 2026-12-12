// Shared navigation for the six game hubs and the standalone Zenless atlases.
// Keep the old agent entry points addressable even though the hub view is "character".
function catalogNavigation({ game, characterLabel = '캐릭터 육성', guide, prefix = '', active = 'character', standalone = false }) {
  const zenless = game === 'zzz';
  function item(view, title, destination) {
    const legacy = zenless && view === 'character' ? 'agents' : view;
    const id = zenless ? ` data-zzz-catalog-tab="${legacy}"` : '';
    const [first, ...rest] = title.split(' ');
    const suffix = rest.length === 1 ? rest[0] : '';
    const caption = suffix ? `${first}<span class="catalog-suffix"> ${suffix}</span>` : title;
    const label = `<span>${caption}</span>`;
    if (standalone || destination) {
      const href = destination || `games/${game}/index.html?view=${view}`;
      return `<a${id} aria-label="${title}" href="${prefix}${href}"${active === view ? ' aria-current="page"' : ''}>${label}</a>`;
    }
    return `<button type="button"${id} data-view="${view}" aria-controls="catalog-${legacy}" aria-pressed="${active === view}" aria-label="${title}">${label}</button>`;
  }
  const extra = [
    ...(zenless ? [item('bosses', '보스 도감', 'games/zzz/bosses/index.html'), item('bangboo', '방부 도감', 'games/zzz/bangboo/index.html')] : []),
    ...(guide ? [item('guide', '입문 가이드')] : []),
  ];
  return `<nav class="catalog-nav" aria-label="게임 자료">
    <div class="catalog-tabs" role="group" aria-label="자료 종류">${item('character', characterLabel)}${item('party', '파티')}${item('tool', '도구')}</div>
    ${extra.length ? `<div class="catalog-extras" role="group" aria-label="추가 자료">${extra.join('')}</div>` : ''}
  </nav>`;
}

function gameCatalog({ game, prefix, characterLabel, variant = '', characters, parties, toolCards, guideCards = [] }) {
  const guides = Array.isArray(guideCards) ? guideCards.join('') : guideCards;
  const navigation = catalogNavigation({ game, prefix, characterLabel, guide: Boolean(guides) });
  // The guide and tool links remain available when scripts are disabled.
  const guide = guides && `<div id="catalog-guide" data-view-panel="guide" class="doc-grid">${guides}</div>`;
  return `<section class="visual-catalog${variant ? ' ' + variant : ''}" data-game-catalog data-default-kind="character" aria-label="게임 자료">
    ${navigation}
    ${guide}
    <div id="catalog-${game === 'zzz' ? 'agents' : 'character'}" data-view-panel="character">${characters}</div>
    ${parties}
    <div id="catalog-tool" data-view-panel="tool" class="catalog-tool-grid">${toolCards || ''}</div>
  </section>`;
}

function partyFilters(buttons, query) {
  return `<div class="search-box party-search">
      <label class="sr-only" for="party-query">파티·편성 캐릭터 검색</label><span aria-hidden="true">⌕</span>
      <input id="party-query" type="search" placeholder="파티·편성 캐릭터 검색" maxlength="80" autocomplete="off" ${query}>
    </div>
    <div class="party-filter-bar">
      <div class="filter-chips party-categories" data-party-types id="party-types" role="group" aria-label="파티 유형">${buttons}</div>
      <button type="button" class="party-types-toggle" data-party-toggle aria-controls="party-types" aria-label="파티 유형 펼치기" aria-expanded="false" hidden></button>
    </div>`;
}

module.exports = { gameCatalog, catalogNavigation, partyFilters };
