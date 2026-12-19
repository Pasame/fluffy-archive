const guides = require('./genshin-energy.json');

// Rows retain the guide's own scenario, weapon and rotation. No interpolation:
// an unlisted party or weapon cannot inherit values from the previous choice.
function energyGuide(character, escape, sources, label) {
  const guide = guides[character.id];
  if (!guide) return '';
  const { assumptions, builds, rows, source } = guide;
  if (!rows.length || !assumptions || !source || builds?.some(id => !character.builds.some(build => build.id === id))) {
    throw new Error(`원소 충전 효율 세팅 확인: ${character.id}`);
  }
  sources.add([{ label: '조건별 원소 충전 효율', url: source }], label);
  const seen = new Set();
  const table = rows.map(([team, weapon, rotation, value]) => {
    const key = JSON.stringify([team, weapon, rotation]);
    if (!team || !weapon || !rotation || !/^(?:(?:약|≥) )?\d+(?:~\d+)?%$/.test(value) || seen.has(key)) {
      throw new Error(`원소 충전 조건 확인: ${character.id}/${key}`);
    }
    seen.add(key);
    return `<li data-energy-team="${escape(team)}" data-energy-weapon="${escape(weapon)}">
      <span><small data-energy-context>${escape(team)} · ${escape(weapon)}</small>${escape(rotation)}</span>
      <strong>${escape(value)}</strong></li>`;
  }).join('');
  return `<details class="vg-energy" data-energy-guide>
    <summary>조건별 원소 충전 효율</summary>
    <div hidden data-energy-filter>
      <label>편성<select data-energy-party></select></label>
      <label>무기 조건<select data-energy-item></select></label>
    </div>
    <ul aria-live="polite" aria-atomic="true">${table}</ul>
    <small>${escape(assumptions)}</small>
  </details>`;
}

module.exports = { energyGuide, guides };
