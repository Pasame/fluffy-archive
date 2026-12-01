(function () {
  'use strict';

  // Path switches share one deployable character. Separately obtained units keep their own IDs.
  // v3.8 special program: https://www.youtube.com/watch?v=VrSInGzFFKs
  const pathFamilies = new Map([
    ...['8001', '8002', '8003', '8004', '8005', '8006', '8007', '8008', '8009', '8010'].map(id => [id, 'trailblazer']),
    ['1001', 'march-7th'], ['1224', 'march-7th'],
  ]);
  const halfNames = ['전반', '후반'];
  const exampleParties = ['hsr-jing-yuan-team', 'hsr-imbibitor-lunae-skill-points'];
  const blockedMessages = { same: '이 파티에서 출전 중', other: '다른 파티에서 출전 중' };

  function deploymentKey(id) {
    return pathFamilies.get(id) || id;
  }

  function createTeam(party) {
    return party ? { party, selected: party.slots.map(slot => slot.member) } : null;
  }

  function findConflicts(teams) {
    if (!teams[0] || !teams[1]) return [];
    const leftSlots = new Map(teams[0].selected.map((member, index) => [deploymentKey(member.id), index]));
    return teams[1].selected.flatMap((member, right) => {
      const left = leftSlots.get(deploymentKey(member.id));
      return left === undefined ? [] : [{ slots: [left, right], members: [teams[0].selected[left], member] }];
    });
  }

  function replacementConflict(teams, half, slot, id) {
    const key = deploymentKey(id);
    if (teams[half].selected.some((member, index) => index !== slot && deploymentKey(member.id) === key)) return 'same';
    if (teams[1 - half]?.selected.some(member => deploymentKey(member.id) === key)) return 'other';
    return '';
  }

  function selectReplacement(teams, half, index, id) {
    const team = teams[half];
    const slot = team?.party.slots[index];
    if (!slot || slot.core || team.selected[index].id === id) return false;
    const choice = [slot.member, ...slot.alternatives].find(member => member.id === id);
    if (!choice || replacementConflict(teams, half, index, id)) return false;
    team.selected[index] = choice;
    return true;
  }

  function mount(root) {
    const doc = root.ownerDocument;
    const parties = new Map(JSON.parse(root.querySelector('[data-team-data]').textContent).map(party => [party.id, party]));
    const teams = [null, null];
    const panels = [...root.querySelectorAll('[data-team-half]')].map(panel => ({
      select: panel.querySelector('[data-team-select]'),
      reset: panel.querySelector('[data-team-reset]'),
      empty: panel.querySelector('[data-team-empty]'),
      selected: panel.querySelector('[data-team-selected]'),
      guide: panel.querySelector('[data-team-guide]'),
      list: panel.querySelector('[data-team-slots]'),
      note: panel.querySelector('[data-team-note]'),
      slots: [],
    }));
    const status = root.querySelector('[data-team-status]');
    const conflictsList = root.querySelector('[data-team-conflicts]');
    const example = root.querySelector('[data-team-example]');

    function element(tag, className, content = '') {
      const node = doc.createElement(tag);
      node.className = className;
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

    function slotView(slot, half, index) {
      const card = element('li', 'planner-slot');
      card.dataset.teamSlot = slot.member.id;
      const member = element('div', 'planner-member');
      const image = portrait(52);
      const copy = element('div', 'planner-member-copy');
      const name = element('a', 'planner-name');
      const role = element('span', 'planner-role');
      const conflict = element('span', 'planner-conflict-label', '중복 출전');
      conflict.hidden = true;
      const condition = element('p', 'planner-condition');
      copy.append(name, role, conflict);
      if (slot.core) copy.append(element('span', 'planner-core', '메인 고정'));
      member.append(image, copy);
      card.append(member, condition);

      const options = [];
      let picker, summary;
      if (!slot.core && slot.alternatives.length) {
        picker = element('details', 'planner-picker');
        summary = element('summary', 'planner-summary', `대체 후보 ${slot.alternatives.length}명`);
        summary.setAttribute('aria-label', `${halfNames[half]} ${slot.member.name} 대체 후보 ${slot.alternatives.length}명`);
        const choices = element('ul', 'planner-choices');
        for (const choice of [slot.member, ...slot.alternatives]) {
          const item = element('li', 'planner-choice');
          const button = element('button', 'planner-choice-button');
          button.type = 'button';
          button.dataset.teamChoice = choice.id;
          const label = choice.id === slot.member.id ? `${choice.name}로 복원` : choice.name;
          const message = element('small', 'planner-choice-message');
          const buttonCopy = element('span', 'planner-choice-copy');
          buttonCopy.append(element('span', '', label), message);
          button.append(portrait(34, choice.image), buttonCopy);
          button.addEventListener('click', () => {
            if (selectReplacement(teams, half, index, choice.id)) update();
          });
          item.append(button);
          if (choice.reason) item.append(element('p', 'planner-condition', choice.reason));
          choices.append(item);
          options.push({ id: choice.id, button, message });
        }
        picker.append(summary, choices);
        card.append(picker);
      }
      return { card, image, name, role, condition, conflict, options, picker, summary };
    }

    function refreshParty(half) {
      const panel = panels[half];
      const party = parties.get(panel.select.value);
      teams[half] = createTeam(party);
      panel.empty.hidden = Boolean(party);
      panel.selected.hidden = !party;
      panel.slots = party ? party.slots.map((slot, index) => slotView(slot, half, index)) : [];
      panel.list.replaceChildren(...panel.slots.map(view => view.card));
      if (party) panel.guide.href = party.guide;
      else panel.guide.removeAttribute('href');
    }

    function update() {
      const conflicts = findConflicts(teams);
      panels.forEach((panel, half) => {
        let changed = 0;
        panel.slots.forEach((view, index) => {
          const slot = teams[half].party.slots[index];
          const member = teams[half].selected[index];
          const replaced = slot.member.id !== member.id;
          if (replaced) changed++;
          view.card.dataset.teamMember = member.id;
          view.card.toggleAttribute('data-team-conflict', conflicts.some(conflict => conflict.slots[half] === index));
          view.conflict.hidden = !view.card.hasAttribute('data-team-conflict');
          if (view.image.getAttribute('src') !== member.image) view.image.src = member.image;
          view.name.href = member.guide;
          view.name.textContent = member.name;
          view.role.textContent = replaced ? `${slot.member.name} 대체` : member.role;
          view.condition.textContent = member.reason || '';
          view.condition.hidden = !replaced;
          for (const option of view.options) {
            const active = option.id === member.id;
            const blocker = active ? '' : replacementConflict(teams, half, index, option.id);
            option.button.disabled = Boolean(blocker);
            option.button.setAttribute('aria-pressed', String(active));
            option.message.textContent = blockedMessages[blocker] || (active ? '선택됨' : '');
            option.message.hidden = !option.message.textContent;
          }
        });
        panel.reset.disabled = changed === 0;
        panel.note.hidden = changed < 2;
      });

      conflictsList.hidden = conflicts.length === 0;
      conflictsList.replaceChildren(...conflicts.map(conflict => {
        const [front, back] = conflict.members;
        const item = element('li', 'planner-conflict');
        item.dataset.teamConflict = '';
        item.append(element('strong', '', front.id === back.id ? front.name : `${front.name} / ${back.name}`));
        const buttons = element('div', 'planner-conflict-actions');
        for (const [half, index] of conflict.slots.entries()) {
          const view = panels[half].slots[index];
          if (!view.options.some(option => !option.button.disabled && option.button.getAttribute('aria-pressed') === 'false')) continue;
          const button = element('button', 'planner-button', `${halfNames[half]}에서 교체`);
          button.type = 'button';
          button.setAttribute('aria-label', `${halfNames[half]}에서 ${conflict.members[half].name} 교체`);
          button.addEventListener('click', () => {
            view.picker.open = true;
            view.summary.focus();
          });
          buttons.append(button);
        }
        if (!buttons.childElementCount) item.append(element('span', 'planner-note', '다른 파티를 선택해 주세요.'));
        else item.append(buttons);
        return item;
      }));
      if (conflicts.length) {
        const names = conflicts.map(({ members: [front, back] }) => front.id === back.id ? front.name : `${front.name}, ${back.name}`);
        status.textContent = `중복 출전 ${conflicts.length}건`;
        status.append(element('span', 'sr-only', ` · ${names.join(' / ')}`));
      } else if (teams.every(Boolean)) status.textContent = '중복 출전 없음';
      else if (teams.some(Boolean)) status.textContent = `${halfNames[teams[0] ? 1 : 0]} 파티를 선택해 주세요.`;
      else status.textContent = '전반과 후반 파티를 선택해 주세요.';
    }

    panels.forEach((panel, half) => {
      panel.select.addEventListener('change', () => {
        refreshParty(half);
        update();
      });
      panel.reset.addEventListener('click', () => {
        refreshParty(half);
        update();
        panel.select.focus();
      });
      refreshParty(half);
    });
    if (exampleParties.every(id => parties.has(id))) {
      example.hidden = false;
      example.addEventListener('click', () => {
        exampleParties.forEach((id, half) => {
          panels[half].select.value = id;
          refreshParty(half);
        });
        update();
      });
    }
    root.querySelector('[data-team-board]').hidden = false;
    root.querySelector('[data-team-halves]').hidden = false;
    update();
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { deploymentKey, createTeam, findConflicts, replacementConflict, selectReplacement };
  }
  if (typeof document !== 'undefined') document.querySelectorAll('[data-team-planner]').forEach(mount);
})();
