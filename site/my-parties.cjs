const { resolvePartyInvestments } = require('./party-costs.cjs');
const { parties } = require('./party-costs.json');
const { dates } = require('./hsr-release-order.json');
const { guideLineups } = require('./zzz-formation-catalog.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { guideSections } = require('./character-guide.cjs');
const { hsrCategories: categories, partyGroups: catalogGroups } = require('./party-browser.cjs');
const { facets, familyInfo, filterFields, displayTitle } = require('./party-facets.cjs');

// Forms of the playable protagonist are unlocked in-game. Do not infer this
// from rarity or from shared level costs (which also include March 7th).
const protagonistForms = {
  hsr: /^80(?:02|04|06|08|10)$/,
  genshin: /^traveler-/,
  wuwa: /^rover-/,
  silverpalace: /^detective-/,
};
const { hsrAliases } = require('./character-aliases.cjs');

const pathFor = game => `tools/${game}-parties/index.html`;
const sortRecent = (a, b) => (b.released || '').localeCompare(a.released || '') ||
  Number(!!b.limited) - Number(!!a.limited) || a.name.localeCompare(b.name, 'ko');

function starRail({ profiles, assets, hsrRoster, docs, partyGroups }) {
  const byGuide = new Map(docs.map(doc => [doc.id, doc]));
  const rarities = new Map(hsrRoster.characters.map(c => [c.id, c.rarity]));
  const roster = profiles.map(({ characterId: id, name, id: guide, released, path }) => ({
    id, name, path, portrait: assets.characters[id].path, detail: `guides/${guide}/index.html`, released: released || dates[id],
    low: rarities.get(id) === 4, aliases: [...new Set([...(byGuide.get(guide)?.tags || []), ...hsrAliases(id)])],
  }));
  const names = new Map(roster.map(row => [row.id, row.name]));
  const grouped = new Map(partyGroups.flatMap(group => group.variants.map(id => [id, group.id])));
  const teams = [];
  for (const { id, title, party } of docs) {
    if (!party) continue;
    const guide = grouped.get(id) || id;
    const base = party.members.map(member => member.id);
    const add = members => {
      if (new Set(members).size !== members.length || members.filter(key => Number(key) >= 8000).length > 1) return;
      const replacements = members.flatMap((next, i) => next === base[i] ? []
        : [names.get(base[i]) + ' → ' + names.get(next)]);
      const changed = replacements.length > 0;
      const query = [];
      if (grouped.has(id)) query.push('party=' + id);
      if (changed) query.push('lineup=' + members.join(','));
      teams.push({
        name: changed ? party.lead + ' · ' + (replacements.length === 1 ? replacements[0] : replacements.length + '명 교체') : title,
        ...(replacements.length > 1 && { condition: replacements.join(' · ') }),
        members, href: `guides/${guide}/index.html` + (query.length ? '?' + query.join('&') : ''),
        variant: changed, tag: categories[party.category], group: guide,
        ...facets('hsr',members.join('-'),members,categories[party.category],[],id),
      });
    };
    add(base);
    // A single slot can use its authored alternatives. Multiple changes need a
    // published lineup. A cartesian product would invent unsupported teams.
    for (const option of party.alternatives || []) {
      if (option.lineupOnly) continue;
      if (party.coreMemberIds.includes(option.replaces) || !base.includes(option.replaces)) continue;
      add(base.map(key => key === option.replaces ? option.id : key));
    }
    for (const lineup of party.lineups || []) add(lineup.members);
    for (const variant of resolvePartyInvestments(party, parties[id]).variants) {
      add(variant.members.map(member => member.id));
    }
  }
  return { roster, teams };
}

function zenless({ zzzRoster: { agents }, recommendations, lineups = guideLineups(agents, recommendations) }) {
  const released = agents.filter(agent => agent.releaseStatus !== 'upcoming');
  const roster = released.map(({ id, name, portrait, aliases, rank, released }) => ({
    id, name, portrait, detail: agentProfilePath(id), aliases, low: rank === 'A', released,
  }));
  const teams = lineups.map(team => {
    const members = team.members.map(member => member.agentId);
    const fields = facets('zzz',team.id,members,team.tag);
    return {
      ...fields, name:displayTitle('zzz',team.name,'',fields), members,
      tag:team.tag, group:[team.tag, members[0], '', ''].join('/'),
      href:agentProfilePath(team.guideAgent) + '?formation=' + team.id + '#' + guideSections.zzz.teams.id,
    };
  });
  return { roster, teams };
}

function registered(game, { roster, teams, entries }) {
  const paths = new Map(roster.map((character, index) => [character.id, entries[index].href]));
  const general = teams.filter(team => team.scope === 'general');
  const tags = new Map(catalogGroups(game, general).flatMap(({tag, variants}) => variants.map(team => [team.id, tag])));
  return {
    roster: roster.filter(c => c.releaseStatus !== 'upcoming').map(({ id, name, aliases, classification, released, portrait, limited }) => ({
      id, name, portrait, detail: paths.get(id), aliases, released, limited, low: ['4성', 'A급'].includes(classification.rarity?.label),
    })),
    teams: general.map(team => {
      const members = team.members.map(({ character }) => character.id);
      const tag = tags.get(team.id);
      const { key, title, ...fields } = familyInfo(game,team,tag);
      return {
        ...fields, name:displayTitle(game,title || team.name,team.members[0].character.name,fields),
        members, condition: team.condition, tag, group:key,
        href: paths.get(members[0]) + '?formation=' + team.id + '#parties',
      };
    }),
  };
}

function partyIndex(game, input) {
  const catalog = input.catalogs?.get(game);
  const source = game === 'hsr' ? starRail(input) : game === 'zzz' ? zenless(input)
    : catalog?.teams?.length ? registered(game, catalog) : null;
  if (!source?.teams.length) return null;
  const { roster, teams } = source;
  for (const person of roster) {
    if (protagonistForms[game]?.test(person.id)) person.unlock = true;
  }
  const people = new Map(roster.sort(sortRecent).map(person => [person.id, person]));
  const unique = new Map();
  for (const team of teams) {
    if (!team.members.every(id => people.has(id))) throw new Error(`${game} 편성의 미등록 멤버 · ${team.name}`);
    // Preserve order. In ZZZ in particular it can change the recipient of Quick Assist.
    const key = team.members.join(',');
    if (!unique.has(key) || unique.get(key).variant && !team.variant) unique.set(key, team);
  }
  const newest = team => team.members.reduce((date, id) => {
    const released = people.get(id).released;
    return date < released ? released : date;
  }, '');
  const rows = [...unique.values()].sort((a, b) => newest(b).localeCompare(newest(a)) || Number(!!a.variant) - Number(!!b.variant));
  return { roster, teams: rows };
}

function partyFinderTools(input) {
  const pages = input.games.map(game => ({ game, data: partyIndex(game.id, input) })).filter(row => row.data);
  return pages.map(({ game, data }) => ({
    id: game.id + '-parties', game: game.id, title: game.name + ' 내 파티 찾기', hubHint: '보유 캐릭터로 조합 찾기',
    summary: '보유 캐릭터로 가능한 편성과 한 명만 더 필요한 편성을 찾습니다.',
    tags: ['내 파티', '마지막 한 자리', '영입 비교', '가상 영입', '보유 캐릭터', '조합', '한 명 부족', '보유 파티', '추천 편성', ...(game.searchNames || [game.name])],
    images: [game.image], module: 'my-parties', partyData: data,
    render: ({ escape, prefix }) => renderFinder(game, data, pages.map(row => row.game), escape, prefix),
  }));
}

function renderFinder(game, { roster, teams }, games, escape, prefix) {
  const shortcuts = games.map(item => `<a href="${prefix}${pathFor(item.id)}"${game === item ? ' aria-current="page"' : ''} aria-label="${escape(item.name)}">
        <img src="${prefix}${escape(item.image)}" alt="" width="30" height="30">${escape(item.compact || item.name)}</a>`).join('');
  const low = ['zzz', 'nte'].includes(game.id) ? 'A급' : '4성';
  const choices = roster.map(row => `<button type="button" data-own-id="${escape(row.id)}" data-detail="${prefix}${escape(row.detail)}" data-search="${escape([row.name, ...(row.aliases || [])].join('|'))}"${row.low ? ' data-low' : ''}${row.unlock ? ' data-unlock' : ''} aria-pressed="false">
    <img src="${prefix}${escape(row.portrait)}" alt="" width="52" height="52" loading="lazy"><span>${escape(row.name)}</span></button>`).join('');
  const data = JSON.stringify(teams).replace(/</g, '\\u003c');
  const tags = [...new Set(teams.map(team => team.tag).filter(Boolean))];
  const filters = filterFields(teams, roster, escape, 'find');
  return `<div class="finder" data-party-finder="${game.id}" data-base="${prefix}">
    <header class="finder-title">
      <h1>내 파티 찾기</h1>
      <a class="text-link" data-catalog-return href="${prefix}games/${game.id}/index.html">← ${escape(game.compact || game.name)} 자료실</a>
    </header>
    <nav class="finder-games" aria-label="파티 찾기 게임 선택">${shortcuts}</nav>
    <noscript>파티를 찾으려면 자바스크립트를 켜 주세요.</noscript>
    <div class="finder-columns">
      <details class="finder-pick" data-owned-picker open>
        <summary>보유 캐릭터 <strong data-owned-count>0 / ${roster.length}</strong></summary>
        <div class="finder-pick-body">
          <label class="finder-search"><span class="sr-only">캐릭터 이름 또는 초성 검색</span>
            <input type="search" data-owned-search autocomplete="off" placeholder="이름 또는 초성 검색" maxlength="80"></label>
          <div class="finder-actions">
            <button type="button" data-owned-only aria-pressed="false">선택만</button>
            ${roster.some(row => row.low) ? `<button type="button" data-owned-low>+ ${low} 전체</button>` : ''}
            <button type="button" data-owned-reset aria-label="현재 게임의 보유 선택 모두 해제">선택 해제</button>
          </div>
          <span class="sr-only" id="picker-keys">방향키로 이동하고 스페이스로 선택하세요.</span>
          <div class="finder-grid" role="group" aria-label="보유한 캐릭터 선택" aria-describedby="picker-keys" tabindex="-1">${choices}
            <p hidden data-owned-empty>검색 결과가 없습니다.</p>
          </div>
          <div class="finder-save"><span data-owned-note role="status">이 기기</span>
            <button type="button" data-owned-undo hidden>실행 취소</button>
            <button type="button" data-show-teams>결과 보기</button></div>
        </div>
      </details>
      <section class="finder-results" aria-label="추천 편성">
        <div class="finder-tabs finder-modes" role="group" aria-label="파티 찾기 방식">
          <button type="button" data-finder-mode="basic" aria-pressed="true">내 편성</button>
          <button type="button" data-finder-mode="slot" aria-pressed="false">한 자리</button>
          <button type="button" data-finder-mode="compare" aria-pressed="false">영입 비교</button>
        </div>
        <div class="finder-result-tools finder-strategies team-facets">${filters}</div>
        <div data-basic-finder>
        <div class="finder-result-tools">
          <label>필수 멤버<select data-find-with><option value="">지정 안 함</option></select></label>
          <button type="button" data-add-member aria-label="필수 멤버 추가" hidden>추가</button>
          <button type="button" data-clear-member hidden>해제</button>
        </div>
        <div data-extra-members></div>
        <div class="finder-tabs" role="group" aria-label="편성 조건">
          ${[['ready','보유만'],['near','한 명 부족'],['all','보유 우선']].map(([id, title]) =>
            `<button type="button" data-party-state="${id}" aria-pressed="false">${title} <span>0</span></button>`).join('')}
        </div>
        </div>
        <div data-slot-finder hidden>
          <label class="finder-owned-slots"><input type="checkbox" data-slot-owned> 보유만</label>
          <div class="finder-options">${teams[0].members.slice(1).map((_, i) =>
            `<label>고정 ${i+1}<select data-pin-member></select></label>`).join('')}</div>
          <button type="button" data-pin-transfer hidden></button>
          <div class="finder-candidates" role="group" aria-label="마지막 한 자리" data-slot-list></div>
        </div>
        <div data-compare-finder hidden>
          <button type="button" data-compare-context class="text-link" hidden></button>
          <div class="finder-options">${['A','B'].map(key =>
            `<label>후보 ${key}<select data-trial-pick></select></label>`).join('')}</div>
          <div class="finder-candidates trial-picks" role="group" aria-label="영입 시 추가되는 편성" data-trial-list></div>
          <div class="finder-pair" role="group" aria-label="두 명 영입 결과" hidden data-trial-pair>
            <button type="button" aria-pressed="false" data-pair-view="all"></button>
            <button type="button" aria-pressed="false" data-pair-view="together"></button>
          </div>
          <a class="text-link" data-trial-draw href="../gacha/index.html?game=${game.id}">뽑기 계산 →</a>
        </div>
        <p class="finder-summary" role="status" data-found-summary></p>
        <div data-found-list></div>
        <button type="button" class="finder-more" data-more-teams hidden>더 보기</button>
      </section>
    </div>
    <script type="application/json" data-party-index>${data}</script>
  </div>`;
}
module.exports = { partyIndex, partyFinderTools };
