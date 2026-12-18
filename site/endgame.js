(() => {
  'use strict';
  const fmt = number => number.toLocaleString('ko-KR');
  const dayKst = ms => Math.floor((ms + 9 * 3600000) / 86400000);

  function roundState({ start, end, estimated, imprecise }, now) {
    if (now < start) return estimated ? '예상' : '예정';
    if (now >= end) return '종료';
    if (estimated) return '예상';
    if (imprecise && (dayKst(now) === dayKst(end - 1) || dayKst(now) === dayKst(+start))) return '시각 미공개';
    return '진행 중';
  }

  function remaining(end, now) {
    if (end <= now) return '';
    const minutes = Math.ceil((end - now) / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    return [days && days + '일', hours && hours + '시간', !days && minutes % 60 && minutes % 60 + '분']
      .filter(Boolean).join(' ') + ' 남음';
  }

  // Move the rows themselves so keyboard navigation has the same order as
  // the visual list. An explicit calendar link can open an archived round.
  function partitionRounds(rows, now, linked) {
    const ranked = rows.map(row => ({ ...row, state: roundState(row, now) }));
    const main = ranked.filter(r => r.state !== '종료' || r.id === linked);
    const history = ranked.filter(r => r.state === '종료' && r.id !== linked);
    const rank = r => r.id === linked ? -1 : r.state === '진행 중' ? 0 : now >= r.start ? 1 : 2;
    main.sort((a,b) => rank(a) - rank(b) || a.start - b.start);
    history.sort((a,b) => b.end - a.end || b.start - a.start);
    return { main, history };
  }

  function plannerAction(rows, now) {
    if (rows.some(row => row.battles && roundState(row, now) === '진행 중')) return 'current';
    if (rows.some(row => row.battles && now >= row.end)) return 'past';
    return 'atlas';
  }

  // Team IDs identify the actual form picked. Different modes are separate
  // challenges and do not compete for a shared character pool.
  function companionDiff(base, other) {
    const ids = teams => new Set(teams.flatMap(team => team.members));
    const left = ids(base), right = ids(other);
    return {
      same: [...left].filter(id => right.has(id)),
      add: [...right].filter(id => !left.has(id)),
      remove: [...left].filter(id => !right.has(id)),
    };
  }

  function budget(values, target, cap, rounds) {
    const maximum = rounds ? cap * values.length / 2 : cap;
    const invalid = values.map(v => v !== '' && (!/^\d+$/.test(v) || +v > maximum));
    if (invalid.some(Boolean)) return { invalid, text: '0~' + fmt(maximum) + ' 사이의 정수를 입력해 주세요.' };
    const total = values.reduce((n, value) => n + Number(value), 0);
    const left = values.filter(v => v === '').length;
    const delta = target - total;
    let status;
    if (rounds) {
      if (total > maximum) return { invalid, text: '총 ' + maximum + '라운드를 초과했습니다.' };
      status = delta < 0 ? fmt(-delta) + '라운드 초과'
        : left ? '남은 ' + left + '전 · ' + delta + '라운드 이내' : '라운드 조건 충족';
    } else {
      status = delta <= 0 ? '목표 점수 충족' : fmt(delta) + '점 필요';
      if (left && delta > left * cap) status += ' · 이전 전투 재도전';
    }
    return { invalid, text: '합계 ' + fmt(total) + (rounds ? '라운드' : '점') + ' · ' + status };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { budget, roundState, remaining, partitionRounds, plannerAction, companionDiff };
    return;
  }
  const page = document.querySelector('[data-endgame]');
  if (!page) return;
  const tabs = [...page.querySelectorAll('[data-eg-tab]')];
  const panels = [...page.querySelectorAll('[data-mode]')];
  const groups = panels.map(panel => ({
    panel,
    group: panel.querySelector('.eg-rounds'),
    rows: [...panel.querySelectorAll('.eg-round')].map(node => ({
      node, id:node.dataset.event, start:+node.dataset.start, end:+node.dataset.end,
      estimated:node.hasAttribute('data-estimated'), imprecise:node.hasAttribute('data-imprecise'),
      battles:node.hasAttribute('data-eg-battles'),
    })),
  }));
  const compare = page.querySelector('[data-eg-compare]');
  const planners = [...page.querySelectorAll('[data-multi-planner]')];
  const linkedRound = () => new URLSearchParams(location.search).get('round');
  let clock, changing = false;
  function select() {
    const linked = linkedRound();
    const next = panels.find(p => p.id === location.hash.slice(1)) ||
      groups.find(g => g.rows.some(row => row.id === linked))?.panel || panels[0];
    panels.forEach(p => { p.hidden = p !== next; });
    tabs.forEach(tab => {
      if (tab.hash === '#' + next.id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    refresh();
  }

  function navigate(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget.hash;
    const url = new URL(location.href);
    url.hash = target;
    url.searchParams.delete('round');
    if (url.href !== location.href) {
      try { history.pushState(history.state, '', url); }
      catch { location.href = url.href; return; }
    }
    select();
  }
  tabs.forEach(tab => tab.addEventListener('click', navigate));
  window.addEventListener('hashchange', select);
  window.addEventListener('popstate', select);

  function placeRounds(group, rows, now) {
    const linked = linkedRound();
    const {main, history:past} = partitionRounds(rows, now, linked);
    const archive = group.querySelector('[data-eg-history]');
    const pinned = main.some(r => r.id === linked);
    const hasLive = main.some(r => r.state === '진행 중');
    const signature = JSON.stringify([linked, ...main.map(row => [row.id, row.state])]);
    if (group.dataset.layout !== signature) {
      const focus = group.contains(document.activeElement) && document.activeElement;
      const initial = !group.dataset.layout;
      const fromLink = rows.some(({node}) => node.dataset.pinned === 'true');
      const liveChanged = hasLive !== rows.some(({node}) => node.dataset.state === '진행 중');
      group.dataset.layout = signature;
      for (const {node, state, id} of [...main, ...past]) {
        const same = node.dataset.state === state;
        node.dataset.state = state;
        node.querySelector('[data-cycle-state]').textContent = state;
        if (pinned || fromLink || liveChanged || !same || initial) {
          node.open = pinned ? id === linked : state === '진행 중' ||
            (!hasLive && main[0]?.id === id && !!node.querySelector('.eg-rooms, .eg-round-body > p + p'));
        }
        node.dataset.pinned = String(id === linked);
      }
      for (const {node} of main) group.insertBefore(node, archive);
      for (const {node} of past) archive.append(node);
      archive.hidden = !past.length;
      archive.querySelector('summary span').textContent = past.length + '개';
      if (focus) {
        const closed = archive.contains(focus) && !archive.open ? archive : focus.closest('details:not([open])');
        const destination = closed?.querySelector('summary') || focus;
        (archive.hidden && archive.contains(destination) ? group.querySelector('summary') : destination)
          ?.focus({preventScroll:true});
      }
    }
    for (const { node, state, end, imprecise } of [...main, ...past]) {
      const countdown = node.querySelector('[data-eg-remaining]');
      countdown.hidden = state !== '진행 중' || imprecise;
      countdown.textContent = countdown.hidden ? '' : remaining(end, now);
    }
  }

  function roomLink(panel, rows, now) {
    const info = panel.querySelector('[data-eg-availability]');
    if (!info) return;
    const kind = plannerAction(rows, now);
    info.hidden = kind === 'current';
    info.textContent = rows.some(row => roundState(row, now) === '진행 중')
      ? '이번 회차 편성 미등록' : '현재 회차 미등록';
    const link = panel.querySelector('[data-eg-rooms]');
    if (!link) return;
    const url = new URL(link.dataset.egRooms, location.href);
    if (kind === 'past') url.searchParams.set('past', '1');
    if (kind === 'atlas') { url.search = ''; url.hash = ''; }
    link.href = url.href;
    link.textContent = { current:'3파티 편성', past:'지난 편성 보기', atlas:'보스 도감' }[kind] + ' ↗';
  }

  function collectPlans() {
    if (!compare?.open) return;
    changing = true;
    try {
      // Keep the same solver, possessions and manually pinned teams as the
      // visible planner, without opening the user's other mode panels.
      planners.forEach(box => box.dispatchEvent(new Event('plan-preview')));
    } finally { changing = false; }
    showComparison();
  }

  function showComparison() {
    if (!compare?.open || changing) return;
    const selected = panels.find(panel => !panel.hidden)?.id;
    const plans = planners.map(box => box.currentPicks).filter(Boolean);
    const base = plans.find(plan => plan.mode === selected);
    if (!base) return;
    const output = compare.querySelector('[data-eg-comparison]');
    const key = JSON.stringify([selected, plans.map(plan =>
      [plan.mode, plan.flags, plan.cycleId, plan.picks.map(t => t.members)])]);
    if (output.dataset.key === key) return;
    output.dataset.key = key;
    const element = (tag, text = '') => {
      const item = document.createElement(tag);
      item.textContent = text;
      return item;
    };
    const table = element('table');
    const headings = element('tr');
    for (const title of ['모드', '공통', '추가 동료']) headings.append(element('th', title));
    table.createTHead().append(headings);
    const tbody = table.createTBody();
    const chips = ids => {
      const list = element('div');
      list.className = 'eg-compare-portraits';
      for (const id of ids) {
        const person = base.people[id];
        const face = element('img');
        face.width = face.height = 26;
        face.alt = face.title = person.name;
        face.src = person.img;
        const item = element(person.href ? 'a' : 'span');
        if (person.href) item.href = person.href;
        item.append(face);
        list.append(item);
      }
      return list;
    };
    const previous = document.activeElement?.dataset.egCompareMode;
    for (const plan of plans) {
      const tab = tabs.find(t => t.dataset.egTab === plan.mode);
      const row = tbody.insertRow();
      const mode = element('th');
      mode.scope = 'row';
      const link = element('a', tab.textContent);
      link.href = tab.hash;
      link.dataset.egCompareMode = plan.mode;
      link.addEventListener('click', navigate);
      if (plan === base) link.setAttribute('aria-current', 'page');
      mode.append(link);
      const source = plan.flags?.manual ? '고정 포함' : plan.cycleId === 'guide' ? '일반' : '자동';
      mode.append(element('small', source));
      row.append(mode);
      const same = row.insertCell(), change = row.insertCell();
      if (!plan.picks.length || !base.picks.length) {
        same.textContent = '—';
        change.textContent = plan.picks.length ? '기준 편성 확인' : '고정 편성 확인';
        continue;
      }
      const diff = companionDiff(base.picks, plan.picks);
      same.textContent = plan === base ? '기준' : diff.same.length + '명';
      if (plan === base || diff.add.length) change.append(chips(plan === base ? diff.same : diff.add));
      else change.textContent = diff.remove.length ? '추가 없음' : '같은 동료';
      if (plan === base || diff.add.length || diff.remove.length) {
        const detail = element('details');
        detail.append(element('summary', plan === base ? '이름' : '변경 내역'));
        const changes = plan === base ? [['',diff.same]] : [['합류 ',diff.add],['제외 ',diff.remove]];
        for (const [label, ids] of changes) {
          if (ids.length) detail.append(element('p', label + ids.map(id => base.people[id].name).join(' · ')));
        }
        change.append(detail);
      }
    }
    table.setAttribute('aria-label','선택한 모드와 동료 비교');
    output.replaceChildren(table);
    if (previous) [...table.querySelectorAll('[data-eg-compare-mode]')]
      .find(link => link.dataset.egCompareMode === previous)?.focus({preventScroll:true});
  }

  if (compare && planners.length > 1) {
    compare.hidden = false;
    compare.addEventListener('toggle', collectPlans);
    page.addEventListener('plan-drawn', showComparison);
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'fluffy-party-owned-v1:hsr') collectPlans();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) collectPlans(); });
  }

  function refresh() {
    clearTimeout(clock);
    const now = Date.now();
    let next = Infinity;
    let changed = false;
    for (const {panel,group,rows} of groups) {
      roomLink(panel, rows, now);
      if (!group) continue;
      const previous = group.dataset.layout;
      placeRounds(group, rows, now);
      changed ||= previous !== group.dataset.layout;
      for (const {start,end,imprecise,estimated} of rows) {
        const times = imprecise ? [start, start + 86400000, end - 86400000, end] : [start, end];
        for (const time of times) if (time > now) next = Math.min(next, time);
        if (!estimated && !imprecise && start <= now && now < end) {
          next = Math.min(next, now + ((end - now) % 60000 || 60000));
        }
      }
    }
    if (changed) {
      if (compare?.open) collectPlans();
      else planners.filter(el => el.open).forEach(el => el.dispatchEvent(new Event('plan-update')));
    } else if (compare?.open) showComparison();
    if (Number.isFinite(next)) clock = setTimeout(refresh, Math.min(2147483647, Math.max(1, next - now)));
  }
  select();
  window.addEventListener('pageshow', select);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  for (const tracker of page.querySelectorAll('[data-budget]')) {
    const select = tracker.querySelector('select');
    const fields = [...tracker.querySelectorAll('input')];
    function render() {
      const count = +select.selectedOptions[0].dataset.size;
      const result = budget(fields.slice(0, count).map(input => input.value.trim()),
        +select.value, +tracker.dataset.cap, tracker.dataset.budget === 'rounds');
      fields.forEach((field, i) => {
        field.parentElement.hidden = i >= count;
        field.setAttribute('aria-invalid', String(!!result.invalid[i]));
      });
      tracker.querySelector('output').textContent = result.text;
    }
    tracker.addEventListener('input', render);
    select.addEventListener('change', render);
    render();
  }
  page.dataset.egReady = '';
})();
