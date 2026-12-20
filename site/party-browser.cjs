const categories = require('./party-categories.json');
const { squadRows } = require('./party-browser.js');
const { partyFilters } = require('./game-catalog.cjs');
const rotations = require('./verified-rotations.json');

const hsrCategories = {
  dot: '지속 피해', followup: '추가 공격', elation: '환락', remembrance: '기억',
  hp: 'HP 소모', break: '격파', hypercarry: '하이퍼캐리',
};

// Star Rail has standalone guides. Keep the published guide (including its
// selected dealer) as the family and consume the same exact rows as the finder.
function starRailGroups(guides, docs, index, prefix) {
  const byId = new Map(docs.filter(d => d.party).map(d => [d.id, d.party]));
  const people = new Map(index.roster.map(person => [person.id, person]));
  const rowsByGuide = new Map();
  for (const team of index.teams) {
    if (!rowsByGuide.has(team.group)) rowsByGuide.set(team.group, []);
    rowsByGuide.get(team.group).push(team);
  }
  return guides.map(doc => {
    const variants = [];
    const rows = rowsByGuide.get(doc.id) || [];
    for (const id of doc.partyGroup?.variants || [doc.id]) {
      const party = byId.get(id);
      for (const team of rows) {
        const params = new URLSearchParams(team.href.split('?')[1] || '');
        if ((params.get('party') || doc.id) !== id) continue;
        const swaps = team.members.flatMap((member, i) =>
          party.members[i].id === member ? [] : [{ slot: party.members[i], member }]);
        const names = team.members.map(key => people.get(key).name);
        const guide = prefix + team.href;
        let label = team.condition || '';
        if (swaps.length === 1) {
          const { slot, member } = swaps[0];
          params.delete('lineup');
          params.set('member', member);
          params.set('slot', slot.id);
          label = slot.name + ' 대체 · ' + people.get(member).name;
        }
        variants.push({
          id: team.members.join('-'), members: team.members, lead: party.coreMemberIds[0],
          name: doc.partyGroup ? party.lead + ' · ' + doc.title : doc.title,
          roles: team.members.map((member, i) => {
            const original = party.members[i];
            return original.id === member ? original.role : original.name + ' 대체';
          }),
          search: [doc.title, party.lead, ...names].join(' '), label,
          href: swaps.length === 1 ? guide.split('?')[0] + '?' + params : guide,
          guide,
        });
      }
    }
    if (!variants.length) throw new Error('파티 찾기와 일치하는 편성이 없습니다. ' + doc.id);
    variants.sort((a, b) => Number(!!a.label) - Number(!!b.label));
    return { tag: hsrCategories[doc.party.category], variants };
  });
}

function partyKey(tag, lead, condition) {
  return [tag, lead, condition || ''].join('/');
}

// These are navigation shortcuts only. Keep each guide's actual strategy
// and its complete lineup intact, including hybrids such as 격파 + 지원.
const roleTags = {
  '격파': ['격파 + 지원', '이중 격파', '격파 연계', '결산 · 이중 격파'],
  '이상': ['3이상', '이상 연계', '풍화·난류', '레미엘 하이퍼캐리'],
  '지원': ['격파 + 지원', '무격파 2지원', '장막 공급', '피해 지원 연계', '명파 · 관입 지원'],
  '단조': ['단조 · 예리·절상 지원', '더블 단조'],
};
function rolesFor(tag) {
  const roles = Object.keys(roleTags).filter(key => roleTags[key].includes(tag));
  return roles.length ? roles : ['특화'];
}
function roleOptions(tags, escape) {
  return tags.map(tag => `<option data-roles="${rolesFor(tag).join(' ')}">${escape(tag)}</option>`).join('');
}
function roles(tags) {
  const found = new Set(tags.flatMap(rolesFor));
  return [...Object.keys(roleTags), '특화'].filter(role => found.has(role));
}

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
    const key = partyKey(tag, team.members[0].character.id, team.condition);
    if (!groups.has(key)) groups.set(key, { tag, variants: [] });
    groups.get(key).variants.push(team);
  }
  return [...groups.values()];
}

function partyBrowser(game, teams, prefix, escape, profilePath, section = 'parties', beforeFilters = '', starRail = null) {
  if (!teams.length) return '';
  const groups = starRail ? starRailGroups(starRail.guides, starRail.docs, starRail.index, prefix) : partyGroups(game, teams);
  const tags = starRail ? Object.values(hsrCategories).filter(tag => groups.some(g => g.tag === tag))
    : categories[game] ? Object.keys(categories[game]).filter(tag => groups.some(g => g.tag === tag))
    : [...new Set(groups.map(group => group.tag))];
  const faces = new Map(), frequency = new Map();
  const roster = starRail && new Map(starRail.index.roster.map(row => [row.id, row]));
  for (const team of teams) for (const slot of team.members) {
    const character = starRail ? roster.get(slot) : slot.character;
    faces.set(character.id, character);
    frequency.set(character.id, (frequency.get(character.id) || 0) + 1);
  }
  const portrait = (m, size) => `<img src="${prefix + escape(m.portrait)}" alt="" loading="lazy" width="${size}" height="${size}">`;
  const names = m => [m.name, ...(m.aliases || [])].join('|');
  const options = [...faces.values()].sort((a, b) => frequency.get(b.id) - frequency.get(a.id)
    || b.released.localeCompare(a.released)).map(m =>
    `<button type="button" data-squad-person="${m.id}" data-names="${escape(names(m))}" aria-pressed="false">${portrait(m,30)}${escape(m.name)}</button>`).join('');
  const people = Object.fromEntries([...faces].map(([id, person]) => [id, {
    name: person.name, portrait: prefix + person.portrait, href: prefix + (starRail ? person.detail : profilePath(game, id)),
  }]));
  const rows = starRail ? groups : groups.map(group => ({
    tag: group.tag, variants: group.variants.map(({ id, name, members, reason, condition }) => ({
      id, name, members: members.map(m => m.character.id), roles: members.map(m => m.role), reason, condition,
      ...(Object.hasOwn(rotations[game] || {}, id) && members[0].character.skills?.skills?.length
        && !members[0].character.skills.flows?.length && { flow: true }),
    })),
  }));
  // Hundreds of Zenless formations would duplicate thousands of portraits on the character page.
  const deferred = game === 'zzz' || !!starRail;
  const filters = game === 'zzz' ? roles(tags).map(role =>
    `<button type="button" data-squad-role="${role}" aria-pressed="false">${role}</button>`) : tags.map(tag =>
    `<button type="button" data-squad-type="${escape(tag)}"${starRail ? ` data-hsr-category="${Object.keys(hsrCategories).find(key => hsrCategories[key] === tag)}"` : ''} aria-pressed="false">${escape(tag)}</button>`);
  const strategy = game === 'zzz' ? `<label class="squad-strategy">세부 운용<select data-squad-strategy>
    <option value="">전체 운용</option>${roleOptions(tags,escape)}</select></label>` : '';
  const listings = rows.map(group => `<div class="squad-family" data-squad-tag="${escape(group.tag)}"${starRail ? ` data-party-variants="${escape(JSON.stringify(group.variants))}"` : ''}>${starRail ? '<small data-party-match hidden></small>' : deferred ? '' : squadRows(group, people, section)}</div>`).join('');
  const index = deferred ? `<script type="application/json" data-squad-rows>${JSON.stringify({ people, ...(!starRail && { rows }), section }).replace(/</g, '\\u003c')}</script>` : '';
  return `<section id="catalog-party" data-view-panel="party" data-squad-explorer="${teams[0].members.length}" aria-label="추천 파티"${deferred ? ' hidden' : ''}>
    ${beforeFilters}${partyFilters(filters.join(''), 'data-squad-query')}${strategy}
    <div class="squad-picks">
      <div class="squad-members" id="squad-members" role="group" aria-label="함께할 캐릭터 선택">${options}</div>
      <button type="button" data-squad-more-people aria-controls="squad-members" aria-expanded="false">더 보기</button>
    </div>
    <div class="party-results"><p class="result-count" data-squad-count role="status">${groups.length}묶음 · ${teams.length}편성</p>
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
  const entries = [], groups = [];
  for (const [group, { tag, variants }] of partyGroups(game.id, teams).entries()) {
    for (const { name, members } of variants) {
      const ids = members.map(({ character }) => {
        people[character.id] = [character.name, ...(character.aliases || [])].join('|');
        return character.id;
      });
      entries.push([tag + '|' + name, ...ids]);
      groups.push(group);
    }
  }
  return { people, entries, groups, labels: [...(game.searchNames || [game.name]), '파티', '편성'] };
}

module.exports = { partyBrowser, partyGroups, partyKey, rolesFor, roles, roleOptions, searchParties, hsrCategories, starRailGroups };
