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
    const usable = row => row.matching >= row.required
      && (row.candidate.effect !== 'energy' || party.filter(id => data.agents[id][1]).length >= 2)
      && (row.candidate.effect !== 'aftershock' || party.some(id => data.agents[id][2]));
    const alternatives = [...new Set([...chosen, ...selected.candidate.alternatives])].filter(id => id !== data.id)
      .map(matching).filter(usable).slice(0, 3);
    const forward = new URLSearchParams();
    forward.set('party', party.join(','));
    if (chosen.length) forward.set('boos', chosen.join(','));
    const activeStars = chosen.filter(id => stars[id]).map(id => `${id}.${stars[id]}`);
    if (activeStars.length) forward.set('bstar', activeStars.join(','));
    return { names: party.map(id => data.agents[id][0]), selected, alternatives, hasAftershock: party.some(id => data.agents[id][2]), query: forward.toString() };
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
    status.textContent = `${context.names.join(' · ')} — 편성 조건 ${context.selected.matching >= context.selected.required ? '충족' : '미충족'}${context.selected.star > 1 ? ` (${context.selected.star}★)` : ''}`;
    if (context.selected.candidate.effect === 'aftershock' && context.selected.matching >= context.selected.required && !context.hasAftershock) {
      status.textContent += ' · 기본 스킬에 여진 없음';
    }
    const explainer = detail.querySelector('[data-zzz-bangboo-alt-explainer]');
    explainer.textContent = context.alternatives.length
      ? '현재 편성에서 선택할 수 있는 방부'
      : '현재 편성에 맞는 대체 후보가 없습니다.';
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
      const meta = make('span', 'zzz-bangboo-meta');
      const grade = make('img');
      grade.src = data.prefix + data.ranks[row.candidate.rank];
      grade.width = grade.height = 18;
      grade.alt = row.candidate.rank + '급';
      meta.append(grade, make('span', '', row.candidate.role));
      copy.append(make('h3', '', row.candidate.name), meta);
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
  const initials = value => value.replace(/[가-힣]/g, char =>
    String.fromCharCode(0x1100 + Math.floor((char.charCodeAt(0) - 0xac00) / 588)));
  const termsByRow = new Map(groups.flatMap(({ items }) => items.map(row => {
    const words = row.dataset.zzzBangbooSearch.split('|').map(normalize);
    return [row, { words, initials: words.map(initials) }];
  })));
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
    const queries = search.value.trim().split(/\s+/u).map(normalize);
    let total = 0;
    for (const { group, count, items } of groups) {
      let visible = 0;
      for (const row of items) {
        const terms = termsByRow.get(row);
        row.hidden = Boolean(rank.value && rank.value !== group.dataset.zzzBangbooGroup) || !queries.every(query =>
          terms.words.some(word => word.includes(query)) || (/[\u1100-\u1112]/u.test(query) && terms.initials.some(word => word.includes(query))));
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
