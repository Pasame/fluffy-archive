const searchHint = '이름 또는 초성 검색';
const noResults = '이 조건에 맞는 캐릭터가 없어요. 검색어나 필터를 바꿔 주세요.';

function characterTrait({ label, category, icon }, escape) {
  return `<span class="character-facet-label">${icon ? `<span class="character-facet-icon" aria-hidden="true">${icon}</span>` : ''}<span class="sr-only">${escape(category)} </span><span>${escape(label)}</span></span>`;
}

function characterRarityStars(rarity) {
  return `<span class="character-stars" role="img" aria-label="${rarity}성">${'★'.repeat(rarity)}</span>`;
}

function characterClassification({ rank, traits = [], reserveRank = false }, escape) {
  if (!rank && !traits.length) return '';
  const rankRow = rank ? `<span class="character-rank">${rank}</span>` : reserveRank ? '<span class="character-rank" aria-hidden="true"></span>' : '';
  return `<span class="character-classification">${rankRow}${traits.length ? `<span class="character-traits">${traits.map(trait => characterTrait(trait, escape)).join('')}</span>` : ''}</span>`;
}

function characterRelease(version, escape) {
  return `<small class="character-release">${version ? escape(version) + ' 미출시' : '미출시'}</small>`;
}

function characterCard({ href, variant, data, portrait, name, classification, upcomingVersion }, escape) {
  const attributes = Object.entries(data).map(([key, value]) => value === true ? ` data-${key}` : ` data-${key}="${escape(value)}"`).join('');
  const upcoming = upcomingVersion !== undefined;
  return `<a class="character-tile${variant ? ` ${escape(variant)}` : ''}" href="${escape(href)}"${attributes}${upcoming ? ' data-upcoming' : ''}>
      ${portrait}<span class="character-name">${escape(name)}</span>${classification}${upcoming ? characterRelease(upcomingVersion, escape) : ''}
    </a>`;
}

function characterFacet({ key, legend, choices }, escape) {
  return `<fieldset class="character-facet"><legend>${escape(legend)}</legend><div class="facet-options" data-character-filter-row="${key}">
      ${choices.map(({ value, label, icon, iconOnly, aliases }) => `<button type="button" data-character-${key}="${escape(value)}"${aliases?.length ? ` data-character-aliases="${escape(aliases.join('|'))}"` : ''} aria-pressed="false"${iconOnly ? ` aria-label="${escape(label)}"` : ''}>${icon ? `<span class="character-filter-icon" aria-hidden="true">${icon}</span>` : ''}${iconOnly ? '' : `<span>${escape(label)}</span>`}</button>`).join('')}
    </div></fieldset>`;
}

function characterCatalogContent({ queryId, facets = [], count, hasUpcoming, previewsOnly = false, releaseSort = true, tiles }, escape) {
  return `<div class="search-box character-search"><label class="sr-only" for="${queryId}">${searchHint}</label><span aria-hidden="true">⌕</span><input id="${queryId}" type="search" placeholder="${searchHint}" maxlength="80" data-character-query><label class="owned-only" hidden><input type="checkbox" data-character-owned>보유만</label><button type="button" data-character-clear hidden>조건 초기화</button></div>
    ${facets.length ? `<div class="character-filters" role="group" aria-label="캐릭터 필터">${facets.map(facet => characterFacet(facet, escape)).join('')}</div>` : ''}
    <div class="character-results"><p class="result-count" role="status" data-character-count>${count}명</p>
      ${hasUpcoming && !previewsOnly ? '<label class="upcoming-switch"><input type="checkbox" role="switch" data-show-upcoming aria-label="미출시 포함" checked><span>미출시<span class="release-full"> 포함</span></span></label><button type="button" class="text-link release-jump" data-release-jump aria-label="출시 캐릭터부터 보기" hidden>출시<span class="release-full"> 캐릭터부터 보기</span> ↓</button>' : ''}
      ${count > 1 ? `<label class="character-sort"><span>정렬</span><select data-character-sort>
        ${releaseSort ? (previewsOnly
          ? '<option value="release-asc">출시일 빠른 순</option><option value="release-desc">출시일 늦은 순</option>'
          : '<option value="release-desc">최신 출시순</option><option value="release-asc">오래된 출시순</option>') : ''}
        <option value="name-asc">가나다순</option><option value="name-desc">가나다 역순</option><option value="favorite">즐겨찾기순</option>
      </select></label>` : ''}</div>
    <div class="character-grid" data-character-grid>${tiles.join('\n')}</div>
    <p class="empty-state" data-character-empty hidden>${noResults}</p>`.replace(/^[ \t]+$/gm, '');
}

module.exports = { characterCard, characterCatalogContent, characterClassification, characterRelease, characterRarityStars };
