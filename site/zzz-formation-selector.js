(() => {
  const root = document.querySelector('[data-zzz-formation]');
  if (!root) return;
  const data = JSON.parse(root.querySelector('[data-zzz-formation-data]').textContent);
  const query = selector => root.querySelector('[data-zzz-formation-' + selector + ']');
  const templates = new Map([...root.querySelectorAll('template[data-zzz-formation-template]')].map(element =>
    [element.dataset.zzzFormationTemplate, element]));
  const groups = query('groups');
  const note = query('group-note');
  const lead = query('leads');
  const active = query('active');
  const controls = query('controls');
  const status = query('status');
  const legacy = new Set(['sunbringer-roxy-robin', 'claret-roxy-robin']);
  const stateKey = 'zzzFormationPicker';
  const defaultEntry = data.groups[0].entries[0];
  let group, entry, picks, picker, transition;
  let renderedCard = defaultEntry.id;

  const same = (left, right) => left.every((value, index) => value === right[index]) && left.length === right.length;
  const tuples = item => [item.picks, ...(item.alternatePicks || []),
    ...(item.flexible && item.picks.length === 2 ? [[item.picks[1], item.picks[0]]] : [])];
  const seatChoices = (axis, independent) => {
    const candidates = new Map();
    for (const item of group.entries) for (const tuple of tuples(item)) {
      const person = tuple[axis];
      if (!person || (!independent && tuple.some((value, index) => index !== axis && value !== picks[index]))) continue;
      if (!independent && group.mode !== 'companions' && item !== entry
          && data.teams[entry.id].members.filter((id, index) => id !== data.teams[item.id].members[index]).length !== 1) continue;
      const previous = candidates.get(person);
      const matches = tuple.filter((value, index) => index !== axis && value === picks[index]).length;
      if (!previous || matches > previous.matches) candidates.set(person, { item, tuple, matches });
    }
    return candidates;
  };

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function portrait(id) {
    const person = data.people[id];
    const node = el('img');
    node.src = person.portrait;
    node.alt = '';
    node.width = node.height = 34;
    node.decoding = 'async';
    return node;
  }

  function roleIcon(kind) {
    const src = data.roleIcons?.[kind];
    if (!src) return null;
    const icon = el('img', '', 'zzz-formation-role-icon');
    icon.src = src;
    icon.alt = '';
    icon.width = icon.height = 16;
    return icon;
  }

  function button(label, key, callback, { pressed, expanded, focus } = {}) {
    const node = el('button', label, 'zzz-formation-button');
    node.type = 'button';
    node.dataset.formationFocus = key;
    if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
    if (expanded !== undefined) node.setAttribute('aria-expanded', String(expanded));
    node.addEventListener('click', () => callback(focus || key));
    return node;
  }

  function renderGallery(target, label, buttons) {
    const field = el('fieldset', '', 'zzz-formation-gallery');
    field.append(el('legend', label));
    const top = el('div', '', 'zzz-formation-options');
    field.append(top);
    top.append(...buttons.slice(0, 4));
    if (buttons.length > 4) {
      const more = el('details', '', 'zzz-formation-more');
      const rest = el('div', '', 'zzz-formation-options');
      const tail = buttons.slice(4);
      rest.append(...tail);
      more.open = tail.some(item => item.getAttribute('aria-pressed') === 'true') || Boolean(
        history.state?.[stateKey]?.extras?.[label]
      );
      more.addEventListener('toggle', () => {
        if (!more.isConnected || buttonGalleryState(label) === more.open) return;
        const previous = history.state?.[stateKey]?.extras || {};
        remember({ extras: { ...previous, [label]: more.open } });
      });
      more.append(el('summary', '더 보기 ' + tail.length + '명'), rest);
      field.append(more);
    }
    target.append(field);
  }

  function buttonGalleryState(label) {
    return Boolean(history.state?.[stateKey]?.extras?.[label]);
  }

  function renderChoiceButtons(axis, possible) {
    return [...possible].filter(([id]) => data.people[id]).map(([id, { item, tuple }]) => {
      const action = button(data.people[id].name, 'pick:' + axis.id + ':' + id,
        where => choose(item, tuple, where), { pressed: picks[group.axes.indexOf(axis)] === id });
      action.classList.add('zzz-formation-person-choice');
      action.prepend(portrait(id));
      return action;
    });
  }

  function pairChoices() {
    if (group.mode === 'fixed' || group.id === 'other-anomaly') return [];
    const current = data.teams[entry.id].members;
    return group.entries.filter(item => {
      if (item === entry) return false;
      const other = data.teams[item.id].members;
      if (group.mode === 'lead' && item.picks[0] !== picks[0]) return false;
      const moved = current.some((id, index) => other.includes(id) && other[index] !== id);
      const changed = current.filter((id, index) => other[index] !== id).length;
      const matches = tuples(item).some(tuple => tuple.filter((id, index) => picks[index] !== id).length === 1);
      return moved || (changed > 1 && !matches);
    });
  }

  function render() {
    groups.hidden = data.groups.length < 2;
    groups.replaceChildren();
    if (!groups.hidden) {
      groups.setAttribute('role', 'group');
      groups.setAttribute('aria-label', '운용 선택');
      groups.append(...data.groups.map(item => button(item.label + (item.entries.length > 1 ? ' · ' + item.entries.length : ''), 'group:' + item.id, where => {
        if (group === item) return;
        group = item;
        picker = '';
        const saved = history.state?.[stateKey]?.choices?.[group.id];
        const prior = group.entries.find(option => option.id === saved?.entry) || group.entries[0];
        const tuple = saved && tuples(prior).find(option => same(option, saved.picks));
        choose(prior, tuple || prior.picks, where);
      }, { pressed: item === group })));
    }
    note.textContent = group.note || '';
    note.hidden = !group.note;

    lead.replaceChildren();
    lead.hidden = true;
    controls.replaceChildren();
    controls.hidden = true;

    const actions = el('div', '', 'zzz-formation-actions');
    actions.setAttribute('aria-label', '편성 자리 선택');
    actions.setAttribute('role', 'group');
    const panes = el('div');
    const pair = pairChoices();

    group.axes.forEach((axis, index) => {
      const firstIndependent = index === 0 && (group.mode === 'lead' || group.mode === 'companions');
      const possible = seatChoices(index, firstIndependent);
      if (possible.size < 2) return;
      const options = renderChoiceButtons(axis, possible);
      if (index === 0 && group.mode === 'lead') {
        lead.hidden = false;
        renderGallery(lead, axis.label, options);
      } else {
        const handle = button(axis.label + ' · ' + possible.size + '명', 'axis:' + axis.id, where => show(axis.id, where),
          { expanded: picker === axis.id });
        const icon = roleIcon(axis.kind);
        if (icon) handle.prepend(icon);
        handle.dataset.zzzFormationOpen = axis.id;
        const panel = el('div', '', 'zzz-formation-panel');
        panel.id = 'zzz-formation-choices-' + index;
        panel.hidden = picker !== axis.id;
        handle.setAttribute('aria-controls', panel.id);
        if (!panel.hidden) renderGallery(panel, axis.label, options);
        actions.append(handle);
        panes.append(panel);
      }
    });
    if (pair.length) {
      const handle = button('두 자리·순서 변경 ' + pair.length + '개', 'axis:pair', where => show('pair', where),
        { expanded: picker === 'pair' });
      handle.dataset.zzzFormationOpen = 'pair';
      handle.setAttribute('aria-controls', 'zzz-formation-paired');
      actions.append(handle);
      const panel = el('div', '', 'zzz-formation-panel zzz-formation-paired');
      panel.id = 'zzz-formation-paired';
      panel.hidden = picker !== 'pair';
      if (!panel.hidden) {
        const current = data.teams[entry.id].members;
        for (const item of pair) {
          const team = data.teams[item.id];
          const ordered = team.members.map(id => data.people[id].name).join(' · ');
          const title = el('strong', ordered);
          const moved = team.members.some((id, index) => current.includes(id) && current[index] !== id);
          const a = button('', 'pair:' + item.id, () => {
            picker = '';
            choose(item, item.picks, 'axis:pair');
          });
          a.classList.add('zzz-formation-pair-choice');
          const icons = el('span', '', 'zzz-formation-pair-portraits');
          for (const id of team.members) icons.append(portrait(id));
          a.append(icons, title, el('small', moved ? '순서와 함께 변경' : '두 자리 함께 변경'));
          panel.append(a);
        }
      }
      panes.append(panel);
    }
    if (actions.childElementCount) {
      controls.hidden = false;
      controls.append(actions, panes);
    }

    if (entry.id !== renderedCard) {
      active.replaceChildren(templates.get(entry.id).content.cloneNode(true));
      renderedCard = entry.id;
    }
    const condition = active.querySelector('[data-zzz-formation-condition]');
    condition.replaceChildren();
    condition.hidden = !transition?.condition;
    if (!condition.hidden) {
      const detail = el('details', '', 'zzz-formation-transition');
      detail.append(el('summary', '교체 조건'), el('p', transition.condition));
      if (transition.sourceCondition?.condition) detail.append(el('p', transition.sourceCondition.condition));
      if (transition.sources?.length) {
        const list = el('ul', '', 'zzz-recommendation-sources');
        for (const source of transition.sources) {
          if (!/^https:\/\//.test(source.url)) continue;
          const item = el('li');
          const link = el('a', source.label, 'text-link');
          link.href = source.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          item.append(link);
          list.append(item);
        }
        if (list.childElementCount) detail.append(list);
      }
      condition.append(detail);
    }
  }

  function restoreFocus(key) {
    if (!key) return;
    const possible = [...root.querySelectorAll('[data-formation-focus]')].find(item =>
      item.dataset.formationFocus === key && item.getClientRects().length);
    const fallback = [...root.querySelectorAll('[data-zzz-formation-open]')].find(item => item.getClientRects().length);
    const activeLink = active.querySelector('a[data-party-member]');
    const heading = active.querySelector('h4');
    if (!possible && !fallback && !activeLink) heading?.setAttribute('tabindex', '-1');
    (possible || fallback || activeLink || heading)?.focus({ preventScroll: true });
  }

  function remember(patch = {}, url = location.href) {
    try {
      const current = history.state?.[stateKey];
      const choices = { ...current?.choices, [group.id]: { entry: entry.id, picks } };
      history.replaceState({ ...history.state, [stateKey]: { ...current, ...patch, choices, entry: entry.id, group: group.id, picks, picker, from: transition?.fromTeamId } }, '', url);
    } catch { /* Offline files can restrict History APIs. */ }
  }

  function show(axis, where) {
    picker = picker === axis ? '' : axis;
    remember();
    render();
    restoreFocus(where);
  }

  function choose(item, chosenPicks, where) {
    const from = entry?.id;
    transition = (item.transitions || []).find(row => row.fromTeamId === from);
    entry = item;
    picks = chosenPicks;
    const url = new URL(location.href);
    if (item.id === defaultEntry.id) url.searchParams.delete('formation');
    else url.searchParams.set('formation', item.id);
    if (data.agent === '1661') {
      if (item.id === 'claret-roxy-robin') url.searchParams.set('team', item.id);
      else url.searchParams.delete('team');
    }
    remember({}, url);
    render();
    restoreFocus(where);
    status.textContent = data.teams[item.id].members.map(id => data.people[id].name).join(' · ') + ' 편성을 선택했습니다.';
  }

  function readLocation() {
    const url = new URL(location.href);
    const legacyId = url.searchParams.get('team');
    const requested = url.searchParams.get('formation') || (data.agent === '1661' && legacy.has(legacyId) ? legacyId : '');
    group = data.groups.find(item => item.entries.some(option => option.id === requested)) || data.groups[0];
    entry = group.entries.find(item => item.id === requested) || group.entries[0];
    const saved = history.state?.[stateKey];
    const matches = saved?.entry === entry.id && saved?.group === group.id;
    picks = (matches && saved.picks && tuples(entry).find(tuple => same(tuple, saved.picks))) || entry.picks;
    picker = matches ? saved.picker : '';
    transition = matches && (entry.transitions || []).find(row => row.fromTeamId === saved.from);
    render();
  }

  const manual = query('manual');
  if (manual) {
    manual.hidden = false;
    const inputs = [...manual.querySelectorAll('[data-zzz-formation-manual-pick]')];
    const feedback = query('manual-status');
    const update = () => {
      for (let index = 0; index < inputs.length; index++) {
        const other = inputs[1 - index].value;
        for (const option of inputs[index].options) option.disabled = !!option.value && option.value === other;
        const face = inputs[index].parentElement.querySelector('img');
        const portrait = data.people[inputs[index].value]?.portrait;
        face.hidden = !portrait;
        if (portrait) face.src = portrait;
        else face.removeAttribute('src');
      }
      feedback.textContent = inputs.every(input => input.value) && inputs[0].value !== inputs[1].value
        ? '3이상 조건 충족 · 레미엘과 다른 이상 2명'
        : '다른 이상 두 명을 선택하세요.';
    };
    for (const input of inputs) input.addEventListener('change', update);
    update();
  }

  root.addEventListener('keydown', event => {
    const focused = event.target.closest('.zzz-formation-button');
    if (!focused) return;
    if (event.key === 'Escape' && picker && controls.contains(focused)) {
      event.preventDefault();
      show(picker, 'axis:' + picker);
      return;
    }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const gallery = focused.closest('.zzz-formation-gallery') || (groups.contains(focused) && groups);
    if (!step || !gallery) return;
    const options = [...gallery.querySelectorAll('button[aria-pressed]')].filter(item => item.getClientRects().length);
    const index = options.indexOf(focused);
    if (index < 0 || options.length < 2) return;
    event.preventDefault();
    options[(index + step + options.length) % options.length].focus();
  });
  window.addEventListener('popstate', readLocation);
  readLocation();
})();
