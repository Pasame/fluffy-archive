(() => {
  function exchangeEffects(before,after,data,evaluate,enhanced=false) {
    if (!before || !after || before.members.length!==3 || after.members.length!==3 ||
      before.members.filter((id,i)=>after.members[i]!==id).length!==1) return [];
    const name = id=>data.people[id].name;
    const lines = [];
    const oldState = evaluate(before.members), nextState = evaluate(after.members);
    for (const id of new Set([...before.members,...after.members])) {
      const old = oldState?.members.find(member=>member.id===id)?.state;
      const next = nextState?.members.find(member=>member.id===id)?.state;
      if (old==='unknown' || next==='unknown' || !oldState || !nextState) {
        lines.push('추가 능력 · '+name(id)+' 미확인');
      } else if (old!==next && (old==='met' || next==='met')) {
        lines.push('추가 능력 · '+name(id)+(next==='met'?' 충족':' 해제'));
      }
    }
    // A different recommendation is not itself proof an effect was lost.
    // Compare both conditions for the same buddy at its default grade.
    // Old offline pages can load the new script before the rebuilt markup.
    if (!before.recommended || !after.recommended || !before.activeBuddies || !after.activeBuddies ||
        !before.positions || !after.positions || !data.buddies) return lines;
    for (const id of new Set([...before.recommended,...after.recommended])) {
      const old = before.activeBuddies.includes(id), next = after.activeBuddies.includes(id);
      if (old!==next) lines.push('방부 조건 · '+data.buddies[id]+' 1★ '+(next?'충족':'해제'));
    }
    const potentialOn = id => typeof enhanced === 'function' ? enhanced(id) : id !== data.agent || enhanced;
    const targets = team => new Map(team.positions.filter(rule=>!rule.potential || potentialOn(rule.agentId))
      .map(({agentId,targetId,direction,potential})=>[agentId,
        (potential?'잠재력 '+potential+'단계 · ':'')+(direction==='next'?'뒤 ':'앞 ')+name(targetId)]));
    const was = targets(before), now = targets(after);
    for (const id of new Set([...was.keys(),...now.keys()])) {
      if (was.get(id)!==now.get(id)) lines.push('빠른 지원 · '+name(id)+' · '+(was.get(id)||'—')+' → '+(now.get(id)||'—'));
    }
    if (before.lumen!==after.lumen) lines.push('루멘 · '+(before.lumen ? name(before.lumen) : '—')+' → '+
      (after.lumen ? name(after.lumen) : '—'));
    return lines;
  }
  if (typeof module==='object' && module.exports) {
    module.exports = { exchangeEffects };
    return;
  }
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
  let group, entry, picks, picker, transition, confirmed, finderPerson, previousTeam;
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
  const specialtyIcons = { 강공: 'damage', 이상: 'anomaly', 명파: 'rupture', 단조: 'shatter', 격파: 'stun', 지원: 'support', 방어: 'defense' };
  const findable = family => family.mode === 'lead' || Boolean(family.findBy);
  const finderLabel = family => family.findBy || (family.id === 'lead-shatter' ? family.axes[0].label : '딜러 선택');
  const dealers = family => new Set(family.mode === 'lead' ? family.entries.map(option => option.picks[0]) : []);
  const isOpenDealer = family => dealers(family).size > 1;
  const dealerSpecialties = family => {
    const actual = new Set(family.entries.map(item => {
      const seat = members(item).indexOf(item.picks[0]);
      return data.teams[item.id].specialties[seat];
    }));
    return Object.keys(specialtyIcons).filter(specialty => actual.has(specialty));
  };
  function combatKind(axis, item, seat, family = group) {
    if (family.id.startsWith('remielle-') && data.teams[item.id].specialties?.[seat] === '이상') return 'anomaly';
    return axis.kind && axis.kind !== 'other' ? axis.kind : data.teams[item.id].roleKinds?.[seat];
  }
  function combatIcon(kind, item, seat) {
    const specialty = data.teams[item.id].specialties?.[seat];
    return roleIcon(specialtyIcons[specialty] || kind);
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
    node.loading = 'lazy';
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
    const options = el('div', '', 'zzz-formation-options');
    options.append(...buttons);
    field.append(options);
    target.append(field);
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
        const specialties = dealerSpecialties(family);
        const label = specialties.join(' / ');
        const marker = el('span', '', 'zzz-formation-preview-placeholder zzz-formation-dealer-specialties');
        marker.dataset.zzzFormationLeadPlaceholder = '';
        marker.title = '선택 가능한 딜러 특성 · ' + label;
        const icons = el('span', '', 'zzz-formation-dealer-icons');
        icons.setAttribute('aria-hidden', 'true');
        for (const [index, specialty] of specialties.entries()) {
          if (index) icons.append(el('span', '/'));
          const icon = roleIcon(specialtyIcons[specialty]);
          if (icon) {
            icon.dataset.zzzFormationDealerSpecialty = specialty;
            icons.append(icon);
          } else icons.append(el('span', specialty));
        }
        marker.append(icons, el('span', '선택 가능한 딜러 특성 · ' + label, 'sr-only'));
        face.append(marker);
      } else {
        face.dataset.zzzFormationPreviewMember = id;
        const image = portrait(id);
        image.width = image.height = 30;
        face.append(image, el('span', data.people[id].name, 'sr-only'));
        if (canChange) {
          const kind = combatKind(axis, formation, index, family) || 'other';
          const specialty = data.teams[formation.id].specialties?.[index];
          const role = specialty === '방어' && kind === 'support' ? '방어 · 지원 역할' : specialty || roleLabels[kind] || '동료';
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
      const count = el('small', (isOpenDealer(family) ? '딜러 ' + dealers(family).size + '명 · ' : '') + family.entries.length + '개 편성');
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
      const detail = optionSummary(item, index);
      if (detail) {
        direct.setAttribute('aria-description', detail);
        direct.title = detail;
      }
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

  function optionSummary(item, ...indices) {
    const next = data.teams[item.id];
    const roles = indices.map(index => {
      const role = next.roles?.[index];
      const trait = next.specialties?.[index];
      return trait && !role?.includes(trait) ? [trait,role].filter(Boolean).join(' · ') : role;
    }).filter(Boolean);
    const check = window.zzzSquadPotential?.evaluate(next.members);
    const count = check?.verifiedCount === 3 ? '추가 능력 ' + check.metCount + '/3' : '';
    return [roles.join(' / '), count].filter(Boolean).join(' · ');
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
        const action = button('', 'pick:' + axis.id + ':' + id,
          () => choose(item, tuple, 'seat:' + index));
        action.classList.add('zzz-formation-person-choice');
        const label = el('span', data.people[id].name, 'zzz-formation-option-label');
        const detail = optionSummary(item, index);
        if (detail) label.append(el('small', detail));
        action.append(portrait(id), label);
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
    if (changes.length > 1) row.append(el('small', changes.map(({ index, from, to }) =>
      (index + 1) + '번 ' + replaced(from) + ' → ' + replaced(to)).join(' · '), 'zzz-formation-pair-slot-change'));
    if (moved.length) row.append(el('small', moved.join(' · '), 'zzz-formation-pair-move'));
    const comparison = optionSummary(item, ...changes.filter(change => !existing.includes(change.to)).map(change => change.index));
    if (comparison) row.append(el('small', comparison, 'zzz-formation-pair-move'));
    if (changes.length) row.append(orderPreview(entry, '변경 전', 'zzzFormationPairBefore'));
    row.append(orderPreview(item, changes.length ? '변경 후' : '현재', 'zzzFormationPairAfter'));
    return row;
  }

  function renderFinder(list) {
    list.querySelector('[data-zzz-formation-open="finder"]')?.remove();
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
    const handle = button(family.mode === 'lead' ? '딜러 교체' : caption, 'axis:finder', where => show('finder', where), { expanded: picker === 'finder' });
    handle.dataset.zzzFormationOpen = 'finder';
    handle.classList.add('zzz-formation-finder-toggle');
    handle.setAttribute('aria-controls', 'zzz-formation-finder-panel');
    const leadSeat = family.mode === 'lead' && list.children[members(entry).indexOf(picks[0])];
    const profile = leadSeat && leadSeat.querySelector('.zzz-team-person-link');
    if (profile) {
      handle.classList.add('zzz-formation-dealer-toggle');
      profile.after(handle);
    } else lead.append(handle);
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
      for (const { item, tuple } of matches.values()) results.append(pairRow(item, tuple, true));
      panel.append(results);
    }
  }

  function render() {
    active.querySelector('.zzz-seat-dialog[open]')?.close();
    for (const old of active.querySelectorAll('.zzz-team-member > .zzz-formation-slot-panel')) old.remove();
    renderGroups();
    note.textContent = group.note || '';
    note.hidden = !group.note;
    if (entry.id !== renderedCard) {
      active.replaceChildren(templates.get(entry.id).content.cloneNode(true));
      renderedCard = entry.id;
    }
    const list = active.querySelector('.zzz-team-members');
    // Every guide roster is registered on all three member pages. Carry the
    // exact lineup to the other profile without using a rotation-only team ID.
    for (const link of list.querySelectorAll('a[data-party-member]')) {
      const url = new URL(link.href);
      url.searchParams.set('formation', entry.id);
      link.href = url.href;
    }
    renderFinder(list);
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
      if (alternatives.length < 2) return;
      const panel = slotPanel(index,axis,alternatives);
      if (!panel.hidden && window.matchMedia?.('(max-width: 640px)').matches && typeof HTMLDialogElement!=='undefined') {
        const dialog = el('dialog','','seat-dialog zzz-seat-dialog');
        const title = data.people[members(entry)[index]].name+' 교체';
        const close = () => show(axis.id,'axis:'+axis.id);
        dialog.setAttribute('aria-label',title);
        dialog.addEventListener('cancel',e=>{ e.preventDefault(); close(); });
        const dismiss = el('button','닫기','seat-dismiss');
        dismiss.type='button';
        dismiss.addEventListener('click',close);
        dialog.append(el('strong',title),dismiss,panel);
        panels.append(dialog);
      } else if (window.matchMedia?.('(max-width: 640px)').matches) panels.append(panel);
      else seat.append(panel);
    });
    list.after(panels);
    const dialog = panels.querySelector('.zzz-seat-dialog');
    if (dialog) {
      dialog.showModal();
      dialog.querySelector('.zzz-formation-person-choice')?.focus();
    }
    if (group.mode === 'lead') panels.after(lead);
    else active.before(lead);
    const positionNotes = active.querySelectorAll('.zzz-formation-lumen, [data-zzz-slot-rule]');
    (positionNotes[positionNotes.length - 1] || (group.mode === 'lead' ? lead : panels)).after(controls);

    const pair = group.entries.filter(item => (group.mode !== 'lead' || item.picks[0] === picks[0])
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
      if (!panel.hidden) for (const item of pair) panel.append(pairRow(item, item.picks));
      controls.append(handle, panel);
    }

    const condition = active.querySelector('[data-zzz-formation-condition]');
    condition.replaceChildren();
    const kits = window.zzzSquadPotential;
    const changes = kits
      ? exchangeEffects(data.teams[previousTeam],data.teams[entry.id],data,kits.evaluate,kits.enabled)
      : [];
    // Some one-seat links reuse the new team's whole rotation as the switch
    // condition. Preserve that evidence, but only show additional guidance.
    const notes = [...new Set([transition, transition?.sourceCondition]
      .filter(item => item?.condition && !item.covered).map(item => item.condition))];
    condition.hidden = !notes.length && !changes.length;
    if (changes.length) {
      const detail=el('details','','zzz-formation-transition');
      detail.dataset.slotChanges='';
      detail.append(el('summary','교체 전후 · '+changes.length+'개'),...changes.map(text=>el('p',text)));
      condition.append(detail);
    }
    if (notes.length) {
      const detail = el('details', '', 'zzz-formation-transition');
      detail.append(el('summary', '교체 조건'), ...notes.map(text => el('p', text)));
      condition.append(detail);
    }
    root.dispatchEvent(new CustomEvent('zzz:formation-change', { bubbles: true, detail: { teamId: entry.id, members: members(entry) } }));
  }


  function restoreFocus(key) {
    if (!key) return;
    const possible = [...root.querySelectorAll('[data-formation-focus]')].find(item =>
      item.dataset.formationFocus === key && item.getClientRects().length);
    const seat = key.startsWith('seat:') && active.querySelector('[data-zzz-formation-seat-index="' + key.slice(5) + '"]');
    const local = seat && (seat.querySelector('[data-zzz-formation-open], [data-zzz-formation-direct]') || seat.querySelector('a[data-party-member]'));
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
      history.replaceState({ ...history.state, [stateKey]: { ...current, ...patch, choices: stored, entry: entry.id, group: group.id, picks, picker, confirmed, finderPerson, from: previousTeam } }, '', url);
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
    if (where?.startsWith('seat:')) picker = '';
    previousTeam = from;
    transition = (item.transitions || []).find(row => row.fromTeamId === from);
    entry = item;
    picks = chosenPicks;
    confirmed = explicit;
    const url = new URL(location.href);
    // An explicitly chosen default on a generic dealer page differs from an unconfirmed representative.
    if (item.id === defaultEntry.id && !(confirmed && isOpenDealer(group))) url.searchParams.delete('formation');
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
    previousTeam = matches && Object.hasOwn(data.teams,saved.from) ? saved.from : undefined;
    transition = matches && (entry.transitions || []).find(row => row.fromTeamId === saved.from);
    choices.set(group.id, { entry, picks, confirmed });
    render();
  }

  const manual = query('manual');
  if (manual) {
    manual.hidden = false;
    const inputs = [...manual.querySelectorAll('[data-zzz-formation-manual-pick]')];
    const feedback = query('manual-status');
    const manualBangboo = query('manual-bangboo');
    const saved = history.state?.[stateKey];
    if (saved?.manualOpen) manual.open = true;
    if (Array.isArray(saved?.manualPicks)) inputs.forEach((input, index) => { input.value = saved.manualPicks[index] || ''; });
    const update = (persist = false) => {
      for (let index = 0; index < inputs.length; index++) {
        const other = inputs[1 - index].value;
        for (const option of inputs[index].options) option.disabled = !!option.value && option.value === other;
        const face = inputs[index].parentElement.querySelector('img');
        const portrait = data.people[inputs[index].value]?.portrait;
        face.hidden = !portrait;
        if (portrait) face.src = portrait;
        else face.removeAttribute('src');
      }
      const completed = inputs.every(input => input.value) && inputs[0].value !== inputs[1].value;
      const members = completed ? [data.agent, ...inputs.map(input => input.value)] : [];
      feedback.textContent = completed
        ? '3이상 조건 충족 · 레미엘과 다른 이상 2명'
        : '다른 이상 두 명을 선택하세요.';
      if (persist) remember({ manualPicks: inputs.map(input => input.value), manualOpen: manual.open });
      manualBangboo.hidden = !completed || !window.zzzBangboo;
      if (!manualBangboo.hidden) window.zzzBangboo.renderTeamChips(manualBangboo, members, data.manualBangboo);
      else manualBangboo.replaceChildren();
      root.dispatchEvent(new CustomEvent('zzz:formation-manual-change', { bubbles: true, detail: { members } }));
    };
    for (const input of inputs) input.addEventListener('change', () => update(true));
    manual.addEventListener('toggle', () => remember({ manualOpen: manual.open }));
    // Apply URL/history state before publishing a restored manual lineup.
    root.addEventListener('zzz:formation-change', () => update(), { once: true });
  }

  root.addEventListener('keydown', event => {
    const focused = event.target.closest('.zzz-formation-button');
    if (event.key === 'Tab' && picker === 'finder' && focused) {
      const first = lead.querySelector('.zzz-formation-person-choice');
      if (first && !event.shiftKey && focused.matches('.zzz-formation-dealer-toggle')) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (first === focused && event.shiftKey) {
        const opener = active.querySelector('.zzz-formation-dealer-toggle');
        if (opener) {
          event.preventDefault();
          opener.focus();
          return;
        }
      }
    }
    if (event.key === 'ArrowDown' && focused?.matches('[data-zzz-formation-open="finder"]')) {
      event.preventDefault();
      if (picker !== 'finder') show('finder', 'axis:finder');
      lead.querySelector('.zzz-formation-person-choice')?.focus();
      return;
    }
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
  document.addEventListener('zzz:squad-potential-change',()=>{
    if (previousTeam || picker || active.querySelector('[data-zzz-formation-direct]')) render();
  });
  readLocation();
})();
