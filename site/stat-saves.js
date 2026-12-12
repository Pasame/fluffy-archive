(function (scope) {
  'use strict';
  const prefix = 'fluffy-stat-v1:';
  const keyFor = ({ page, build, tier }) => prefix + JSON.stringify([page, build, tier]);
  function parse(raw, key) {
    try {
      const item = JSON.parse(raw);
      if (!item || typeof item.page !== 'string' || typeof item.build !== 'string' ||
          !/^[a-z0-9-]*$/i.test(item.build) || !['권장', '종결'].includes(item.tier) ||
          keyFor(item) !== key || typeof item.label !== 'string' || !Number.isSafeInteger(item.time) ||
          !Array.isArray(item.rows) || !item.rows.length || !item.rows.every(row =>
            typeof row?.id === 'string' && typeof row.basis === 'string' && typeof row.value === 'string' &&
            !!row.value.trim() && row.value.length <= 24 && Number.isInteger(row.index) && row.index >= 0)) return null;
      return item;
    } catch { return null; }
  }
  function read(info) {
    const key = keyFor(info);
    try { return parse(localStorage.getItem(key), key); } catch { return null; }
  }
  function write(info, rows) {
    try {
      const key = keyFor(info);
      if (!rows.length) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({ ...info, rows, time: Date.now() }));
      return true;
    } catch { return false; }
  }
  function list(storage, pages) {
    const result = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const item = parse(storage.getItem(key), key);
      if (!item || !Object.hasOwn(pages, item.page)) continue;
      const [name, portrait] = pages[item.page];
      const zzz = item.page.startsWith('games/zzz/');
      const params = new URLSearchParams();
      if (item.build) params.set(zzz ? 'disc' : 'build', item.build);
      params.set('compare', item.tier === '권장' ? 'recommended' : 'final');
      result.push({ ...item, name, portrait, href: '../' + item.page + '?' + params + (zzz ? '#setup' : '#targets') });
    }
    return result.sort((a, b) => b.time - a.time);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { keyFor, parse, list };
    return;
  }
  scope.ArchiveStatSaves = { read, write, keyFor };
  const panel = document.querySelector('[data-stat-library]');
  if (!panel) return;
  // Only static catalog entries can supply links and thumbnails. Neither the
  // URL nor an image src is accepted from personal storage.
  const pages = JSON.parse(panel.querySelector('script').textContent);
  let rendered;
  function render() {
    let items;
    try { items = list(localStorage, pages); } catch { items = []; }
    const signature = JSON.stringify(items.map(({ href, label, tier }) => [href, label, tier]));
    if (rendered === signature) return;
    rendered = signature;
    panel.hidden = items.length === 0;
    const grid = panel.querySelector('[data-saved-guides]');
    panel.querySelector('[data-saved-count]').textContent = items.length;
    grid.replaceChildren();
    for (const item of items) {
      const link = document.createElement('a');
      link.href = item.href;
      const image = document.createElement('img');
      image.src = '../' + item.portrait;
      image.alt = '';
      image.width = image.height = 42;
      image.loading = 'lazy';
      const copy = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = item.name;
      const subtitle = document.createElement('small');
      subtitle.textContent = [item.label, item.tier].filter(Boolean).join(' · ');
      copy.append(title, subtitle);
      link.append(image, copy);
      grid.append(link);
    }
  }
  window.addEventListener('storage', event => { if (!event.key || event.key.startsWith(prefix)) render(); });
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
  render();
})(globalThis);
