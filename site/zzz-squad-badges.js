(() => {
  const evaluator = window.zzzAdditionalAbilities?.squadPotential;
  const abilityData = window.zzzSquadAbilityData;
  if (!evaluator || !abilityData?.agents) return;

  const groupSelector = '[data-zzz-team], [data-zzz-squad-members]';
  const manualSelector = '[data-zzz-formation-manual-abilities]';
  const seatSelector = '[data-zzz-team-primary], [data-zzz-squad-seat]';
  const labels = { met: '충족', unmet: '미충족', unknown: '미확인' };
  const cached = new WeakMap();
  const manualRosters = new WeakMap();
  const inspect = new WeakMap();
  const create = (tag, design, value) => {
    const node = document.createElement(tag);
    if (design) node.className = design;
    if (value) node.textContent = value;
    return node;
  };

  const popup = create('div', 'zzz-squad-ability-detail');
  popup.id = 'zzz-squad-ability-detail';
  popup.hidden = true;
  popup.setAttribute('role', 'tooltip');
  const usePopover = typeof popup.showPopover === 'function';
  if (usePopover) popup.setAttribute('popover', 'manual');

  let owner = null;
  let pinned = false;
  let closeTimer = null;
  let positionFrame = 0;
  function cancelClose() {
    window.clearTimeout(closeTimer);
  }
  function close() {
    cancelClose();
    if (!owner) return;
    owner.setAttribute('aria-expanded', 'false');
    owner.removeAttribute('aria-describedby');
    owner = null;
    pinned = false;
    if (usePopover && popup.matches(':popover-open')) popup.hidePopover();
    popup.hidden = true;
  }
  function scheduleClose() {
    cancelClose();
    if (!pinned) closeTimer = setTimeout(() => {
      if (!popup.matches(':hover') && !owner?.matches(':hover, :focus-visible')) close();
    }, 150);
  }
  function position() {
    if (!owner) return;
    if (!owner.isConnected || !owner.getClientRects().length) {
      close();
      return;
    }
    const bounds = owner.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const safe = 8;
    const gap = 7;
    if (bounds.bottom <= 0 || bounds.top >= vh || bounds.right <= 0 || bounds.left >= vw) {
      close();
      return;
    }
    // Measure the unconstrained panel on each placement. A prior small
    // mobile viewport or a scroll position must not decide its next side.
    const scrollTop = popup.scrollTop;
    popup.style.removeProperty('--zzz-squad-ability-available-height');
    const width = popup.offsetWidth;
    const naturalHeight = popup.offsetHeight;
    const above = Math.max(0, bounds.top - gap - safe);
    const below = Math.max(0, vh - safe - bounds.bottom - gap);
    const opensBelow = below >= naturalHeight || (above < naturalHeight && below >= above);
    const available = opensBelow ? below : above;
    if (available < 32) {
      close();
      return;
    }
    popup.style.setProperty('--zzz-squad-ability-available-height', Math.floor(available) + 'px');
    const height = popup.offsetHeight;
    const left = Math.max(safe, Math.min(vw - width - safe, bounds.left + bounds.width / 2 - width / 2));
    const top = opensBelow ? bounds.bottom + gap : bounds.top - gap - height;
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
    popup.scrollTop = scrollTop;
  }
  function schedulePosition(event) {
    if (!owner || positionFrame || event?.target === popup) return;
    positionFrame = requestAnimationFrame(() => {
      positionFrame = 0;
      position();
    });
  }

  function makeDetail(result) {
    const title = create('strong', 'zzz-squad-ability-detail__title', result.name);
    const state = create('span', 'zzz-squad-ability-detail__state', '편성 조건 ' + labels[result.state]);
    state.dataset.zzzAbilityState = result.state;
    const heading = create('div', 'zzz-squad-ability-detail__heading');
    heading.append(title, state);
    const nodes = [heading];
    const mode = abilityData.agents[result.id]?.enhanced ? ' · 잠재력 ' + (result.enhanced ? 'ON' : 'OFF') : '';
    if (result.title) nodes.push(create('div', 'zzz-squad-ability-detail__name', '추가 능력 · ' + result.title + mode));
    if (result.conditionText) nodes.push(create('p', '', result.conditionText));
    if (result.matchedMembers.length) {
      nodes.push(create('p', 'zzz-squad-ability-detail__matches', '조건을 충족한 동료 · ' +
        result.matchedMembers.map(({ name }) => name).join(', ')));
    } else if (result.state === 'unmet') {
      nodes.push(create('p', 'zzz-squad-ability-detail__matches', '조건에 맞는 동료 없음'));
    }
    if (result.effects.length) {
      nodes.push(create('p', 'zzz-squad-ability-detail__note', '아래는 편성 조건을 충족했을 때의 전투 효과입니다.'));
      const list = create('ul', 'zzz-squad-ability-detail__effects');
      for (const effect of result.effects) {
        const item = create('li');
        item.append(create('strong', '', effect.trigger), create('span', '', effect.target + ' · ' + effect.description));
        list.append(item);
      }
      nodes.push(list);
    }
    return nodes;
  }
  function show(button, lock = false) {
    cancelClose();
    if (owner === button) {
      pinned ||= lock;
      return;
    }
    if (pinned && !lock) return;
    close();
    owner = button;
    pinned = lock;
    popup.replaceChildren(...makeDetail(inspect.get(button)));
    popup.scrollTop = 0;
    if (!popup.isConnected) document.body.append(popup);
    owner.setAttribute('aria-expanded', 'true');
    owner.setAttribute('aria-describedby', popup.id);
    popup.hidden = false;
    if (usePopover) popup.showPopover();
    position();
  }
  function buildBadge(seat) {
    const button = create('button', 'zzz-squad-ability-badge');
    button.type = 'button';
    button.setAttribute('aria-controls', popup.id);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') show(button);
    });
    button.addEventListener('pointerleave', scheduleClose);
    button.addEventListener('focus', () => {
      if (!button.matches(':focus-visible')) return;
      if (pinned && owner !== button) close();
      show(button);
    });
    button.addEventListener('blur', scheduleClose);
    button.addEventListener('click', () => {
      if (pinned && owner === button) close();
      else show(button, true);
    });
    seat.classList.add('zzz-squad-ability-seat');
    seat.prepend(button);
    return button;
  }

  const profile = document.querySelector('[data-zzz-agent-profile]');
  const currentId = profile?.dataset.zzzAgentProfile;
  const potential = profile?.querySelector('.upgrade-switch input');
  // Preserve the existing as=off URL for the profile being read. Other
  // off switches travel with the lineup, without writing an account setting.
  let disabled = new Set();
  function readPotential() {
    const params = new URLSearchParams(location.search);
    disabled = new Set((params.get('zzzBase') || '').split(',').filter(id => abilityData.agents[id]?.enhanced));
    if (potential && disabled.has(currentId)) potential.checked = false;
    if (potential && !potential.checked && abilityData.agents[currentId]?.enhanced) disabled.add(currentId);
  }
  readPotential();
  window.zzzSquadPotential = {
    evaluate: ids => evaluator(ids, abilityData, disabled),
    enabled: id => !disabled.has(id),
  };
  function withPotential(url, agent) {
    const others = [...disabled].filter(id => id !== agent).sort();
    if (others.length) url.searchParams.set('zzzBase', others.join(','));
    else url.searchParams.delete('zzzBase');
    if (agent && abilityData.agents[agent]?.enhanced) {
      if (disabled.has(agent)) url.searchParams.set('as', 'off');
      else url.searchParams.delete('as');
    }
    return url;
  }
  function syncLinks(group, selector = 'a[href]') {
    for (const link of group.querySelectorAll(selector)) {
      if (!disabled.size && !link.hasAttribute('data-zzz-kit-link')) continue;
      const url = new URL(link.href, location.href);
      const agent = url.pathname.match(/\/zzz\/agents\/(\d+)\//)?.[1];
      if (!agent && !/\/(?:games\/zzz\/(?:bosses\/|index\.html$)|tools\/zzz-parties\/)/.test(url.pathname)) continue;
      if (url.origin !== location.origin) continue;
      link.toggleAttribute('data-zzz-kit-link', disabled.size > 0);
      link.href = withPotential(url, agent).href;
    }
  }
  function changePotential(id, enabled) {
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    try {
      history.replaceState(history.state, '', withPotential(new URL(location.href), currentId));
    } catch { /* A local page can still compare both kits. */ }
    refreshAll();
    document.dispatchEvent(new CustomEvent('zzz:squad-potential-change'));
  }
  function kitSwitches(group, count, switches) {
    for (const old of group.querySelectorAll('[data-zzz-kit-toggle]')) {
      if (!switches.some(member => member.id === old.dataset.zzzKitToggle)) old.remove();
    }
    let point = count;
    for (const member of switches) {
      let button = group.querySelector('[data-zzz-kit-toggle="' + member.id + '"]');
      if (!button) {
        button = create('button', 'zzz-squad-kit-toggle');
        button.type = 'button';
        button.dataset.zzzKitToggle = member.id;
        button.addEventListener('click', () => {
          const next = disabled.has(member.id);
          if (member.id === currentId && potential) {
            potential.checked = next;
            potential.dispatchEvent(new Event('change', { bubbles: true }));
          } else changePotential(member.id, next);
        });
        point.after(button);
      }
      button.textContent = member.name + ' 잠재력 ' + (member.enhanced ? 'ON' : 'OFF');
      button.setAttribute('aria-pressed', String(member.enhanced));
      point = button;
    }
  }
  function renderGroup(group) {
    if (group.closest('[data-squad-explorer], [data-party-finder]') && group.closest('[hidden]')) return;
    const seats = [...group.querySelectorAll(seatSelector)].filter(seat => seat.closest(groupSelector) === group);
    const ids = seats.map(seat => seat.dataset.zzzTeamPrimary || seat.dataset.zzzSquadSeat);
    if (ids.length !== 3 || ids.some(id => !id) || new Set(ids).size !== 3) return;
    syncLinks(group);
    const key = ids.join(',') + '|' + ids.filter(id => disabled.has(id)).join(',');
    if (cached.get(group) === key && seats.every(seat => seat.querySelector(':scope > [data-zzz-ability-badge]'))) return;
    cached.set(group, key);
    const result = evaluator(ids, abilityData, disabled);
    let count = group.querySelector('[data-zzz-squad-count]');
    if (!count) {
      const heading = group.querySelector('.zzz-team-heading h4');
      count = create('small');
      count.dataset.zzzSquadCount = '';
      heading?.append(count);
    }
    count.classList.add('zzz-squad-ability-count');
    count.textContent = '추가 능력 ' + result.metCount + '/3'
      + (result.verifiedCount === 3 ? '' : ' · 미확인 ' + (3 - result.verifiedCount));
    count.title = '편성 조건을 충족한 에이전트 수';
    count.dataset.zzzSquadMet = String(result.metCount);
    count.dataset.zzzSquadVerified = String(result.verifiedCount);
    kitSwitches(group, count, result.switches);
    for (const note of group.querySelectorAll('[data-zzz-seat-potential]')) {
      note.hidden = disabled.has(note.dataset.zzzSeatPotential);
    }
    for (const [index, seat] of seats.entries()) {
      const member = result.members[index];
      const button = seat.querySelector(':scope > [data-zzz-ability-badge]') || buildBadge(seat);
      button.dataset.zzzAbilityBadge = member.id;
      button.dataset.zzzAbilityState = member.state;
      button.setAttribute('aria-label', member.name + ' 추가 능력 편성 조건 ' + labels[member.state]);
      inspect.set(button, member);
      if (owner === button) {
        popup.replaceChildren(...makeDetail(member));
        position();
      }
    }
  }

  function manualRoster(root) {
    if (!manualRosters.has(root)) {
      let data = {};
      try { data = JSON.parse(root.querySelector('[data-zzz-formation-data]')?.textContent || '{}'); } catch {}
      manualRosters.set(root, data);
    }
    return manualRosters.get(root);
  }
  function renderManual(root, suppliedMembers) {
    const target = root.querySelector(manualSelector);
    if (!target) return;
    const { agent, people = {} } = manualRoster(root);
    const inputs = [...root.querySelectorAll('[data-zzz-formation-manual-pick]')];
    const ids = suppliedMembers || [agent, ...inputs.map(input => input.value)];
    if (ids.length !== 3 || ids.some(id => !id) || new Set(ids).size !== 3) {
      target.hidden = true;
      target.removeAttribute('data-zzz-squad-members');
      target.replaceChildren();
      if (owner && !owner.isConnected) close();
      return;
    }
    const value = ids.join(',');
    if (target.dataset.zzzSquadMembers !== value) {
      const count = create('div');
      count.dataset.zzzSquadCount = '';
      const list = create('ol','zzz-squad-manual-members');
      list.setAttribute('aria-label', '직접 선택한 편성');
      for (const id of ids) {
        const person = people[id];
        const tile = create('li');
        tile.dataset.zzzSquadSeat = id;
        if (person?.portrait) {
          const picture = create('img');
          picture.alt = '';
          picture.width = picture.height = 44;
          picture.src = person.portrait;
          tile.append(picture);
        }
        tile.append(create('span', '', person?.name || abilityData.agents[id]?.name || id));
        list.append(tile);
      }
      target.dataset.zzzSquadMembers = value;
      target.replaceChildren(count,list);
    }
    target.hidden = false;
    renderGroup(target);
  }

  function refreshAll() {
    syncLinks(document, 'a[data-finder-link], a.party-browse-link');
    for (const manual of document.querySelectorAll(manualSelector)) renderManual(manual.closest('[data-zzz-formation]'));
    for (const group of document.querySelectorAll(groupSelector)) renderGroup(group);
    if (owner && !owner.isConnected) close();
  }
  popup.addEventListener('pointerenter', cancelClose);
  popup.addEventListener('pointerleave', scheduleClose);
  document.addEventListener('pointerdown', event => {
    if (owner && !owner.contains(event.target) && !popup.contains(event.target)) close();
  });
  document.addEventListener('focusin', event => {
    if (owner && event.target !== owner && !popup.contains(event.target) && event.target.matches(':focus-visible')) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && owner) {
      event.preventDefault();
      close();
      return;
    }
    if (owner && event.target === owner && popup.scrollHeight > popup.clientHeight) {
      const scroll = { ArrowUp: -28, ArrowDown: 28, PageUp: -popup.clientHeight, PageDown: popup.clientHeight }[event.key];
      if (scroll) {
        event.preventDefault();
        popup.scrollTop += scroll;
      }
    }
  });
  document.addEventListener('zzz:formation-change', event => {
    for (const group of event.target.querySelectorAll(groupSelector)) renderGroup(group);
    if (owner && !owner.isConnected) close();
  });
  document.addEventListener('zzz:room-change', event => {
    for (const group of event.target.querySelectorAll(groupSelector)) renderGroup(group);
    if (owner && !owner.isConnected) close();
  });
  document.addEventListener('zzz:formation-manual-change', event => renderManual(event.target, event.detail?.members));
  potential?.addEventListener('change', () => {
    if (abilityData.agents[currentId]?.enhanced) changePotential(currentId, potential.checked);
  });
  document.addEventListener('zzz:squad-list-change', refreshAll);
  document.addEventListener('toggle', schedulePosition, true);
  window.addEventListener('scroll', schedulePosition, true);
  window.addEventListener('resize', schedulePosition);
  function restore() {
    const previous = [...disabled].sort().join(',');
    readPotential();
    refreshAll();
    if (previous !== [...disabled].sort().join(',')) document.dispatchEvent(new CustomEvent('zzz:squad-potential-change'));
  }
  window.addEventListener('popstate', () => requestAnimationFrame(restore));
  window.addEventListener('pageshow', restore);
  function start() {
    readPotential();
    refreshAll();
    document.dispatchEvent(new CustomEvent('zzz:squad-potential-change'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
