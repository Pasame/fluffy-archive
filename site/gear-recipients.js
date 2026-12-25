(() => {
  const source = document.querySelector('[data-gear-peers]');
  if (!source) return;
  const { game, people, items } = JSON.parse(source.textContent);
  const base = source.dataset.prefix;
  const byPanel = new Map();
  const id = value => document.getElementById(value);
  function panelFor(suffix) {
    const [query, section] = suffix.split('#');
    const host = id(section);
    if (!host || !query) return host;
    const [[kind, value]] = new URLSearchParams(query);
    if (kind === 'w-engine' || kind === 'disc') return id(kind + '-' + value);
    if (kind === 'build') return id('build-' + (game === 'hsr' ? 'relic-' : 'equipment-') + value);
    const key = { cone:'coneId', weapon:'choiceId', relic:'relicId' }[kind];
    const option = [...host.querySelectorAll('[data-choice]')].find(el => el.dataset[key] === value);
    return option ? id(option.dataset.choice) : kind === 'relic' ? id('relic-0') : null;
  }
  for (const item of items) {
    for (const suffix of item.builds) {
      const panel = panelFor(suffix);
      if (!panel) continue;
      if (!byPanel.has(panel)) byPanel.set(panel, new Set());
      byPanel.get(panel).add(item);
    }
  }
  const make = (tag, text = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  for (const [panel, gear] of byPanel) {
    const group = make(gear.size > 1 ? 'details' : 'div');
    group.className = 'gear-peers';
    if (gear.size > 1) group.append(make('summary','다른 추천 캐릭터 · ' + gear.size + '종'));
    for (const { id:equipment, name, faces, more } of gear) {
      const row = make('div');
      row.className = 'gear-peer-row';
      row.append(make('span', gear.size > 1 || !panel.classList.contains('weapon-panel') ? name : '다른 추천'));
      for (const [key, suffix] of faces) {
        const [person, image, href] = people[key];
        const link = make('a');
        link.href = base + href + suffix;
        link.dataset.equipmentLink = equipment + ':' + key;
        link.title = person + ' · ' + name;
        const photo = make('img');
        photo.width = photo.height = 34;
        photo.loading = 'lazy';
        photo.alt = person;
        photo.src = base + image;
        link.append(photo);
        row.append(link);
      }
      if (more) {
        const link = make('a', '+' + more);
        link.href = base + 'tools/' + game + '-equipment/index.html?equipment=' + encodeURIComponent(equipment);
        link.dataset.equipmentLink = equipment + ':all';
        link.setAttribute('aria-label', name + ' 추천 ' + more + '명 더 보기');
        row.append(link);
      }
      group.append(row);
    }
    panel.append(group);
  }
})();
