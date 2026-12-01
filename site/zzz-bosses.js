(() => {
  const link = document.querySelector('[data-zzz-catalog-return]');
  if (!link) return;

  // Reuse the entry holding the catalogue filters and open agent. Direct links
  // and new tabs can always follow the normal archive URL.
  const catalog = new URL(link.href);
  const path = url => url.pathname.replace(/\/index\.html$/, '/');
  const from = document.referrer ? new URL(document.referrer) : null;
  const fromCatalog = from && from.origin === catalog.origin && path(from) === path(catalog);
  if (!window.navigation?.currentEntry && fromCatalog && history.length > 1) {
    // Keep the catalogue one Back away on browsers without history entry traversal.
    document.querySelector('.zzz-boss-page').addEventListener('click', event => {
      const anchor = event.target.closest('a[href^="#"]');
      if (!anchor || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      location.replace(anchor.href);
    });
  }
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const navigation = window.navigation;
    if (navigation?.currentEntry) {
      const entries = navigation.entries().slice(0, navigation.currentEntry.index).reverse();
      for (const entry of entries) {
        if (!entry.url) break;
        const previous = new URL(entry.url);
        if (previous.origin !== catalog.origin) break;
        if (path(previous) === path(location)) continue;
        if (path(previous) === path(catalog)) {
          event.preventDefault();
          navigation.traverseTo(entry.key);
        }
        break;
      }
    } else if (fromCatalog && history.length > 1) {
      event.preventDefault();
      history.back();
    }
  });
})();
