(() => {
  'use strict';

  function matchingTeams(room, people, agents, boos, { owned, weak }) {
    const weaknesses = room.affinity?.weaknesses || [];
    return room.teams.filter(team => {
      if (owned && (!team.members.every(id => agents?.has(id)) ||
          !team.bangboos.some(boo => !boos?.size || boos.has(boo.id)))) return false;
      return !weak || team.members.some(id => weaknesses.includes(people[id]?.element));
    });
  }

  function differentAffinity(actual, fixed) {
    return ['weaknesses', 'resistances'].some(key => {
      const here = actual?.[key] ?? null, usual = fixed?.[key] ?? null;
      return here !== usual && (!here || !usual || here.length !== usual.length ||
        here.some(element => !usual.includes(element)));
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { matchingTeams, differentAffinity };
    return;
  }

  const appearance = '[data-zzz-appearance]';
  const dated = element => {
    const [start, end] = element.dataset.zzzAppearance.split(' ').map(Number);
    return { element, start, end };
  };
  const markers = [...document.querySelectorAll(appearance + ':not([data-zzz-current-card])')].map(dated);
  const roomLinks = [...document.querySelectorAll('[data-zzz-room-from]')];
  const search = document.querySelector('[data-zzz-boss-search]');
  const tools = document.querySelector('[data-zzz-boss-tools]');
  const toggle = document.querySelector('[data-zzz-boss-active]');
  const toggleLabel = document.querySelector('[data-zzz-boss-toggle-label]');
  const count = document.querySelector('[data-zzz-boss-count]');
  const empty = document.querySelector('[data-zzz-boss-empty]');
  const current = document.querySelector('[data-zzz-current-section]');
  const strip = document.querySelector('[data-zzz-current-strip]');
  const missing = document.querySelector('[data-zzz-missing-modes]');
  const appearances = document.querySelector('[data-zzz-appearances-count]');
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
    let matches = 0;
    const modes = new Set();
    for (const { slot, candidates } of slots) {
      // Candidates are rendered newest first. A newer overlapping rotation
      // wins the slot even when the search matches only an older candidate.
      const active = candidates.find(item => activeAt(item, now));
      if (active) {
        activeBosses.add(active.id);
        modes.add(slot.dataset?.zzzCurrentSlot?.split('-')[0]);
      }
      const match = active && matchesQuery(active);
      for (const item of candidates) item.card.hidden = !(match && item === active);
      if (match) { shown.add(active.id); matches++; }
      slot.hidden = !match;
    }
    current.hidden = !shown.size;
    if (strip) strip.dataset.rooms = String(matches);
    if (appearances) appearances.textContent = matches > shown.size ? shown.size + '종 · ' + matches + '회 출전' : '';
    if (missing) {
      const names = [['shiyu','시유'],['trial','강습'],['despair','절망']]
        .filter(([key]) => !modes.has(key)).map(([,name]) => name);
      missing.hidden = Boolean(query || !names.length);
      missing.textContent = names.join('·') + ' 자료 미등록';
    }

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
    empty.hidden = shown.size > 0 || Boolean(missing && !missing.hidden && !activeBosses.size);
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
    for (const link of roomLinks) {
      const start = Number(link.dataset.zzzRoomFrom);
      link.hidden = start > now;
      if (link.hidden) next = Math.min(next, start);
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

  function addRoomFilters(planner) {
    const { rotations, people } = JSON.parse(planner.querySelector('[data-zzz-room-data]').textContent);
    const elements = JSON.parse(document.querySelector('[data-zzz-room-elements]')?.textContent || '{}');
    const filters = new Map();
    function make(tag, label) {
      const el = document.createElement(tag);
      if (label) el.textContent = label;
      return el;
    }
    function traits(title, values) {
      const line = make('div');
      line.className = 'zzz-room-traits';
      line.append(make('strong', title));
      for (const [key, label] of [['weaknesses','약점'],['resistances','저항']]) {
        const names = values?.[key];
        const group = make('span', label + ' ');
        if (!names?.length) group.append(names ? '없음' : '미확인');
        else for (const name of names) {
          const badge = make('span');
          if (elements[name]) {
            const icon = make('img');
            icon.alt = '';
            icon.src = elements[name];
            icon.width = icon.height = 18;
            badge.append(icon);
          }
          badge.append(name);
          group.append(badge);
        }
        line.append(group);
      }
      return line;
    }
    function controls(tile, room, agents, boos) {
      if (!room || tile.querySelector('.zzz-room-traits')) return;
      const info = make('div');
      info.className = 'zzz-room-affinity';
      info.append(traits('이 방', room.affinity));
      if (differentAffinity(room.affinity, room.fixed)) info.append(traits('고정', room.fixed));
      tile.querySelector('.zzz-room-planner__title').after(info);
      const select = tile.querySelector('select');
      if (!select || !room.teams.length) return;
      const prefs = filters.get(room.id) || {
        owned:Boolean(agents?.size && atlasParams.get('owned')!=='0' && atlasParams.get('battle')===room.id), weak:false,
      };
      const only = planner.querySelector('[data-only-owned]')?.checked;
      filters.set(room.id, prefs);
      const choices = make('div');
      choices.className = 'zzz-room-filter';
      choices.setAttribute('role','group');
      choices.setAttribute('aria-label',room.label + ' 직접 선택 조건');
      const count = make('small');
      count.setAttribute('role','status');
      const options = [...select.options];
      const pinned = select.value;
      const pin = tile.querySelector('.zzz-room-planner__controls button');
      const canPin = pin && !pin.disabled;
      function update() {
        const valid = matchingTeams(room, people, agents, boos, { ...prefs, owned:only || prefs.owned });
        const ids = new Set(valid.map(team => team.id));
        // Filter the manual choices, never silently change a lock or rebuild a team.
        select.replaceChildren(...options.filter(opt => !opt.value || opt.value === pinned || ids.has(opt.value)));
        select.value = pinned;
        select.disabled = !valid.length && !pinned;
        const outside = tile.dataset.zzzPlannerTeam && !ids.has(tile.dataset.zzzPlannerTeam);
        if (pin && !pinned) pin.disabled = !canPin || Boolean(outside);
        const status = ['직접 선택 ' + valid.length + '팀'];
        if (pinned && !ids.has(pinned)) status.push('고정 팀은 조건 밖');
        else if (outside) status.push('자동 팀은 조건 밖');
        if ((only || prefs.owned) && boos?.size) status.push('보유 방부 포함');
        count.textContent = status.join(' · ');
      }
      function filterButton(key, label) {
        const control = make('button', label);
        control.type = 'button';
        control.dataset.zzzFilter = key;
        control.setAttribute('aria-pressed', String(prefs[key]));
        control.addEventListener('click', () => {
          prefs[key] = !prefs[key];
          const eligible = matchingTeams(room, people, agents, boos, { weak:prefs.weak }).map(t=>t.id);
          planner.dispatchEvent(new CustomEvent('zzz:room-filter',{detail:{id:room.id,...prefs,eligible}}));
          const next = [...planner.querySelectorAll('[data-zzz-encounter-id]')].find(el=>el.dataset.zzzEncounterId===room.id);
          next?.querySelector('[data-zzz-filter="'+key+'"]')?.focus({preventScroll:true});
        });
        choices.append(control);
      }
      if (agents?.size || prefs.owned) {
        if (!only) filterButton('owned', '보유 3인');
      }
      else {
        const target = planner.querySelector('.zzz-preference a');
        if (target) {
          const register = make('a','보유 등록 →');
          register.href = target.href;
          choices.append(register);
        }
      }
      if (room.affinity?.weaknesses?.length) filterButton('weak', '약점 속성 포함');
      choices.append(count);
      info.after(choices);
      update();
    }
    planner.addEventListener('zzz:room-change', event => {
      const active = rotations.find(row => row.id === planner.dataset.zzzRoundId);
      if (!active) return;
      const rooms = [...active.rooms, active.despair].filter(Boolean);
      for (const tile of planner.querySelectorAll('[data-zzz-encounter-id]')) {
        const room = rooms.find(row => row.id === tile.dataset.zzzEncounterId);
        controls(tile, room, event.detail?.agents, event.detail?.boos);
      }
    });
    planner.addEventListener('zzz:room-anchor', () => {
      const params = new URLSearchParams(location.search);
      if (params.get('round') !== planner.dataset.zzzRoundId) return;
      const tile = [...planner.querySelectorAll('[data-zzz-encounter-id]')]
        .find(row => row.dataset.zzzEncounterId === params.get('battle'));
      if (!tile) return;
      const heading = tile.querySelector('h3,h4');
      heading.tabIndex = -1;
      heading.focus({preventScroll:true});
      tile.scrollIntoView({block:'start'});
    });
  }

  const planner = document.querySelector('[data-zzz-room-planner]');
  if (planner) addRoomFilters(planner);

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
