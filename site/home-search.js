'use strict';

// Keep the native form as the default action. Opening a suggestion is
// explicit, so a partial query (including a Korean IME commit) never jumps.
window.ArchiveHomeSearch = (normalize, matches) => {
  const input = document.getElementById('home-search');
  const list = document.getElementById('home-results');
  if (!input || !list || !window.ArchiveFinder) return;
  const form = input.form;
  const status = form.querySelector('[data-find-status]');
  let finder, loading = false, active = -1, composing = false, requested = false;

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');

  function select(index) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const option = list.children[active];
    if (!option) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    revealOption(option);
  }
  function revealOption(option) {
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    const end = option.offsetTop + option.offsetHeight;
    if (end > list.scrollTop + list.clientHeight) list.scrollTop = end - list.clientHeight;
  }
  function close() {
    requested = false;
    select(-1);
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    status.textContent = '';
  }
  function fit(reveal = false) {
    if (list.hidden) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0;
    const bottom = (viewport?.height || innerHeight) + top;
    let room = bottom - list.getBoundingClientRect().top - 10;
    // Raise the field just enough for up to two choices above a keyboard.
    // A manual pan must never pull the page back to the field.
    if (reveal && room < 124) {
      const space = form.getBoundingClientRect().top - top - 6;
      const lift = Math.min(space, Math.min(124, list.scrollHeight + 2) - room);
      if (lift > 0) {
        window.scrollBy({ top: Math.ceil(lift), behavior: 'instant' });
        room = bottom - list.getBoundingClientRect().top - 10;
      }
    }
    list.style.maxHeight = Math.max(56, Math.min(room, 324)) + 'px';
    if (reveal && active >= 0) revealOption(list.children[active]);
  }
  function update() {
    if (composing || !requested || document.activeElement !== input) return;
    if (!input.value.trim()) { close(); return; }
    if (!finder) { load(); return; }
    const results = finder.find(finder.parse(input.value), true);
    select(-1);
    list.replaceChildren();
    if (!results.length) { close(); return; }
    for (const item of results) {
      const option = document.createElement('a');
      option.href = item.href;
      option.tabIndex = -1;
      option.id = 'home-result-' + list.childElementCount;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const img = document.createElement('img');
      img.alt = '';
      img.width = img.height = 40;
      img.srcset = window.ArchivePreview?.(item.image) || '';
      img.src = item.image;
      const text = document.createElement('span');
      const kind = document.createElement('small');
      kind.textContent = item.info;
      if (item.gameImage && item.image !== item.gameImage) {
        const badge = document.createElement('img');
        badge.src = item.gameImage;
        badge.width = badge.height = 16;
        badge.alt = '';
        kind.prepend(badge,' ');
      }
      text.append(item.title, kind);
      option.append(img, text);
      list.append(option);
    }
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute('aria-expanded', 'true');
    status.textContent = '바로 가기 ' + results.length + '개. 방향키로 고르거나 Enter로 전체 검색하세요.';
    fit(true);
  }
  function load() {
    if (loading || finder) return;
    loading = true;
    const script = document.createElement('script');
    script.src = form.dataset.directory;
    script.onload = () => {
      loading = false;
      if (!window.ArchiveDirectory) return;
      finder = window.ArchiveFinder(window.ArchiveDirectory, normalize, matches);
      finder.watch(() => {
        if (!requested) return;
        const href = list.children[active]?.href;
        update();
        if (href && !list.hidden) select([...list.children].findIndex(item => item.href === href));
      });
      update();
    };
    script.onerror = () => { loading = false; };
    document.head.append(script);
  }
  function request() {
    requested = true;
    update();
  }
  input.addEventListener('focus', load);
  input.addEventListener('click', request);
  input.addEventListener('input', request);
  input.addEventListener('compositionstart', () => { composing = true; close(); });
  input.addEventListener('compositionend', () => { composing = false; request(); });
  input.addEventListener('keydown', event => {
    if (event.isComposing || composing || event.keyCode === 229) return;
    if (event.key === 'Escape' && requested) {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (list.hidden) request();
      if (list.hidden) return;
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      const n = list.childElementCount;
      select(active < 0 ? (down ? 0 : n - 1) : (active + (down ? 1 : n - 1)) % n);
    } else if (event.key === 'Enter' && !list.hidden && active >= 0) {
      event.preventDefault();
      list.children[active].click();
    } else if (event.key === 'Tab') close();
  });
  // Preserve input focus on mouse selection while leaving touch scrolling native.
  list.addEventListener('mousedown', event => event.preventDefault());
  document.addEventListener('pointerdown', event => { if (requested && !form.contains(event.target)) close(); });
  document.addEventListener('focusin', event => { if (requested && !form.contains(event.target)) close(); });
  form.addEventListener('submit', close);
  list.addEventListener('click', close);
  window.addEventListener('pagehide', close);
  (window.visualViewport || window).addEventListener('resize', () => fit(true));
  window.visualViewport?.addEventListener('scroll', () => fit());
};
