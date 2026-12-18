(() => {
  'use strict';

  function statValues(stages, index, percent) {
    if (!Number.isInteger(index) || !Number.isFinite(stages[index]) || !Number.isFinite(stages[0])) {
      throw new Error('확인된 장비 강화 단계를 선택하세요.');
    }
    const unit = percent ? '%' : '';
    const delta = Number((stages[index] - stages[0]).toFixed(2));
    return {
      values: `${stages[0]}${unit} → ${stages[index]}${unit}`,
      increase: delta ? `+${delta}${percent ? '%p' : ''}` : '강화 전',
    };
  }

  // A blank capacity means the player's Crisis Level is unknown.
  function readCapacity(value) {
    const input = value.trim();
    if (!input) return null;
    return /^\d+$/.test(input) && Number.isSafeInteger(Number(input)) ? Number(input) : NaN;
  }

  // Match app.js's fallback to the first available party. An explicit party
  // without a documented rotation must never display another party's example.
  function flowChoice(parties, examples, requested) {
    const selected = parties.includes(requested) ? requested : parties[0];
    return examples.includes(selected) ? selected : null;
  }

  function checkCatalysts(rows, { costs, sameHolder, inParty }) {
    const used = new Set(), duplicates = new Set(), missing = [];
    let cost = 0;
    for (const row of rows) {
      if (row.length > costs.length) throw new Error('리액터 슬롯 수를 초과했습니다.');
      for (const id of row) {
        if (used.has(id)) duplicates.add(id);
        used.add(id);
      }
      for (let i = 0; i < row.length; i++) cost += costs[i];
    }
    rows.forEach((row, member) => {
      for (const id of row) {
        const same = sameHolder[id], party = inParty[id];
        if (same && !row.includes(same)) missing.push({ member, id, need: same, same: true });
        if (party && !used.has(party)) missing.push({ member, id, need: party, same: false });
      }
    });
    return { cost, duplicates: [...duplicates], missing, empty: rows.filter(row => !row.length).length };
  }

  // Keep as many members equipped as possible, then preserve the user's picks.
  // Only listed candidates are eligible. This does not predict damage or rank teams.
  function distinctPicks(choices, selected, rules, capacity) {
    if (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 0)) return null;
    const variants = choices.map(items => {
      let subsets = [[]];
      for (const id of items) {
        subsets = subsets.concat(subsets.filter(s => s.length < rules.costs.length).map(s => [...s, id]));
      }
      return subsets.filter(row => row.every(id => !rules.sameHolder[id] || row.includes(rules.sameHolder[id])));
    });
    let best, bestRank;
    function visit(rows, cost, covered, kept) {
      if (capacity !== null && cost > capacity) return;
      const next = rows.length;
      if (next < choices.length) {
        for (const row of variants[next]) {
          if (row.some(id => rows.some(other => other.includes(id)))) continue;
          const extra = rules.costs.slice(0, row.length).reduce((sum, n) => sum + n, 0);
          const retained = row.filter(id => selected[next].includes(id)).length;
          visit([...rows, row], cost + extra, covered + Number(row.length > 0), kept + retained);
        }
      } else {
        if (checkCatalysts(rows, rules).missing.length) return;
        if (!bestRank || covered > bestRank.covered
          || (covered === bestRank.covered && kept > bestRank.kept)
          || (covered === bestRank.covered && kept === bestRank.kept && cost < bestRank.cost)) {
          best = rows;
          bestRank = { covered, kept, cost };
        }
      }
    }
    visit([], 0, 0, 0);
    return best;
  }

  if (typeof module !== 'undefined') module.exports = { statValues, readCapacity, flowChoice, checkCatalysts, distinctPicks };
  if (typeof document === 'undefined') return;

  const flows = [...document.querySelectorAll('[data-verified-flows]')];
  if (flows.length) {
    const choices = document.querySelector('[data-choice-param="formation"]');
    const parties = Array.from(document.querySelectorAll('[data-registered-team]'), el => el.dataset.registeredTeam);
    const examples = flows.map(el => el.dataset.verifiedFlows);
    function selectExample(explicit) {
      const requested = explicit || new URLSearchParams(location.search).get('formation');
      const selected = flowChoice(parties, examples, requested);
      for (const card of flows) card.hidden = card.dataset.verifiedFlows !== selected;
    }
    choices?.addEventListener('click', event => {
      const button = event.target.closest('button[data-choice-id]');
      if (button) selectExample(button.dataset.choiceId);
    });
    window.addEventListener('popstate', () => selectExample());
    selectExample();
  }

  document.querySelectorAll('.verified-equipment').forEach(panel => {
    const level = panel.querySelector('[data-vg-level]');
    const rows = Array.from(panel.querySelectorAll('[data-vg-main]'), el => ({
      el, select: el.querySelector('[data-vg-stage]'),
      main: el.dataset.vgMain.split(',').map(Number),
      stages: el.dataset.vgStages.split(',').map(Number),
    }));
    function update(only) {
      const spoken = [];
      panel.querySelector('[data-vg-current]').textContent = level.selectedOptions[0].textContent;
      for (const { el, select, main, stages } of rows) {
        if (only && select !== only) continue;
        const next = statValues(stages, Number(select.value), el.dataset.vgRate === 'true');
        el.querySelector('[data-vg-base]').textContent = main[Number(level.value)].toLocaleString('ko-KR');
        el.querySelector('[data-vg-values]').textContent = next.values;
        el.querySelector('[data-vg-increase]').textContent = next.increase;
        spoken.push(el.querySelector('th').textContent + ' ' + next.values + ' ' + next.increase);
      }
      panel.querySelector('[role="status"]').textContent = spoken.join(' · ');
    }
    panel.addEventListener('change', e => update(e.target === level ? null : e.target));
    panel.querySelector('[data-vg-max]').addEventListener('click', () => {
      for (const row of rows) row.select.value = String(row.stages.length - 1);
      update();
    });
    update();
  });

  function child(parent, tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    parent.append(el);
    return el;
  }

  function mountCatalysts(host, memberIds, data) {
    const members = memberIds.map(id => data.people[id]);
    const choices = members.map(person => person.choices);
    const first = () => choices.map(ids => ids.slice(0, 1));
    const itemName = id => data.items[id]?.name || '연동 촉매제';
    const initial = checkCatalysts(first(), data);
    const panel = child(host, 'details', '', 'verified-catalysts');
    const summary = child(panel, 'summary', '촉매제 미리보기');
    const hint = child(summary, 'small');

    function summaryText({ cost, duplicates, missing, empty }, limit) {
      const label = [`출력 ${cost}pt`];
      if (Number.isNaN(limit)) label.push('한도 확인');
      else if (limit !== null && cost > limit) label.push(`${cost - limit}pt 초과`);
      if (duplicates.length) label.push(`중복 ${duplicates.length}종`);
      if (missing.length) label.push(`연동 확인 ${missing.length}건`);
      if (empty) label.push(`미선택 ${empty}명`);
      hint.textContent = label.join(' · ');
    }
    summaryText(initial, null);
    panel.addEventListener('toggle', () => {
      if (!panel.open || panel.querySelector('fieldset')) return;
      const tools = child(panel, 'div', '', 'vg-choices');
      const label = child(tools, 'label', '출력 한도 ');
      const cap = child(label, 'input');
      cap.type = 'text';
      cap.inputMode = 'numeric';
      cap.placeholder = '선택';
      const suggest = child(tools, 'button', '중복 없는 예시');
      const clear = child(tools, 'button', '처음으로');
      suggest.type = clear.type = 'button';
      const limitNote = child(panel, 'small', '', 'vg-limit');
      child(panel, 'small', '기습기 발동 · 1~3번째에 1·2·4pt · 파티당 같은 촉매제 1개', 'vg-rules');
      const groups = child(panel, 'div', '', 'vg-groups');
      const checkboxes = members.map(person => {
        const field = child(groups, 'fieldset');
        const legend = child(field, 'legend', person.name + ' ');
        const output = child(legend, 'small');
        const inputs = person.choices.map((id, j) => {
          const item = data.items[id];
          const label = child(field, 'label');
          label.title = item.detail;
          const control = child(label, 'input');
          control.type = 'checkbox';
          control.value = id;
          control.checked = j === 0;
          const image = child(label, 'img');
          image.src = item.image;
          image.alt = '';
          image.height = image.width = 24;
          child(label, 'span', item.name);
          return control;
        });
        return { inputs, output, note: child(field, 'small', '', 'vg-issue') };
      });
      const status = child(panel, 'div', '', 'sr-only');
      status.setAttribute('role', 'status');
      const read = () => checkboxes.map(row => row.inputs.filter(box => box.checked).map(box => box.value));
      function update() {
        const limit = readCapacity(cap.value);
        const selected = read();
        const result = checkCatalysts(selected, data);
        summaryText(result, limit);
        const alerts = [];
        suggest.disabled = Number.isNaN(limit);
        cap.setAttribute('aria-invalid', String(suggest.disabled));
        if (suggest.disabled) alerts.push('한도는 0 이상의 정수');
        else if (limit !== null && result.cost > limit) alerts.push(`출력 ${result.cost - limit}pt 초과`);
        limitNote.textContent = alerts.join(' · ');
        if (result.duplicates.length) alerts.push('중복 · ' + result.duplicates.map(itemName).join(', '));
        checkboxes.forEach(({ inputs, output, note }, i) => {
          output.textContent = selected[i].length ? checkCatalysts([selected[i]], data).cost + 'pt' : '미선택';
          const notes = [];
          for (const box of inputs) {
            box.disabled = !box.checked && selected[i].length >= data.costs.length;
            const duplicate = box.checked && result.duplicates.includes(box.value);
            box.parentElement.classList.toggle('vg-conflict', duplicate);
            if (duplicate) notes.push(`${itemName(box.value)} 중복`);
          }
          for (const link of result.missing.filter(row => row.member === i)) {
            const message = `${itemName(link.id)} → ${link.same ? '본인' : '파티'} ${itemName(link.need)} 필요`;
            notes.push(message);
            alerts.push(members[i].name + ' · ' + message);
          }
          note.textContent = notes.join(' / ');
        });
        status.textContent = [hint.textContent, ...alerts].join(' · ');
      }
      function set(rows) {
        if (!rows) return;
        checkboxes.forEach(({ inputs }, i) => {
          for (const box of inputs) box.checked = rows[i].includes(box.value);
        });
        update();
      }
      cap.addEventListener('input', update);
      groups.addEventListener('change', update);
      suggest.addEventListener('click', () => set(distinctPicks(choices, read(), data, readCapacity(cap.value))));
      clear.addEventListener('click', () => { cap.value = ''; set(first()); });
      update();
    });
  }

  const source = document.querySelector('script[data-verified-catalysts]');
  if (source) {
    const data = JSON.parse(source.textContent);
    for (const host of document.querySelectorAll('[data-squad-id], [data-registered-team]')) {
      const id = host.dataset.squadId || host.dataset.registeredTeam;
      if (Object.hasOwn(data.lineups, id)) mountCatalysts(host, data.lineups[id], data);
    }
  }
})();
