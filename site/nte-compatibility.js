(() => {
  const root = document.querySelector('[data-equipment-tool]');
  if (!root) return;
  const { items, characters } = JSON.parse(root.querySelector('[data-equipment-data]').textContent);
  const arcs = new Map(items.filter(row => row.kind === 'weapon' && Array.isArray(row.compatible))
    .map(row => [row.id, row]));
  if (!arcs.size) return;
  const list = root.querySelector('[data-equipment-matches]');
  const section = node('section', 'nte-compatible');
  section.setAttribute('aria-labelledby', 'nte-compatible-title');
  list.after(section);

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function icon(src, size) {
    const image = node('img');
    image.src = src;
    image.alt = '';
    image.width = image.height = size;
    image.loading = 'lazy';
    return image;
  }

  // Module and target links point to a character's documented build. Never
  // preselect an Arc on a build solely because the character can equip it.
  function appendBuilds(item, card, person) {
    const builds = person.consoleBuilds;
    if (!builds?.length) return;
    const rows = node('ul', 'nte-console-builds');
    rows.setAttribute('aria-label', person.name + '의 캐릭터 세팅');
    for (const build of builds) {
      const row = node('li');
      const label = node('span', 'nte-console-label', builds.length > 1 ? build.name : build.cartridge);
      const count = build.modules.replace(/([ⅠⅡⅢⅣ]+)형 (\d+)개/g, '$1×$2');
      label.append(node('small', '', count));
      const actions = node('span', 'nte-console-actions');
      for (const [anchor, title] of [['equipment', '모듈'], ['targets', '스탯']]) {
        if (anchor === 'targets' && !build.stats) continue;
        const link = node('a', '', title);
        link.href = person.href + '?build=' + encodeURIComponent(build.id) + '#' + anchor;
        link.dataset.equipmentLink = [item.id, person.id, build.id, anchor].join(':');
        link.setAttribute('aria-label', [person.name, build.name, title].join(' · '));
        actions.append(link);
      }
      row.append(icon(build.image, 34), label, actions);
      rows.append(row);
    }
    card.append(rows);
  }

  function render(id) {
    const item = arcs.get(id);
    section.replaceChildren();
    section.hidden = !item?.compatible.length;
    if (!item) return;
    // The common equipment tool has just rebuilt its recommendation cards.
    for (const card of list.querySelectorAll('[data-equipment-character]')) {
      appendBuilds(item, card, characters[card.dataset.equipmentCharacter]);
    }
    if (section.hidden) return;
    const title = node('h3', '', '그 외 착용 가능 ' + item.compatible.length + '명');
    title.id = 'nte-compatible-title';
    const cards = node('ul', 'equipment-matches');
    for (const character of item.compatible) {
      const person = characters[character];
      const card = node('li', 'equipment-match');
      card.dataset.nteCompatible = character;
      const heading = node('h4');
      const link = node('a', 'equipment-character');
      link.href = person.href;
      link.dataset.equipmentLink = [item.id, character, 'compatible'].join(':');
      link.append(icon(person.image, 40), node('span', '', person.name));
      heading.append(link);
      card.append(heading);
      appendBuilds(item, card, person);
      cards.append(card);
    }
    section.append(title, cards);
  }
  root.addEventListener('equipment-selected', event => render(event.detail));
  render(root.querySelector('[data-equipment-item][aria-pressed="true"]')?.dataset.equipmentItem);
})();
