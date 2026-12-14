(() => {
  const panel = document.querySelector('.home-codes');
  if (!panel) return;
  const rows = [...panel.querySelectorAll('li')];
  const status = panel.querySelector('[role=status]');
  const summary = panel.querySelector('summary');
  const filters = [...panel.querySelectorAll('[data-code-filter]')];
  let selected = filters.find(button => button.getAttribute('aria-pressed') === 'true') || filters[0];
  const unused = panel.querySelector('[data-code-unused]');
  const keyPrefix = 'fluffy-redeem-used-v1:';
  const pending = new Map();
  function keyOf(row) {
    return keyPrefix + row.dataset.game + ':' + row.querySelector('code').textContent;
  }
  function checked(key) {
    if (pending.has(key)) return pending.get(key);
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  }
  let timer, feedback;

  function clearFeedback() {
    feedback = null;
    status.textContent = '';
  }

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    let count = 0, left = 0, active = 0;
    let firstStart = Infinity;
    for (const row of rows) {
      const end = row.dataset.end ? Number(row.dataset.end) : Infinity;
      const start = row.dataset.start ? Number(row.dataset.start) : -Infinity;
      const match = row.dataset.game === selected?.dataset.codeFilter;
      const used = checked(keyOf(row));
      row.querySelector('[data-code-used]').checked = used;
      row.toggleAttribute('data-used', used);
      const valid = match && now >= start && now < end;
      if (valid) {
        active++;
        if (!used) left++;
      }
      const visible = valid && !(unused.checked && used);
      if (match && now < start) firstStart = Math.min(firstStart, start);
      if (!visible && row.contains(document.activeElement)) {
        (selected || summary).focus();
      }
      if (!visible) row.querySelector('.code-expiry[open]')?.removeAttribute('open');
      if (!visible && feedback?.row === row) clearFeedback();
      row.hidden = !visible;
      if (visible) count++;
      if (now < end) next = Math.min(next, end);
    }
    const gameName = selected?.querySelector('.code-game-short')?.textContent || selected?.getAttribute('aria-label') || '';
    panel.querySelector('[data-code-caption]').textContent = gameName + ' · 미사용';
    panel.querySelector('summary small').textContent = left + '개';
    const empty = panel.querySelector('[data-empty]');
    empty.hidden = count !== 0;
    if (active && !left && unused.checked) {
      empty.textContent = '모두 사용했어요.';
    } else if (Number.isFinite(firstStart)) {
      next = Math.min(next, firstStart);
      const date = new Date(firstStart + 9 * 3600000).toISOString();
      empty.textContent = date.slice(5, 10).replace('-', '/') + ' ' + date.slice(11, 16) + ' KST부터 교환할 수 있습니다.';
    } else {
      empty.textContent = '현재 안내할 코드가 없습니다.';
    }
    if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(next - now, 2147483647));
  }

  unused.addEventListener('change', refresh);
  panel.addEventListener('change', event => {
    if (!event.target.matches('[data-code-used]')) return;
    const row = event.target.closest('li');
    const key = keyOf(row);
    const used = event.target.checked;
    clearFeedback();
    try {
      if (used) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
      pending.delete(key);
    } catch {
      pending.set(key, used);
      status.textContent = '이 탭에서만 표시됩니다.';
    }
    if (used && unused.checked) {
      const choices = rows.filter(item => item !== row && !item.hidden);
      const next = choices.find(item => rows.indexOf(item) > rows.indexOf(row)) || choices.at(-1);
      (next?.querySelector('[data-code-used]') || unused).focus();
    }
    refresh();
  });
  window.addEventListener('storage', event => {
    if (!event.key || event.key.startsWith(keyPrefix)) refresh();
  });
  panel.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-code-filter')) {
      selected = button;
      for (const filter of filters) filter.setAttribute('aria-pressed', String(filter === button));
      clearFeedback();
      refresh();
      return;
    }
    const row = button.closest('li');
    refresh();
    if (!row || row.hidden) return;
    const code = row.querySelector('code');
    clearFeedback();
    const request = { row };
    feedback = request;
    let copied = false;
    try {
      await navigator.clipboard.writeText(code.textContent);
      copied = true;
    } catch { /* Select the code for manual copying if clipboard access is unavailable. */ }
    refresh();
    if (feedback !== request || !panel.open) return;
    if (copied) {
      status.textContent = code.textContent + ' 복사됨';
    } else {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = '코드를 선택했습니다. 직접 복사해 주세요.';
    }
  });
  document.addEventListener('click', event => {
    const open = panel.querySelector('.code-expiry[open]');
    if (open && !open.contains(event.target)) open.open = false;
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const open = panel.querySelector('.code-expiry[open]');
    if (open) {
      open.open = false;
      open.querySelector('summary').focus();
    }
  });
  panel.addEventListener('toggle', () => {
    refresh();
    if (!panel.open) clearFeedback();
  });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  panel.hidden = false;
  function openLinkedPanel() {
    if (panel.id && location.hash === '#' + panel.id) panel.open = true;
  }
  openLinkedPanel();
  window.addEventListener('hashchange', openLinkedPanel);
})();
