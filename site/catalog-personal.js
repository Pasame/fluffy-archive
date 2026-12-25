// Recent visits and favorites never imply ownership.
(() => {
  const host = document.querySelector('[data-catalog-context]');
  if (!host) return;
  const { game, path, events, pickups } = JSON.parse(host.textContent);
  const historyKey = 'fluffy-recent-guides-v1';
  const favoriteKey = 'fluffy-favorite-guides-v1:' + game;
  function read(key, fallback = []) {
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(list) ? list.filter(id => typeof id === 'string') : [];
    } catch { return fallback; }
  }
  function save(key, entries) {
    try { localStorage.setItem(key, JSON.stringify(entries)); return true; }
    catch { return false; }
  }

  if (path) {
    save(historyKey, [path, ...read(historyKey).filter(old => old !== path)].slice(0, 48));
    const calendar = window.ArchiveCalendarWindow;
    if (pickups?.length && calendar) {
      const link = document.createElement('a');
      link.className = 'profile-pickup text-link';
      const back = document.querySelector('.character-guide > .back-link, .zzz-profile > .back-link');
      if (back) {
        const row = document.createElement('div');
        row.className = 'profile-route';
        back.before(row);
        row.append(back, link);
      } else document.querySelector('.profile-owner').before(link);
      calendar.watchTimes(pickups, range => {
        const row = calendar.activeSchedules(pickups, range)[0];
        link.hidden = !row;
        if (row) {
          link.href = '../'.repeat(path.split('/').length - 1) + 'index.html?calendarEvent=' + encodeURIComponent(row.id) + '#calendar-title';
          link.textContent = '픽업 ' + calendar.scheduleLabel(row, range) + ' →';
        }
      });
    }
    const toggle = document.querySelector('[data-favorite-guide]');
    if (!toggle) return;
    let list = read(favoriteKey);
    const refresh = () => {
      const on = list.includes(path);
      toggle.hidden = false;
      toggle.setAttribute('aria-pressed', String(on));
      toggle.textContent = on ? '♥ 즐겨찾기' : '♡ 즐겨찾기';
    };
    toggle.addEventListener('click', () => {
      list = read(favoriteKey, list);
      list = list.includes(path) ? list.filter(item => item !== path) : [path, ...list];
      toggle.nextElementSibling.hidden = save(favoriteKey, list);
      refresh();
    });
    function sync() { list = read(favoriteKey, list); refresh(); }
    window.addEventListener('pageshow', sync);
    window.addEventListener('storage', event => { if (!event.key || event.key === favoriteKey) sync(); });
    refresh();
    return;
  }

  const board = document.querySelector('[data-game-recent]');
  const changes = document.getElementById('guide-updates');
  if (changes) {
    const checkbox = changes.querySelector('input');
    const filter = () => {
      const favorites = new Set(read(favoriteKey));
      let visible = 0;
      for (const group of changes.querySelectorAll('section')) {
        let count=0;
        for (const row of group.querySelectorAll('[data-changed-guide]')) {
          row.hidden = checkbox.checked && !favorites.has(row.dataset.changedGuide);
          if (!row.hidden) count++;
        }
        group.hidden = count===0;
        visible += count;
      }
      changes.querySelector('p').hidden = visible>0;
    };
    checkbox.closest('label').hidden=false;
    checkbox.addEventListener('change',filter);
    changes.addEventListener('toggle',filter);
    window.addEventListener('pageshow',filter);
    window.addEventListener('storage',e=>{if(!e.key || e.key===favoriteKey)filter();});
    const openUpdates = () => {
      changes.open = true;
      changes.querySelector('summary').focus({preventScroll:true});
      changes.scrollIntoView({block:'start'});
    };
    document.querySelector('a.catalog-changes')?.addEventListener('click',openUpdates);
    if (location.hash==='#guide-updates') changes.open=true;
  }
  const cards = new Map([...document.querySelectorAll('a[data-character]')].map(card =>
    [card.getAttribute('href').replace(/^(\.\.\/)+/, ''), card]));
  const recent = () => {
    if (!board) return;
    board.replaceChildren();
    const selected = read(historyKey).filter(id => cards.has(id)).slice(0, 3);
    if (selected.length) {
      const title = document.createElement('h3');
      title.textContent = '최근 본 캐릭터';
      board.append(title);
    }
    for (const path of selected) {
      const card = cards.get(path);
      const link = document.createElement('a');
      link.href = card.href;
      link.dataset.recentLink = '';
      const img = card.querySelector('img').cloneNode(false);
      img.className = '';
      img.width = img.height = 36;
      link.append(img, card.querySelector('.character-name').textContent);
      board.append(link);
    }
  };
  let timer;
  function current() {
    clearTimeout(timer);
    const now = Date.now();
    const active = events.filter(row => row.start <= now && row.end > now);
    // Older calendar-only records have mode=true but no actual destination.
    const live = active.filter(row => row.id && typeof row.mode==='string' && /^[a-z0-9-]+$/.test(row.mode));
    const endgame = document.querySelector('[data-game-live]');
    const closing = document.querySelector('[data-game-deadline]');
    if (!endgame || !closing) return;
    endgame.hidden = !live.length;
    if (live.length) {
      const { id, title, mode } = live[0];
      endgame.href = 'endgame/index.html?round=' + encodeURIComponent(id) + '#' + mode;
      endgame.textContent = '진행 중 · ' + title + (live.length > 1 ? ' 외 ' + (live.length - 1) + '건' : '');
    } else endgame.href = 'endgame/index.html';
    const first = active.find(row => !row.mode);
    closing.hidden = !first;
    if (first) {
      if (first.id) closing.href = '../../index.html?calendarEvent=' + encodeURIComponent(first.id) + '#calendar-title';
      const end = new Date(first.end - 1 + 9 * 3600000);
      closing.textContent = (end.getUTCMonth() + 1) + '/' + end.getUTCDate() + ' 마감 · ' + first.title;
    }
    const next = Math.min(...events.flatMap(row => [row.start, row.end]).filter(value => value > now));
    if (Number.isFinite(next)) timer = setTimeout(current, Math.min(next - now + 30, 86400000));
  }
  recent();
  current();
  window.addEventListener('pageshow', e => { if (e.persisted) { recent(); current(); } });
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) current(); });

  window.ArchiveCatalogPreferences = onChange => {
    const record = window.ArchivePartyCollection.watch(game, onChange);
    const favoriteCards = new Set();
    function refresh() {
      const favorites = new Set(read(favoriteKey));
      favoriteCards.clear();
      for (const [id, card] of cards) {
        if (favorites.has(id)) favoriteCards.add(card);
        card.classList.toggle('is-favorite', favorites.has(id));
      }
    }
    function sync() { refresh(); onChange(true); }
    window.addEventListener('storage', event => { if (!event.key || event.key === favoriteKey) sync(); });
    window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
    refresh();
    return {
      owned: tile => record.has(tile.dataset.rosterId || tile.dataset.agent || tile.dataset.registeredCharacter),
      favorite: tile => favoriteCards.has(tile),
    };
  };
})();
