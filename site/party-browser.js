function createPartyBrowser(root, normalizeName, matches, update) {
  'use strict';
  const get = selector => root.querySelector(selector);
  const search = get('[data-squad-query]');
  const clear = get('[data-squad-clear]');
  const count = get('[data-squad-count]');
  const more = get('[data-squad-more]');
  const expand = get('[data-squad-more-people]');
  const tags = [...root.querySelectorAll('[data-squad-type]')];
  const size = Number(root.dataset.squadExplorer);
  const people = new Map([...root.querySelectorAll('[data-squad-person]')].map(el =>
    [el.dataset.squadPerson, { el, names: normalizeName(el.dataset.names) }]));
  const groups = [...root.querySelectorAll('[data-squad-tag]')].map(el => ({
    el, tag: el.dataset.squadTag, chooser: el.querySelector('.squad-choices'),
    variants: [...el.querySelectorAll('[data-squad-id]')].map(panel => ({
      panel, id: panel.dataset.squadId, members: panel.dataset.members.split(' '),
      title: normalizeName(el.dataset.squadTag + '|' + panel.dataset.title),
      button: el.querySelector('[data-squad-choice="' + panel.dataset.squadId + '"]'),
    })),
  }));
  const step = 8;
  const selected = new Set();
  let tag = '', expanded = false, limit = step;

  function render() {
    const query = search.value.trim().split(/\s+/).filter(Boolean).map(normalizeName);
    const possible = new Set(), relevant = new Set();
    let shown = 0, found = 0;
    for (const group of groups) {
      const variants = group.variants.filter(v => [...selected].every(id => v.members.includes(id)) &&
        query.every(word => matches(v.title, word) || v.members.some(id => matches(people.get(id).names, word))));
      if (variants.length) relevant.add(group.tag);
      const included = variants.length && (!tag || group.tag === tag);
      if (included) {
        found += variants.length;
        for (const v of variants) v.members.forEach(id => possible.add(id));
      }
      group.el.hidden = !included || shown++ >= limit;
      const active = variants.find(v => v.id === group.choice) || variants[0];
      for (const v of group.variants) {
        v.panel.hidden = v !== active;
        if (v.button) {
          v.button.hidden = !variants.includes(v);
          v.button.setAttribute('aria-pressed', String(v === active));
        }
      }
      if (group.chooser) {
        group.chooser.hidden = variants.length < 2;
        group.chooser.dataset.variantCount = '조합 ' + variants.length + '개';
      }
      if (active && !group.el.hidden) {
        for (const a of active.panel.querySelectorAll('[data-squad-link]')) {
          a.classList.toggle('squad-fixed', selected.has(a.dataset.squadLink));
        }
      }
    }
    for (const b of tags) {
      b.setAttribute('aria-pressed', String(tag === b.dataset.squadType));
      b.hidden = tag !== b.dataset.squadType && !relevant.has(b.dataset.squadType);
    }
    let available = 0;
    const matching = [...people.values()].some(({ el, names }) => !selected.has(el.dataset.squadPerson) &&
      possible.has(el.dataset.squadPerson) && query.some(word => matches(names, word)));
    for (const [id, { el, names }] of people) {
      const on = selected.has(id);
      const candidate = possible.has(id) && (!matching || query.some(word => matches(names, word)));
      el.setAttribute('aria-pressed', String(on));
      el.hidden = !on && (!candidate || available++ >= 4 && !expanded);
    }
    expand.hidden = available <= 4;
    expand.setAttribute('aria-expanded', String(expanded));
    expand.textContent = expanded ? '접기' : '더 보기';
    clear.hidden = !tag && !selected.size && !query.length && !expanded && limit === step && !groups.some(g => g.choice);
    const suffix = selected.size ? ' · ' + selected.size + '명 고정' : '';
    count.textContent = found ? found + '개 파티' + suffix : '일치하는 파티가 없습니다.';
    more.hidden = shown <= limit;
    more.textContent = '파티 더 보기';
  }

  function resetWindow() {
    expanded = false;
    limit = step;
    update();
  }
  for (const group of groups) for (const v of group.variants) {
    v.button?.addEventListener('click', () => {
      group.choice = v.id;
      update();
    });
  }
  for (const [id, { el, names }] of people) el.addEventListener('click', () => {
    if (selected.has(id)) selected.delete(id);
    else if (selected.size < size) {
      selected.add(id);
      if (matches(names, normalizeName(search.value))) search.value = '';
    }
    resetWindow();
    get('.squad-members').scrollLeft = 0;
    if (el.hidden) search.focus({ preventScroll: true });
  });
  for (const b of tags) b.addEventListener('click', () => {
    tag = tag === b.dataset.squadType ? '' : b.dataset.squadType;
    resetWindow();
  });
  search.addEventListener('input', resetWindow);
  clear.addEventListener('click', () => {
    search.value = tag = '';
    selected.clear();
    groups.forEach(g => { g.choice = ''; });
    resetWindow();
    search.focus({ preventScroll: true });
  });
  expand.addEventListener('click', () => {
    expanded = !expanded;
    update();
    if (expanded) [...people.values()].filter(({ el }) => !el.hidden && el.getAttribute('aria-pressed') === 'false')[4]?.el.focus();
    else {
      search.focus({ preventScroll: true });
      search.scrollIntoView({ block: 'nearest' });
    }
  });
  more.addEventListener('click', () => {
    const previous = new Set(groups.filter(g => !g.el.hidden));
    limit += step;
    update();
    groups.find(g => !g.el.hidden && !previous.has(g))?.el.querySelector('article:not([hidden]) a')?.focus();
  });

  return {
    read(params) {
      search.value = (params.get('pq') || '').slice(0, 80);
      const ids = (params.get('with') || '').split(',').filter(id => people.has(id));
      selected.clear();
      ids.slice(0, size).forEach(id => selected.add(id));
      tag = tags.find(b => b.dataset.squadType === params.get('strategy'))?.dataset.squadType || '';
      expanded = params.get('picker') === '1';
      const length = Number(params.get('show'));
      limit = Number.isSafeInteger(length) && length >= step ? Math.min(length, groups.length + step) : step;
      const choices = new Set((params.get('squad') || '').split(','));
      for (const group of groups) group.choice = group.variants.find(v => choices.has(v.id))?.id;
    },
    write(params) {
      if (search.value.trim()) params.set('pq', search.value.trim());
      if (selected.size) params.set('with', [...selected].join(','));
      if (tag) params.set('strategy', tag);
      if (expanded) params.set('picker', '1');
      if (limit > step) params.set('show', limit);
      const choices = groups.map(g => g.choice).filter(Boolean);
      if (choices.length) params.set('squad', choices.join(','));
    },
    render,
  };
}
