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
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { farmDay, stockValue, recipes, validGoals, totals };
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
  let game, data, items, goals, stock, storageKey, type, day, today, rows;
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
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return saved?.version === 1 ? saved : {};
    } catch { return {}; }
  }
  function restore(saved) {
    goals = validGoals(items, saved.goals);
    stock = new Map(Object.entries(saved.stock || {}).filter(([,n]) => Number.isInteger(n) && stockValue(n) === n));
  }
  function save() {
    const state = { version:1, goals:Object.fromEntries(goals), stock:Object.fromEntries(stock) };
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      one('material-status').textContent = '기기에 저장됨';
    } catch { one('material-status').textContent = '이 화면에서만 유지'; }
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
      if (item.type !== type || type === 'talent' && !key.startsWith('t0:')) continue;
      if (filteredByDay(item) || !matchesQueryText(normalizeName([item.name,...(item.aliases||[])].join(' ')),term)) continue;
      const button = make('button');
      button.dataset.materialPick = key;
      button.append(face(item,38),make('span',item.name));
      options.append(button);
    }
    one('material-no-match').hidden = !!options.childElementCount;
    options.hidden = !options.childElementCount;
    reflectGoals();
  }
  function reflectGoals() {
    for (const button of all('material-pick')) {
      const key = button.dataset.materialPick;
      const item = items.get(key);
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
    if (!goals.size) list.append(make('p',type === 'weapon' ? '무기를 선택해 주세요.' : '캐릭터를 선택해 주세요.','material-note'));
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
  function refreshShortages() {
    let missing = 0, invalid = 0;
    for (const row of rows) {
      const { box, input, out, qty } = row;
      const have = stockValue(input.value);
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
      return {box, input, out, qty};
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
    if (writeURL) {
      const url = new URL(location.href);
      url.searchParams.set('game',game);
      url.searchParams.delete('member');
      try { history.replaceState(history.state,'',url); } catch {}
    }
    const member = new URLSearchParams(location.search).get('member');
    // A shared link narrows the list. Only an explicit press adds a goal.
    if (Object.hasOwn(data.people,member)) search.value = data.people[member].name;
    refreshTabs(); renderOptions(); renderPlan();
  }
  all('material-game').forEach(button=>button.addEventListener('click',()=>switchGame(button.dataset.materialGame,true)));
  all('mat-type').forEach(button=>button.addEventListener('click',()=>{
    type = button.dataset.matType; day = ''; search.value = '';
    refreshTabs(); renderOptions();
    if (!goals.size) renderPlan();
  }));
  all('weekday').forEach(button=>button.addEventListener('click',()=>{
    day = button.dataset.weekday;
    tabState('weekday',day);
    renderOptions();
  }));
  search.addEventListener('input',renderOptions);
  short.addEventListener('change',refreshShortages);
  const load = ()=>switchGame(new URLSearchParams(location.search).get('game'));
  load();
  window.addEventListener('popstate',load);
  window.addEventListener('storage',e=>{
    if (e.key !== storageKey && e.key !== null) return;
    restore(read()); renderPlan();
  });
  function updateDay() {
    if (current() !== today) { refreshTabs(); renderResults(); }
  }
  window.addEventListener('pageshow',e=>{
    if (e.persisted) { restore(read()); renderPlan(); }
    updateDay();
  });
  window.addEventListener('focus',updateDay);
  document.addEventListener('visibilitychange',updateDay);
  setInterval(updateDay,60000);
})();
