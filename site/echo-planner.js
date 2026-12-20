(function () {
  'use strict';
  const identity = piece => JSON.stringify([piece.name, piece.cost, piece.harmony, piece.main]);
  const owner = id => /^rover-/.test(id) ? 'rover' : id;
  const keeps = (entry,build) => entry.build.slots.every((piece,i) => !entry.locks.has(i) ||
    identity(piece) === identity(build.slots[i]));

  function allocation(entries, quantities = new Map()) {
    const uses = new Map();
    for (const entry of entries) entry.build.slots.forEach((piece, i) => {
      const key = identity(piece);
      if (!uses.has(key)) uses.set(key, []);
      uses.get(key).push({ entry, piece, i, locked:entry.locks.has(i) });
    });
    const conflicts = [];
    let shortage = 0;
    for (const [key, rows] of uses) {
      const count = quantities.get(key) ?? 1;
      if (rows.length < 2) continue;
      rows.sort((a,b) => Number(b.locked) - Number(a.locked));
      const missing = rows.slice(count);
      shortage += missing.length;
      conflicts.push({ key, rows, count, missing });
    }
    return { conflicts, shortage };
  }

  function optionsFor(entries, quantities, entry) {
    const before = allocation(entries,quantities).shortage;
    return entry.person.builds.filter(b => b !== entry.build && keeps(entry,b)).flatMap(build => {
      const next = entries.map(row => row===entry ? {...entry,build} : row);
      const after = allocation(next,quantities).shortage;
      return after >= before ? [] : [{ build, after }];
    });
  }

  // Only consider a recorded non-main echo in the same Sonata, at the same
  // cost and main stat. This is compatibility, not a new recommended build.
  function compatible(roster,entries,quantities,row) {
    if (!row.i || row.locked) return [];
    const slots = row.entry.build.slots;
    const choices = new Map();
    const used = entries.flatMap(e => e.build.slots);
    for (const c of roster) for (const b of c.builds) for (const p of b.slots.slice(1)) {
      if (p.cost !== row.piece.cost || p.harmony !== row.piece.harmony || p.main !== row.piece.main ||
          slots.some(s => s.name === p.name)) continue;
      const key = identity(p);
      if (used.filter(s => identity(s)===key).length < (quantities.get(key) ?? 1)) choices.set(key,p);
    }
    return [...choices.values()];
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { identity, owner, allocation, keeps, optionsFor, compatible };
    return;
  }
  const root = document.querySelector('[data-echo-plan]');
  if (!root) return;
  const roster = JSON.parse(root.querySelector('[data-echo-roster]').textContent);
  const search = new URLSearchParams(location.search);
  const rows = [null,null,null], quantities = new Map();
  const make = (tag,text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const button = (name,action,focusId) => {
    const node = make('button',name);
    node.type = 'button';
    node.onclick = () => { action(); draw(focusId); };
    return node;
  };
  const picker = (label,id,action) => {
    const node = make('select');
    node.setAttribute('aria-label',label);
    node.id = id;
    node.onchange = () => { action(node.value); draw(id); };
    return node;
  };
  function draw(focus) {
    const entries = rows.filter(Boolean);
    const {conflicts,shortage} = allocation(entries,quantities);
    const grid = root.querySelector('.echo-roster');
    grid.replaceChildren();
    rows.forEach((entry,i) => {
      const panel = make('section');
      const actor = picker((i+1)+'번 공명자','echo-person-'+i,id => {
        const person = roster.find(p => p.id === id);
        rows[i] = person ? {person,build:person.builds[0],locks:new Set()} : null;
      });
      actor.add(new Option((i+1)+'번 공명자 선택',''));
      for (const person of roster) {
        const option = new Option(person.name,person.id);
        option.disabled = rows.some((r,j) => i!==j && r && owner(r.person.id)===owner(person.id));
        actor.add(option);
      }
      grid.append(panel);
      panel.append(actor);
      if (!entry) return;
      const {person,build,locks} = entry;
      actor.value = person.id;
      const setting = picker(person.name+' 세팅','echo-build-'+i,id => {
        entry.build = person.builds.find(b=>b.id===id);
      });
      for (const candidate of person.builds) {
        const option = new Option(candidate.name,candidate.id);
        option.disabled = !keeps(entry,candidate);
        if (option.disabled) option.text += ' · 잠금';
        setting.add(option);
      }
      setting.value = build.id;
      panel.append(setting);
      build.slots.forEach((piece,j) => {
        const locked = locks.has(j);
        const id = 'echo-seat-'+i+'-'+j;
        const card = button('',()=>locked ? locks.delete(j) : locks.add(j),id);
        card.id = id;
        card.setAttribute('aria-pressed',String(locked));
        const clash = conflicts.some(c => c.missing.some(r => r.entry===entry && r.i===j));
        card.toggleAttribute('data-clash',clash);
        const image = make('img');
        image.alt = '';
        image.loading = 'lazy';
        image.src = piece.image;
        const label = (j+1)+'번 · '+(locked?'고정':'고정하기')+(clash?' · 부족':'');
        card.setAttribute('aria-label',[person.name,label,piece.name,piece.harmony,piece.cost+'코',piece.main].join(' '));
        card.append(image,make('b',piece.name),make('small',piece.cost+'코 · '+piece.main),make('span',label));
        panel.append(card);
      });
    });
    root.querySelector('[data-echo-status]').textContent = entries.length < 2 ? '공명자를 2명 이상 선택하세요.' :
      shortage ? '공유 에코 '+conflicts.length+'종 · '+shortage+'개 부족' : '현재 수량으로 동시 장착 가능';
    const notes = root.querySelector('[data-echo-conflicts]');
    notes.replaceChildren();
    for (const {key,rows:uses,count,missing} of conflicts) {
      const section = make('section'), piece = uses[0].piece;
      section.append(make('h3',piece.name+' · '+piece.main),make('small',piece.harmony+' · '+piece.cost+'코'));
      const quantity = picker(piece.name+' 보유 수량','echo-stock-'+notes.children.length,value=>quantities.set(key,+value));
      for(let n=1;n<=3;n++) quantity.add(new Option('보유 '+n+'개',String(n)));
      quantity.value = String(count);
      section.append(make('p',uses.map(r => r.entry.person.name+' '+(r.i+1)+'번'+(r.locked?' 고정':'')).join(' / ')),quantity);
      if (missing.length) {
        let options = 0;
        for (const use of uses) {
          if (use.locked) continue;
          const entry = use.entry;
          for (const option of optionsFor(entries,quantities,entry)) {
            if (option.build.slots.some(p => identity(p)===key)) continue;
            section.append(button(entry.person.name+' → '+option.build.name+' · 남은 부족 '+option.after+'개',
              ()=>{entry.build=option.build;},'echo-build-'+rows.indexOf(entry)));
            options++;
          }
          const parts = compatible(roster,entries,quantities,use);
          if (parts.length) {
            section.append(make('p',entry.person.name+' '+(use.i+1)+'번 호환 후보 · '+parts.map(p=>p.name).join(' / ')));
            options++;
          }
        }
        if (!options) section.append(make('p',missing.some(r=>r.locked) ? '고정한 부위가 겹칩니다. 한쪽 고정을 풀거나 수량을 확인하세요.' : '같은 조건의 교체 후보가 없습니다.'));
      }
      notes.append(section);
    }
    if (focus) document.getElementById(focus)?.focus({preventScroll:true});
  }
  function init() {
    if (rows.some(Boolean) || root.querySelector('.echo-roster').childElementCount) return;
    const ids = (search.get('members') || search.get('member') || '').split(',').slice(0,rows.length);
    for (const [i,id] of ids.entries()) {
      const person = roster.find(p=>p.id===id);
      if (!person || rows.some(r=>r && owner(r.person.id)===owner(id))) continue;
      rows[i] = {person,build:person.builds.find(b=>b.id===search.get('build')) || person.builds[0],locks:new Set()};
    }
    draw();
  }
  root.addEventListener('toggle',()=>{if(root.open)init();});
  if (location.hash === '#echo-plan' || root.open) {root.open=true;init();}
})();
