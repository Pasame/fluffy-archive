(() => {
  function resolveParty(data, params) {
    const parseIds = (key, pattern) => (params.get(key) || '').split(',').slice(0, 8).filter(value => pattern.test(value));
    const party = (params.get('party') || '').split(',');
    if (party.length !== 3 || new Set(party).size !== 3 || !party.every(id => /^\d{4}$/.test(id) && Object.hasOwn(data.agents, id))) return null;
    const chosen = parseIds('boos', /^\d{5}$/).filter(id => Object.hasOwn(data.buddies, id)).slice(0, 3);
    const stars = Object.fromEntries(parseIds('bstar', /^\d{5}\.[2-5]$/).map(value => value.split('.')).map(([id, n]) => [id, Number(n)]));
    const matching = id => {
      const candidate = data.buddies[id];
      const star = stars[id] || 1;
      const required = star >= 3 ? candidate.need3 ?? candidate.need : candidate.need;
      return { id, star, candidate, required, matching: party.filter(agent => candidate.allowed.includes(agent)).length,
        condition: star >= 3 ? candidate.condition3 ?? candidate.condition : candidate.condition };
    };
    const selected = matching(data.id);
    const alternatives = [...new Set([...chosen, ...selected.candidate.alternatives])].filter(id => id !== data.id)
      .map(matching).filter(row => row.matching >= row.required && (row.candidate.effect !== 'energy' || party.filter(id => data.agents[id][1]).length >= 2)).slice(0, 3);
    const forward = new URLSearchParams();
    forward.set('party', party.join(','));
    if (chosen.length) forward.set('boos', chosen.join(','));
    const activeStars = chosen.filter(id => stars[id]).map(id => `${id}.${stars[id]}`);
    if (activeStars.length) forward.set('bstar', activeStars.join(','));
    return { names: party.map(id => data.agents[id][0]), selected, alternatives, query: forward.toString() };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { resolveParty };
    return;
  }
  const catalog = document.querySelector('[data-zzz-bangboo-catalog]');
  const key = 'zzz:bangboo:catalog-return';
  if (!catalog) {
    const detail = document.querySelector('.zzz-bangboo-detail');
    const source = detail?.querySelector('[data-zzz-bangboo-context]');
    if (!source) return;
    const data = JSON.parse(source.textContent);
    const context = resolveParty(data, new URL(location.href).searchParams);
    if (!context) return;
    const status = detail.querySelector('[data-zzz-bangboo-party-status]');
    status.hidden = false;
    status.textContent = `${context.names.join(' · ')}에서 ${context.selected.condition} 조건을 ${context.selected.matching >= context.selected.required ? '충족합니다' : '충족하지 않습니다'}${context.selected.star > 1 ? ` (${context.selected.star}★ 기준)` : ''}.`;
    const explainer = detail.querySelector('[data-zzz-bangboo-alt-explainer]');
    explainer.textContent = context.alternatives.length
      ? '현재 세 명에서 추가 능력의 편성 조건이 맞는 후보입니다. 역할과 전투 중 발동 조건은 다를 수 있습니다.'
      : '현재 세 명으로 추가 능력을 발동할 수 있는 대체 후보가 없습니다.';
    const make = (tag, className, value) => {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (value) element.textContent = value;
      return element;
    };
    const list = detail.querySelector('[data-zzz-bangboo-alternatives]');
    list.replaceChildren(...context.alternatives.map(row => {
      const wrapper = make('li');
      const link = make('a', 'zzz-bangboo-tile zzz-bangboo-tile-compact');
      link.href = `${data.prefix}games/zzz/bangboo/${row.id}/index.html?${context.query}`;
      link.dataset.zzzBangbooId = row.id;
      const portrait = make('img');
      portrait.src = data.prefix + row.candidate.image;
      portrait.alt = '';
      portrait.width = 48;
      portrait.height = 48;
      portrait.loading = 'lazy';
      portrait.decoding = 'async';
      const copy = make('div');
      const grade = make('span', 'zzz-bangboo-rank', row.candidate.rank);
      grade.dataset.rank = row.candidate.rank;
      grade.setAttribute('aria-label', row.candidate.rank + '급');
      copy.append(grade, make('h3', '', row.candidate.name), make('p', '', row.candidate.role),
        make('p', 'zzz-bangboo-condition', `${row.condition} 충족${row.star > 1 ? ` · ${row.star}★ 기준` : ''}`));
      link.append(portrait, copy);
      wrapper.append(link);
      return wrapper;
    }));
    return;
  }
  const form = catalog.querySelector('[data-zzz-bangboo-filters]');
  const search = form.elements.namedItem('bangboo');
  const rank = form.elements.namedItem('bangbooRank');
  const empty = catalog.querySelector('[data-zzz-bangboo-empty]');
  const status = form.querySelector('[data-zzz-bangboo-status]');
  const groups = [...catalog.querySelectorAll('[data-zzz-bangboo-group]')].map(group => ({ group,
    count: group.querySelector('[data-zzz-bangboo-count]'), items: [...group.querySelectorAll('[data-zzz-bangboo-search]')] }));
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[\s·「」'’.-]+/gu, '');
  function updateUrl() {
    try {
      const url = new URL(location.href);
      for (const field of [search, rank]) {
        if (field.value.trim()) url.searchParams.set(field.name, field.value.trim());
        else url.searchParams.delete(field.name);
      }
      if (url.href !== location.href) history.replaceState(history.state, '', url.href);
    } catch { /* Filtering still works on file URLs. */ }
  }
  function filter() {
    const query = normalize(search.value);
    let total = 0;
    for (const { group, count, items } of groups) {
      let visible = 0;
      for (const row of items) {
        row.hidden = (rank.value && rank.value !== group.dataset.zzzBangbooGroup) || !normalize(row.dataset.zzzBangbooSearch).includes(query);
        if (!row.hidden) ++visible;
      }
      count.textContent = `${visible}종`;
      group.hidden = !visible;
      total += visible;
    }
    status.textContent = `${total}종의 방부`;
    empty.hidden = !!total;
  }
  function fromUrl() {
    const params = new URL(location.href).searchParams;
    search.value = params.get(search.name) || '';
    rank.value = ['S', 'A'].includes(params.get(rank.name)) ? params.get(rank.name) : '';
    filter();
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      const id = saved?.url === location.href && /^\d{5}$/.test(saved.id) && saved.id;
      const link = id && catalog.querySelector(`[data-zzz-bangboo-id="${id}"]`);
      if (link && !link.closest('li').hidden) link.focus({ preventScroll: true });
    } catch { /* Restoring focus is optional. */ }
  }
  form.hidden = false;
  fromUrl();
  form.addEventListener('input', () => { filter(); updateUrl(); });
  form.addEventListener('submit', event => { event.preventDefault(); filter(); updateUrl(); });
  catalog.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-zzz-bangboo-id]');
    if (!link) return;
    try { sessionStorage.setItem(key, JSON.stringify({ id: link.dataset.zzzBangbooId, url: location.href })); } catch { /* Not required to navigate. */ }
  });
  window.addEventListener('popstate', fromUrl);
})();
