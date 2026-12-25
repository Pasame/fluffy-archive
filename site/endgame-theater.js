(() => {
  'use strict';

  // Count the Traveler once, but match a team against the actual element selected.
  const actor = id => id.startsWith('traveler-') ? 'traveler' : id;
  const allowed = (season, people) => Object.keys(people).filter(id =>
    season.elements.includes(people[id].element) || season.guests.includes(id) || season.opening.includes(id));

  function cast(season, people, owner, { friend, vigor = {}, level } = {}) {
    const ids = allowed(season,people);
    const opening = new Set(season.opening);
    const support = ids.includes(friend) && !opening.has(friend) && actor(friend)!=='traveler' ? friend : '';
    const qualified = ids.filter(id=>opening.has(id) || owner.has(id));
    const count = new Set(qualified.map(actor)).size;
    const owned = new Set([...qualified,...(support ? [support] : [])]);
    const joined = new Map();
    for (const id of Object.keys(vigor)) {
      if (ids.includes(id) && [0,1,2].includes(vigor[id])) joined.set(actor(id),id);
    }
    const active = new Set([...joined.values()].filter(id=>vigor[id]>0));
    return { ids, count, owned, active, support, missing:Math.max(0,(level?.min || 0)-count) };
  }

  function eligible(teams, pool, member) {
    const ready = [], near = [];
    for (const team of teams) {
      if (member && !team.members.includes(member)) continue;
      if (new Set(team.members.map(actor)).size !== 4) continue;
      const missing = team.members.filter(id=>!pool.has(id));
      if (!missing.length) ready.push({team,missing});
      if (missing.length===1) near.push({team,missing});
    }
    return { ready, near };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { actor, cast, eligible };
    return;
  }

  function create(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function select(root, label, entries, value, id) {
    const wrapper = create('label',label);
    const field = create('select');
    field.dataset.theater = id;
    for (const [key,text] of entries) field.add(new Option(text,key));
    if (entries.some(([key])=>key===value)) field.value=value;
    wrapper.append(field);
    root.append(wrapper);
    return field;
  }
  function init() {
    const page = document.querySelector('[data-mode="theater"]');
    const raw = document.querySelector('[data-plan-index]');
    if (!page || !raw || !window.ArchivePartyCollection) return;
    const { people, teams, prefix } = JSON.parse(raw.textContent);
    const updates = [];
    const owner = window.ArchivePartyCollection.watch('genshin',()=>updates.forEach(fn=>fn()));
    const button = page.querySelector('[data-theater-open]');
    button.hidden = false;
    button.onclick = () => {
      const rounds = [...page.querySelectorAll('.eg-round')];
      const id = page.dataset.selectedRound || new URLSearchParams(location.search).get('round');
      const round = rounds.find(r=>r.dataset.event===id) || rounds.find(r=>r.open) || rounds[0];
      if (!round) return;
      if (round.parentElement.matches('details')) round.parentElement.open = true;
      round.open = true;
      const target = round.querySelector('[data-theater="pool"]') || round.querySelector('summary');
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
    };
    for (const target of page.querySelectorAll('[data-eg-theater]')) {
      const key = target.closest('.eg-round').dataset.event;
      const season = JSON.parse(target.querySelector('[data-theater-data]').textContent);
      const controls = target.querySelector('[data-theater-controls]');
      const initial = history.state?.egTheater?.[key] || {};
      const ids = allowed(season,people).sort((a,b)=>people[a].name.localeCompare(people[b].name,'ko'));
      const named = ids.map(id=>[id,people[id].name]);
      const intro = create('div','','eg-stage-fields');
      const levels = season.difficulties;
      const difficulty = select(intro,'난이도',levels.map(d=>[d.name,d.name+' · '+d.min+'~'+d.max+'명']),initial.difficulty || '초월','difficulty');
      const act = select(intro,'막',[['','전체']], '', 'act');
      const info = create('output');
      const role = create('p', '', 'eg-stage-role');
      const collection = create('a','보유 목록 ↗','eg-party-more');
      collection.href = prefix+'tools/genshin-parties/index.html';
      const summary = create('div','','eg-stage-summary');
      summary.append(info,collection);
      const picker = create('details','','eg-stage-picker');
      const toggle = create('summary');
      const friend = select(picker,'친구 지원 1명',[['','없음'],...named.filter(([id])=>!season.opening.includes(id) && actor(id)!=='traveler')],initial.friend,'support');
      const add = select(picker,'합류한 동료',[['','동료 선택'],...named], '', 'add');
      const joined = create('div','','eg-cast');
      const reset = create('button','개막 6명으로 재설정');
      reset.type = 'button';
      picker.prepend(toggle);
      picker.append(joined,reset);
      const form = create('div','','eg-stage-fields');
      const pool = select(form,'편성 기준',[['all','지정 원소·초청'],['owned','보유·개막·지원'],['active','합류·활력 남음']],initial.pool,'pool');
      const actorFilter = select(form,'포함 캐릭터',[['','전체'],...named],initial.character,'character');
      const results = create('div','','eg-team-options');
      const count = create('output');
      count.setAttribute('aria-live','polite');
      const near = create('details');
      const nearSummary = create('summary');
      const others = create('div','','eg-team-options');
      near.open = initial.near === true;
      near.append(nearSummary,others);
      controls.append(intro,summary,role,picker,form,count,results,near);
      controls.hidden = false;

      function defaultCast() { return Object.fromEntries(season.opening.map(id=>[id,2])); }
      let vigor = initial.vigor && typeof initial.vigor==='object' ?
        Object.fromEntries(Object.entries(initial.vigor).filter(([id,n])=>ids.includes(id) && [0,1,2].includes(n))) : defaultCast();
      const save = () => {
        const state = {difficulty:difficulty.value, act:act.value, friend:friend.value, vigor, pool:pool.value, character:actorFilter.value, near:near.open};
        try {
          history.replaceState({...history.state,egTheater:{...history.state?.egTheater,[key]:state}},'');
        } catch { /* File viewers may block history. Keep this page interactive. */ }
      };
      function setActs(from) {
        const level = levels.find(d=>d.name===difficulty.value);
        const stages = Array.from({length:level.acts},(_,i)=>new Option((i+1)+'막',String(i+1)));
        act.replaceChildren(new Option('전체',''), ...stages);
        if (level.name==='계시') act.add(new Option('계시 카드 도전','arcana'));
        if ([...act.options].some(o=>o.value===from)) act.value=from;
      }
      function portraits({team,missing}) {
        const row = create('div','','eg-party');
        const faces = create('div','','eg-members');
        const names = team.members.map(id=>people[id].name).join(' · ');
        for (const id of team.members) {
          const p = people[id], face = create(p.href?'a':'span'), img = create('img');
          if (p.href) face.href=p.href;
          img.width=img.height=38;
          img.alt='';
          img.loading='lazy';
          img.srcset=globalThis.ArchivePreview?.(p.img)||'';
          img.src=p.img;
          face.append(img,create('span',p.name));
          if (missing.includes(id)) {
            face.dataset.outside='';
            face.append(create('small','조건 밖'));
          }
          faces.append(face);
        }
        const link = create('a','편성 보기 ↗','eg-party-more');
        link.href=team.href;
        link.setAttribute('aria-label',names+' 편성 보기');
        row.append(faces,link);
        return row;
      }
      function render() {
        const level = levels.find(d=>d.name===difficulty.value);
        const data = cast(season,people,owner,{level,friend:friend.value,vigor});
        const candidates = pool.value==='all' ? new Set(ids) : data[pool.value];
        const {ready,near:miss} = eligible(teams,candidates,actorFilter.value);
        info.textContent='입장 '+data.count+'명 / 최소 '+level.min+'명 · '+
          (data.missing ? data.missing+'명 부족 · ' : '')+'Lv.'+level.level+' 확인 필요';
        const needs = season.acts.filter(a=>a.number<=level.acts && (!act.value || a.number>=+act.value));
        role.textContent=act.value==='arcana' ? '추가 도전 2개 · 계시 카드 획득 후 선택' :
          needs.map(a=>a.number+'막 '+a.need).join(' · ');
        role.hidden=!role.textContent;
        toggle.textContent='합류·활력 · '+data.active.size+'명 출전 가능';
        count.textContent=ready.length ? (pool.value==='all'?'원소 일치':'명단 일치')+' · '+ready.length+'편성' :
          '조건을 모두 만족하는 수록 편성 없음';
        results.replaceChildren(...ready.map(portraits));
        near.hidden=!miss.length;
        nearSummary.textContent='조건 밖 1명 · '+miss.length+'편성';
        others.replaceChildren(...(near.open ? miss.map(portraits) : []));
      }
      function renderCast() {
        joined.replaceChildren();
        for (const [id,value] of Object.entries(vigor)) {
          const row=create('div');
          const img=create('img');
          img.width=img.height=32; img.src=people[id].img; img.alt='';
          const field=select(row,people[id].name,[[2,'활력 2'],[1,'활력 1'],[0,'소진'],['out','제외']].map(([v,l])=>[String(v),l]),String(value),'vigor');
          field.dataset.actor=id;
          row.firstElementChild.prepend(img);
          field.onchange=()=>{
            if (field.value==='out') {
              delete vigor[id]; renderCast(); add.focus({preventScroll:true});
            } else vigor[id]=Number(field.value);
            pool.value='active';
            save(); render();
          };
          joined.append(row);
        }
        for (const o of add.options) o.disabled=Object.hasOwn(vigor,o.value);
      }
      add.onchange=()=>{
        if (!ids.includes(add.value)) return;
        for (const id of Object.keys(vigor)) if (actor(id)===actor(add.value)) delete vigor[id];
        vigor[add.value]=2;add.value='';pool.value='active';
        renderCast();save();render();
      };
      reset.onclick=()=>{vigor=defaultCast();renderCast();save();render();};
      for (const field of [pool,friend,difficulty,act,actorFilter]) field.onchange=()=>{
        if (field===difficulty) setActs(act.value);
        if (field===friend) pool.value='owned';
        save();render();
      };
      near.ontoggle=()=>{if (near.open && !others.childElementCount) render(); save();};
      setActs(initial.act);
      renderCast();
      render();
      updates.push(render);
    }
  }
  if (document.readyState==='complete') init();
  else document.addEventListener('DOMContentLoaded',init,{once:true});
})();
