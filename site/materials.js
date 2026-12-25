(function () {
  'use strict';
  const skills = ['일반 공격','원소전투 스킬','원소폭발'];
  const number = n => n.toLocaleString('ko-KR');
  const sum = (a,b) => a + b;
  const dayName = n => '일월화수목금토'[n];
  const DAY = 86400000;
  // The Asia server resets at 04:00 UTC+8. Count reset dates, independent of the reader's time zone.
  const farmStart = now => Math.floor((now + 4 * 3600000) / DAY);
  const farmDay = now => (farmStart(now) + 4) % 7;
  const dateString = day => new Date(day * DAY).toISOString().slice(0,10);
  const shortDate = day => dateString(day).slice(5).replace('-', '/');
  function farmPeriod(now, deadline = '', allOpen = []) {
    const start = farmStart(now);
    const end = deadline ? Date.parse(deadline + 'T00:00:00Z') / DAY : null;
    const invalid = end !== null && (!Number.isInteger(end) || end < start || dateString(end) !== deadline);
    const extra = new Set();
    for (const [first,last] of allOpen) {
      const from = Date.parse(first) / DAY, to = Date.parse(last) / DAY;
      for (let n = Math.max(start,from); n <= to; n++) extra.add(n - start);
    }
    return { start, min:dateString(start), end:invalid ? null : end, invalid, extra };
  }
  // Count an ordinary day and a wish-week opening on the same date only once.
  // Multiplying whole weeks keeps distant goal dates cheap on mobile.
  function domainDays(days, today, period) {
    const starts = days.map(day => (day - today + 7) % 7);
    const offset = Math.min(...starts, ...(period?.extra || []));
    if (period?.end == null) return { offset };
    const limit = period.end - period.start;
    let count = 0, last = null;
    for (const day of starts) {
      if (day > limit) continue;
      const weeks = Math.floor((limit - day) / 7);
      count += weeks + 1;
      last = Math.max(last, day + weeks * 7);
    }
    for (const day of period.extra) {
      if (day > limit || starts.includes(day % 7)) continue;
      count++;
      last = Math.max(last,day);
    }
    return { offset, count, last };
  }
  function stockValue(value) {
    const raw = String(value).trim();
    if (raw === '') return 0;
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw)) return null;
    const parsed = Number(raw.replaceAll(',', ''));
    return Number.isSafeInteger(parsed) && parsed <= 999999999 ? parsed : null;
  }

  function recipes(data) {
    const items = new Map();
    const forms = new Map();
    for (const group of data.shared || []) for (const id of group) forms.set(id, group[0]);
    for (const [id,cost] of Object.entries(data.characters)) {
      const person = data.people[id];
      const family = forms.get(id) || id;
      items.set('c:' + id, { id, family, shared:forms.has(id), type: 'character', ...person, cost, caps: data.caps });
      if (data.talents?.[id]) {
        for (const [i,skill] of skills.entries()) items.set('t' + i + ':' + id, {
          id, type: 'talent', ...person, skill, cost: data.talents[id], caps: [1,2,3,4,5,6,7,8,9,10],
        });
      }
    }
    for (const [id,w] of Object.entries(data.weapons || {})) {
      items.set('w:' + id, { id, type:'weapon', name:w.name, rank:w.rank, cost:w.cost, caps:data.caps.slice(0,w.cost[0].length) });
    }
    return items;
  }
  function validRange(item, range) {
    return item && Array.isArray(range) && range.length === 2 && range.every(Number.isInteger) &&
      range[0] >= 0 && range[0] < range[1] && range[1] < item.caps.length;
  }
  function validGoals(items, input) {
    const result = new Map(), seen = new Set();
    for (const [key,range] of Object.entries(input || {})) {
      const item = items.get(key);
      if (!validRange(item, range) || item.family && seen.has(item.family)) continue;
      result.set(key,range);
      if (item.family) seen.add(item.family);
    }
    return result;
  }
  function totals(items, goals) {
    const rows = new Map();
    for (const [key, [start,end]] of goals) {
      const item = items.get(key);
      for (const [name, ...count] of item.cost) {
        const used = count.slice(start,end).reduce(sum,0);
        if (!used) continue;
        if (!rows.has(name)) rows.set(name,{ name, qty:0, targets:new Map() });
        const row = rows.get(name);
        row.qty += used;
        row.targets.set(key, used);
      }
    }
    return [...rows.values()].sort((a,b)=>b.targets.size - a.targets.size);
  }

  // This index covers character ascension only. Use the same costs and
  // shared-level keys as the calculator, never a sum of every alternate form.
  function materialUsers(table) {
    const forms = new Map();
    for (const group of table.shared || []) for (const id of group) forms.set(id,group[0]);
    const users = new Map();
    for (const [id,rows] of Object.entries(table.characters)) {
      if (forms.has(id) && forms.get(id) !== id) continue;
      for (const [name,...cost] of rows) {
        const qty = cost.slice(0,table.caps.length - 1).reduce(sum,0);
        if (!qty) continue;
        if (!users.has(name)) users.set(name,new Map());
        const amounts = users.get(name);
        amounts.set(id,(amounts.get(id) || 0) + qty);
      }
    }
    return users;
  }
  function materialDirectory(tables) {
    return Object.entries(tables).flatMap(([game,table]) =>
      [...materialUsers(table)].map(([name,people]) => [game,name,people.size]));
  }

  function targetAction(items,goals,key) {
    const item = items.get(key);
    const existing = item?.family && [...goals.keys()].find(id => items.get(id)?.family === item.family);
    return { existing, label: !existing ? '목표에 추가' : item.shared ? '공유 목표 수정' : '목표 수정' };
  }

  // A party is an additive preview, not a replacement for an existing plan.
  // Only the level-sharing groups declared by this game's material table
  // share a goal. Elemental talents and independent variants stay separate.
  function partyPreview(items, goals, ids, stock, omitted = new Set(), ranges = new Map()) {
    const existing = new Map(), families = new Map(), added = new Map();
    for (const key of goals.keys()) {
      const family = items.get(key).family;
      if (family) existing.set(family,key);
    }
    let unknown = 0;
    for (const id of new Set(ids)) {
      const item = items.get('c:' + id);
      if (!item) { unknown++; continue; }
      const prior = existing.get(item.family);
      const key = prior || 'c:' + id;
      if (!families.has(item.family)) {
        const input = ranges.get(key);
        const range = goals.get(key) || (validRange(item,input) ? input : [0, item.caps.length - 1]);
        families.set(item.family, { key, range, existing:Boolean(prior), forms:[] });
        if (!prior && !omitted.has(key)) added.set(key, range);
      }
      families.get(item.family).forms.push(item);
    }
    const before = new Map(totals(items, goals).map(row => [row.name, row.qty]));
    const delta = totals(items, added).map(({name,qty}) => {
      const was = before.get(name) || 0;
      const held = stock.has(name) ? stock.get(name) : 0;
      const missing = held === null ? null : Math.max(0, was + qty - held) - Math.max(0, was - held);
      return { name, qty, missing };
    });
    // For the party alone exclude unrelated saved targets. The delta above
    // still reserves inventory used by the entire saved plan when importing.
    const selected = new Map([...families.values()].filter(row => !omitted.has(row.key)).map(row => [row.key,row.range]));
    const party = totals(items,selected).map(({name,qty}) => {
      const held = stock.has(name) ? stock.get(name) : 0;
      return {name,qty,missing:held === null ? null : Math.max(0,qty - held)};
    });
    return { members:[...families.values()], added, unknown, delta, party };
  }

  function weeklyPlan(rows, days, stock, today, period) {
    const groups = new Map();
    let tracked = 0, invalid = 0;
    for (const {name,qty,targets} of rows) {
      const schedule = days?.[name];
      if (!schedule?.domain || !schedule.days?.length) continue;
      tracked++;
      const held = stock.has(name) ? stock.get(name) : 0;
      if (held === null) { invalid++; continue; }
      if (held >= qty) continue;
      const opening = domainDays(schedule.days,today,period);
      const { offset } = opening;
      const key = offset + '/' + schedule.domain;
      if (!groups.has(key)) groups.set(key, {
        ...schedule, ...opening, day:(today + offset) % 7, targets:new Set(), deficits:[],
      });
      const group = groups.get(key);
      group.deficits.push({ name, missing:qty - held });
      for (const target of targets.keys()) group.targets.add(target);
    }
    const order = group => group.count === 0 ? Infinity : (group.count || 0);
    return { tracked, invalid, groups:[...groups.values()].sort((a,b) =>
      order(a) - order(b) || a.offset - b.offset || a.domain.localeCompare(b.domain,'ko')) };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { farmDay, farmPeriod, domainDays, stockValue, recipes, validGoals, targetAction, totals, partyPreview, weeklyPlan, materialUsers, materialDirectory };
    return;
  }

  const root = document.querySelector('[data-materials]');
  if (!root) return;
  const { normalizeName, matchesQueryText } = window.ArchiveMaterialSearch;
  const one = key => root.querySelector('[data-' + key + ']');
  const all = key => [...root.querySelectorAll('[data-' + key + ']')];
  const games = JSON.parse(one('material-data').textContent);
  const search = one('material-query'), short = one('material-short');
  const options = one('material-options'), list = one('material-goals'), result = one('material-results');
  const party = one('material-import'), apply = one('import-apply'), farming = one('material-farms');
  const choices = one('material-suggestions'), addSelected = one('material-add-selected');
  const selectedUsers = new Set();
  let uses, ingredient;
  let game, data, items, goals, stock, storageKey, type, day, today, rows;
  let directKey, members = [], stored;
  const omitted = new Set(), ranges = new Map();
  const deadline = one('farm-deadline');
  const make = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  };
  function face(item, size) {
    if (!item.portrait) return make('span', item.rank + '★', 'material-star');
    const img = make('img');
    img.alt = '';
    img.srcset = globalThis.ArchivePreview?.(item.portrait) || '';
    img.src = item.portrait;
    img.width = img.height = size;
    img.loading = 'lazy';
    return img;
  }
  const title = item => item.name + (item.skill ? ' · ' + item.skill : '');
  let serverDate;
  function read() {
    try {
      stored = localStorage.getItem(storageKey);
      const saved = JSON.parse(stored);
      return saved?.version === 1 ? saved : {};
    } catch { stored = undefined; return {}; }
  }
  function restore(saved) {
    goals = validGoals(items, saved.goals);
    stock = new Map(Object.entries(saved.stock || {}).filter(([,n]) => Number.isInteger(n) && stockValue(n) === n));
  }
  function save() {
    const state = { version:1, goals:Object.fromEntries(goals), stock:Object.fromEntries(stock) };
    try {
      const serialized = JSON.stringify(state);
      localStorage.setItem(storageKey, serialized);
      stored = serialized;
      one('material-status').textContent = '기기에 저장됨';
    } catch { stored = undefined; one('material-status').textContent = '이 화면에서만 유지'; }
  }
  function tabState(key, selected) {
    for (const btn of all(key)) btn.setAttribute('aria-pressed', String(btn.getAttribute('data-' + key) === selected));
  }
  function refreshTabs() {
    const scheduled = type === 'talent' || type === 'weapon';
    one('material-types').hidden = !data.days;
    one('material-days').hidden = !scheduled;
    const now = Date.now();
    serverDate = farmStart(now);
    today = farmDay(now);
    for (const b of all('weekday')) if (b.dataset.weekday) {
      const active = +b.dataset.weekday === today;
      b.classList.toggle('today',active);
      b.setAttribute('aria-label',dayName(+b.dataset.weekday)+'요일'+(active?' · 오늘':''));
      b.textContent = dayName(+b.dataset.weekday) + (active ? '·오늘' : '');
    }
    tabState('material-game',game);
    tabState('mat-type',type);
    tabState('weekday',day);
    one('material-note').textContent = scheduled ? '정규 요일로 검색 · 아시아 05시 초기화' :
      (data.shared ? '공유 레벨은 한 번만 계산 · ' : '') + '레벨 상한 돌파 기준 · 경험치 제외';
    search.placeholder = type === 'weapon' ? '무기 이름 · 초성' : type === 'character' ? '캐릭터 · 초성 · 돌파 재료' : '캐릭터 이름 · 초성';
  }
  function filteredByDay(item) {
    return day !== '' && type !== 'character' && !item.cost.some(([name]) => data.days[name]?.days.includes(+day));
  }
  function renderOptions() {
    const term = normalizeName(search.value);
    options.replaceChildren();
    choices.replaceChildren();
    selectedUsers.clear();
    const possible = !directKey && type === 'character' && term.length >= 2
      ? [...uses.keys()].filter(name => matchesQueryText(normalizeName(name),term)) : [];
    ingredient = possible.find(name => normalizeName(name) === term);
    if (!ingredient) for (const name of possible.slice(0,6)) {
      const button = make('button',name + ' · ' + uses.get(name).size + '명');
      button.dataset.materialSuggestion = name;
      choices.append(button);
    }
    choices.hidden = !choices.childElementCount;
    const hint = one('material-quantity-note');
    hint.hidden = !ingredient;
    if (ingredient) hint.textContent = '최대 레벨 상한까지 · ' + uses.get(ingredient).size + '명';
    for (const [key,item] of items) {
      if (directKey && key !== directKey) continue;
      if (item.type !== type || type === 'talent' && !key.startsWith('t0:')) continue;
      if (ingredient) {
        const qty = uses.get(ingredient).get(item.id);
        if (qty) {
          const button = make('button');
          button.dataset.materialUser = item.id;
          button.append(face(item,38),make('span',item.name),make('strong','× '+number(qty)),make('small','목표에 있음'));
          options.append(button);
        }
        continue;
      }
      if (!directKey && (filteredByDay(item) || !matchesQueryText(normalizeName([item.name,...(item.aliases||[])].join(' ')),term))) continue;
      const button = make('button');
      button.dataset.materialPick = key;
      button.append(face(item,38),make('span',item.name));
      if (directKey || item.shared) button.append(make('strong',null,'material-direct'));
      options.append(button);
    }
    one('material-no-match').hidden = !!(options.childElementCount || choices.childElementCount);
    options.hidden = !options.childElementCount;
    options.classList.toggle('direct',Boolean(directKey));
    reflectGoals();
  }
  function reflectGoals() {
    let amount = 0;
    for (const button of all('material-user')) {
      const id = button.dataset.materialUser;
      const existing = targetAction(items,goals,'c:'+id).existing;
      if (existing) selectedUsers.delete(id);
      button.disabled = Boolean(existing);
      button.querySelector('small').hidden = !existing;
      button.setAttribute('aria-pressed',String(selectedUsers.has(id)));
      if (selectedUsers.has(id)) amount += uses.get(ingredient).get(id);
    }
    addSelected.hidden = !ingredient;
    addSelected.disabled = !selectedUsers.size;
    addSelected.textContent = selectedUsers.size ? selectedUsers.size+'명 목표에 추가 · × '+number(amount) : '추가할 캐릭터 선택';
    one('material-goal-title').hidden = !goals.size && Boolean(directKey || members.length);
    for (const button of all('material-pick')) {
      const key = button.dataset.materialPick;
      const item = items.get(key);
      if (key === directKey || item.shared) {
        const { existing, label } = targetAction(items,goals,key);
        const badge = button.querySelector('strong');
        badge.hidden = !directKey && !existing;
        badge.textContent = label;
        button.classList.toggle('has-goal',Boolean(existing));
        button.setAttribute('aria-label',item.name + ' · ' + label);
        continue;
      }
      const talent = item.type === 'talent';
      const count = talent ? skills.filter((_,i)=>goals.has('t'+i+':'+item.id)).length : Number(goals.has(key));
      const full = talent ? count === skills.length : count > 0;
      button.classList.toggle('has-goal',count > 0);
      button.setAttribute('aria-label', item.name + (talent ? ' · 특성 ' + count + '/3' : '') + (full ? ' · 목표 보기' : ' · 목표 추가'));
    }
  }
  function focusGoal(key) {
    const row = all('goal').find(el=>el.dataset.goal === key);
    row?.querySelector('select')?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
  }
  function choose(key) {
    const item = items.get(key);
    if (!item) return;
    const linked = targetAction(items,goals,key).existing;
    if (linked) return focusGoal(linked);
    if (item.type === 'talent') {
      const keys = skills.map((_,i)=>'t'+i+':'+item.id);
      const next = keys.find(k=>!goals.has(k));
      if (!next) return focusGoal(keys[0]);
      key = next;
    }
    if (goals.has(key)) return focusGoal(key);
    goals.set(key,[0,item.caps.length-1]);
    save();
    renderPlan();
    focusGoal(key);
  }
  options.addEventListener('click',e=>{
    const user = e.target.closest('[data-material-user]')?.dataset.materialUser;
    if (user) {
      if (selectedUsers.has(user)) selectedUsers.delete(user);
      else selectedUsers.add(user);
      reflectGoals();
      return;
    }
    const button = e.target.closest('[data-material-pick]');
    if (button) choose(button.dataset.materialPick);
  });
  choices.addEventListener('click',e=>{
    const name = e.target.closest('[data-material-suggestion]')?.dataset.materialSuggestion;
    if (!uses.has(name)) return;
    search.value = name;
    renderOptions();
    syncIngredient();
    options.querySelector('button:enabled')?.focus();
  });
  function syncIngredient() {
    const url = new URL(location.href);
    if (!ingredient && !url.searchParams.has('material')) return;
    if (ingredient) {
      url.searchParams.delete('member');
      url.searchParams.set('material',ingredient);
    } else url.searchParams.delete('material');
    try { history.replaceState(history.state,'',url); } catch { /* Local file */ }
  }
  addSelected.addEventListener('click',()=>{
    if (!ingredient || !selectedUsers.size) return;
    try {
      if (stored !== undefined && localStorage.getItem(storageKey) !== stored) {
        restore(read());
        renderPlan();
        one('material-status').textContent = '다른 탭의 변경을 반영했습니다. 추가할 목표를 확인해 주세요.';
        return;
      }
    } catch { /* Nonpersistent sessions still support import. */ }
    const { added } = partyPreview(items,goals,selectedUsers,stock);
    if (!added.size) return;
    for (const [key,range] of added) goals.set(key,range);
    selectedUsers.clear();
    save();
    renderPlan();
    focusGoal(added.keys().next().value);
  });
  function levelFields(item, range, onChange, preview = false) {
    const levels = make('div',null,'material-range');
    if (!preview) levels.append(make('span',item.skill ? '특성 Lv.' : '레벨 상한'));
    for (const i of [0,1]) {
      if (i) levels.append(make('span','→'));
      const field = make('select');
      field.dataset[preview ? 'importCap' : 'cap'] = i ? 'to' : 'from';
      field.setAttribute('aria-label',title(item)+(i?' 목표':' 현재')+(item.skill?' 레벨':' 레벨 상한'));
      item.caps.forEach((cap,n)=>{
        if (i ? !n : n===item.caps.length-1) return;
        field.add(new Option(cap,n,false,n===range[i]));
      });
      field.addEventListener('change',()=>{
        range[i] = Number(field.value);
        if (range[0] >= range[1]) {
          range[1-i] = range[i] + (i ? -1 : 1);
          levels.querySelectorAll('select')[1-i].value = String(range[1-i]);
        }
        onChange(range);
      });
      levels.append(field);
    }
    return levels;
  }
  function renderPlan() {
    reflectGoals();
    list.replaceChildren();
    one('goal-count').textContent = goals.size ? goals.size + '개' : '';
    if (!goals.size && !directKey && !members.length) {
      list.append(make('p',type === 'weapon' ? '무기를 선택해 주세요.' : '캐릭터를 선택해 주세요.','material-note'));
    }
    for (const [key,range] of [...goals].reverse()) {
      const item = items.get(key);
      const row = make('div',null,'material-goal');
      row.dataset.goal = key;
      const remove = make('button','×','material-remove');
      remove.setAttribute('aria-label',title(item)+' 삭제');
      remove.addEventListener('click',()=>{
        const next = row.nextElementSibling || row.previousElementSibling;
        goals.delete(key); save(); renderPlan();
        if (next) focusGoal(next.dataset.goal); else search.focus();
      });
      const header = make('div',null,'material-goal-title');
      header.append(face(item,32),make('strong',item.name));
      if (item.skill) {
        const skill = make('select');
        skill.setAttribute('aria-label',item.name+' 특성 종류');
        skills.forEach((label,i)=>{
          const id = 't'+i+':'+item.id;
          const opt = new Option(label,id,false,id===key);
          opt.disabled = goals.has(id) && id!==key;
          skill.add(opt);
        });
        skill.addEventListener('change',()=>{
          const target = skill.value;
          goals.delete(key);
          goals.set(target,range);
          save(); renderPlan(); focusGoal(target);
        });
        header.append(skill);
      }
      header.append(remove); row.append(header);
      row.append(levelFields(item,range,()=>{ save(); renderResults(); }));
      list.append(row);
    }
    renderResults();
  }
  function renderImport(holdings) {
    party.hidden = !members.length;
    if (party.hidden) return;
    const preview = partyPreview(items,goals,members,holdings,omitted,ranges);
    const kept = preview.members.filter(row => row.existing).length;
    one('import-summary').textContent = '추가 ' + preview.added.size + '명' + (kept ? ' · 기존 유지 ' + kept + '명' : '');
    const cards = one('import-members');
    const signature = JSON.stringify([game,preview.members.map(row =>
      [row.key, row.existing && row.range, row.forms.map(form => form.id)])]);
    // Keep focus in the active level selector during preview and stock changes.
    if (cards.dataset.members !== signature) cards.replaceChildren(...preview.members.map(({key,range,existing,forms}) => {
      const item = items.get(key);
      const card = make('div',null,'material-import-card');
      const label = make('label');
      const input = make('input');
      input.type = 'checkbox';
      input.dataset[existing ? 'importExisting' : 'importMember'] = key;
      const info = make('span');
      const shared = forms.some(form => form.id !== item.id);
      const names = [...new Set([item.name,...forms.map(form => form.name)])];
      info.append(make('strong',names.join(' · ')));
      const hints = [existing && '기존', shared && '레벨 공유'].filter(Boolean);
      if (hints.length) info.append(make('small',hints.join(' · ')));
      label.append(input,face(item,32),info);
      card.append(label);
      if (existing) {
        const button = make('button',range.map(i => item.caps[i]).join(' → ') + ' · ' + targetAction(items,goals,key).label);
        button.addEventListener('click',()=>focusGoal(key));
        card.append(button);
      } else {
        card.append(levelFields(item,[...range],next=>{
          ranges.set(key,[...next]);
          refreshShortages();
        },true));
      }
      return card;
    }));
    cards.dataset.members = signature;
    for (const field of cards.querySelectorAll('input')) {
      field.checked = !omitted.has(field.dataset.importMember || field.dataset.importExisting);
      for (const select of field.closest('.material-import-card').querySelectorAll('select')) select.disabled = !field.checked;
    }
    const invalid = rows.some(row => row.input.getAttribute('aria-invalid') === 'true');
    function fillTable(data, table, increase) {
      const labels = increase ? ['재료','필요 증가','부족 증가'] : ['재료','필요','부족'];
      const amount = n => n === null ? '—' : (increase && n ? '+' : '') + number(n);
      table.replaceChildren(...labels.map(text => make('strong',text)));
      for (const row of data) table.append(make('span',row.name),make('span',amount(row.qty)),make('span',amount(row.missing)));
      return data.filter(row => row.missing > 0).length;
    }
    // With no saved targets, the increase and party totals are identical.
    one('import-total').hidden = !preview.party.length || !goals.size;
    const shortage = fillTable(preview.party,one('import-party'),false);
    one('import-total-caption').textContent = '선택 파티 ' + preview.party.length + '종 · ' +
      (invalid ? '보유량 확인' : '부족 ' + shortage + '종');
    one('import-preview').hidden = !preview.delta.length;
    const missing = fillTable(preview.delta,one('import-delta'),goals.size > 0);
    one('import-caption').textContent = (goals.size ? '기존 목표에 추가 ' : '선택 파티 ') + preview.delta.length + '종 · ' +
      (invalid ? '보유량 확인' : (goals.size ? '추가 부족 ' : '부족 ') + missing + '종');
    one('import-note').textContent = [
      preview.unknown && '미등록 대상 ' + preview.unknown + '명 제외',
      invalid && '보유량을 확인해 주세요.',
    ].filter(Boolean).join(' · ');
    apply.disabled = !preview.added.size || invalid;
    apply.hidden = kept === preview.members.length;
    apply.textContent = preview.added.size ? '목표에 ' + preview.added.size + '명 추가' : '추가할 대상 선택';
    one('import-cancel').textContent = apply.hidden ? '닫기' : '취소';
  }
  function clearImport() {
    members = [];
    party.hidden = true;
    const url = new URL(location.href);
    url.searchParams.delete('members');
    url.searchParams.delete('member');
    try { history.replaceState(history.state,'',url); } catch { /* Local file */ }
  }
  one('import-members').addEventListener('change',event=>{
    const key = event.target.dataset.importMember || event.target.dataset.importExisting;
    if (!key) return;
    if (event.target.checked) omitted.delete(key);
    else omitted.add(key);
    refreshShortages();
  });
  one('import-cancel').addEventListener('click',()=>{
    clearImport();
    // Keep in-progress inventory edits and any validation notice in place.
    if (!goals.size) renderPlan();
    search.focus();
  });
  apply.addEventListener('click',()=>{
    if (!members.length || apply.disabled) return;
    // Catch another tab's write even if its storage event is still queued.
    try {
      if (stored !== undefined && localStorage.getItem(storageKey) !== stored) {
        restore(read());
        renderPlan();
        one('import-note').textContent = '다른 탭의 변경을 반영했습니다. 추가할 목표를 확인해 주세요.';
        return;
      }
    } catch { /* Nonpersistent sessions still support import. */ }
    const { added } = partyPreview(items,goals,members,stock,omitted,ranges);
    if (!added.size) return;
    for (const [key,range] of added) goals.set(key,range);
    save();
    clearImport();
    renderPlan();
    focusGoal([...added.keys()].at(-1));
  });

  function renderFarms(holdings,period) {
    if (!period) { farming.hidden = true; return; }
    const { tracked, invalid, groups } = weeklyPlan(rows,data.days,holdings,today,period);
    farming.hidden = !tracked;
    if (farming.hidden) return;
    deadline.min = period.min;
    const error = period.invalid || !deadline.validity.valid;
    deadline.setAttribute('aria-invalid',String(error));
    let firstRegular = 0;
    while (period.extra.has(firstRegular)) firstRegular++;
    one('farm-period').textContent = error ? '오늘 이후의 날짜를 선택해 주세요.' : [
      firstRegular && '기원 첫 주 전일 개방 · ' + shortDate(period.start + firstRegular) + ' 04:59까지',
      period.end !== null ? '목표일 다음 날 04:59까지 · 오늘 포함' : '목표일을 정하면 남은 개방일을 셉니다.',
    ].filter(Boolean).join(' / ');
    const available = groups.filter(group => !group.offset).length;
    const lastChance = groups.filter(group => group.count === 1).length;
    const unavailable = groups.filter(group => group.count === 0).length;
    const summary = groups.length ? '오늘 ' + available + '곳' +
      (period.end == null && available < groups.length ? ' · 이후 ' + (groups.length - available) + '곳' : '') : invalid ? '' : '비경 재료 완료';
    one('farm-summary').textContent = [summary, lastChance && '1회 남음 ' + lastChance + '곳',
      unavailable && '기한 내 미개방 ' + unavailable + '곳', invalid && '보유량 확인'].filter(Boolean).join(' · ');
    const list = one('farm-groups');
    list.replaceChildren();
    let previous;
    for (const group of groups) {
      const timed = group.count !== undefined;
      const label = timed ? (group.count ? number(group.count) + '회 남음' : '기한 내 개방 없음') :
        (group.offset === 0 ? '오늘 · ' : group.offset === 1 ? '내일 · ' : '') + dayName(group.day) + '요일';
      if (previous !== label) {
        const heading = make('h3',label);
        if (timed) heading.dataset.farmCount = group.count;
        else heading.dataset.farmDay = group.day;
        list.append(heading);
        previous = label;
      }
      const box = make('div');
      box.dataset.farmDomain = group.domain;
      const names = new Set([...group.targets].map(key => items.get(key).name));
      const title = make('strong',group.domain.replace(': ', ' · '));
      const next = group.offset ? shortDate(period.start + group.offset) : '오늘';
      const last = timed && group.count > 1 ? ' · 마지막 ' + shortDate(period.start + group.last) : '';
      title.append(make('small',timed ? (group.count ? '' : '다음 ') + next + last : group.days.map(dayName).join('·')));
      const deficits = make('div');
      for (const {name,missing} of group.deficits) deficits.append(make('span',name + ' × ' + number(missing)));
      box.append(title, make('small',[...names].join(' · ')),deficits);
      list.append(box);
    }
  }

  function refreshShortages() {
    let missing = 0, invalid = 0;
    const holdings = new Map(stock);
    const period = data.days ? farmPeriod(Date.now(),deadline.value,data.allOpen) : null;
    for (const row of rows) {
      const { box, input, out, qty } = row;
      const have = stockValue(input.value);
      holdings.set(row.name, have);
      if (row.week) {
        const open = period.extra.has(0);
        const days = data.days[row.name].days;
        row.week.classList.toggle('today',open || days.includes(today));
        row.week.textContent = open ? '전일 개방' : days.map(dayName).join('·');
      }
      const need = have === null ? null : Math.max(0, qty - have);
      input.setAttribute('aria-invalid',String(have === null));
      out.textContent = need === null ? '—' : number(need);
      out.classList.toggle('satisfied', need === 0);
      if (have === null) invalid++;
      if (need) missing++;
      box.hidden = short.checked && need === 0 && document.activeElement !== input;
    }
    one('material-labels').hidden = !rows.some(({box})=>!box.hidden);
    one('material-summary').textContent = rows.length
      ? (missing ? '총 '+rows.length+'종 · '+missing+'종 부족' : invalid ? '입력 확인' : '모두 모았습니다') : '선택한 목표의 공통 재료를 합산합니다.';
    one('material-error').textContent = invalid ? '보유량은 0~999,999,999 사이의 정수로 입력해 주세요.' : '';
    renderImport(holdings);
    renderFarms(holdings,period);
  }
  function renderResults() {
    result.replaceChildren();
    rows = totals(items,goals).map(({name, qty, targets})=>{
      const box = make('div',null,'material-grid material-line');
      const info = make('details');
      const summary = make('summary',name);
      if (targets.size > 1) summary.append(make('small','공통 '+targets.size));
      info.append(summary);
      const schedule = data.days?.[name];
      if (schedule) {
        const label = make('span',schedule.days.map(dayName).join('·'),'material-week');
        if (schedule.days.includes(today)) label.classList.add('today');
        summary.append(label);
        if (schedule.domain) info.append(make('p',schedule.domain));
      }
      for (const [key,count] of targets) {
        const item = items.get(key), line = make('p');
        line.append(face(item,22),make('span',title(item)+' × '+number(count)));
        info.append(line);
      }
      const input = make('input');
      input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'off';
      input.maxLength = 13; input.placeholder = '0';
      input.setAttribute('aria-label',name+' 보유량');
      input.setAttribute('aria-describedby','material-error');
      input.dataset.materialStock = name;
      input.value = stock.get(name) || '';
      const out = make('output');
      out.dataset.materialNeed = name;
      out.setAttribute('aria-label',name+' 부족 수량');
      input.addEventListener('input',()=>{
        const n = stockValue(input.value);
        if (n !== null) {
          if (n) stock.set(name,n); else stock.delete(name);
          save();
        }
        refreshShortages();
      });
      input.addEventListener('blur',()=> {
        if (short.checked) setTimeout(refreshShortages,0);
      });
      box.append(info,make('span',number(qty)),input,out);
      result.append(box);
      return {box, input, out, name, qty, targets, week:summary.querySelector('.material-week')};
    });
    refreshShortages();
  }
  function switchGame(id, writeURL=false) {
    game = Object.hasOwn(games,id) ? id : Object.keys(games)[0];
    window.ArchiveToolGame?.(game);
    data = games[game]; items = recipes(data); uses = materialUsers(data);
    type = 'character'; day = ''; search.value = ''; short.checked = false;
    storageKey = 'fluffy-materials-v1:'+game;
    one('material-status').textContent = '';
    restore(read());
    const url = new URL(location.href);
    if (writeURL) {
      url.searchParams.set('game',game);
      url.searchParams.delete('material');
      url.searchParams.delete('member');
      url.searchParams.delete('members');
      try { history.replaceState(history.state,'',url); } catch {}
    }
    const validGame = !url.searchParams.has('game') || url.searchParams.get('game') === game;
    members = validGame ? (url.searchParams.get('members') || '').split(',').map(id=>id.trim()).filter(Boolean) : [];
    omitted.clear(); ranges.clear();
    delete one('import-members').dataset.members;
    one('import-total').open = false;
    one('import-preview').open = farming.open = false;
    const member = url.searchParams.get('member');
    // An individual link narrows the list. A team link previews the delta.
    directKey = validGame && !members.length && Object.hasOwn(data.people,member) ? 'c:' + member : '';
    if (directKey) search.value = data.people[member].name;
    const material = url.searchParams.get('material');
    if (!directKey && validGame && uses.has(material)) search.value = material;
    refreshTabs(); renderOptions(); renderPlan();
  }
  all('material-game').forEach(button=>button.addEventListener('click',()=>{
    if (game !== button.dataset.materialGame) switchGame(button.dataset.materialGame,true);
  }));
  all('mat-type').forEach(button=>button.addEventListener('click',()=>{
    type = button.dataset.matType; day = ''; search.value = ''; directKey = '';
    refreshTabs(); renderOptions(); syncIngredient();
    if (!goals.size) renderPlan();
  }));
  all('weekday').forEach(button=>button.addEventListener('click',()=>{
    day = button.dataset.weekday;
    tabState('weekday',day);
    renderOptions();
  }));
  search.addEventListener('input',()=>{
    directKey = '';
    renderOptions();
    syncIngredient();
  });
  short.addEventListener('change',refreshShortages);
  deadline.addEventListener('input',refreshShortages);
  const load = ()=>switchGame(new URLSearchParams(location.search).get('game'));
  load();
  window.addEventListener('popstate',load);
  window.addEventListener('storage',e=>{
    if (e.key !== storageKey && e.key !== null) return;
    restore(read()); renderPlan();
  });
  let nextReset;
  function updateDay() {
    clearTimeout(nextReset);
    if (farmStart(Date.now()) !== serverDate) { refreshTabs(); refreshShortages(); }
    nextReset = setTimeout(updateDay, 86400000 - ((Date.now() + 4 * 3600000) % 86400000));
  }
  window.addEventListener('pageshow',e=>{
    if (e.persisted) { restore(read()); renderPlan(); }
    updateDay();
  });
  window.addEventListener('focus',updateDay);
  document.addEventListener('visibilitychange',updateDay);
  updateDay();
})();
