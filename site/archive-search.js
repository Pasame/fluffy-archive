// Supplements the static search list. All destinations come from the build, never from a query URL.
window.ArchiveSearch = (catalog, normalize, onChange, matchesQueryText) => {
  const get = name => catalog.querySelector('[data-' + name + ']');
  if (!window.ArchiveDirectory || !window.ArchiveFinder) return;
  const { games, gear } = window.ArchiveDirectory;
  let finder, refresh;
  function directory() {
    if (!finder) {
      finder = window.ArchiveFinder(window.ArchiveDirectory, normalize, matchesQueryText);
      if (refresh) finder.watch(refresh);
    }
    return finder;
  }
  const lookup = new Map(games.map(game => [game.id, game]));
  let equipment;
  const start = get('search-start');
  const leading = get('search-leading');
  const recovery = get('search-recover');
  const query = get('query');
  const filter = get('game-filter');
  const type = get('type-filter');
  const narrow = window.matchMedia('(max-width: 480px)');
  function fitGameNames() {
    for (const option of filter.options) {
      const info = lookup.get(option.value);
      if (!info) continue;
      option.label = narrow.matches ? info.label : info.name;
      option.setAttribute('aria-label', info.name);
    }
  }
  fitGameNames();
  narrow.addEventListener?.('change', fitGameNames);
  const node = (tag, name, label) => {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (label) el.textContent = label;
    return el;
  };
  function source(text, href, filename, className = '') {
    const link = node('a', className);
    link.href = href;
    link.dataset.searchLink = '';
    if (filename) {
      const img = node('img');
      img.srcset = window.ArchivePreview?.('../' + filename) || '';
      img.src = '../' + filename;
      img.width = img.height = 40;
      img.alt = '';
      link.append(img);
    }
    link.append(node('span', '', text));
    return link;
  }
  function recent() {
    const recent = get('search-recent');
    recent.replaceChildren();
    let visits;
    try { visits = JSON.parse(localStorage.getItem('fluffy-recent-guides-v1')); } catch { return; }
    if (!Array.isArray(visits)) return;
    const people = new Map(window.ArchiveDirectory.pages.filter(row=>row[1] === 'character')
      .map(row => [row[3], row]));
    for (const path of visits.slice(0, 6)) {
      const card = people.get(path);
      if (!card) continue;
      const [game,,title,,picture] = card;
      const link = source(title, '../' + path, picture);
      link.append(node('small', '', lookup.get(game).label));
      recent.append(link);
    }
    if (recent.childElementCount) recent.prepend(node('h2', '', '최근 본 캐릭터'));
  }
  recent();
  window.addEventListener('pageshow', event => { if (event.persisted) recent(); });

  function parse(input, selected, kind) {
    if (!input.trim() && kind !== 'schedule') {
      return { raw:'', game:selected, remaining:'', selected, kind, conflict:false, actions:[], direct:new Set() };
    }
    const query = directory().parse(input, selected, kind);
    const actions = finder.find(query);
    const direct = new Set(actions.filter(item => !item.external).map(item => '../' + item.href.split('#')[0]));
    return { ...query, actions, direct };
  }
  function offer(label, act, focus) {
    const button = node('button', 'small-action', label);
    button.type = 'button';
    button.addEventListener('click', () => { act(); onChange(); focus.focus(); });
    recovery.append(button);
  }
  function render(state, first, count) {
    const { raw, game, remaining, selected, kind, conflict, actions } = state;
    start.hidden = !first;
    leading.replaceChildren();
    recovery.replaceChildren();
    const term = normalize(remaining);
    for (const item of actions) {
      const link = source(item.title, item.external ? item.href : '../' + item.href, item.image, 'search-action');
      if (item.info) {
        const info = node('small', '', item.info);
        if (item.gameImage && item.image !== item.gameImage) {
          const badge = node('img');
          badge.src = '../' + item.gameImage;
          badge.alt = '';
          badge.width = badge.height = 16;
          info.prepend(badge, ' ');
        }
        link.lastElementChild.append(info);
      }
      leading.append(link);
    }
    const results = kind === 'schedule' ? directory().schedules(state) : [];
    if (!conflict && (kind === 'equipment' || term && !kind)) {
      equipment ??= gear.map(row=>({ term:normalize(row[1]), row }));
      for (const entry of equipment) {
        if ((game && game !== entry.row[0]) || !matchesQueryText(entry.term,term)) continue;
        results.push(entry);
      }
      results.sort((a,b)=>Number(b.term === term)-Number(a.term === term));
    }
    if (!count && !leading.childElementCount && !results.length) {
      if (selected && raw) offer((conflict ? lookup.get(game).label : '다른 게임') + '에서 찾기',
        () => { filter.value = ''; }, query);
      if (raw && (selected || kind)) offer((selected ? lookup.get(selected).label + ' 유지 · ' : '') + '검색어 지우기',
        () => { query.value = ''; }, query);
      if (kind) offer('모든 종류에서 찾기', () => { type.value = ''; }, type);
    }
    return { results, shortcuts:leading.childElementCount };
  }
  function resultCard(item) {
    if (item.kind === 'schedule') {
      const { game, category, timing, href, title, image } = item;
      const link = mediaCard(href, image, game, category, title, timing);
      link.classList.add('schedule-hit');
      return link;
    }
    const [game, name, key, image, category, matches, previews, pickupOnly] = item.row;
    const href = 'tools/' + game + '-equipment/index.html?equipment=' + encodeURIComponent(key);
    const status = matches ? '추천 캐릭터 ' + matches + '명' : previews ? '미출시 정보만' : pickupOnly ? '픽업 정보만' : '장비 효과';
    const row = node('div', 'gear-hit');
    row.append(mediaCard(href, image, game, category, name, status));
    return row;
  }
  function mediaCard(href, image, game, category, title, hint) {
    const info = lookup.get(game);
    const link = source('', '../' + href, image, 'search-media');
    link.firstElementChild.loading = 'lazy';
    const label = node('small');
    if (image !== info.image) {
      const logo = node('img');
      logo.srcset = window.ArchivePreview?.('../' + info.image) || '';
      logo.src = '../' + info.image;
      logo.alt = '';
      logo.width = logo.height = 20;
      label.append(logo);
    }
    label.append(info.label + ' · ' + category);
    link.lastElementChild.append(label, node('strong', '', title), node('span', 'search-hint', hint));
    return link;
  }
  return { parse, render, resultCard, watch(callback) {
    refresh = callback;
    finder?.watch(refresh);
  } };
};
