(() => {
  const catalog = document.querySelector('.zzz-catalog');
  const dialog = document.getElementById('agent-detail');
  const filters = catalog.querySelector('.zzz-filters');
  const params = new URLSearchParams(location.search);
  filters.open = params.has('element') || params.has('path');

  catalog.querySelector('[data-character-grid]').addEventListener('click', event => {
    const tile = event.target.closest('[data-agent]');
    if (!tile) return;
    const data = tile.dataset;
    dialog.querySelector('h2').textContent = tile.querySelector('.zzz-agent-name').textContent;
    const face = tile.querySelector('img').cloneNode();
    if (data.detailPortrait) face.src = data.detailPortrait;
    dialog.querySelector('[data-agent-face]').replaceChildren(face);
    for (const field of dialog.querySelectorAll('[data-agent-field]')) {
      const key = field.dataset.agentField;
      field.textContent = key === 'rank' ? data.rank + '급' : data[key];
    }
    const note = dialog.querySelector('[data-agent-rank-note]');
    note.textContent = data.rankNote || '';
    note.hidden = !data.rankNote;
    const guide = dialog.querySelector('[data-agent-guide]');
    guide.hidden = !data.guideHref;
    if (data.guideHref) guide.setAttribute('href', data.guideHref);
    else guide.removeAttribute('href');
    guide.textContent = data.guideTitle || '';
    // Native dialog dismissal returns to this tile, including touch browsers that do not focus a tap.
    tile.focus({ preventScroll: true });
    dialog.showModal();
  });
})();
