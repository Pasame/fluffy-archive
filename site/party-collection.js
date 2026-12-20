// Ownership is an explicit user choice, never inferred from a viewed guide,
// saved stat, gacha estimate or the endgame planner.
(function (scope) {
  'use strict';
  const validId = id => typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id);
  function collection(game, storage) {
    const key = 'fluffy-party-owned-v1:' + game;
    let ids = new Set();
    let saved = true;
    function read() {
      if (!saved) return;
      const before = ids;
      try {
        const raw = storage().getItem(key);
        const data = raw ? JSON.parse(raw) : [];
        ids = new Set(Array.isArray(data) ? data.filter(validId) : []);
      } catch { saved = false; }
      return !saved || before.size !== ids.size || [...before].some(id => !ids.has(id));
    }
    read();
    return {
      key, read,
      has: id => ids.has(id),
      get size() { return ids.size; },
      get saved() { return saved; },
      change(put, remove) {
        // Merge only the current edits with the latest collection in other tabs.
        read();
        const undo = { put: [], remove: [] };
        for (const id of put) if (validId(id) && !ids.has(id)) {
          ids.add(id);
          undo.remove.push(id);
        }
        for (const id of remove) if (ids.delete(id)) undo.put.push(id);
        try {
          if (ids.size) storage().setItem(key, JSON.stringify([...ids]));
          else storage().removeItem(key);
          saved = true;
        } catch { saved = false; }
        return undo;
      },
    };
  }

  function watch(game, update) {
    const record = collection(game, () => localStorage);
    function sync() {
      if (record.read()) update();
    }
    window.addEventListener('storage', event => {
      if (event.key === record.key || event.key === null) sync();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
    return record;
  }

  const rosterKey = team => [...team.members].sort().join(',');
  function matchTeams(teams, owned, withId) {
    const matches = { ready: [], near: [], all: [] };
    const counts = new Map();
    const combinations = new Map();
    for (const team of teams) {
      if (withId && !team.members.includes(withId)) continue;
      const missing = team.members.filter(id => !owned.has(id));
      const match = { team, missing };
      matches.all.push(match);
      if (missing.length === 0) matches.ready.push(match);
      if (missing.length === 1) {
        matches.near.push(match);
        counts.set(missing[0], (counts.get(missing[0]) || 0) + 1);
        if (!combinations.has(missing[0])) combinations.set(missing[0], new Set());
        combinations.get(missing[0]).add(rosterKey(team));
      }
    }
    matches.all.sort((a, b) => a.missing.length - b.missing.length);
    return { matches, counts, combinations };
  }

  // Different orders can be different tactics, but cost the same recruits.
  function lineupCount(rows) {
    return { combinations: new Set(rows.map(row => rosterKey(row.team))).size, tactics: rows.length };
  }

  function candidateOrder({ combinations, counts }) {
    return (a, b) => (combinations.get(b)?.size || 0) - (combinations.get(a)?.size || 0)
      || (counts.get(b) || 0) - (counts.get(a) || 0);
  }

  // Include only published lineups newly made possible by this exact selection.
  // In particular, a team missing a third person is never a joint unlock.
  function recruitOutcomes(rows, picks) {
    const ids = new Set(picks.filter(Boolean));
    const all = rows.filter(({ missing }) => missing.length && missing.every(id => ids.has(id)));
    return {
      all,
      together: ids.size === 2 ? all.filter(row => row.missing.length === 2) : [],
      single: new Map([...ids].map(id => [id, all.filter(row => row.missing.length === 1 && row.missing[0] === id)])),
    };
  }

  function closestMissing(rows) {
    const amount = Math.min(...rows.map(row => row.missing.length));
    if (!Number.isFinite(amount) || !amount) return [];
    return rows.filter(row => row.missing.length === amount).map(row => row.missing);
  }

  // Preserve the order in each guide even when a roster is counted only once.
  function groupedMatches(matches) {
    const groups = new Map();
    for (const match of matches) {
      const key = match.team.group ?? match.team;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(match);
    }
    return [...groups.values()];
  }

  function trialParams(picks, trial) {
    const index = picks.indexOf(trial);
    if (!trial || index < 0) return {};
    const other = picks[1-index];
    return { try: trial, ...(other && { other }), slot: String(index) };
  }

  function finderParams(params, pane, picks, trial) {
    for (const key of ['compare', 'mode', 'try', 'other', 'slot']) params.delete(key);
    if (pane === 'compare') {
      params.set('compare', '1');
      for (const [key, value] of Object.entries(trialParams(picks, trial))) params.set(key, value);
    } else if (pane === 'slot') params.set('mode', 'slot');
    return params;
  }

  function followMember(pins, member, manual) {
    if (manual || (pins[0] || '') === member) return false;
    pins.splice(0, pins.length, member);
    return true;
  }

  // A link only opens the materials preview. It never changes the targets.
  function materialPath(game, members) {
    const ids = [...new Set(members)];
    return ids.length ? 'tools/materials/index.html?' + new URLSearchParams({ game, members: ids.join(',') }) : '';
  }

  function materialPicker(host, game, members, person, prefix) {
    const ids = [...new Set(members.filter(id => person(id)))];
    const key = ids.join(',');
    host.hidden = !ids.length;
    if (host.dataset.materialTeam === key) return;
    host.dataset.materialTeam = key;
    host.replaceChildren();
    if (!ids.length) return;
    host.classList.add('team-materials');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = '육성 재료';
    toggle.setAttribute('aria-label', '육성 재료 · ' + ids.map(id => person(id).name).join(' · '));
    toggle.setAttribute('aria-expanded', 'false');
    const panel = document.createElement('div');
    panel.hidden = true;
    const link = document.createElement('a');
    const inputs = [];
    function refresh() {
      const selected = inputs.filter(input => input.checked).map(input => input.value);
      if (selected.length) {
        link.href = prefix + materialPath(game,selected);
        link.textContent = '선택한 ' + selected.length + '명 보기 →';
      } else {
        link.removeAttribute('href');
        link.textContent = '멤버를 선택하세요.';
      }
    }
    toggle.addEventListener('click', () => {
      // Large catalogs can contain hundreds of grouped alternatives. Create
      // the controls only for a party the reader is actually preparing.
      if (!inputs.length) {
        for (const id of ids) {
          const label = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.checked = true;
          input.value = id;
          inputs.push(input);
          label.append(input, person(id).name);
          panel.append(label);
        }
        panel.addEventListener('change', refresh);
        refresh();
        panel.append(link);
      }
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    host.append(toggle, panel);
  }

  // A candidate can only complete a published team. Keep multiple guides
  // (including different orders) behind one face.
  function lastSlot(teams, fixed) {
    const candidates = new Map();
    const pins = new Set(fixed);
    if (pins.size !== fixed.length) return candidates;
    for (const team of teams) {
      if (team.members.length !== fixed.length + 1 || !fixed.every(id => team.members.includes(id))) continue;
      const id = team.members.find(member => !pins.has(member));
      if (!id) continue;
      if (!candidates.has(id)) candidates.set(id, []);
      candidates.get(id).push(team);
    }
    return candidates;
  }

  const common = { matchTeams, lastSlot, groupedMatches, trialParams, finderParams, followMember,
    lineupCount, candidateOrder, recruitOutcomes, closestMissing };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ...common, collection, materialPath };
    return;
  }
  scope.ArchivePartyCollection = { ...common, watch, materialPicker };
  const toggle = document.querySelector('[data-owner-game]');
  if (!toggle) return;
  const id = toggle.dataset.ownerId;
  const record = watch(toggle.dataset.ownerGame, render);
  function render() {
    const selected = record.has(id);
    toggle.hidden = false;
    toggle.setAttribute('aria-pressed', String(selected));
    toggle.textContent = selected ? '✓ 보유 중' : '＋ 보유';
    toggle.nextElementSibling.hidden = record.saved;
  }
  toggle.addEventListener('click', () => {
    if (record.has(id)) record.change([], [id]);
    else record.change([id], []);
    render();
  });
  render();
})(globalThis);
