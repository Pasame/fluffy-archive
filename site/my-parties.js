(() => {
  'use strict';
  const root = document.querySelector('[data-party-finder]');
  if (!root || !window.ArchivePartyCollection) return;
  const { watch, matchTeams, lastSlot, normalizeName, matchesQueryText, groupedMatches,
    trialParams, finderParams, followMember, materialPicker } = window.ArchivePartyCollection;
  const game = root.dataset.partyFinder;
  const get = key => root.querySelector('[data-' + key + ']');
  const teams = JSON.parse(get('party-index').textContent);
  const people = new Map([...root.querySelectorAll('[data-own-id]')].map(button => [button.dataset.ownId, {
    button, name: button.textContent.trim(), path: button.querySelector('img').getAttribute('src'),
    text: normalizeName(button.dataset.search), detail: button.dataset.detail, low: button.hasAttribute('data-low'),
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
  const strategy = get('find-strategy');
  const role = get('find-role');
  const strategies = [...strategy.options];
  const roleMap = new Map(strategies.slice(1).map(el => [el.value, el.dataset.roles?.split(' ')]));
  const inRole = tag => !role?.value || roleMap.get(tag)?.includes(role.value);
  const addMember = get('add-member');
  const extras = get('extra-members');
  const transfer = get('pin-transfer');
  const unpin = get('clear-member');
  const list = get('found-list');
  const more = get('more-teams');
  const notify = get('owned-note');
  const summary = get('found-summary');
  const filters = [...root.querySelectorAll('[data-party-state]')];
  const pageSize = 12;
  const saved = history.state?.partyFinder || {};
  const owned = watch(game, () => {
    inverse = null;
    update();
    remember();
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
  const modes = [...root.querySelectorAll('[data-finder-mode]')];
  const fixes = [...root.querySelectorAll('[data-pin-member]')];
  const trials = [...root.querySelectorAll('[data-trial-pick]')];
  const config = new URLSearchParams(location.search);
  const linked = [...new Set([config.get('member'), ...(config.get('with') || '').split(',')])]
    .filter(id => people.has(id)).slice(0,teams[0].members.length);
  const [member, ...additional] = linked;
  const tag = config.get('strategy');
  if (role && [...role.options].some(o => o.value === config.get('role'))) role.value = config.get('role');
  if (tag && inRole(tag) && teams.some(team => team.tag === tag)) strategy.value = tag;
  let pane = modes.some(b => b.dataset.finderMode === saved.pane) ? saved.pane : 'basic';
  if (config.get('compare') === '1') pane = 'compare';
  else if (config.get('mode') === 'slot') pane = 'slot';
  const pins = Array.isArray(saved.pins) ? saved.pins.slice(0, fixes.length) : [];
  let manualFirst = saved.manualFirst ?? Boolean(pins[0] && pins[0] !== member);
  const picks = Array.isArray(saved.picks) ? saved.picks.slice(0, 2) : [];
  let candidate = saved.candidate;
  let trial = saved.trial;
  if (people.has(config.get('try'))) {
    const slot = config.get('slot') === '1' ? 1 : 0;
    trial = picks[slot] = config.get('try');
    if (people.has(config.get('other')) && config.get('other') !== trial) picks[1-slot] = config.get('other');
    pane = 'compare';
  }
  const collator = new Intl.Collator('ko', { numeric: true });
  for (const [id, person] of [...people].sort((a, b) => collator.compare(a[1].name, b[1].name))) {
    withMember.add(new Option(person.name, id));
  }
  if (people.has(member)) withMember.value = member;
  if (!saved.pane && pane === 'slot') followMember(pins, withMember.value, manualFirst);
  if (!search.value && typeof saved.search === 'string') search.value = saved.search.slice(0, search.maxLength);
  if (typeof saved.open === 'boolean') picker.open = saved.open;
  else if (matchMedia('(max-width: 760px)').matches && (pane !== 'basic' || choices.some(id => owned.has(id)))) picker.open = false;

  function remember() {
    const state = { mode, limit, heldOnly, search: search.value, open: picker.open, pane, pins, manualFirst, picks, candidate, trial };
    const url = new URL(location.href);
    const params = finderParams(url.searchParams, pane, picks, trial);
    for (const [key, value] of [['member',withMember.value],['with',additional.filter(Boolean).join(',')],['role',role?.value],['strategy',strategy.value]]) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    try { history.replaceState({ ...history.state, partyFinder: state }, '', url); } catch { /* local file */ }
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
    notify.textContent = owned.saved ? '이 기기' : '화면에만 유지';
    notify.title = owned.saved ? '이 기기에만 저장됩니다.' : '기기 저장을 사용할 수 없습니다.';
    get('owned-count').textContent = total + ' / ' + people.size;
  }

  function portrait(id, team) {
    const { name, path, detail } = people.get(id);
    const img = document.createElement('img');
    img.src = path;
    img.alt = '';
    img.width = img.height = 48;
    img.loading = 'lazy';
    const person = document.createElement(team ? 'a' : 'span');
    if (team) {
      const formation = team.href.match(/\?formation=[^#]+/);
      person.href = detail + (formation?.[0] || '');
      person.dataset.foundMember = id;
    }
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

  function foundTeam({ team, missing }) {
    const card = document.createElement('article');
    card.className = 'found-team';
    const head = document.createElement('a');
    head.href = root.dataset.base + team.href;
    head.setAttribute('data-found-link', '');
    head.className = 'found-top';
    const title = document.createElement('strong');
    title.textContent = team.name;
    const status = document.createElement('span');
    status.textContent = !total ? '공략 →' : missing.length ? missing.length + '명 부족 →' : '✓ 바로 편성 →';
    if (!missing.length) status.className = 'found-ready';
    else if (total) status.className = 'is-missing';
    head.append(title, status);
    const row = document.createElement('div');
    row.className = 'found-members';
    row.append(...team.members.map(id => portrait(id, team)));
    card.append(head, row);
    if (team.condition) {
      const note = document.createElement('small');
      note.textContent = team.condition;
      card.append(note);
    }
    const tools = document.createElement('div');
    materialPicker(tools, game, team.members, id => people.get(id), root.dataset.base);
    card.append(tools);
    return card;
  }

  function drawRows(start = 0) {
    const buffer = document.createDocumentFragment();
    const groups = pane === 'basic' ? groupedMatches(matches) : matches.map(match => [match]);
    const grouped = pane === 'basic' && game !== 'hsr';
    if (!start && grouped && matches.length) {
      summary.textContent = groups.length + '묶음 · ' + matches.length + '편성' +
        (!total ? ' · 보유 캐릭터를 선택하세요.' : active === 'all' ? ' · 보유 멤버순' : '');
    }
    for (const [first,...others] of groups.slice(start, limit)) {
      const card = foundTeam(first);
      if (others.length) {
        const moreRows = document.createElement('details');
        moreRows.className = 'found-variants';
        const label = document.createElement('summary');
        label.textContent = first.team.tag + ' · 다른 편성 ' + others.length + '개';
        moreRows.append(label, ...others.map(foundTeam));
        card.append(moreRows);
      }
      buffer.append(card);
    }
    if (!start) list.replaceChildren(buffer);
    else list.append(buffer);
    more.hidden = groups.length <= limit;
    more.textContent = '더 보기 · ' + Math.min(limit, groups.length) + ' / ' + groups.length + (grouped ? '묶음' : '');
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
    transfer.hidden = !manualFirst || pins[0] === withMember.value || !withMember.value ||
      !teams.some(team => team.members.includes(withMember.value));
    if (!transfer.hidden) transfer.textContent = '고정 1 → ' + people.get(withMember.value).name;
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
    const { matches: all, counts, combinations } = matchTeams(teams, owned);
    const pool = ordered.filter(id => !owned.has(id));
    const count = id => combinations.get(id)?.size || 0;
    const best = pool.slice().sort((a,b) => count(b) - count(a));
    for (let i = 0; i < trials.length; i++) {
      const other = picks[1-i];
      if (!pool.includes(picks[i]) || other === picks[i]) picks[i] = best.find(id => id !== other);
    }
    trials.forEach((select,i) => fillSelect(select, pool.filter(id => id !== picks[1-i]), picks[i], picks[i] ? '' : '후보 없음'));
    const ids = picks.filter(Boolean);
    if (!ids.includes(trial)) trial = ids[0];
    candidateButtons(get('trial-list'), ids, trial, id => '+' + count(id) + '조합' +
      (counts.get(id) > count(id) ? ' · ' + counts.get(id) + '운용' : ''));
    const draw = get('trial-draw');
    draw.href = root.dataset.base + 'tools/gacha/index.html?' + new URLSearchParams({ game, ...trialParams(picks, trial) });
    draw.textContent = (trial ? people.get(trial).name + ' ' : '') + '뽑기 계산 →';
    matches = all.near.filter(row => row.missing[0] === trial);
    summary.textContent = !total ? '보유 캐릭터를 먼저 선택하세요.' : !ids.length ? '모든 캐릭터를 보유 중입니다.'
      : people.get(trial).name + ' 영입 · ' + (matches.length
        ? '새 조합 ' + count(trial) + ' · 운용 ' + matches.length : '추가 편성 없음');
  }

  function memberFilters() {
    if (role) {
      const selected = strategy.value;
      strategy.replaceChildren(...strategies.filter(o => !o.value || inRole(o.value)));
      strategy.value = inRole(selected) ? selected : '';
    }
    addMember.hidden = !withMember.value || additional.includes('') || additional.length >= teams[0].members.length - 1;
    unpin.hidden = !withMember.value;
    for (const option of withMember.options) option.disabled = !!option.value && additional.includes(option.value);
    extras.replaceChildren(...additional.map((id, i) => {
      const row = document.createElement('div');
      row.className = 'finder-result-tools';
      const label = document.createElement('label');
      const select = document.createElement('select');
      select.dataset.extraMember = i;
      fillSelect(select, ordered.filter(key => key === id || key !== withMember.value && !additional.includes(key)), id, '지정 안 함');
      select.addEventListener('change', () => {
        if (select.value) additional[i] = select.value;
        else additional.splice(i, 1);
        setMember();
        (extras.querySelector('[data-extra-member="' + i + '"]') || withMember).focus({preventScroll:true});
      });
      label.append('필수 ' + (i + 2),select);
      row.append(label);
      return row;
    }));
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
    memberFilters();
    const pool = teams.filter(team => inRole(team.tag) && (!strategy.value || team.tag === strategy.value) &&
      additional.every(id => !id || team.members.includes(id)));
    const result = matchTeams(pool, owned, withMember.value);
    const groups = result.matches;
    active = mode || (groups.ready.length ? 'ready' : groups.near.length ? 'near' : 'all');
    matches = groups[active];
    for (const button of filters) {
      const key = button.dataset.partyState;
      button.setAttribute('aria-pressed', String(key === active));
      button.querySelector('span').textContent = groups[key].length;
    }
    const required = people.get(withMember.value)?.name;
    if (!matches.length) summary.textContent = active === 'near'
      ? '한 명만 부족한 추천 편성이 없습니다.' : '조건에 맞는 편성이 없습니다. 다른 편성을 확인해 보세요.';
    else if (!total) summary.textContent = '보유한 캐릭터의 얼굴을 선택하세요.';
    else if (active === 'near') {
      const [id, count] = [...result.counts].sort((a, b) => b[1] - a[1])[0];
      summary.textContent = count > 1 ? people.get(id).name + ' 영입 · 새 조합 ' + result.combinations.get(id).size + ' · 운용 ' + count
        : '미보유 캐릭터를 확인하세요.';
    } else summary.textContent = (required ? required + ' 포함 · ' : '') + (active === 'ready'
      ? '바로 편성 ' + matches.length + '개' : '보유 멤버가 많은 순');
    drawRows();
  }

  function setMember() {
    if (!withMember.value) additional.length = 0;
    if (followMember(pins, withMember.value, manualFirst)) candidate = '';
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
    if (pane === 'slot' && followMember(pins, withMember.value, manualFirst)) candidate = '';
    redraw();
  }));
  transfer.addEventListener('click', () => {
    manualFirst = false;
    followMember(pins, withMember.value, manualFirst);
    candidate = '';
    redraw();
    fixes[0].focus({preventScroll:true});
  });
  fixes.forEach((select, i) => select.addEventListener('change', () => {
    pins[i] = select.value;
    if (!i) manualFirst = Boolean(select.value);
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
  for (const select of [role, strategy]) select?.addEventListener('change', () => {
    mode = '';
    redraw();
  });
  addMember.addEventListener('click', () => {
    if (!withMember.value || additional.length >= teams[0].members.length - 1 || additional.includes('')) return;
    additional.push('');
    memberFilters();
    extras.querySelector('[data-extra-member="' + (additional.length-1) + '"]').focus();
  });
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
    list.children[start]?.querySelector('[data-found-link]')?.focus();
    remember();
  });
  picker.addEventListener('toggle', remember);
  root.addEventListener('click', event => {
    if (event.target.closest('a[href]')) remember();
  });
  update();
})();
