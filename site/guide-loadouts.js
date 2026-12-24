((scope) => {
  'use strict';
  const keyPrefix = 'fluffy.loadouts.v1:';
  const fields = {
    cone: ['[data-cone-id]', 'coneId'], relic: ['[data-relic-id]', 'relicId'],
    weapon: ['[data-choice-param="weapon"] [data-choice-id]', 'choiceId'],
    'w-engine': ['[data-profile-choice="w-engine"] [data-profile-option]', 'profileOption'],
    disc: ['[data-profile-choice="disc"] [data-profile-option]', 'profileOption'],
    build: ['[data-build-choice]', 'buildChoice'],
  };
  const text = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0');
  const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const safeId = v => typeof v === 'string' && /^[a-zA-Z0-9_.-]{1,150}$/.test(v);
  function valid(entries) {
    return Array.isArray(entries) && entries.length <= 30 &&
      new Set(entries.map(e => e?.name)).size === entries.length &&
      entries.every(e => plain(e) && text(e.name, 30) && e.name.trim() &&
        text(e.label, 400) && Number.isSafeInteger(e.time) && plain(e.choices) &&
        (e.enhanced === undefined || typeof e.enhanced === 'boolean') &&
        Object.entries(e.choices).every(([k,v]) => Object.hasOwn(fields,k) && safeId(v)) &&
        Array.isArray(e.addons) && e.addons.length <= 8 && e.addons.every(id => !id || safeId(id)) &&
        Array.isArray(e.levels) && e.levels.length <= 8 && e.levels.every(n => /^[0-9]{1,3}$/.test(n)) &&
        (e.stats === null || (['권장','종결'].includes(e.stats?.tier) && Array.isArray(e.stats.rows) &&
          e.stats.rows.length <= 50 && e.stats.rows.every(row => safeId(row?.id) && text(row.basis, 5000) &&
          text(row.value, 50) && (row.ally === undefined || text(row.ally,24) && /^\d+(\.\d+)?$/.test(row.ally)) &&
          Number.isInteger(row.index) && row.index >= 0 && row.index < 100))));
  }
  // Match individual pieces, not just identical 43311 strings. Never allocate
  // one echo twice. A position change is shown rather than silently discarded.
  function echoPairs(a, b) {
    const possible = team => Array.isArray(team) && team.length === 5 &&
      new Set(team.map(p => p.name)).size === 5 &&
      team.every(p => p.name && p.harmony && [1,3,4].includes(p.cost)) &&
      team.reduce((sum, p) => sum + p.cost, 0) <= 12;
    if (!possible(a) || !possible(b)) return null;
    return b.map((piece, i) => {
      const j = a.findIndex(other => piece.name === other.name && piece.cost === other.cost && piece.harmony === other.harmony);
      return { name: piece.name, to: i, from: j, match: j !== -1 && piece.main === a[j].main };
    });
  }
  function changes(a,b) {
    const rows = [];
    const exceptions = new Map();
    const stats = (left, right) => {
      // Keep the changed part of a ranking, including a change in order.
      const x = left.split(' → '), y = right.split(' → ');
      while (x.length && x[0] === y[0]) { x.shift(); y.shift(); }
      while (x.length && x.at(-1) === y.at(-1)) { x.pop(); y.pop(); }
      return [x.join(' → ') || '—', y.join(' → ') || '—'];
    };
    const common = stats(a['부옵션'] || '', b['부옵션'] || '');
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const sub = name.endsWith(' 부옵션');
      const left = a[name] || (sub && a['부옵션']) || '—';
      const right = b[name] || (sub && b['부옵션']) || '—';
      if (left === right) continue;
      if (!sub) {
        rows.push([name, ...(name === '부옵션' ? common : [left, right])]);
        continue;
      }
      const delta = stats(left, right);
      if (delta.every((s,i) => s === common[i])) continue;
      const key = JSON.stringify(delta);
      if (!exceptions.has(key)) exceptions.set(key, { names:[], delta });
      exceptions.get(key).names.push(name.slice(0,-4));
    }
    for (const {names, delta} of exceptions.values()) rows.push([names.join('·')+' 부옵션', ...delta]);
    return rows;
  }
  function comparableStats(a,b) {
    if (a.enhanced !== b.enhanced) return [];
    const delta = [];
    for (const [key,left] of a.stats) {
      const right = b.stats.get(key);
      if (!right || left.value === right.value) continue;
      delta.push([left.label,left.value,right.value]);
    }
    return delta;
  }
  scope.ArchiveLoadouts = { valid, keyPrefix, echoPairs, changes, comparableStats };
  if (typeof module !== 'undefined') module.exports = scope.ArchiveLoadouts;
  if (typeof document === 'undefined') return;
  const nav = document.querySelector('.profile-nav');
  const context = document.querySelector('[data-catalog-context]');
  if (!nav || !context) return;
  const { game, path } = JSON.parse(context.textContent);
  if (!path || !document.querySelector('.profile-gear-slots')) return;
  const key = keyPrefix + game + ':' + path;
  const all = (q, parent = document) => [...parent.querySelectorAll(q)];
  const active = (q, parent = document) => all(q, parent).find(el => !el.closest('[hidden]'));
  const make = (tag, content = '', cls = '') => {
    const el = document.createElement(tag);
    el.className = cls;
    if (content) el.textContent = content;
    return el;
  };
  const button = (label, action) => {
    const b = make('button', label);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  };
  const clean = el => el?.textContent.trim().replace(/\s+/g,' ') || '';
  const box = make('details', '', 'guide-loadouts');
  box.id = 'my-loadouts';
  const summary = make('summary', '내 세팅');
  const status = make('span', '', 'loadout-status');
  status.setAttribute('role', 'status');
  const state = make('p', '', 'loadout-current');
  const addons = [];
  const extra = make('div', '', 'loadout-addons');
  for (const group of all('.registered-gear-group')) {
    const label = make('label', clean(group.querySelector('h3')));
    const select = make('select');
    select.add(new Option('미선택', ''));
    for (const option of all('li[id]', group)) select.add(new Option(clean(option.querySelector('strong')), option.id));
    if (select.length < 2) continue;
    addons.push(select);
    label.append(select);
    extra.append(label);
  }
  const chosen = () => Object.fromEntries(Object.entries(fields).flatMap(([k,[q,d]]) => {
    const pick = all(q).find(b => b.getAttribute('aria-pressed') === 'true');
    return pick ? [[k,pick.dataset[d]]] : [];
  }));
  const equipment = () => active('.profile-gear-slots')?.parentElement;
  const levels = el => el ? all('[data-vg-level],[data-vg-stage]', el) : [];
  const table = () => active('.stat-tier-table')?.loadout;
  const upgrade = document.querySelector('.upgrade-switch input');
  const enhancedLabel = () => !upgrade ? '' : (game === 'zzz' ? '잠재력' : 'AS') + (upgrade.checked ? ' ON' : ' OFF');
  function description(el) {
    const weapon = clean(active('.weapon-panel .weapon-name')) || clean(active('.weapon-choice[aria-pressed="true"] .weapon-name'));
    const choice = clean(el?.querySelector('.set-names,.zzz-profile-set-names,h3')) || clean(active('[data-build-choice][aria-pressed="true"]'));
    const pattern = el?.querySelector('[data-echo-pattern]')?.dataset.echoPattern;
    const label = weapon && choice.startsWith(weapon+' · ') ? choice.slice(weapon.length+3) : choice;
    return [enhancedLabel(), weapon, pattern, label, ...addons.map(s => s.value && s.selectedOptions[0].textContent)].filter(Boolean).join(' · ');
  }
  function capture(name) {
    const parent = equipment();
    const stats = table()?.capture();
    return { name, label: description(parent), time: Date.now(), choices: chosen(), ...(upgrade && {enhanced:upgrade.checked}), addons: addons.map(s => s.value),
      levels: levels(parent).map(s => s.value), stats: stats || null };
  }
  function comparePoint() {
    const parent = equipment();
    const lines = {};
    const echoes = [];
    const weapon = active('.weapon-panel');
    if (weapon) {
      lines['무기'] = clean(weapon.querySelector('.weapon-name'));
      const summary = clean(weapon.querySelector(':scope > p:not(.zzz-profile-condition)'));
      const detail = clean(weapon.querySelector('details p'));
      lines['효과'] = summary || detail;
      if (summary && detail && summary !== detail) lines['추가 효과'] = detail;
      const condition = all('.zzz-profile-condition',weapon).map(clean).join(' · ');
      if (condition) lines['무기 조건'] = condition;
    }
    if (upgrade) lines['강화'] = enhancedLabel();
    for (const select of addons) {
      if (!select.value) continue;
      const item = document.getElementById(select.value);
      const label = select.parentElement.firstChild.textContent;
      lines[label] = clean(item?.querySelector('strong'));
      lines[label+' 효과'] = clean(item?.querySelector('small'));
    }
    for (const [i, slot] of all('.profile-gear-slots > li', parent).entries()) {
      const main = clean(slot.querySelector(':scope > strong'));
      const { echoCost,echoName,echoHarmony } = slot.dataset;
      lines[echoCost ? (i+1)+'번' : clean(slot.querySelector('.profile-gear-slot-label'))] = main;
      if (echoCost) echoes.push({ name: echoName, harmony: echoHarmony, main, cost: Number(echoCost) });
    }
    for (const tr of all('[data-vg-stages]', parent)) {
      const slot = tr.querySelector('th').firstChild.textContent;
      lines[slot] = clean(tr.querySelector('th small')) + ' · ' + clean(tr.querySelector('td').firstChild) + ' ' + clean(tr.querySelector('[data-vg-values]'));
    }
    const order = clean(parent.querySelector('.profile-substats > p'));
    if (order) lines['부옵션'] = order;
    for (const dt of all('.profile-substats dt', parent)) {
      for (const name of clean(dt).split(' · ')) lines[name+' 부옵션'] = clean(dt.nextElementSibling);
    }
    for (const el of all('[data-stat-trigger]')) if (!el.closest('[hidden]')) lines[el.dataset.statName+' 발동'] = el.dataset.statTrigger;
    const trigger = clean(parent.querySelector('.verified-trigger,.zzz-profile-condition'));
    if (trigger) lines['조건'] = trigger;
    const stats = new Map();
    const values = table()?.capture();
    const currentTable = active('.stat-tier-table');
    if (currentTable) for (const row of all('tbody tr',currentTable)) {
      const name = row.querySelector('[data-stat-name]')?.dataset.statName;
      for (const cell of all('[data-stat-value]',row)) {
        const { tier,statValue } = cell.dataset;
        const context = statValue.match(/^(?:마을|비전투|전투)(?= )/)?.[0] || '';
        const condition = [clean(row.querySelector('th .stat-tooltip')),
          clean(cell.querySelector('.stat-tooltip')), clean(cell.querySelector('.stat-value-context')),
          clean(currentTable.querySelectorAll('thead th')[cell.cellIndex])].join('|');
        const key = [name,tier,context,condition].join('|');
        stats.set(key,{label:[name,tier].join(' '),value:statValue});
        const mine = values?.rows.find(r=>r.id === cell.id);
        if (mine && !values.invalid) stats.set(key+'|mine|'+(mine.ally || '')+'|'+mine.index,
          {label:[name,context,'내 수치'].filter(Boolean).join(' '),value:mine.value});
      }
    }
    return { title: description(parent), lines, echoes, stats, enhanced:upgrade?.checked };
  }

  function apply(item) {
    const missing = [];
    const enhanced = item ? item.enhanced : true;
    if (upgrade && typeof enhanced === 'boolean' && enhanced !== upgrade.checked) {
      upgrade.checked = enhanced;
      upgrade.dispatchEvent(new Event('change',{bubbles:true}));
    }
    for (const [k,[q,d]] of Object.entries(fields)) {
      const options = all(q);
      const next = item ? options.find(el => el.dataset[d] === item.choices[k]) : options[0];
      if (item?.choices[k] && !next) missing.push(item.choices[k]);
      const button = next || options[0];
      if (button?.getAttribute('aria-pressed') === 'false') button.click();
    }
    function setOption(s, value) {
      if (value != null && ![...s.options].some(o => o.value === value)) missing.push(value);
      const option = [...s.options].find(o => o.value === value) || [...s.options].find(o => o.defaultSelected) || s.options[0];
      s.value = option.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }
    addons.forEach((s,i) => setOption(s,item?.addons[i]));
    levels(equipment()).forEach((s,i) => setOption(s,item?.levels[i]));
    if (item?.stats && !table()?.apply(item.stats)) missing.push('기준이 바뀐 스탯');
    if (!item && table()) table().apply({ tier: table().capture().tier, rows: [] });
    status.textContent = missing.length ? '복원 제외 · ' + missing.join(', ') : (item?.name || '공략 기본값') + ' 적용';
    refreshText();
  }

  const stored = make('div', '', 'loadout-stored');
  const input = make('input');
  input.maxLength = 30;
  input.placeholder = '세팅 이름';
  input.setAttribute('aria-label', input.placeholder);
  function read() {
    try {
      const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (valid(entries)) return entries;
    } catch { /* Keep existing data untouched if blocked. */ }
    status.textContent = '이 기기의 저장 자료를 열 수 없습니다.';
    return null;
  }
  function save(entries, message) {
    if (!valid(entries)) { status.textContent = '세팅 이름과 수치를 확인해 주세요.'; return; }
    try {
      if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
      else localStorage.removeItem(key);
    } catch { status.textContent = '기기 저장 공간을 확인해 주세요.'; return; }
    status.textContent = message;
    render();
  }
  function render() {
    const entries = read() || [];
    summary.textContent = '내 세팅' + (entries.length ? ' · ' + entries.length : '');
    stored.replaceChildren();
    for (const entry of entries) {
      const row = make('div');
      const load = button(entry.name, () => { apply(entry); input.value = entry.name; });
      load.append(make('small', entry.label));
      const remove = button('삭제', () => {
        const records = read();
        if (records && confirm('‘' + entry.name + '’ 세팅을 삭제할까요?')) {
          save(records.filter(e => e.name !== entry.name || e.time !== entry.time), '삭제됨');
          input.focus();
        }
      });
      remove.setAttribute('aria-label', entry.name + ' 삭제');
      row.append(load, remove);
      stored.append(row);
    }
  }
  function persist() {
    const name = input.value.trim();
    if (!name) { input.focus(); status.textContent = '세팅 이름을 입력하세요.'; return; }
    const item = capture(name);
    if (item.stats?.invalid) { status.textContent = '내 스탯의 입력값을 확인해 주세요.'; return; }
    const entries = read();
    if (!entries) return;
    const same = entries.find(e => e.name === name);
    if (same && !confirm('‘' + name + '’ 세팅을 바꿀까요?')) return;
    if (!same && entries.length >= 30) { status.textContent = '캐릭터마다 30개까지 저장됩니다.'; return; }
    save([item, ...entries.filter(e => e.name !== name)], '이 기기에 저장됨');
  }
  const controls = make('div', '', 'loadout-actions');
  controls.append(input, button('저장', persist), button('공략 기본값', () => { apply(null); input.value = ''; }));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); persist(); } });
  const compare = make('div', '', 'loadout-compare');
  const result = make('div', '', 'loadout-result');
  result.setAttribute('aria-live','polite');
  const picks = [];
  const pins = ['A','B'].map((letter,i) => {
    const pin = button(letter+'에 고정', () => {
      picks[i] = comparePoint();
      pin.textContent = letter+' 다시 고정';
      compareNow();
    });
    compare.append(pin);
    return pin;
  });
  function compareNow() {
    result.replaceChildren();
    for (const [i, item] of picks.entries()) if (item) result.append(make('p',(i ? 'B' : 'A')+' · '+item.title));
    const [a,b] = picks;
    if (!a || !b) return;
    if (game === 'wuwa') {
      const pairs = echoPairs(a.echoes,b.echoes);
      if (pairs) {
        result.append(make('strong','재사용 후보 ' + pairs.filter(row => row.match).length + '개'));
        const grid = make('div','','loadout-deltas');
        for (const row of pairs) {
          const from = row.from === -1 ? '교체' : (row.match ? '유지' : '주옵션 확인') + (row.from === row.to ? '' : ' · '+(row.from+1)+'번에서');
          grid.append(make('small', (row.to+1)+'번'), make('span', row.name+' · '+b.echoes[row.to].cost+'코'), make('span', from, row.match ? 'loadout-reuse' : ''));
        }
        result.append(grid);
      }
    }
    const delta = [...changes(a.lines,b.lines), ...comparableStats(a,b)];
    if (a.enhanced !== b.enhanced) result.append(make('p','강화 상태가 달라 스탯 비교에서 제외했습니다.'));
    if (!delta.length) { result.append(make('p','표시된 옵션·조건에 차이 없음')); return; }
    const grid = make('div','','loadout-deltas');
    grid.append(make('strong','변경점'), make('strong','A · 기존'), make('strong','B · 변경'));
    result.append(grid);
    for (const row of delta) {
      if (row[0] !== '추가 효과') {
        grid.append(...row.map(v => make('span',v)));
        continue;
      }
      const details = make('details','','loadout-weapon-detail');
      details.append(make('summary','무기 효과 자세히'));
      for (const [index,value] of row.slice(1).entries()) {
        if (value !== '—') details.append(make('p',(index ? 'B' : 'A')+' · '+value));
      }
      result.append(details);
    }
    if (grid.childElementCount === 3) grid.remove();
  }
  compare.append(button('비교 해제', () => {
    picks.length = 0;
    pins.forEach((pin,i) => { pin.textContent = (i ? 'B' : 'A') + '에 고정'; });
    result.replaceChildren();
  }));
  const gearItems = () => all('.profile-gear-slots > li',equipment()).map(slot=>({
    slot,key:[slot.querySelector('img')?.getAttribute('src'),clean(slot.querySelector(':scope > strong'))].join('|')
  }));
  let previousItems = gearItems();
  function refreshText() {
    state.textContent = description(equipment());
    const current = gearItems();
    if (current[0]?.slot !== previousItems[0]?.slot) {
      for (const {slot} of previousItems) slot.classList.remove('changed-gear');
      current.forEach(({slot,key},i)=>slot.classList.toggle('changed-gear',key !== previousItems[i]?.key));
      previousItems = current;
    }
  }
  box.append(summary, state, extra, controls, status, stored, compare, result);
  const targetSection = document.querySelector('#targets, #setup');
  if (targetSection) targetSection.append(box);
  else nav.after(box);
  // Make A/B available where the player actually changes their build.
  for (const toolbar of all('.stat-compare')) {
    const jump = button('세팅 비교', () => { box.open = true; refreshText(); pins[0].focus(); });
    toolbar.querySelector('.stat-actions')?.append(jump);
  }
  document.addEventListener('click', event => {
    if (event.target.closest('[data-build-choice],[data-choice],[data-profile-option],[data-profile-stat-option]')) queueMicrotask(refreshText);
  });
  upgrade?.addEventListener('change', refreshText);
  extra.addEventListener('change',refreshText);
  box.addEventListener('toggle', () => { if (box.open) { refreshText(); render(); } });
  window.addEventListener('storage', e => { if (e.key === key || !e.key) render(); });
  window.addEventListener('popstate', () => queueMicrotask(refreshText));
  render();
})(globalThis);
