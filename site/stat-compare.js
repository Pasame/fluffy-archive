(() => {
  'use strict';
  if (!window.ArchiveStatDifference) return;
  const { targets, compare } = window.ArchiveStatDifference;
  const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 15 });
  const tiers = ['권장', '종결'];
  function describe(target, { state, delta }) {
    if (state === 'empty') return '';
    if (state === 'invalid') return '숫자 확인';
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
      const target = options[select ? select.value : 0]?.target;
      input.disabled = label.hidden = !target;
      if (!target) { result.textContent = ''; return; }
      const value = compare(target, input.value);
      input.setAttribute('aria-invalid', String(value.state === 'invalid'));
      result.textContent = describe(target, value);
      result.dataset.state = value.state;
    }
    select?.addEventListener('change', refresh);
    input.addEventListener('input', refresh);
    refresh();
    box.append(label, result);
    return box;
  }

  // Each build and tier keeps its own inputs. A town stat must not carry over
  // to a combat target or a different equipment preset.
  function enable(table) {
    const rows = [...table.tBodies[0].rows].filter(row => row.querySelector('[data-tier]'));
    const columns = tiers.map((title, index) => {
      const header = table.tHead.rows[0].cells[index + 1];
      const values = rows.map(row => {
        const cell = row.cells[index + 1];
        return { row, cell, options: targets(cell.dataset.statValue) };
      });
      return { title, header, values, supported: values.some(item => item.options.length) };
    });
    const available = columns.filter(col => col.supported);
    if (!available.length) return;
    let current = available[0];
    const toolbar = document.createElement('details');
    toolbar.className = 'stat-compare';
    toolbar.innerHTML = '<summary>내 스탯 비교</summary><div class="stat-actions" role="group" aria-label="비교 기준"></div>' +
      '<p></p>';
    const controls = toolbar.querySelector('.stat-actions');
    const guidance = toolbar.querySelector('p');
    const personal = document.createElement('th');
    personal.scope = 'col';
    personal.textContent = '내 수치';
    function update() {
      guidance.textContent = '표와 같은 조건의 수치를 입력하세요.' +
        (current.values.some(({ options }) => options.some(({ target }) => target.kind.startsWith('range'))) ? ' 범위는 표시된 양 끝과 비교합니다.' : '');
      for (const col of columns) {
        col.button?.setAttribute('aria-pressed', String(col === current));
        const shown = toolbar.open && col === current;
        col.header.hidden = toolbar.open && !shown;
        for (const item of col.values) {
          item.cell.hidden = col.header.hidden;
          if (!shown) { item.field?.remove(); continue; }
          item.field ??= makeField(item.cell, item.row.cells[0].dataset.statName, item.options);
          item.row.append(item.field);
        }
      }
      if (toolbar.open) table.tHead.rows[0].append(personal);
      else personal.remove();
    }
    for (const col of available) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = col.title;
      button.addEventListener('click', () => { current = col; update(); });
      col.button = button;
      controls.append(button);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = '입력 지우기';
    reset.setAttribute('aria-label', '선택한 기준의 입력 지우기');
    reset.addEventListener('click', () => {
      for (const select of table.querySelectorAll('.stat-personal select')) select.value = '';
      for (const input of table.querySelectorAll('.stat-personal input')) {
        input.value = '';
        input.dispatchEvent(new Event('input'));
      }
    });
    controls.append(reset);
    toolbar.addEventListener('toggle', update);
    table.before(toolbar);
  }

  for (const table of document.querySelectorAll('.stat-tier-table')) enable(table);
  function revealLinkedTarget() {
    const ref = document.getElementById(location.hash.slice(1));
    const hidden = ref?.closest('.stat-tier-table [hidden]');
    const toolbar = hidden?.closest('table')?.previousElementSibling;
    if (toolbar?.matches('.stat-compare[open]')) {
      toolbar.addEventListener('toggle', () => { ref.scrollIntoView({ block: 'center' }); ref.focus(); }, { once: true });
      toolbar.open = false;
    }
  }
  window.addEventListener('hashchange', revealLinkedTarget);
})();
