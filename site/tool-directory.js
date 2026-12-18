(() => {
  const directory = document.querySelector('[data-tool-browser]');
  if (!directory) return;
  const buttons = [...directory.querySelectorAll('[data-directory-game]')];
  const panels = [...directory.querySelectorAll('[data-directory-panel]')];
  const toggle = directory.querySelector('[data-tool-table]');
  const picker = directory.querySelector('[data-directory-switch]');
  const validGame = id => buttons.some(button => button.dataset.directoryGame === id);
  const key = 'fluffy-tool-game-v1';
  function fromURL() {
    const query = new URLSearchParams(location.search);
    let stored = '';
    try { stored = localStorage.getItem(key); } catch { /* Use this page only. */ }
    const id = [query.get('game'), history.state?.directoryGame, stored].find(validGame);
    render(id || buttons[0].dataset.directoryGame, query.get('layout') === 'table');
  }
  function render(id, table, change = false) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.directoryGame === id));
    for (const panel of panels) panel.hidden = !table && panel.dataset.directoryPanel !== id;
    picker.hidden = table;
    toggle.hidden = false;
    toggle.setAttribute('aria-pressed', String(table));
    toggle.textContent = table ? '게임별 보기' : '표로 보기';
    directory.classList.toggle('is-table', table);
    directory.dataset.game = id;
    directory.dataset.ready = '';
    if (change) {
      try { localStorage.setItem(key, id); } catch { /* Keep URL and local UI usable. */ }
    }
    try {
      const url = new URL(location.href);
      if (change) {
        url.searchParams.set('game', id);
        if (table) url.searchParams.set('layout', 'table');
        else url.searchParams.delete('layout');
      }
      history.replaceState({ ...history.state, directoryGame: id }, '', url);
    } catch { /* File URLs may restrict replacement. */ }
  }
  for (const button of buttons) button.addEventListener('click', () => render(button.dataset.directoryGame, false, true));
  toggle.addEventListener('click', () => render(directory.dataset.game, !picker.hidden, true));
  window.addEventListener('popstate', fromURL);
  fromURL();
})();
