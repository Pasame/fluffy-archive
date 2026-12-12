const categories = require('./party-categories.json');

// Only variants present in the original guide can be selected. Team order
// and roles come from the selected lineup, not from a merged pool of slots.
function partyGroups(game, teams) {
  const labels = new Map();
  for (const [tag, ids] of Object.entries(categories[game] || {})) for (const id of ids) {
    if (labels.has(id)) throw new Error('파티가 중복 분류되었습니다. ' + id);
    labels.set(id, tag);
  }
  const groups = new Map();
  const newest = team => team.members.reduce((date, row) => row.character.released > date ? row.character.released : date, '');
  for (const team of [...teams].sort((a, b) => newest(b).localeCompare(newest(a)))) {
    const tag = labels.get(team.id) || '추천 편성';
    const key = [tag, team.members[0].character.id, team.condition || ''].join('/');
    if (!groups.has(key)) groups.set(key, { tag, variants: [] });
    groups.get(key).variants.push(team);
  }
  return [...groups.values()];
}

function partyBrowser(game, teams, prefix, escape, profilePath) {
  if (!teams.length) return '';
  const groups = partyGroups(game, teams);
  const tags = Object.keys(categories[game] || {}).filter(tag => groups.some(g => g.tag === tag));
  const faces = new Map(), frequency = new Map();
  for (const team of teams) for (const { character } of team.members) {
    faces.set(character.id, character);
    frequency.set(character.id, (frequency.get(character.id) || 0) + 1);
  }
  const portrait = (m, size) => `<img src="${prefix + escape(m.portrait)}" alt="" loading="lazy" width="${size}" height="${size}">`;
  const names = m => [m.name, ...m.aliases].join('|');
  const options = [...faces.values()].sort((a, b) => frequency.get(b.id) - frequency.get(a.id)
    || b.released.localeCompare(a.released)).map(m =>
    `<button type="button" data-squad-person="${m.id}" data-names="${escape(names(m))}" aria-pressed="false">${portrait(m,30)}${escape(m.name)}</button>`).join('');
  const listings = groups.map(({ tag, variants }) => {
    const shared = variants[0].members.map(m => m.character.id)
      .filter(id => variants.every(t => t.members.some(m => m.character.id === id)));
    const controls = variants.length === 1 ? '' : `<div class="squad-choices" role="group" aria-label="${escape(tag)} 조합 선택">
      ${variants.map((t,i) => {
        const swaps = t.members.map(m => m.character).filter(m => !shared.includes(m.id));
        const label = swaps.map(m => m.name).join(' · ');
        return `<button type="button" data-squad-choice="${t.id}" aria-controls="squad-${t.id}" aria-pressed="${i === 0}" title="${escape(label)}" aria-label="${escape(label)} 편성">
          ${swaps.map(m => portrait(m,28)).join('')}</button>`;
      }).join('')}</div>`;
    const rows = variants.map(team => `<article id="squad-${team.id}" data-squad-id="${team.id}" data-members="${team.members.map(m => m.character.id).join(' ')}" data-title="${escape(team.name)}">
      <h3>${escape(team.name)}</h3>
      <ol style="--squad-size:${team.members.length}">${team.members.map(({character: m, role}) => `<li>
        <a href="${prefix + profilePath(game, m.id)}?formation=${team.id}#parties" data-squad-link="${m.id}">
          ${portrait(m,54)}<strong>${escape(m.name)}</strong>
        </a><small>${escape(role)}</small></li>`).join('')}</ol>
      <p>${escape(team.reason)}</p>${team.condition ? `<small>${escape(team.condition)}</small>` : ''}
      </article>`).join('');
    return `<div class="squad-family" data-squad-tag="${escape(tag)}">${rows}${controls}</div>`;
  }).join('');
  return `<section id="catalog-party" data-view-panel="party" data-squad-explorer="${teams[0].members.length}" aria-label="추천 파티">
    <div class="squad-search"><label><span class="sr-only">파티 이름 또는 캐릭터 검색</span>
      <input type="search" placeholder="캐릭터·파티 검색" data-squad-query maxlength="80" autocomplete="off"></label>
      <button type="button" data-squad-clear>초기화</button></div>
    <div class="squad-tags" role="group" aria-label="파티 유형">${tags.map(tag =>
      `<button type="button" data-squad-type="${escape(tag)}" aria-pressed="false">${escape(tag)}</button>`).join('')}</div>
    <div class="squad-members" role="group" aria-label="함께할 캐릭터 선택">${options}
      <button type="button" data-squad-more-people aria-expanded="false">더 보기</button>
    </div>
    <p class="squad-counter" data-squad-count role="status">${teams.length}개 파티</p>
    <div class="squad-list">${listings}</div>
    <button type="button" data-squad-more>파티 더 보기</button>
  </section>`;
}

module.exports = { partyBrowser, partyGroups };
