const categories = require('./party-categories.json');
const { squadRows } = require('./party-browser.js');
const { partyFilters } = require('./game-catalog.cjs');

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
    const tag = team.tag || labels.get(team.id) || '추천 편성';
    const key = [tag, team.members[0].character.id, team.condition || ''].join('/');
    if (!groups.has(key)) groups.set(key, { tag, variants: [] });
    groups.get(key).variants.push(team);
  }
  return [...groups.values()];
}

function partyBrowser(game, teams, prefix, escape, profilePath, section = 'parties', beforeFilters = '') {
  if (!teams.length) return '';
  const groups = partyGroups(game, teams);
  const tags = categories[game] ? Object.keys(categories[game]).filter(tag => groups.some(g => g.tag === tag))
    : [...new Set(groups.map(group => group.tag))];
  const faces = new Map(), frequency = new Map();
  for (const team of teams) for (const { character } of team.members) {
    faces.set(character.id, character);
    frequency.set(character.id, (frequency.get(character.id) || 0) + 1);
  }
  const portrait = (m, size) => `<img src="${prefix + escape(m.portrait)}" alt="" loading="lazy" width="${size}" height="${size}">`;
  const names = m => [m.name, ...(m.aliases || [])].join('|');
  const options = [...faces.values()].sort((a, b) => frequency.get(b.id) - frequency.get(a.id)
    || b.released.localeCompare(a.released)).map(m =>
    `<button type="button" data-squad-person="${m.id}" data-names="${escape(names(m))}" aria-pressed="false">${portrait(m,30)}${escape(m.name)}</button>`).join('');
  const people = Object.fromEntries([...faces].map(([id, person]) => [id, {
    name: person.name, portrait: prefix + person.portrait, href: prefix + profilePath(game, id),
  }]));
  const rows = groups.map(group => ({
    tag: group.tag, variants: group.variants.map(({ id, name, members, reason, condition }) => ({
      id, name, members: members.map(m => m.character.id), roles: members.map(m => m.role), reason, condition,
    })),
  }));
  // Hundreds of Zenless formations would duplicate thousands of portraits on the character page.
  const deferred = game === 'zzz';
  const listings = rows.map(group => `<div class="squad-family" data-squad-tag="${escape(group.tag)}">${deferred ? '' : squadRows(group, people, section)}</div>`).join('');
  const index = deferred ? `<script type="application/json" data-squad-rows>${JSON.stringify({ people, rows, section }).replace(/</g, '\\u003c')}</script>` : '';
  return `<section id="catalog-party" data-view-panel="party" data-squad-explorer="${teams[0].members.length}" aria-label="추천 파티"${deferred ? ' hidden' : ''}>
    ${beforeFilters}${partyFilters(tags.map(tag =>
      `<button type="button" data-squad-type="${escape(tag)}" aria-pressed="false">${escape(tag)}</button>`).join(''), 'data-squad-query')}
    <div class="squad-picks">
      <div class="squad-members" id="squad-members" role="group" aria-label="함께할 캐릭터 선택">${options}</div>
      <button type="button" data-squad-more-people aria-controls="squad-members" aria-expanded="false">더 보기</button>
    </div>
    <div class="party-results"><p class="result-count" data-squad-count role="status">${teams.length}개 파티</p>
      <button type="button" data-squad-clear hidden>초기화</button>
    </div>
    <div class="squad-list">${listings}</div>${index}
    <button type="button" data-squad-more>파티 더 보기</button>
  </section>`;
}

// Keep per-lineup search terms separate. Two incompatible variants must
// never match just because they belong to the same team or the same game.
function searchParties(game, teams) {
  const people = {};
  const entries = [];
  for (const { tag, variants } of partyGroups(game.id, teams)) {
    for (const { name, members } of variants) {
      const ids = members.map(({ character }) => {
        people[character.id] = [character.name, ...(character.aliases || [])].join('|');
        return character.id;
      });
      entries.push([tag + '|' + name, ...ids]);
    }
  }
  return { people, entries, labels: [game.name, game.short, game.compact, '파티', '편성'].filter(Boolean) };
}

module.exports = { partyBrowser, partyGroups, searchParties };
