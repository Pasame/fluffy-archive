(() => {
  'use strict';
  if (!window.ArchiveStatDifference) return;
  const { comparisons:targets, compare, relativeGoal, parse } = window.ArchiveStatDifference;
  const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 15 });
  const archive = window.ArchiveStatSaves;
  const page = document.querySelector('[data-stat-page]')?.dataset.statPage;
  const params = new URLSearchParams(location.search);
  const comparisonBars = new WeakMap();
  function describe(target, { state, delta }) {
    if (state === 'empty') return '';
    if (state === 'invalid') return '숫자 확인';
    if (target.reference) return '참고 ' + [target.low,target.high].filter((v,i,a)=>v != null && a.indexOf(v)===i).map(n=>format.format(n)).join('~') + (target.unit === '%p' ? '%' : '');
    if (state === 'equal') return '같음';
    if (state === 'within') return target.kind.startsWith('range') ? '범위 안' : '조건 충족';
    if (delta === 0) return target.kind === 'lt' ? '더 낮게' : '더 높게';
    const diff = format.format(Math.abs(delta)) + (target.unit === '%p' ? '%p' : '');
    return diff + (delta > 0 ? ' 높음' : ' 낮음');
  }

  function makeField(cell, name, options) {
    const box = document.createElement('td');
    box.className = 'stat-personal';
    if (!options.length) {
      box.textContent = '—';
      box.setAttribute('aria-label', name + ' 비교 대상 없음');
      return box;
    }
    const label = document.createElement('label');
    const input = document.createElement('input');
    const result = document.createElement('output');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.maxLength = 24;
    input.autocomplete = 'off';
    input.id = cell.id + '-personal';
    input.setAttribute('aria-label', name + ' 내 수치 · ' + cell.dataset.tier + ' 비교');
    input.setAttribute('aria-describedby', cell.id);
    result.setAttribute('for', input.id);
    result.setAttribute('aria-live', 'polite');
    label.append(input);
    const unit = options[0].target.unit;
    const relative = options[0].target.relative;
    let ally;
    if (relative) {
      ally = input.cloneNode(false);
      ally.id += '-ally';
      ally.setAttribute('aria-label',relative + ' 속도');
      ally.placeholder = relative;
      ally.dataset.ally = '';
      input.placeholder = '내 속도';
    }
    if (unit) label.append(unit === '%p' ? '%' : '초당');
    const select = options.length > 1 ? document.createElement('select') : null;
    if (select) {
      select.setAttribute('aria-label', name + ' · ' + cell.dataset.tier + ' 목표 선택');
      select.setAttribute('aria-describedby', cell.id);
      select.add(new Option('목표 선택', ''));
      options.forEach(({ label }, i) => select.add(new Option(label, String(i))));
      box.append(select);
    }
    function refresh() {
      const chosen = options[select ? select.value : 0]?.target;
      const target = relativeGoal(chosen,ally?.value);
      input.disabled = label.hidden = !chosen;
      if (ally) ally.setAttribute('aria-invalid', String(!target && !!(input.value || ally.value)));
      if (!target) {
        input.setAttribute('aria-invalid',String(!!input.value && !!ally));
        result.textContent = ally ? relative + ' 속도 입력' : '';
        delete result.dataset.state;
        return;
      }
      const value = compare(target, input.value);
      input.setAttribute('aria-invalid', String(value.state === 'invalid'));
      result.textContent = describe(target, ally && value.state === 'empty' ? {state:'within'} : value);
      result.dataset.state = target.reference && value.state !== 'invalid' ? 'reference' : value.state;
    }
    select?.addEventListener('change', refresh);
    input.addEventListener('input', refresh);
    ally?.addEventListener('input',refresh);
    refresh();
    box.append(label, result);
    if (ally) box.prepend(ally);
    return box;
  }

  // Each build and tier keeps its own inputs. A town stat must not carry over
  // to a combat target or a different equipment preset.
  function enable(table) {
    const rows = [...table.tBodies[0].rows].filter(row => row.querySelector('[data-tier]'));
    if (!rows.length) return;
    const columns = [...rows[0].querySelectorAll('[data-tier]')].map(({dataset:{tier:title}}, index) => {
      const header = table.tHead.rows[0].cells[index + 1];
      const values = rows.map(row => {
        const cell = row.cells[index + 1];
        return { row, cell, options: targets(cell.dataset.statValue) };
      });
      return { title, header, values, supported: values.some(item => item.options.length) };
    });
    const available = columns.filter(col => col.supported);
    if (!available.length) return;
    const build = table.closest('[data-build-panel]')?.dataset.buildPanel ||
      table.closest('[data-profile-stat-panel]')?.dataset.profileStatPanel || '';
    const character = document.querySelector('main h1').textContent.trim();
    const caption = table.caption.textContent.replace(/ (권장·종결|권장|종결) 비교$/, '').trim();
    const label = (caption.startsWith(character + ' ') ? caption.slice(character.length + 1) : caption)
      .replace(/^목표 스탯$/, '').trim();
    const requested = params.get('compare');
    const linked = requested && (params.get('disc') || params.get('build') || '') === build;
    for (const col of available) {
      col.info = { page, build, tier: col.title, label: label === character ? '' : label };
      if (page) col.record = archive?.read(col.info);
      for (const item of col.values) {
        item.basis = [col.header, item.row.cells[0], item.cell].map(el => el.textContent.trim()).join('|');
      }
    }
    const recent = available.filter(col => col.record).sort((a, b) => b.record.time - a.record.time);
    const linkedCol = linked && recent.find(col => requested === (col.title === '권장' ? 'recommended' : 'final'));
    let current = linkedCol || recent[0] || available[0];
    const toolbar = document.createElement('details');
    toolbar.className = 'stat-compare';
    toolbar.innerHTML = '<summary>내 스탯 비교</summary><div class="stat-actions" role="group" aria-label="비교 기준"></div>' +
      '<p></p><span class="stat-save-status" role="status"></span>';
    const controls = toolbar.querySelector('.stat-actions');
    const guidance = toolbar.querySelector('p');
    const status = toolbar.querySelector('[role=status]');
    const save = document.createElement('button');
    const reset = document.createElement('button');
    const remove = document.createElement('button');
    const restoreSaved = document.createElement('button');
    const gaps = document.createElement('div');
    gaps.className = 'stat-gaps';
    const labelSaved = document.createElement('small');
    toolbar.querySelector('summary').append(labelSaved);
    const personal = document.createElement('th');
    personal.scope = 'col';
    personal.textContent = '내 수치';
    // Only apply a saved field if the stat, condition, target and selected option
    // still match. A changed table must not silently reinterpret old numbers.
    function restore(item, col) {
      const field = makeField(item.cell, item.row.cells[0].dataset.statName, item.options);
      const row = col.record?.rows.find(row => row.id === item.cell.id);
      if (!row) return field;
      const target = relativeGoal(item.options[row.index]?.target,row.ally);
      if (!target || row.basis !== item.basis || compare(target, row.value).state === 'invalid') return field;
      const select = field.querySelector('select');
      if (select) select.value = String(row.index);
      const input = field.querySelector('label input');
      const ally = field.querySelector('[data-ally]');
      if (ally) ally.value = row.ally;
      input.value = row.value;
      input.dispatchEvent(new Event('input'));
      return field;
    }
    function snapshot() {
      const rows = [];
      let invalid = false;
      for (const { cell, field, basis } of current.values) {
        const input = field?.querySelector('label input');
        if (!input || input.disabled || !input.value.trim()) continue;
        if (input.getAttribute('aria-invalid') === 'true') invalid = true;
        const index = Number(field.querySelector('select')?.value ?? 0);
        const ally = field.querySelector('[data-ally]')?.value.trim();
        rows.push({ id: cell.id, basis, value: input.value.trim(), index, ...(ally && {ally}) });
      }
      return { rows, invalid };
    }
    function markSaved() {
      const stored = available.filter(col => col.record);
      labelSaved.textContent = available.some(col => col.dirty) ? ' · 미저장'
        : stored.length > 1 ? ' · 권장·종결 저장' : stored.length ? ' · ' + stored[0].title + ' 저장' : '';
    }
    function missingByBasis() {
      const groups = new Map();
      const add = (basis,kind,text) => {
        const key = basis + ' · ' + kind;
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(text);
      };
      for (const item of current.values) {
        const input = item.field?.querySelector('label input');
        if (!input || input.disabled || !input.value.trim()) continue;
        const label = item.row.cells[0].dataset.statName;
        const index = Number(item.field.querySelector('select')?.value ?? 0);
        const goal = item.options[index]?.target;
        if (!goal || goal.reference || goal.relative) continue;
        const basis = text=>text?.match(/^(마을|비전투|전투)\s/)?.[1] || '표 기준';
        const point = item.row.cells[0].dataset.statPoint;
        const basisName = basis(item.cell.dataset.statValue);
        const trigger = parse(point);
        const misses = t => {
          const result = compare(t,input.value);
          return result.state === 'below' || (result.state === 'above' && ['lt','max'].includes(t.kind))
            ? describe(t,result) : '';
        };
        if (trigger && trigger.unit === goal.unit && basisName === basis(point) && misses(trigger)) {
          add(basisName,'발동 조건',label + ' ' + misses(trigger));
          continue;
        }
        // Only compare the same row under the same stated conditions. Never
        // copy a draft across tiers, or choose one of several goals for them.
        const notes = el => [...el.querySelectorAll('.stat-tooltip,.stat-value-context')].map(n => n.textContent).join('|');
        for (const tier of available) {
          const other = tier.values.find(v => v.row === item.row);
          if (!other) continue;
          if (tier !== current && (other.options.length !== 1 || basis(other.cell.dataset.statValue) !== basisName ||
              notes(tier.header) !== notes(current.header) || notes(other.cell) !== notes(item.cell))) continue;
          const target = tier === current ? goal : other.options[0].target;
          if (target.reference || target.relative || target.unit !== goal.unit) continue;
          const gap = misses(target);
          if (!gap) continue;
          add(basisName,tier.title,label + ' ' + gap);
          break;
        }
      }
      gaps.replaceChildren();
      const priority = key => key.endsWith('발동 조건') ? 0 : key.endsWith('권장') ? 1 : 2;
      for (const [name,list] of [...groups].sort(([a],[b])=>priority(a)-priority(b))) {
        const line = document.createElement('p');
        const title = document.createElement('strong');
        title.textContent = name.replace(/^표 기준 · /,'')+'　';
        line.append(title,list.join(' · '));
        gaps.append(line);
      }
    }
    function reflect(message = '') {
      const { rows, invalid } = snapshot();
      const identical = !invalid && current.record && JSON.stringify(rows) === JSON.stringify(current.record.rows);
      save.disabled = invalid || !rows.length || !!identical;
      remove.hidden = !current.record;
      restoreSaved.hidden = !current.record || !!identical;
      missingByBasis();
      current.dirty = !identical && (invalid || rows.length > 0 || !!current.record);
      markSaved();
      if (!current.dirty) current.conflict = false;
      status.textContent = message || (invalid ? '입력값을 확인해 주세요.' : identical ? '이 기기에 저장됨'
        : current.conflict ? '다른 탭에서 변경됨 · 현재 입력 유지'
        : current.record ? '저장하지 않은 변경이 있습니다.' : '');
    }
    function update() {
      guidance.textContent = '표와 같은 조건의 수치를 입력하세요.';
      for (const col of columns) {
        col.button?.setAttribute('aria-pressed', String(col === current));
        const shown = toolbar.open && col === current;
        col.header.hidden = toolbar.open && !shown;
        for (const item of col.values) {
          item.cell.hidden = col.header.hidden;
          if (!shown) { item.field?.remove(); continue; }
          item.field ??= restore(item, col);
          if (!item.field.isConnected) item.row.append(item.field);
        }
      }
      if (toolbar.open) {
        if (!personal.isConnected) table.tHead.rows[0].append(personal);
        reflect();
      } else personal.remove();
    }
    for (const col of available) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = col.title;
      button.addEventListener('click', () => { current = col; update(); });
      col.button = button;
      controls.append(button);
    }
    save.type = 'button';
    save.textContent = '저장';
    save.hidden = !archive || !page;
    save.setAttribute('aria-label', '선택한 기준의 입력을 이 기기에 저장');
    save.addEventListener('click', () => {
      const { rows, invalid } = snapshot();
      if (!rows.length || invalid) return;
      if (archive.write(current.info, rows)) {
        current.record = { rows };
        reflect();
      } else reflect('저장 공간을 확인해 주세요.');
    });
    controls.append(save);
    reset.type = 'button';
    reset.textContent = '입력 지우기';
    reset.setAttribute('aria-label', '선택한 기준의 입력 지우기');
    reset.addEventListener('click', () => {
      for (const select of table.querySelectorAll('.stat-personal select')) select.value = '';
      for (const input of table.querySelectorAll('.stat-personal input')) {
        input.value = '';
        input.dispatchEvent(new Event('input'));
      }
      reflect(current.record ? '입력만 지웠습니다. 저장값은 유지됩니다.' : '');
    });
    remove.type = restoreSaved.type = 'button';
    restoreSaved.textContent = '저장값 불러오기';
    restoreSaved.addEventListener('click', () => {
      current.record = archive.read(current.info);
      for (const item of current.values) {
        item.field?.remove();
        item.field = restore(item,current);
      }
      update();
      reset.focus();
    });
    remove.textContent = '저장값 삭제';
    remove.addEventListener('click', () => {
      if (!current.record || !confirm([character,label,current.title].filter(Boolean).join(' · ') + ' 저장값을 삭제할까요?')) return;
      if (JSON.stringify(archive.read(current.info)?.rows) !== JSON.stringify(current.record.rows)) {
        syncSaved();
        reflect('저장값이 바뀌었습니다. 다시 확인해 주세요.');
        return;
      }
      if (!archive.write(current.info,[])) return reflect('저장값을 지울 수 없습니다.');
      current.record = null;
      current.conflict = false;
      reflect('저장값 삭제 · 현재 입력 유지');
      reset.focus();
    });
    controls.append(reset,restoreSaved,remove);
    toolbar.append(gaps);
    table.addEventListener('input', () => reflect());
    table.addEventListener('change', () => reflect());
    // Reload a changed tier without dropping edits in a second tab.
    function syncSaved(key) {
      let changed = false;
      for (const col of available) {
        if (key && key !== archive.keyFor(col.info)) continue;
        const next = archive.read(col.info);
        if (JSON.stringify(next?.rows) === JSON.stringify(col.record?.rows)) continue;
        col.record = next;
        col.conflict = col.dirty || col.values.some(item => item.field?.contains(document.activeElement));
        if (!col.conflict) for (const item of col.values) {
          item.field?.remove();
          item.field = undefined;
        }
        changed = true;
      }
      if (changed) {
        markSaved();
        if (toolbar.open) update();
      }
    }
    if (archive && page) {
      window.addEventListener('storage', event => syncSaved(event.key));
      window.addEventListener('pageshow', event => { if (event.persisted) syncSaved(); });
    }
    // Named loadouts can replace the *draft* for this tier. They never write
    // the independent saved stat record, even when activated via a shared URL.
    table.loadout = {
      capture() {
        const values = current.values.every(item => !item.field)
          ? { rows: current.record?.rows || [] } : snapshot();
        return { tier: current.title, ...values };
      },
      apply({ tier, rows }) {
        const next = available.find(col => col.title === tier);
        if (!next) return false;
        let complete = true;
        const valid = rows.filter(row => {
          const item = next.values.find(v => v.cell.id === row.id && v.basis === row.basis);
          const target = relativeGoal(item?.options[row.index]?.target,row.ally);
          return target && compare(target, row.value).state !== 'invalid';
        });
        if (valid.length !== rows.length) complete = false;
        current = next;
        for (const item of current.values) {
          item.field?.remove();
          item.field = restore(item, { record: { rows: valid } });
        }
        toolbar.open = Boolean(valid.length);
        update();
        reflect();
        return complete;
      },
    };
    toolbar.addEventListener('toggle', update);
    comparisonBars.set(table, toolbar);
    table.before(toolbar);
    markSaved();
    if (linkedCol && ['#setup', '#targets'].includes(location.hash)) {
      toolbar.open = true;
      update();
    }
  }

  for (const table of document.querySelectorAll('.stat-tier-table')) enable(table);
  // Keep one control row per section and one independent comparison per set.
  // The guide remains responsible for the selected build (also on history
  // navigation and when a relic/disc is changed further down the page).
  for (const section of document.querySelectorAll('#targets, #setup')) {
    const tables = [...section.querySelectorAll('.stat-tier-table')].filter(table => comparisonBars.has(table));
    if (!tables.length) continue;
    const choices = section.querySelector('.build-choices');
    const first = choices || section.querySelector('h2');
    if (!first) continue;
    const row = document.createElement('div');
    row.className = 'stat-controls';
    first.before(row);
    row.append(first);
    for (const table of tables) {
      const toolbar = comparisonBars.get(table);
      const panel = table.closest('[data-build-panel], [data-profile-stat-panel]');
      row.append(toolbar);
      if (panel) {
        const sync = () => {
          toolbar.hidden = panel.hidden;
          if (panel.hidden || !choices) return;
          const chosen = choices.querySelector('[aria-pressed="true"]');
          if (!chosen || choices.scrollWidth <= choices.clientWidth) return;
          const bounds = choices.getBoundingClientRect(), chip = chosen.getBoundingClientRect();
          if (chip.left < bounds.left || chip.right > bounds.right) choices.scrollLeft += chip.left - bounds.left;
        };
        new MutationObserver(sync).observe(panel, { attributes:true, attributeFilter:['hidden'] });
        sync();
      }
      const note = table.parentElement.querySelector(':scope > .build-summary');
      if (note) table.parentElement.append(note);
    }
  }
  function revealLinkedTarget() {
    const ref = document.getElementById(location.hash.slice(1));
    const hidden = ref?.closest('.stat-tier-table [hidden]');
    const toolbar = comparisonBars.get(hidden?.closest('table'));
    if (toolbar?.matches('.stat-compare[open]')) {
      toolbar.addEventListener('toggle', () => {
        ref.scrollIntoView({ block: 'center' });
        ref.focus({ preventScroll: true });
        // A fragment jump restores focus but is not a request to preview the
        // footnote over the controls. Hover or another focus still opens it.
        const note = ref.closest('[data-stat-note]');
        if (note) delete note.dataset.active;
      }, { once: true });
      toolbar.open = false;
    }
  }
  window.addEventListener('hashchange', revealLinkedTarget);
})();
