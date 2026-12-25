(function () {
  'use strict';

  function deployment(game, id) {
    if (game === 'hsr') {
      if (/^80\d{2}$/.test(id)) return 'trailblazer';
      if (id === '1001' || id === '1224') return 'march-7th';
    }
    if (game === 'genshin' && id.startsWith('traveler-')) return 'traveler';
    if (game === 'wuwa' && id.startsWith('rover-')) return 'rover';
    if (game === 'silverpalace' && id.startsWith('detective-')) return 'detective';
    return id;
  }

  function chooseCycle(cycles, now, id) {
    if (!cycles) return;
    return cycles.find(c=>c.id===id) || cycles.find(c=>c.start<=now && now<c.end);
  }

  // A room can only test the elements on a roster, not the player's rotation.
  function elementalCheck(room, members, people) {
    if (room?.check!=='swirl') return '';
    const elements=new Set(members.map(id=>people[id]?.element));
    return elements.has('anemo') && (elements.has('pyro') || elements.has('electro')) ?
      '12-2 원소 일치 · 불·번개 중 하나를 확산' : '12-2 불·번개 확산용 바람 + 불 또는 번개 필요';
  }

  function canReuse(difficulty) {
    return ['easy','trained','hard'].includes(difficulty);
  }

  function timeLeft(values) {
    if (values.length !== 3 || values.some(v => !/^\d{1,5}$/.test(String(v)))) return null;
    const [limit, reserve, first] = values.map(Number);
    return !limit || reserve > limit || first > limit ? null : limit - reserve - first;
  }

  // A clear is worth one seal. Only count the other two when both actual
  // thresholds have been supplied. Some cycles require strictly more time left.
  function orbitResult({limit, target, front, back='', other=''}, split=false, strict=false) {
    const seconds = timeLeft([limit, target, front]);
    if (seconds === null || [back,other].some(v => v!=='' && (!/^\d{1,5}$/.test(String(v)) || +v > +limit))) return null;
    if (other!=='' && +other === +target) return null;
    const complete = split || back !== '';
    const remaining = +limit - +front - (split ? 0 : +back);
    const offset = strict ? 1 : 0;
    const margin = remaining - +target - offset;
    const secondary = other === '' ? null : remaining - +other - offset;
    const seals = !complete || secondary === null ? null :
      remaining < 0 ? 0 : 1 + Number(margin >= 0) + Number(secondary >= 0);
    return { seconds:seconds-offset, complete, remaining, margin, secondary, seals };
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

  // Reserve only deliberate locks. An automatic proposal can move when a
  // different room is pinned. For the tower, a disabled floor costs nothing.
  function remainingUnits(game, locked, costs, index) {
    const spent = new Map();
    locked.forEach((row, i) => {
      if (!row || i === index || !costs[i]) return;
      for (const id of row.members) {
        const key = deployment(game,id);
        spent.set(key,(spent.get(key) || 0) + costs[i]);
      }
    });
    return id => Math.max(0,10 - (spent.get(deployment(game,id)) || 0));
  }

  function propose(game, panels, costs, owner, prefer, only, people, search) {
    const activeRows = panels.map((_,i) => i).filter(i => costs[i]);
    const locks = panels.map(panel => panel.locked);
    const options = panels.map(({ candidates, filter },i) => {
      const left = remainingUnits(game,locks,costs,i);
      const matching = narrowTeams(candidates,filter.text,null,people,search);
      const available = team => team.members.every(id => left(id) >= costs[i]);
      const pool = matching.filter(available);
      const strict = only || filter.owned;
      const visible = matching.filter(t => !strict || t.members.every(id=>owner.has(id)));
      // A manual duplicate is a conflict to resolve, never an automatic pick.
      // In ToA the list is explicitly a remaining-fatigue search.
      return { left, pool, strict, rows:visible.filter(available),
        unavailable:game==='wuwa' ? [] : visible.filter(t=>!available(t)) };
    });
    const pools = activeRows.map(i => locks[i]
      ? options[i].strict && locks[i].members.some(id => !owner.has(id)) ? [] : [locks[i]]
      : options[i].rows);
    const prices = activeRows.map(i => costs[i]);
    const result = activeRows.length ? solve(game,pools,prefer || only ? owner : null,prices) : null;
    // Never apply a hypothetical unowned party. A second pass supplies names
    // for the warning only, and keeps the same order, filters and locks.
    const closest = !result && activeRows.some(i => options[i].strict) ?
      solve(game,activeRows.map(i => locks[i] ? [locks[i]] : options[i].pool),owner,prices) : null;
    const missingRows = (closest || []).flatMap(({ missing }, i) =>
      options[activeRows[i]].strict && missing.length ? [{ index:activeRows[i], missing }] : []);
    return { activeRows, result, options, missingRows };
  }

  // Replacing a seat is useful only when that exact order occurs in a guide
  // and none of the other three seats would change. Cost is E0 characters only.
  function seatChanges(picks, teams, people, conflicts, owner) {
    const taken = new Set(picks.flatMap(p => p.members.map(id => deployment('hsr',id))));
    return picks.flatMap((pick,i) => pick.members.flatMap((id,j) => {
      if (!conflicts.has(deployment('hsr',id)) || !Number.isInteger(people[id]?.cost)) return [];
      const changes = new Map();
      for (const row of teams) {
        const next = row.members[j];
        if (!Number.isInteger(people[next]?.cost) || taken.has(deployment('hsr',next)) ||
          conflicts.has(deployment('hsr',next)) || changes.has(next) || !row.href ||
          row.members.length !== pick.members.length || !pick.members.every((old,k) => k===j || old===row.members[k])) continue;
        changes.set(next, { index:i, from:id, to:next, delta:people[next].cost-people[id].cost,
          owned:owner ? owner.has(next) : null, href:row.href, team:row });
      }
      return [...changes.values()].sort((a,b) => Number(b.owned)-Number(a.owned) || a.delta-b.delta);
    }));
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { solve, deployment, timeLeft, orbitResult, narrowTeams, remainingUnits, propose, seatChanges,
      chooseCycle, elementalCheck, canReuse };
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
    const strict = box.querySelector('[data-mp-only]');
    const copy = box.querySelector('[data-mp-copy]');
    const notice = box.querySelector('[data-mp-status]');
    const apply = box.querySelector('[data-mp-apply]');
    const track = box.querySelector('[data-mp-track]');
    const difficulty = box.querySelector('[data-mp-difficulty]');
    const starward = box.querySelector('[data-mp-starward]');
    const storage = box.querySelector('[data-mp-storage]');
    const materials = box.querySelector('[data-mp-materials]');
    const filters = [];
    const pins = [], floors = [[1,2,3,4],[1,2,3,4],[5,5],[5,5]];
    let cycle, selection, planKey, selectedId, tabSaved = true;
    for (const timer of box.querySelectorAll('.mp-timer')) timer.addEventListener('input', () => {
      const fields = [...timer.querySelectorAll('[data-sec]')];
      const data = Object.fromEntries(fields.map(i => [i.dataset.sec,i.value]));
      const strictTime = timer.dataset.clock==='shared' && cycle?.time?.strict &&
        +data.limit === cycle.time.limit && +data.target === cycle.time.target && (data.other==='' || +data.other === cycle.time.other);
      const result = fields.every(i => i.validity.valid) && orbitResult(data,timer.dataset.clock==='split',strictTime);
      const out = timer.querySelector('output');
      if (!result) { out.textContent = '시간과 서로 다른 목표 잔여 초를 확인하세요.'; return; }
      const {complete, remaining, margin, secondary, seals} = result;
      const slack = t => !t ? '정확히 달성' : Math.abs(t) + '초 ' + (t<0?'부족':'여유');
      out.textContent = [
        remaining < 0 ? '제한 ' + (-remaining) + '초 초과' : '잔여 ' + remaining + '초',
        complete ? '목표 ' + slack(margin) :
          margin < 0 ? '목표까지 ' + (-margin) + '초 부족' : '후반에 쓸 수 있는 시간 ' + margin + '초',
        secondary !== null && (complete ? '추가 목표 ' + slack(secondary) :
          secondary >= 0 ? '추가 목표까지 ' + secondary + '초' : '추가 목표 ' + (-secondary) + '초 부족'),
        seals !== null && '클리어 기준 도장 ' + seals + '/3',
        strictTime && '잔여 시간 초과 기준'
      ].filter(Boolean).join(' · ');
    });
    const hasOwners = () => Object.keys(people).some(id => owner.has(id));
    function save() {
      try {
        sessionStorage.setItem(planKey, JSON.stringify({ pins, owned:own.checked, only:strict.checked, floors, difficulty:difficulty?.value }));
        tabSaved = true;
      } catch { tabSaved = false; }
    }
    function draw(event, clearPins = false) {
      if (!box.open && event?.type !== 'plan-preview') return;
      if (typeof window.ArchivePartyCollection.normalizeName!=='function') return;
      // A control can change before the queued <details> toggle. Restore the
      // rest of the round before saving, without overwriting that first input.
      const changed = event?.type === 'change' ? event.target : null;
      const ownershipChanged = changed === own || changed === strict;
      const now = Date.now();
      const linked = box.closest('[data-mode]')?.dataset.selectedRound || new URLSearchParams(location.search).get('round');
      const active = chooseCycle(sources[mode], now, linked);
      if (selectedId !== (active?.id || 'guide')) {
        const firstLoad = selectedId===undefined;
        selectedId = active?.id || 'guide';
        const restored = history.state?.egPlanner?.[mode];
        const back = restored?.id===selectedId ? restored : null;
        if (starward && back && changed !== starward && event?.detail?.pinRoom!==2) starward.checked=!!back.star;
        if (track) {
          if (changed !== track) track.value = back?.track || active?.track || 'shared';
          for (const field of box.querySelectorAll('[data-clock]')) {
            field.hidden=field.dataset.clock!==track.value;
            for (const input of field.querySelectorAll('[data-sec]')) {
              if (firstLoad && input.value!=='') continue;
              input.value=field.dataset.clock==='shared' ? active?.time?.[input.dataset.sec] ?? '' : '';
            }
            field.querySelector('output').textContent='소요 시간을 입력하세요.';
          }
          const fields = [...box.querySelectorAll('[data-sec]')];
          fields.forEach((input,index)=>{if (back?.times) input.value=back.times[index] ?? '';});
        }
      }
      const size = mode === 'manual' ? +document.querySelector('[data-team-halves]').dataset.teamHalves :
        starward?.checked || track?.value === 'split' ? 3 : +box.dataset.size;
      const key = ['fluffy-plan-v1',game,mode,size,active?.id || 'guide'].join(':');
      if (key !== planKey) {
        planKey = key;
        cycle = active;
        let saved;
        try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { tabSaved = false; }
        pins.length = 0;
        filters.length = 0;
        if (!ownershipChanged) {
          strict.checked = saved?.only === true;
          own.checked = !strict.checked && saved?.owned !== false;
        }
        if (difficulty && changed !== difficulty) difficulty.value = [...difficulty.options].some(o=>o.value===saved?.difficulty) ? saved.difficulty : 'menacing';
        if (track) for (const timer of box.querySelectorAll('[data-clock]')) {
          if (timer.querySelector('[data-sec=front]').value) timer.dispatchEvent(new Event('input'));
        }
        const last = history.state?.egPlanner?.[mode];
        for (let i=0;i<size;i++) {
          pins[i] = typeof saved?.pins?.[i] === 'string' ? saved.pins[i] : '';
          if (last?.key===key && last.filters?.[i]) filters[i]={text:String(last.filters[i].text||'').slice(0,80),owned:last.filters[i].owned===true};
          if (mode === 'toa') floors[i] = floors[i].map((_,j) =>
            saved?.floors?.[i]?.[j] === 0 ? 0 : i<2 ? j+1 : 5);
        }
      }
      if (changed === own && own.checked) strict.checked = false;
      if (changed === strict && strict.checked) own.checked = false;
      if (clearPins) pins.fill('');
      if (clearPins || ownershipChanged || (difficulty && changed === difficulty)) save();
      const slot = event?.detail?.pinRoom;
      if (Number.isInteger(slot) && cycle?.rooms[slot]?.members.length && slot<size) {
        pins[slot]=cycle.rooms[slot].members.join(',');
        save();
      }
      const selected = strict.checked || (own.checked && hasOwners()) ? owner : null;
      const panels = Array.from({length:size}, (_,i) => {
        const room = cycle?.track && cycle.track!==track?.value ? null : cycle?.rooms[i];
        const exact = room?.members.length ? room.members.join(',') : '';
        const candidates = teams.filter(t => t.members.join(',') !== exact);
        if (room?.general) {
          const priority = new Set(room.general.map(row=>row.join(',')));
          candidates.sort((a,b)=>Number(priority.has(b.members.join(',')))-Number(priority.has(a.members.join(','))));
        }
        if (exact) {
          candidates.unshift({ name:(room.boss||room.label) + ' · 회차 예시', members:room.members, encounter:true });
        }
        const title = mode==='stygian' ? (i+1)+'라운드' : room?.label || (mode==='toa' ? ['잔향의 탑','울림의 탑','심연 1~2층','심연 3~4층'][i] :
          mode==='orbit' && size===3 ? ['상단','중단','하단'][i] :
          (mode==='manual' || mode==='orbit' || mode==='abyss' || mode==='whiwa') && size === 2 ? ['전반','후반'][i] : (i+1)+'파티');
        const locked = candidates.find(t => t.members.join(',') === pins[i]);
        if (!locked) pins[i] = '';
        const filter = filters[i] ||= { text:'', owned:false };
        return { candidates, locked, title, room, filter };
      });
      const reuse = canReuse(difficulty?.value);
      // A seat in one of three repeatable battles uses one third of the
      // solver's budget. The distinct-character check within a team stays on.
      const costs = mode==='toa' ? floors.map(list=>list.reduce((n,v)=>n+v,0)) : panels.map(()=>reuse ? 3 : 10);
      const { activeRows, result, options, missingRows } = propose(game,panels,costs,owner,!!selected,
        strict.checked,people,window.ArchivePartyCollection);
      selection = result?.map(row => row.team);
      const missing = new Set(result?.flatMap(row => row.missing));
      const used = new Map();
      if (mode === 'toa' && result) for (const row of result) {
        for (const key of row.keys) used.set(key, (used.get(key) || 0) + row.price);
      }
      const message = !activeRows.length ? '도전할 층을 선택하세요.' :
        missingRows.length ? missingRows.map(({ index, missing }) =>
          panels[index].title+' · '+missing.length+'명 부족 · '+missing.map(id => people[id].name).join(' · ')).join(' / ') :
        !result && activeRows.some(i => !panels[i].locked && filters[i].text && !options[i].pool.length) ?
          '남은 인원과 검색 조건에 맞는 편성이 없습니다.' : !result ?
        (mode === 'toa' ? '피로도 한도 초과 · 고정이나 층을 변경하세요.' : '출전 중복 · 고정한 파티를 변경하세요.')
        : !selected ? (own.checked ? '보유 목록 미선택 · 등록 편성 기준' : '등록 편성 기준') :
          missing.size ? '미보유 ' + missing.size + '명 · 보유 인원이 많은 조합' : '보유 캐릭터로 편성 가능';
      const general = mode !== 'manual' && !panels.some(panel => panel.room?.members.length);
      const combined = mode==='abyss' && panels.some(p=>p.room?.side) && '12층 3개 방 공통';
      const reuseNote = difficulty && (reuse ? '라운드 간 재사용 가능' : '세 팀 중복 불가');
      notice.textContent = [cycle?.end <= now ? '지난 회차' : cycle?.estimated ? '예상 회차' : cycle?.start>now && '예정 회차',
        combined, reuseNote, general && '일반 공략',message].filter(Boolean).join(' · ');
      storage.textContent = '고정 · ' + (tabSaved ? '이 탭' : '이 화면에서만 유지') +
        ' / 보유 · ' + (owner.saved ? '이 기기' : '이 화면에서만 유지');
      box.currentPicks = { mode, cycleId: cycle?.id || 'guide', picks: selection || [], people,
        ownedIds: selected ? Object.keys(people).filter(id=>owner.has(id)) : null,
        swaps: ids => seatChanges(selection || [],teams,people,new Set(ids.map(id=>deployment(game,id))),selected)
          .filter(change => !(strict.checked || filters[change.index]?.owned) || change.owned),
        flags: { manual: pins.some(Boolean), estimated: !!cycle?.estimated } };
      box.dispatchEvent(new CustomEvent('plan-drawn', { bubbles:true, detail:box.currentPicks }));
      if (!box.open) return;
      if (apply) apply.disabled = !result;
      if (copy) {
        copy.hidden = !result;
        const url = new URL(prefix+'tools/hsr-teams/index.html',location.href);
        if (result) url.searchParams.set('lineups',selection.map(row=>row.members.join(',')).join(';'));
        copy.href = url.href;
      }
      const focused = document.activeElement?.dataset.mpFocus;
      const caret = document.activeElement?.selectionStart;
      const duplicates = new Set(), seen = new Set();
      if (!result && !reuse && mode!=='toa') {
        for (const id of panels.flatMap(p => p.locked?.members || [])) {
          const key = deployment(game,id);
          if (seen.has(key)) duplicates.add(key);
          seen.add(key);
        }
      }
      if (duplicates.size) notice.textContent += ' · '+[...duplicates].map(id=>Object.entries(people).find(([key])=>deployment(game,key)===id)?.[1].name).join(' · ');
      const changes = game==='hsr' && duplicates.size ? seatChanges(panels.map(p=>p.locked || { members:[] }),teams,people,duplicates,selected) : [];
      grid.replaceChildren(...panels.map(({title,room,filter,locked},i) => {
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
        if (room?.side && room.tip && !room.check) card.append(getEl('small',room.tip));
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
        const { rows, left, unavailable } = options[i];
        const search = getEl('input'), label = getEl('label'), only = getEl('input');
        search.type='search'; search.maxLength=80; search.placeholder='멤버·초성 검색'; search.value=filter.text;
        search.dataset.mpFocus=mode+'-query-'+i; search.setAttribute('aria-label',title+' 멤버·초성 검색');
        only.type='checkbox'; only.checked=strict.checked || filter.owned; only.dataset.mpFocus=mode+'-owned-'+i;
        only.setAttribute('aria-label',title+' 보유 가능만');
        search.disabled=!costs[i]; only.disabled=!costs[i] || strict.checked;
        label.append(only,'보유 가능만');
        filtersRow.append(search,label);
        const count = getEl('small');
        count.setAttribute('role','status');
        const outside=locked && !rows.includes(locked);
        const choices=[new Option('자동 배정','')];
        for(const team of outside ? [locked,...rows] : rows) {
          const names=team.members.map(id=>people[id].name).join(' · ');
          const tag=outside && team===locked ? '고정 · ' : team.encounter ? '회차 · ' : '';
          choices.push(new Option(tag+names,team.members.join(',')));
        }
        for (const team of unavailable) if (team!==locked) {
          choices.push(new Option('고정과 중복 · '+team.members.map(id=>people[id].name).join(' · '),team.members.join(',')));
        }
        select.replaceChildren(...choices);
        select.value=pins[i] || '';
        count.hidden=!costs[i] || (!filter.text && !only.checked && !pins.some(Boolean) && mode!=='toa');
        count.textContent=(rows.length ? rows.length+'편성' : '일치하는 편성 없음')+(outside ? ' · 고정 유지' : '');
        search.oninput=search.oncompositionend=event=>{
          if (event.isComposing || filter.text===search.value) return;
          filter.text=search.value; draw();
        };
        only.onchange=()=>{filter.owned=only.checked; draw();};
        select.onchange=()=>{pins[i]=select.value;save();draw();};
        card.append(filtersRow,select,count);
        if (mode==='toa' && costs[i] && rows.length) {
          const ids = [...new Set(rows.flatMap(row=>row.members))];
          const remaining = getEl('details');
          remaining.append(getEl('summary','다른 고정 제외 · '+ids.length+'명 가능'),
            getEl('small',ids.map(id=>people[id].name+' '+left(id)).join(' · ')));
          card.append(remaining);
        }
        const swaps = changes.filter(item=>item.index===i && rows.some(row=>row.members.join()===item.team.members.join()));
        if (swaps.length) {
          const swap = getEl('details');
          swap.append(getEl('summary','중복 교체 · 명함 코스트'));
          for (const item of swaps) {
            const button = getEl('button',people[item.from].name+' → '+people[item.to].name+
              ' ('+(item.delta>0?'+':'')+item.delta+'코)'+(item.owned===false?' 미보유':''));
            button.type = 'button';
            button.onclick = () => {
              pins[i]=item.team.members.join(',');save();draw();
              grid.querySelector('[data-mp-focus="'+mode+'-lock-'+i+'"]')?.focus({preventScroll:true});
            };
            swap.append(button);
          }
          card.append(swap);
        }
        if (!costs[i] || !picked) return card;
        const faces=getEl('div',null,'mp-faces');
        for (const id of picked.members) {
          const person=people[id], face=getEl('span'), img=getEl('img');
          img.loading='lazy';
          img.srcset=globalThis.ArchivePreview?.(person.img)||'';
          img.src=person.img;img.width=img.height=42;img.alt='';
          const name=getEl(person.href ? 'a' : 'span',person.name);
          if (person.href) name.href=person.href;
          face.append(img,name);
          if (selected && !owner.has(id)) face.append(getEl('small','미보유'));
          if (duplicates.has(deployment(game,id))) face.append(getEl('small','중복'));
          if (used.size) face.append(getEl('small','잔여 '+(10-used.get(deployment(game,id)))));
          faces.append(face);
        }
        const info=getEl(picked.encounter ? 'button' : picked.href ? 'a':'small',
          picked.encounter ? (cycle.end<=now?'지난 회차':cycle.start>now?'예정 회차':'이번 회차')+' · 운용 보기 →' : '일반 공략'+(picked.href?' →':''));
        if (picked.encounter) {
          info.type='button';
          info.onclick = () => {
            const round = [...box.closest('[data-mode]').querySelectorAll('.eg-round')].find(el=>el.dataset.event===cycle.id);
            const target = room?.side ? round?.querySelector('[data-eg-side="'+room.side+'"]') : round?.querySelectorAll('.eg-room')[i];
            if (!target) return;
            if (round.parentElement.matches('details')) round.parentElement.open = true;
            round.open = true;
            target.tabIndex = -1; target.focus({preventScroll:true}); target.scrollIntoView({block:'center'});
          };
        }
        if (picked.href) info.href=picked.href;
        card.append(faces, info);
        const condition = elementalCheck(room,picked.members,people);
        if (condition) card.append(getEl('small',condition));
        if (game==='wuwa' && picked.members.length===3) {
          const echo=getEl('a','에코 배치 확인 →');
          echo.href=prefix+'tools/wuwa-equipment/index.html?members='+picked.members.join(',')+'#echo-plan';
          card.append(echo);
        }
        return card;
      }));
      window.ArchivePartyCollection.materialPicker(materials,game,selection?.flatMap(team=>team.members) || [],id=>people[id],prefix);
      if (focused && focused.startsWith(mode + '-')) {
        const field = [...grid.querySelectorAll('[data-mp-focus]')].find(b=>b.dataset.mpFocus===focused);
        field?.focus({preventScroll:true});
        if (field?.type==='search' && Number.isInteger(caret)) field.setSelectionRange(caret,caret);
      }
    }
    box.refreshPlan = draw;
    track?.addEventListener('change', event => {
      for (const field of box.querySelectorAll('[data-clock]')) field.hidden = field.dataset.clock !== track.value;
      draw(event);
    });
    starward?.addEventListener('change',draw);
    difficulty?.addEventListener('change',draw);
    if (mode!=='manual') box.addEventListener('click',event=>{
      if (!event.target.closest('a[href]')) return;
      const view={id:selectedId, key:planKey, track:track?.value, star:starward?.checked, filters,
        href:event.target.closest('a[href]').href,
        times:[...box.querySelectorAll('[data-sec]')].map(input=>input.value)};
      try { history.replaceState({...history.state,egPlanner:{...history.state?.egPlanner,[mode]:view}},''); }
      catch { /* A restricted file viewer can still retain the tab's pins. */ }
    });
    own.addEventListener('change',draw);
    strict.addEventListener('change',draw);
    box.querySelector('[data-mp-reset]').onclick=event=>draw(event,true);
    // Initialize before the first paint. Waiting for the queued toggle can
    // expose the default track for a different round in the meantime.
    new MutationObserver(()=>{
      if (box.open && !grid.contains(document.activeElement)) draw();
    }).observe(box,{attributes:true,attributeFilter:['open']});
    box.addEventListener('plan-update',draw);
    box.addEventListener('plan-preview',draw);
    if (apply) apply.onclick = () => {
      if (!selection) return;
      box.dispatchEvent(new CustomEvent('apply-teams',{detail:selection}));
    };
    box.hidden=false;
    const restored=history.state?.egPlanner?.[mode];
    if (restored?.href && history.state?.[game+'Return']?.href===restored.href &&
        !box.closest('[data-mode]')?.hidden) box.open=true;
    // app.js installs shared Korean name matching after this deferred script.
    if (document.readyState==='complete') draw();
    else document.addEventListener('DOMContentLoaded',()=>draw(),{once:true});
  }
})();
