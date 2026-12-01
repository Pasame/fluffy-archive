(() => {
  const panel = document.querySelector('.home-codes');
  if (!panel) return;
  const rows = [...panel.querySelectorAll('li')];
  const status = panel.querySelector('[role=status]');
  let timer;

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    let count = 0;
    for (const row of rows) {
      const end = row.dataset.end ? Number(row.dataset.end) : Infinity;
      row.hidden = now >= end;
      if (!row.hidden) {
        count++;
        next = Math.min(next, end);
      }
    }
    panel.querySelector('summary small').textContent = count + '개';
    panel.querySelector('[data-empty]').hidden = count !== 0;
    if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(next - now, 2147483647));
  }

  panel.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const row = button.closest('li');
    refresh();
    if (row.hidden) return;
    const code = row.querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = code.textContent + ' 복사됨';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = '코드를 선택했습니다. 직접 복사해 주세요.';
    }
  });
  panel.addEventListener('toggle', () => {
    refresh();
    status.textContent = '';
  });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  panel.hidden = false;
})();
