(() => {
  const appearance = '[data-zzz-appearance]';
  const markers = [...document.querySelectorAll(appearance)].map(element => {
    const [start, end] = element.dataset.zzzAppearance.split(' ').map(Number);
    return { element, start, end };
  });
  const search = document.querySelector('[data-zzz-boss-search]');
  const toggle = document.querySelector('[data-zzz-boss-active]');
  const toggleLabel = document.querySelector('[data-zzz-boss-toggle-label]');
  const count = document.querySelector('[data-zzz-boss-count]');
  const empty = document.querySelector('[data-zzz-boss-empty]');
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const initials = value => value.replace(/[가-힣]/g, char =>
    String.fromCharCode(0x1100 + Math.floor((char.charCodeAt(0) - 0xac00) / 588)));
  const cards = [...document.querySelectorAll('[data-zzz-boss-card]')].map(card => {
    const names = (card.dataset.search || '').split('|').map(normalize);
    return { card, names, initials: names.map(initials), badges: [...card.querySelectorAll(appearance)] };
  });
  let timer;

  function filter() {
    if (!search) return;
    const query = normalize(search.value);
    const choseong = /[\u1100-\u1112]/.test(query);
    let shown = 0;
    for (const { card, names, initials: namesByInitial, badges } of cards) {
      const matchesQuery = names.some(name => name.includes(query))
        || (choseong && namesByInitial.some(name => name.includes(query)));
      card.hidden = !matchesQuery || (toggle?.checked && !badges.some(badge => !badge.hidden));
      if (!card.hidden) shown++;
    }
    count.textContent = shown + '종';
    empty.hidden = shown > 0;
  }

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    for (const { element, start, end } of markers) {
      element.hidden = !(start <= now && now < end);
      if (now < start) next = Math.min(next, start);
      if (now < end) next = Math.min(next, end);
    }
    filter();
    if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(2147483000, Math.max(1, next - now)));
  }

  const atlasParams = new URLSearchParams(location.search);
  const routesElement = document.querySelector('[data-zzz-boss-routes]');
  let routes;
  if (routesElement) {
    try { routes = JSON.parse(routesElement.textContent); } catch { /* Unrelated and old in-page anchors still work. */ }
  }

  function legacyHash() {
    if (!routes || !location.hash) return;
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    if (!Object.hasOwn(routes, id)) return;
    const destination = new URL(routes[id], location.href);
    for (const name of ['q', 'current']) {
      if (atlasParams.has(name)) destination.searchParams.set(name, atlasParams.get(name));
    }
    location.replace(destination.href);
  }

  function restore() {
    if (search) {
      const params = new URLSearchParams(location.search);
      search.value = (params.get('q') || '').slice(0, 80);
      if (toggle) toggle.checked = params.get('current') === '1';
    }
    refresh();
  }

  function persistFilter() {
    filter();
    const url = new URL(location.href);
    if (search.value.trim()) url.searchParams.set('q', search.value.trim());
    else url.searchParams.delete('q');
    if (toggle?.checked) url.searchParams.set('current', '1');
    else url.searchParams.delete('current');
    try { history.replaceState(history.state, '', url); } catch { /* In-memory filtering works on local files too. */ }
  }

  if (search) {
    search.addEventListener('input', persistFilter);
    toggle?.addEventListener('change', persistFilter);
    if (toggleLabel) toggleLabel.hidden = false;
  }
  if (document.querySelector('[data-zzz-boss-detail]') &&
      ['q', 'current'].some(name => atlasParams.has(name))) {
    // A legacy list URL can be copied with its filters and redirected to a detail.
    // An ordinary tap relies on catalog-navigation's per-entry focus and scroll restoration.
    const returnLinks = document.querySelectorAll(
      '[data-zzz-boss-list-return], [data-zzz-catalog-return], [data-zzz-catalog-tab="bosses"]');
    for (const link of returnLinks) {
      const url = new URL(link.href);
      if (!/\/bosses\/(?:index\.html)?$/.test(url.pathname)) continue;
      for (const name of ['q', 'current']) {
        if (atlasParams.has(name)) url.searchParams.set(name, atlasParams.get(name));
      }
      link.href = url.href;
    }
  }
  window.addEventListener('popstate', restore);
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  window.addEventListener('hashchange', legacyHash);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  legacyHash();
  restore();
})();
