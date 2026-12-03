(() => {
  function activeRotations(periods, now) {
    const active = new Map();
    let next = Infinity;
    for (const period of periods) {
      const [id, mode, start, end] = period;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) continue;
      if (now < start) next = Math.min(next, start);
      if (now < end) next = Math.min(next, end);
      if (start <= now && now < end && (!active.has(mode) || active.get(mode)[2] < start)) active.set(mode, period);
    }
    return { ids: new Set([...active.values()].map(([id]) => id)), next };
  }

  function encounterTarget(url) {
    const hash = url.hash.slice(1);
    const team = url.searchParams.get('team');
    const replacement = url.searchParams.get('replace');
    const isId = id => /^[a-z0-9][a-z0-9_-]*$/i.test(id || '');
    return isId(hash) && isId(team) && (replacement === null || isId(replacement))
      ? { hash, team, replacement } : null;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { activeRotations, encounterTarget };
    return;
  }

  const recommendation = document.querySelector('[data-zzz-agent-encounters]');
  if (recommendation) {
    const periods = JSON.parse(recommendation.dataset.zzzAgentEncounters);
    const periodById = new Map(periods.map(period => [period[0], period]));
    const names = ['current', 'history', 'future'];
    const sections = Object.fromEntries(names.map(name => {
      const element = recommendation.querySelector('[data-zzz-agent-' + name + ']');
      return [name, { element, list: element.querySelector('ul'), summary: element.querySelector('summary') }];
    }));
    const rows = [...recommendation.querySelectorAll('[data-zzz-agent-encounter]')];
    const empty = recommendation.querySelector('[data-zzz-agent-no-current]');
    let timer;
    function refresh() {
      clearTimeout(timer);
      const now = Date.now();
      const { ids, next } = activeRotations(periods, now);
      const groups = { current: [], history: [], future: [] };
      for (const row of rows) {
        const rotationId = row.dataset.zzzAgentEncounter;
        const start = periodById.get(rotationId)?.[2];
        groups[ids.has(rotationId) ? 'current' : (Number.isFinite(start) && now < start) ? 'future' : 'history'].push(row);
      }
      groups.current.sort((a, b) => Number(a.dataset.zzzEncounterPriority) - Number(b.dataset.zzzEncounterPriority));
      const focused = document.activeElement?.closest('[data-zzz-agent-encounter]');
      for (const name of names) {
        const { element, list, summary } = sections[name];
        const group = groups[name];
        const title = name === 'future' ? '예정 회차' : '과거 회차 및 기록';
        group.forEach((row, index) => {
          const old = list.children[index];
          if (old !== row) list.insertBefore(row, old || null);
        });
        element.hidden = !group.length;
        if (summary) summary.textContent = title + ' · ' + group.length + '개';
        if (focused && group.includes(focused) && !focused.contains(document.activeElement)) {
          if (summary) element.open = true;
          focused.querySelector('a').focus({ preventScroll: true });
        }
      }
      empty.hidden = groups.current.length > 0;
      if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(2147483000, Math.max(1, next - now)));
    }
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    refresh();
    return;
  }

  let highlighted;
  function focusBattleCard() {
    // Catalog navigation owns scroll/focus when returning from a nested detail.
    if (history.state?.zzzReturn && performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;
    if (highlighted) highlighted.removeAttribute('data-zzz-encounter-target');
    const request = encounterTarget(new URL(location.href));
    if (!request) return;
    const encounter = document.getElementById(request.hash);
    if (!encounter?.matches('.zzz-encounter') && !encounter?.querySelector(':scope > .zzz-encounter')) return;
    const same = (selector, dataKey, key, root) => [...root.querySelectorAll(selector)].find(node => node.dataset[dataKey] === key);
    const team = same('[data-zzz-team]', 'zzzTeam', request.team, encounter);
    if (!team) return;
    const option = request.replacement && (
      same('.zzz-team-variants [data-zzz-team-variant]', 'zzzTeamVariant', request.replacement, team)
      || same('.zzz-team-alternatives [data-zzz-alternative-team]', 'zzzAlternativeTeam', request.replacement, team)
    );
    const target = option || team.querySelector('h4');
    if (!target) return;
    if (option) {
      const condition = option.querySelector(':scope > details');
      if (condition) condition.open = true;
    }
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    highlighted = option || team;
    highlighted.setAttribute('data-zzz-encounter-target', '');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }
  const schedule = () => requestAnimationFrame(focusBattleCard);
  window.addEventListener('pageshow', schedule);
  window.addEventListener('hashchange', schedule);
  if (document.readyState === 'complete') schedule();
})();
