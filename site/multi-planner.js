(function () {
  'use strict';

  function deployment(game, id) {
    if (game === 'hsr') {
      if (/^80\d{2}$/.test(id)) return 'trailblazer';
      if (id === '1001' || id === '1224') return 'march-7th';
    }
    if (game === 'genshin' && id.startsWith('traveler-')) return 'traveler';
    if (game === 'wuwa' && id.startsWith('rover-')) return 'rover';
    return id;
  }

  function timeLeft(values) {
    if (values.length !== 3 || values.some(v => !/^\d{1,5}$/.test(String(v)))) return null;
    const [limit, reserve, first] = values.map(Number);
    return !limit || reserve > limit || first > limit ? null : limit - reserve - first;
  }

  // Minimize missing units first, then prefer encounter examples, then guide order.
  // Each candidate is an entire lineup. Never mix seats from different guides.
  function solve(game, pools, owns, costs = pools.map(() => 10)) {
    const options = pools.map((rows, i) => rows.map((team, order) => {
      const keys = team.members.map(id => deployment(game,id));
      const missing = owns ? team.members.filter(id => !owns.has(id)) : [];
      const price = costs[i];
      return { team, keys, price, missing, order };
    }).filter(row => new Set(row.keys).size === row.keys.length)
      .sort((a,b) => a.missing.length - b.missing.length || Number(!a.team.encounter) - Number(!b.team.encounter) || a.order-b.order));
    if (options.some(rows => !rows.length)) return null;
    const order = options.map((_,i) => i).sort((a,b) => options[a].length-options[b].length);
    const spent = new Map(), active = [];
    let best, score = Infinity;
    const width = 1 + options.reduce((total, rows) => total + Math.max(...rows.map(r => r.order)), 0);
    const price = pick => (pick.missing.length * (options.length+1) + Number(!pick.team.encounter))*width + pick.order;
    const minimum = order.map((_,i) => order.slice(i+1).reduce((total,k) => total + price(options[k][0]),0));
    function choose(at, total) {
      if (at === order.length) {
        best = active.slice();
        score = total;
        return;
      }
      const i = order[at];
      for (const pick of options[i]) {
        const next = total + price(pick);
        if (next + minimum[at] >= score) break;
        if (pick.keys.some(key => (spent.get(key) || 0) + pick.price > 10)) continue;
        for (const key of pick.keys) spent.set(key, (spent.get(key) || 0) + pick.price);
        active[i] = pick;
        choose(at+1, next);
        for (const key of pick.keys) spent.set(key, spent.get(key) - pick.price);
      }
    }
    choose(0,0);
    return best || null;
  }

  function narrowTeams(teams, query, owned, people, { normalizeName, matchesQueryText }) {
    const words = query.trim().split(/\s+/).filter(Boolean).map(word => normalizeName(word));
    return teams.filter(({members}) => (!owned || members.every(id => owned.has(id))) &&
      words.every(word => members.some(id => matchesQueryText(
        normalizeName([people[id].name, ...(people[id].aliases || [])].join('|')), word))));
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { solve, deployment, timeLeft, narrowTeams };
    return;
  }
  const raw = document.querySelector('[data-plan-index]');
  if (!raw) return;
  const { game, teams, people, sources, prefix } = JSON.parse(raw.textContent);
  const getEl = (tag,text,cls) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const boxes = [...document.querySelectorAll('[data-multi-planner]')];
  const owner = window.ArchivePartyCollection.watch(game, () => {
    for (const box of boxes) if (box.open) box.refreshPlan();
  });

  for (const box of boxes) {
    const mode = box.dataset.multiPlanner;
    const grid = box.querySelector('[data-mp-grid]');
    const own = box.querySelector('[data-mp-own]');
    const notice = box.querySelector('[data-mp-status]');
    const apply = box.querySelector('[data-mp-apply]');
    const timer = box.querySelector('.mp-timer');
    const starward = box.querySelector('[data-mp-starward]');
    const storage = box.querySelector('[data-mp-storage]');
    const materials = box.querySelector('[data-mp-materials]');
    const filters = [];
    const pins = [], floors = [[1,2,3,4],[1,2,3,4],[5,5],[5,5]];
    let cycle, selection, planKey, tabSaved = true;
    if (timer) timer.addEventListener('input', () => {
      const secs = timeLeft([...timer.querySelectorAll('input')].map(i => i.value));
      timer.querySelector('output').textContent = secs === null ? '제한·목표·전반 시간을 확인하세요.' :
        secs < 0 ? '목표보다 ' + (-secs) + '초 초과' : '후반에 쓸 수 있는 시간 ' + secs + '초';
    });
    const hasOwners = () => Object.keys(people).some(id => owner.has(id));
    function save() {
      try {
        sessionStorage.setItem(planKey, JSON.stringify({ pins, owned:own.checked, floors }));
        tabSaved = true;
      } catch { tabSaved = false; }
    }
    function draw(event) {
      if (!box.open && event?.type !== 'plan-preview') return;
      const now = Date.now();
      const active = sources[mode]?.find(c => c.start <= now && now < c.end);
      const size = mode === 'manual' ? +document.querySelector('[data-team-halves]').dataset.teamHalves : starward?.checked ? 3 : +box.dataset.size;
      const key = ['fluffy-plan-v1',game,mode,size,active?.id || 'guide'].join(':');
      if (key !== planKey) {
        planKey = key;
        cycle = active;
        let saved;
        try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { tabSaved = false; }
        pins.length = 0;
        filters.length = 0;
        own.checked = saved?.owned !== false;
        for (let i=0;i<size;i++) {
          pins[i] = typeof saved?.pins?.[i] === 'string' ? saved.pins[i] : '';
          if (mode === 'toa') floors[i] = floors[i].map((_,j) =>
            saved?.floors?.[i]?.[j] === 0 ? 0 : i<2 ? j+1 : 5);
        }
      }
      const selected = own.checked && hasOwners() ? owner : null;
      const panels = Array.from({length:size}, (_,i) => {
        const room = cycle?.rooms[i];
        const exact = room?.members.length ? room.members.join(',') : '';
        const candidates = teams.filter(t => t.members.join(',') !== exact);
        if (exact) {
          const authored = teams.find(t => t.members.join(',') === exact);
          candidates.unshift({ ...authored, name:room.boss + ' · 회차 예시', members:room.members, encounter:true });
        }
        const title = (exact && room.label) || (mode==='toa' ? ['잔향의 탑','울림의 탑','심연 1~2층','심연 3~4층'][i] :
          mode==='manual' && size === 2 ? ['전반','후반'][i] : (i+1)+'파티');
        const locked = candidates.find(t => t.members.join(',') === pins[i]);
        if (!locked) pins[i] = '';
        return { candidates, locked, title, room };
      });
      const costs = mode==='toa' ? floors.map(list=>list.reduce((n,v)=>n+v,0)) : panels.map(()=>10);
      const activeRows = panels.map((panel,i)=>i).filter(i=>costs[i]);
      const result = solve(game, activeRows.map(i=>panels[i].locked ? [panels[i].locked] : panels[i].candidates),
        selected,activeRows.map(i=>costs[i]));
      selection = result?.map(row => row.team);
      const missing = new Set(result?.flatMap(row => row.missing));
      const used = new Map();
      if (mode === 'toa' && result) for (const row of result) {
        for (const key of row.keys) used.set(key, (used.get(key) || 0) + row.price);
      }
      const message = !activeRows.length ? '도전할 층을 선택하세요.' : !result ?
        (mode === 'toa' ? '피로도 한도 초과 · 고정이나 층을 변경하세요.' : '출전 중복 · 고정한 파티를 변경하세요.')
        : !selected ? (own.checked ? '보유 목록 미선택 · 등록 편성 기준' : '등록 편성 기준') :
          missing.size ? '미보유 ' + missing.size + '명 · 보유 인원이 많은 조합' : '보유 캐릭터로 편성 가능';
      const general = mode !== 'manual' && !panels.some(panel => panel.room?.members.length);
      notice.textContent = [cycle?.estimated && '예상 회차', general && '일반 공략',message].filter(Boolean).join(' · ');
      storage.textContent = '고정 · ' + (tabSaved ? '이 탭' : '이 화면에서만 유지') +
        ' / 보유 · ' + (owner.saved ? '이 기기' : '이 화면에서만 유지');
      box.currentPicks = { mode, cycleId: cycle?.id || 'guide', picks: selection || [], people,
        flags: { manual: pins.some(Boolean), estimated: !!cycle?.estimated } };
      box.dispatchEvent(new CustomEvent('plan-drawn', { bubbles:true, detail:box.currentPicks }));
      if (!box.open) return;
      if (apply) apply.disabled = !result;
      const focused = document.activeElement?.dataset.mpFocus;
      grid.replaceChildren(...panels.map(({title,room,candidates,locked},i) => {
        const picked = result?.[activeRows.indexOf(i)]?.team || locked;
        const card = getEl('section',null,'mp-card');
        const heading = getEl('div',null,'mp-heading');
        const lock = getEl('button',locked ? '고정 해제' : '고정');
        lock.type='button'; lock.disabled=!picked || !costs[i];
        lock.setAttribute('aria-label', title + ' ' + lock.textContent);
        lock.setAttribute('aria-pressed',String(!!locked)); lock.dataset.mpFocus=mode+'-lock-'+i;
        lock.onclick = () => { pins[i] = locked ? '' : picked.members.join(','); save(); draw(); };
        heading.append(getEl('strong',title),lock);
        card.append(heading);
        if (room?.boss && room.members.length) card.append(getEl('small',room.boss));
        if(mode==='toa') {
          const labels=getEl('div',null,'mp-floor');
          floors[i].forEach((cost,j) => {
            const label=getEl('label'),check=getEl('input');
            check.type='checkbox'; check.checked=cost>0; check.dataset.mpFocus=mode+'-floor-'+i+'-'+j;
            const floor = j+1+(i===3 ? 2 : 0);
            check.onchange=()=>{ floors[i][j] = check.checked ? (i<2 ? j+1 : 5) : 0; save(); draw(); };
            label.append(check, floor+'층'); labels.append(label);
          });
          card.append(labels,getEl('small','피로도 '+costs[i]+' / 10'));
          if(room?.tip) card.append(getEl('small',room.tip));
        }
        const select=getEl('select');
        select.dataset.mpFocus=mode+'-team-'+i;select.disabled=!costs[i];
        select.setAttribute('aria-label',title+' 직접 선택');
        const filtersRow = getEl('div',null,'mp-filter');
        const filter = filters[i] ||= { text:'', owned:false };
        const search = getEl('input'), label = getEl('label'), only = getEl('input');
        search.type='search'; search.maxLength=80; search.placeholder='멤버·초성 검색'; search.value=filter.text;
        search.dataset.mpFocus=mode+'-query-'+i; search.setAttribute('aria-label',title+' 멤버·초성 검색');
        only.type='checkbox'; only.checked=filter.owned; only.dataset.mpFocus=mode+'-owned-'+i;
        only.setAttribute('aria-label',title+' 보유 가능만');
        search.disabled=only.disabled=!costs[i];
        label.append(only,'보유 가능만');
        filtersRow.append(search,label);
        const count = getEl('small');
        count.setAttribute('role','status');
        function showCandidates() {
          filter.text=search.value;
          filter.owned=only.checked;
          const rows=narrowTeams(candidates,filter.text,filter.owned ? owner : null,people,window.ArchivePartyCollection);
          const outside=locked && !rows.includes(locked);
          const options=[new Option('자동 배정','')];
          for(const team of outside ? [locked,...rows] : rows) {
            const names=team.members.map(id=>people[id].name).join(' · ');
            const tag=outside && team===locked ? '고정 · ' : team.encounter ? '회차 · ' : '';
            options.push(new Option(tag+names,team.members.join(',')));
          }
          select.replaceChildren(...options);
          select.value=pins[i] || '';
          count.hidden=!filter.text && !filter.owned;
          count.textContent=(rows.length ? rows.length+'편성' : '일치하는 편성 없음')+(outside ? ' · 고정 유지' : '');
        }
        search.oninput=only.onchange=showCandidates;
        showCandidates();
        select.onchange=()=>{pins[i]=select.value;save();draw();};
        card.append(filtersRow,select,count);
        if (!costs[i] || !picked) return card;
        const faces=getEl('div',null,'mp-faces');
        for (const id of picked.members) {
          const person=people[id], face=getEl('span'), img=getEl('img');
          img.src=person.img;img.width=img.height=42;img.alt='';
          const name=getEl(person.href ? 'a' : 'span',person.name);
          if (person.href) name.href=person.href;
          face.append(img,name);
          if (selected && !owner.has(id)) face.append(getEl('small','미보유'));
          if (used.size) face.append(getEl('small','잔여 '+(10-used.get(deployment(game,id)))));
          faces.append(face);
        }
        const info=getEl(picked.href ? 'a':'small',(picked.encounter?'회차 예시':'일반 공략')+(picked.href?' →':''));
        if (picked.href) info.href=picked.href;
        card.append(faces, info);
        return card;
      }));
      window.ArchivePartyCollection.materialPicker(materials,game,selection?.flatMap(team=>team.members) || [],id=>people[id],prefix);
      if (focused && focused.startsWith(mode + '-')) [...grid.querySelectorAll('[data-mp-focus]')].find(b=>b.dataset.mpFocus===focused)?.focus({preventScroll:true});
    }
    box.refreshPlan = draw;
    starward?.addEventListener('change',draw);
    own.addEventListener('change',()=>{save();draw()});
    box.querySelector('[data-mp-reset]').onclick=()=>{pins.fill('');save();draw()};
    box.addEventListener('toggle',draw);
    box.addEventListener('plan-update',draw);
    box.addEventListener('plan-preview',draw);
    if (apply) apply.onclick = () => {
      if (!selection) return;
      box.dispatchEvent(new CustomEvent('apply-teams',{detail:selection}));
    };
    box.hidden=false;
    draw();
  }
})();
