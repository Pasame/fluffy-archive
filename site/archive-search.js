// Supplements the static search list. All destinations come from the build, never from a query URL.
window.ArchiveSearch = (catalog, normalize, onChange, entries, matchesQueryText) => {
  const get = name => catalog.querySelector('[data-' + name + ']');
  const { games, gear } = JSON.parse(get('search-index').textContent);
  const lookup = new Map(games.map(game => [game.id, game]));
  const compact = text => normalize(text).replace(/:/g, '');
  const aliases = games.flatMap(game => [...game.searchNames, ...({
    hsr: ['스타레일', '붕괴 스타레일'], zzz: ['젠레스', '젠존'], silverpalace: ['실버팰리스'],
  }[game.id] || [])].map(name => [compact(name), game.id])).sort((a, b) => b[0].length - a[0].length);
  let equipment;
  const start = get('search-start');
  const leading = get('search-leading');
  const recovery = get('search-recover');
  const query = get('query');
  const filter = get('game-filter');
  const type = get('type-filter');
  const node = (tag, name, label) => {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (label) el.textContent = label;
    return el;
  };
  function source(text, href, filename, className = '') {
    const link = node('a', className);
    link.href = href;
    link.dataset.searchLink = '';
    if (filename) {
      const img = node('img');
      img.src = '../' + filename;
      img.width = img.height = 40;
      img.alt = '';
      link.append(img);
    }
    link.append(node('span', '', text));
    return link;
  }
  function recent() {
    const recent = get('search-recent');
    recent.replaceChildren();
    let visits;
    try { visits = JSON.parse(localStorage.getItem('fluffy-recent-guides-v1')); } catch { return; }
    if (!Array.isArray(visits)) return;
    const people = new Map(entries.filter(card=>card.dataset.kind === 'character')
      .map(card => [card.getAttribute('href').slice(3).split(/[?#]/)[0], card]));
    for (const path of visits.slice(0, 6)) {
      const card = people.get(path);
      if (!card) continue;
      const title = card.dataset.searchName;
      const link = source(title, '../' + path, card.querySelector('.doc-avatar').getAttribute('src').slice(3));
      link.append(node('small', '', lookup.get(card.dataset.game).label));
      recent.append(link);
    }
    if (recent.childElementCount) recent.prepend(node('h2', '', '최근 본 캐릭터'));
  }
  recent();
  window.addEventListener('pageshow', event => { if (event.persisted) recent(); });

  function parse(input, selected, kind) {
    const raw = input.trim();
    const needle = compact(raw);
    const found = aliases.find(([alias]) => needle.startsWith(alias));
    const id = found?.[1] || selected;
    let remaining = raw;
    if (found) {
      // Keep word separators and mixed Hangul initials after removing the game name.
      let index = 0;
      while (index < raw.length && compact(raw.slice(0, index)) !== found[0]) index++;
      remaining = raw.slice(index).replace(/^[\s:·]+/, '');
    }
    return { raw, game: id, remaining, selected, kind, conflict: !!selected && selected !== id };
  }
  function offer(label, act, focus) {
    const button = node('button', 'small-action', label);
    button.type = 'button';
    button.addEventListener('click', () => { act(); onChange(); focus.focus(); });
    recovery.append(button);
  }
  function render({ raw, game, remaining, selected, kind, conflict }, first, count) {
    start.hidden = !first;
    leading.replaceChildren();
    recovery.replaceChildren();
    const term = normalize(remaining);
    if (term && !conflict && (!kind || kind === 'tool')) {
      const code = ['리딤', '리딤코드', '쿠폰', '쿠폰코드', '교환코드'].includes(term);
      if (code || ['일정', '일정표', '달력', '캘린더'].includes(term)) {
        const label = (game ? lookup.get(game).label + ' ' : '') + (code ? '리딤코드' : '게임 일정');
        const params = game ? '?' + (code ? 'redeem' : 'schedule') + '=' + game : '';
        leading.append(source(label + ' 보기 →', '../index.html' + params + (code ? '#redeem-codes' : '#calendar-title'),
          lookup.get(game)?.image || 'site/favicon.svg', 'search-action'));
      }
    }
    const results = [];
    if (!conflict && (kind === 'equipment' || term && (!kind || kind === 'tool'))) {
      equipment ??= gear.map(row=>({ term:normalize(row[1]), row }));
      for (const entry of equipment) {
        if ((game && game !== entry.row[0]) || !matchesQueryText(entry.term,term)) continue;
        results.push(entry);
      }
      results.sort((a,b)=>Number(b.term === term)-Number(a.term === term));
    }
    if (!count && !leading.childElementCount && !results.length) {
      if (selected && raw) offer((conflict ? lookup.get(game).label : '다른 게임') + '에서 찾기',
        () => { filter.value = ''; }, query);
      if (raw && (selected || kind)) offer((selected ? lookup.get(selected).label + ' 유지 · ' : '') + '검색어 지우기',
        () => { query.value = ''; }, query);
      if (kind) offer('모든 종류에서 찾기', () => { type.value = ''; }, type);
    }
    return { results, shortcuts:leading.childElementCount };
  }
  function gearCard({row:[id, name, key, image, category, matches]}) {
        const row = node('section', 'search-action gear-hit');
        const header = node('div');
        const label = node('small','', lookup.get(id).name + ' · ' + category);
        const logo = node('img');
        logo.src = '../' + lookup.get(id).image;
        logo.alt = '';
        logo.width = logo.height = 20;
        label.prepend(logo);
        header.append(label,node('strong', '', name));
        const img = node('img');
        img.loading = 'lazy';
        img.src = '../' + image;
        img.width = img.height = 52;
        img.alt = '';
        const href = '../tools/' + id + '-equipment/index.html?equipment=' + encodeURIComponent(key);
        row.append(img, header, source(matches ? '추천 캐릭터 ' + matches + '명 →' : '장비 효과 →', href));
        return row;
  }
  return { parse, render, gearCard };
};
