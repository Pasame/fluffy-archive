(() => {
  const catalog = document.querySelector('.zzz-catalog');
  const dialog = document.getElementById('agent-detail');
  const filters = catalog.querySelector('.zzz-filters');
  const grid = catalog.querySelector('[data-character-grid]');
  const recommendations = dialog.querySelector('[data-agent-recommendations]');
  const params = new URLSearchParams(location.search);
  filters.open = params.has('element') || params.has('path');

  let displayedAgent;
  function showDetail(tile) {
    const data = tile.dataset;
    dialog.querySelector('h2').textContent = tile.querySelector('.zzz-agent-name').textContent;
    const face = tile.querySelector('img').cloneNode();
    dialog.querySelector('[data-agent-face]').replaceChildren(face);
    for (const field of dialog.querySelectorAll('[data-agent-field]')) {
      field.textContent = data[field.dataset.agentField];
    }
    const note = dialog.querySelector('[data-agent-rank-note]');
    note.textContent = data.rankNote || '';
    note.hidden = !data.rankNote;
    const guide = dialog.querySelector('[data-agent-guide]');
    guide.hidden = !data.guideHref;
    if (data.guideHref) guide.setAttribute('href', data.guideHref);
    else guide.removeAttribute('href');
    guide.textContent = data.guideTitle || '';
    const template = document.getElementById('zzz-agent-recommendations-' + data.agent);
    recommendations.replaceChildren(...(template ? [template.content.cloneNode(true)] : []));
    recommendations.hidden = !template;
    displayedAgent = data.agent;
    // Native dialog dismissal returns to this tile, including touch browsers that do not focus a tap.
    if (!dialog.open) {
      tile.focus({ preventScroll: true });
      dialog.showModal();
    }
    dialog.scrollTop = 0;
  }

  grid.addEventListener('click', event => {
    const tile = event.target.closest('[data-agent]');
    if (tile) showDetail(tile);
  });

  function saveBossReturn(value) {
    const state = { ...history.state };
    if (value) state.zzzBossReturn = value;
    else delete state.zzzBossReturn;
    try { history.replaceState(state, ''); } catch { /* Restricted local-file history may be unavailable. */ }
  }

  recommendations.addEventListener('click', event => {
    const link = event.target.closest('[data-agent-boss]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    saveBossReturn({
      agentId: displayedAgent,
      bossId: link.dataset.agentBoss,
      pageScroll: window.scrollY,
      scroll: dialog.scrollTop,
      expanded: [...recommendations.querySelectorAll('details')].map(detail => detail.open),
    });
  });

  window.addEventListener('pageshow', () => {
    const state = history.state?.zzzBossReturn;
    if (!state) return;
    saveBossReturn(null);
    const tile = [...grid.querySelectorAll('[data-agent]')].find(button => button.dataset.agent === state.agentId);
    if (!tile || tile.closest('[hidden]')) return;
    if (!dialog.open || displayedAgent !== state.agentId) showDetail(tile);
    [...recommendations.querySelectorAll('details')].forEach((detail, index) => {
      detail.open = Boolean(state.expanded[index]);
    });
    const link = [...recommendations.querySelectorAll('[data-agent-boss]')].find(anchor => anchor.dataset.agentBoss === state.bossId);
    if (link) link.focus({ preventScroll: true });
    window.scrollTo({ top: state.pageScroll, behavior: 'instant' });
    dialog.scrollTop = state.scroll;
  });
})();
