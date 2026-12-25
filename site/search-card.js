'use strict';

// Initial HTML and deferred cards share the same markup. The directory owns
// names, aliases and portraits; the search page adds text and build links.
// Key by actual path so mismatched caches cannot link one person to another.
function searchCards(directory, previewFor) {
  const pages = new Map(directory.pages.map(page => ['../' + page[3],page]));
  const games = new Map(directory.games.map(game => [game.id,game]));
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);

  function record([href,search,summary,searchGear,searchRelated,images]) {
    const page = pages.get(href);
    if (!page) return null;
    const [game,kind,searchName,,image,aliases] = page;
    return { href, summary, image, images,
      dataset:{game,kind,searchName,searchAliases:aliases.join('|'),search,searchGear,searchRelated} };
  }
  function img(src, className, size) {
    const url = src.startsWith('data:') ? src : '../' + src;
    const preview = previewFor?.(url);
    return '<img class="' + className + '" src="' + escape(url) + '" alt="" width="' + size + '" height="' + size +
      '" loading="lazy"' + (preview ? ' srcset="' + escape(preview) + '"' : '') + '>';
  }
  function markup({href,summary,image,images,dataset}) {
    const { game,kind,searchName,searchAliases,search,searchGear,searchRelated } = dataset;
    const info = games.get(game);
    const badge = info ? img(info.image,'search-game-icon',22) : '';
    const portrait = images ? '<span class="tool-faces" aria-hidden="true">' +
      images.map(src=>img(src,'doc-avatar',52)).join('') + '</span>' : img(image,'doc-avatar',52);
    return '<a class="doc-card" href="' + escape(href) + '" data-entry data-game="' + escape(game) + '" data-kind="' + escape(kind) +
      '" data-search-name="' + escape(searchName) + '" data-search-aliases="' + escape(searchAliases) + '" data-search="' + escape(search) + '"' +
      (searchGear ? ' data-search-gear="' + escape(JSON.stringify(searchGear)) + '"' : '') +
      (searchRelated ? ' data-search-related="' + escape(searchRelated) + '"' : '') +
      '><div class="doc-top"><span class="eyebrow">' + badge + escape(info?.name || '모든 게임') + ' · ' +
      escape(directory.kinds[kind]) + '</span>' + portrait + '</div><h3>' + escape(searchName) +
      '</h3><p>' + escape(summary) + '</p><span class="doc-more">' + (kind === 'tool' ? '도구 열기' : '읽어보기') +
      ' <span aria-hidden="true">↗</span></span></a>';
  }
  return { record, markup };
}
if (typeof module === 'object' && module.exports) module.exports = searchCards;
else window.ArchiveSearchCards = searchCards;
