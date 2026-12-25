// One renderer for the static guides and for a large index with deferred rows.
// All labels, IDs and URLs are built from the local guide data, never the query string.
function squadRows({ tag, variants }, people, section) {
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
  const portrait = (m, size) => {
    const small = globalThis.ArchivePreview?.(m.portrait);
    const preview = small ? ` srcset="${escape(small)}"` : '';
    return `<img src="${escape(m.portrait)}"${preview} alt="" loading="lazy" width="${size}" height="${size}">`;
  };
  const rows = variants.map(team => {
    const { methods = [], structures = [], aliases, original, legacy } = team;
    const labels = [structures[0], ...methods.filter(name => !methods.some(other =>
      name !== other && other.includes(name)))].filter(Boolean);
    const summary = [...new Set(labels)].filter(name => !team.name.includes(name)).slice(0, 3);
    const info = !team.traits && !team.guide
      ? ' data-squad-facets="' + escape(JSON.stringify({ methods, structures, aliases, original, legacy, note:team.note })) + '"' : '';
    const badges = team.traits ? ' data-zzz-squad-members="' + team.members.join(',') + '"' : '';
    return `<article id="squad-${escape(team.id)}" data-squad-id="${escape(team.id)}" data-members="${escape(team.members.join(' '))}" data-title="${escape(team.name)}"${info}${badges}>
    <h3>${escape(team.name)}</h3>
    <div class="team-signature">${summary.map(t => '<span>' + escape(t) + '</span>').join('')}${team.note ? '<strong>' + escape(team.note) + '</strong>' : ''}${team.traits ? '<small data-zzz-squad-count></small>' : ''}</div>
    <ol style="--squad-size:${team.members.length}">${team.members.map((id, i) => {
      const m = people[id];
      const trait = team.traits?.[i];
      const role = trait && !team.roles[i].includes(trait) ? trait + ' · ' + team.roles[i] : team.roles[i];
      return `<li${trait ? ' data-zzz-squad-seat="' + id + '"' : ''}><a href="${escape(m.href)}?formation=${escape(team.id)}#${escape(section)}" data-squad-link="${escape(id)}">
        ${portrait(m,54)}<strong>${escape(m.name)}</strong>
      </a><small>${escape(role)}</small>${team.caution?.member === id && !role.includes('6돌') ? '<small class="seat-caution">' + escape(team.caution.text) + '</small>' : ''}</li>`;
    }).join('')}</ol>
    ${team.reason ? `<p>${escape(team.reason)}</p>` : ''}${team.condition ? `<small>${escape(team.condition)}</small>` : ''}
    ${team.flow ? `<a class="squad-guide" data-squad-flow href="${escape(people[team.members[0]].href)}?formation=${escape(team.id)}#operations">▶ 운용 순서</a>` : ''}
    ${team.guide ? `<a class="squad-guide" data-party data-party-open href="${escape(team.href || team.guide)}">공략 보기 →</a>` : ''}
    </article>`;
  }).join('');
  return rows;
}
function matchingSquads(variants, selected, query, people, matches) {
  return variants.filter(v => [...selected].every(id => v.members.includes(id)) &&
    query.every(word => matches(v.title, word) || v.members.some(id => matches(people.get(id).names, word))));
}
if (typeof module !== 'undefined') module.exports = { squadRows, matchingSquads };

function createPartyBrowser(root, normalizeName, matches, update) {
  'use strict';
  const get = selector => root.querySelector(selector);
  const search = get('[data-squad-query]');
  const clear = get('[data-squad-clear]');
  const count = get('[data-squad-count]');
  const more = get('[data-squad-more]');
  const expand = get('[data-squad-more-people]');
  const tags = [...root.querySelectorAll('[data-squad-type]')];
  const finder = document.querySelector('.catalog-finder[data-finder-link]');
  const finderPath = finder?.getAttribute('href');
  const size = Number(root.dataset.squadExplorer);
  const people = new Map([...root.querySelectorAll('[data-squad-person]')].map(el =>
    [el.dataset.squadPerson, { el, names: normalizeName(el.dataset.names) }]));
  const index = get('[data-squad-rows]');
  const deferred = index && JSON.parse(index.textContent);
  const groups = [...root.querySelectorAll('[data-squad-tag]')].map((el, i) => {
    const tag = el.dataset.squadTag;
    const row = el.dataset.partyVariants
      ? { tag, variants: JSON.parse(el.dataset.partyVariants) } : deferred?.rows[i];
    const records = row ? row.variants : [...el.querySelectorAll('[data-squad-id]')].map(panel => ({
      id: panel.dataset.squadId, members: panel.dataset.members.split(' '), name: panel.dataset.title,
      ...JSON.parse(panel.dataset.squadFacets || '{}'),
      roles:[...panel.querySelectorAll('ol > li')].map(li => li.querySelector('small')?.textContent),
    }));
    return { el, tag, row, variants: records.map(record => ({
      ...record, tag, title: normalizeName([tag,record.name,record.original,...(record.aliases || []),
        ...record.structures,...record.methods].filter(Boolean).join('|')),
    })) };
  });

  const all = groups.flatMap(g => g.variants);
  const facets = window.ArchivePartyCollection.partyFilters(root, 'squad', all);
  const { seatDiff } = window.ArchivePartyCollection;
  const game = root.dataset.squadGame;
  const key = team => [...team.members].sort().join(',');
  const byRoster = new Map();
  if (game === 'hsr') for (const team of all) {
    const id = key(team);
    if (!byRoster.has(id)) byRoster.set(id, []);
    byRoster.get(id).push(team);
  }
  function sameMembers(article, team) {
    const peers = byRoster.get(key(team))?.filter(v => v.id !== team.id);
    if (!peers?.length) return;
    const panel = document.createElement('details');
    panel.className = 'same-members';
    const title = document.createElement('summary');
    title.textContent = '같은 멤버, 다른 운용';
    panel.append(title);
    for (const peer of peers) {
      const link = document.createElement('a');
      link.dataset.party = '';
      link.href = peer.guide;
      link.textContent = peer.name + ' →';
      panel.append(link);
    }
    article.append(panel);
  }
  function changes(group, variants, active, panel) {
    const sig = [active.id,...variants.map(v => v.id)].join('|');
    if (group.changes === sig) return;
    group.changes = sig;
    for (const el of group.el.querySelectorAll('[data-change-list]')) el.remove();
    const bySeat = new Map();
    for (const team of variants) {
      if (team === active) continue;
      const diff = seatDiff(active.members,team.members);
      const index = diff.left.length === 1 ? active.members.indexOf(diff.left[0]) : -1;
      if (!bySeat.has(index)) bySeat.set(index, []);
      bySeat.get(index).push({ team, ...diff });
    }
    const slots = panel.querySelectorAll('ol > li');
    let closePrevious;
    const name = id => people.get(id).el.textContent.trim();
    for (const [index, rows] of bySeat) {
      const slot = slots[index];
      const holder = document.createElement(slot ? 'button' : 'details');
      holder.className = slot ? 'team-replace' : 'team-linked';
      holder.dataset.changeList = '';
      const trigger = slot ? holder : document.createElement('summary');
      trigger.textContent = (slot ? '교체 ' : '함께 교체 ') + rows.length;
      trigger.setAttribute('aria-label', (slot ? name(active.members[index]) + ' ' : '') + trigger.textContent);
      const options = document.createElement('div');
      options.className = 'squad-choices';
      if (slot) {
        // The opener stays at its seat. Give the options the full card width,
        // even when a four-person roster is only 260px wide.
        holder.type = 'button';
        holder.setAttribute('aria-expanded','false');
        options.id = panel.id + '-changes-' + index;
        options.hidden = true;
        options.dataset.changeList = '';
        options.setAttribute('role','group');
        options.setAttribute('aria-label', name(active.members[index]) + ' 교체');
        holder.setAttribute('aria-controls', options.id);
        slot.append(holder);
        slot.closest('ol').after(options);
      } else {
        holder.append(trigger, options);
        panel.append(holder);
      }
      const fill = () => {
        if (options.childElementCount) return;
        for (const {team,joined,moved} of rows) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.squadChoice = team.id;
          const ids = joined.length ? joined : team.members;
          for (const id of ids) {
            const image = people.get(id).el.querySelector('img').cloneNode(false);
            image.width = image.height = 28;
            button.append(image);
          }
          const change = joined.length ? joined.map(name).join(' · ') : team.name;
          button.append(change);
          const movement = moved.map(m => name(m.id) + ' ' + m.from + '→' + m.to).join(' · ');
          const reason = team.note?.split(' · ').filter(part => !joined.some(id => name(id) === part) &&
            part.replaceAll('·', ' · ') !== change).join(' · ');
          const detail = [movement,reason || (joined.length === 1 && team.roles?.[team.members.indexOf(joined[0])])].filter(Boolean);
          if (detail.length) {
            const small = document.createElement('small');
            small.textContent = detail.join(' · ');
            button.append(small);
          }
          button.addEventListener('click', () => {
            group.choice = team.id;
            update();
            const next = group.el.querySelector('article:not([hidden])');
            const focus = [...next.querySelectorAll('[data-squad-link]')].find(el => el.dataset.squadLink === joined[0]);
            (focus || next.querySelector('a')).focus({preventScroll:true});
            next.scrollIntoView({block:'nearest'});
          });
          options.append(button);
        }
      };
      const collapse = () => {
        if (!slot) holder.open = false;
        else {
          holder.setAttribute('aria-expanded','false');
          options.hidden = true;
        }
      };
      holder.addEventListener(slot ? 'click' : 'toggle', () => {
        if (slot && !options.hidden) return collapse();
        if (!slot && !holder.open) return;
        if (closePrevious !== collapse) closePrevious?.();
        closePrevious = collapse;
        fill();
        if (slot) {
          holder.setAttribute('aria-expanded','true');
          options.hidden = false;
          options.querySelector('button').focus({preventScroll:true});
          options.scrollIntoView({block:'nearest'});
        }
      });
      (slot ? options : holder).addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          collapse();
          trigger.focus();
        }
      });
    }
  }

  // The active row is a fully registered lineup. A dealer switch selects its
  // own defaults. Never carry incompatible swaps over to a different dealer.
  function renderGuide(group, variants, active) {
    const { el } = group;
    const signature = [active.id, ...variants.map(v => v.id)].join(',');
    if (group.signature !== signature) {
      group.signature = signature;
      const profiles = deferred.people;
      const dealers = new Map();
      for (const v of variants) if (!dealers.has(v.lead)) dealers.set(v.lead, v);
      const sameLead = variants.filter(v => v.lead === active.lead);
      el.innerHTML = squadRows({ tag:group.tag, variants:[active] }, profiles, deferred.section);
      const article = el.querySelector('article');
      sameMembers(article,active);
      if (dealers.size > 1) {
        const row = document.createElement('div');
        row.className = 'squad-choices squad-leads';
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', '메인 딜러 선택');
        for (const [id, next] of dealers) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.squadDealer = id;
          button.setAttribute('aria-pressed', String(id === active.lead));
          const img = document.createElement('img');
          img.alt = '';
          img.loading = 'lazy';
          img.srcset = globalThis.ArchivePreview?.(profiles[id].portrait) || '';
          img.src = profiles[id].portrait;
          img.width = img.height = 28;
          button.append(img, profiles[id].name);
          button.addEventListener('click', () => {
            if (id === active.lead) return;
            group.choice = next.id;
            update();
            el.querySelector('[data-squad-dealer][aria-pressed=true]')?.focus({ preventScroll:true });
          });
          row.append(button);
        }
        article.before(row);
      }
      if (sameLead.length > 1) {
        const label = document.createElement('label');
        label.className = 'squad-guide-options';
        const selector = document.createElement('select');
        for (const v of sameLead) selector.add(new Option(v.label || '기본 편성', v.id));
        selector.value = active.id;
        selector.addEventListener('change', () => {
          group.choice = selector.value;
          update();
          el.querySelector('select')?.focus({ preventScroll:true });
        });
        label.append('교체', selector);
        article.querySelector('.squad-guide').before(label);
      } else if (active.label) {
        const note = document.createElement('small');
        note.dataset.partyMatch = '';
        note.textContent = active.label;
        article.querySelector('.squad-guide').before(note);
      }
    }
    for (const a of el.querySelectorAll('[data-squad-link]')) {
      a.classList.toggle('squad-fixed', selected.has(a.dataset.squadLink));
    }
  }

  function mount(group) {
    if (group.mounted) return;
    if (group.row) group.el.innerHTML = squadRows(group.row, deferred.people, deferred.section);
    const panels = group.el.querySelectorAll('[data-squad-id]');
    group.variants.forEach((variant, i) => { variant.panel = panels[i]; });
    group.mounted = true;
  }
  const step = 8;
  const selected = new Set();
  let expanded = false, limit = step;

  function render() {
    const query = search.value.trim().split(/\s+/).filter(Boolean).map(normalizeName);
    const possible = new Set(), results = [];
    let shown = 0, found = 0;
    for (const group of groups) {
      const eligible = matchingSquads(group.variants,selected,query,people,matches);
      results.push(...eligible);
      const variants = eligible.filter(facets.test);
      const included = variants.length > 0;
      if (included) {
        found += variants.length;
        for (const v of variants) v.members.forEach(id => possible.add(id));
      }
      group.el.hidden = !included || shown++ >= limit;
      if (group.el.hidden) continue;
      const active = variants.find(v => v.id === group.choice) || variants[0];
      if (active.guide) {
        renderGuide(group, variants, active);
        continue;
      }
      mount(group);
      for (const v of group.variants) {
        v.panel.hidden = v !== active;
      }
      changes(group, variants, active, active.panel);
      if (active) {
        for (const a of active.panel.querySelectorAll('[data-squad-link]')) {
          a.classList.toggle('squad-fixed', selected.has(a.dataset.squadLink));
        }
      }
    }
    // renderCatalog makes the panel visible just after render() returns.
    if (game === 'zzz') queueMicrotask(() => document.dispatchEvent(new CustomEvent('zzz:squad-list-change')));
    const relevant = facets.refresh(results);
    for (const b of tags) {
      const key = b.dataset.squadType;
      b.setAttribute('aria-pressed', String(facets.isOn(key)));
      b.hidden = !facets.isOn(key) && !relevant.has(key);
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
    clear.hidden = !facets.active() && !selected.size && !query.length && !expanded && limit === step && !groups.some(g => g.choice);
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
    facets.toggle(b.dataset.squadType);
    resetWindow();
  });
  for (const field of Object.values(facets.fields)) field.addEventListener('change', resetWindow);
  search.addEventListener('input', resetWindow);
  clear.addEventListener('click', () => {
    search.value = '';
    facets.clear();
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
      facets.write(query);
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
      const legacy = tags.find(b => b.dataset.hsrCategory && b.dataset.hsrCategory === params.get('category'));
      facets.read(params,legacy?.dataset.squadType);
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
      facets.write(params);
      linkFinder(params);
      if (expanded) params.set('picker', '1');
      if (limit > step) params.set('show', limit);
      const choices = groups.map(g => g.choice).filter(Boolean);
      if (choices.length) params.set('squad', choices.join(','));
    },
    render,
  };
}
