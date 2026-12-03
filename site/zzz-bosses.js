(() => {
  const appearance = '[data-zzz-appearance]';
  const dated = element => {
    const [start, end] = element.dataset.zzzAppearance.split(' ').map(Number);
    return { element, start, end };
  };
  const markers = [...document.querySelectorAll(appearance + ':not([data-zzz-current-card])')].map(dated);
  const search = document.querySelector('[data-zzz-boss-search]');
  const tools = document.querySelector('[data-zzz-boss-tools]');
  const toggle = document.querySelector('[data-zzz-boss-active]');
  const toggleLabel = document.querySelector('[data-zzz-boss-toggle-label]');
  const count = document.querySelector('[data-zzz-boss-count]');
  const empty = document.querySelector('[data-zzz-boss-empty]');
  const current = document.querySelector('[data-zzz-current-section]');
  const archive = document.querySelector('[data-zzz-boss-history]');
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const initials = value => value.replace(/[가-힣]/g, char =>
    String.fromCharCode(0x1100 + Math.floor((char.charCodeAt(0) - 0xac00) / 588)));
  const searchable = card => {
    const names = (card.dataset.search || '').split('|').map(normalize);
    return { card, names, initials: names.map(initials) };
  };
  const slots = [...document.querySelectorAll('[data-zzz-current-slot]')].map(slot => ({
    slot,
    empty: slot.querySelector('[data-zzz-current-slot-empty]'),
    candidates: [...slot.querySelectorAll('[data-zzz-current-card]')].map(link => ({
      ...searchable(link), ...dated(link), id: link.dataset.zzzBossLink,
    })),
  }));
  const groups = [...document.querySelectorAll('[data-zzz-boss-group]')].map(group => ({
    group,
    cards: [...group.querySelectorAll('[data-zzz-boss-card]')].map(card => ({
      ...searchable(card), id: card.id,
    })),
  }));
  const activeAt = ({ start, end }, now) => start <= now && now < end;
  let timer;

  function filter(now) {
    if (!search) return;
    const query = normalize(search.value);
    const choseong = /[\u1100-\u1112]/.test(query);
    const matchesQuery = ({ names, initials: namesByInitial }) =>
      names.some(name => name.includes(query)) || (choseong && namesByInitial.some(name => name.includes(query)));
    const activeBosses = new Set();
    const shown = new Set();
    for (const { slot, candidates, empty } of slots) {
      // Candidates are rendered newest first. A newer overlapping rotation
      // wins the slot even when the search matches only an older candidate.
      const active = candidates.find(item => activeAt(item, now));
      if (active) activeBosses.add(active.id);
      const match = active && matchesQuery(active);
      for (const item of candidates) item.card.hidden = !(match && item === active);
      if (match) shown.add(active.id);
      empty.hidden = Boolean(match);
      slot.hidden = Boolean(query && !match);
    }
    current.hidden = !shown.size;

    let shownArchive = false;
    for (const { group, cards } of groups) {
      let shownGroup = false;
      for (const item of cards) {
        item.card.hidden = Boolean(toggle?.checked || activeBosses.has(item.id) || !matchesQuery(item));
        if (!item.card.hidden) {
          shown.add(item.id);
          shownGroup = true;
        }
      }
      group.hidden = !shownGroup;
      if (shownGroup) shownArchive = true;
    }
    archive.hidden = !shownArchive;
    count.textContent = shown.size + '종';
    empty.hidden = shown.size > 0;
  }

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    const consider = ({ start, end }) => {
      if (now < start) next = Math.min(next, start);
      if (now < end) next = Math.min(next, end);
    };
    for (const marker of markers) {
      marker.element.hidden = !activeAt(marker, now);
      consider(marker);
    }
    for (const { candidates } of slots) candidates.forEach(consider);
    filter(now);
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
    const params = new URLSearchParams(location.search);
    for (const name of ['q', 'current']) {
      if (params.has(name)) destination.searchParams.set(name, params.get(name));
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
    filter(Date.now());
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
    if (tools) tools.hidden = false;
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
