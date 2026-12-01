(() => {
  const panel = document.querySelector('.home-codes');
  if (!panel) return;
  const rows = [...panel.querySelectorAll('li')];
  const status = panel.querySelector('[role=status]');
  const summary = panel.querySelector('summary');
  let timer, feedback;

  function clearFeedback() {
    feedback = null;
    status.textContent = '';
  }

  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    let count = 0;
    for (const row of rows) {
      const end = row.dataset.end ? Number(row.dataset.end) : Infinity;
      const expired = now >= end;
      if (expired && row.contains(document.activeElement)) summary.focus();
      if (expired && feedback?.row === row) clearFeedback();
      row.hidden = expired;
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
  panel.addEventListener('toggle', () => {
    refresh();
    if (!panel.open) clearFeedback();
  });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  panel.hidden = false;
})();
