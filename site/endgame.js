(() => {
  'use strict';
  const fmt = number => number.toLocaleString('ko-KR');
  const dayKst = ms => Math.floor((ms + 9 * 3600000) / 86400000);

  function roundState({ start, end, estimated, imprecise }, now) {
    if (now < start) return estimated ? '예상' : '예정';
    if (now >= end) return '종료';
    if (estimated) return '예상';
    if (imprecise && (dayKst(now) === dayKst(end - 1) || dayKst(now) === dayKst(+start))) return '시각 미공개';
    return '진행 중';
  }

  function budget(values, target, cap, rounds) {
    const maximum = rounds ? cap * values.length / 2 : cap;
    const invalid = values.map(v => v !== '' && (!/^\d+$/.test(v) || +v > maximum));
    if (invalid.some(Boolean)) return { invalid, text: '0~' + fmt(maximum) + ' 사이의 정수를 입력해 주세요.' };
    const total = values.reduce((n, value) => n + Number(value), 0);
    const left = values.filter(v => v === '').length;
    const delta = target - total;
    let status;
    if (rounds) {
      if (total > maximum) return { invalid, text: '총 ' + maximum + '라운드를 초과했습니다.' };
      status = delta < 0 ? fmt(-delta) + '라운드 초과'
        : left ? '남은 ' + left + '전 · ' + delta + '라운드 이내' : '라운드 조건 충족';
    } else {
      status = delta <= 0 ? '목표 점수 충족' : fmt(delta) + '점 필요';
      if (left && delta > left * cap) status += ' · 이전 전투 재도전';
    }
    return { invalid, text: '합계 ' + fmt(total) + (rounds ? '라운드' : '점') + ' · ' + status };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { budget, roundState };
    return;
  }
  const page = document.querySelector('[data-endgame]');
  if (!page) return;
  const tabs = [...page.querySelectorAll('[data-eg-tab]')];
  const panels = [...page.querySelectorAll('[data-mode]')];
  function select() {
    const next = panels.find(p => p.id === location.hash.slice(1)) || panels[0];
    panels.forEach(p => { p.hidden = p !== next; });
    tabs.forEach(tab => {
      if (tab.hash === '#' + next.id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
  }
  tabs.forEach(tab => tab.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (tab.hash !== location.hash) history.pushState(history.state, '', tab.hash);
    select();
  }));
  select();
  window.addEventListener('hashchange', select);
  window.addEventListener('popstate', select);

  const linkedRound = new URLSearchParams(location.search).get('round');
  let clock;
  function refresh() {
    clearTimeout(clock);
    const now = Date.now();
    let next = Infinity;
    for (const group of page.querySelectorAll('.eg-rounds')) {
      const rounds = [...group.querySelectorAll('[data-event]')];
      const state = rounds.map(row => {
        const start = +row.dataset.start, end = +row.dataset.end;
        const imprecise = row.hasAttribute('data-imprecise');
        const times = imprecise ? [start, start + 86400000, end - 86400000, end] : [start, end];
        for (const time of times) if (time > now) next = Math.min(next, time);
        return roundState({ start, end, imprecise, estimated: row.hasAttribute('data-estimated') }, now);
      });
      const hasLive = state.includes('진행 중');
      const pinned = rounds.findIndex(row => row.dataset.event === linkedRound);
      const first = state.findIndex(v => v !== '종료');
      rounds.forEach((row, i) => {
        if (row.dataset.state === state[i] && row.dataset.hasLive === String(hasLive)) return;
        row.dataset.state = state[i];
        row.dataset.hasLive = String(hasLive);
        row.querySelector('[data-cycle-state]').textContent = state[i];
        row.open = pinned >= 0 ? i === pinned : state[i] === '진행 중' ||
          (!hasLive && i === first && !!row.querySelector('.eg-rooms, .eg-round-body > p + p'));
        row.style.order = i === pinned ? -1 : state[i] === '종료' ? 3 : state[i] === '진행 중' ? 0 : 1;
      });
    }
    page.querySelectorAll('[data-multi-planner][open]').forEach(el => el.dispatchEvent(new Event('plan-update')));
    if (Number.isFinite(next)) clock = setTimeout(refresh, Math.min(2147483647, Math.max(1, next - now)));
  }
  refresh();
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  for (const tracker of page.querySelectorAll('[data-budget]')) {
    const select = tracker.querySelector('select');
    const fields = [...tracker.querySelectorAll('input')];
    function render() {
      const count = +select.selectedOptions[0].dataset.size;
      const result = budget(fields.slice(0, count).map(input => input.value.trim()),
        +select.value, +tracker.dataset.cap, tracker.dataset.budget === 'rounds');
      fields.forEach((field, i) => {
        field.parentElement.hidden = i >= count;
        field.setAttribute('aria-invalid', String(!!result.invalid[i]));
      });
      tracker.querySelector('output').textContent = result.text;
    }
    tracker.addEventListener('input', render);
    select.addEventListener('change', render);
    render();
  }
  page.dataset.egReady = '';
})();
