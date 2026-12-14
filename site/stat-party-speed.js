// The guide reads the same saved, validated formation as the standalone calculator.
// Unsaved links and previews never overwrite a saved guide or a party.
(() => {
  const spot = document.querySelector('[data-stat-value="아하 타임 +0.1"]')?.closest('table');
  if (!spot) return;
  const note = document.createElement('div');
  note.className = 'stat-party-speed';
  const output = document.createElement('span');
  output.setAttribute('role','status');
  const link = document.createElement('a');
  link.href = '../../tools/aha/index.html';
  link.textContent = '아하 계산기 →';
  note.append(output,link);
  const compare = spot.previousElementSibling;
  (compare?.matches('.stat-compare') ? compare : spot).before(note);
  const state = window.AhaState;
  const engine = window.AhaEngine;
  const fmt = n => Number(n.toFixed(3)).toLocaleString('ko-KR',{maximumFractionDigits:3});
  function refresh() {
    output.textContent = '계산기에 에바네시아를 편성해 주세요.';
    try {
      const payload = localStorage.getItem(state.STORAGE_KEY);
      if (!payload) return;
      const { config } = state.unpack(JSON.parse(payload));
      const idx = config.slots.findIndex(s => s.id === 'eva');
      if (idx < 0) return;
      const snap = engine.snapshot(config);
      const current = snap.chars[idx];
      const required = engine.solve(config, idx, 0.1, 'lead');
      if (!required || !snap.aha) return;
      const gap = current.speed - snap.aha;
      const label = gap + 1e-9 >= .1 ? '충족' : '목표 마을 ' + fmt(required.panel);
      output.textContent = '저장 파티 · 전투 ' + fmt(current.speed) + ' / 아하 ' + fmt(snap.aha) + ' · ' + label;
    } catch { /* No usable party. Do not substitute a sample. */ }
  }
  refresh();
  window.addEventListener('storage', e => { if (!e.key || e.key === state.STORAGE_KEY) refresh(); });
  window.addEventListener('pageshow', refresh);
})();
