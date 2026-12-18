(function () {
  'use strict';
  const skills = ['일반 공격','원소전투 스킬','원소폭발'];
  const number = n => n.toLocaleString('ko-KR');
  const sum = (a,b) => a + b;
  const dayName = n => '일월화수목금토'[n];
  // Asia's daily reset is 05:00 KST, including on Sundays.
  const farmDay = now => new Date(now + 4 * 3600000).getUTCDay();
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
      items.set('c:' + id, { id, family, type: 'character', ...person, cost, caps: data.caps });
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

  // A party is an additive preview, not a replacement for an existing plan.
  // Only the level-sharing groups declared by this game's material table
  // share a goal. Elemental talents and independent variants stay separate.
  function partyPreview(items, goals, ids, stock, omitted = new Set()) {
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
        const range = goals.get(key) || [0, item.caps.length - 1];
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
    return { members:[...families.values()], added, unknown, delta };
  }

  function weeklyPlan(rows, days, stock, today) {
    const groups = new Map();
    let tracked = 0, invalid = 0;
    for (const {name,qty,targets} of rows) {
      const schedule = days?.[name];
      if (!schedule?.domain || !schedule.days?.length) continue;
      tracked++;
      const held = stock.has(name) ? stock.get(name) : 0;
      if (held === null) { invalid++; continue; }
      if (held >= qty) continue;
      const offset = Math.min(...schedule.days.map(day => (day - today + 7) % 7));
      const key = offset + '/' + schedule.domain;
      if (!groups.has(key)) groups.set(key, {
        ...schedule, offset, day:(today + offset) % 7, targets:new Set(), deficits:[],
      });
      const group = groups.get(key);
      group.deficits.push({ name, missing:qty - held });
      for (const target of targets.keys()) group.targets.add(target);
    }
    return { tracked, invalid, groups:[...groups.values()].sort((a,b) =>
      a.offset - b.offset || a.domain.localeCompare(b.domain,'ko')) };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { farmDay, stockValue, recipes, validGoals, totals, partyPreview, weeklyPlan };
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
  let game, data, items, goals, stock, storageKey, type, day, today, rows;
  let directKey, members = [], stored;
  const omitted = new Set();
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
    img.src = item.portrait;
    img.width = img.height = size;
    img.loading = 'lazy';
    return img;
  }
  const title = item => item.name + (item.skill ? ' · ' + item.skill : '');
  const current = () => farmDay(Date.now());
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
    today = current();
    for (const b of all('weekday')) if (b.dataset.weekday) {
      const active = +b.dataset.weekday === today;
      b.classList.toggle('today',active);
      b.setAttribute('aria-label',dayName(+b.dataset.weekday)+'요일'+(active?' · 오늘':''));
      b.textContent = dayName(+b.dataset.weekday) + (active ? '·오늘' : '');
    }
    tabState('material-game',game);
    tabState('mat-type',type);
    tabState('weekday',day);
    one('material-note').textContent = scheduled ? '요일은 대상 검색에만 적용 · 아시아 05시 초기화' :
      (data.shared ? '공유 레벨은 한 번만 계산 · ' : '') + '레벨 상한 돌파 기준 · 경험치 제외';
    search.placeholder = type === 'weapon' ? '무기 이름 · 초성' : '캐릭터 이름 · 초성';
  }
  function filteredByDay(item) {
    return day !== '' && type !== 'character' && !item.cost.some(([name]) => data.days[name]?.days.includes(+day));
  }
  function renderOptions() {
    const term = normalizeName(search.value);
    options.replaceChildren();
    for (const [key,item] of items) {
      if (directKey && key !== directKey) continue;
      if (item.type !== type || type === 'talent' && !key.startsWith('t0:')) continue;
      if (!directKey && (filteredByDay(item) || !matchesQueryText(normalizeName([item.name,...(item.aliases||[])].join(' ')),term))) continue;
      const button = make('button');
      button.dataset.materialPick = key;
      button.append(face(item,38),make('span',item.name));
      if (directKey) button.append(make('strong',null,'material-direct'));
      options.append(button);
    }
    one('material-no-match').hidden = !!options.childElementCount;
    options.hidden = !options.childElementCount;
    options.classList.toggle('direct',Boolean(directKey));
    reflectGoals();
  }
  function sharedGoal(key) {
    const item = items.get(key);
    return item?.family && [...goals.keys()].find(id => items.get(id).family === item.family);
  }
  function reflectGoals() {
    one('material-goal-title').hidden = !goals.size && Boolean(directKey || members.length);
    for (const button of all('material-pick')) {
      const key = button.dataset.materialPick;
      const item = items.get(key);
      if (key === directKey) {
        const existing = sharedGoal(key);
        const label = !existing ? '목표에 추가' : key === existing ? '목표 수정' : '공유 목표 수정';
        button.classList.toggle('has-goal',Boolean(existing));
        button.setAttribute('aria-label', item.name + ' · ' + label);
        button.querySelector('strong').textContent = label;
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
    const linked = key === directKey && sharedGoal(key);
    if (linked) return focusGoal(linked);
    if (item.type === 'talent') {
      const keys = skills.map((_,i)=>'t'+i+':'+item.id);
      const next = keys.find(k=>!goals.has(k));
      if (!next) return focusGoal(keys[0]);
      key = next;
    }
    if (goals.has(key)) return focusGoal(key);
    let range = [0,item.caps.length-1];
    if (item.family) for (const [k,old] of goals) {
      if (items.get(k).family === item.family) {
        goals.delete(k);
        range = old;
      }
    }
    goals.set(key,range);
    save();
    renderPlan();
    focusGoal(key);
  }
  options.addEventListener('click',e=>{
    const button = e.target.closest('[data-material-pick]');
    if (button) choose(button.dataset.materialPick);
  });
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
      const levels = make('div',null,'material-range');
      levels.append(make('span',item.skill ? '특성 Lv.' : '레벨 상한'));
      for (const i of [0,1]) {
        if (i) levels.append(make('span','→'));
        const field = make('select');
        field.dataset.cap = i ? 'to' : 'from';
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
          save(); renderResults();
        });
        levels.append(field);
      }
      row.append(levels);
      list.append(row);
    }
    renderResults();
  }
  function renderImport(holdings) {
    party.hidden = !members.length;
    if (party.hidden) return;
    const preview = partyPreview(items,goals,members,holdings,omitted);
    const kept = preview.members.filter(row => row.existing).length;
    one('import-summary').textContent = '추가 ' + preview.added.size + '명' + (kept ? ' · 기존 유지 ' + kept + '명' : '');
    const cards = one('import-members');
    const signature = JSON.stringify([game, preview.members.map(row =>
      [row.key, row.range, row.existing, row.forms.map(form => form.id)])]);
    // Stock changes and checkbox toggles do not invalidate the controls.
    if (cards.dataset.members !== signature) cards.replaceChildren(...preview.members.map(({key,range,existing,forms}) => {
      const item = items.get(key);
      const label = make(existing ? 'button' : 'label');
      if (existing) label.addEventListener('click',()=>focusGoal(key));
      else {
        const input = make('input');
        input.type = 'checkbox';
        input.dataset.importMember = key;
        label.append(input);
      }
      const info = make('span');
      const shared = forms.some(form => form.id !== item.id);
      const names = [...new Set([item.name,...forms.map(form => form.name)])];
      const hints = [existing && '기존', shared && '레벨 공유', range.map(i => item.caps[i]).join(' → ')];
      info.append(make('strong',names.join(' · ')),make('small',hints.filter(Boolean).join(' · ')));
      label.append(face(item,32),info);
      return label;
    }));
    cards.dataset.members = signature;
    for (const field of all('import-member')) field.checked = preview.added.has(field.dataset.importMember);
    one('import-preview').hidden = !preview.delta.length;
    const missing = preview.delta.filter(row => row.missing > 0).length;
    const invalid = rows.some(row => row.input.getAttribute('aria-invalid') === 'true');
    one('import-caption').textContent = '늘어나는 재료 ' + preview.delta.length + '종 · ' +
      (invalid ? '보유량 확인' : '추가 부족 ' + missing + '종');
    const table = one('import-delta');
    table.replaceChildren(...['재료','필요 증가','부족 증가'].map(text => make('strong',text)));
    for (const row of preview.delta) {
      table.append(make('span',row.name),make('span','+' + number(row.qty)),
        make('span',row.missing === null ? '—' : row.missing ? '+' + number(row.missing) : '0'));
    }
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
    const key = event.target.dataset.importMember;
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
    const { added } = partyPreview(items,goals,members,stock,omitted);
    if (!added.size) return;
    for (const [key,range] of added) goals.set(key,range);
    save();
    clearImport();
    renderPlan();
    focusGoal([...added.keys()].at(-1));
  });

  function renderFarms(holdings) {
    if (!data.days) { farming.hidden = true; return; }
    const { tracked, invalid, groups } = weeklyPlan(rows,data.days,holdings,today);
    farming.hidden = !tracked;
    if (farming.hidden) return;
    const available = groups.filter(group => !group.offset).length;
    const summary = groups.length ? '오늘 ' + available + '곳' +
      (available < groups.length ? ' · 이후 ' + (groups.length - available) + '곳' : '') : invalid ? '' : '비경 재료 완료';
    one('farm-summary').textContent = [summary, invalid && '보유량 확인'].filter(Boolean).join(' · ');
    const list = one('farm-groups');
    list.replaceChildren();
    let previous;
    for (const group of groups) {
      if (previous !== group.day) {
        const dayLabel = group.offset === 0 ? '오늘 · ' : group.offset === 1 ? '내일 · ' : '';
        const dayHeading = make('h3',dayLabel + dayName(group.day) + '요일');
        dayHeading.dataset.farmDay = group.day;
        list.append(dayHeading);
        previous = group.day;
      }
      const box = make('div');
      box.dataset.farmDomain = group.domain;
      const names = new Set([...group.targets].map(key => items.get(key).name));
      const title = make('strong',group.domain.replace(': ', ' · '));
      title.append(make('small',group.days.map(dayName).join('·')));
      const deficits = make('div');
      for (const {name,missing} of group.deficits) deficits.append(make('span',name + ' × ' + number(missing)));
      box.append(title, make('small',[...names].join(' · ')),deficits);
      list.append(box);
    }
  }

  function refreshShortages() {
    let missing = 0, invalid = 0;
    const holdings = new Map(stock);
    for (const row of rows) {
      const { box, input, out, qty } = row;
      const have = stockValue(input.value);
      holdings.set(row.name, have);
      row.week?.classList.toggle('today',data.days[row.name].days.includes(today));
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
    renderFarms(holdings);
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
    data = games[game]; items = recipes(data);
    type = 'character'; day = ''; search.value = ''; short.checked = false;
    storageKey = 'fluffy-materials-v1:'+game;
    one('material-status').textContent = '';
    restore(read());
    const url = new URL(location.href);
    if (writeURL) {
      url.searchParams.set('game',game);
      url.searchParams.delete('member');
      url.searchParams.delete('members');
      try { history.replaceState(history.state,'',url); } catch {}
    }
    const validGame = !url.searchParams.has('game') || url.searchParams.get('game') === game;
    members = validGame ? (url.searchParams.get('members') || '').split(',').map(id=>id.trim()).filter(Boolean) : [];
    omitted.clear();
    one('import-preview').open = farming.open = false;
    const member = url.searchParams.get('member');
    // An individual link narrows the list. A team link previews the delta.
    directKey = validGame && !members.length && Object.hasOwn(data.people,member) ? 'c:' + member : '';
    if (directKey) search.value = data.people[member].name;
    refreshTabs(); renderOptions(); renderPlan();
  }
  all('material-game').forEach(button=>button.addEventListener('click',()=>{
    if (game !== button.dataset.materialGame) switchGame(button.dataset.materialGame,true);
  }));
  all('mat-type').forEach(button=>button.addEventListener('click',()=>{
    type = button.dataset.matType; day = ''; search.value = ''; directKey = '';
    refreshTabs(); renderOptions();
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
  });
  short.addEventListener('change',refreshShortages);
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
    if (current() !== today) { refreshTabs(); refreshShortages(); }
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
