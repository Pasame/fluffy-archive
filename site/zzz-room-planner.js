(() => {
  const modes = { shiyu: '시유 방어전', trial: '위험한 강습전' };
  const storageKey = 'zzz:three-room-planner:v1';
  const disclosureKey = 'zzzRoomPlannerOpen';

  function activeRotation(rotations, mode, now) {
    return rotations.filter(round => round.mode === mode && round.start <= now && now < round.end)
      .sort((a, b) => b.start - a.start || b.end - a.end || a.id.localeCompare(b.id))[0];
  }

  function pastRotation(rotations, mode, now, query) {
    const id = query.get('round');
    if (!id && query.get('past') !== '1') return;
    return rotations.filter(r => r.end <= now && (id ? r.id === id : r.mode === mode))
      .sort((a, b) => b.end - a.end || b.start - a.start)[0];
  }

  function buddyChoices(round, all, owned) {
    const candidates = new Map([...(round?.rooms || []), round?.despair].filter(Boolean).flatMap(room =>
      room.teams.flatMap(team => team.bangboos.map(b => [b.id, b]))));
    const count = [...candidates.keys()].filter(id => owned.has(id)).length;
    return { all, current: [...candidates.values()], count };
  }

  function nextBoundary(rotations, now) {
    return rotations.reduce((next, { start, end }) =>
      Math.min(next, start > now ? start : Infinity, end > now ? end : Infinity), Infinity);
  }

  function lockedTeams(round, pins = {}) {
    return round.rooms.map(room => room.teams.find(team => team.id === pins?.[room.number]) || null);
  }

  function duplicateAgents(teams) {
    const seen = new Set(), repeated = new Set();
    for (const team of teams.filter(Boolean)) for (const id of team.members) {
      if (seen.has(id)) repeated.add(id);
      seen.add(id);
    }
    return [...repeated];
  }

  function missingCount(ids, owned) {
    return owned ? ids.filter(id => !owned.has(id)).length : 0;
  }
  function pickBangboos(teams, boos) {
    let best = null;
    function visit(picked, ids, cost) {
      if (best && !best.missing && cost >= best.cost) return;
      if (picked.length === teams.length) {
        const missing = missingCount(picked.map(b => b.id), boos);
        if (!best || missing < best.missing || (missing === best.missing && cost < best.cost)) best = { rows: picked, cost, missing };
        return;
      }
      teams[picked.length].bangboos.forEach((item, order) => {
        if (!ids.has(item.id)) visit([...picked, item], new Set([...ids, item.id]), cost + order);
      });
    }
    visit([], new Set(), 0);
    return best;
  }

  // Always preserve authored trios and slots; there is no individual-seat assembly.
  function solveRotation(round, pins, { agents, boos } = {}) {
    const locked = lockedTeams(round, pins);
    const conflicts = duplicateAgents(locked);
    const missing = round.rooms.filter(room => !room.teams.length);
    const results = { picks: null, locked, conflicts, missing };
    if (round.rooms.length !== 3 || missing.length) return { ...results, failure: 'missing-rooms' };
    if (conflicts.length) return { ...results, failure: 'locked-agents' };

    const pools = round.rooms.map((room, index) => room.teams.map((team, order) => ({ team, order }))
      .filter(row => !locked[index] || locked[index] === row.team));
    let best, hasTeams = false, hasBangboos = false;
    const prefers = (score, current) => {
      for (let i = 0; i < score.length; i++) if (score[i] !== current[i]) return score[i] < current[i];
      return false;
    };
    function visit(picked, ids, replacements, order) {
      const missingAgents = missingCount([...ids], agents);
      if (best && missingAgents > best.score[0]) return;
      if (picked.length === 3) {
        hasTeams = true;
        if (picked.every(team => team.bangboos.length)) hasBangboos = true;
        const bangboos = pickBangboos(picked, boos);
        if (!bangboos) return;
        const score = [missingAgents, bangboos.missing, replacements, order, bangboos.cost];
        if (!best || prefers(score, best.score)) best = {
          score, picks: picked.map((team, i) => ({ team, bangboo: bangboos.rows[i] })),
        };
        return;
      }
      for (const row of pools[picked.length]) {
        const { team } = row;
        if (team.members.some(id => ids.has(id))) continue;
        visit([...picked, team], new Set([...ids, ...team.members]), replacements + Number(!team.direct), order + row.order);
      }
    }
    visit([], new Set(), 0, 0);
    if (best) return { ...results, picks: best.picks, failure: '' };
    const failure = !hasTeams ? 'agent-overlap' : !hasBangboos ? 'missing-bangboos' : 'bangboo-overlap';
    return { ...results, failure };
  }

  function pickDespair(room, teamId, { agents, boos } = {}) {
    if (!room?.teams.length) return null;
    const locked = room.teams.find(team => team.id === teamId);
    const rank = row => missingCount(row.members, agents) * 2 +
      Number(Boolean(boos) && !row.bangboos.some(b => boos.has(b.id)));
    const team = locked || room.teams.reduce((a,b) => rank(b) < rank(a) ? b : a);
    return { team, locked, bangboo: team.bangboos.find(b => boos?.has(b.id)) || team.bangboos[0] };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { activeRotation, pastRotation, buddyChoices, nextBoundary, solveRotation, pickDespair };
    return;
  }

  const root = document.querySelector('[data-zzz-room-planner]');
  if (!root) return;
  let data;
  try { data = JSON.parse(root.querySelector('[data-zzz-room-data]').textContent); } catch { return; }
  const { rotations, people } = data;
  const toggle = root.querySelector('[data-zzz-room-toggle]');
  const body = root.querySelector('[data-zzz-room-body]');
  const period = root.querySelector('[data-zzz-room-period]');
  const status = root.querySelector('[data-zzz-room-status]');
  const rooms = root.querySelector('[data-zzz-room-rooms]');
  const trialTitle = root.querySelector('[data-zzz-room-trial-title]');
  const despair = root.querySelector('[data-zzz-room-despair]');
  const despairContent = root.querySelector('[data-zzz-room-despair-content]');
  const materials = root.querySelector('[data-zzz-room-materials]');
  const despairMaterials = root.querySelector('[data-zzz-despair-materials]');
  const buttons = [...root.querySelectorAll('[data-zzz-room-mode]')];
  const make = (tag, className, label) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (label) element.textContent = label;
    return element;
  };
  const face = (path, size = 52) => {
    const item = make('img');
    item.src = path;
    item.alt = '';
    item.width = item.height = size;
    item.decoding = 'async';
    return item;
  };

  let saved, tabSaved = true;
  try { saved = JSON.parse(sessionStorage.getItem(storageKey)); } catch { tabSaved = false; }
  const state = { shiyu: saved?.shiyu, trial: saved?.trial, prefer: saved?.prefer !== false };
  const prefer = root.querySelector('[data-prefer-owned]');
  const chooser = root.querySelector('[data-room-boos]');
  const showAll = root.querySelector('[data-all-boos]');
  const current = root.querySelector('[data-zzz-room-current]');
  const saving = root.querySelector('[data-zzz-room-storage]');
  const agents = window.ArchivePartyCollection?.watch('zzz', () => refresh(true));
  const boos = window.ArchivePartyCollection?.watch('zzz-bangboos', () => refresh(true));
  let ownership = {};
  showAll?.addEventListener('change', available);
  if (prefer) {
    prefer.checked = state.prefer;
    prefer.addEventListener('change', () => { state.prefer = prefer.checked; persist(); refresh(true); });
  }

  function available() {
    if (!chooser || !boos) return {};
    const { all, current, count } = buddyChoices(round, data.bangboos, boos);
    if (showAll) showAll.closest('label').hidden = !current.length;
    const who = agents.size > 0;
    root.querySelector('[data-boo-count]').textContent = '내 방부 ' + boos.size +
      (round ? (past ? ' · 지난 회차 ' : ' · 이번 회차 ') + count : '');
    const focused = document.activeElement?.dataset?.roomBoo;
    chooser.replaceChildren(...(showAll?.checked || !current.length ? all : current).map(item => {
      const b = make('button');
      b.type = 'button';
      b.dataset.roomBoo = item.id;
      b.setAttribute('aria-pressed', String(boos.has(item.id)));
      b.append(face(item.image, 28), item.name);
      b.addEventListener('click', () => {
        if (boos.has(item.id)) boos.change([], [item.id]);
        else boos.change([item.id], []);
        state.prefer = prefer.checked = true;
        persist();
        refresh(true);
      });
      return b;
    }));
    if (focused) [...chooser.children].find(b => b.dataset.roomBoo === focused)?.focus({ preventScroll: true });
    return state.prefer ? { agents: who ? agents : null, boos: boos.size ? boos : null } : {};
  }
  const now = Date.now();
  const defaultMode = !activeRotation(rotations, 'shiyu', now) && activeRotation(rotations, 'trial', now) ? 'trial' : 'shiyu';
  const params = new URLSearchParams(location.search);
  const linkedMode = params.get('mode');
  let mode = Object.hasOwn(modes, linkedMode) ? linkedMode : Object.hasOwn(modes, saved?.mode) ? saved.mode : defaultMode;
  let past = pastRotation(rotations, mode, now, params);
  if (past) mode = past.mode;
  // Archived pins are local to this view. Never replace the current round's pins.
  const archived = past && { id: past.id, pins: {} };
  const selection = () => past ? archived : state[mode];
  let timer, round, currentKey;
  const persist = () => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ mode: past ? saved?.mode : mode, ...state }));
      tabSaved = true;
    } catch { tabSaved = false; }
  };

  function setOpen(open, store = true) {
    if (!open && body.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    toggle.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    if (store) {
      try { history.replaceState({ ...history.state, [disclosureKey]: open }, ''); } catch { /* The current view still works. */ }
    }
  }

  function openAnchor() {
    if (location.hash !== '#zzz-room-planner') return;
    setOpen(true);
    window.requestAnimationFrame(() => {
      if (location.hash !== '#zzz-room-planner' || body.hidden) return;
      toggle.focus({ preventScroll: true });
      root.scrollIntoView({ block: 'start' });
      if (params.has('battle')) root.dispatchEvent(new CustomEvent('zzz:room-anchor'));
    });
  }

  function updatePin(key, teamId) {
    const pinState = selection();
    if (!round || pinState?.id !== round.id) return;
    if (!teamId) delete pinState.pins[key];
    else pinState.pins[key] = teamId;
    if (!past) persist();
    refresh(true);
  }

  function portraitRow(team, key) {
    const list = make('ol', 'zzz-room-planner__members');
    list.setAttribute('aria-label', '실제 편성 순서');
    for (const id of team.members) {
      const agent = people[id];
      const tile = make('li');
      tile.dataset.zzzSquadSeat = id;
      const link = make('a');
      link.href = agent.href;
      link.dataset.zzzRoomControl = 'agent-' + key + '-' + id;
      link.setAttribute('aria-label', agent.name + ' 육성 보기');
      if (agent.portrait) link.append(face(agent.portrait));
      link.append(make('span', '', agent.name));
      if (ownership.agents && !ownership.agents.has(id)) link.append(make('small','zzz-room-missing','미보유'));
      tile.append(link);
      list.append(tile);
    }
    return list;
  }

  function evidenceBlock(team, bangboo, key, openDetails) {
    const details = make('details', 'zzz-room-planner__evidence');
    details.dataset.zzzRoomEvidence = mode + ':' + round.id + ':' + key + ':' + team.id;
    details.open = openDetails.has(details.dataset.zzzRoomEvidence);
    const summary = make('summary', '', '운용·조건');
    summary.dataset.zzzRoomControl = 'evidence-' + key;
    details.append(summary);
    if (team.from) details.append(make('p', '', team.from + '에서 교체'));
    if (team.reason) details.append(make('p', '', team.reason));
    if (bangboo?.reason) details.append(make('p', '', bangboo.name + ' · ' + bangboo.reason));
    return details;
  }

  function renderSources(picks) {
    const details = root.querySelector('[data-zzz-room-sources]');
    const sources = new Map();
    for (const pick of picks) {
      for (const source of pick?.team?.sources || []) sources.set(source.url, source);
    }
    details.hidden = !sources.size;
    const links = [...sources.values()].map(source => {
      const link = make('a', '', source.label || '편성 출처');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const item = make('li');
      item.append(link);
      return item;
    });
    details.querySelector('ul').replaceChildren(...links);
  }

  function renderRoom(room, picked, locked, openDetails, isDespair = false) {
    const key = isDespair ? 'despair' : room.number;
    const tile = make('article', 'zzz-room-planner__room');
    tile.dataset.zzzEncounterId = room.id;
    if (isDespair) tile.dataset.zzzPlannerDespair = '';
    else tile.dataset.zzzPlannerRoom = room.number;
    const title = make(mode === 'trial' ? 'h4' : 'h3', '', room.label);
    title.id = 'zzz-room-title-' + key;
    tile.setAttribute('aria-labelledby', title.id);
    const top = make('header', 'zzz-room-planner__title');
    top.append(title);
    if (room.href) {
      const boss = make('a', '', room.boss || '전투 상세');
      boss.href = room.href;
      boss.dataset.zzzRoomControl = 'boss-' + key;
      if (room.bossId) boss.dataset.zzzBossLink = room.bossId;
      top.append(boss);
    }
    tile.append(top);
    if (!room.teams.length) {
      tile.append(make('p', 'zzz-room-planner__empty', isDespair
        ? '이번 절망에 근거가 등록된 편성이 없습니다.' : '이 방에 근거가 등록된 편성이 없습니다.'));
      return tile;
    }

    const controls = make('div', 'zzz-room-planner__controls');
    const select = make('select');
    select.dataset.zzzRoomControl = 'select-' + key;
    select.setAttribute('aria-label', room.label + ' 편성 고정');
    select.append(new Option('자동 배정', ''));
    for (const team of room.teams) select.append(new Option((team.direct ? '추천 · ' : '교체 · ') + team.name, team.id));
    select.value = locked?.id || '';
    select.addEventListener('change', () => updatePin(key, select.value));
    controls.append(select);
    const team = picked?.team ?? locked;
    const pin = make('button', '', locked ? '고정 해제' : '이 팀 고정');
    pin.type = 'button';
    pin.dataset.zzzRoomControl = 'pin-' + key;
    pin.setAttribute('aria-label', room.label + ' ' + pin.textContent);
    pin.disabled = !team;
    pin.addEventListener('click', () => updatePin(key, locked ? '' : team.id));
    controls.append(pin);
    tile.append(controls);

    if (!team) {
      tile.append(make('p', 'zzz-room-planner__empty', '세 방 조합을 찾으면 이곳에 편성을 표시합니다.'));
      return tile;
    }
    tile.dataset.zzzPlannerTeam = team.id;
    tile.dataset.zzzSquadMembers = team.members.join(',');
    const teamInfo = make('p', 'zzz-room-planner__team');
    const count = make('span');
    count.dataset.zzzSquadCount = '';
    teamInfo.append(make('strong', '', team.name),
      make('span', '', (locked ? '고정됨 · ' : '') + (team.direct ? team.evidence : '등록된 교체')), count);
    tile.append(teamInfo, portraitRow(team, key));
    const bangboo = picked?.bangboo;
    if (bangboo) {
      const link = make('a', 'zzz-room-planner__buddy');
      link.href = bangboo.href;
      link.dataset.zzzPlannerBangboo = bangboo.id;
      link.dataset.zzzRoomControl = 'bangboo-' + key;
      link.append(face(bangboo.image, 34), make('span', '', bangboo.name));
      let label = bangboo.type === 'fallback' ? '범용 방부' : '추천 방부';
      if (bangboo.alternative) label = '대체 방부';
      if (ownership.boos && !ownership.boos.has(bangboo.id)) label += ' · 미보유';
      link.append(make('small', '', label));
      tile.append(link);
    } else {
      tile.append(make('p', 'zzz-room-planner__empty', '방부 미배정'));
    }
    tile.append(evidenceBlock(team, bangboo, key, openDetails));
    return tile;
  }

  function render() {
    const focus = document.activeElement?.dataset.zzzRoomControl;
    const openDetails = new Set([...root.querySelectorAll('[data-zzz-room-evidence]')].filter(row => row.open)
      .map(row => row.dataset.zzzRoomEvidence));
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.zzzRoomMode === mode)));
    period.textContent = round ? (past ? '지난 회차 · ' : '') + round.label + ' · ' + round.period : '';
    if (current) current.hidden = !past;
    ownership = available();
    if (saving) saving.textContent = '고정 · ' + (tabSaved && !past ? '이 탭' : '이 화면에서만 유지') +
      ' / 보유 · ' + (agents?.saved && boos?.saved ? '이 기기' : '이 화면에서만 유지');
    trialTitle.hidden = despair.hidden = mode !== 'trial' || !round;
    if (!round) {
      root.dataset.zzzRoomResult = 'no-round';
      renderSources([]);
      rooms.replaceChildren();
      if (materials) materials.hidden = true;
      despairContent.replaceChildren();
      delete despair.dataset.zzzRoomDespairResult;
      status.textContent = '현재 ' + modes[mode] + '에 등록된 회차가 없습니다.';
      if (focus) buttons.find(button => button.dataset.zzzRoomMode === mode)?.focus({ preventScroll: true });
      announceRoomChange();
      return;
    }
    const { pins } = selection();
    const result = solveRotation(round, pins, ownership);
    const tryOther = result.locked.some(Boolean) ? ' 고정을 해제하거나 다른 팀을 고르세요.' : ' 이 회차에 등록된 편성만 비교했습니다.';
    const scope = mode === 'trial' ? '시련 ' : '';
    const notices = {
      'missing-rooms': () => result.missing.map(room => room.label).join(', ') + '에 근거가 등록된 편성이 없어 ' + scope + '세 팀을 배정하지 못했습니다.',
      'locked-agents': () => '고정한 팀에서 ' + result.conflicts.map(id => people[id].name).join(', ')
        + ' 출전이 겹칩니다. 한 방의 고정을 해제하거나 다른 팀을 고르세요.',
      'agent-overlap': () => '현재 조건에서 에이전트가 겹치지 않는 ' + scope + '세 팀이 없습니다.' + tryOther,
      'missing-bangboos': () => '에이전트가 겹치지 않는 배치는 있지만, 등록된 방부가 없는 팀이 있어 ' + scope + '세 팀을 배정하지 못했습니다.',
      'bangboo-overlap': () => '에이전트가 겹치지 않는 배치는 있지만, 등록된 방부가 중복됩니다.' + tryOther,
    };
    status.textContent = result.picks
      ? (scope ? '시련에 ' : '') + '9명 · 방부 3마리 · 중복 없음'
      : notices[result.failure]();
    if (state.prefer && result.picks) {
      const absent = result.picks.flatMap(p => p.team.members).filter(id => ownership.agents && !ownership.agents.has(id));
      const noBoo = result.picks.filter(p => ownership.boos && !ownership.boos.has(p.bangboo.id));
      const hints = [!ownership.agents && '보유 캐릭터 미선택', absent.length && '미보유 ' + absent.length + '명',
        noBoo.length && '미보유 방부 ' + noBoo.length + '종'].filter(Boolean);
      status.textContent += ' · ' + (hints.join(' · ') || '보유 조건 충족');
    }
    root.dataset.zzzRoomResult = result.failure || 'ready';
    rooms.replaceChildren(...round.rooms.map((room, index) => renderRoom(room, result.picks?.[index], result.locked[index], openDetails)));
    if (materials) window.ArchivePartyCollection.materialPicker(materials, 'zzz',
      result.picks?.flatMap(pick => pick.team.members) || [], id => people[id], data.prefix);
    const activePicks = result.picks ? [...result.picks] : result.locked.filter(Boolean).map(team => ({ team }));
    if (mode === 'trial' && round.despair) {
      const picked = pickDespair(round.despair, pins.despair, ownership);
      if (picked) activePicks.push(picked);
      despair.dataset.zzzRoomDespairResult = picked ? 'ready' : 'no-teams';
      despairContent.replaceChildren(renderRoom(round.despair, picked, picked?.locked, openDetails, true));
      if (despairMaterials) window.ArchivePartyCollection.materialPicker(despairMaterials, 'zzz',
        picked?.team.members || [], id => people[id], data.prefix);
    } else if (mode === 'trial') {
      if (despairMaterials) despairMaterials.hidden = true;
      despair.dataset.zzzRoomDespairResult = 'no-encounter';
      despairContent.replaceChildren(make('p', 'zzz-room-planner__empty', '이번 회차 절망 정보 없음'));
    } else {
      delete despair.dataset.zzzRoomDespairResult;
      despairContent.replaceChildren();
    }
    renderSources(activePicks);
    if (focus) {
      const next = [...root.querySelectorAll('[data-zzz-room-control]')].find(control => control.dataset.zzzRoomControl === focus);
      if (next && !next.disabled) next.focus({ preventScroll: true });
      else buttons.find(button => button.dataset.zzzRoomMode === mode)?.focus({ preventScroll: true });
    }
    announceRoomChange();
  }

  function announceRoomChange() {
    root.dataset.zzzRoundId = round?.id || '';
    root.dispatchEvent(new CustomEvent('zzz:room-change', { bubbles: true, detail: { agents, boos } }));
  }

  function refresh(force = false) {
    clearTimeout(timer);
    const now = Date.now();
    round = past || activeRotation(rotations, mode, now);
    if (round && !past && (state[mode]?.id !== round.id || !state[mode].pins || typeof state[mode].pins !== 'object')) {
      state[mode] = { id: round.id, pins: {} };
      persist();
    }
    const key = mode + ':' + (round?.id || '');
    if (force || key !== currentKey) {
      currentKey = key;
      render();
    }
    const next = nextBoundary(rotations, now);
    if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(2147483000, Math.max(1, next - now)));
  }

  function selectMode(nextMode) {
    mode = nextMode;
    past = null;
    if (Object.hasOwn(modes, linkedMode) || params.has('round') || params.has('past')) {
      const url = new URL(location.href);
      url.searchParams.set('mode', mode);
      url.searchParams.delete('round');
      url.searchParams.delete('past');
      url.searchParams.delete('battle');
      params.delete('battle');
      try { history.replaceState(history.state, '', url); } catch { /* file URL */ }
    }
    persist();
    refresh();
  }
  for (const button of buttons) button.addEventListener('click', () => selectMode(button.dataset.zzzRoomMode));
  current?.addEventListener('click', () => {
    selectMode(mode);
    buttons.find(button => button.dataset.zzzRoomMode === mode)?.focus({ preventScroll: true });
  });
  toggle.addEventListener('click', () => setOpen(body.hidden));
  window.addEventListener('hashchange', openAnchor);
  window.addEventListener('pageshow', () => refresh());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  root.hidden = false;
  const savedOpen = history.state?.[disclosureKey];
  if (typeof savedOpen === 'boolean') setOpen(savedOpen, false);
  else openAnchor();
  refresh();
})();
