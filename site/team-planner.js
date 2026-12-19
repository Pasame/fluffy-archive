(function () {
  'use strict';

  // Path switches share one deployable character. Separately obtained units keep their own IDs.
  // v3.8 special program: https://www.youtube.com/watch?v=VrSInGzFFKs
  const pathFamilies = new Map([
    ...['8001', '8002', '8003', '8004', '8005', '8006', '8007', '8008', '8009', '8010'].map(id => [id, 'trailblazer']),
    ['1001', 'march-7th'], ['1224', 'march-7th'],
  ]);
  const exampleParties = ['hsr-jing-yuan-team', 'hsr-imbibitor-lunae-skill-points'];
  const blockedMessages = { same: '이 파티에서 출전 중', other: '다른 파티에서 출전 중' };
  const pageSize = 24;
  const draftKey = 'fluffy-team-planner-draft-v1';
  const unavailable = Symbol('storage unavailable');
  const unstampedClears = new WeakMap();

  function deploymentKey(id) {
    return pathFamilies.get(id) || id;
  }

  function createTeam(party) {
    return { party, selected: party ? party.slots.map(slot => slot.member) : Array(4).fill(null) };
  }

  function readStored(view, key) {
    try { return view.localStorage.getItem(key); }
    catch { return unavailable; }
  }

  function readSetting(view, key, fallback, onError = fallback) {
    const raw = readStored(view, key);
    return raw === unavailable ? onError : parseSetting(raw, fallback);
  }

  function parseSetting(raw, fallback) {
    try {
      if (typeof raw === 'string') return JSON.parse(raw);
    } catch { /* An unreadable setting uses its fallback. */ }
    return fallback;
  }

  function clearRevisionKey(half) {
    // Older tabs remove this key when they replace a null party. Slot 0 can never be a losing duplicate.
    return slotKey(half, 'original', 0) + ':discard';
  }

  function readSavedTeam(view, half, legacy = readSetting(view, draftKey, null, unavailable)) {
    const fallback = legacy === unavailable ? unavailable : legacy?.teams?.[half];
    const baseKey = draftKey + ':' + half;
    const saved = readSetting(view, baseKey, fallback, unavailable);
    const local = unstampedClears.get(view);
    if (saved !== null) {
      if (saved !== unavailable) local?.delete(half);
      return saved;
    }
    const key = clearRevisionKey(half);
    const marker = readSetting(view, key, null, unavailable);
    if (marker === unavailable) return unavailable;
    const recorded = typeof marker?.emptyRevision === 'string' ? marker.emptyRevision : undefined;
    // While writes are blocked, keep the same identity for the bare null this tab observed.
    const revision = recorded || local?.get(half) || newRevision();
    if (recorded || writeSetting(view, key, { emptyRevision: revision })) local?.delete(half);
    else {
      if (!local) unstampedClears.set(view, new Map());
      unstampedClears.get(view).set(half, revision);
    }
    return { revision, empty: true };
  }

  function revisionOf(team) {
    return team === null ? null : team?.revision || 'original';
  }

  function readDraft(view, parties, characters) {
    const { activeCount, teams } = readDraftState(view, parties, characters);
    return { activeCount: activeCount ?? 2, teams };
  }

  function readDraftState(view, parties, characters, previous = []) {
    // Keep drafts saved before mode and party edits had independent storage keys.
    const legacy = readSetting(view, draftKey, null, unavailable);
    const count = readSetting(view, draftKey + ':count', legacy === unavailable ? unavailable : legacy?.activeCount, unavailable);
    const revisions = [];
    const teams = Array.from({ length: 3 }, (_, half) => {
      const saved = readSavedTeam(view, half, legacy);
      if (saved === unavailable) {
        revisions[half] = unavailable;
        return createTeam();
      }
      revisions[half] = revisionOf(saved);
      if (saved === null || saved?.empty === true) return null; // Explicit “선택 없음”.
      const team = createTeam(parties.get(saved?.party));
      team.revision = revisions[half];
      if (revisionOf(previous[half]) === team.revision) team.slotValues = previous[half]?.slotValues?.slice();
      team.selected = savedSlots(view, half, team, saved, characters).map(id => characters.get(id) || null);
      return team;
    });
    return { activeCount: count === unavailable ? undefined : count === 3 ? 3 : 2, teams, revisions };
  }

  function savedSlots(view, half, team, saved, characters) {
    const deployed = new Map();
    const observed = team.slotValues ||= [];
    return Array.from({ length: 4 }, (_, index) => {
      const key = slotKey(half, team.revision || 'original', index);
      const base = Array.isArray(saved?.slots) ? saved.slots[index] : team.party?.slots[index].member.id;
      // Older drafts store bare IDs. Each new choice has its own identity, even a re-selection.
      const raw = readStored(view, key);
      if (raw !== unavailable) observed[index] = raw;
      const entry = parseSetting(observed[index], base);
      const id = typeof entry === 'string' ? entry : entry?.id;
      if (typeof id !== 'string' || (characters && !characters.has(id))) return null;
      const token = entry.token || id;
      if (readSetting(view, key + ':discard', null) === token) return null;
      const family = deploymentKey(id);
      if (deployed.has(family)) {
        // Invalidate this specific choice. A concurrent replacement has a different token.
        if (raw !== unavailable && deployed.get(family)) writeSetting(view, key + ':discard', token);
        return null;
      }
      deployed.set(family, raw !== unavailable);
      return id;
    });
  }

  function newRevision() {
    return [...crypto.getRandomValues(new Uint32Array(4))].join('-');
  }

  function writeSetting(view, key, value) {
    try {
      view.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch { return false; }
  }

  function saveTeam(view, half, team, expected = team?.pendingPartyRevision) {
    const baseKey = draftKey + ':' + half;
    const saved = readSavedTeam(view, half);
    const previous = saved === unavailable ? expected : revisionOf(saved);
    if (saved !== unavailable && expected !== undefined && previous !== expected) {
      if (team) team.needsSave = false;
      return { state: 'stale' };
    }
    const revision = newRevision();
    // Older open tabs read null as “선택 없음”. Its revision only takes effect once the base is null.
    const markerKey = clearRevisionKey(half);
    const canWrite = saved !== unavailable && (team !== null || writeSetting(view, markerKey, { emptyRevision: revision }));
    if (!canWrite || !writeSetting(view, baseKey, team && {
      revision,
      party: team.party?.id || null,
      slots: team.selected.map(member => member?.id || null),
    })) {
      if (team) {
        team.needsSave = true;
        team.pendingPartyRevision = previous;
      }
      return { state: 'pending', revision: previous };
    }
    if (team) {
      team.revision = revision;
      team.needsSave = false;
      delete team.pendingPartyRevision;
      team.pendingSlots?.clear();
      team.slotValues = Array(4).fill(null);
    }
    // A committed party no longer reads its old slot keys, even if cleanup is blocked.
    try {
      for (let index = 0; index < 4; index++) {
        const key = slotKey(half, previous || 'original', index);
        view.localStorage.removeItem(key);
        if (key + ':discard' !== markerKey) view.localStorage.removeItem(key + ':discard');
      }
      if (team && saved?.empty && readSetting(view, markerKey, null)?.emptyRevision === previous) view.localStorage.removeItem(markerKey);
    } catch { /* The new party is already saved. */ }
    return { state: 'saved', revision };
  }

  function slotKey(half, revision, index) {
    return draftKey + ':' + half + ':' + revision + ':' + index;
  }

  function saveSlot(view, half, team, index, characters) {
    if (team.needsSave) return saveTeam(view, half, team);
    team.pendingSlots ||= new Map();
    const key = slotKey(half, revisionOf(team), index);
    const raw = readStored(view, key);
    const previous = raw === unavailable && Object.hasOwn(team.slotValues || [], index) ? team.slotValues[index] : raw;
    team.pendingSlots.set(index, { member: team.selected[index] || null, previous });
    return savePendingSlots(view, half, team, characters, index);
  }

  function deployedElsewhere(stored, index, member, matches) {
    return member && stored.some((id, other) => id && other !== index && matches(other) && deploymentKey(id) === deploymentKey(member.id));
  }

  function prunePendingSlots(view, half, team, stored, freshIndex, failed = new Set()) {
    const pending = team.pendingSlots;
    const size = pending.size;
    for (const [index, edit] of pending) {
      const raw = readStored(view, slotKey(half, revisionOf(team), index));
      if (raw === unavailable) {
        failed.add(index);
        continue;
      }
      if (edit.previous === unavailable && raw === null) edit.previous = raw;
      if (edit.previous !== raw) pending.delete(index);
    }
    // An unsaved choice does not replace another slot that has already committed that deployment.
    for (const [index, { member }] of pending) {
      if (index !== freshIndex && deployedElsewhere(stored, index, member, other => !pending.has(other))) pending.delete(index);
    }
    return pending.size < size;
  }

  function savePendingSlots(view, half, team, characters, freshIndex) {
    const revision = revisionOf(team);
    const base = readSavedTeam(view, half);
    if (base === unavailable) return { state: 'pending' };
    const pending = team.pendingSlots;
    if (base?.empty === true || revisionOf(base) !== revision) {
      pending.clear();
      return { state: 'stale' };
    }
    // Clear already-discarded deployments before their old winner can be removed.
    const stored = savedSlots(view, half, team, base, characters);
    const failed = new Set();
    const needsSync = prunePendingSlots(view, half, team, stored, freshIndex, failed);
    while (pending.size) {
      // Persist a vacating slot before reusing its character in another pending slot.
      const ready = [...pending].find(([index, { member }]) =>
        !failed.has(index) && !deployedElsewhere(stored, index, member, other => pending.has(other)));
      if (!ready && failed.size) break;
      // Pending edits can swap two characters after temporarily clearing a slot.
      const index = ready ? ready[0] : pending.keys().next().value;
      const id = ready?.[1].member?.id || null;
      // An explicit empty choice also supersedes a failed edit from another tab.
      const entry = { id, token: newRevision() };
      if (!writeSetting(view, slotKey(half, revision, index), entry)) {
        failed.add(index);
        continue;
      }
      stored[index] = id;
      team.slotValues[index] = JSON.stringify(entry);
      if (ready) pending.delete(index);
      else pending.get(index).previous = team.slotValues[index];
    }
    return { state: pending.size ? 'pending' : 'saved', needsSync };
  }

  function mergePendingSlots(view, half, saved, current) {
    if (!saved || !current?.pendingSlots?.size || revisionOf(saved) !== revisionOf(current)) return saved;
    saved.pendingSlots = current.pendingSlots;
    prunePendingSlots(view, half, saved, saved.selected.map(member => member?.id));
    const deployed = new Set();
    saved.selected = saved.selected.map((member, index) => {
      const selection = saved.pendingSlots.has(index) ? saved.pendingSlots.get(index).member : member;
      if (!selection) return null;
      const family = deploymentKey(selection.id);
      if (deployed.has(family)) return null;
      deployed.add(family);
      return selection;
    });
    return saved;
  }

  function findConflicts(teams, activeCount = teams.length) {
    const appearances = new Map();
    teams.slice(0, activeCount).forEach((team, half) => team?.selected.forEach((member, slot) => {
      if (!member) return;
      const key = deploymentKey(member.id);
      if (!appearances.has(key)) appearances.set(key, []);
      appearances.get(key).push({ half, slot, member });
    }));
    return [...appearances.values()].filter(entries => new Set(entries.map(entry => entry.half)).size > 1);
  }

  function replacementConflict(teams, half, slot, id, activeCount = teams.length) {
    const key = deploymentKey(id);
    if (teams[half]?.selected.some((member, index) => member && index !== slot && deploymentKey(member.id) === key)) return 'same';
    if (teams.slice(0, activeCount).some((team, index) =>
      index !== half && team?.selected.some(member => member && deploymentKey(member.id) === key))) return 'other';
    return '';
  }

  function selectReplacement(teams, half, index, id, characters, activeCount = teams.length) {
    const team = teams[half];
    if (!team || half >= activeCount || !Object.hasOwn(team.selected, index)) return false;
    const choice = id ? characters.get(id) : null;
    if ((!choice && id) || team.selected[index]?.id === choice?.id) return false;
    if (choice && replacementConflict(teams, half, index, id, activeCount)) return false;
    team.selected[index] = choice;
    return true;
  }

  function presetContext(team, index) {
    return team.party?.slots.every((slot, other) => other === index || team.selected[other]?.id === slot.member.id)
      ? team.party.slots[index] : undefined;
  }

  function slotDescription(team, index) {
    const member = team.selected[index];
    const context = presetContext(team, index);
    if (!member || !context) return {};
    if (member.id === context.member.id) return { role: context.member.role };
    return { reason: context.alternatives.find(choice => choice.id === member.id)?.reason };
  }

  function pickerChoices(team, index, characters) {
    const current = team.selected[index]?.id;
    const original = team.party?.slots[index].member.id;
    const alternatives = new Map(presetContext(team, index)?.alternatives.map(choice => [choice.id, choice.reason]));
    return [...new Set([current, original, ...alternatives.keys(), ...characters.keys()])]
      .filter(id => characters.has(id))
      .map(id => ({ character: characters.get(id), reason: alternatives.get(id), original: id === original }));
  }

  function comparisonChoices(teams, half, slot, characters, activeCount = teams.length) {
    const team = teams[half];
    if (!team || half >= activeCount) return [];
    const current = team.selected[slot];
    const context = presetContext(team, slot);
    if (!current || !context) return [];
    const base = { id: context.member.id, reason: ['기본 편성', context.member.role].filter(Boolean).join(' · ') };
    return [base, ...context.alternatives].filter(choice => choice.id !== current.id && choice.reason && characters.has(choice.id)).map(choice => ({
      character: characters.get(choice.id), reason: choice.reason,
      blocker: replacementConflict(teams, half, slot, choice.id, activeCount),
    }));
  }

  function isCurrentComparisonChoice(teams, { half, slot, memberId, partyId, id }, characters, activeCount = teams.length) {
    const team = teams[half];
    return Boolean(team?.party && team.party.id === partyId && team.selected[slot]?.id === memberId &&
      replacementConflict(teams, half, slot, memberId, activeCount) === 'other' &&
      comparisonChoices(teams, half, slot, characters, activeCount).some(choice => choice.character.id === id && !choice.blocker));
  }

  const normalizeName = text => text.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');

  function parsePreview(value, characters) {
    if (!value || value.length > 180) return null;
    const rows = value.split(';').map(row => row.split(','));
    if (![2,3].includes(rows.length) ||
      rows.some(row => row.length!==4 || row.some(id => !characters.has(id)))) return null;
    const ids = rows.flat();
    return new Set(ids.map(deploymentKey)).size===ids.length ? rows.map(members=>({members})) : null;
  }

  function mount(root) {
    const doc = root.ownerDocument;
    const get = name => root.querySelector('[data-team-' + name + ']');
    const parties = new Map(JSON.parse(get('data').textContent).map(party => [party.id, party]));
    const characters = new Map(JSON.parse(get('characters').textContent).map(character => [character.id, character]));
    const nameTerms = new Map([...characters].map(([id, character]) => {
      const name = normalizeName(character.name);
      const initials = name.replace(/[가-힣]/g, syllable => syllable.normalize('NFD')[0]);
      return [id, [name, normalizeName(character.search), initials]];
    }));
    const draft = readDraftState(doc.defaultView, parties, characters);
    const { teams, revisions } = draft;
    const readLatest = () => readDraftState(doc.defaultView, parties, characters, teams);
    const pendingClears = new Map();
    const halves = get('halves');
    const auto = root.querySelector('[data-multi-planner]');
    const panels = [...halves.querySelectorAll('[data-team-half]')].map(panel => ({
      panel,
      heading: panel.querySelector('[data-team-heading]'),
      draft: panel.querySelector('[data-team-draft]'),
      context: panel.querySelector('[data-team-select-context]'),
      select: panel.querySelector('[data-team-select]'),
      reset: panel.querySelector('[data-team-reset]'),
      empty: panel.querySelector('[data-team-empty]'),
      selected: panel.querySelector('[data-team-selected]'),
      guide: panel.querySelector('[data-team-guide]'),
      list: panel.querySelector('[data-team-slots]'),
      slots: [],
    }));
    const countButtons = [...root.querySelectorAll('[data-team-count]')];
    const status = get('status');
    const compareStatus = get('compare-status');
    const conflictsList = get('conflicts');
    const example = get('example');
    const dialog = get('picker');
    const dialogTitle = get('picker-title');
    const query = get('query');
    const choiceList = get('choices');
    const pickerStatus = get('picker-status');
    const pickerResults = get('picker-results');
    const more = get('more');
    const pickerActions = get('picker-actions');
    let activeCount = draft.activeCount ?? 2, currentPicker, options = [], rendered = 0;

    const currentRevision = half => teams[half] ? revisionOf(teams[half]) : revisions[half];

    const halfLabel = index => activeCount === 2 ? ['전반 파티', '후반 파티'][index] || '3파티' : (index + 1) + '파티';

    function element(tag, className, content = '') {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      node.textContent = content;
      return node;
    }

    function portrait(size, src) {
      const image = element('img', 'planner-portrait');
      image.width = size;
      image.height = size;
      image.alt = '';
      image.loading = 'lazy';
      image.srcset = globalThis.ArchivePreview?.(src) || '';
      if (src) image.src = src;
      return image;
    }

    function slotView(half, index) {
      const card = element('li', 'planner-slot');
      card.dataset.teamSlot = teams[half].party?.slots[index].member.id || String(index);
      const edit = element('button', 'planner-edit');
      edit.type = 'button';
      edit.dataset.teamEdit = String(index);
      edit.setAttribute('aria-haspopup', 'dialog');
      const image = portrait(48);
      const copy = element('span', 'planner-member-copy');
      const name = element('span', 'planner-name');
      const role = element('span', 'planner-role');
      const condition = element('p', 'planner-condition');
      const conflict = element('span', 'planner-conflict-label', '중복 출전');
      const guide = element('a', 'planner-member-guide text-link', '육성 보기 →');
      copy.append(name, role, conflict);
      edit.append(image, copy);
      card.append(edit, condition, guide);
      edit.addEventListener('click', () => openPicker(half, index));
      return { card, edit, image, name, role, condition, conflict, guide };
    }

    function resetParty(half, selectedIds) {
      const team = teams[half];
      const expected = pendingClears.has(half) ? pendingClears.get(half) :
        team?.needsSave ? team.pendingPartyRevision : currentRevision(half);
      const value = panels[half].select.value;
      teams[half] = value ? createTeam(parties.get(value)) : null;
      if (selectedIds && !teams[half].party) teams[half].selected = selectedIds.map(id => characters.get(id));
      renderParty(half);
      return persistParty(half, expected);
    }

    function renderParty(half) {
      const panel = panels[half];
      const team = teams[half];
      const party = team?.party;
      panel.select.value = team ? party?.id || 'free' : '';
      panel.empty.hidden = Boolean(team);
      panel.selected.hidden = !team;
      panel.slots = team ? team.selected.map((_, index) => slotView(half, index)) : [];
      panel.list.replaceChildren(...panel.slots.map(view => view.card));
      panel.guide.hidden = !party;
      if (party) panel.guide.href = party.guide;
      else panel.guide.removeAttribute('href');
      panel.reset.textContent = party ? '기본 편성 복원' : '자유 편성 비우기';
    }

    function describeConflict(entries) {
      return [...new Set(entries.map(entry => entry.member.name))].join(' / ');
    }

    function applyComparison(request, revision) {
      const { half, slot, id } = request;
      // A choice may no longer be valid when another tab edits any visible party.
      syncDraft(readLatest());
      if (revision !== currentRevision(half) || !isCurrentComparisonChoice(teams, request, characters, activeCount) ||
          !selectReplacement(teams, half, slot, id, characters, activeCount)) {
        if (compareStatus) compareStatus.textContent = '편성이 바뀌었습니다. 현재 중복 출전과 교체안을 다시 확인해 주세요.';
        status.focus();
        return;
      }
      const result = saveSlot(doc.defaultView, half, teams[half], slot, characters);
      finishEdit([half], result);
      if (compareStatus) {
        const applied = teams[half]?.selected[slot]?.id === id;
        compareStatus.textContent = !applied ? '편성이 바뀌어 교체하지 않았습니다.'
          : halfLabel(half) + ' ' + (slot + 1) + '번 · 교체 완료 (' + characters.get(id).name + ')' +
            (result.state === 'pending' ? ' · 저장 대기 중' : '');
      }
      (panels[half].panel.hidden ? status : panels[half].slots[slot]?.edit || status).focus();
    }

    function conflictView(entries, open, focusTargets) {
      const key = deploymentKey(entries[0].member.id);
      const item = element('li', 'planner-conflict');
      item.dataset.teamConflict = '';
      item.append(element('strong', '', describeConflict(entries)));
      const buttons = element('div', 'planner-conflict-actions');
      const comparison = element('details', 'planner-comparison');
      comparison.dataset.teamCompare = key;
      comparison.open = open.has(key);
      const summary = element('summary', '', '교체안 비교');
      summary.dataset.teamCompareFocus = key;
      summary.setAttribute('aria-label', describeConflict(entries) + ' 교체안 비교');
      focusTargets.set(key, summary);
      const sides = element('div', 'planner-comparison-sides');
      for (const { half, slot, member } of entries) {
        const label = halfLabel(half) + ' ' + (slot + 1) + '번';
        const button = element('button', 'planner-button', halfLabel(half) + '에서 교체');
        button.type = 'button';
        button.dataset.teamConflictEdit = String(half);
        button.setAttribute('aria-label', halfLabel(half) + '에서 ' + member.name + ' 교체');
        button.addEventListener('click', () => openPicker(half, slot));
        buttons.append(button);

        const side = element('section', 'planner-comparison-side');
        side.dataset.teamCompareSide = String(half);
        side.append(element('h3', '', label + ' · ' + member.name + ' 자리'));
        const choices = comparisonChoices(teams, half, slot, characters, activeCount);
        if (!choices.length) {
          side.append(element('p', 'planner-condition', '현재 편성에서 확인된 대체가 없습니다. 직접 교체하려면 위의 교체 버튼을 사용하세요.'));
        } else {
          const list = element('ul', 'planner-comparison-options');
          for (const { character, reason, blocker } of choices) {
            const option = element('li', 'planner-comparison-option');
            const apply = element('button', 'planner-button', character.name + ' 적용');
            apply.type = 'button';
            apply.dataset.teamCompareChoice = character.id;
            apply.disabled = Boolean(blocker);
            apply.setAttribute('aria-label', label + '에서 ' + character.name + ' 적용');
            const focusKey = [key, half, slot, character.id].join(':');
            apply.dataset.teamCompareFocus = focusKey;
            focusTargets.set(focusKey, blocker ? summary : apply);
            const request = { half, slot, memberId: member.id, partyId: teams[half].party.id, id: character.id };
            const revision = currentRevision(half);
            apply.addEventListener('click', () => applyComparison(request, revision));
            option.append(apply);
            if (blocker) option.append(element('small', 'planner-choice-message', blockedMessages[blocker]));
            option.append(element('p', 'planner-condition', reason));
            list.append(option);
          }
          side.append(list);
        }
        sides.append(side);
      }
      comparison.append(summary, sides);
      item.append(buttons, comparison);
      return item;
    }

    function render() {
      const conflicts = findConflicts(teams, activeCount);
      let activeMembers = 0;
      const conflictingSlots = new Set(conflicts.flatMap(entries => entries.map(entry => entry.half + ':' + entry.slot)));
      panels.forEach((panel, half) => {
        const team = teams[half];
        let occupied = 0, changed = 0;
        panel.slots.forEach((view, index) => {
          const member = team.selected[index];
          const { role, reason } = slotDescription(team, index);
          if (member) occupied++;
          if (team.party && team.party.slots[index].member.id !== member?.id) changed++;
          view.card.dataset.teamMember = member?.id || '';
          const conflict = conflictingSlots.has(half + ':' + index);
          view.card.toggleAttribute('data-team-conflict', conflict);
          view.conflict.hidden = !conflict;
          view.image.hidden = !member;
          if (member && view.image.getAttribute('src') !== member.image) {
            view.image.srcset = globalThis.ArchivePreview?.(member.image) || '';
            view.image.src = member.image;
          }
          view.name.textContent = member?.name || '캐릭터 선택';
          view.role.textContent = role || '';
          view.role.hidden = !role;
          view.condition.textContent = reason || '';
          view.condition.hidden = !reason;
          view.edit.setAttribute('aria-label', halfLabel(half) + ' ' + (index + 1) + '번 슬롯 · ' + (member ? member.name + ' 변경' : '캐릭터 선택'));
          view.guide.hidden = !member;
          if (member) {
            view.guide.href = member.guide;
            view.guide.setAttribute('aria-label', member.name + ' 육성 보기');
          } else view.guide.removeAttribute('href');
        });
        panel.reset.disabled = team?.party ? changed === 0 : occupied === 0;
        panel.draft.hidden = changed === 0;
        if (half < activeCount) activeMembers += occupied;
      });

      conflictsList.hidden = conflicts.length === 0;
      const open = new Set([...conflictsList.querySelectorAll('[data-team-compare][open]')].map(details => details.dataset.teamCompare));
      const previousFocus = doc.activeElement?.dataset.teamCompareFocus;
      const focusTargets = new Map();
      conflictsList.replaceChildren(...conflicts.map(entries => conflictView(entries, open, focusTargets)));
      if (previousFocus) (focusTargets.get(previousFocus) || focusTargets.get(previousFocus.split(':')[0]) || status).focus();
      if (conflicts.length) {
        status.textContent = '중복 출전 ' + conflicts.length + '건';
        status.append(element('span', 'sr-only', ' · ' + conflicts.map(describeConflict).join(', ')));
      } else if (activeMembers === activeCount * 4) {
        status.textContent = '중복 출전 없음';
      } else {
        status.textContent = activeMembers + ' / ' + activeCount * 4 + '명 편성';
      }
      if (pendingClears.size || teams.some(team => team?.needsSave || team?.pendingSlots?.size)) {
        status.append(element('span', '', ' · 저장되지 않은 변경이 있습니다.'));
      }
    }

    function updateMode(count) {
      activeCount = count;
      halves.dataset.teamHalves = String(count);
      if (auto?.open) auto.dispatchEvent(new Event('plan-update'));
      panels.forEach((panel, index) => {
        panel.panel.hidden = index >= count;
        panel.heading.textContent = halfLabel(index);
        panel.context.textContent = halfLabel(index) + ' ';
      });
      for (const button of countButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.teamCount) === count));
    }

    function persistParty(half, expected) {
      const team = teams[half];
      const result = saveTeam(doc.defaultView, half, team, expected);
      if (!team && result.state === 'pending') pendingClears.set(half, result.revision);
      else pendingClears.delete(half);
      if (result.state === 'saved') revisions[half] = result.revision;
      return result;
    }

    function finishEdit(editedHalves, result) {
      let needsSync = result?.state === 'stale' || result?.needsSync;
      teams.forEach((team, half) => {
        if (editedHalves.includes(half)) return;
        let retry;
        if (pendingClears.has(half)) retry = persistParty(half, pendingClears.get(half));
        else if (team?.needsSave) retry = persistParty(half, team.pendingPartyRevision);
        else if (team?.pendingSlots?.size) retry = savePendingSlots(doc.defaultView, half, team, characters);
        if (retry?.state === 'stale' || retry?.needsSync) needsSync = true;
      });
      if (needsSync) syncDraft(readLatest());
      else render();
    }

    let pendingSync = false;

    function keepPendingParty(half, savedRevision) {
      const team = teams[half];
      const expected = pendingClears.has(half) ? pendingClears.get(half) : team?.pendingPartyRevision;
      return (pendingClears.has(half) || team?.needsSave) && expected === savedRevision;
    }

    function syncDraft(latest) {
      pendingSync = false;
      latest.teams.forEach((saved, half) => {
        const revision = latest.revisions[half];
        if (revision === unavailable || keepPendingParty(half, revision)) return;
        pendingClears.delete(half);
        const previous = teams[half];
        const previousRevision = currentRevision(half);
        teams[half] = mergePendingSlots(doc.defaultView, half, saved, previous);
        revisions[half] = revision;
        if (previousRevision !== revision || previous?.party !== saved?.party || previous?.needsSave) renderParty(half);
      });
      updateMode(latest.activeCount ?? activeCount);
      render();
    }

    function choose(id) {
      const { half, index } = currentPicker;
      if (pendingSync) {
        const revision = currentRevision(half);
        syncDraft(readLatest());
        if (!teams[half] || currentRevision(half) !== revision) {
          dialog.close();
          return;
        }
      }
      const team = teams[half];
      const reselected = half < activeCount && team?.pendingSlots?.has(index) && (team.selected[index]?.id || '') === id;
      if (reselected || selectReplacement(teams, half, index, id, characters, activeCount)) {
        finishEdit([half], saveSlot(doc.defaultView, half, team, index, characters));
      }
      dialog.close();
    }

    function candidateView({ character, reason, original }) {
      const { half, index } = currentPicker;
      const current = teams[half].selected[index]?.id === character.id;
      const blocker = current ? '' : replacementConflict(teams, half, index, character.id, activeCount);
      const item = element('li', 'planner-choice');
      const button = element('button', 'planner-choice-button');
      button.type = 'button';
      button.dataset.teamChoice = character.id;
      button.setAttribute('aria-pressed', String(current));
      button.disabled = Boolean(blocker);
      const copy = element('span', 'planner-choice-copy');
      const tag = blockedMessages[blocker] || (current ? '선택됨' : original ? '처음 편성' : reason ? '추천 대체' : '');
      copy.append(element('span', '', character.name));
      if (tag) copy.append(element('small', 'planner-choice-message', tag));
      button.append(portrait(36, character.image), copy);
      button.addEventListener('click', () => choose(character.id));
      item.append(button);
      if (reason) item.append(element('p', 'planner-condition', reason));
      return item;
    }

    function appendChoices() {
      const next = options.slice(rendered, rendered + pageSize).map(candidateView);
      rendered += next.length;
      choiceList.append(...next);
      more.hidden = rendered >= options.length;
      return next;
    }

    function filterChoices() {
      const { half, index } = currentPicker;
      const term = normalizeName(query.value);
      options = pickerChoices(teams[half], index, characters).filter(choice =>
        nameTerms.get(choice.character.id).some(name => name.includes(term)));
      choiceList.replaceChildren();
      rendered = 0;
      appendChoices();
      pickerResults.scrollTop = 0;
      pickerStatus.textContent = options.length ? '캐릭터 ' + options.length + '명' : '검색 결과가 없습니다.';
    }

    function openPicker(half, index) {
      if (dialog.open) return;
      currentPicker = { half, index };
      dialogTitle.textContent = halfLabel(half) + ' ' + (index + 1) + '번 슬롯';
      pickerActions.hidden = !teams[half].selected[index];
      query.value = '';
      filterChoices();
      dialog.showModal();
      if (doc.defaultView.matchMedia('(pointer: coarse)').matches) dialogTitle.focus();
      else query.focus();
    }

    for (const button of countButtons) button.addEventListener('click', () => {
      const count = Number(button.dataset.teamCount);
      if (count === activeCount) return;
      updateMode(count);
      writeSetting(doc.defaultView, draftKey + ':count', count);
      finishEdit([]);
    });
    get('search').addEventListener('submit', event => {
      event.preventDefault();
      choiceList.querySelector('button:not(:disabled)')?.focus();
    });
    query.addEventListener('input', filterChoices);
    more.addEventListener('click', () => {
      const next = appendChoices().find(choice => !choice.firstElementChild.disabled);
      if (next) next.firstElementChild.focus();
      else if (more.hidden) query.focus();
    });
    get('close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        dialog.close();
      }
    });
    get('remove').addEventListener('click', () => choose(''));
    dialog.addEventListener('close', () => {
      if (dialog.open || !currentPicker) return;
      const { half, index } = currentPicker;
      currentPicker = null;
      if (pendingSync) syncDraft(readLatest());
      choiceList.replaceChildren();
      panels[half].slots[index]?.edit.focus();
    });

    panels.forEach((panel, half) => {
      panel.select.addEventListener('change', () => {
        finishEdit([half], resetParty(half));
      });
      panel.reset.addEventListener('click', () => {
        finishEdit([half], resetParty(half));
        panel.select.focus();
      });
      renderParty(half);
    });
    function applyTeams(picks, preview) {
      if (!Array.isArray(picks) || (!preview && picks.length !== activeCount) || picks.some(t => t.members?.length !== 4)) return;
      const ids = picks.flatMap(t => t.members);
      if (ids.some(id => !characters.has(id)) || new Set(ids.map(deploymentKey)).size !== ids.length) return;
      const latest = readLatest();
      if (picks.some((_, i) => latest.revisions[i] !== unavailable && latest.revisions[i] !== currentRevision(i))) {
        syncDraft(latest);
        (preview || auto.querySelector('[data-mp-status]')).textContent = '다른 탭에서 바뀐 편성을 확인 후 다시 적용하세요.';
        return;
      }
      if (preview && activeCount !== picks.length) {
        updateMode(picks.length);
        writeSetting(doc.defaultView, draftKey + ':count', picks.length);
      }
      const results = picks.map(({members}, i) => {
        const party = [...parties.values()].find(p => p.slots.every((slot, j) => slot.member.id === members[j]));
        panels[i].select.value = party?.id || 'free';
        return resetParty(i, members);
      });
      finishEdit(picks.map((_,i) => i), results.find(r => r.state === 'stale'));
      if (auto) auto.open = false;
      panels[0].select.focus();
      return true;
    }
    auto?.addEventListener('apply-teams', ({ detail: picks }) => applyTeams(picks));
    const previewURL = new URL(doc.defaultView.location.href);
    const picks = parsePreview(previewURL.searchParams.get('lineups'),characters);
    if (picks && auto) {
      const preview = element('section','multi-plan mp-preview');
      const heading = element('h2','',picks.length+'파티 가져오기');
      const list = element('ol'), notice = element('small');
      notice.setAttribute('role','status');
      const confirm = element('button','','적용 후 저장');
      const cancel = element('button','','취소');
      confirm.type = cancel.type = 'button';
      let comparison;
      function compare() {
        const previous = picks.map((_,i) => teams[i]?.selected.map(p=>p?.id || '') || []);
        const key = JSON.stringify([activeCount,previous]);
        if (key === comparison) return false;
        comparison = key;
        list.replaceChildren(...picks.map(({members},i) => {
          const changes = members.map((id,j) => {
            const old=previous[i][j], name=characters.get(id).name;
            return old && old!==id ? characters.get(old).name+' → '+name : name;
          });
          return element('li','',changes.join(' · '));
        }));
        notice.textContent = activeCount > picks.length ? '3파티는 숨긴 채 유지합니다.' : '';
        return true;
      }
      function dismiss() {
        const url = new URL(doc.defaultView.location.href);
        url.searchParams.delete('lineups');
        try { doc.defaultView.history.replaceState(doc.defaultView.history.state,'',url); } catch {}
        preview.remove();
      }
      confirm.onclick = () => {
        if (compare()) { notice.textContent = '변경된 편성을 다시 확인하세요.'; return; }
        if (applyTeams(picks,notice)) dismiss();
        else compare();
      };
      cancel.onclick = () => { dismiss(); panels[0].select.focus(); };
      compare();
      preview.dataset.teamPreview = '';
      preview.append(heading,list,notice,confirm,cancel);
      auto.before(preview);
    }
    if (exampleParties.every(id => parties.has(id))) {
      example.hidden = false;
      example.addEventListener('click', () => {
        const results = exampleParties.map((id, half) => {
          panels[half].select.value = id;
          return resetParty(half);
        });
        finishEdit([0, 1], results.find(result => result.state === 'stale'));
      });
    }
    doc.defaultView.addEventListener('storage', event => {
      if (event.storageArea !== doc.defaultView.localStorage ||
          (event.key !== null && event.key !== draftKey && !event.key.startsWith(draftKey + ':'))) return;
      // An older writer can replace a party and clear it again between two reads.
      const local = unstampedClears.get(doc.defaultView);
      if (event.key === null || event.key === draftKey) local?.clear();
      else if (local) for (const half of local.keys()) {
        if (event.key === draftKey + ':' + half) local.delete(half);
      }
      const latest = readLatest();
      if (dialog.open) {
        const { half } = currentPicker;
        const revision = latest.revisions[half];
        if (half < (latest.activeCount ?? activeCount) &&
            (revision === unavailable || keepPendingParty(half, revision) || revision === currentRevision(half))) {
          // Keep the button under the pointer or keyboard while another slot changes.
          pendingSync = true;
          return;
        }
        dialog.close();
      }
      syncDraft(latest);
    });
    get('board').hidden = false;
    get('toolbar').hidden = false;
    halves.hidden = false;
    updateMode(activeCount);
    render();
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { readDraft, saveTeam, saveSlot, deploymentKey, createTeam, findConflicts, replacementConflict, selectReplacement, slotDescription, pickerChoices, comparisonChoices, isCurrentComparisonChoice, parsePreview };
  }
  if (typeof document !== 'undefined') {
    if (document.querySelector('[data-archive-backup]')) {
      window.ArchivePlannerBackup = { readDraft, saveTeam, deploymentKey, draftKey };
    }
    document.querySelectorAll('[data-team-planner]').forEach(mount);
  }
})();
