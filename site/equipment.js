(() => {
  const root = document.querySelector('[data-equipment-tool]');
  if (!root) return;

  const get = id => root.querySelector(`[data-equipment-${id}]`);
  const { items, characters, categories } = JSON.parse(get('data').textContent);
  const query = get('query');
  const filters = [...root.querySelectorAll('[data-equipment-filter]')];
  const buttons = new Map([...root.querySelectorAll('[data-equipment-item]')]
    .map(button => [button.dataset.equipmentItem, button]));
  const title = get('results-title');
  const list = get('matches');
  const reset = get('reset');
  const back = get('return');
  const options = get('options');
  const normalize = text => text.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const searchableItems = items.map(item => ({
    item,
    terms: [item.name, ...(item.aliases || [])].map(normalize),
    button: buttons.get(item.id),
  }));
  let kind = '';
  let selected;
  let visible = [];

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function resultCard({ character, recommendations }) {
    const profile = characters[character];
    const card = element('li', 'equipment-match');
    card.dataset.equipmentCharacter = character;
    const heading = element('h3');
    const guide = element('a', 'equipment-character');
    guide.href = profile.href + recommendations[0].suffix;
    const portrait = element('img');
    portrait.src = profile.image;
    portrait.alt = '';
    portrait.width = 52;
    portrait.height = 52;
    portrait.loading = 'lazy';
    guide.append(portrait, element('span', '', profile.name));
    heading.append(guide);
    const links = element('ul', 'equipment-recommendations');
    for (const recommendation of recommendations) {
      const entry = element('li');
      const link = element('a', '', recommendation.name);
      link.href = profile.href + recommendation.suffix;
      if (recommendation.detail) link.append(element('small', '', recommendation.detail));
      entry.append(link);
      links.append(entry);
    }
    card.append(heading, links);
    return card;
  }

  function show(item) {
    buttons.get(selected?.id)?.setAttribute('aria-pressed', 'false');
    selected = item;
    buttons.get(item?.id)?.setAttribute('aria-pressed', 'true');
    title.textContent = item?.name || '추천 캐릭터';
    back.hidden = !item;
    get('result-count').textContent = item
      ? `${categories[item.kind]} · 추천 캐릭터 ${item.matches.length}명`
      : '장비를 선택해 주세요.';
    list.replaceChildren(...(item?.matches.map(resultCard) || []));
  }

  function filter() {
    const term = normalize(query.value);
    visible = [];
    for (const { item, terms, button } of searchableItems) {
      const matches = (!kind || item.kind === kind) && terms.some(name => name.includes(term));
      button.parentElement.hidden = !matches;
      if (matches) visible.push({ item, button });
    }
    if (selected && buttons.get(selected.id).parentElement.hidden) show();
    get('count').textContent = `장비 ${visible.length}개`;
    get('empty').hidden = visible.length !== 0;
    options.hidden = visible.length === 0;
    reset.hidden = !query.value && !kind;
  }

  function setKind(next) {
    kind = next;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.equipmentFilter === kind));
    filter();
  }

  function select(item, keyboard) {
    show(item);
    if (keyboard || window.matchMedia('(max-width: 760px)').matches) title.focus();
  }

  for (const { item, button } of searchableItems) {
    button.addEventListener('click', event => select(item, event.detail === 0));
  }
  for (const button of filters) {
    button.addEventListener('click', () => {
      const next = button.dataset.equipmentFilter;
      setKind(kind === next ? '' : next);
    });
  }
  query.addEventListener('input', filter);
  get('search').addEventListener('submit', event => {
    event.preventDefault();
    if (visible.length === 1) select(visible[0].item, true);
    else visible[0]?.button.focus();
  });
  reset.addEventListener('click', () => {
    query.value = '';
    show();
    setKind('');
    query.focus();
  });
  back.addEventListener('click', () => buttons.get(selected?.id)?.focus());
  filter();
})();
