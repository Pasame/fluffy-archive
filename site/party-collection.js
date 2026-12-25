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
    matches.all.sort((a, b) => a.missing.length - b.missing.length ||
      (a.team.priority ?? 10) - (b.team.priority ?? 10));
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

  function facetMatch(team, structure, strategy, exclude) {
    return (!exclude || !team.members.includes(exclude)) &&
      (!structure || team.structures.includes(structure)) &&
      (!strategy || team.methods.includes(strategy) ||
        (strategy.startsWith('legacy:') && [team.tag,team.legacy].includes(strategy.slice(7))));
  }
  // Both the catalog and the personal finder use the same URL and matching
  // rules. Excluding a character is temporary and never mutates ownership.
  function partyFilters(root, prefix, teams) {
    const get = key => root.querySelector('[data-' + prefix + '-' + key + ']');
    const fields = { structure:get('structure'), strategy:get('strategy'), exclude:get('exclude') };
    const { structure, strategy, exclude } = fields;
    const methods = new Set(teams.flatMap(team => team.methods));
    const structures = new Set(teams.flatMap(team => team.structures));
    function read(params, category = '') {
      const role = params.get('role');
      const kind = params.get('structure') || (role && role + ' 포함');
      structure.value = structures.has(kind) ? kind : '';
      exclude.value = params.get('exclude') || '';
      let tag = params.get('strategy') || category;
      if (tag === '레미엘 하이퍼캐리') tag = '레미엘 휘광 집중';
      if (structures.has(tag) && !methods.has(tag)) { structure.value = tag; tag = ''; }
      strategy.querySelector('[data-legacy]')?.remove();
      if (tag && !methods.has(tag) && teams.some(t => [t.tag,t.legacy].includes(tag))) {
        const opt = new Option(tag,'legacy:' + tag);
        opt.dataset.legacy = '';
        strategy.add(opt);
        strategy.value = opt.value;
      } else strategy.value = methods.has(tag) ? tag : '';
    }
    function write(params) {
      params.delete('role');
      for (const [key, input] of Object.entries(fields)) {
        if (input.value) params.set(key,input.value.replace(/^legacy:/,''));
        else params.delete(key);
      }
    }
    const test = team => facetMatch(team,structure.value,strategy.value,exclude.value);
    function refresh(rows = teams) {
      const kinds = new Set(), tactics = new Set();
      for (const team of rows) {
        if (exclude.value && team.members.includes(exclude.value)) continue;
        if (!strategy.value || facetMatch(team,'',strategy.value,'')) team.structures.forEach(v => kinds.add(v));
        if (!structure.value || team.structures.includes(structure.value)) team.methods.forEach(v => tactics.add(v));
      }
      for (const [input, available] of [[structure,kinds],[strategy,tactics]]) {
        for (const option of input.options) {
          option.disabled = !!option.value && option.value !== input.value && !available.has(option.value);
          option.hidden = option.disabled;
        }
      }
      return new Set([...kinds,...tactics]);
    }
    const isOn = key => strategy.value === key || structure.value === key;
    function toggle(key) {
      const field = structures.has(key) ? structure : strategy;
      field.value = field.value === key ? '' : key;
    }
    return { test, read, write, refresh, isOn, toggle, fields,
      active:() => Object.values(fields).some(input => input.value),
      clear:() => { for (const input of Object.values(fields)) input.value = ''; },
    };
  }

  // A substitution can also move teammates (e.g. Yelan changes seats).
  // Return the entire change, never a cartesian product of valid slots.
  function seatDiff(before, after) {
    const left = before.filter(id => !after.includes(id));
    const joined = after.filter(id => !before.includes(id));
    const moved = before.flatMap((id, index) => {
      const next = after.indexOf(id);
      return next >= 0 && next !== index ? [{ id, from:index+1, to:next+1 }] : [];
    });
    return { left, joined, moved };
  }
  const common = { matchTeams, lastSlot, groupedMatches, trialParams, finderParams, followMember, facetMatch, partyFilters, seatDiff,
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
