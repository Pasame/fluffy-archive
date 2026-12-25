'use strict';

// Used by the home search and the full results page. The query can only
// select a destination from the built directory or a named calendar filter.
function archiveFinder(directory, normalize, matches, calendarWindow, events = []) {
  const { games, kinds, pages, gear, layouts, endgames, materials = [], codes = [], parties = [] } = directory;
  const lookup = new Map(games.map(game => [game.id, game]));
  const compact = text => normalize(text).replace(/[:-]/g, '');
  const extra = { hsr: ['스타레일', '붕괴 스타레일'], zzz: ['젠레스', '젠존'] };
  const aliases = games.flatMap(game =>
    [...game.searchNames, ...(extra[game.id] || [])].map(name => [compact(name), game.id]))
    .filter(([name]) => name).sort((a, b) => b[0].length - a[0].length);
  const shortNames = new Map(games.map(game => [compact(game.label), game.id]));
  const sections = {
    targets: ['스탯', '스텟', '이잘키', '종결', '권장', '목표'],
    weapons: ['무기', '전용무기', '전무'],
    equipment: ['장비'],
    operations: ['운용', '운영', '스킬', '스킬순서', '스킬우선순위', '사이클', '콤보', '특성'],
    upgrades: ['돌파', '돌파효과'],
    parties: ['편성', '파티', '조합', '팀', '파티조합'],
    materials: ['재료', '육성재료', '돌파재료', '소재'],
    profile: ['세팅', '셋팅', '공략', '육성', '가이드', '빌드'],
  };
  const equivalents = {
    setup: 'targets', cones: 'weapons', 'w-engines': 'weapons', relics: 'equipment',
    'drive-discs': 'equipment', 'zzz-profile-operations': 'operations', mindscape: 'upgrades',
    eidolons: 'upgrades', 'recommended-teams': 'parties',
  };
  const sectionNames = {
    'w-engines': ['엔진'], 'drive-discs': ['드라이브디스크'], mindscape: ['형상시네마', '시네마'],
    cones: ['전광'], 'preview-cone': ['광추','전광'], relics: ['장신구'],
  };
  const calendar = {
    pickup: ['픽업', '픽업일정', '배너', '배너일정', '복각'],
    event: ['이벤트', '이벤트일정', '인게임이벤트'], web: ['웹이벤트'], pass: ['패스'],
    broadcast: ['공식방송', '방송'], update: ['업데이트', '버전업데이트'], endgame: ['엔드일정', '엔드콘텐츠일정'],
    login: ['출석', '출석이벤트'], claim: ['접속보상'], offline: ['공식행사', '오프라인행사'],
  };
  const categoryFor = word => Object.keys(calendar).find(key => calendar[key].includes(word));
  const scheduleTerms = ['일정', '일정표', '게임일정', '달력', '캘린더', '이번주일정', '이번달일정'];
  const deadlineSuffix = /(?:언제까지|끝나는(?:날|시간|일자)|종료(?:일자?|날짜|시각|시간)?|마감(?:일자?|날짜|시각|시간)?)$/;
  const endgameNames = { assault: ['강습전'], abyss: ['나선'], toa: ['역경탑'] };
  const records = pages.map(([game, kind, name, href, image, other, layout, member, options = {}]) => ({
    game, kind, name, href, image, member, layout, other, options,
  }));
  function namesOf(row) {
    return row.names ??= [row.name, ...row.other].map(compact).filter(Boolean);
  }
  const characters = records.filter(item => item.kind === 'character');
  let gearNames, materialNames;
  const knownCodes = new Set(codes.map(row => row[1].toUpperCase()));
  const equipmentTerms = new Map(games.map(g => [g.id, new Set()]));
  const eventNames = new Map();
  function eventTerms(row) {
    if (!eventNames.has(row.id)) eventNames.set(row.id, {
      name: compact(row.title), targets: (row.pickups || []).map(p => ({ ...p, term:compact(p.name) })),
    });
    return eventNames.get(row.id);
  }
  const links = layouts.map(layout => {
    const keys = new Map();
    for (const [id, label] of layout) {
      const type = equivalents[id] || id;
      for (const word of [compact(label), ...(sections[type] || []), ...(sectionNames[id] || [])]) {
        keys.set(word, { id, label, type });
      }
    }
    for (const word of sections.profile) keys.set(word, { id: '', label: '육성' });
    for (const word of sections.materials) keys.set(word, { id: 'materials', label: '육성 재료' });
    return keys;
  });
  for (const { game, layout } of new Map(characters.map(row => [row.game + '/' + row.layout,row])).values()) {
    for (const [key, target] of links[layout]) {
      if (target.type === 'equipment' || target.type === 'weapons') equipmentTerms.get(game).add(key);
    }
  }
  const stats = { hsr: ['속도', '마을속도', 'spd'], genshin: ['원충', '원소충전효율'] };
  const suffixes = [...new Set(links.flatMap(layout => [...layout.keys()]).concat(Object.values(stats).flat()))]
    .sort((a,b) => b.length - a.length);

  function parse(input, selected = '', kind = '') {
    const raw = input.trim();
    const needle = compact(raw);
    // GENSHINGIFT and similar codes can themselves begin with a game alias.
    const first = !knownCodes.has(raw.toUpperCase()) && aliases.find(([alias]) => needle.startsWith(alias));
    let remaining = raw, game = selected, ambiguous = false;
    if (first) {
      let index = 0;
      while (index < raw.length && compact(raw.slice(0, index)) !== first[0]) index++;
      remaining = raw.slice(index).replace(/^[\s:·]+/, '');
      game = first[1];
    } else {
      const words = raw.split(/\s+/);
      const last = words.length > 1 && aliases.find(([alias]) => needle.endsWith(alias) &&
        words.some((_, i) => i > 0 && compact(words.slice(i).join('')) === alias));
      if (last) {
        game = last[1];
        remaining = words.slice(0, words.findIndex((_, i) => i > 0 && compact(words.slice(i).join('')) === last[0])).join(' ');
      } else if (words.length > 1 && /^[\u1100-\u1112]+$/.test(normalize(words[0]))) {
        // "ㅇㅎ 재료" can mean 이환 or 아하. Retain both interpretations
        // unless an explicit game filter settles it.
        const initials = [...shortNames].find(([name]) => matches(name, normalize(words[0])) &&
          name.length === normalize(words[0]).length);
        if (initials && (!selected || selected === initials[1])) {
          game = initials[1];
          remaining = words.slice(1).join(' ');
          ambiguous = !selected;
        }
      }
    }
    return { raw, game, remaining, selected, kind, ambiguous, conflict: !!selected && selected !== game };
  }

  const labelFor = game => lookup.get(game)?.label || '';
  function dest(record, selected) {
    const { name, game, kind, image, href } = record;
    return { title: name, game: game === 'all' ? selected : game, kind, image,
      href: game === 'all' && selected ? href + '?game=' + selected : href };
  }
  function nameRank(row, term) {
    const names = namesOf(row);
    if (names[0] === term) return 0;
    if (names.includes(term)) return 1;
    if (/^[\u1100-\u1112]+$/.test(term) && names.some(name => name.length === term.length && matches(name, term))) return 1;
    if (names.some(name => name.startsWith(term))) return 2;
    if (names.some(name => matches(name, term))) return 3;
    return 4;
  }
  function guideTarget(record, term, endings) {
    // For overlapping suffixes prefer the candidate with an exact name.
    let best;
    for (const key of endings) {
      const keyword = stats[record.game]?.includes(key) ? '스탯' : key;
      const target = links[record.layout].get(keyword);
      if (!target || target.id === 'materials' && !record.member) continue;
      const { id, label } = target;
      const name = term.slice(0, -key.length).replace(/추천$/, '');
      if (name.length < 2 && !namesOf(record).includes(name)) continue;
      const rank = nameRank(record, name);
      if (rank === 4 || best && best.rank <= rank) continue;
      const href = id === 'materials' ? 'tools/materials/index.html?game=' + record.game + '&member=' + record.member
        : record.href + (id ? '#' + id : '');
      best = { ...dest(record), title: record.name + ' · ' + label, href, rank };
    }
    return best;
  }

  // A numeric query may only select a real stage or a published echo build.
  // On an unsupported stage we still offer the exact character's guide.
  function guideDetail(record, request) {
    const { name, pattern, upgrade, bangboo } = request;
    const rank = nameRank(record,name);
    if (rank === 4 || request.game && request.game !== record.game) return;
    const row = { ...dest(record), rank };
    const { steps = [], echoes = [] } = record.options;
    if (pattern) {
      if (record.game !== 'wuwa') return;
      const echo = echoes.find(([id]) => id === pattern);
      if (!echo) return row;
      row.title += ' · ' + pattern + ' 에코';
      row.href += '?build=' + encodeURIComponent(echo[1]) + '#equipment';
    } else if (bangboo) {
      if (record.game !== 'zzz') return;
      if (!record.options.bangboo) return row;
      row.title += ' · 추천 방부';
      row.href += '#recommended-teams';
    } else {
      const section = layouts[record.layout].find(([id]) => ['eidolons','upgrades','mindscape'].includes(id));
      const step = steps.find(text => !text.startsWith('선택 ') && text.match(/\d+/)?.[0] === upgrade);
      if (!section || !step) return row;
      row.title += ' · ' + (record.game === 'hsr' ? step + '돌' : step);
      row.href += '?upgrade=' + upgrade + '#' + section[0];
    }
    return row;
  }
  function detailQuery(term) {
    const echo = term.match(/^(.+?)(?:에코)?([1-4]{5})(?:에코)?$/);
    if (echo) return { name:echo[1], pattern:echo[2] };
    const upgrade = term.match(/^(.+?)(?:(\d+)(돌(?:파)?|체인|형상|성혼|각성|천성|단계|회)|(형상|성혼|천성|각성|공명체인|[mec])(\d+))$/);
    if (upgrade) {
      // 동명이인도 ‘카프카 2돌’은 함께, ‘카프카 M2’와 ‘카프카 E2’는 게임별로 찾습니다.
      const gamesByStep = { e:'hsr', 성혼:'hsr', m:'zzz', 형상:'zzz', c:'genshin', 공명체인:'wuwa', 체인:'wuwa',
        천성:'silverpalace', 각성:'nte' };
      return { name:upgrade[1], upgrade:upgrade[2] || upgrade[5], game:gamesByStep[upgrade[3] || upgrade[4]] };
    }
    const bangboo = term.match(/^(.+?)(?:추천)?방부(?:추천)?$/);
    if (bangboo) return { name:bangboo[1], bangboo:true };
  }

  function schedules({ game, remaining, kind, conflict }, now = Date.now(), limit = Infinity) {
    if (conflict || !calendarWindow || kind && kind !== 'schedule') return [];
    // Extract the version before search normalisation removes the decimal point.
    const text = remaining.normalize('NFKC');
    const version = text.match(/^(?:v\s*)?(\d+\.\d+)(?:\s*버전)?(?=\s|픽업|복각|배너|일정|이벤트|마감|종료|$)/i);
    const phrase = compact(version ? text.slice(version[0].length) : text);
    const deadline = deadlineSuffix.test(phrase);
    const term = phrase.replace(deadlineSuffix, '');
    const all = kind === 'schedule';
    const trial = /체험$/.test(term);
    const category = trial ? 'event' : categoryFor(term);
    const banner = /픽업|복각|배너/.test(term);
    const explicit = banner || trial || deadline || /일정|이벤트/.test(term);
    if (!all && ['가이드', '공략', '캐릭터', '기초', '세팅'].includes(term)) return [];
    const needle = trial ? term.slice(0,-2) : category || scheduleTerms.includes(term) ? '' : term
      .replace(/^(픽업|복각|배너|일정)(?=.)/, '').replace(/(픽업|복각|배너|일정|이벤트)(일정)?$/, '');
    if (!version && !all && !deadline && (!needle || !explicit && (needle.length < 3 ||
        characters.some(row => (!game || game === row.game) && nameRank(row, term) < 4)))) return [];
    const range = calendarWindow.windowFor(now);
    const hits = [], banners = [];
    for (const row of calendarWindow.activeSchedules(events, range)) {
      if (version && version[1] !== row.version) continue;
      if (game && game !== row.game || banner && row.type !== 'gacha') continue;
      if (category && (category === 'pickup' ? 'gacha' : category) !== row.type) continue;
      if (trial && !row.title.includes('체험')) continue;
      let target;
      if (needle) {
        const { name, targets } = eventTerms(row);
        target = targets.find(item => matches(item.term, needle));
        if (!target && !matches(name, needle) && row.version !== needle) continue;
      }
      const title = target && row.type === 'gacha' ? target.name + (/복각/.test(row.title) ? ' 복각' : ' 픽업') : row.title;
      const item = { game: row.game, title, kind:'schedule', category:calendarWindow.TYPES[row.type],
        image:target?.image || row.pickups?.[0]?.image || lookup.get(row.game).image,
        timing:deadline && row.end && !row.endUnknown && !row.claimFor && !row.instant
          ? '~' + calendarWindow.endText(row) : calendarWindow.scheduleLabel(row, range),
        href:'index.html?calendarEvent=' + encodeURIComponent(row.id) + '#calendar-title' };
      hits.push(item);
      if (deadline && target && row.type === 'gacha') banners.push(item);
      if (!deadline && hits.length >= limit) break;
    }
    // An agent's trial and daily login may have a similar title. A named
    // pickup takes precedence for a deadline lookup in the quick results.
    return (!all && banners.length ? banners : hits).slice(0,limit);
  }

  function find(query, quick = false, now = Date.now()) {
    const { game, remaining, kind, conflict, raw } = query;
    // The explicit schedule filter uses the full, paged list.
    if (kind === 'schedule') return [];
    if (!raw || conflict) return [];
    const term = compact(remaining);
    const found = new Map();
    const accepts = type => !kind || kind === type;
    const inGame = id => !game || game === id || id === 'all';
    function add(result) {
      if (!result || found.has(result.href)) return;
      const info = [labelFor(result.game), result.timing || result.category || kinds[result.kind]].filter(Boolean).join(' · ');
      found.set(result.href, { ...result, info, gameImage:query.ambiguous && result.game && lookup.get(result.game)?.image });
    }
    function action(title, href, type = 'tool', id = game) {
      if (accepts(type)) add({ title, href, game: id, image: lookup.get(id)?.image || 'site/favicon.svg', kind: type });
    }
    function tool(path) {
      const target = records.find(row => row.kind === 'tool' && inGame(row.game) && row.href === path);
      if (target && accepts('tool') && (quick || normalize(target.name) !== normalize(remaining))) add(dest(target, game));
    }
    if (game && !term && accepts('character')) action('캐릭터 도감', 'games/' + game + '/index.html', 'character');
    if (!term) return [...found.values()];

    if (accepts('tool')) {
      for (const [id,code,start,end,date,url] of codes) {
        if (!inGame(id) || code.toUpperCase() !== remaining.toUpperCase()) continue;
        const expired = end && now >= end, upcoming = start && start > now;
        const external = !expired && !upcoming && url && /^https:\/\//.test(url);
        const state = expired ? '종료' : upcoming ? '시작 전' : external ? '공식 교환 ↗' : '게임 내 교환';
        add({ game:id, kind:'tool', title:code, timing:(date === '??/??' ? '기한 미공개' : '~' + date) + ' · ' + state,
          image:lookup.get(id).image, external:Boolean(external),
          href:external ? url : 'index.html?redeem=' + id + '#redeem-codes' });
      }
      if (found.size) {
        // Some event codes are also an agent's English name (ANASTASYA).
        // The full page already lists character cards beneath its shortcuts.
        if (quick && accepts('character')) for (const row of characters) {
          if (inGame(row.game) && namesOf(row).includes(term)) add(dest(row,game));
        }
        return [...found.values()].slice(0,5);
      }
    }
    if (['리딤', '리딤코드', '코드', '쿠폰', '쿠폰코드', '교환코드'].includes(term)) {
      action('리딤코드', 'index.html' + (game ? '?redeem=' + game : '') + '#redeem-codes');
    }
    const category = categoryFor(term);
    if (category || scheduleTerms.includes(term)) {
      const params = new URLSearchParams();
      const id = category === 'offline' ? '' : game;
      if (id) params.set('schedule', id);
      if (category) params.set('category', category);
      action(category ? calendar[category][0] + ' 일정' : '게임 일정',
        'index.html' + (params.size ? '?' + params : '') + '#calendar-title', 'schedule', id);
    }
    if (/^(?:한정|통합)?(?:가챠|가차|뽑기|확천|반천|천장|픽뚫|픽업|기원|워프|튜닝)(?:계산기?)?$/.test(term) && term !== '픽업') {
      tool('tools/gacha/index.html');
    }
    if (/^(?:아하(?:타임)?(?:속도|spd)?|속도|spd)(?:계산기?)?$/.test(term) && term !== '아하') tool('tools/aha/index.html');
    if (/^(?:육성|돌파)?(?:재료|소재)(?:계산기?)?$/.test(term)) tool('tools/materials/index.html');
    if (['도구', '계산기'].includes(term)) action('게임 도구', 'tools/index.html' + (game ? '?game=' + game : ''));
    if (game) {
      const hub = 'games/' + game + '/index.html';
      if (['캐릭터', '캐릭터도감', '도감'].includes(term) || game === 'zzz' && ['에이전트', '에이전트도감'].includes(term)) action('캐릭터 도감', hub, 'character');
      if (['파티', '조합', '편성', '추천파티', '추천편성'].includes(term)) action('추천 파티', hub + '?view=party', 'party');
      if (['엔드', '엔드컨텐츠', '엔드콘텐츠', '엔드게임'].includes(term)) action('엔드 콘텐츠', 'games/' + game + '/endgame/index.html', 'endgame');
      if (['장비', '역검색', '장비역검색', '무기'].includes(term) || equipmentTerms.get(game)?.has(term)) {
        tool('tools/' + game + '-equipment/index.html');
      }
    } else {
      const gamesForGear = [...equipmentTerms].filter(([, terms]) => terms.has(term));
      if (gamesForGear.length === 1) tool('tools/' + gamesForGear[0][0] + '-equipment/index.html');
    }
    if (inGame('zzz')) {
      if (['보스', '보스도감'].includes(term)) action('보스 도감', 'games/zzz/bosses/index.html', 'boss', 'zzz');
      if (['방부', '방부도감'].includes(term)) action('방부 도감', 'games/zzz/bangboo/index.html', 'bangboo', 'zzz');
    }
    for (const [id, title, short, href] of endgames) {
      const other = endgameNames[href.split('#')[1]] || [];
      if (inGame(id) && [compact(title), compact(short || ''), ...other].includes(term)) action(title, href, 'endgame', id);
    }
    if (quick && accepts('party')) for (const [id,terms] of parties) {
      const alias = inGame(id) && terms.find(name => compact(name) === term);
      if (alias) action(alias + ' · 추천 편성', 'games/' + id + '/index.html?view=party&pq=' + encodeURIComponent(alias), 'party',id);
    }
    for (const phrase of query.ambiguous ? [term,compact(raw)] : [term]) {
      const endings = suffixes.filter(key => phrase.length > key.length && phrase.endsWith(key));
      const detail = detailQuery(phrase);
      if ((!endings.length && !detail) || !(accepts('character') || detail?.bangboo && accepts('bangboo') || accepts('party') && /파티|편성|조합/.test(phrase))) continue;
      const targets = characters.filter(record => phrase !== term || inGame(record.game))
        .map(record => {
          const section = guideTarget(record, phrase, endings);
          // Keep digits belonging to the character in “은랑 LV.999 성혼”.
          if (!detail || section?.rank === 0) return section;
          return guideDetail(record,detail) || section;
        })
        .filter(Boolean).sort((a, b) => a.rank - b.rank);
      for (const item of targets.filter(row => row.rank === targets[0].rank).slice(0, 4)) add(item);
    }
    if (!found.size && accepts('tool') && term.length >= 2 && !/[\u1100-\u1112]/.test(term)) {
      materialNames ??= materials.map(([id,name,count]) => ({ id,name,count,key:compact(name) }));
      const candidates = materialNames.filter(row => inGame(row.id) && (row.key === term ||
        term.length >= 3 && row.key.includes(term)));
      const exact = candidates.filter(row => row.key === term);
      for (const {id,name,count} of (exact.length ? exact : candidates).slice(0,3)) {
        add({ title:name, game:id, kind:'tool', category:'돌파 재료 · '+count+'명', image:lookup.get(id).image,
          href:'tools/materials/index.html?game='+id+'&material='+encodeURIComponent(name) });
      }
    }
    if (!found.size) for (const item of schedules(query, now, 3)) add(item);
    if (quick) {
      gearNames ??= gear.map(([id, name, key, image, category, , , pickupOnly]) => ({
        id, name, names: [compact(name)], key, image, category:pickupOnly ? category + ' · 픽업 정보만' : category,
      }));
      const ranked = [];
      for (const row of records) {
        if (!inGame(row.game)) continue;
        const rank = nameRank(row, term);
        if (rank < 4) ranked.push({ ...dest(row, game), rank });
      }
      for (const {id, name, key, image, category, names} of gearNames) {
        if (!inGame(id)) continue;
        const rank = nameRank({ names }, term);
        if (rank < 4) ranked.push({ title: name, game: id, category, image, rank,
          href: 'tools/' + id + '-equipment/index.html?equipment=' + encodeURIComponent(key) });
      }
      // Exact names, then aliases. A character found by initials is
      // more useful than equipment which happens to start the same way.
      const weight = row => row.kind === 'character' ? [0,2,4,4][row.rank] : 2 * row.rank + 1;
      for (const item of ranked.sort((a,b) => weight(a) - weight(b))) {
        add(item);
        if (found.size >= 5) break;
      }
    }
    return [...found.values()].slice(0, 5);
  }
  return { parse, find, schedules };
}

if (typeof module === 'object' && module.exports) module.exports = archiveFinder;
else window.ArchiveFinder = (directory, normalize, matches) => {
  const data = document.querySelector('[data-search-events]');
  const rows = data ? JSON.parse(data.textContent) : JSON.parse(document.getElementById('game-calendar-data').textContent).events;
  const calendar = window.ArchiveCalendarWindow;
  const finder = archiveFinder(directory, normalize, matches, calendar, rows);
  finder.watch = refresh => {
    let ready = false;
    const codeTimes = (directory.codes || []).flatMap(([, , start, end]) =>
      [start,end].filter(Number.isFinite).map(stamp => ({ start:new Date(stamp).toISOString() })));
    calendar?.watchTimes([...rows,...codeTimes], () => { if (ready) refresh(); });
    ready = true;
  };
  return finder;
};
