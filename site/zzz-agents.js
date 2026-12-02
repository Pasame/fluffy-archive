(() => {
  const script = document.currentScript;
  const base = script.dataset.zzzBase
    ? new URL(script.dataset.zzzBase, document.baseURI)
    : new URL('../games/zzz/', script.src);
  const path = url => url.pathname.replace(/\/index\.html$/, '/');
  const here = new URL(location.href);
  function section(url) {
    if (!url || url.origin !== base.origin || !path(url).startsWith(base.pathname)) return '';
    const relative = path(url).slice(base.pathname.length);
    if (!relative) return 'catalog';
    if (relative === 'bosses/') return 'boss';
    return /^agents\/\d+\/$/.test(relative) ? 'agent' : '';
  }
  const current = section(here);
  if (!current) return;

  function writeState(values) {
    try { history.replaceState({ ...history.state, ...values }, ''); }
    catch { /* Static files can restrict history APIs. */ }
  }
  const filterRows = () => [...document.querySelectorAll('[data-character-filter-row]')];
  let savedOnLoad = history.state?.zzzReturn;

  // Each history entry keeps its own focus, expanded sections and page position.
  const transferKey = 'fluffy-archive:zzz:next-page';
  let arriving;
  try {
    const transfer = JSON.parse(sessionStorage.getItem(transferKey) || 'null');
    if (transfer?.to === path(here)) arriving = transfer.from;
    sessionStorage.removeItem(transferKey);
  } catch { /* Private and offline browsing can disable storage. */ }

  function previousDocument() {
    const navigation = window.navigation;
    if (!navigation?.currentEntry) return;
    const entries = navigation.entries();
    for (let i = navigation.currentEntry.index - 1; i >= 0; i--) {
      if (!entries[i].url) return;
      const url = new URL(entries[i].url);
      if (path(url) === path(here) && url.origin === here.origin) continue;
      if (section(url)) return { url, key: entries[i].key };
      return;
    }
  }
  const prior = previousDocument();
  const source = arriving || history.state?.zzzFrom || prior?.url.href || document.referrer;
  let from;
  try { if (source) from = new URL(source); }
  catch { /* Invalid sources leave the static return link in place. */ }
  const fromSection = section(from);
  const returnSelector = '[data-zzz-catalog-return]';
  const returnsToSource = fromSection && fromSection !== current;
  if (returnsToSource) {
    const label = { agent: '← 에이전트 육성', boss: '← 보스 도감' }[fromSection];
    function setReturnLink() {
      const back = document.querySelector(returnSelector);
      if (!back) return;
      writeState({ zzzFrom: from.href });
      back.href = from.href;
      if (label) back.textContent = label;
    }
    if (document.readyState === 'loading') {
      document.addEventListener('readystatechange', setReturnLink, { once: true });
    } else {
      setReturnLink();
    }
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    const isReturn = returnsToSource && link.matches(returnSelector);
    if (isReturn) link.href = from.href;
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const dest = new URL(link.href);
    if (!section(dest)) return;
    if (isReturn) {
      const entry = previousDocument();
      if (entry && path(entry.url) === path(from)) {
        event.preventDefault();
        window.navigation.traverseTo(entry.key);
      } else if (!entry && history.length > 1) {
        event.preventDefault();
        history.back();
      }
      return;
    }
    if (path(dest) === path(here)) {
      if (link.hash && dest.search === location.search && fromSection && !previousDocument()) {
        // Older browsers can still return to the previous document in one Back action.
        event.preventDefault();
        location.replace(dest.href);
      }
      return;
    }

    // A click before the first pageshow is a departure, not a return to restore.
    savedOnLoad = null;
    writeState({ zzzReturn: {
      href: link.href, index: [...document.links].indexOf(link), scroll: window.scrollY,
      linkTop: link.getBoundingClientRect().top,
      open: [...document.querySelectorAll('details')].map(detail => detail.open),
      filterScroll: filterRows().map(row => row.scrollLeft),
    } });
    try { sessionStorage.setItem(transferKey, JSON.stringify({ to: path(dest), from: location.href })); }
    catch { /* The browser's own Back action remains available. */ }
  });

  window.addEventListener('pageshow', event => {
    const saved = event.persisted ? history.state?.zzzReturn : savedOnLoad;
    savedOnLoad = null;
    if (!saved) return;
    const links = [...document.links];
    const link = links[saved.index]?.href === saved.href ? links[saved.index] : links.find(anchor => anchor.href === saved.href);
    writeState({ zzzReturn: null });
    if (!link) return;
    document.querySelectorAll('details').forEach((detail, i) => { detail.open = Boolean(saved.open[i]); });
    filterRows().forEach((row, i) => {
      const x = saved.filterScroll?.[i];
      if (Number.isFinite(x)) row.scrollLeft = x;
    });
    link.focus({ preventScroll: true });
    // Late layout changes can move the link even when the old scroll offset is restored.
    const top = Number.isFinite(saved.linkTop) && link.getClientRects().length
      ? window.scrollY + link.getBoundingClientRect().top - saved.linkTop
      : saved.scroll;
    window.scrollTo({ top, behavior: 'instant' });
  });
})();
