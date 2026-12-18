(function () {
  'use strict';
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  // Backups are all-or-nothing. Do not silently discard an unsupported item,
  // or replace an existing form of a character who shares advancement levels.
  function validateMaterialBackup(rules, value) {
    if (!rules || !record(value) || value.version !== 1 || !record(value.goals) ||
        !record(value.stock) || Object.keys(value).length !== 3) return false;
    const stock = new Set(rules.stock);
    for (const [name, qty] of Object.entries(value.stock)) {
      if (!stock.has(name) || !Number.isInteger(qty) || qty < 0 || qty > 999999999) return false;
    }
    const used = new Set();
    for (const [key, range] of Object.entries(value.goals)) {
      if (!Array.isArray(range) || range.length !== 2 || !Number.isInteger(range[0]) || !Number.isInteger(range[1]) ||
          range[0] < 0 || range[0] >= range[1]) return false;
      const [kind, id, extra] = key.split(':');
      if (!id || extra !== undefined) return false;
      if (kind === 'c') {
        if (!rules.characters.includes(id) || range[1] >= rules.levels) return false;
        const group = rules.shared.find(ids => ids.includes(id));
        if (group && used.has(group)) return false;
        if (group) used.add(group);
      } else if (kind === 'w') {
        if (!Object.hasOwn(rules.weapons,id) || range[1] >= rules.weapons[id]) return false;
      } else if (!/^t[012]$/.test(kind) || !rules.talents.includes(id) || range[1] >= 10) return false;
    }
    return true;
  }
  if (typeof module === 'object' && module.exports) module.exports = { validateMaterialBackup };
  else window.validateMaterialBackup = validateMaterialBackup;
})();
