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

  function deploymentKey(id) {
    return pathFamilies.get(id) || id;
  }

  function createTeam(party) {
    return { party, selected: party ? party.slots.map(slot => slot.member) : Array(4).fill(null) };
  }

  function readSetting(view, key, fallback) {
    try {
      const raw = view.localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw);
    } catch { /* An unreadable setting uses its fallback. */ }
    return fallback;
  }

  function readDraft(view, parties, characters) {
    // Keep drafts saved before mode and party edits had independent storage keys.
    const legacy = readSetting(view, draftKey, null);
    const count = readSetting(view, draftKey + ':count', legacy?.activeCount);
    const teams = Array.from({ length: 3 }, (_, half) => {
      const saved = readSetting(view, draftKey + ':' + half, legacy?.teams?.[half]);
      if (saved === null) return null; // Explicit “선택 없음”.
      const team = createTeam(parties.get(saved?.party));
      team.revision = saved?.revision || 'original';
      team.selected = savedSlots(view, half, team, saved, characters).map(id => characters.get(id) || null);
      return team;
    });
    return { activeCount: count === 3 ? 3 : 2, teams };
  }

  function savedSlots(view, half, team, saved, characters) {
    const deployed = new Set();
    return Array.from({ length: 4 }, (_, index) => {
      const key = slotKey(half, team.revision || 'original', index);
      const base = Array.isArray(saved?.slots) ? saved.slots[index] : team.party?.slots[index].member.id;
      // Older drafts store bare IDs. Each new choice has its own identity, even a re-selection.
      const entry = readSetting(view, key, base);
      const id = typeof entry === 'string' ? entry : entry?.id;
      if (typeof id !== 'string' || (characters && !characters.has(id))) return null;
      const token = entry.token || id;
      if (readSetting(view, key + ':discard', null) === token) return null;
      const family = deploymentKey(id);
      if (deployed.has(family)) {
        // Invalidate this specific choice. A concurrent replacement has a different token.
        try { view.localStorage.setItem(key + ':discard', JSON.stringify(token)); }
        catch { /* A read-only draft still hides duplicate deployments. */ }
        return null;
      }
      deployed.add(family);
      return id;
    });
  }

  function newRevision() {
    return [...crypto.getRandomValues(new Uint32Array(4))].join('-');
  }

  function saveSetting(view, key, value) {
    try {
      view.localStorage.setItem(draftKey + ':' + key, JSON.stringify(value));
    } catch { /* Editing still works when local storage is unavailable. */ }
  }

  function saveTeam(view, half, team) {
    const baseKey = draftKey + ':' + half;
    try {
      const previous = readSetting(view, baseKey, null)?.revision || 'original';
      const revision = newRevision();
      view.localStorage.setItem(baseKey, JSON.stringify(team && {
        revision,
        party: team.party?.id || null,
        slots: team.selected.map(member => member?.id || null),
      }));
      if (team) {
        team.revision = revision;
        team.needsSave = false;
      }
      // Switching or resetting the whole party invalidates edits from its old open pickers.
      for (let index = 0; index < 4; index++) {
        const key = slotKey(half, previous, index);
        view.localStorage.removeItem(key);
        view.localStorage.removeItem(key + ':discard');
      }
    } catch { if (team) team.needsSave = true; }
  }

  function slotKey(half, revision, index) {
    return draftKey + ':' + half + ':' + revision + ':' + index;
  }

  function saveSlot(view, half, team, index, characters) {
    if (team.needsSave) return saveTeam(view, half, team);
    const revision = team.revision || 'original';
    const legacy = readSetting(view, draftKey, null);
    const base = readSetting(view, draftKey + ':' + half, legacy?.teams?.[half]);
    if (base === null || (base?.revision || 'original') !== revision) return;
    try {
      // A competing tab may have committed a duplicate before its storage event arrived.
      savedSlots(view, half, team, base, characters);
      const id = team.selected[index]?.id;
      view.localStorage.setItem(slotKey(half, revision, index), JSON.stringify(id ? { id, token: newRevision() } : null));
    } catch { /* Editing still works when local storage is unavailable. */ }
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

  const normalizeName = text => text.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');

  function mount(root) {
    const doc = root.ownerDocument;
    const get = name => root.querySelector('[data-team-' + name + ']');
    const parties = new Map(JSON.parse(get('data').textContent).map(party => [party.id, party]));
    const characters = new Map(JSON.parse(get('characters').textContent).map(character => [character.id, character]));
    const nameTerms = new Map([...characters].map(([id, character]) => [id, [character.name, character.search].map(normalizeName)]));
    const draft = readDraft(doc.defaultView, parties, characters);
    const teams = draft.teams;
    const halves = get('halves');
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
    let activeCount = draft.activeCount, currentPicker, options = [], rendered = 0;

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

    function resetParty(half) {
      const value = panels[half].select.value;
      teams[half] = value ? createTeam(parties.get(value)) : null;
      renderParty(half);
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
          if (member && view.image.getAttribute('src') !== member.image) view.image.src = member.image;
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
      conflictsList.replaceChildren(...conflicts.map(entries => {
        const item = element('li', 'planner-conflict');
        item.dataset.teamConflict = '';
        item.append(element('strong', '', describeConflict(entries)));
        const buttons = element('div', 'planner-conflict-actions');
        for (const { half, slot, member } of entries) {
          const button = element('button', 'planner-button', halfLabel(half) + '에서 교체');
          button.type = 'button';
          button.dataset.teamConflictEdit = String(half);
          button.setAttribute('aria-label', halfLabel(half) + '에서 ' + member.name + ' 교체');
          button.addEventListener('click', () => openPicker(half, slot));
          buttons.append(button);
        }
        item.append(buttons);
        return item;
      }));
      if (conflicts.length) {
        status.textContent = '중복 출전 ' + conflicts.length + '건';
        status.append(element('span', 'sr-only', ' · ' + conflicts.map(describeConflict).join(', ')));
      } else if (activeMembers === activeCount * 4) {
        status.textContent = '중복 출전 없음';
      } else {
        status.textContent = activeMembers + ' / ' + activeCount * 4 + '명 편성';
      }
    }

    function updateMode(count) {
      activeCount = count;
      halves.dataset.teamHalves = String(count);
      panels.forEach((panel, index) => {
        panel.panel.hidden = index >= count;
        panel.heading.textContent = halfLabel(index);
        panel.context.textContent = halfLabel(index) + ' ';
      });
      for (const button of countButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.teamCount) === count));
    }

    function commitParty(half) {
      saveTeam(doc.defaultView, half, teams[half]);
      render();
    }

    let pendingSync = false;

    function syncDraft(latest) {
      pendingSync = false;
      latest.teams.forEach((team, half) => {
        if (teams[half]?.needsSave) return;
        teams[half] = team;
        renderParty(half);
      });
      updateMode(latest.activeCount);
      render();
    }

    function choose(id) {
      const { half, index } = currentPicker;
      if (pendingSync) {
        const revision = teams[half].revision;
        syncDraft(readDraft(doc.defaultView, parties, characters));
        if (teams[half]?.revision !== revision) {
          dialog.close();
          return;
        }
      }
      if (selectReplacement(teams, half, index, id, characters, activeCount)) {
        saveSlot(doc.defaultView, half, teams[half], index, characters);
        render();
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
      saveSetting(doc.defaultView, 'count', count);
      render();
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
      if (pendingSync) syncDraft(readDraft(doc.defaultView, parties, characters));
      choiceList.replaceChildren();
      panels[half].slots[index]?.edit.focus();
    });

    panels.forEach((panel, half) => {
      panel.select.addEventListener('change', () => {
        resetParty(half);
        commitParty(half);
      });
      panel.reset.addEventListener('click', () => {
        resetParty(half);
        commitParty(half);
        panel.select.focus();
      });
      renderParty(half);
    });
    if (exampleParties.every(id => parties.has(id))) {
      example.hidden = false;
      example.addEventListener('click', () => {
        exampleParties.forEach((id, half) => {
          panels[half].select.value = id;
          resetParty(half);
          saveTeam(doc.defaultView, half, teams[half]);
        });
        render();
      });
    }
    doc.defaultView.addEventListener('storage', event => {
      if (event.storageArea !== doc.defaultView.localStorage ||
          (event.key !== null && event.key !== draftKey && !event.key.startsWith(draftKey + ':'))) return;
      const latest = readDraft(doc.defaultView, parties, characters);
      if (dialog.open) {
        const { half } = currentPicker;
        if (half < latest.activeCount && latest.teams[half] &&
            latest.teams[half].revision === teams[half]?.revision) {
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
    module.exports = { readDraft, saveTeam, saveSlot, deploymentKey, createTeam, findConflicts, replacementConflict, selectReplacement, slotDescription, pickerChoices };
  }
  if (typeof document !== 'undefined') document.querySelectorAll('[data-team-planner]').forEach(mount);
})();
