(() => {
  // A matching Arc type only grants equipability. Reassign from that
  // character's own recommendations and keep their specific reasons.
  function arcOptions(items, people, chosen) {
    if (chosen?.kind !== 'weapon' || !Array.isArray(chosen.compatible)) return [];
    const released = chosen.matches.filter(m => !people[m.character].status);
    if (released.length < 2) return [];
    return released.map(({ character, recommendations }) => {
      const choices = items.flatMap(item => {
        if (item === chosen || item.id === chosen.id || item.kind !== 'weapon' || !Array.isArray(item.compatible)) return [];
        const other = item.matches.find(m => m.character === character);
        return other ? [{ id: item.id, name: item.name, image: item.image, reason: other.recommendations[0].name }] : [];
      });
      return { character, name: people[character].name, reason: recommendations[0].name, choices };
    });
  }
  if (typeof module !== 'undefined') module.exports = { arcOptions };
  if (typeof document === 'undefined') return;
  const root = document.querySelector('[data-equipment-tool]');
  if (!root) return;

  const get = id => root.querySelector(`[data-equipment-${id}]`);
  const { items, pickupPreviews = [], characters, categories, resultLabel = '추천 캐릭터' } = JSON.parse(get('data').textContent);
  const query = get('query');
  const filters = [...root.querySelectorAll('[data-equipment-filter]')];
  const buttons = new Map([...root.querySelectorAll('[data-equipment-item]')]
    .map(button => [button.dataset.equipmentItem, button]));
  for (const preview of pickupPreviews) buttons.set(preview.id, get(`preview="${preview.id}"`));
  const title = get('results-title');
  const portrait = get('portrait');
  const list = get('matches');
  const reset = get('reset');
  const back = get('return');
  const options = get('options');
  const recommended = get('recommended');
  const byCharacter = get('by-character');
  const queryHint = query.placeholder;
  const upcoming = get('upcoming');
  const compatible = get('compatible');
  const relocation = get('reassign');
  const currentGame = root.querySelector('[data-equipment-game][aria-current]')?.dataset?.equipmentGame;
  const memoryKey = game => 'fluffy-gear-query:' + game;
  // Restore only search fields on game switches. A shared URL always takes precedence.
  function updateSwitches() {
    if (!currentGame) return;
    for (const link of root.querySelectorAll('[data-equipment-game]:not([aria-current])')) {
      try {
        const saved = new URLSearchParams(sessionStorage.getItem(memoryKey(link.dataset.equipmentGame)) || '');
        const target = new URL(link.href);
        target.search = '';
        for (const key of ['q', 'kind', 'equipment', 'recommended', 'by']) {
          if (saved.has(key)) target.searchParams.set(key, saved.get(key).slice(0, 120));
        }
        link.href = target.href;
      } catch { /* Game links also work without session storage. */ }
    }
  }
  const normalize = text => text.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const initials = text => text.replace(/[가-힣]/g, syllable => syllable.normalize('NFD')[0]);
  const keywords = values => [...new Set(values.filter(Boolean).map(normalize).flatMap(name => [name, initials(name)]))];
  const people = Object.values(characters);
  const names = new Map(people.map(p => [p.id, keywords([p.name, ...(p.aliases || [])])]));
  // The same recipient must meet both filters, even on gear shared by a
  // released character and an upcoming one with a matching name.
  const recipientMatches = ({ character }, term) => (!recommended?.checked || !characters[character].status)
    && (!term || names.get(character).some(name => name.includes(term)));
  const searchableItems = [...items, ...pickupPreviews].map(item => ({
    item,
    terms: keywords([item.name, ...(item.aliases || [])]),
    owners: item.owner ? keywords([item.owner, ...(item.ownerAliases || [])]) : [],
    button: buttons.get(item.id),
  }));
  // Only a shared guide URL represents the same build. Never mix parts across
  // presets or treat every weapon × set pairing as a tested recommendation.
  const builds = new Map();
  for (const item of items) {
    if (!['cavern', 'planar', 'disc', 'set', 'cartridge'].includes(item.kind)) continue;
    for (const { character, recommendations } of item.matches) {
      if (!builds.has(character)) builds.set(character, new Map());
      const map = builds.get(character);
      for (const { name, suffix, detail } of recommendations) {
        if (!map.has(suffix)) map.set(suffix, { name, suffix, sets: [] });
        if (['cavern', 'planar', 'disc'].includes(item.kind)) map.get(suffix).sets.push([item.name, detail, item.image]);
      }
    }
  }
  let kind = '';
  let selected;
  let visible = [];
  let previewId;

  function saveSelection() {
    if (!window.location?.href || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      for (const [key, value] of [['q', query.value.slice(0, 80)], ['kind', kind], ['equipment', selected?.id],
        ['recommended', recommended?.checked ? '1' : ''], ['by', byCharacter?.checked ? 'character' : '']]) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
      if (currentGame) sessionStorage.setItem(memoryKey(currentGame), url.search);
    } catch { /* Search remains usable when static file history is restricted. */ }
  }

  function restoreSelection(keepQuery = false) {
    let params;
    try { params = window.location?.href && new URL(window.location.href).searchParams; }
    catch { /* Browser history is not required for equipment search. */ }
    if (params) {
      if (!keepQuery) query.value = (params.get('q') || '').slice(0, 80);
      if (recommended) recommended.checked = params.get('recommended') === '1';
      if (byCharacter) byCharacter.checked = params.get('by') === 'character';
      const requestedKind = params.get('kind');
      previewId = params.get('equipment');
      setKind(Object.hasOwn(categories, requestedKind) ? requestedKind : '');
      const item = visible.find(option => option.item.id === params.get('equipment'))?.item;
      show(item);
      if (keepQuery || currentGame) saveSelection();
    } else filter();
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function addBuilds(card, item, profile, recommendations) {
    if (profile.consoleBuilds && item.kind === 'weapon') return;
    const map = builds.get(profile.id);
    if (!map) return;
    const weapon = ['weapon', 'engine', 'cone'].includes(item.kind);
    const relevant = weapon ? [...map.values()] : recommendations.map(row => map.get(row.suffix)).filter(Boolean);
    if (!relevant.length) return;
    const details = element('details', 'gear-parts');
    details.append(element('summary', '', weapon ? '캐릭터 세팅 보기' : '세트 구성·부위 보기'));
    for (const { name, suffix, sets } of relevant) {
      if (weapon || relevant.length > 1) {
        const link = element('a', 'text-link', name);
        link.href = profile.href + suffix;
        link.dataset.equipmentLink = [item.id, profile.id, 'parts', suffix].join(':');
        details.append(link);
      }
      const pieces = element('ul');
      for (const [label, stat, image] of [...sets, ...(profile.buildSlots?.[suffix] || [])]) {
        const row = element('li');
        if (image) {
          const picture = element('img');
          picture.srcset = globalThis.ArchivePreview?.(image) || '';
          picture.src = image;
          picture.alt = '';
          picture.width = picture.height = 30;
          picture.loading = 'lazy';
          row.append(picture);
        }
        const caption = element('span', '', label);
        caption.append(element('strong', '', stat));
        row.append(caption);
        pieces.append(row);
      }
      details.append(pieces);
    }
    card.append(details);
  }

  function resultCard(item, { character, recommendations }) {
    const profile = characters[character];
    const card = element('li', 'equipment-match');
    card.dataset.equipmentCharacter = character;
    const heading = element('h3');
    const guide = element('a', 'equipment-character');
    guide.href = profile.href + recommendations[0].suffix;
    guide.dataset.equipmentLink = [item.id, character, 'profile'].join(':');
    const portrait = element('img');
    portrait.srcset = globalThis.ArchivePreview?.(profile.image) || '';
    portrait.src = profile.image;
    portrait.alt = '';
    portrait.width = 52;
    portrait.height = 52;
    portrait.loading = 'lazy';
    const identity = element('span', '', profile.name);
    if (profile.status) identity.append(element('small', 'equipment-character-status', profile.status));
    guide.append(portrait, identity);
    heading.append(guide);
    const links = element('ul', 'equipment-recommendations');
    for (const [index, recommendation] of recommendations.entries()) {
      const entry = element('li');
      const link = element('a', '', recommendation.name);
      link.href = profile.href + recommendation.suffix;
      link.dataset.equipmentLink = [item.id, character, 'recommendation', index].join(':');
      const detail = item.kind === 'cone' && !item.owner
        ? ['공용', recommendation.detail].filter(Boolean).join(' · ') : recommendation.detail;
      if (detail) link.append(element('small', '', detail));
      entry.append(link);
      links.append(entry);
    }
    card.append(heading, links);
    addBuilds(card, item, profile, recommendations);
    return card;
  }

  function extraSection(section, label, rows) {
    if (!section) return;
    section.hidden = !rows.length;
    section.open = false;
    section.querySelector('summary').textContent = `${label} · ${rows.length}명`;
    section.querySelector('ul').replaceChildren(...rows);
  }

  function compareArcs(item, preferred) {
    if (!relocation) return;
    const people = arcOptions(items, characters, item);
    relocation.hidden = !people.some(row => row.choices.length);
    relocation.open = false;
    if (relocation.hidden) return;
    const keep = relocation.querySelector('[data-arc-keep]');
    const move = relocation.querySelector('[data-arc-move]');
    const next = relocation.querySelector('[data-arc-next]');
    const result = relocation.querySelector('[data-arc-change]');
    function fill(control, choices, value) {
      control.replaceChildren(...choices.map(choice => new Option(choice.name, choice.id || choice.character)));
      if (choices.some(c => (c.id || c.character) === value)) control.value = value;
    }
    function change() {
      const member = people.find(p => p.character === move.value);
      const other = member.choices.find(arc => arc.id === next.value);
      const entry = (label, arc, reason) => {
        const row = element('div');
        const icon = element('img');
        icon.srcset = globalThis.ArchivePreview?.(arc.image) || '';
        icon.src = arc.image;
        icon.alt = '';
        icon.width = icon.height = 36;
        const copy = element('span');
        copy.append(element('strong', '', label + ' · ' + arc.name), element('small', '', reason));
        row.append(icon, copy);
        return row;
      };
      result.replaceChildren(entry('교체 전', item, member.reason), entry('교체 후', other, other.reason));
    }
    function chooseMember() {
      fill(next, people.find(p => p.character === move.value).choices, next.value);
      change();
    }
    function chooseHolder() {
      fill(move, people.filter(p => p.character !== keep.value && p.choices.length), move.value);
      chooseMember();
    }
    const holders = people.filter(p => people.some(other => other.character !== p.character && other.choices.length));
    fill(keep, holders, preferred);
    keep.onchange = chooseHolder;
    move.onchange = chooseMember;
    next.onchange = change;
    chooseHolder();
  }

  function show(item) {
    buttons.get(selected?.id)?.setAttribute('aria-pressed', 'false');
    selected = item;
    buttons.get(item?.id)?.setAttribute('aria-pressed', 'true');
    title.textContent = item?.name || resultLabel;
    if (portrait) {
      portrait.hidden = !item?.image;
      if (item?.image) {
        portrait.srcset = globalThis.ArchivePreview?.(item.image) || '';
        portrait.src = item.image;
      }
    }
    back.hidden = !item;
    const term = byCharacter?.checked && normalize(query.value);
    const matches = (item?.matches || []).filter(row => recipientMatches(row, term));
    const released = matches.filter(row => !characters[row.character].status);
    const announced = matches.filter(row => characters[row.character].status);
    const count = get('result-count');
    count.textContent = item
      ? [categories[item.kind], item.detail, item.pickupOnly ? '' : released.length ? `${resultLabel} ${released.length}명` :
        announced.length ? '미출시 정보만 있음' : '확인된 추천 없음',
        item.effect].filter(Boolean).join(' · ')
      : '장비를 선택해 주세요.';
    if (item?.rarity) {
      const stars = element('span', 'character-stars', '★'.repeat(item.rarity));
      stars.setAttribute('role', 'img');
      stars.setAttribute('aria-label', `${item.rarity}성`);
      if (count.prepend) count.prepend(stars, ' ');
      else count.append(stars);
    }
    list.replaceChildren(...released.map(match => resultCard(item, match)));
    compareArcs(item, released[0]?.character);
    extraSection(upcoming, '미출시', announced.map(match => resultCard(item, match)));
    if (upcoming && !released.length && announced.length) upcoming.open = true;
    const others = compatible && item?.weaponType && !term ? people.filter(p => p.weaponType === item.weaponType && !p.status &&
      !item.matches.some(row => row.character === p.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko')) : [];
    const label = item?.kind === 'cone' ? '같은 운명의 길' : item?.kind === 'engine' ? '같은 특성' : '장착 가능';
    extraSection(compatible, label + ' · 추천 외', others.map(p => {
      const row = element('li');
      const link = element('a', 'text-link', p.name);
      link.href = p.href;
      link.dataset.equipmentLink = [item.id, p.id, 'compatible'].join(':');
      row.append(link);
      return row;
    }));
    if (currentGame === 'nte') root.dispatchEvent?.(new CustomEvent('equipment-selected', { detail: item?.id }));
  }

  function filter(recipientsChanged = false) {
    const term = normalize(query.value);
    if (byCharacter) {
      query.placeholder = byCharacter.checked ? resultLabel + ' 이름 · 초성' : queryHint;
      get('query-label').textContent = query.placeholder;
    }
    visible = [];
    const preferred = [];
    let unreleased = 0, effectOnly = 0, pickupOnly = 0;
    for (const { item, terms, owners, button } of searchableItems) {
      const ownerMatch = !byCharacter?.checked && !!term && owners.some(name => name.includes(term));
      // A pickup alone doesn't establish a gear recommendation. It can only be
      // found by its explicit link or exact name, never by an inferred owner.
      const recipients = byCharacter?.checked && term
        ? item.matches.filter(row => names.get(row.character).some(name => name.includes(term))) : item.matches;
      const found = (!kind || item.kind === kind) && (byCharacter?.checked ? !!recipients.length
        : item.pickupOnly ? term ? normalize(item.name) === term : item.id === previewId
        : ownerMatch || terms.some(name => name.includes(term)));
      const matches = found && (!recommended?.checked || recipients.some(row => !characters[row.character].status));
      if (found && !matches) {
        if (recipients.length) unreleased++;
        else if (item.pickupOnly) pickupOnly++;
        else effectOnly++;
      }
      button.parentElement.hidden = !matches;
      const tag = button.querySelector?.('.owner-tag');
      if (tag) tag.hidden = !ownerMatch;
      if (matches) (ownerMatch ? preferred : visible).push({ item, button });
    }
    // Keep keyboard, visual and screen reader order in sync, including when clearing a query.
    if (preferred.length || options.dataset.ownerFirst) {
      visible = preferred.concat(visible);
      const order = preferred.length ? visible : searchableItems;
      options.append(...order.map(({ button }) => button.parentElement));
      options.dataset.ownerFirst = preferred.length ? 'true' : '';
    }
    if (selected && buttons.get(selected.id).parentElement.hidden) show();
    else if (selected && (byCharacter?.checked || recipientsChanged)) show(selected);
    get('count').textContent = `장비 ${visible.length}개`;
    const excluded = get('excluded');
    const explain = excluded && !visible.length && Boolean(unreleased || effectOnly || pickupOnly);
    if (excluded) {
      excluded.hidden = !explain;
      get('reasons').textContent = explain ? [unreleased && `미출시 전용 ${unreleased}개`,
        effectOnly && `효과만 ${effectOnly}개`, pickupOnly && `픽업 정보만 ${pickupOnly}개`].filter(Boolean).join(' · ') : '';
    }
    get('empty').hidden = Boolean(visible.length || explain);
    options.hidden = visible.length === 0;
    reset.hidden = !query.value && !kind && !recommended?.checked && !byCharacter?.checked;
  }

  function setKind(next) {
    kind = next;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.equipmentFilter === kind));
    filter();
  }

  function showResults() {
    title.focus({ preventScroll: true });
    const narrow = window.matchMedia?.('(max-width: 760px)').matches;
    (narrow ? get('results') : title)?.scrollIntoView?.({ block:narrow ? 'start' : 'nearest', behavior:'instant' });
  }

  function select(item, keyboard) {
    show(item);
    saveSelection();
    if (keyboard || window.matchMedia('(max-width: 760px)').matches) showResults();
  }

  for (const { item, button } of searchableItems) {
    button.addEventListener('click', event => select(item, event.detail === 0));
  }
  for (const button of filters) {
    button.addEventListener('click', () => {
      const next = button.dataset.equipmentFilter;
      setKind(kind === next ? '' : next);
      saveSelection();
    });
  }
  query.addEventListener('input', () => {
    previewId = '';
    filter();
    saveSelection();
  });
  recommended?.addEventListener('change', () => { filter(true); saveSelection(); });
  get('unlimit')?.addEventListener('click', () => {
    recommended.checked = false;
    filter(true);
    saveSelection();
    (visible[0]?.button || query).focus();
  });
  byCharacter?.addEventListener('change', () => {
    filter(true);
    saveSelection();
    query.focus();
  });
  get('search').addEventListener('submit', event => {
    event.preventDefault();
    if (visible.length === 1) select(visible[0].item, true);
    else visible[0]?.button.focus();
  });
  reset.addEventListener('click', () => {
    previewId = '';
    query.value = '';
    if (recommended) recommended.checked = false;
    if (byCharacter) byCharacter.checked = false;
    show();
    setKind('');
    saveSelection();
    query.focus();
  });
  back.addEventListener('click', () => buttons.get(selected?.id)?.focus());
  window.addEventListener?.('popstate', () => restoreSelection());
  window.addEventListener?.('pageshow', updateSwitches);
  updateSwitches();
  // Typing can precede the deferred script. Preserve the in-progress value and caret.
  restoreSelection(Boolean(query.value));
  // A direct equipment link has a specific destination below the mobile
  // picker. Let history restoration, fragment links and manual input win.
  const arrival = window.performance?.getEntriesByType?.('navigation')[0]?.type;
  if (selected && !query.value && !window.location?.hash && window.matchMedia?.('(max-width: 760px)').matches &&
      !window.history?.state?.[currentGame + 'Return'] && (!arrival || arrival === 'navigate')) {
    window.requestAnimationFrame?.(() => {
      if (selected && !query.value && document.activeElement === document.body && !window.scrollY) showResults();
    });
  }
})();
