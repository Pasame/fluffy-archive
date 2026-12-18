// One renderer for the static guides and for a large index with deferred rows.
// All labels, IDs and URLs are built from the local guide data, never the query string.
function squadRows({ tag, variants }, people, section) {
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
  const portrait = (m, size) => `<img src="${escape(m.portrait)}" alt="" loading="lazy" width="${size}" height="${size}">`;
  const shared = variants[0].members.filter((id, index) => variants.every(t => t.members[index] === id));
  const controls = variants.length === 1 ? '' : `<div class="squad-choices" role="group" aria-label="${escape(tag)} 조합 선택">
    ${variants.map((team, i) => {
      const swaps = team.members.filter(id => !shared.includes(id)).map(id => people[id]);
      const label = swaps.map(m => m.name).join(' · ') || team.name;
      return `<button type="button" data-squad-choice="${escape(team.id)}" aria-controls="squad-${escape(team.id)}" aria-pressed="${i === 0}" title="${escape(label)}" aria-label="${escape(label)} 편성">
        ${swaps.map(m => portrait(m, 28)).join('')}</button>`;
    }).join('')}</div>`;
  const rows = variants.map(team => `<article id="squad-${escape(team.id)}" data-squad-id="${escape(team.id)}" data-members="${escape(team.members.join(' '))}" data-title="${escape(team.name)}">
    <h3>${escape(team.name)}</h3>
    <ol style="--squad-size:${team.members.length}">${team.members.map((id, i) => {
      const m = people[id];
      return `<li><a href="${escape(m.href)}?formation=${escape(team.id)}#${escape(section)}" data-squad-link="${escape(id)}">
        ${portrait(m,54)}<strong>${escape(m.name)}</strong>
      </a><small>${escape(team.roles[i])}</small></li>`;
    }).join('')}</ol>
    ${team.reason ? `<p>${escape(team.reason)}</p>` : ''}${team.condition ? `<small>${escape(team.condition)}</small>` : ''}
    </article>`).join('');
  return rows + controls;
}
if (typeof module !== 'undefined') module.exports = { squadRows };

function createPartyBrowser(root, normalizeName, matches, update) {
  'use strict';
  const get = selector => root.querySelector(selector);
  const search = get('[data-squad-query]');
  const clear = get('[data-squad-clear]');
  const count = get('[data-squad-count]');
  const more = get('[data-squad-more]');
  const expand = get('[data-squad-more-people]');
  const tags = [...root.querySelectorAll('[data-squad-type]')];
  const roles = [...root.querySelectorAll('[data-squad-role]')];
  const strategy = get('[data-squad-strategy]');
  const options = strategy ? [...strategy.options] : [];
  const roleMap = new Map(options.slice(1).map(el => [el.value, el.dataset.roles.split(' ')]));
  const finder = document.querySelector('.catalog-finder[data-finder-link]');
  const finderPath = finder?.getAttribute('href');
  const size = Number(root.dataset.squadExplorer);
  const people = new Map([...root.querySelectorAll('[data-squad-person]')].map(el =>
    [el.dataset.squadPerson, { el, names: normalizeName(el.dataset.names) }]));
  const index = get('[data-squad-rows]');
  const deferred = index && JSON.parse(index.textContent);
  const groups = [...root.querySelectorAll('[data-squad-tag]')].map((el, i) => {
    const row = deferred?.rows[i];
    const tag = el.dataset.squadTag;
    const records = row ? row.variants : [...el.querySelectorAll('[data-squad-id]')].map(panel => ({
      id: panel.dataset.squadId, members: panel.dataset.members.split(' '), name: panel.dataset.title,
    }));
    return { el, tag, row, variants: records.map(({ id, members, name }) => ({
      id, members, title: normalizeName(tag + '|' + name),
    })) };
  });

  function mount(group) {
    if (group.mounted) return;
    if (group.row) group.el.innerHTML = squadRows(group.row, deferred.people, deferred.section);
    group.chooser = group.el.querySelector('.squad-choices');
    const panels = group.el.querySelectorAll('[data-squad-id]');
    const buttons = group.el.querySelectorAll('[data-squad-choice]');
    group.variants.forEach((variant, i) => {
      variant.panel = panels[i];
      variant.button = buttons[i];
      variant.button?.addEventListener('click', () => {
        group.choice = variant.id;
        update();
      });
    });
    group.mounted = true;
  }
  const step = 8;
  const selected = new Set();
  let tag = '', role = '', expanded = false, limit = step;
  const inRole = value => !role || roleMap.get(value)?.includes(role);

  function render() {
    const query = search.value.trim().split(/\s+/).filter(Boolean).map(normalizeName);
    const possible = new Set(), relevant = new Set();
    let shown = 0, found = 0;
    for (const group of groups) {
      const variants = group.variants.filter(v => [...selected].every(id => v.members.includes(id)) &&
        query.every(word => matches(v.title, word) || v.members.some(id => matches(people.get(id).names, word))));
      if (variants.length) relevant.add(group.tag);
      const included = variants.length && inRole(group.tag) && (!tag || group.tag === tag);
      if (included) {
        found += variants.length;
        for (const v of variants) v.members.forEach(id => possible.add(id));
      }
      group.el.hidden = !included || shown++ >= limit;
      if (group.el.hidden) continue;
      mount(group);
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
      if (active) {
        for (const a of active.panel.querySelectorAll('[data-squad-link]')) {
          a.classList.toggle('squad-fixed', selected.has(a.dataset.squadLink));
        }
      }
    }
    for (const b of tags) {
      b.setAttribute('aria-pressed', String(tag === b.dataset.squadType));
      b.hidden = tag !== b.dataset.squadType && !relevant.has(b.dataset.squadType);
    }
    for (const b of roles) {
      const key = b.dataset.squadRole;
      b.setAttribute('aria-pressed', String(role === key));
      b.hidden = role !== key && ![...relevant].some(t => roleMap.get(t)?.includes(key));
    }
    if (strategy) {
      strategy.replaceChildren(...options.filter(option => !option.value || option.value === tag ||
        inRole(option.value) && relevant.has(option.value)));
      strategy.value = tag;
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
    clear.hidden = !role && !tag && !selected.size && !query.length && !expanded && limit === step && !groups.some(g => g.choice);
    const suffix = selected.size ? ' · ' + selected.size + '명 고정' : '';
    count.dataset.groups = String(shown);
    count.textContent = found ? shown + '묶음 · ' + found + '편성' + suffix : '일치하는 파티가 없습니다.';
    more.hidden = shown <= limit;
    more.textContent = '파티 더 보기';
  }

  function resetWindow() {
    expanded = false;
    limit = step;
    update();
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
  for (const b of roles) b.addEventListener('click', () => {
    role = role === b.dataset.squadRole ? '' : b.dataset.squadRole;
    if (!inRole(tag)) tag = '';
    resetWindow();
  });
  strategy?.addEventListener('change', () => {
    tag = strategy.value;
    resetWindow();
  });
  search.addEventListener('input', resetWindow);
  clear.addEventListener('click', () => {
    search.value = role = tag = '';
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

  function linkFinder(params) {
    if (!finder) return;
    const query = new URLSearchParams();
    if (params.get('view') === 'party') {
      if (role) query.set('role', role);
      if (tag) query.set('strategy', tag);
      if (selected.size) query.set('with', [...selected].join(','));
    }
    finder.href = finderPath + (query.size ? '?' + query : '');
  }
  return {
    read(params) {
      search.value = (params.get('pq') || '').slice(0, 80);
      const ids = (params.get('with') || '').split(',').filter(id => people.has(id));
      selected.clear();
      ids.slice(0, size).forEach(id => selected.add(id));
      role = roles.find(b => b.dataset.squadRole === params.get('role'))?.dataset.squadRole || '';
      tag = groups.find(g => g.tag === params.get('strategy') && inRole(g.tag))?.tag || '';
      linkFinder(params);
      expanded = params.get('picker') === '1';
      const length = Number(params.get('show'));
      limit = Number.isSafeInteger(length) && length >= step ? Math.min(length, groups.length + step) : step;
      const choices = new Set((params.get('squad') || '').split(','));
      for (const group of groups) group.choice = group.variants.find(v => choices.has(v.id))?.id;
    },
    write(params) {
      if (search.value.trim()) params.set('pq', search.value.trim());
      if (selected.size) params.set('with', [...selected].join(','));
      if (role) params.set('role', role);
      if (tag) params.set('strategy', tag);
      linkFinder(params);
      if (expanded) params.set('picker', '1');
      if (limit > step) params.set('show', limit);
      const choices = groups.map(g => g.choice).filter(Boolean);
      if (choices.length) params.set('squad', choices.join(','));
    },
    render,
  };
}
