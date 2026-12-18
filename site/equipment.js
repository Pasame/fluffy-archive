(() => {
  const root = document.querySelector('[data-equipment-tool]');
  if (!root) return;

  const get = id => root.querySelector(`[data-equipment-${id}]`);
  const { items, characters, categories, resultLabel = '추천 캐릭터' } = JSON.parse(get('data').textContent);
  const query = get('query');
  const filters = [...root.querySelectorAll('[data-equipment-filter]')];
  const buttons = new Map([...root.querySelectorAll('[data-equipment-item]')]
    .map(button => [button.dataset.equipmentItem, button]));
  const title = get('results-title');
  const list = get('matches');
  const reset = get('reset');
  const back = get('return');
  const options = get('options');
  const recommended = get('recommended');
  const currentGame = root.querySelector('[data-equipment-game][aria-current]')?.dataset?.equipmentGame;
  const memoryKey = game => 'fluffy-gear-query:' + game;
  // Restore only search fields on game switches. A shared URL always takes precedence.
  function updateSwitches() {
    if (!currentGame) return;
    for (const link of root.querySelectorAll('[data-equipment-game]:not([aria-current])')) {
      try {
        const saved = new URLSearchParams(sessionStorage.getItem(memoryKey(link.dataset.equipmentGame)) || '');
        const target = new URL(link.href);
        target.search = '';
        for (const key of ['q', 'kind', 'equipment', 'recommended']) {
          if (saved.has(key)) target.searchParams.set(key, saved.get(key).slice(0, 120));
        }
        link.href = target.href;
      } catch { /* Game links also work without session storage. */ }
    }
  }
  const normalize = text => text.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const initials = text => text.replace(/[가-힣]/g, syllable => syllable.normalize('NFD')[0]);
  const searchableItems = items.map(item => ({
    item,
    terms: [...new Set([item.name, ...(item.aliases || [])].map(normalize).flatMap(name => [name, initials(name)]))],
    owners: item.owner ? [item.owner, ...(item.ownerAliases || [])].map(normalize).flatMap(name => [name, initials(name)]) : [],
    button: buttons.get(item.id),
  }));
  let kind = '';
  let selected;
  let visible = [];

  function saveSelection() {
    if (!window.location?.href || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      for (const [key, value] of [['q', query.value.slice(0, 80)], ['kind', kind], ['equipment', selected?.id],
        ['recommended', recommended?.checked ? '1' : '']]) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
      if (currentGame) sessionStorage.setItem(memoryKey(currentGame), url.search);
    } catch { /* Search remains usable when static file history is restricted. */ }
  }

  function restoreSelection(keepQuery = false) {
    let params;
    try { params = window.location?.href && new URL(window.location.href).searchParams; }
    catch { /* Browser history is not required for equipment search. */ }
    if (params) {
      if (!keepQuery) query.value = (params.get('q') || '').slice(0, 80);
      if (recommended) recommended.checked = params.get('recommended') === '1';
      const requestedKind = params.get('kind');
      setKind(Object.hasOwn(categories, requestedKind) ? requestedKind : '');
      const item = visible.find(option => option.item.id === params.get('equipment'))?.item;
      if (selected !== item) show(item);
      if (keepQuery || currentGame) saveSelection();
    } else filter();
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function resultCard(item, { character, recommendations }) {
    const profile = characters[character];
    const card = element('li', 'equipment-match');
    card.dataset.equipmentCharacter = character;
    const heading = element('h3');
    const guide = element('a', 'equipment-character');
    guide.href = profile.href + recommendations[0].suffix;
    guide.dataset.equipmentLink = [item.id, character, 'profile'].join(':');
    const portrait = element('img');
    portrait.src = profile.image;
    portrait.alt = '';
    portrait.width = 52;
    portrait.height = 52;
    portrait.loading = 'lazy';
    const identity = element('span', '', profile.name);
    if (profile.status) identity.append(element('small', 'equipment-character-status', profile.status));
    guide.append(portrait, identity);
    heading.append(guide);
    const links = element('ul', 'equipment-recommendations');
    for (const [index, recommendation] of recommendations.entries()) {
      const entry = element('li');
      const link = element('a', '', recommendation.name);
      link.href = profile.href + recommendation.suffix;
      link.dataset.equipmentLink = [item.id, character, 'recommendation', index].join(':');
      if (recommendation.detail) link.append(element('small', '', recommendation.detail));
      entry.append(link);
      links.append(entry);
    }
    card.append(heading, links);
    return card;
  }

  function show(item) {
    buttons.get(selected?.id)?.setAttribute('aria-pressed', 'false');
    selected = item;
    buttons.get(item?.id)?.setAttribute('aria-pressed', 'true');
    title.textContent = item?.name || resultLabel;
    back.hidden = !item;
    get('result-count').textContent = item
      ? [categories[item.kind], item.detail, item.matches.length ? `${resultLabel} ${item.matches.length}명` : '확인된 추천 없음',
        item.effect].filter(Boolean).join(' · ')
      : '장비를 선택해 주세요.';
    list.replaceChildren(...(item?.matches.map(match => resultCard(item, match)) || []));
    if (currentGame === 'nte') root.dispatchEvent?.(new CustomEvent('equipment-selected', { detail: item?.id }));
  }

  function filter() {
    const term = normalize(query.value);
    visible = [];
    const preferred = [];
    for (const { item, terms, owners, button } of searchableItems) {
      const ownerMatch = !!term && owners.some(name => name.includes(term));
      const matches = (!kind || item.kind === kind) && (!recommended?.checked || item.matches.length > 0)
        && (ownerMatch || terms.some(name => name.includes(term)));
      button.parentElement.hidden = !matches;
      const tag = button.querySelector?.('.owner-tag');
      if (tag) tag.hidden = !ownerMatch;
      if (matches) (ownerMatch ? preferred : visible).push({ item, button });
    }
    // Keep keyboard, visual and screen reader order in sync, including when clearing a query.
    if (preferred.length || options.dataset.ownerFirst) {
      visible = preferred.concat(visible);
      const order = preferred.length ? visible : searchableItems;
      options.append(...order.map(({ button }) => button.parentElement));
      options.dataset.ownerFirst = preferred.length ? 'true' : '';
    }
    if (selected && buttons.get(selected.id).parentElement.hidden) show();
    get('count').textContent = `장비 ${visible.length}개`;
    get('empty').hidden = visible.length !== 0;
    options.hidden = visible.length === 0;
    reset.hidden = !query.value && !kind && !recommended?.checked;
  }

  function setKind(next) {
    kind = next;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.equipmentFilter === kind));
    filter();
  }

  function select(item, keyboard) {
    show(item);
    saveSelection();
    if (keyboard || window.matchMedia('(max-width: 760px)').matches) title.focus();
  }

  for (const { item, button } of searchableItems) {
    button.addEventListener('click', event => select(item, event.detail === 0));
  }
  for (const button of filters) {
    button.addEventListener('click', () => {
      const next = button.dataset.equipmentFilter;
      setKind(kind === next ? '' : next);
      saveSelection();
    });
  }
  query.addEventListener('input', () => {
    filter();
    saveSelection();
  });
  recommended?.addEventListener('change', () => { filter(); saveSelection(); });
  get('search').addEventListener('submit', event => {
    event.preventDefault();
    if (visible.length === 1) select(visible[0].item, true);
    else visible[0]?.button.focus();
  });
  reset.addEventListener('click', () => {
    query.value = '';
    if (recommended) recommended.checked = false;
    show();
    setKind('');
    saveSelection();
    query.focus();
  });
  back.addEventListener('click', () => buttons.get(selected?.id)?.focus());
  window.addEventListener?.('popstate', () => restoreSelection());
  window.addEventListener?.('pageshow', updateSwitches);
  updateSwitches();
  // Typing can precede the deferred script. Preserve the in-progress value and caret.
  restoreSelection(Boolean(query.value));
})();
