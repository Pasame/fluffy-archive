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
  const choices = new Map();
  let group, entry, picks, picker, transition, confirmed, finderPerson;
  let renderedCard = defaultEntry.id;

  const same = (left, right) => left.every((value, index) => value === right[index]) && left.length === right.length;
  const tuples = item => [item.picks, ...(item.alternatePicks || []),
    ...(item.flexible && item.picks.length === 2 ? [[item.picks[1], item.picks[0]]] : [])];

  const members = item => data.teams[item.id].members;
  const changeList = (from, to) => members(from).flatMap((id, index) =>
    members(to)[index] === id ? [] : [{ index, from: id, to: members(to)[index] }]);
  const axisFor = (item, tuple, index, family = group) => {
    const axis = family.axes[tuple.indexOf(members(item)[index])];
    if (axis) return axis;
    const kind = data.teams[item.id].roleKinds?.[index];
    return { id: 'seat-' + (index + 1), label: (roleLabels[kind] || '동료') + ' 선택', kind };
  };
  const roleLabels = { damage: '딜러', stun: '격파', support: '지원', anomaly: '이상', other: '동료' };
  const findable = family => (family.id === 'lead' && family.mode === 'lead') || family.id === 'other-anomaly';
  const finderLabel = family => family.mode === 'lead' ? '딜러 선택' : '이상 동료로 찾기';
  const isOpenDealer = family => family.id === 'lead' && new Set(family.entries.map(option => option.picks[0])).size > 1;
  function combatKind(axis, item, seat, family = group) {
    if (family.id === 'velina-anomaly' || family.id === 'other-anomaly') return 'anomaly';
    return axis.kind && axis.kind !== 'other' ? axis.kind : data.teams[item.id].roleKinds?.[seat];
  }
  function combatIcon(kind, item, seat) {
    if (kind !== 'damage') return roleIcon(kind);
    const specialty = data.teams[item.id].specialties?.[seat];
    return roleIcon({ 강공: 'damage', 이상: 'anomaly', 명파: 'rupture', 단조: 'shatter' }[specialty]);
  }
  function tupleFor(item, axis, candidate) {
    const options = tuples(item);
    const matches = option => option.filter((id, index) => id === picks[index]).length;
    const exact = options.filter(option => option[axis] === candidate);
    return (exact.length ? exact : options).reduce((best, option) =>
      matches(option) > matches(best) ? option : best);
  }

  function seatChoices(index) {
    const who = members(entry)[index];
    if (group.fixedAgentIds.includes(who)) return [];
    const axis = axisFor(entry, picks, index);
    const axisIndex = group.axes.indexOf(axis);
    const alternatives = new Map();
    for (const item of group.entries) {
      const changes = changeList(entry, item);
      if (changes.length !== 1 || changes[0].index !== index) continue;
      const id = changes[0].to;
      if (!alternatives.has(id)) alternatives.set(id, { id, item, tuple: tupleFor(item, axisIndex, id) });
    }
    return [...alternatives.values()];
  }

  function contextualChoice(family) {
    if (family === group) return { entry, picks, confirmed };
    const saved = choices.get(family.id);
    return saved || { entry: family.entries[0], picks: family.entries[0].picks, confirmed: false };
  }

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


  function groupPreview(family) {
    const chosen = contextualChoice(family);
    const formation = chosen.entry;
    const faces = el('span', '', 'zzz-formation-preview-faces');
    members(formation).forEach((id, index) => {
      const axis = axisFor(formation, chosen.picks, index, family);
      const face = el('span', '', 'zzz-formation-preview-face');
      const canChange = !family.fixedAgentIds.includes(id) && family.entries.some(item => {
        const changes = changeList(formation, item);
        return changes.length === 1 && changes[0].index === index;
      });
      const isLead = family.mode === 'lead' && family.axes[0] === axis;
      const isGenericUnpicked = isOpenDealer(family) && isLead && !chosen.confirmed;
      if (isGenericUnpicked) {
        const marker = el('span', finderLabel(family), 'zzz-formation-preview-placeholder');
        marker.dataset.zzzFormationLeadPlaceholder = '';
        face.append(marker);
      } else {
        face.dataset.zzzFormationPreviewMember = id;
        const image = portrait(id);
        image.width = image.height = 30;
        face.append(image, el('span', data.people[id].name, 'sr-only'));
        if (canChange) {
          const kind = combatKind(axis, formation, index, family) || 'other';
          const role = roleLabels[kind] || '동료';
          const tag = el('small', '', 'zzz-formation-preview-role');
          const icon = combatIcon(kind, formation, index);
          tag.dataset.zzzFormationPreviewRole = kind;
          tag.title = role + ' 교체 가능';
          if (icon) tag.append(icon);
          else {
            const label = el('span', '↔');
            label.setAttribute('aria-hidden', 'true');
            tag.append(label);
          }
          tag.append(el('span', role + ' 교체 가능', 'sr-only'));
          face.append(tag);
        }
      }
      faces.append(face);
    });
    return faces;
  }

  function renderGroups() {
    groups.hidden = false;
    groups.replaceChildren();
    groups.setAttribute('role', 'group');
    groups.setAttribute('aria-label', data.groups.length > 1 ? '운용 선택' : '현재 운용');
    for (const family of data.groups) {
      const card = data.groups.length > 1 ? button('', 'group:' + family.id, where => {
        if (family === group) return;
        const saved = contextualChoice(family);
        group = family;
        picker = '';
        finderPerson = '';
        choose(saved.entry, saved.picks, where, saved.confirmed);
      }, { pressed: family === group }) : el('div');
      card.classList.add('zzz-formation-operation');
      card.dataset.zzzFormationGroup = family.id;
      const count = el('small', family.entries.length + '개 편성');
      count.dataset.zzzFormationGroupCount = '';
      const title = el('span', '', 'zzz-formation-operation-title');
      title.append(el('strong', family.label), count);
      card.append(title, groupPreview(family));
      groups.append(card);
    }
  }

  function renderSeatButton(index, axis, alternatives, seat) {
    const who = members(entry)[index];
    const actions = el('div', '', 'zzz-formation-seat-actions');
    const seatKey = 'seat:' + index;
    if (alternatives.length === 1) {
      const { id, item, tuple } = alternatives[0];
      const direct = button('', 'pick:' + axis.id + ':' + id, () => choose(item, tuple, seatKey));
      direct.dataset.zzzFormationDirect = axis.id;
      direct.setAttribute('aria-label', data.people[who].name + ' 대신 ' + data.people[id].name + ' 편성');
      const image = portrait(id);
      image.width = image.height = 22;
      const label = el('span', '', 'zzz-formation-action-text');
      label.append(el('span', '교체'), el('small', data.people[id].name));
      direct.append(image, label);
      actions.append(direct);
    } else {
      const handle = button('교체 ' + alternatives.length + '명', 'axis:' + axis.id, where => show(axis.id, where), { expanded: picker === axis.id });
      handle.dataset.zzzFormationOpen = axis.id;
      handle.setAttribute('aria-label', data.people[who].name + ' 교체 후보 ' + alternatives.length + '명');
      handle.setAttribute('aria-controls', 'zzz-formation-slot-' + index);
      const icon = combatIcon(combatKind(axis, entry, index), entry, index);
      if (icon) handle.prepend(icon);
      actions.append(handle);
    }
    seat.append(actions);
  }

  function slotPanel(index, axis, alternatives) {
    const who = members(entry)[index];
    const panel = el('div', '', 'zzz-formation-panel zzz-formation-slot-panel');
    panel.id = 'zzz-formation-slot-' + index;
    panel.dataset.zzzFormationSlotPanel = who;
    panel.dataset.zzzFormationSlotIndex = String(index);
    panel.hidden = picker !== axis.id;
    if (!panel.hidden) {
      const options = alternatives.map(({ id, item, tuple }) => {
        const action = button(data.people[id].name, 'pick:' + axis.id + ':' + id,
          () => choose(item, tuple, 'seat:' + index));
        action.classList.add('zzz-formation-person-choice');
        action.prepend(portrait(id));
        return action;
      });
      renderGallery(panel, data.people[who].name + ' 교체', options);
    }
    return panel;
  }

  function orderPreview(formation, label, scope) {
    const row = el('span', '', 'zzz-formation-pair-order');
    row.dataset[scope] = '';
    row.append(el('small', label));
    const faces = el('span', '', 'zzz-formation-pair-portraits');
    const sequence = members(formation);
    for (const [index, id] of sequence.entries()) {
      const face = el('span', '', 'zzz-formation-pair-face');
      face.dataset.zzzFormationPreviewMember = id;
      const image = portrait(id);
      image.width = image.height = 23;
      image.title = (index + 1) + '번 ' + data.people[id].name;
      face.append(image, el('span', (index + 1) + '번 ' + data.people[id].name, 'sr-only'));
      faces.append(face);
    }
    row.append(faces);
    return row;
  }

  function pairRow(item, tuple, finder = false) {
    const changes = changeList(entry, item);
    const row = button('', (finder ? 'find-team:' : 'pair:') + item.id, () => {
      const focus = finder ? 'axis:finder' : 'axis:pair';
      picker = '';
      finderPerson = '';
      choose(item, tuple, focus);
    });
    row.classList.add('zzz-formation-pair-choice');
    const existing = members(entry);
    const next = members(item);
    const replaced = id => data.people[id].name;
    const before = existing.filter(id => !next.includes(id)).map(replaced);
    const after = next.filter(id => !existing.includes(id)).map(replaced);
    const moved = next.filter((id, index) => existing.includes(id) && existing[index] !== id).map(id =>
      replaced(id) + ' ' + (existing.indexOf(id) + 1) + '→' + (next.indexOf(id) + 1) + '번');
    const summary = before.length ? before.join('·') + ' → ' + after.join('·') :
      (moved.length ? '편성 순서 변경' : '현재 편성');
    row.append(el('strong', summary, 'zzz-formation-pair-change'));
    if (moved.length) row.append(el('small', moved.join(' · '), 'zzz-formation-pair-move'));
    if (changes.length) row.append(orderPreview(entry, '변경 전', 'zzzFormationPairBefore'));
    row.append(orderPreview(item, changes.length ? '변경 후' : '현재', 'zzzFormationPairAfter'));
    return row;
  }

  function appendRows(panel, rows, key, renderRow) {
    for (const row of rows.slice(0, 4)) panel.append(renderRow(row));
    if (rows.length <= 4) return;
    const more = el('details', '', 'zzz-formation-more');
    more.dataset.zzzFormationMore = key;
    more.open = buttonGalleryState(key);
    more.addEventListener('toggle', () => {
      if (!more.isConnected || buttonGalleryState(key) === more.open) return;
      const previous = history.state?.[stateKey]?.extras || {};
      remember({ extras: { ...previous, [key]: more.open } });
    });
    const list = el('div', '', 'zzz-formation-paired');
    more.append(el('summary', '편성 ' + (rows.length - 4) + '개 더 보기'), list);
    for (const row of rows.slice(4)) list.append(renderRow(row));
    panel.append(more);
  }

  function renderFinder() {
    lead.replaceChildren();
    lead.hidden = !findable(group);
    if (lead.hidden) return;
    const family = group;
    const available = new Map();
    for (const item of family.entries) for (const tuple of tuples(item)) {
      const id = tuple[0];
      if (data.people[id]) {
        if (!available.has(id)) available.set(id, new Map());
        if (!available.get(id).has(item.id)) available.get(id).set(item.id, { item, tuple });
      }
    }
    lead.hidden = available.size < 2;
    if (lead.hidden) return;
    const caption = finderLabel(family);
    const handle = button(caption, 'axis:finder', where => show('finder', where), { expanded: picker === 'finder' });
    handle.dataset.zzzFormationOpen = 'finder';
    handle.classList.add('zzz-formation-finder-toggle');
    handle.setAttribute('aria-controls', 'zzz-formation-finder-panel');
    lead.append(handle);
    const panel = el('div', '', 'zzz-formation-panel zzz-formation-finder');
    panel.id = 'zzz-formation-finder-panel';
    panel.hidden = picker !== 'finder';
    panel.dataset.zzzFormationFinder = family.axes[0].id;
    lead.append(panel);
    if (panel.hidden) return;
    const options = [...available].map(([id]) => {
      const option = button(data.people[id].name, 'find:' + family.axes[0].id + ':' + id, where => {
        finderPerson = id;
        remember();
        render();
        restoreFocus(where);
      }, { pressed: finderPerson === id });
      option.classList.add('zzz-formation-person-choice');
      option.prepend(portrait(id));
      return option;
    });
    renderGallery(panel, caption, options);
    const matches = available.get(finderPerson);
    if (matches) {
      const results = el('div', '', 'zzz-formation-paired');
      results.dataset.zzzFormationFinderResults = finderPerson;
      results.append(el('p', data.people[finderPerson].name + ' · ' + matches.size + '개 편성', 'zzz-formation-note'));
      appendRows(results, [...matches.values()], 'finder:' + finderPerson, ({ item, tuple }) => pairRow(item, tuple, true));
      panel.append(results);
    }
  }

  function render() {
    renderGroups();
    note.textContent = group.note || '';
    note.hidden = !group.note;
    renderFinder();

    if (entry.id !== renderedCard) {
      active.replaceChildren(templates.get(entry.id).content.cloneNode(true));
      renderedCard = entry.id;
    }
    const list = active.querySelector('.zzz-team-members');
    const title = active.querySelector('h4');
    title?.querySelector('[data-zzz-formation-default-example]')?.remove();
    if (title && isOpenDealer(group) && !confirmed) {
      const example = el('small', '기본 예시', 'zzz-team-scope');
      example.dataset.zzzFormationDefaultExample = '';
      title.append(example);
    }
    active.querySelector('[data-zzz-formation-slot-panels]')?.remove();
    controls.replaceChildren();
    const panels = el('div');
    panels.dataset.zzzFormationSlotPanels = '';
    const peers = [...list.children];
    peers.forEach((seat, index) => {
      seat.querySelector('.zzz-formation-seat-actions')?.remove();
      seat.dataset.zzzFormationSeatIndex = String(index);
      const alternatives = seatChoices(index);
      if (!alternatives.length) return;
      const axis = axisFor(entry, picks, index);
      renderSeatButton(index, axis, alternatives, seat);
      if (alternatives.length > 1) panels.append(slotPanel(index, axis, alternatives));
    });
    list.after(panels);
    const positionNotes = active.querySelectorAll('.zzz-formation-lumen, [data-zzz-slot-rule]');
    (positionNotes[positionNotes.length - 1] || panels).after(controls);

    const pair = group.entries.filter(item => (group.id !== 'lead' || item.picks[0] === picks[0])
      && changeList(entry, item).length > 1);
    controls.hidden = !pair.length;
    if (pair.length) {
      const current = members(entry);
      const changesOrder = item => members(item).some((id, index) => current.includes(id) && current[index] !== id);
      const label = pair.some(changesOrder)
        ? (pair.every(changesOrder) ? '순서와 자리 변경' : '두 자리·순서 변경') : '두 자리 함께 교체';
      const handle = button(label + ' · ' + pair.length + '개 편성', 'axis:pair',
        where => show('pair', where), { expanded: picker === 'pair' });
      handle.dataset.zzzFormationOpen = 'pair';
      handle.setAttribute('aria-controls', 'zzz-formation-paired');
      const panel = el('div', '', 'zzz-formation-panel zzz-formation-paired');
      panel.id = 'zzz-formation-paired';
      panel.hidden = picker !== 'pair';
      if (!panel.hidden) appendRows(panel, pair, 'pair:' + group.id, item => pairRow(item, item.picks));
      controls.append(handle, panel);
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
    const seat = key.startsWith('seat:') && active.querySelector('[data-zzz-formation-seat-index="' + key.slice(5) + '"]');
    const local = seat && (seat.querySelector('button') || seat.querySelector('a[data-party-member]'));
    const fallback = [...active.querySelectorAll('[data-zzz-formation-open], [data-zzz-formation-direct]')].find(item => item.getClientRects().length);
    const activeLink = active.querySelector('a[data-party-member]');
    const heading = active.querySelector('h4');
    if (!possible && !local && !fallback && !activeLink) heading?.setAttribute('tabindex', '-1');
    (possible || local || fallback || activeLink || heading)?.focus({ preventScroll: true });
  }

  function remember(patch = {}, url = location.href) {
    choices.set(group.id, { entry, picks, confirmed });
    try {
      const current = history.state?.[stateKey];
      const stored = Object.fromEntries([...choices].map(([id, choice]) =>
        [id, { entry: choice.entry.id, picks: choice.picks, confirmed: choice.confirmed }]));
      history.replaceState({ ...history.state, [stateKey]: { ...current, ...patch, choices: stored, entry: entry.id, group: group.id, picks, picker, confirmed, finderPerson, from: transition?.fromTeamId } }, '', url);
    } catch { /* Offline files can restrict History APIs. */ }
  }

  function show(axis, where) {
    picker = picker === axis ? '' : axis;
    remember();
    render();
    restoreFocus(where);
  }

  function choose(item, chosenPicks, where, explicit = true) {
    const from = entry?.id;
    transition = (item.transitions || []).find(row => row.fromTeamId === from);
    entry = item;
    picks = chosenPicks;
    confirmed = explicit;
    const url = new URL(location.href);
    // An explicitly chosen default on a generic dealer page differs from an unconfirmed representative.
    if (item.id === defaultEntry.id && !(confirmed && group.id === 'lead')) url.searchParams.delete('formation');
    else url.searchParams.set('formation', item.id);
    if (data.agent === '1661') {
      if (item.id === 'claret-roxy-robin') url.searchParams.set('team', item.id);
      else url.searchParams.delete('team');
    }
    remember({}, url);
    render();
    restoreFocus(where);
    status.textContent = members(item).map(id => data.people[id].name).join(' · ') + ' 편성을 선택했습니다.';
  }

  function readLocation() {
    const url = new URL(location.href);
    const legacyId = url.searchParams.get('team');
    const requested = url.searchParams.get('formation') || (data.agent === '1661' && legacy.has(legacyId) ? legacyId : '');
    group = data.groups.find(item => item.entries.some(option => option.id === requested)) || data.groups[0];
    const selection = group.entries.find(item => item.id === requested);
    entry = selection || group.entries[0];
    const saved = history.state?.[stateKey];
    const matches = saved?.entry === entry.id && saved?.group === group.id;
    choices.clear();
    for (const family of data.groups) {
      const prior = saved?.choices?.[family.id];
      const item = family.entries.find(option => option.id === prior?.entry);
      if (item) choices.set(family.id, {
        entry: item, picks: (prior.picks && tuples(item).find(tuple => same(tuple, prior.picks))) || item.picks,
        confirmed: prior.confirmed ?? true,
      });
    }
    picks = (matches && saved.picks && tuples(entry).find(tuple => same(tuple, saved.picks))) || entry.picks;
    confirmed = matches ? saved.confirmed ?? Boolean(selection) : Boolean(selection);
    picker = matches ? saved.picker : '';
    finderPerson = matches ? saved.finderPerson : '';
    transition = matches && (entry.transitions || []).find(row => row.fromTeamId === saved.from);
    choices.set(group.id, { entry, picks, confirmed });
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
    if (event.key === 'Escape' && picker && event.target.closest('.zzz-formation-panel, [data-zzz-formation-open]')) {
      event.preventDefault();
      show(picker, 'axis:' + picker);
      return;
    }
    if (!focused) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const gallery = focused.closest('.zzz-formation-gallery') || (groups.contains(focused) && groups);
    if (!step || !gallery) return;
    const options = [...gallery.querySelectorAll('button[aria-pressed], .zzz-formation-person-choice')].filter(item => item.getClientRects().length);
    const index = options.indexOf(focused);
    if (index < 0 || options.length < 2) return;
    event.preventDefault();
    options[(index + step + options.length) % options.length].focus();
  });
  window.addEventListener('popstate', readLocation);
  readLocation();
})();
