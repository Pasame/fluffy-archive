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

  function matchTeams(teams, owned, withId) {
    const matches = { ready: [], near: [], all: [] };
    const counts = new Map();
    for (const team of teams) {
      if (withId && !team.members.includes(withId)) continue;
      const missing = team.members.filter(id => !owned.has(id));
      const match = { team, missing };
      matches.all.push(match);
      if (missing.length === 0) matches.ready.push(match);
      if (missing.length === 1) {
        matches.near.push(match);
        counts.set(missing[0], (counts.get(missing[0]) || 0) + 1);
      }
    }
    matches.all.sort((a, b) => a.missing.length - b.missing.length);
    return { matches, counts };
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

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { collection, matchTeams, lastSlot };
    return;
  }
  scope.ArchivePartyCollection = { watch, matchTeams, lastSlot };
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
