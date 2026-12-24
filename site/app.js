(() => {
  const chosungCache = new Map();
  function toChosung(text) {
    let cached = chosungCache.get(text);
    if (cached !== undefined) return cached;
    let result = '';
    for (const char of text) {
      const code = char.charCodeAt(0);
      result += code >= 0xac00 && code <= 0xd7a3 ? String.fromCharCode(0x1100 + Math.floor((code - 0xac00) / 588)) : char;
    }
    chosungCache.set(text, result);
    return result;
  }
  const hasChosung = text => /[\u1100-\u1112]/.test(text);
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[·•・★☆「」『』]/g, '').replace(/\s+/g, ' ').trim();
  // Ignore punctuation in character names without turning version numbers in search text into integers.
  const compactName = value => value.replace(/[\s.()&]/g, '');
  const normalizeName = value => compactName(normalize(value));
  function matchesQueryText(normalizedTarget, normalizedQuery) {
    if (!normalizedQuery) return true;
    if (normalizedTarget.includes(normalizedQuery)) return true;
    if (!hasChosung(normalizedQuery)) return false;
    const initials = toChosung(normalizedTarget);
    if (initials.includes(normalizedQuery)) return true;
    // A partially typed name such as "카ㅍㅋ" still requires 카 at that
    // position. Don't let another name with the same initial match it.
    if (!/[가-힣]/.test(normalizedQuery)) return false;
    const key = toChosung(normalizedQuery);
    for (let at = initials.indexOf(key); at >= 0; at = initials.indexOf(key, at + 1)) {
      let ok = true;
      for (let i = 0; i < key.length; i++) {
        if (!hasChosung(normalizedQuery[i]) && normalizedTarget[at + i] !== normalizedQuery[i]) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  if (typeof window !== 'undefined') window.ArchiveHomeSearch?.(normalizeName, matchesQueryText);
  const toolHub = document.querySelector('.site-header a[href$="tools/index.html"]');
  if (toolHub) {
    const fallback = document.querySelector('a[data-catalog-return][href$="tools/index.html"]:not([data-internal-return])');
    window.ArchiveToolGame = game => {
      const href = new URL(toolHub.href);
      href.searchParams.set('game', game);
      toolHub.href = href.href;
      if (fallback) fallback.href = href.href;
    };
  }
  if (document.querySelector('[data-materials]')) window.ArchiveMaterialSearch = { normalizeName, matchesQueryText };
  if (document.querySelector('[data-party-finder], [data-multi-planner]') && window.ArchivePartyCollection) {
    Object.assign(window.ArchivePartyCollection, { normalizeName, matchesQueryText });
  }

  const themeToggle = document.querySelector('[data-theme-toggle]');
  if (themeToggle) {
    const THEME_KEY = 'fluffy-theme';
    const order = ['system', 'light', 'dark'];
    const labels = { system: '시스템', light: '라이트', dark: '다크' };
    const readTheme = () => {
      try {
        const saved = localStorage.getItem(THEME_KEY);
        return saved === 'light' || saved === 'dark' ? saved : 'system';
      } catch {
        const attr = document.documentElement?.dataset?.theme;
        return attr === 'light' || attr === 'dark' ? attr : 'system';
      }
    };
    const applyTheme = mode => {
      if (document.documentElement?.dataset) {
        if (mode === 'system') delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = mode;
      }
      themeToggle.textContent = labels[mode];
      themeToggle.setAttribute('aria-label', `화면 테마 변경 (현재: ${labels[mode]})`);
    };
    let currentTheme = readTheme();
    applyTheme(currentTheme);
    themeToggle.addEventListener('click', () => {
      currentTheme = order[(order.indexOf(currentTheme) + 1) % order.length];
      applyTheme(currentTheme);
      try {
        if (currentTheme === 'system') localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, currentTheme);
      } catch { /* Ignore storage restrictions. */ }
    });
  }

  const statNotes = [...document.querySelectorAll('[data-stat-note]')];
  const profileNav = document.querySelector('.profile-nav');
  if (profileNav) {
    const links = [...profileNav.querySelectorAll('a[href^="#"]')];
    const openSection = hash => {
      for (const link of links) {
        if (link.hash === hash) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
      const target = document.getElementById(hash.slice(1));
      if (target?.matches('details.profile-operations')) target.open = true;
      if (['#eidolons','#mindscape','#upgrades'].includes(hash)) {
        const step = new URLSearchParams(location.search).get('upgrade');
        if (step && target) {
          const selected = [...target.querySelectorAll('.eidolon-number')].find(node =>
            !node.textContent.startsWith('선택 ') && node.textContent.match(/\d+/)?.[0] === step);
          const panel = selected?.closest('details');
          if (panel) {
            panel.open = true;
            requestAnimationFrame(() => {
              if (location.hash === hash) panel.scrollIntoView({ block:'center', behavior:'instant' });
            });
          }
        }
      }
      const notes = target?.closest?.('.stat-footnotes');
      if (notes) notes.open = true;
    };
    for (const link of links) link.addEventListener('click', () => openSection(link.hash));
    window.addEventListener('hashchange', () => openSection(location.hash));
    openSection(location.hash);
  }
  const comparisonSwitch = document.querySelector('.upgrade-switch input');
  if (comparisonSwitch) {
    const restoreForm = () => { comparisonSwitch.checked = new URLSearchParams(location.search).get('as') !== 'off'; };
    comparisonSwitch.addEventListener('change', () => {
      const url = new URL(location.href);
      if (comparisonSwitch.checked) url.searchParams.delete('as');
      else url.searchParams.set('as', 'off');
      try { history.replaceState(history.state, '', url); } catch (error) {
        if (error.name !== 'SecurityError') throw error;
      }
    });
    window.addEventListener('popstate', restoreForm);
    restoreForm();
  }
  if (statNotes.length) {
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      for (const note of statNotes) {
        note.dataset.dismissed = 'true';
        delete note.dataset.active;
      }
    });
  }
  for (const note of statNotes) {
    note.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (!link) return;
      const notes = document.getElementById(link.hash.slice(1))?.closest('.stat-footnotes');
      if (notes) notes.open = true;
      delete note.dataset.active;
    });
    for (const event of ['pointerenter', 'focusin']) {
      note.addEventListener(event, interaction => {
        if (interaction?.pointerType === 'touch') return;
        for (const other of statNotes) delete other.dataset.active;
        delete note.dataset.dismissed;
        note.dataset.active = 'true';
        const tooltip = note.querySelector('.stat-tooltip');
        const anchor = note.getBoundingClientRect();
        const trigger = note.querySelector('a').getBoundingClientRect();
        const box = tooltip.getBoundingClientRect();
        const left = Math.max(16, Math.min(trigger.left, document.documentElement.clientWidth - box.width - 16));
        tooltip.style.left = `${left - anchor.left}px`;
        tooltip.style.bottom = 'auto';
        const top = trigger.top >= box.height + 8 ? trigger.top - box.height : trigger.bottom;
        tooltip.style.top = `${top - anchor.top}px`;
      });
    }
    for (const event of ['pointerleave', 'focusout']) {
      note.addEventListener(event, () => { delete note.dataset.active; });
    }
  }
  const buildButtons = [...document.querySelectorAll('[data-build-choice]')];
  if (buildButtons.length) {
    const buildPanels = [...document.querySelectorAll('[data-build-panel]')];
    let currentBuild;
    function showBuild(id) {
      const selected = buildButtons.find(button => button.dataset.buildChoice === id) || buildButtons[0];
      for (const button of buildButtons) button.setAttribute('aria-pressed', String(button.dataset.buildChoice === selected.dataset.buildChoice));
      for (const panel of buildPanels) panel.hidden = panel.dataset.buildPanel !== selected.dataset.buildChoice;
      for (const note of statNotes) delete note.dataset.active;
      currentBuild = selected.dataset.buildChoice;
      return selected.dataset.buildChoice;
    }
    function readBuildLocation() {
      const linked = buildButtons.find(button => location.hash.startsWith(`#build-${button.dataset.buildChoice}-stat-`));
      const requested = linked?.dataset.buildChoice || new URLSearchParams(location.search).get('build');
      const selected = buildButtons.find(button => button.dataset.buildChoice === requested) || buildButtons[0];
      if (currentBuild !== selected.dataset.buildChoice) showBuild(selected.dataset.buildChoice);
    }
    for (const button of buildButtons) button.addEventListener('click', () => {
      const id = showBuild(button.dataset.buildChoice);
      const params = new URLSearchParams(location.search);
      params.set('build', id);
      const hash = location.hash.startsWith('#build-') ? '#targets' : location.hash;
      try { history.replaceState(history.state, '', location.pathname + '?' + params.toString() + hash); } catch { /* Offline files may restrict history. */ }
    });
    window.addEventListener('popstate', readBuildLocation);
    window.addEventListener('hashchange', readBuildLocation);
    readBuildLocation();
  }
  function guideMemberSlot(data, params) {
    const id = params.get('member');
    if (!id) return null;
    const requestedSlot = params.get('slot');
    if ((!requestedSlot || id === requestedSlot) && data.members.some(member => member.id === id)) return { id, slot: id };
    const options = data.alternatives.filter(choice => choice.id === id);
    const choice = requestedSlot ? options.find(item => item.replaces === requestedSlot) : options[0];
    return choice ? { id, slot: choice.replaces } : null;
  }

  const partyLineups = new Map();
  function writePartyLineup(params, lineup) {
    if (lineup) params.set('lineup', lineup);
    else params.delete('lineup');
  }
  function partyHistoryState() {
    return {
      ...history.state,
      hsrPartyLineups: Object.fromEntries([...partyLineups].map(([id, read]) => [id, read()])),
    };
  }

  for (const group of document.querySelectorAll('[data-choice-group]')) {
    const buttons = [...group.querySelectorAll('[data-choice]')];
    const panels = [...group.querySelectorAll('[data-choice-panel]')];
    const isPartyGroup = group.dataset?.partyGroup !== undefined;
    const locationKey = group.dataset?.choiceParam || (isPartyGroup ? 'party' : ['cone', 'relic'].find(kind => group.dataset?.[`${kind}Group`] !== undefined));
    const choiceId = button => button.dataset.choiceId || (isPartyGroup ? button.dataset.choice.slice('party-'.length) : button.dataset[`${locationKey}Id`]);
    let available = buttons;
    function availableChoices() {
      if (!isPartyGroup) return buttons;
      const params = new URLSearchParams(location.search);
      if (!params.get('member')) return buttons;
      const matching = buttons.filter(button => {
        const panel = panels.find(item => item.id === button.dataset.choice);
        const preview = panel?.querySelector('[data-preview-data]');
        return preview && guideMemberSlot(JSON.parse(preview.textContent), params);
      });
      return matching.length ? matching : buttons;
    }

    function showChoice(button) {
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      for (const panel of panels) panel.hidden = panel.id !== button.dataset.choice;
    }
    function readChoiceLocation() {
      const requested = new URLSearchParams(location.search).get(locationKey);
      available = availableChoices();
      if (isPartyGroup) for (const button of buttons) button.hidden = !available.includes(button);
      const selected = available.find(button => choiceId(button) === requested) || available[0];
      if (selected) showChoice(selected);
    }
    for (const button of buttons) button.addEventListener('click', () => {
      if (!available.includes(button)) return;
      showChoice(button);
      if (!locationKey) return;
      const params = new URLSearchParams(location.search);
      params.set(locationKey, choiceId(button));
      if (isPartyGroup) writePartyLineup(params, partyLineups.get(choiceId(button))?.());
      try { history.replaceState(isPartyGroup ? partyHistoryState() : history.state, '', location.pathname + '?' + params.toString() + location.hash); } catch { /* Local files may restrict history. */ }
    });
    if (locationKey) {
      window.addEventListener('popstate', readChoiceLocation);
      readChoiceLocation();
      if (['cone', 'weapon', 'formation'].includes(locationKey)) group.dataset.choiceReady = 'true';
    }
  }

  for (const preview of document.querySelectorAll('[data-party-preview]')) {
    const data = JSON.parse(preview.querySelector('[data-preview-data]').textContent);
    const pinned = guideMemberSlot(data, new URLSearchParams(location.search));
    const pinnedRow = pinned && data.alternatives.some(choice =>
      choice.id === pinned.id && choice.replaces === pinned.slot && choice.lineupOnly)
      ? data.lineups?.find(row => row.members[data.members.findIndex(member => member.id === pinned.slot)] === pinned.id) : null;
    const initial = new Map(data.members.map((member, i) => [member.id, pinnedRow?.members[i] || member.id]));
    if (pinned) initial.set(pinned.slot, pinned.id);
    let selected = new Map(initial);
    const costPanel = preview.querySelector('[data-party-costs]');
    const costs = costPanel && JSON.parse(costPanel.dataset.partyCosts);
    const goals = costPanel?.dataset.partyGoals && JSON.parse(costPanel.dataset.partyGoals);
    const defaultCostPlan = preview.querySelector('[data-cost-default]');
    const selectedCostPlan = preview.querySelector('[data-cost-selected]');
    const defaultCostReferences = preview.querySelector('[data-cost-default-references]');
    const selectedCostReferences = preview.querySelector('[data-cost-selected-references]');
    const variantChoices = preview.querySelectorAll('[data-cost-variant-choice]');
    const lineupChoices = [...variantChoices, ...preview.querySelectorAll('[data-preset-lineup]')];
    const lineupKey = button => button.dataset.costVariantChoice || button.dataset.presetLineup;
    const peerLinks = preview.querySelectorAll('[data-peer-lineup]');
    let activeCostVariant = null;
    const slots = [...preview.querySelectorAll('[data-member-id]')];
    const buttons = [...preview.querySelectorAll('[data-party-option]')];
    const status = preview.querySelector('[data-preview-status]');
    const reset = preview.querySelector('[data-party-reset]');
    const operation = preview.querySelector('[data-preview-operation]');
    const operations = operation.querySelector('ul');
    const calculatorLink = preview.querySelector('[data-calculator-link]');
    const calculatorUnavailable = preview.querySelector('[data-calculator-unavailable]');
    const characterNames = new Map([...data.members, ...data.alternatives].map(member => [member.id, member.name]));
    if (pinned) {
      const slot = slots.find(item => item.dataset.memberId === pinned.slot);
      const choices = slot.querySelector('[data-slot-alternatives]');
      if (choices) choices.hidden = true;
      for (const badges of slot.querySelectorAll('.portrait-options')) badges.hidden = true;
      const marker = slot.querySelector('[data-guide-fixed]');
      if (marker) marker.hidden = data.coreMemberIds.includes(pinned.id);
      const person = preview.querySelector(`[data-member-id="${pinned.slot}"] [data-member-preview="${pinned.id}"] [data-party-member]`);
      if (person) {
        person.removeAttribute('href');
        person.classList.remove('text-link');
        person.querySelector('[data-formation-profile-action]').hidden = true;
        person.querySelector('[data-current-party-member]').hidden = false;
      }
      const position = data.members.findIndex(member => member.id === pinned.slot);
      for (const link of peerLinks) {
        const index = link.dataset.peerMembers.split(',').indexOf(pinned.id);
        if (index < 0) continue;
        const slot = link.dataset.peerSlots.split(',')[index];
        const target = new URL(link.href);
        target.searchParams.set('member', pinned.id);
        if (slot !== pinned.id) target.searchParams.set('slot', slot);
        link.href = target.href;
      }
      for (const button of lineupChoices) {
        button.hidden = lineupKey(button).split(',')[position] !== pinned.id;
        if (button.hidden && button.dataset.presetLineup) {
          const item = button.closest('[data-replaces]');
          if (item) {
            const list = item.closest('[data-slot-alternatives]');
            item.hidden = true;
            const remaining = list.querySelectorAll('[data-replaces]:not([hidden])').length;
            if (!remaining) list.hidden = true;
            else list.querySelector('[data-choice-count]').textContent = `대체 후보 ${remaining}명`;
          }
        }
      }
      const costChoices = preview.querySelector('[data-cost-variant-choices]');
      if (costChoices) {
        const count = [...variantChoices].filter(button => !button.hidden).length;
        costChoices.hidden = count === 0;
        costChoices.querySelector('summary').textContent = `투자 순서가 있는 대체 편성 ${count}개`;
      }
    }

    function blockedReason(slot, id, lineup = selected) {
      if (pinned?.slot === slot && id !== pinned.id) return `${characterNames.get(pinned.id)} 고정 편성입니다.`;
      if (data.coreMemberIds.includes(slot) && id !== slot) return '메인 딜러는 변경할 수 없습니다.';
      if (id !== slot && !data.alternatives.some(item => item.replaces === slot && item.id === id)) return '이 자리의 대체 후보가 아닙니다.';
      for (const [otherSlot, otherId] of lineup) {
        if (otherSlot === slot) continue;
        if (otherId === id) return '이미 다른 자리에 편성된 캐릭터입니다.';
        if (Number(otherId) >= 8000 && Number(id) >= 8000) return '개척자는 한 명만 편성할 수 있습니다.';
      }
      return '';
    }

    const panel = preview.closest?.('[data-choice-panel]');
    const isActive = () => !panel?.hidden;
    const shareableLineup = () => data.members.some(member => selected.get(member.id) !== initial.get(member.id))
      ? data.members.map(member => selected.get(member.id)).join(',') : '';
    partyLineups.set(preview.dataset?.partyPreview, shareableLineup);

    function readPartyLineup() {
      const value = isActive() ? new URLSearchParams(location.search).get('lineup')
        : history.state?.hsrPartyLineups?.[preview.dataset?.partyPreview];
      const ids = typeof value === 'string' ? value.split(',') : [];
      selected = new Map(initial);
      if (ids?.length === data.members.length) {
        const lineup = new Map(data.members.map(({ id }, index) => [id, ids[index]]));
        if ([...lineup].every(([slot, id]) => !blockedReason(slot, id, lineup))) selected = lineup;
      }
      renderPreview();
    }

    function updatePartyLineup() {
      if (!isActive()) return;
      const params = new URLSearchParams(location.search);
      writePartyLineup(params, shareableLineup());
      try { history.replaceState(partyHistoryState(), '', location.pathname + (params.size ? '?' + params.toString() : '') + location.hash); }
      catch { /* The selection remains usable on restricted local files. */ }
    }

    function renderPreview() {
      const changes = data.members.filter(member => selected.get(member.id) !== member.id);
      const rosterIds = data.members.map(member => selected.get(member.id));
      const key = rosterIds.join(',');
      const published = data.lineups?.find(row => row.members.join(',') === key);
      const splitPreset = !published && data.alternatives.some(choice =>
        choice.lineupOnly && selected.get(choice.replaces) === choice.id);
      if (data.calculator && calculatorLink && calculatorUnavailable) {
        const unsupported = rosterIds.filter(id => !data.calculator.slots[id]);
        calculatorLink.hidden = unsupported.length > 0;
        calculatorUnavailable.hidden = unsupported.length === 0;
        calculatorUnavailable.textContent = unsupported.length
          ? `계산기 미지원 캐릭터 · ${unsupported.map(id => characterNames.get(id)).join(', ')}` : '';
        if (unsupported.length) calculatorLink.removeAttribute('href');
        else calculatorLink.setAttribute('href', data.calculator.href + rosterIds.map(id => data.calculator.slots[id]).join(','));
      }
      for (const slot of slots) {
        const originalId = slot.dataset.memberId;
        const selectedId = selected.get(originalId);
        for (const card of slot.querySelectorAll('[data-member-preview]')) card.hidden = card.dataset.memberPreview !== selectedId;
        const selectedLabel = slot.querySelector('[data-selected-replacement]');
        if (selectedLabel) {
          selectedLabel.hidden = selectedId === originalId;
          selectedLabel.textContent = selectedLabel.hidden ? '' : `선택 · ${characterNames.get(selectedId)}`;
        }
      }
      for (const button of buttons) {
        const blocked = blockedReason(button.dataset.slot, button.dataset.partyOption);
        button.setAttribute('aria-pressed', String(selected.get(button.dataset.slot) === button.dataset.partyOption));
        button.setAttribute('aria-disabled', String(Boolean(blocked)));
        if (blocked) button.setAttribute('title', blocked);
        else button.removeAttribute('title');
      }
      for (const button of lineupChoices) button.setAttribute('aria-pressed', String(lineupKey(button) === key));
      for (const link of peerLinks) link.hidden = link.dataset.peerLineup !== key;
      if (costs) {
        const roster = data.members.map(member => selected.get(member.id) === member.id ? member :
          data.alternatives.find(candidate => candidate.id === selected.get(member.id) && candidate.replaces === member.id));
        preview.querySelector('[data-cost-base]').textContent = roster.reduce((sum, member) => sum + costs[member.id], 0);
        preview.querySelector('[data-cost-breakdown]').textContent = roster.map(member => member.name + ' ' + costs[member.id]).join(' + ');
        if (goals) {
          preview.querySelector('[data-cost-goal]').textContent = roster.reduce((sum, member) => sum + goals[member.id], 0);
          preview.querySelector('[data-cost-goal-breakdown]').textContent = roster.map(member => member.name + ' ' + goals[member.id]).join(' + ');
        }
        const variant = changes.length ? preview.querySelector(`[data-cost-variant-key="${key}"]`) : null;
        const missingVariant = changes.length > 0 && !variant;
        preview.querySelector('[data-cost-plan]').hidden = missingVariant;
        const variantNote = preview.querySelector('[data-cost-variant]');
        if (variantNote) variantNote.hidden = !missingVariant;
        if (defaultCostPlan) defaultCostPlan.hidden = changes.length > 0;
        if (defaultCostReferences) defaultCostReferences.hidden = changes.length > 0;
        if (selectedCostPlan && variant !== activeCostVariant) {
          const content = variant?.content.cloneNode(true);
          const references = content?.querySelector('[data-cost-variant-references]');
          selectedCostReferences.replaceChildren(...(references ? [references] : []));
          selectedCostReferences.hidden = !references;
          selectedCostPlan.replaceChildren(...(content ? [content] : []));
          selectedCostPlan.hidden = !variant;
          activeCostVariant = variant;
        }
      }
      reset.hidden = data.members.every(member => selected.get(member.id) === initial.get(member.id));
      preview.querySelector('[data-base-summary]').hidden = Boolean(changes.length);
      preview.querySelector('[data-base-note]').hidden = Boolean(changes.length);
      preview.querySelector('[data-base-operation]').hidden = Boolean(changes.length);
      preview.querySelector('[data-operation-heading]').textContent = published?.label || (changes.length > 1 ? '후보별 교체 조건' : changes.length ? '교체 후 운영·주의사항' : '이렇게 운영하세요');
      preview.querySelector('[data-preview-scope]').textContent = published ? published.note
        : splitPreset ? '함께 교체할 때의 조건입니다. 현재 구성의 운용은 미검증입니다.'
        : changes.length > 1 && activeCostVariant
        ? '선택한 편성의 자리별 교체 효과입니다.'
        : changes.length > 1
        ? '아래는 각 후보를 한 자리만 바꿀 때의 조건입니다. 여러 자리를 바꾼 조합 전체의 운영은 미검증입니다.'
        : '기본 편성에서 이 자리만 바꿀 때의 조건입니다.';
      operation.hidden = !changes.length;
      operations.replaceChildren();
      operations.hidden = Boolean(published);
      if (published) return;
      for (const member of changes) {
        const replacement = data.alternatives.find(item => item.replaces === member.id && item.id === selected.get(member.id));
        const item = document.createElement('li');
        const title = document.createElement('strong');
        title.textContent = `${member.name} → ${replacement.name}`;
        const reason = document.createElement('p');
        reason.textContent = replacement.reason;
        item.append(title, reason);
        operations.append(item);
      }
    }

    for (const button of buttons) button.addEventListener('click', () => {
      const slot = button.dataset.slot;
      const id = button.dataset.partyOption;
      const blocked = blockedReason(slot, id);
      if (blocked) { status.textContent = blocked; return; }
      selected.set(slot, id);
      renderPreview();
      updatePartyLineup();
      const member = data.members.find(item => item.id === slot);
      const name = id === slot ? member.name : data.alternatives.find(item => item.replaces === slot && item.id === id).name;
      status.textContent = id === slot ? `${member.name} 기본 편성으로 복원했습니다.` : `${member.name} 대신 ${name} 편성`;
      if (button.closest('[hidden]')) button.closest('[data-member-id]')?.querySelector('[data-alternative-summary]')?.focus();
    });
    for (const button of lineupChoices) button.addEventListener('click', () => {
      const ids = lineupKey(button).split(',');
      if (ids.length !== data.members.length) return;
      const lineup = new Map(data.members.map((member, index) => [member.id, ids[index]]));
      for (const [slot, id] of lineup) {
        const blocked = blockedReason(slot, id, lineup);
        if (blocked) { status.textContent = blocked; return; }
      }
      selected = lineup;
      renderPreview();
      updatePartyLineup();
      status.textContent = button.dataset.presetLineup
        ? ids.map(id => characterNames.get(id)).join(' · ') + ' 편성'
        : '대체 편성으로 변경했습니다.';
    });
    reset.addEventListener('click', () => {
      selected = new Map(initial);
      renderPreview();
      updatePartyLineup();
      status.textContent = '기본 편성으로 복원했습니다.';
      const target = preview.querySelector('.roster-member:not([hidden]) a[href]') || status;
      if (target === status) status.setAttribute('tabindex', '-1');
      target.focus();
    });
    status.textContent = pinned ? `${characterNames.get(pinned.id)} 고정 편성` : '';
    readPartyLineup();
    window.addEventListener('popstate', readPartyLineup);
  }

  const gameCatalog = document.querySelector('[data-game-catalog]');
  if (gameCatalog) {
    const views = [...gameCatalog.querySelectorAll('[data-view]')];
    const panels = [...gameCatalog.querySelectorAll('[data-view-panel]')];
    const categories = [...gameCatalog.querySelectorAll('[data-category]')];
    const parties = [...gameCatalog.querySelectorAll('[data-party]')];
    const partyLinks = new Map(parties.map(party => [party, party.getAttribute('href')]));
    const partyVariants = new Map(parties.filter(party => party.dataset.partyVariants).map(party => [party, JSON.parse(party.dataset.partyVariants)]));
    const partySearch = gameCatalog.querySelector('[data-party-query]');
    const partyTypes = gameCatalog.querySelector('[data-party-types]');
    const typeToggle = gameCatalog.querySelector('[data-party-toggle]');
    const resonators = [...gameCatalog.querySelectorAll('[data-resonator]')];
    let resonance;
    for (const button of resonators) button.addEventListener('click', () => {
      resonance = button === resonance ? resonators[0] : button;
      renderCatalog(true);
    });
    function renderResonance() {
      const id = resonance.dataset.resonator;
      for (const button of resonators) button.setAttribute('aria-pressed', String(resonance === button));
      let peers = 0;
      for (const group of gameCatalog.querySelectorAll('[data-resonance-group]')) {
        group.hidden = !!id && group.dataset.resonanceGroup !== resonance.dataset.resonance;
        if (group.hidden) continue;
        for (const link of group.querySelectorAll('[data-squad-link]')) {
          const peer = link.dataset.squadLink;
          link.hidden = peer === id || (id.startsWith('detective-') && peer.startsWith('detective-'));
          if (!link.hidden) peers++;
        }
      }
      const label = gameCatalog.querySelector('[data-resonance-caption]');
      label.textContent = id ? resonance.title + (peers ? ' · 같은 속성 ' + peers + '명' : ' · 같은 속성 동료 미등록') : '';
    }
    const squadRoot = gameCatalog.querySelector('[data-squad-explorer]');
    const squad = squadRoot ? createPartyBrowser(squadRoot, normalizeName, matchesQueryText, () => renderCatalog(true)) : null;
    const partyClear = gameCatalog.querySelector('[data-party-clear]');
    const characters = [...gameCatalog.querySelectorAll('[data-character]')];
    const characterSearch = new Map(characters.map(card => [card, normalizeName(card.dataset.search)]));
    const search = gameCatalog.querySelector('[data-character-query]');
    const characterGrid = gameCatalog.querySelector('[data-character-grid]');
    const sort = gameCatalog.querySelector('[data-character-sort]');
    const elementButtons = [...gameCatalog.querySelectorAll('[data-character-element]')];
    const rarityButtons = [...gameCatalog.querySelectorAll('[data-character-rarity]')];
    const filterRows = gameCatalog.querySelectorAll('[data-character-filter-row]');
    const upcomingSwitch = gameCatalog.querySelector('[data-show-upcoming]');
    const ownedSwitch = gameCatalog.querySelector('[data-character-owned]');
    const preferences = window.ArchiveCatalogPreferences?.(favoritesChanged => {
      if (favoritesChanged && selectedSort === 'favorite') renderedSort = '';
      renderCatalog();
    });
    if (preferences && ownedSwitch) ownedSwitch.parentElement.hidden = false;
    const pathButtons = [...gameCatalog.querySelectorAll('[data-character-path]')];
    const clear = gameCatalog.querySelector('[data-character-clear]');
    function filterGroups(buttons, key) {
      const groups = new Map();
      for (const button of buttons) {
        const value = button.dataset[key];
        groups.set(value, value);
        for (const alias of (button.dataset.characterAliases || '').split('|').filter(Boolean)) groups.set(alias, value);
      }
      return groups;
    }
    const elementGroups = filterGroups(elementButtons, 'characterElement');
    const rarityGroups = filterGroups(rarityButtons, 'characterRarity');
    const byName = new Intl.Collator('ko').compare;
    const nameOrder = (left, right) => byName(left.dataset.name, right.dataset.name);
    const releaseOrder = (left, right, direction) => (
      direction * (Number(left.dataset.upcoming !== undefined) - Number(right.dataset.upcoming !== undefined))
      || direction * (left.dataset.previewVersion || '').localeCompare(right.dataset.previewVersion || '', 'ko', { numeric: true })
      || Number(Boolean(right.dataset.releaseDate)) - Number(Boolean(left.dataset.releaseDate))
      || direction * left.dataset.releaseDate.localeCompare(right.dataset.releaseDate)
      || Number(right.dataset.limited !== undefined) - Number(left.dataset.limited !== undefined)
      || nameOrder(left, right)
    );
    const characterOrders = {
      'release-desc': (left, right) => releaseOrder(left, right, -1),
      'release-asc': (left, right) => releaseOrder(left, right, 1),
      'name-asc': nameOrder,
      'name-desc': (left, right) => nameOrder(right, left),
      favorite: (left, right) => Number(preferences?.favorite(right)) - Number(preferences?.favorite(left)) || releaseOrder(left, right, -1),
    };
    const sortChoices = sort?.options ? Array.from(sort.options, option => option.value) : Object.keys(characterOrders);
    const defaultSort = sortChoices[0];
    let view = gameCatalog.dataset.defaultKind;
    let category = '';
    let explicitCategory = false;
    const widen = gameCatalog.querySelector('[data-party-widen]');
    let selectedElement = '';
    let selectedPath = '';
    let selectedRarity = '';
    let selectedSort = defaultSort;
    let renderedSort = defaultSort;
    const releaseJump = gameCatalog.querySelector('[data-release-jump]');
    let firstReleased;
    function updateReleaseJump() {
      if (!releaseJump) return;
      // Use the actual rendered row. A narrow mobile viewport, text zoom or a
      // filter can change which previews occupy the first row.
      firstReleased = undefined;
      let wraps = false;
      if (view === 'character' && selectedSort === 'release-desc') {
        const visible = [...characterGrid.children].filter(el => !el.hidden && el.hasAttribute('data-character'));
        const start = visible.findIndex(el => !el.hasAttribute('data-upcoming'));
        if (start > 1 && visible[start - 1].offsetTop > visible[0].offsetTop) {
          firstReleased = visible[start];
          wraps = true;
        }
      }
      releaseJump.hidden = !wraps;
    }
    releaseJump?.addEventListener('click', () => {
      firstReleased?.focus({ preventScroll:true });
      firstReleased?.scrollIntoView({ block:'start' });
    });
    if (releaseJump && typeof ResizeObserver !== 'undefined') new ResizeObserver(updateReleaseJump).observe(characterGrid);

    function renderCatalog(writeLocation = false) {
      if (view === 'party') squad?.render();
      if (view === 'party' && resonance) renderResonance();
      for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.view === view));
      for (const panel of panels) panel.hidden = panel.dataset.viewPanel !== view;
      const acrossTypes = !explicitCategory;
      for (const button of categories) button.setAttribute('aria-pressed', String(!acrossTypes && button.dataset.category === category));
      if (view === 'party') revealPartyType();
      const partyWords = (partySearch?.value || '').trim().split(/\s+/).filter(Boolean).map(normalizeName);
      let partyCount = 0, otherMatches = 0;
      for (const party of parties) {
        const variants = partyVariants.get(party);
        const matchingVariant = variants?.find(variant => {
          const target = normalizeName(variant.search);
          return partyWords.every(word => matchesQueryText(target, word));
        });
        const partyTarget = variants ? '' : normalizeName(party.dataset.partySearch || '');
        const matches = variants ? Boolean(matchingVariant) : partyWords.every(word => matchesQueryText(partyTarget, word));
        party.hidden = (!acrossTypes && party.dataset.party !== category) || !matches;
        if (party.hidden && matches) otherMatches++;
        if (variants) party.setAttribute('href', partyWords.length && matchingVariant ? matchingVariant.href : partyLinks.get(party));
        const matchLabel = party.querySelector('[data-party-match]');
        if (matchLabel) {
          const matchedMember = matchingVariant?.members?.some(name =>
            partyWords.some(word => matchesQueryText(normalizeName(name), word)));
          matchLabel.textContent = partyWords.length ? matchingVariant?.label || (matchedMember ? '기본 멤버' : '') : '';
          matchLabel.hidden = !matchLabel.textContent;
        }
        if (!party.hidden) partyCount++;
      }
      if (partySearch) {
        gameCatalog.querySelector('[data-party-count]').textContent = `${partyCount}개 파티`;
        gameCatalog.querySelector('[data-party-empty]').hidden = partyCount !== 0;
        partyClear.hidden = !partySearch.value;
        if (widen) {
          widen.hidden = !partyWords.length || !otherMatches;
          widen.textContent = '다른 유형 ' + otherMatches + '건 함께 보기';
        }
      }
      for (const button of elementButtons) button.setAttribute('aria-pressed', String(button.dataset.characterElement === selectedElement));
      for (const button of pathButtons) button.setAttribute('aria-pressed', String(button.dataset.characterPath === selectedPath));
      for (const button of rarityButtons) button.setAttribute('aria-pressed', String(button.dataset.characterRarity === selectedRarity));
      const hideUpcoming = upcomingSwitch && !upcomingSwitch.checked;
      const ownedOnly = preferences && ownedSwitch?.checked;
      if (sort) {
        sort.value = selectedSort;
        if (selectedSort !== renderedSort) {
          characterGrid.append(...[...characters].sort(characterOrders[selectedSort]));
          renderedSort = selectedSort;
        }
      }
      let count = 0;
      const query = normalizeName(search?.value || '');
      for (const character of characters) {
        const matchesName = matchesQueryText(characterSearch.get(character), query);
        const matchesElement = !selectedElement || elementGroups.get(character.dataset.element) === selectedElement;
        const matchesPath = !selectedPath || character.dataset.path === selectedPath;
        const matchesRarity = !selectedRarity || rarityGroups.get(character.dataset.rarity) === selectedRarity;
        character.hidden = !(matchesName && matchesElement && matchesPath && matchesRarity)
          || Boolean(ownedOnly && (character.dataset.upcoming !== undefined || !preferences.owned(character)))
          || Boolean(hideUpcoming && character.dataset.upcoming !== undefined);
        if (!character.hidden) count++;
      }
      if (search) {
        gameCatalog.querySelector('[data-character-count]').textContent = `${count}명`;
        gameCatalog.querySelector('[data-character-empty]').hidden = count !== 0;
        updateReleaseJump();
        clear.hidden = !search.value.trim() && !selectedElement && !selectedPath && !selectedRarity && !hideUpcoming && !ownedOnly;
      }
      if (writeLocation) {
        const params = new URLSearchParams();
        params.set('view', view);
        const potential = new URLSearchParams(location.search).get('zzzBase');
        if (potential && squadRoot?.dataset.squadGame === 'zzz') params.set('zzzBase', potential);
        if (category && explicitCategory) params.set('category', category);
        if (search?.value.trim()) params.set('q', search.value.trim());
        squad?.write(params);
        if (resonance?.dataset.resonator) params.set('resonance', resonance.dataset.resonator);
        if (partySearch?.value.trim()) params.set('pq', partySearch.value.trim());
        if (selectedElement) params.set('element', selectedElement);
        if (selectedRarity) params.set('rarity', selectedRarity);
        if (hideUpcoming) params.set('upcoming', '0');
        if (ownedOnly) params.set('owned', '1');
        if (selectedPath) params.set('path', selectedPath);
        if (sort && selectedSort !== defaultSort) params.set('sort', selectedSort);
        try { history.replaceState(history.state, '', location.pathname + '?' + params.toString()); } catch { /* Local files may restrict history. */ }
      }
    }

    function revealFilter(row, button) {
      if (!button || !row.clientWidth || row.scrollWidth <= row.clientWidth) return;
      const bounds = row.getBoundingClientRect();
      const chip = button.getBoundingClientRect();
      if (chip.left < bounds.left) row.scrollLeft += chip.left - bounds.left;
      else if (chip.right > bounds.right) row.scrollLeft += chip.right - bounds.right;
    }

    function revealPartyType() {
      if (!partyTypes?.clientWidth) return;
      if (typeToggle.getAttribute('aria-expanded') === 'true') return;
      typeToggle.hidden = partyTypes.scrollWidth <= partyTypes.parentElement.clientWidth + 1;
      revealFilter(partyTypes, partyTypes.querySelector('[aria-pressed=true]'));
    }

    if (partyTypes && typeToggle) {
      function expandTypes(open) {
        typeToggle.hidden = false;
        typeToggle.setAttribute('aria-expanded', String(open));
        typeToggle.setAttribute('aria-label', open ? '파티 유형 접기' : '파티 유형 펼치기');
        partyTypes.classList.toggle('show-options', open);
        if (open) partyTypes.scrollLeft = 0;
        else revealPartyType();
      }
      if (history.state?.partyTypesOpen) expandTypes(true);
      typeToggle.addEventListener('click', () => {
        const open = typeToggle.getAttribute('aria-expanded') !== 'true';
        expandTypes(open);
        try { history.replaceState({ ...history.state, partyTypesOpen: open }, ''); } catch { /* Local file. */ }
      });
      partyTypes.addEventListener('focusin', event => revealFilter(partyTypes, event.target.closest('button')));
      if (window.ResizeObserver) new ResizeObserver(revealPartyType).observe(partyTypes.parentElement);
    }

    function revealSelectedFilters() {
      for (const row of filterRows) revealFilter(row, row.querySelector('button[aria-pressed="true"]'));
    }
    for (const row of filterRows) {
      row.addEventListener('focusin', event => revealFilter(row, event.target.closest('button')));
      const legend = row.parentElement?.querySelector('legend');
      if (!legend || !window.ResizeObserver) continue;
      const title = legend.textContent;
      const plain = document.createElement('span');
      const toggle = document.createElement('button');
      plain.textContent = toggle.textContent = title;
      toggle.type = 'button';
      toggle.className = 'facet-expand';
      const key = row.dataset.characterFilterRow;
      row.id = 'facet-options-' + key;
      toggle.setAttribute('aria-controls', row.id);
      legend.replaceChildren(plain);
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'facet-tail';
      more.hidden = true;
      more.setAttribute('aria-controls', row.id);
      row.after(more);
      const measure = () => {
        const folded = !row.classList.contains('show-options') && row.clientWidth && row.scrollWidth > row.clientWidth + 1;
        more.hidden = !folded;
        if (!folded) return;
        const bounds = row.getBoundingClientRect();
        const outside = [...row.children].filter(chip => {
          const box = chip.getBoundingClientRect();
          return box.left < bounds.left - 1 || box.right > bounds.right + 1;
        }).length;
        more.textContent = '+' + outside;
        more.setAttribute('aria-label', title + ' 필터 펼치기 · 가려진 항목 ' + outside + '개');
      };
      more.addEventListener('click', () => { toggle.click(); toggle.focus({ preventScroll: true }); });
      row.addEventListener('scroll', measure, { passive: true });
      function expand(open) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', title + ' 필터 ' + (open ? '접기' : '펼치기'));
        row.classList.toggle('show-options', open);
        // The overflow button changes both the available width and the chip widths.
        measure();
        if (open) row.scrollLeft = 0;
        else revealFilter(row, row.querySelector('[aria-pressed=true]'));
      }
      expand(history.state?.catalogFilters?.[key] === true);
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        expand(open);
        try {
          history.replaceState({ ...history.state, catalogFilters: { ...history.state?.catalogFilters, [key]: open } }, '');
        } catch { /* file URLs may restrict history */ }
      });
      new ResizeObserver(() => {
        const expanded = row.classList.contains('show-options');
        // Give every visible option a complete tap target, including the last
        // one before the overflow button. Account for long labels and stars.
        if (row.clientWidth && !expanded && matchMedia('(max-width: 600px)').matches) {
          const widths = [...row.children].map(chip => {
            const range = document.createRange();
            range.selectNodeContents(chip);
            return Math.ceil(range.getBoundingClientRect().width) + 16;
          });
          const count = Math.max(1,Math.floor((row.clientWidth+6)/(Math.max(62,...widths)+6)));
          row.style.setProperty('--visible-filters',String(count));
        }
        const canExpand = matchMedia('(max-width: 600px)').matches && (expanded || row.scrollWidth > row.clientWidth);
        const label = canExpand ? toggle : plain;
        if (legend.firstChild !== label) legend.replaceChildren(label);
        if (!expanded) revealFilter(row, row.querySelector('[aria-pressed=true]'));
        measure();
      }).observe(row);
    }

    function readCatalogLocation(initial = false) {
      // Inputs can already be in use while deferred scripts are still loading.
      const typedName = initial === true && search?.value;
      const typedParty = initial === true && partySearch?.value;
      const previous = [view, selectedElement, selectedPath, selectedRarity];
      const params = new URLSearchParams(location.search);
      const requested = params.get('view');
      // Older Zenless links use view=agents for the default character catalog.
      view = views.some(button => button.dataset.view === requested) ? requested : gameCatalog.dataset.defaultKind;
      explicitCategory = categories.some(button => button.dataset.category === params.get('category'));
      category = explicitCategory ? params.get('category') : '';
      if (search) search.value = (typedName || params.get('q') || '').slice(0, 80);
      squad?.read(params);
      resonance = resonators.find(b => b.dataset.resonator === params.get('resonance')) || resonators[0];
      if (resonance?.dataset.resonator) resonance.closest('details').open = true;
      if (partySearch) partySearch.value = (typedParty || params.get('pq') || '').slice(0, 80);
      selectedElement = elementGroups.get(params.get('element')) || '';
      selectedPath = pathButtons.some(button => button.dataset.characterPath === params.get('path')) ? params.get('path') : '';
      selectedRarity = rarityGroups.get(params.get('rarity')) || '';
      if ((selectedElement && selectedElement !== params.get('element')) || (selectedRarity && selectedRarity !== params.get('rarity'))) {
        if (selectedElement) params.set('element', selectedElement);
        if (selectedRarity) params.set('rarity', selectedRarity);
        try { history.replaceState(history.state, '', location.pathname + '?' + params + location.hash); } catch { /* Local files may restrict history. */ }
      }
      if (upcomingSwitch) upcomingSwitch.checked = params.get('upcoming') !== '0';
      if (ownedSwitch) ownedSwitch.checked = params.get('owned') === '1';
      const requestedSort = params.get('sort');
      selectedSort = sortChoices.includes(requestedSort) ? requestedSort : defaultSort;
      renderCatalog(Boolean(typedName || typedParty));
      if ([view, selectedElement, selectedPath, selectedRarity].some((value, index) => value !== previous[index])) revealSelectedFilters();
    }
    for (const button of views) button.addEventListener('click', () => {
      view = button.dataset.view;
      renderCatalog(true);
      revealSelectedFilters();
    });
    for (const button of categories) button.addEventListener('click', () => {
      explicitCategory = category !== button.dataset.category;
      category = explicitCategory ? button.dataset.category : '';
      renderCatalog(true);
    });
    widen?.addEventListener('click', () => {
      explicitCategory = false;
      category = '';
      renderCatalog(true);
      partySearch.focus({ preventScroll: true });
    });
    search?.addEventListener('input', () => renderCatalog(true));
    partySearch?.addEventListener('input', () => renderCatalog(true));
    partyClear?.addEventListener('click', () => {
      partySearch.value = '';
      renderCatalog(true);
      partySearch.focus();
    });
    sort?.addEventListener('change', () => {
      selectedSort = sort.value;
      renderCatalog(true);
    });
    for (const button of elementButtons) button.addEventListener('click', () => {
      selectedElement = selectedElement === button.dataset.characterElement ? '' : button.dataset.characterElement;
      renderCatalog(true);
    });
    for (const button of pathButtons) button.addEventListener('click', () => {
      selectedPath = selectedPath === button.dataset.characterPath ? '' : button.dataset.characterPath;
      renderCatalog(true);
    });
    for (const button of rarityButtons) button.addEventListener('click', () => {
      selectedRarity = selectedRarity === button.dataset.characterRarity ? '' : button.dataset.characterRarity;
      renderCatalog(true);
    });
    ownedSwitch?.addEventListener('change', () => renderCatalog(true));
    upcomingSwitch?.addEventListener('change', () => renderCatalog(true));
    clear?.addEventListener('click', () => {
      selectedRarity = '';
      if (upcomingSwitch) upcomingSwitch.checked = true;
      if (ownedSwitch) ownedSwitch.checked = false;
      search.value = '';
      selectedElement = '';
      selectedPath = '';
      for (const row of filterRows) row.scrollLeft = 0;
      renderCatalog(true);
      search.focus();
    });
    window.addEventListener('popstate', readCatalogLocation);
    readCatalogLocation(true);
    gameCatalog.dataset.ready = '';
  }

  const catalog = document.querySelector('[data-catalog]');
  if (!catalog) return;
  const query = catalog.querySelector('[data-query]');
  const game = catalog.querySelector('[data-game-filter]');
  const type = catalog.querySelector('[data-type-filter]');
  const entries = [...catalog.querySelectorAll('[data-entry]')];
  const cards = window.ArchiveDirectory && window.ArchiveSearchCards?.(window.ArchiveDirectory, window.ArchivePreview);
  // Search entries are already trimmed and whitespace-normalized at build
  // time. A query is split into words, so folding spaces a second time on
  // hundreds of guide bodies is unnecessary.
  const searchText = value => value.normalize('NFKC').toLowerCase().replace(/[·•・★☆「」『』]/g, '');
  const searchName = value => value.normalize('NFKC').toLowerCase().replace(/[·•・★☆「」『』\s.()&]/g,'');
  const chips = [...catalog.querySelectorAll('[data-kind-filter]')];
  let selectedKind = '';
  const partyIndex = JSON.parse(catalog.querySelector('[data-search-parties]')?.textContent || '{}');
  const gearTokens = JSON.parse(catalog.querySelector('[data-search-gear-tokens]')?.textContent || '[]');
  const gearNames = new Map();
  const gearName = token => {
    if (!gearNames.has(token)) gearNames.set(token, searchName(gearTokens[token] ?? token));
    return gearNames.get(token);
  };
  const indexItem = (dataset, originalHref, entry, source) => ({
    teams: dataset.kind === 'party' && partyIndex[dataset.game],
    entry, dataset, originalHref, source,
    gearMatch: '',
    compact: null,
    chosung: null,
    compactChosung: null,
  });
  const indexedEntries = entries.map(entry => indexItem(entry.dataset,entry.getAttribute('href'),entry));
  if (cards) {
    const pending = catalog.querySelector('[data-next-entries]');
    for (const row of JSON.parse(pending?.textContent || '[]')) {
      const source = cards.record(row);
      if (source) indexedEntries.push(indexItem(source.dataset,source.href,null,source));
    }
  }
  const grid = catalog.querySelector('.doc-grid');
  const experience = window.ArchiveSearch?.(catalog, searchName, () => { limit=20; update(true); }, matchesQueryText);
  const more = experience && catalog.querySelector('[data-search-more]');
  let limit = 20;
  let renderedOrder = entries;

  // Scrolling and game-only filters don't need to normalize every guide or
  // decode individual weapon links. Index a visible game once on first query.
  function indexForQuery(item) {
    if (item.text !== undefined) return;
    const {dataset} = item;
    item.text = searchText(dataset.search);
    item.name = searchName(dataset.searchName || '');
    item.aliases = (dataset.searchAliases || '').split('|').filter(Boolean).map(searchName);
    item.related = dataset.searchRelated?.split('|').filter(Boolean).map(searchName);
    const gear = dataset.searchGear;
    item.gear = gear && (Array.isArray(gear) ? gear : JSON.parse(gear)).map(([name, suffix]) =>
      [gearName(name), gearTokens[suffix] ?? suffix]);
    if (item.teams && !item.teams.index) {
      item.teams.labels = new Set(item.teams.labels.map(searchName));
      const names = new Map(Object.entries(item.teams.people).map(([id, name]) => [id,searchName(name)]));
      item.teams.index = item.teams.entries.map(([title, ...members]) =>
        [searchName(title), ...members.map(id => names.get(String(id)))]);
    }
  }

  function excerpt(item, words) {
    const terms = words.map(t => t.namePart).sort((a,b) => b.length-a.length);
    const phrases = [item.originalSummary, ...item.dataset.search.split(' · ')].filter(Boolean);
    let best = '', score = 0, offset = 0;
    for (const phrase of phrases) {
      const compact = normalizeName(phrase);
      const hits = terms.filter(t => t && matchesQueryText(compact,t));
      const weight = hits.length * 2 + Number(phrase.length > 10);
      if (!hits.length || weight <= score) continue;
      best = phrase;
      score = weight;
      const match = hits[0];
      const at = (hasChosung(match) ? toChosung(compact) : compact).indexOf(match);
      offset = 0;
      for (let index=0; index<at && offset<phrase.length; offset++) {
        if (normalizeName(phrase[offset])) index++;
      }
    }
    if (!best) return item.originalSummary;
    const begin = Math.max(0,offset-22), end = Math.max(begin+62,offset+terms[0].length+12);
    return (begin ? '…' : '') + best.slice(begin,end) + (end < best.length ? '…' : '');
  }

  function showCard(item, words) {
    if (!item.entry) {
      const template = document.createElement('template');
      // Only generated, escaped metadata enters the template. Typed input
      // affects links and excerpts via DOM setters below.
      template.innerHTML = cards.markup(item.source);
      item.entry = template.content.firstElementChild;
    }
    const entry = item.entry;
    const paragraph = entry.querySelector('p');
    item.originalSummary ??= paragraph.textContent;
    const preview = item.teams ? item.squadSummary : words && item.dataset.kind !== 'party'
      ? excerpt(item,words) : item.originalSummary;
    if (paragraph.textContent !== preview) paragraph.textContent = preview;
    if (entry.getAttribute('href') !== item.href) entry.setAttribute('href',item.href);
    entry.toggleAttribute('data-gear-hit',Boolean(item.gearMatch));
    if (item.teams || item.gear) entry.querySelector('.doc-more').firstChild.textContent =
      item.teams ? '편성 보기 ' : item.gearMatch ? '세팅 열기 ' : '읽어보기 ';
    return entry;
  }
  function readLocation(initial = false) {
    const params = new URLSearchParams(location.search);
    const saved = history.state?.searchLimit;
    limit = Number.isSafeInteger(saved) && saved >= 20 && saved <= 50000 ? saved : 20;
    if (query) query.value = (initial && query.value || params.get('q') || '').slice(0, 120);
    if (game) { game.value = initial && game.value || params.get('game') || ''; if (game.selectedIndex < 0) game.value = ''; }
    if (type) { type.value = initial && type.value || params.get('kind') || ''; if (type.selectedIndex < 0) type.value = ''; }
  }
  function update(writeLocation = false) {
    const selection = game?.value || '';
    const kind = type?.value || selectedKind;
    const lookup = experience?.parse(query?.value || '', selection, kind);
    const normalized = normalize(lookup?.remaining ?? query?.value ?? '');
    const words = normalized.split(' ').filter(Boolean).map(word => ({ word, namePart: compactName(word) }));
    const selectedGame = selection || lookup?.game || '';
    const term = compactName(normalized);
    const initialsOnly = words.length === 1 && /^[\u1100-\u1112]{1,3}$/.test(term);
    const ranked = [[], [], [], []];
    let count = 0;
    for (const item of indexedEntries) {
      const {entry, dataset} = item;
      const sharedTool = dataset.game === 'all';
      const href = sharedTool && selectedGame ? item.originalHref + '?game=' + encodeURIComponent(selectedGame) : item.originalHref;
      const relevant = !lookup?.conflict && !lookup?.direct.has(href) &&
        (!selectedGame || sharedTool || dataset.game === selectedGame) && (!kind || dataset.kind === kind);
      if (!relevant) {
        if (!experience && entry) entry.hidden = true;
        continue;
      }
      if (words.length) indexForQuery(item);
      const {text} = item;
      const nameMatch = term && item.name && [item.name, ...item.aliases].some(name => matchesQueryText(name, term));
      const gear = term && !nameMatch && (!initialsOnly || term.length > 2) &&
        (item.gear?.find(([name]) => name === term) || item.gear?.find(([name]) => matchesQueryText(name, term)));
      item.gearMatch = gear?.[1] || '';
      item.href = item.gearMatch ? item.originalHref + item.gearMatch : href;
      let squadMatches = 0;
      if (item.teams) {
        const terms = words.filter(({ namePart }) => !item.teams.labels.has(namePart));
        const needle = terms.map(t => t.word).join(' ').slice(0, 80);
        const groups = new Set();
        for (const [i, parts] of (item.teams.index || item.teams.entries).entries()) {
          if (!terms.every(t => parts.some(part => matchesQueryText(part, t.namePart)))) continue;
          groups.add(item.teams.groups?.[i] ?? i);
          squadMatches++;
        }
        item.href = item.originalHref + (needle ? '&pq=' + encodeURIComponent(needle) : '');
        item.squadSummary = groups.size + '묶음 · ' + squadMatches + '편성';
      }
      const matches = item.teams ? squadMatches : gear || words.every(({ word, namePart }) => {
        if (text.includes(word)) return true;
        if (item.name && namePart && [item.name, ...item.aliases].some(alias => matchesQueryText(alias, namePart))) return true;
        // Keep curated partner names searchable without ranking a Bangboo
        // alongside the agent or matching unrelated prose by two initials.
        if (item.related?.some(name => matchesQueryText(name, namePart))) return true;
        if (initialsOnly && item.name) return false;
        // Names ignore spacing. A body-only hit must be a real phrase.
        if (experience && !hasChosung(word)) return false;
        if (item.compact === null) item.compact = text.replace(/\s+/g, '');
        if (item.compact.includes(word)) return true;
        if (!hasChosung(word)) return false;
        if (item.chosung === null) item.chosung = toChosung(text);
        if (item.chosung.includes(word)) return true;
        if (item.compactChosung === null) {
          item.compactChosung = toChosung(item.compact);
        }
        return item.compactChosung.includes(word);
      });
      if (!experience && entry) entry.hidden = !matches;
      if (matches) {
        count++;
        let rank = !term ? 0 : gear || item.teams ? 2 : 3;
        if (term && item.name) {
          if (item.name === term) rank = 0;
          else if (nameMatch) rank = 1;
        }
        ranked[rank].push(experience ? item : entry);
      }
    }
    if (grid && query && !experience) {
      const next = term ? ranked.flat().concat(entries.filter(entry => entry.hidden)) : entries;
      if (grid.children?.length !== entries.length || next.some((entry, index) => entry !== renderedOrder[index])) {
        grid.append(...next);
        renderedOrder = next;
      }
    }
    if (more) {
      const first = !normalized && !selectedGame && !kind;
      const { results, shortcuts } = experience.render(lookup, first, count);
      const primary = term ? [...ranked[0], ...ranked[1]] : ranked[0];
      const sections = [[term && '이름·별칭',primary],[kind === 'schedule' ? '일정' : '장비 일치',results],['관련 편성·세팅',term ? ranked[2] : []],
        ['설명에서 찾은 자료',term ? ranked[3] : []]];
      const nodes = [];
      renderedOrder = [];
      count += results.length;
      for (const [label,items] of sections) {
        if (!items.length || renderedOrder.length >= limit) continue;
        if (label && (sections.filter(x=>x[1].length).length > 1 || items === ranked[3])) {
          const title = document.createElement('h2');
          title.textContent = label + ' · ' + items.length;
          nodes.push(title);
        }
        for (const item of items.slice(0,limit-renderedOrder.length)) {
          const node = items === results ? experience.resultCard(item) : showCard(item,items === ranked[3] && words);
          nodes.push(node);
          renderedOrder.push(node.matches('a') ? node : node.querySelector('a'));
        }
      }
      grid.replaceChildren(...nodes);
      more.hidden = limit >= count;
      more.textContent = '더 보기 · ' + Math.min(limit, count) + ' / ' + count;
      count += shortcuts;
    }
    catalog.querySelector('[data-count]').textContent = `자료 ${count}개`;
    catalog.querySelector('[data-empty]').hidden = count !== 0;
    if (writeLocation && query) {
      const params = new URLSearchParams();
      if (query.value.trim()) params.set('q', query.value.trim());
      if (selection) params.set('game', selection);
      if (kind) params.set('kind', kind);
      try { history.replaceState({ ...history.state, searchLimit: limit }, '', location.pathname + (params.size ? '?' + params.toString() : '')); } catch { /* Offline files may restrict history updates. */ }
    }
  }
  more?.addEventListener('click', () => {
    const from = limit;
    limit += 20;
    update(true);
    const firstNew = renderedOrder[from];
    firstNew?.focus({ preventScroll: true });
    firstNew?.scrollIntoView({ block: 'nearest' });
  });
  let composing = false;
  function searchInput(event) {
    if (event?.isComposing || composing) return;
    limit = 20;
    update(true);
  }
  query?.addEventListener('compositionstart', () => { composing = true; });
  query?.addEventListener('compositionend', () => { composing = false; searchInput(); });
  for (const field of [query, game, type].filter(Boolean)) field.addEventListener(field === query ? 'input' : 'change', searchInput);
  catalog.querySelector('[data-search-form]')?.addEventListener('submit', event => { event.preventDefault(); if (!composing) update(true); });
  for (const chip of chips) chip.addEventListener('click', () => {
    selectedKind = chip.dataset.kindFilter;
    for (const item of chips) item.setAttribute('aria-pressed', String(item === chip));
    update();
  });
  catalog.querySelector('[data-clear]')?.addEventListener('click', () => { query.value = ''; game.value = ''; type.value = ''; limit=20; update(true); query.focus(); });
  window.addEventListener('popstate', () => { readLocation(); update(); });
  const earlySearch = Boolean(query?.value || game?.value || type?.value);
  readLocation(true);
  update(earlySearch);
  // Give an idle search page a head start on the first keystroke. Never wait
  // for idle time: typing or changing a filter switches to on-demand indexing.
  if (experience && window.requestIdleCallback) {
    let cursor = 0;
    function warmSearch(deadline) {
      if (query.value || game.value || type.value || document.hidden) return;
      const start = performance.now();
      while (cursor < indexedEntries.length && deadline.timeRemaining() > 2 && performance.now() - start < 4) {
        indexForQuery(indexedEntries[cursor++]);
      }
      if (cursor < indexedEntries.length) window.requestIdleCallback(warmSearch);
    }
    window.requestIdleCallback(warmSearch);
  }
  experience?.watch?.(() => {
    if (!query.value.trim() && type.value !== 'schedule') return;
    const focus = document.activeElement;
    const href = focus?.matches('[data-search-link], [data-entry]') && focus.href;
    update();
    if (href && !focus.isConnected) {
      const restored = [...catalog.querySelectorAll('[data-search-link], [data-entry]')].find(link => link.href === href);
      (restored || query).focus({preventScroll:true});
    }
  });
})();
