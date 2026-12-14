(() => {
  'use strict';
  const root = document.querySelector('[data-party-finder]');
  if (!root || !window.ArchivePartyCollection) return;
  const { watch, matchTeams, lastSlot, normalizeName, matchesQueryText } = window.ArchivePartyCollection;
  const get = key => root.querySelector('[data-' + key + ']');
  const teams = JSON.parse(get('party-index').textContent);
  const people = new Map([...root.querySelectorAll('[data-own-id]')].map(button => [button.dataset.ownId, {
    button, name: button.textContent.trim(), path: button.querySelector('img').getAttribute('src'),
    text: normalizeName(button.dataset.search), low: button.hasAttribute('data-low'),
  }]));
  const choices = [...people.keys()];
  const picker = get('owned-picker');
  const grid = root.querySelector('.finder-grid');
  const search = get('owned-search');
  const only = get('owned-only');
  const low = get('owned-low');
  const undo = get('owned-undo');
  const clear = get('owned-reset');
  const withMember = get('find-with');
  const unpin = get('clear-member');
  const list = get('found-list');
  const more = get('more-teams');
  const notify = get('owned-note');
  const summary = get('found-summary');
  const filters = [...root.querySelectorAll('[data-party-state]')];
  const pageSize = 12;
  const saved = history.state?.partyFinder || {};
  const owned = watch(root.dataset.partyFinder, () => {
    inverse = null;
    update();
  });
  let inverse = null;
  let heldOnly = saved.heldOnly === true;
  let mode = filters.some(btn => btn.dataset.partyState === saved.mode) ? saved.mode : '';
  let limit = Number.isSafeInteger(saved.limit) ? Math.min(teams.length, Math.max(pageSize, saved.limit)) : pageSize;
  let matches = [];
  let shown = [];
  let cursor;
  let active = '';
  let total = 0;
  const member = new URLSearchParams(location.search).get('member');
  const modes = [...root.querySelectorAll('[data-finder-mode]')];
  const fixes = [...root.querySelectorAll('[data-pin-member]')];
  const trials = [...root.querySelectorAll('[data-trial-pick]')];
  const config = new URLSearchParams(location.search);
  let pane = modes.some(b => b.dataset.finderMode === saved.pane) ? saved.pane : 'basic';
  if (config.get('compare') === '1') pane = 'compare';
  const pins = Array.isArray(saved.pins) ? saved.pins.slice(0, fixes.length) : [];
  const picks = Array.isArray(saved.picks) ? saved.picks.slice(0, 2) : [];
  let candidate = saved.candidate;
  let trial = saved.trial;
  if (!saved.pane && config.has('try') && people.has(config.get('try'))) {
    picks[0] = config.get('try');
    pane = 'compare';
  }
  const collator = new Intl.Collator('ko', { numeric: true });
  for (const [id, person] of [...people].sort((a, b) => collator.compare(a[1].name, b[1].name))) {
    withMember.add(new Option(person.name, id));
  }
  if (people.has(member)) withMember.value = member;
  if (!search.value && typeof saved.search === 'string') search.value = saved.search.slice(0, search.maxLength);
  if (typeof saved.open === 'boolean') picker.open = saved.open;
  else if (matchMedia('(max-width: 760px)').matches && (pane !== 'basic' || choices.some(id => owned.has(id)))) picker.open = false;

  function remember() {
    const state = { mode, limit, heldOnly, search: search.value, open: picker.open, pane, pins, picks, candidate, trial };
    try { history.replaceState({ ...history.state, partyFinder: state }, ''); } catch { /* local file */ }
  }

  function pickCursor(button) {
    if (cursor) cursor.tabIndex = -1;
    cursor = button;
    if (cursor) cursor.tabIndex = 0;
  }

  function updateChoices() {
    const term = normalizeName(search.value);
    shown = [];
    for (const [id, { button, text }] of people) {
      const on = owned.has(id);
      button.hidden = heldOnly && !on || !matchesQueryText(text, term);
      button.setAttribute('aria-pressed', String(on));
      button.tabIndex = -1;
      if (!button.hidden) shown.push(button);
    }
    pickCursor(shown.includes(cursor) ? cursor : shown[0]);
    const empty = get('owned-empty');
    empty.hidden = shown.length > 0;
    if (!shown.length) empty.textContent = heldOnly && total === 0 ? '보유 캐릭터를 선택해 주세요.' : '조건에 맞는 캐릭터가 없습니다.';
    only.setAttribute('aria-pressed', String(heldOnly));
    only.disabled = !total;
    if (low) low.disabled = !choices.some(id => people.get(id).low && !owned.has(id));
    clear.disabled = !total;
    undo.hidden = !inverse;
    notify.textContent = owned.saved ? '자동 저장' : '화면에만 유지';
    notify.title = owned.saved ? '이 기기에만 저장됩니다.' : '기기 저장을 사용할 수 없습니다.';
    get('owned-count').textContent = total + ' / ' + people.size;
  }

  function portrait(id) {
    const { name, path } = people.get(id);
    const img = document.createElement('img');
    img.src = path;
    img.alt = '';
    img.width = img.height = 48;
    img.loading = 'lazy';
    const person = document.createElement('span');
    const title = document.createElement('span');
    title.textContent = name;
    person.append(img, title);
    if (owned.has(id)) person.className = 'is-owned';
    else if (total) {
      person.className = 'is-missing';
      const mark = document.createElement('small');
      mark.textContent = '미보유';
      person.append(mark);
    }
    return person;
  }

  function drawRows(start = 0) {
    const buffer = document.createDocumentFragment();
    for (const { team, missing } of matches.slice(start, limit)) {
      const link = document.createElement('a');
      link.className = 'found-team';
      link.href = root.dataset.base + team.href;
      link.setAttribute('data-found-link', '');
      const head = document.createElement('div');
      head.className = 'found-top';
      const title = document.createElement('strong');
      title.textContent = team.name;
      const status = document.createElement('span');
      status.textContent = !total ? '공략 →' : missing.length ? missing.length + '명 부족' : '✓ 바로 편성';
      if (!missing.length) status.className = 'found-ready';
      head.append(title, status);
      const row = document.createElement('div');
      row.className = 'found-members';
      row.append(...team.members.map(portrait));
      link.append(head, row);
      if (team.condition) {
        const note = document.createElement('small');
        note.textContent = team.condition;
        link.append(note);
      }
      buffer.append(link);
    }
    if (!start) list.replaceChildren(buffer);
    else list.append(buffer);
    more.hidden = matches.length <= limit;
    more.textContent = '더 보기 · ' + Math.min(limit, matches.length) + ' / ' + matches.length;
  }

  const ordered = choices.slice().sort((a,b) => collator.compare(people.get(a).name, people.get(b).name));
  function fillSelect(select, ids, value, empty) {
    select.replaceChildren(...(empty ? [new Option(empty, '')] : []),
      ...ids.map(id => new Option(people.get(id).name, id)));
    select.value = ids.includes(value) ? value : '';
    select.disabled = !ids.length;
  }
  function candidateButtons(holder, ids, selected, badge) {
    const focused = holder.contains(document.activeElement);
    const buttons = ids.map(id => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.candidate = id;
      b.setAttribute('aria-pressed', String(id === selected));
      const name = document.createElement('span');
      name.textContent = people.get(id).name;
      const mark = document.createElement('small');
      mark.textContent = badge(id);
      b.append(portrait(id).firstElementChild, name, mark);
      return b;
    });
    holder.replaceChildren(...buttons);
    if (focused) (buttons.find(b => b.dataset.candidate === selected) || modes.find(b => b.dataset.finderMode === pane)).focus({ preventScroll: true });
  }
  function renderSlot() {
    let available = teams;
    fixes.forEach((select, i) => {
      const options = new Set(available.flatMap(t => t.members));
      const ids = ordered.filter(id => options.has(id) && !pins.slice(0,i).includes(id));
      if (!ids.includes(pins[i]) || (i && !pins[i-1])) pins[i] = '';
      fillSelect(select, ids, pins[i], '선택');
      if (i && !pins[i-1]) select.disabled = true;
      if (pins[i]) available = available.filter(t => t.members.includes(pins[i]));
    });
    const candidates = lastSlot(available, pins);
    const ids = [...candidates.keys()].sort((a,b) => Number(owned.has(b)) - Number(owned.has(a)));
    if (!candidates.has(candidate)) candidate = ids[0];
    candidateButtons(get('slot-list'), ids, candidate, id => total ? (owned.has(id) ? '✓ 보유' : '미보유') : '');
    matches = (candidates.get(candidate) || []).map(team => ({ team, missing: team.members.filter(m => !owned.has(m)) }));
    summary.textContent = !candidate ? '함께 쓸 멤버 ' + fixes.length + '명을 선택하세요.'
      : '후보 ' + ids.length + '명 · ' + people.get(candidate).name + ' 포함 ' + matches.length + '개 편성';
  }
  function renderTrial() {
    // A virtual recruit never changes the collection, even on return from a guide.
    const { matches: all, counts } = matchTeams(teams, owned);
    const pool = ordered.filter(id => !owned.has(id));
    const best = pool.slice().sort((a,b) => (counts.get(b) || 0) - (counts.get(a) || 0));
    for (let i = 0; i < trials.length; i++) {
      const other = picks[1-i];
      if (!pool.includes(picks[i]) || other === picks[i]) picks[i] = best.find(id => id !== other);
    }
    trials.forEach((select,i) => fillSelect(select, pool.filter(id => id !== picks[1-i]), picks[i], picks[i] ? '' : '후보 없음'));
    const ids = picks.filter(Boolean);
    if (!ids.includes(trial)) trial = ids[0];
    candidateButtons(get('trial-list'), ids, trial, id => '+' + (counts.get(id) || 0) + '개');
    matches = all.near.filter(row => row.missing[0] === trial);
    summary.textContent = !total ? '보유 캐릭터를 먼저 선택하세요.' : !ids.length ? '모든 캐릭터를 보유 중입니다.'
      : people.get(trial).name + ' 영입 시 ' + all.ready.length + ' → ' + (all.ready.length + matches.length) +
        '개 · ' + (matches.length ? '추가되는 편성' : '추가 편성 없음');
  }

  function update() {
    total = choices.filter(id => owned.has(id)).length;
    if (!total) heldOnly = false;
    updateChoices();
    for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.finderMode === pane));
    for (const key of ['basic', 'slot', 'compare']) get(key + '-finder').hidden = pane !== key;
    if (pane !== 'basic') {
      if (pane === 'slot') renderSlot();
      else renderTrial();
      drawRows();
      return;
    }
    const result = matchTeams(teams, owned, withMember.value);
    const groups = result.matches;
    active = mode || (groups.ready.length ? 'ready' : groups.near.length ? 'near' : 'all');
    matches = groups[active];
    for (const button of filters) {
      const key = button.dataset.partyState;
      button.setAttribute('aria-pressed', String(key === active));
      button.querySelector('span').textContent = groups[key].length;
    }
    unpin.hidden = !withMember.value;
    const required = people.get(withMember.value)?.name;
    if (!total) summary.textContent = '보유한 캐릭터의 얼굴을 선택하세요.';
    else if (!matches.length) summary.textContent = active === 'near'
      ? '한 명만 부족한 추천 편성이 없습니다.' : '조건에 맞는 편성이 없습니다. 다른 편성을 확인해 보세요.';
    else if (active === 'near') {
      const [id, count] = [...result.counts].sort((a, b) => b[1] - a[1])[0];
      summary.textContent = count > 1 ? people.get(id).name + ' 보유 시 ' + count + '개 편성 추가'
        : '미보유 캐릭터를 확인하세요.';
    } else summary.textContent = (required ? required + ' 포함 · ' : '') + (active === 'ready'
      ? '바로 편성 ' + matches.length + '개' : '보유 멤버가 많은 순') + ' · 선택하면 공략으로 이동';
    drawRows();
  }

  function setMember() {
    const url = new URL(location.href);
    if (withMember.value) url.searchParams.set('member', withMember.value);
    else url.searchParams.delete('member');
    try { history.replaceState(history.state, '', url); } catch { /* local file */ }
    mode = '';
    limit = pageSize;
    update();
    remember();
  }

  function change(put, remove, reversible = true) {
    const edit = owned.change(put, remove);
    inverse = reversible ? edit : null;
    limit = pageSize;
    const focused = document.activeElement;
    const oldTop = focused.offsetTop;
    update();
    if (picker.contains(focused) && (!focused.getClientRects().length || focused.disabled)) {
      const next = shown.find(button => button.offsetTop >= oldTop) || shown.at(-1);
      const target = inverse && !focused.hasAttribute('data-own-id') ? undo : next || search;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    remember();
  }

  // One tab stop for the roster, with arrows following the visible columns.
  grid.addEventListener('focusin', event => {
    if (event.target.hasAttribute('data-own-id')) pickCursor(event.target);
  });
  grid.addEventListener('keydown', event => {
    const index = shown.indexOf(event.target);
    if (index < 0 || event.ctrlKey || event.altKey || event.metaKey) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowUp: index - columns,
      ArrowDown: index + columns, Home: 0, End: shown.length - 1 }[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    shown[Math.min(shown.length - 1, Math.max(0, next))].focus();
  });
  search.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && !event.isComposing && shown.length) {
      event.preventDefault();
      shown[0].focus();
    }
  });
  get('show-teams').addEventListener('click', () => {
    picker.open = false;
    const selected = pane === 'basic' ? filters.find(button => button.dataset.partyState === active) : modes.find(b => b.dataset.finderMode === pane);
    selected.focus({ preventScroll: true });
    (pane === 'basic' ? withMember : selected).scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-own-id]');
    if (!button) return;
    const id = button.dataset.ownId;
    if (owned.has(id)) change([], [id]);
    else change([id], []);
  });
  only.addEventListener('click', () => {
    heldOnly = !heldOnly;
    grid.scrollTop = 0;
    updateChoices();
    remember();
  });
  search.addEventListener('input', () => {
    grid.scrollTop = 0;
    updateChoices();
  });
  search.addEventListener('change', remember);
  low?.addEventListener('click', () => change(choices.filter(id => people.get(id).low), []));
  clear.addEventListener('click', () => change([], choices));
  undo.addEventListener('click', () => { if (inverse) change(inverse.put, inverse.remove, false); });
  function redraw() { limit = pageSize; update(); remember(); }
  modes.forEach(button => button.addEventListener('click', () => {
    pane = button.dataset.finderMode;
    if (pane !== 'basic' && picker.open && matchMedia('(max-width: 760px)').matches) {
      picker.open = false;
      button.scrollIntoView({ block:'nearest', behavior:'instant' });
    }
    if (pane === 'slot' && !pins[0] && withMember.value) pins[0] = withMember.value;
    redraw();
  }));
  fixes.forEach((select, i) => select.addEventListener('change', () => {
    pins[i] = select.value;
    pins.splice(i+1);
    candidate = '';
    redraw();
  }));
  trials.forEach((select, i) => select.addEventListener('change', () => {
    trial = picks[i] = select.value;
    redraw();
  }));
  for (const holder of [get('slot-list'), get('trial-list')]) holder.addEventListener('click', e => {
    const b = e.target.closest('button[data-candidate]');
    if (!b) return;
    if (pane === 'slot') candidate = b.dataset.candidate;
    else trial = b.dataset.candidate;
    redraw();
  });
  withMember.addEventListener('change', setMember);
  unpin.addEventListener('click', () => {
    withMember.value = '';
    setMember();
    withMember.focus();
  });
  for (const button of filters) button.addEventListener('click', () => {
    mode = button.dataset.partyState;
    limit = pageSize;
    update();
    remember();
  });
  more.addEventListener('click', () => {
    const start = limit;
    limit += pageSize;
    drawRows(start);
    list.children[start]?.focus();
    remember();
  });
  picker.addEventListener('toggle', remember);
  root.addEventListener('click', event => {
    if (event.target.closest('a[href]')) remember();
  });
  update();
})();
