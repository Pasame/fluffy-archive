((scope) => {
  'use strict';
  const groups = { people:'보유·즐겨찾기', materials:'육성 재료', stats:'스탯·내 세팅', draws:'가챠',
    calendar:'이전 일정·리딤 기록', teams:'붕스 편성·아하', preferences:'화면 설정' };
  const filenameDate = iso => new Date(Date.parse(iso) + 9*3600000).toISOString().slice(0,19).replace('T','-').replaceAll(':','');
  const type = 'fluffy-archive';
  const version = 1;
  const max = 12 * 1024 * 1024;
  const draft = 'fluffy-team-planner-draft-v1';
  const virtual = 'planner:hsr';
  const keys = storage => Array.from({length:storage.length}, (_,i) => storage.key(i)).filter(Boolean);
  const uniqueList = (array, allowed) => Array.isArray(array) && array.length <= allowed.length &&
    new Set(array).size === array.length && array.every(id => typeof id === 'string' && allowed.includes(id));
  const gameOfPath = path => path.startsWith('guides/hsr-') ? 'hsr' : path.split('/')[1];
  const safeJson = raw => JSON.parse(raw, (key, value) => {
    if (['__proto__','prototype','constructor'].includes(key)) throw Error('잘못된 항목');
    return value;
  });

  function codec(rules, pages, api) {
    const gameIds = Object.keys(rules.games);
    const validGame = game => Object.hasOwn(rules.games,game);
    const validPage = path => typeof path === 'string' && Object.hasOwn(pages,path);
    const favorites = [...Object.keys(pages), ...(rules.announcements || [])];
    const planner = api.ArchivePlannerBackup;
    function validDraft(data) {
      return [2,3].includes(data?.activeCount) && Array.isArray(data.teams) && data.teams.length === 3 &&
        data.teams.every(t => {
          if (t === null) return true;
          if ((t.party !== null && !Object.hasOwn(rules.parties, t.party)) || !Array.isArray(t.slots) || t.slots.length !== 4) return false;
          const ids = t.slots.filter(id => id !== null);
          return ids.every(id => rules.games.hsr.people.includes(id)) && new Set(ids.map(planner.deploymentKey)).size === ids.length;
        });
    }
    // Export a single, materialized draft. Per-slot revision keys are private
    // to this browser. Reading through a copy prevents writes during preview.
    function draftValue(storage) {
      const records = new Map(keys(storage).filter(key => key === draft || key.startsWith(draft+':')).map(k => [k, storage.getItem(k)]));
      if (!records.size) return null;
      const localStorage = { getItem:k=>records.get(k) ?? null, setItem:(k,v)=>records.set(k,v) };
      const people = new Map(rules.games.hsr.people.map(id => [id,{id}]));
      const teams = new Map(Object.entries(rules.parties).map(([id,ids]) => [id,{id,slots:ids.map(k => ({member:people.get(k)}))}]));
      const data = planner.readDraft({ localStorage },teams,people);
      return JSON.stringify({ activeCount:data.activeCount, teams:data.teams.map(t =>
        t && { party:t.party?.id || null, slots:t.selected.map(m=>m?.id || null) }) });
    }
    function inspect(key, raw) {
      if (typeof key !== 'string' || key.length > 450 || typeof raw !== 'string' || !raw.length || raw.length > 1800000) return;
      const row = (area,game = '',detail = '') => ({ key,raw,area,game,detail });
      const [kind, id, suffix] = key.split(':');
      try {
        if (key === virtual && validDraft(safeJson(raw))) return row('teams','hsr','엔드게임 파티');
        if (key === 'aha-calculator-v3') {
          api.AhaState.unpack(safeJson(raw));
          return row('teams','hsr','아하 속도 계산기');
        }
        if (key === 'fluffy-theme' && ['light','dark'].includes(raw)) return row('preferences');
        if (['fluffy-tool-game-v1','fluffy-redeem-game-v1'].includes(key) && validGame(raw)) return row('preferences');
        if (key === 'fluffy-calendar-hide-done-v1' && raw === '1') return row('calendar');
        if (key === 'fluffy-calendar-filters-v1') {
          const v = safeJson(raw);
          if (uniqueList(v.games,gameIds) && uniqueList(v.types,rules.types) &&
              (v.allGames == null || typeof v.allGames === 'boolean')) return row('preferences');
        }
        if (kind === 'fluffy-calendar-done-v1' && Object.hasOwn(rules.events,id) &&
            raw === '1' && key === kind+':'+id+':'+suffix) {
          const [game,type,hasReward] = rules.events[id];
          if ((suffix === 'participate' && !['claim','update'].includes(type)) ||
              (suffix === 'claim' && (type === 'claim' || hasReward))) return row('calendar',game);
        }
        if (kind === 'fluffy-redeem-used-v1' && raw === '1' && validGame(id) &&
            rules.games[id].codes.includes(suffix) && key === kind+':'+id+':'+suffix) return row('calendar',id);
        if (kind === 'fluffy-stat-v1') {
          const v = api.ArchiveStatSaves.parse(raw,key);
          if (validPage(v?.page) && v.rows.length <= 50 && v.rows.every(r=> r.id.length <= 160 &&
              r.index < 50 && r.basis.length <= 5000 && Number.isFinite(Number(r.value.replaceAll(',',''))))) {
            return row('stats',gameOfPath(v.page),pages[v.page][0]+' · '+v.tier);
          }
        }
        if (key.startsWith(api.ArchiveLoadouts.keyPrefix) && validPage(suffix) && id === gameOfPath(suffix) &&
            key === api.ArchiveLoadouts.keyPrefix+id+':'+suffix && api.ArchiveLoadouts.valid(safeJson(raw))) {
          return row('stats',id,pages[suffix][0]+' · 내 세팅');
        }
        if (key.startsWith('fluffy.draws.v1.')) {
          const game = key.slice('fluffy.draws.v1.'.length);
          if (validGame(game) && api.validateDrawBackup(rules.games[game].draw,safeJson(raw))) return row('draws',game);
        }
        if (key === 'fluffy-party-owned-v1:zzz-bangboos' && uniqueList(safeJson(raw),rules.bangboos))
          return row('people','zzz','방부');
        if (!validGame(id) || key !== kind+':'+id) return;
        if (kind === 'fluffy-party-owned-v1' && uniqueList(safeJson(raw),rules.games[id].people)) return row('people',id,'보유');
        if (kind === 'fluffy-favorite-guides-v1' && uniqueList(safeJson(raw),favorites.filter(p=>gameOfPath(p)===id)))
          return row('people',id,'즐겨찾기');
        if (kind === 'fluffy-materials-v1' && api.validateMaterialBackup(rules.games[id].materials,safeJson(raw)))
          return row('materials',id);
      } catch { /* Unknown versions and invalid objects are never written. */ }
    }
    const current = (storage,key) => key === virtual ? draftValue(storage) : storage.getItem(key);
    function pack(storage, include, rejected = []) {
      const records = [];
      for (const key of [...keys(storage).filter(k=> (k.startsWith('fluffy') && !k.startsWith(draft)) || k === 'aha-calculator-v3'),virtual]) {
        const raw = current(storage,key);
        const record = inspect(key,raw);
        if (record && include(record)) records.push([key,raw]);
        else if (!record && key.startsWith('fluffy.draws.v1.')) {
          const game = key.slice('fluffy.draws.v1.'.length);
          if (validGame(game) && include({area:'draws',game})) rejected.push(rules.games[game].name);
        }
      }
      return { type, version, savedAt:new Date().toISOString(), records };
    }
    function preview(storage, payload) {
      if (payload?.type !== type || payload.version !== version || !Array.isArray(payload.records) ||
          payload.records.length > 12000) throw Error('지원하지 않는 백업 형식입니다.');
      let skipped = 0;
      const seen = new Set();
      const rows = [];
      for (const record of payload.records) {
        const item = Array.isArray(record) && record.length === 2 && inspect(record[0],record[1]);
        if (!item || seen.has(item.key)) { skipped++; continue; }
        seen.add(item.key);
        const prior = current(storage,item.key);
        rows.push({ ...item, prior, kind:prior === null ? '추가' : prior === item.raw ? '동일' : '변경' });
      }
      return { rows,skipped };
    }
    function restore(storage, rows) {
      const writes = new Map();
      for (const {key,raw,prior} of rows) {
        if (!inspect(key,raw) || current(storage,key) !== prior) throw Error('저장 자료가 바뀌었습니다. 파일을 다시 열어 주세요.');
        if (key !== virtual) { writes.set(key,raw); continue; }
        const logical = safeJson(raw);
        const copy = { localStorage:{ getItem:k=>writes.get(k) ?? null, setItem:(k,v)=>writes.set(k,v), removeItem:k=>writes.delete(k) } };
        writes.set(draft+':count', String(logical.activeCount));
        logical.teams.forEach((team,i) => planner.saveTeam(copy,i,team && {
          party:team.party ? {id:team.party} : null, selected:team.slots.map(id=>id ? {id} : null),
        }));
      }
      const changed = [];
      try {
        for (const [key,value] of writes) {
          const old = storage.getItem(key);
          storage.setItem(key,value);
          changed.push([key,old]);
        }
      } catch {
        let complete = true;
        for (const [key,old] of changed.reverse()) {
          try { if (old === null) storage.removeItem(key); else storage.setItem(key,old); }
          catch { complete = false; }
        }
        throw Error(complete ? '저장 공간을 확인하세요. 적용을 취소했습니다.' : '복구 중단 · 기기 저장 공간과 기존 자료를 확인하세요.');
      }
    }
    return { inspect, pack, preview, restore };
  }

  if (typeof module !== 'undefined') { module.exports = { codec,groups,filenameDate }; return; }
  const host = document.querySelector('[data-archive-backup]');
  if (!host) return;
  const $ = q => host.querySelector(q);
  const rules = JSON.parse($('[data-backup-rules]').textContent);
  const pages = JSON.parse(document.querySelector('[data-stat-library] script').textContent);
  const file = $('[data-backup-file]');
  const game = $('[data-backup-game]');
  const preview = $('[data-backup-preview]');
  const choices = $('[data-backup-choices]');
  const message = text => { $('output').textContent = text; };
  function make(tag,text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  }
  function checkbox(parent,text) {
    const label = make('label');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = true;
    label.append(check,text);
    parent.append(label);
    return check;
  }
  const flags = new Map(Object.entries(groups).map(([key,label]) => [key,checkbox(choices,label)]));
  const excluded = new Set();
  const included = row => (!game.value || row.game === game.value) && flags.get(row.area)?.checked;
  let load, parsed;
  function modules() {
    load ??= (async () => {
      for (const src of rules.modules) await new Promise((resolve,reject)=>{
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(Error('도구 파일을 읽을 수 없습니다.'));
        document.head.append(script);
      });
      return codec(rules,pages,scope);
    })();
    return load;
  }
  const error = e => message(e?.name === 'Error' ? e.message : '파일 형식과 브라우저 저장 설정을 확인하세요.');
  function refresh() {
    const display = (key,visible) => {
      const input = flags.get(key);
      input.parentElement.hidden = !visible;
    };
    display('teams', !game.value || game.value === 'hsr');
    display('preferences', !game.value);
    display('calendar', !!parsed?.rows.some(row=>row.area==='calendar') ||
      hasPreviousChecks());
    message('');
    if (!parsed) return;
    preview.hidden = false;
    preview.replaceChildren();
    const records = parsed.rows.filter(included);
    const updates = records.filter(row => row.kind !== '동일');
    const heading = make('strong');
    const apply = make('button','선택한 항목 복원');
    apply.type = 'button';
    const items = make('div');
    items.className = 'backup-items';
    const ticks = updates.map(row => {
      const input = checkbox(items, [row.kind, rules.games[row.game]?.name, row.detail || groups[row.area]].filter(Boolean).join(' · '));
      input.checked = !excluded.has(row.key);
      input.addEventListener('change', () => input.checked ? excluded.delete(row.key) : excluded.add(row.key));
      return input;
    });
    const selected = () => updates.filter((row,i) => ticks[i].checked);
    function count() {
      const chosen = selected();
      const added = chosen.filter(row => row.kind === '추가').length;
      const same = records.length-updates.length;
      const skipped = parsed.skipped + parsed.rows.length - chosen.length - same;
      heading.textContent = '추가 '+added+' · 덮어쓰기 '+(chosen.length-added)+' · 동일 '+same+' · 제외 '+skipped;
      apply.disabled = !chosen.length;
    }
    items.addEventListener('change',count);
    count();
    const cancel = make('button','취소');
    cancel.type = 'button';
    const clear = () => { preview.hidden = true; parsed = null; preview.replaceChildren(); $('[data-backup-open]').focus(); };
    cancel.addEventListener('click',clear);
    apply.addEventListener('click',async () => {
      const rows = selected();
      if (!rows.length || !confirm(heading.textContent+'\n선택한 '+rows.length+'건을 복원할까요?')) return;
      try {
        (await modules()).restore(localStorage,rows);
        clear();
        message(rows.length+'건을 복원했습니다. 다른 화면은 다시 열어 주세요.');
        window.dispatchEvent(new Event('archive-imported'));
      } catch (e) { error(e); }
    });
    const actions = make('div');
    actions.className = 'backup-actions';
    actions.append(apply,cancel);
    preview.append(heading,items,actions);
    if (!records.length) message('선택한 범위에서 복원할 자료를 찾지 못했습니다.');
  }
  function hasPreviousChecks() {
    try { return keys(localStorage).some(key=>/^fluffy-(redeem-used|calendar-done|calendar-hide-done)-v1\b/.test(key)); }
    catch { return false; }
  }
  refresh();
  game.addEventListener('change',refresh);
  choices.addEventListener('change',refresh);
  $('[data-backup-export]').addEventListener('click', async () => {
    try {
      const rejected = [];
      const backup = (await modules()).pack(localStorage,included,rejected);
      const warning = rejected.length ? ' · 가챠 '+rejected.length+'건 제외 (입력값 확인 · '+rejected.join(', ')+')' : '';
      if (!backup.records.length) { message('저장할 자료가 없습니다.' + warning); return; }
      const content = new Blob([JSON.stringify(backup)],{ type:'application/json' });
      if (content.size > max) { message('게임을 나눠 저장해 주세요.'); return; }
      const link = make('a');
      const url = URL.createObjectURL(content);
      link.href = url;
      link.download = 'fluffy-backup-'+(game.value || 'all')+'-'+filenameDate(backup.savedAt)+'.json';
      host.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 30000);
      message(backup.records.length+'건을 파일로 저장했습니다.' + warning);
    } catch(e) { error(e); }
  });
  $('[data-backup-open]').addEventListener('click',() => file.click());
  file.addEventListener('change',async () => {
    const source = file.files[0];
    if (!source) return;
    file.value = '';
    preview.hidden = true;
    parsed = null;
    excluded.clear();
    message('파일 확인 중');
    try {
      if (source.size > max) throw Error('12MB 이하의 백업 파일을 선택하세요.');
      const data = safeJson(await source.text());
      parsed = (await modules()).preview(localStorage,data);
      refresh();
    } catch(e) { error(e); }
  });
})(globalThis);
