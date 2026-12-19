(function (root) {
  'use strict';
  const DAY = 86400000;
  const WEEK = 7 * DAY;
  const KST_OFFSET = 9 * 3600000;
  const TYPES = {
    gacha: '픽업·뽑기',
    event: '인게임 이벤트',
    endgame: '엔드 콘텐츠',
    pass: '패스',
    web: '웹 이벤트',
    login: '누적 출석',
    claim: '접속 보상',
    broadcast: '공식 방송',
    update: '버전 업데이트',
    offline: '국내 공식행사',
  };
  const DEFAULT_TYPES = new Set(['gacha', 'event', 'broadcast', 'update']);
  const FILTER_STORAGE_KEY = 'fluffy-calendar-filters-v1';
  const guidePaths = { hsr: /^guides\/[a-z0-9-]+\/index\.html$/, zzz: /^games\/zzz\/agents\/\d+\/index\.html$/ };
  for (const game of ['genshin', 'nte', 'wuwa', 'silverpalace']) {
    guidePaths[game] = new RegExp('^games/' + game + '/characters/[a-z0-9]+(?:-[a-z0-9]+)*/index\\.html$');
  }
  const battlePath = /^games\/zzz\/bosses\/[a-z0-9-]+\/index\.html#(?:sd|da)-[a-z0-9-]+$/;
  const TYPE_PRIORITY = { gacha: 0, event: 1, endgame: 1, pass: 1, web: 1, login: 2, claim: 2, broadcast: 3, update: 3, offline: 4 };
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stamp = value => Date.parse(value.length === 10 ? value + 'T00:00:00+09:00' : value);
  const kstDate = value => new Date(value + KST_OFFSET);
  const shortDate = value => {
    const date = kstDate(value);
    return (date.getUTCMonth() + 1) + '/' + date.getUTCDate();
  };
  const pct = (value, window) => (value - window.start) / (window.end - window.start) * 100;

  function windowFor(now = Date.now()) {
    const today = stamp(kstDate(now).toISOString().slice(0, 10));
    return { start: today - DAY, today, end: today + 6 * WEEK, now };
  }

  function matchesFilters(event, selectedGames, selectedTypes) {
    return selectedTypes.has(event.type) && (event.type === 'offline' || selectedGames.has(event.game));
  }

  function visible(event, window, selectedGames, selectedTypes) {
    if (event.cancelled || !matchesFilters(event, selectedGames, selectedTypes)) return false;
    const start = stamp(event.start);
    if (start >= window.end) return false;
    if (event.instant) return start >= (event.start.length === 10 ? window.today : window.now);
    if (event.end) return stamp(event.end) > window.now;
    // This round lasts until a named maintenance. Its start is the only
    // dated milestone until the maintenance time is confirmed.
    if (event.type === 'endgame' && event.endUnknown && event.endVersion) return true;
    // A past pickup without a published cutoff belongs in the separately
    // labelled verification section, never among confirmed active banners.
    if (needsReview(event, window)) return true;
    return Boolean(event.endUnknown && (start >= window.today || (event.ongoingAsOf && stamp(event.ongoingAsOf) >= window.today)));
  }

  function needsReview(event, window) {
    return Boolean(event.type === 'gacha' && event.endUnknown && !event.end && !event.instant &&
      stamp(event.start) < window.today && (event.ongoingAsOf || event.checkedAt));
  }

  const deadlineTime = event => event.instant ? stamp(event.start) :
    event.end && !event.endUnknown ? stamp(event.end) : Infinity;

  function compareRows(a, b) {
    return deadlineTime(a) - deadlineTime(b) || TYPE_PRIORITY[a.type] - TYPE_PRIORITY[b.type] ||
      stamp(a.start) - stamp(b.start) || a.id.localeCompare(b.id);
  }

  // The chart uses Sunday–Saturday weeks in Korea. A Sunday 00:00 exclusive
  // cutoff belongs to the previous Saturday, just like a date-only end.
  function weekEnd(now) {
    return windowFor(now).today + (7 - kstDate(now).getUTCDay()) * DAY;
  }

  const isMultiplier = prize => /\d+(?:\.\d+)?배$/.test(prize.name);
  const isLottery = (event, prize) => /추첨|응모권|당첨자/.test([event.title, prize.name, prize.note].join(' '));

  function rewardSummary(events, { now = Date.now(), until = Infinity, games, types } = {}) {
    const limited = [], permanent = [], extras = [], unknown = [];
    const seen = new Set();
    for (const event of events) {
      if (event.cancelled || !event.end || event.instant || event.endEstimated || event.startEstimated ||
          event.endUnknown || event.endPrecision || (games && !games.has(event.game)) ||
          (types && !types.has(event.type)) || !['event','endgame','login','claim','web'].includes(event.type)) continue;
      const start = stamp(event.start), end = stamp(event.end);
      if (!(start <= now && now < end && end <= until)) continue;
      for (const prize of event.rewards || []) {
        const { name, quantity, image } = prize;
        const row = { id: event.id, title: event.title, game: event.game, start, end, name, quantity, image };
        if (isMultiplier(prize) || isLottery(event, prize)) {
          extras.push({ ...row, kind: isMultiplier(prize) ? '배율' : '추첨' });
          continue;
        }
        if (!(Number.isSafeInteger(quantity) && quantity > 0)) {
          unknown.push(row);
          continue;
        }
        // Positive opt-in is required. Paid plans, repeated announcements and
        // unverified rewards never contribute to the gacha budget.
        if (event.type === 'web' || event.end.length === 10 || prize.drawPreview !== true) continue;
        const key = JSON.stringify([event.game, event.id, name]);
        if (seen.has(key)) continue;
        seen.add(key);
        const keep = prize.permanent ?? 0;
        if (!Number.isSafeInteger(keep) || keep < 0 || keep > quantity) continue;
        if (keep) permanent.push({ ...row, quantity: keep });
        if (quantity > keep) limited.push({ ...row, quantity: quantity - keep });
      }
    }
    return { limited, permanent, extras, unknown };
  }

  // Return the last *login window*, not an assumed 23:59 deadline.
  function attendanceDeadline(event) {
    const rule = event.attendance;
    if (event.type !== 'login' || !rule || rule.makeup !== false ||
        !Number.isInteger(rule.days) || rule.days < 2 ||
        !Number.isInteger(rule.resetHourKST) || rule.resetHourKST < 0 || rule.resetHourKST > 23 ||
        !event.end || event.end.length === 10 || event.endUnknown || event.endEstimated || event.endPrecision) return null;
    const end = stamp(event.end);
    const reset = rule.resetHourKST * 3600000;
    const lastReset = windowFor(end - 1 - reset).today + reset;
    const cutoff = lastReset - (rule.days - 2) * DAY;
    if (!(cutoff > stamp(event.start))) return null;
    return { start: Math.max(stamp(event.start), cutoff - DAY), cutoff, days: rule.days };
  }

  function pickupSummary(event, targets) {
    const people = targets.filter(p => p.kind === 'character' || p.characterId || p.agentId || p.guideHref);
    const gear = targets.filter(p => p.kind === 'weapon');
    if (people.length + gear.length !== targets.length || !targets.length) return '';
    const names = people.slice(0, 2).map(p => p.name).join('·') + (people.length > 2 ? ' 외 ' + (people.length - 2) + '명' : '');
    const unit = { hsr: '광추', zzz: 'W-엔진', nte: '아크', silverpalace: '수수께끼' }[event.game] || '무기';
    return [names, gear.length ? unit + ' ' + gear.length + '종' : ''].filter(Boolean).join(' / ') + ' 픽업';
  }

  function groupedRewards(members) {
    const totals = new Map(), extras = new Map(), seen = new Set();
    for (const event of members) {
      for (const prize of event.rewards || []) {
        if (prize.drawPreview !== true || isLottery(event, prize) || isMultiplier(prize) || !Number.isSafeInteger(prize.quantity) || prize.quantity < 1) {
          if (!extras.has(prize.name)) extras.set(prize.name, prize);
          continue;
        }
        const key = JSON.stringify([event.id, prize.name]);
        if (seen.has(key)) continue;
        seen.add(key);
        const total = totals.get(prize.name) || { ...prize, quantity: 0, permanent: 0 };
        total.quantity += prize.quantity;
        total.permanent += prize.permanent || 0;
        totals.set(prize.name, total);
      }
    }
    const sums = [];
    for (const [name, prize] of totals) {
      const { permanent, quantity, ...reward } = prize;
      const partial = extras.delete(name);
      const label = partial ? name + ' (확인분)' : name;
      if (quantity > permanent) sums.push({ ...reward, name: label, quantity: quantity - permanent });
      if (permanent) sums.push({ ...reward, name: name + ' (상시)', quantity: permanent });
    }
    return sums.concat([...extras.values()]);
  }

  function groupEvents(events, today = windowFor().today) {
    const groups = new Map();
    for (const event of events) {
      const start = stamp(event.start);
      const end = event.end ? stamp(event.end) : NaN;
      const confirmedVersion = typeof event.version === 'string' && event.version.trim();
      const canGroup = confirmedVersion && Number.isFinite(start) && Number.isFinite(end) && !event.instant && !event.endUnknown && !event.endEstimated && event.type !== 'offline';
      const startKey = start < today ? 'ongoing' : start;
      const key = canGroup ? 'group:' + JSON.stringify([event.game, confirmedVersion, event.type, startKey, end, ...(event.endPrecision ? [event.endPrecision, event.endDisplay] : [])]) : 'event:' + event.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(event);
    }
    return [...groups].map(([key, members]) => {
      if (members.length === 1) return members[0];
      const representative = members[0];
      const earliest = members.reduce((a, b) => stamp(a.start) <= stamp(b.start) ? a : b);
      const differentStarts = members.some(event => stamp(event.start) !== stamp(earliest.start));
      const pickups = new Map();
      for (const pickup of members.flatMap(event => event.pickups || [])) {
        const existing = pickups.get(pickup.name);
        if (!existing?.image || (!existing.guideHref && pickup.guideHref)) {
          pickups.set(pickup.name, existing ? { ...existing, ...pickup } : pickup);
        }
      }
      let representativeTitle = representative.title;
      if (representative.type === 'gacha') {
        const names = members.map(event => event.pickups?.[0]?.name);
        representativeTitle = pickupSummary(representative, [...pickups.values()]) || (names.every(Boolean)
          ? [...new Set(names)].join(' · ') + ' 픽업'
          : [...new Set(members.map(event => event.title))].join(' · '));
      }
      return {
        ...representative,
        id: key,
        title: representative.version.trim() + ' · ' + members.length + '개 일정',
        representativeTitle,
        start: earliest.start,
        differentStarts,
        endDisplay: members.every(event => event.endDisplay === representative.endDisplay) ? representative.endDisplay : undefined,
        rewards: groupedRewards(members),
        pickups: [...pickups.values()],
        members,
      };
    });
  }

  function position(event, window) {
    const start = stamp(event.start);
    const observedEnd = event.ongoingAsOf && stamp(event.ongoingAsOf) + DAY;
    const end = event.end ? stamp(event.end) : observedEnd || start;
    const point = event.instant || (!event.end && !observedEnd);
    const left = Math.max(0, Math.min(100, pct(start, window)));
    const width = point ? 0 : Math.max(0, pct(Math.min(end, window.end), window) - left);
    return { left, width, point, before: start < window.start, after: end > window.end };
  }

  function weeksFor(window) {
    const weeks = [];
    const firstSunday = window.start - kstDate(window.start).getUTCDay() * DAY;
    for (let sunday = firstSunday; sunday < window.end; sunday += WEEK) {
      // Thursday names the week-year, including the week that contains January 4.
      const thursday = kstDate(sunday + 4 * DAY);
      const year = thursday.getUTCFullYear();
      const number = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / WEEK) + 1;
      const left = pct(Math.max(sunday, window.start), window);
      const width = pct(Math.min(sunday + WEEK, window.end), window) - left;
      weeks.push({ sunday, year, number, left, width, range: weekDate(sunday) + ' ~ ' + weekDate(sunday + 6 * DAY) });
    }
    return weeks;
  }

  function weekDate(value) {
    const date = kstDate(value);
    const numeric = date.toISOString().slice(2, 10).replaceAll('-', '/');
    return numeric + '(' + WEEKDAYS[date.getUTCDay()] + ')';
  }

  function dateText(value, exclusive = false) {
    let time = stamp(value);
    if (exclusive) time -= value.length === 10 ? DAY : 60000;
    const date = kstDate(time);
    const clock = date.toISOString().slice(11, 16);
    return shortDate(time) + (value.length === 10 ? '' : ' ' + clock);
  }

  function endText(event) {
    if (event.endPrecision === 'rotation' && event.end) {
      return dateText(event.end, true) + '까지 · ' + (event.endDisplay || dateText(event.end) + ' 교체');
    }
    const display = event.endDisplay || (event.end ? dateText(event.end, true) : '종료 미공개');
    return event.endEstimated && !display.includes('예상') ? display + ' (예상)' : display;
  }

  function period(event) {
    if (event.instant) return dateText(event.start);
    if (event.type === 'gacha' && event.endUnknown && (event.ongoingAsOf || event.checkedAt)) {
      return dateText(event.start) + ' → 종료 미공개 · ' + dateText(event.ongoingAsOf || event.checkedAt) + ' 확인';
    }
    if (event.differentStarts) return endText(event) + (event.endPrecision === 'rotation' ? '' : ' 종료');
    return dateText(event.start) + ' → ' + endText(event);
  }

  function endAction(event) {
    if (event.type === 'update') return { kind: null, label: '버전 종료' };
    if (event.type === 'claim') return { kind: 'claim', label: '보상 수령 마감' };
    return { kind: 'participate', label: '참여 마감' };
  }

  function deadlinesWithin72h(events, now, games, types) {
    const deadlines = [];
    function add(event, kind, value, label, display) {
      const time = stamp(value);
      if (time > now && time <= now + 3 * DAY) deadlines.push({ event, kind, time, label, display });
    }
    for (const event of events) {
      if (event.cancelled || !matchesFilters(event, games, types)) continue;
      // A server clock with no published UTC offset is a day marker, not a KST alarm.
      if (event.end && !event.instant && !event.endUnknown && !event.endPrecision && !event.endEstimated) {
        const { kind, label } = endAction(event);
        add(event, kind, event.end, label, endText(event));
      }
      if (event.purchaseEnd) {
        add(event, null, event.purchaseEnd, '구매 마감', dateText(event.purchaseEnd, true));
      }
      if (event.webPurchaseEnd) {
        add(event, null, event.webPurchaseEnd, '웹 구매 마감', dateText(event.webPurchaseEnd, true));
      }
      if (event.redemptionEnd) {
        add(event, 'claim', event.redemptionEnd, '코드 입력·보상 수령 마감', redemptionText(event.redemptionEnd));
      }
    }
    return deadlines.sort((a, b) => a.time - b.time || TYPE_PRIORITY[a.event.type] - TYPE_PRIORITY[b.event.type] ||
      a.display.localeCompare(b.display) || a.event.game.localeCompare(b.event.game) ||
      (a.event.version || '').localeCompare(b.event.version || '') || a.label.localeCompare(b.label) ||
      stamp(a.event.start) - stamp(b.event.start) || a.event.id.localeCompare(b.event.id));
  }

  function redemptionText(value) {
    return value.length === 10 ? dateText(value, true) : dateText(value) + ' 전';
  }

  function tomorrowChanges(events, now, games, types) {
    const tomorrow = windowFor(now).today + DAY;
    const rows = new Map();
    const seen = new Set();
    for (const event of events) {
      if (event.cancelled || !matchesFilters(event, games, types)) continue;
      function add(value, action, estimate, exclusive = false) {
        if (!value) return;
        const at = stamp(value) - Number(exclusive);
        if (at < tomorrow || at >= tomorrow + DAY || !Number.isFinite(at)) return;
        const key = [event.game, event.id, action].join('/');
        if (seen.has(key)) return;
        seen.add(key);
        if (!rows.has(event.game)) rows.set(event.game, { confirmed: {}, estimated: {} });
        const counts = rows.get(event.game)[estimate ? 'estimated' : 'confirmed'];
        counts[action] = (counts[action] || 0) + 1;
      }
      if (event.type === 'gacha') add(event.start, '새 픽업', event.startEstimated);
      if (event.type === 'endgame' || event.type === 'update') add(event.start, '교체', event.startEstimated);
      if (event.endPrecision === 'rotation') add(event.end, '교체', event.endEstimated);
      else if (!event.instant && !event.endPrecision && !event.endUnknown) add(event.end, '마감', event.endEstimated, true);
      for (const field of ['redemptionEnd','purchaseEnd','webPurchaseEnd']) add(event[field], '마감', false, true);
    }
    return rows;
  }

  function renderTomorrow(changes, games) {
    if (!changes?.size) return '';
    const label = counts => Object.entries(counts).map(([key, count]) => key + ' ' + count).join(' · ');
    return '<div class="calendar-tomorrow"><strong>내일 바뀌는 일정</strong>' +
      games.filter(game => changes.has(game.id)).map(game => {
        const { confirmed, estimated } = changes.get(game.id);
        const forecast = label(estimated);
        return '<div>' + image(game.image, 22) + '<b>' + esc(game.compact || game.name) + '</b><span>' +
          [label(confirmed), forecast && '(예상) ' + forecast].filter(Boolean).join(' · ') + '</span></div>';
      }).join('') + '</div>';
  }

  function deadlineBundles(entries, today) {
    const byAction = new Map();
    for (const entry of entries) {
      // A purchase or redemption cutoff must not inherit a different play period.
      if (!entry.event.end || entry.time !== stamp(entry.event.end) || entry.kind !== endAction(entry.event).kind) continue;
      const key = JSON.stringify([entry.label, entry.kind]);
      if (!byAction.has(key)) byAction.set(key, []);
      byAction.get(key).push(entry);
    }
    const byEntry = new Map();
    for (const set of byAction.values()) {
      const source = new Map(set.map(entry => [entry.event, entry]));
      for (const item of groupEvents([...source.keys()], today)) {
        if (!item.members) continue;
        const group = item.members.map(event => source.get(event));
        group.forEach((entry, i) => byEntry.set(entry, i ? null : group));
      }
    }
    return entries.map(entry => byEntry.has(entry) ? byEntry.get(entry) : [entry]).filter(Boolean);
  }

  function renderDeadlines(entries, games, today = windowFor().today, changes) {
    const tomorrow = renderTomorrow(changes, games);
    if (!entries.length) return tomorrow + '<p>72시간 내 마감 일정이 없습니다.</p>';
    const days = ['오늘','내일','이후'].map(name => ({ name, count: 0, groups: [] }));
    for (const entry of entries) {
      const day = days[Math.min(2, Math.max(0, Math.floor((entry.time - 1 - today) / DAY)))];
      day.count++;
      let group = day.groups.find(group => group.time === entry.time && group.display === entry.display);
      if (!group) day.groups.push(group = { time:entry.time, display:entry.display, entries:[] });
      group.entries.push(entry);
    }
    function single({ event, kind, label }) {
      const game = games.find(game => game.id === event.game);
      let type = label;
      if (kind === 'claim') type = label.replace(/ 마감$/, '');
      if (kind === 'participate') type = event.type === 'pass' ? '패스 참여 마감' :
        event.redemptionEnd ? '참여 마감' : TYPES[event.type];
      return '<li class="calendar-deadline-item">' + image(game.image, 26) + '<div>' +
        '<button type="button" data-calendar-jump="' + esc(event.id) + '"><strong>' + esc(event.title) +
        '</strong><small>' + esc(game.name) + ' · ' + esc(type) + '</small></button></div></li>';
    }
    function heading({ display, entries }) {
      return '<section class="calendar-deadline-group"><h3>' + esc(display) + '</h3><ul role="list">' +
        deadlineBundles(entries, today).map(bundle => {
          if (bundle.length === 1) return single(bundle[0]);
          const { event } = bundle[0];
          const game = games.find(game => game.id === event.game);
          const name = event.type === 'gacha' ? '픽업' : TYPES[event.type];
          const id = JSON.stringify([event.game,event.version,event.type,stamp(event.start) < today ? 'ongoing' : event.start,bundle[0].kind,bundle[0].time]);
          return '<li><details data-deadline-bundle="' + esc(id) + '"><summary>' + image(game.image, 26) +
            '<span>' + esc(game.compact || game.name) + ' · ' + esc(name) + ' ' + bundle.length + '건</span></summary><ul role="list">' +
            bundle.map(single).join('') + '</ul></details></li>';
        }).join('') + '</ul></section>';
    }
    return days.filter(day => day.count).map(day =>
      '<details class="calendar-deadline-day" data-deadline-day="' + day.name + '"><summary>' + day.name +
      ' · ' + day.count + '건 <small>' + esc(day.groups[0].display) + '부터</small></summary>' +
      day.groups.map(heading).join('') + '</details>').join('') + tomorrow;
  }

  function todayLine(header = false) {
    return '<span class="calendar-today" aria-hidden="true">' + (header ? '<span class="calendar-today-label">오늘</span>' : '') + '</span>';
  }

  function versionInWeek(timeline, sunday) {
    const before = timeline.findLast(entry => entry.time < sunday);
    const transitions = timeline.filter(entry => entry.time >= sunday && entry.time < sunday + WEEK);
    if (transitions.length) return [before, ...transitions].filter(Boolean).map(entry => entry.version).join(' → ');
    if (!before) return '';
    return before.unknown ? '미정' : before.version + (before.estimated ? ' (예상)' : '');
  }

  function versionStamp(value) {
    if (!value) return NaN;
    const kst = value.length > 10 && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value + '+09:00' : value;
    return stamp(kst);
  }

  function renderWeeks(weeks, games = [], versionTimeline = {}) {
    const timelines = games.map(game => {
      const entries = (versionTimeline[game.id] || []).map(entry => ({ ...entry, time: versionStamp(entry.start) }))
        .filter(entry => entry.version && Number.isFinite(entry.time)).sort((a, b) => a.time - b.time);
      const last = entries.at(-1);
      const end = versionStamp(last?.end);
      if (last && end > last.time) entries.push({ version: last.endEstimated ? '종료 예상' : '미정', time: end, unknown: true });
      return { name: game.name, entries };
    });
    return weeks.map(week => {
      const label = week.year + '년 W' + week.number;
      const versionLines = timelines.flatMap(({ name, entries }) => {
        const version = versionInWeek(entries, week.sunday);
        return version ? [name + ' : ' + version] : [];
      });
      const versions = versionLines.length
        ? '<span class="calendar-week-versions">' + versionLines.map(line => '<span class="calendar-week-version">' + esc(line) + '</span>').join('') + '</span>'
        : '';
      const announcement = [label, week.range, ...versionLines].map(esc).join(', ');
      return '<button type="button" class="calendar-week" data-calendar-week="' + week.sunday + '" aria-label="' + announcement + '" aria-expanded="false" style="--left:' + week.left + '%;--width:' + week.width + '%">' +
        '<span class="calendar-week-label" aria-hidden="true"><span class="calendar-week-year">' + week.year + '</span><span class="calendar-week-number">W' + week.number + '</span></span>' +
        '<span class="calendar-week-range" aria-hidden="true"><span class="calendar-week-date">' + week.range + '</span>' + versions + '</span></button>';
    }).join('') + todayLine(true);
  }

  function image(path, size) {
    return path ? '<img src="' + esc(path) + '" width="' + size + '" height="' + size + '" alt="" loading="lazy">' : '';
  }

  function rewardItems(event, limit) {
    const rewards = event.rewards || [];
    return rewards.slice(0, limit ?? rewards.length).map(reward => {
      const amount = reward.quantity?.toLocaleString('ko-KR');
      const quantity = amount != null
        ? ' <b>× ' + esc(amount) + '</b>' + (reward.permanent ? ' (상시 ' + esc(reward.permanent) + ' 포함)' : '')
        : isMultiplier(reward) ? '' : ' <span class="calendar-reward-unknown">' + (isLottery(event, reward) ? '추첨' : '수량 미확인') + '</span>';
      const note = limit == null && reward.note ? '<small>' + esc(reward.note) + '</small>' : '';
      return '<span class="calendar-reward">' + image(reward.image, 32) + '<span>' + esc(reward.name) + quantity + note + '</span></span>';
    }).join('');
  }

  function dDay(event, window = windowFor()) {
    if (!event?.end || event.instant || event.endUnknown || event.endEstimated || event.endPrecision) return '';
    const endTime = stamp(event.end);
    if (!Number.isFinite(endTime) || endTime <= window.now) return '';
    const lastInstant = endTime - (event.end.length === 10 ? DAY : 60000);
    const lastDay = stamp(kstDate(lastInstant).toISOString().slice(0, 10));
    const days = Math.round((lastDay - window.today) / DAY);
    if (days < 0 || days > 3) return '';
    return days === 0 ? 'D-Day' : 'D-' + days;
  }

  function dDayBadge(event, window) {
    const label = dDay(event, window);
    return label ? '<span class="calendar-dday">' + label + '</span>' : '';
  }

  function readFilters(storage, validGames, validTypes) {
    if (!storage) return null;
    try {
      const raw = storage.getItem(FILTER_STORAGE_KEY);
      if (raw == null) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      if (!Array.isArray(parsed.games) || !Array.isArray(parsed.types)) return null;
      if (!parsed.games.every(id => typeof id === 'string' && validGames.has(id))) return null;
      if (!parsed.types.every(id => typeof id === 'string' && validTypes.has(id))) return null;
      const games = new Set(parsed.games);
      // A previously saved all-games selection should include newly added games.
      if (parsed.allGames === true || (parsed.allGames == null && games.size === 5 &&
        ['hsr', 'zzz', 'genshin', 'nte', 'wuwa'].every(id => games.has(id)))) {
        return { games: new Set(validGames), types: new Set(parsed.types) };
      }
      return { games, types: new Set(parsed.types) };
    } catch {
      return null;
    }
  }

  function saveFilters(storage, selectedGames, selectedTypes, validGames) {
    if (!storage) return;
    try {
      storage.setItem(FILTER_STORAGE_KEY, JSON.stringify({
        games: [...selectedGames],
        allGames: validGames ? selectedGames.size === validGames.size : undefined,
        types: [...selectedTypes],
      }));
    } catch { /* Ignore storage quota or privacy restrictions. */ }
  }

  function pickupItems(event, showNames = false) {
    const items = [];
    const pictures = new Set();
    for (const pickup of event.pickups || []) {
      if (!showNames && (!pickup.image || pictures.has(pickup.image))) continue;
      pictures.add(pickup.image);
      const inner = image(pickup.image, showNames ? 44 : 28) + (showNames ? '<span>' + esc(pickup.name) + '</span>' : '');
      if (showNames && typeof pickup.guideHref === 'string' && guidePaths[event.game]?.test(pickup.guideHref)) {
        items.push('<a class="calendar-pickup calendar-pickup-link" href="' + esc(pickup.guideHref) + '">' + inner + '</a>');
      } else {
        items.push('<span class="calendar-pickup">' + inner + '</span>');
      }
    }
    return items.join('');
  }

  function inlineRewards(event) {
    const extra = (event.rewards?.length || 0) - 3;
    return rewardItems(event, 3) + (extra > 0 ? '<span class="calendar-reward-extra">+' + extra + '</span>' : '');
  }

  function renderRow(event, window, games) {
    const pos = position(event, window);
    const game = games.find(g => g.id === event.game);
    const rewardCount = event.rewards?.length || 0;
    const types = (event.types || [event.type]).map(type => TYPES[type]).join(' · ');
    const deadline = dDay(event, window);
    const label = [game.name, types, event.title, event.representativeTitle, period(event), deadline].filter(Boolean).map(esc).join(' · ');
    const lastCheck = event.ongoingAsOf || event.checkedAt;
    const brief = event.instant ? dateText(event.start) + (event.type === 'update' ? ' 업데이트' : ' 방송') :
      event.endUnknown && !event.endDisplay ? '종료 미공개' + (lastCheck ? ' · ' + dateText(lastCheck) + ' 확인' : '') : endText(event);
    const content = '<span class="calendar-bar-content"><span class="calendar-bar-heading"><span class="calendar-bar-game">' + image(game.image, 22) + '</span>' +
      '<span class="calendar-bar-title">' + esc(event.representativeTitle || event.title) + '</span>' +
      (event.members ? '<span class="calendar-group-count">' + esc(event.title) + '</span>' : '') +
      '</span><span class="calendar-bar-meta">' + dDayBadge(event, window) + '<span class="calendar-bar-period">' + esc(period(event)) + '</span>' +
      '<span class="calendar-bar-cutoff">' + esc(brief) + '</span>' +
      (event.pickups?.length ? '<span class="calendar-banner">' + pickupItems(event) + '</span>' : '') +
      (rewardCount || event.members?.some(m => m.rewards?.length)
          ? '<span class="calendar-rewards">' + inlineRewards(event) + '</span>' : '') + '</span></span>';
    const classes = ['calendar-bar', pos.point && 'is-point', event.endUnknown && 'is-unknown'].filter(Boolean).join(' ');
    return '<article class="calendar-row"' + (pos.left + pos.width < 12 ? ' data-early' : '') + ' data-calendar-row="' + esc(event.id) + '" data-game="' + esc(event.game) + '" data-kind="' + esc(event.type) + '">' +
      '<div class="calendar-track" style="--left:' + pos.left + '%;--width:' + pos.width + '%">' + todayLine() +
      '<button type="button" class="' + classes + '" data-calendar-event="' + esc(event.id) + '" aria-label="' + label + '" aria-expanded="false" aria-controls="calendar-tooltip">' +
      '<span class="calendar-duration" aria-hidden="true">' +
      (pos.before && !pos.point ? '<span class="bar-edge" aria-hidden="true">‹</span>' : '') +
      (pos.after ? '<span class="bar-edge end" aria-hidden="true">›</span>' : '') + '</span>' + content + '</button></div></article>';
  }

  function renderDetails(event, games, window) {
    const game = games.find(g => g.id === event.game);
    const headingClass = event.members ? 'calendar-tooltip-heading calendar-tooltip-group-heading' : 'calendar-tooltip-heading';
    const badge = window ? dDayBadge(event, window) : '';
    const header = '<div class="' + headingClass + '">' + image(game.image, 28) +
      '<div><small>' + esc(game.name) + ' · ' + TYPES[event.type] + '</small><strong>' + esc(event.title) + '</strong></div></div>' +
      '<p class="calendar-tooltip-period">' + badge + esc(period(event)) + '</p>';
    const pickups = event.pickups?.length ? '<div class="calendar-tooltip-pickups"><strong>픽업 대상</strong><div>' + pickupItems(event, true) + '</div></div>' : '';
    function share(member) {
      return '<button type="button" class="calendar-share" data-calendar-share="' + esc(member.id) +
        '" aria-label="' + esc(member.title) + ' 링크 복사">링크 복사</button>';
    }
    const close = '<button class="calendar-close" type="button" data-calendar-close aria-label="일정 상세 닫기">×</button>';
    if (!event.members) return close + '<article data-calendar-member="' + esc(event.id) + '">' + header + pickups +
      locationAndRewards(event, window) + share(event) + '</article>';
    return close + '<div class="calendar-tooltip-group">' + header +
      event.members.map(member => '<article class="calendar-tooltip-entry" data-calendar-member="' + esc(member.id) +
        '" data-kind="' + esc(member.type) + '"><strong>' + esc(member.title) + '</strong>' +
        '<p class="calendar-tooltip-period">' + esc(period(member)) + '</p>' +
        (member.pickups?.length ? '<div class="calendar-tooltip-pickups"><div>' + pickupItems(member, true) + '</div></div>' : '') +
        locationAndRewards(member, window) + share(member) + '</article>').join('') + '</div>';
  }

  function locationAndRewards(event, window) {
    const location = event.location ? '<p>' + esc(event.location) + '</p>' : '';
    const purchase = event.purchaseDisplay ? '<p>구매 마감 ' + esc(event.purchaseDisplay) + '</p>'
      : event.purchaseEnd ? '<p>구매 마감 ' + esc(dateText(event.purchaseEnd, true)) +
      (event.webPurchaseEnd ? ' · 웹 구매 ' + esc(dateText(event.webPurchaseEnd, true)) : '') + '</p>' : '';
    const redemption = event.redemptionEnd ? '<p>코드 입력·보상 수령 마감 ' + esc(redemptionText(event.redemptionEnd)) + '</p>' : '';
    const battles = event.game === 'zzz' && event.type === 'endgame' ? (event.battles || []).filter(battle => battlePath.test(battle.href)) : [];
    const battleLinks = battles.length ? '<div class="calendar-tooltip-pickups"><strong>이번 회차 보스</strong><div>' +
      battles.map(battle => '<a class="calendar-battle-link" href="' + esc(battle.href) + '">' +
        esc(battle.label) + ' · ' + esc(battle.boss) + '</a>').join('') + '</div></div>' : '';
    const mode = event.endgameMode;
    const guide = event.type === 'endgame' && ['hsr', 'genshin', 'wuwa', 'nte', 'silverpalace'].includes(event.game) &&
      typeof mode === 'string' && /^[a-z]+$/.test(mode) && /^[a-z0-9-]+$/.test(event.id)
      ? '<a class="calendar-battle-link" href="games/' + event.game + '/endgame/index.html?round=' +
        event.id + '#' + mode + '">회차 공략 ↗</a>' : '';
    const now = window?.now ?? Date.now();
    const eligible = ['login', 'event', 'claim'].includes(event.type) || (event.type === 'endgame' && (guide || battleLinks));
    const preview = eligible && event.drawPreview && event.end && ['hsr', 'zzz', 'genshin', 'wuwa', 'nte', 'silverpalace'].includes(event.game) &&
        /^[a-z0-9-]+$/.test(event.id) && typeof event.start === 'string' && stamp(event.start) <= now && stamp(event.end) > now
      ? '<a class="calendar-reward-link" data-preview-for="' + event.id + '" href="tools/gacha/index.html?game=' +
        event.game + '&amp;event=' + event.id + '#draw-rewards">보상 미리 계산 →</a>' : '';
    const attendance = attendanceDeadline(event);
    const attendanceHint = attendance ? '<p class="calendar-attendance">' + attendance.days + '일 출석 · 첫 로그인 ' +
      esc(dateText(new Date(attendance.cutoff).toISOString(), true)) + '까지' +
      (now >= attendance.cutoff ? ' (시작 기한 지남)' : '') + '</p>' : '';
    return location + purchase + redemption + attendanceHint + battleLinks + guide + preview + (event.rewards?.length
      ? '<div class="calendar-tooltip-rewards"><strong>보상</strong><div class="calendar-rewards">' + rewardItems(event) + '</div></div>'
      : event.type === 'endgame' ? '<p class="calendar-tooltip-period">보상 미확인</p>' : '');
  }

  function pointerPassage({ clientX, clientY }, destination) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const horizontal = clientY >= destination.top && clientY <= destination.bottom;
    const from = horizontal ? clientX : clientY;
    const across = horizontal ? clientY : clientX;
    const near = horizontal ? destination.left : destination.top;
    const far = horizontal ? destination.right : destination.bottom;
    if (from >= near && from <= far) return null;
    const edge = from < near ? near : far;
    return {
      horizontal, from, across, edge,
      min: horizontal ? destination.top : destination.left,
      max: horizontal ? destination.bottom : destination.right,
    };
  }

  function inPointerPassage(passage, { clientX, clientY }) {
    const along = passage.horizontal ? clientX : clientY;
    const across = passage.horizontal ? clientY : clientX;
    const direction = Math.sign(passage.edge - passage.from);
    const progress = (along - passage.from) * direction;
    const distance = Math.abs(passage.edge - passage.from);
    if (progress < -2 || progress > distance + 8) return false;
    const fraction = Math.max(0, Math.min(1, progress / distance));
    const left = passage.across + (passage.min - passage.across) * fraction;
    const right = passage.across + (passage.max - passage.across) * fraction;
    return across >= left - 8 && across <= right + 8;
  }

  function mount(section, data, options = {}) {
    const games = [...section.querySelectorAll('[data-calendar-game]')];
    const types = [...section.querySelectorAll('[data-calendar-type]')];
    const resetButton = section.querySelector('[data-calendar-reset]');
    const rows = section.querySelector('[data-calendar-rows]');
    const axis = section.querySelector('[data-calendar-axis]');
    const scroll = section.querySelector('.calendar-scroll');
    const tooltip = section.querySelector('[data-calendar-tooltip]');
    const storage = 'storage' in options ? options.storage : (() => { try { return root.localStorage; } catch { return null; } })();
    const deadlinePanel = section.querySelector('[data-calendar-deadlines]');
    const deadlineList = section.querySelector('[data-calendar-deadline-list]');
    const deadlineCount = section.querySelector('[data-calendar-deadline-count]');
    const notice = section.querySelector('[data-calendar-notice]');
    const visibleModes = ['list', 'chart'].map(mode => section.querySelector('[data-calendar-view="' + mode + '"]'));
    const compact = root.matchMedia?.('(max-width: 680px)');
    let deadlineMarkup, refreshTimer;
    deadlinePanel?.addEventListener('toggle', () => {
      if (deadlinePanel.open) render();
    });
    const validGames = new Set(games.map(button => button.dataset.calendarGame));
    const validTypes = new Set(types.map(button => button.dataset.calendarType));
    const selected = (buttons, key) => new Set(buttons.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset[key]));
    let rowById;
    let currentWindow;
    let signature;
    let axisStart;
    let axisMarkup;
    let weeks;
    let activeTrigger;
    let dismissedTrigger;
    let lastPointer, dismissedAt;
    let sticky = false;
    let closeTimer;
    let passage;
    let suppressedWeek;

    function isDefaultFilters(gameFilter, typeFilter) {
      return gameFilter.size === validGames.size &&
        typeFilter.size === DEFAULT_TYPES.size &&
        [...DEFAULT_TYPES].every(type => typeFilter.has(type));
    }

    function applyFilterState(gameSet, typeSet) {
      for (const button of games) button.setAttribute('aria-pressed', String(gameSet.has(button.dataset.calendarGame)));
      for (const button of types) button.setAttribute('aria-pressed', String(typeSet.has(button.dataset.calendarType)));
    }

    const restored = readFilters(storage, validGames, validTypes);
    if (restored) applyFilterState(restored.games, restored.types);
    const query = key => new URLSearchParams(root.location?.search || '').get(key);
    const eventById = new Map(data.events.map(event => [event.id, event]));
    const linkedGame = query('schedule');
    if (validGames.has(linkedGame) && !query('calendarEvent')) applyFilterState(new Set([linkedGame]), restored?.types || DEFAULT_TYPES);
    let linkedId = query('calendarEvent');
    let chosenMode, returnTarget, lastViewed, chartLeft = 0;
    const tools = root.ArchiveCalendarTools?.mount(section, data, {
      stamp, period, types: TYPES, matchesFilters, rewardSummary, weekEnd, compareRows,
    });
    function updateView(mode) {
      const list = mode === 'list';
      const anchor = firstVisible();
      if (scroll.dataset.mode === 'chart') chartLeft = scroll.scrollLeft || 0;
      scroll.dataset.mode = mode;
      if (!list) scroll.scrollLeft = chartLeft;
      visibleModes.forEach(button => button?.setAttribute('aria-pressed', String(button.dataset.calendarView === mode)));
      tools?.measure();
      restorePosition(anchor);
      if (activeTrigger) reposition();
    }
    visibleModes.forEach(button => button?.addEventListener('click', () => {
      chosenMode = button.dataset.calendarView;
      updateView(chosenMode);
    }));
    compact?.addEventListener?.('change', () => {
      if (!chosenMode) updateView(compact.matches ? 'list' : 'chart');
    });
    updateView(compact?.matches ? 'list' : 'chart');

    function clearLinkedGame() {
      linkedId = null;
      returnTarget = undefined;
      if (!query('schedule') && !query('calendarEvent')) return;
      try {
        const url = new URL(root.location.href);
        url.searchParams.delete('schedule');
        url.searchParams.delete('calendarEvent');
        root.history.replaceState(root.history.state, '', url);
      } catch { /* file: */ }
    }

    function shareUrl(id) {
      const url = new URL(root.location.protocol === 'file:' ? 'https://pasame.github.io/fluffy-archive/' : root.location.href);
      url.search = new URLSearchParams({ calendarEvent:id });
      url.hash = 'calendar-title';
      return url.href;
    }

    function findTrigger(id) {
      return [...rows.querySelectorAll('[data-calendar-event]')].find(button => {
        const row = rowById?.get(button.dataset.calendarEvent);
        return row && (row.id === id || row.members?.some(item => item.id === id));
      });
    }

    function rowAnchor(button) {
      if (!button) return;
      const row = rowById?.get(button.dataset.calendarEvent);
      if (!row) return;
      const first = row.members?.[0] || row;
      return { id:first.id, time:deadlineTime(row), top:button.getBoundingClientRect().top - scroll.getBoundingClientRect().top };
    }

    function firstVisible() {
      if (!rowById || !scroll.getBoundingClientRect) return;
      const top = scroll.getBoundingClientRect().top + (axis.offsetHeight || 0);
      return rowAnchor([...rows.querySelectorAll('[data-calendar-event]')].find(button => button.getBoundingClientRect().bottom > top + 2));
    }

    function restorePosition(anchor, focus = false) {
      if (!anchor) return;
      const buttons = [...rows.querySelectorAll('[data-calendar-event]')];
      const next = findTrigger(anchor.id) || buttons.find(button =>
        deadlineTime(rowById.get(button.dataset.calendarEvent)) >= anchor.time) || buttons.at(-1);
      if (next) {
        const desired = Math.max((axis.offsetHeight || 0) + 1, anchor.top);
        scroll.scrollTop += next.getBoundingClientRect().top - scroll.getBoundingClientRect().top - desired;
      }
      if (focus) (next || scroll).focus?.({ preventScroll:true });
      return next;
    }

    function openLinked() {
      if (!linkedId) return;
      const trigger = findTrigger(linkedId);
      if (!trigger) {
        notice?.scrollIntoView?.({ block:'center' });
        return;
      }
      const member = eventById.get(linkedId);
      trigger.scrollIntoView({ block:'center', inline:'nearest', behavior:'instant' });
      showDetails(trigger, true);
      const target = [...tooltip.querySelectorAll('[data-calendar-member]')].find(el => el.dataset.calendarMember === member.id);
      if (target) {
        target.dataset.highlighted = '';
        tooltip.scrollTop += target.getBoundingClientRect().top - tooltip.getBoundingClientRect().top - 44;
        target.tabIndex = -1;
        target.focus({preventScroll:true});
      }
    }
    function returnFromLink(focus = true) {
      const source = returnTarget;
      const anchor = activeTrigger;
      const id = linkedId;
      hideDetails();
      if (id) {
        clearLinkedGame();
        render();
      }
      if (!focus) return;
      const target = source?.isConnected ? source : anchor?.isConnected ? anchor : scroll;
      dismissedTrigger = target;
      target.focus?.({preventScroll:true});
      target.scrollIntoView?.({block:'nearest', inline:'nearest', behavior:'instant'});
    }
    deadlineList?.addEventListener('click', event => {
      const button = event.target.closest('[data-calendar-jump]');
      if (!button) return;
      returnTarget = button;
      linkedId = button.dataset.calendarJump;
      render();
      openLinked();
    });
    notice?.addEventListener('click', event => {
      if (event.target.closest('[data-calendar-return]')) returnFromLink();
    });
    tooltip.addEventListener('click', async event => {
      if (event.target.closest('[data-calendar-close]')) return returnFromLink();
      const button = event.target.closest('[data-calendar-share]');
      if (button) {
        const url = shareUrl(button.dataset.calendarShare);
        try {
          await root.navigator.clipboard.writeText(url);
          button.textContent = '복사됨';
          root.setTimeout(() => { button.textContent = '링크 복사'; }, 1800);
        } catch {
          const field = root.document.createElement('input');
          field.readOnly = true;
          field.value = url;
          field.setAttribute('aria-label', '일정 링크');
          button.after(field);
          field.focus();
          field.select();
        }
        return;
      }
      if (!event.target.closest('a') || !activeTrigger) return;
      const anchor = rowAnchor(activeTrigger);
      anchor.id = event.target.closest('[data-calendar-member]')?.dataset.calendarMember || anchor.id;
      try {
        root.history.replaceState({ ...root.history.state, calendarReturn:{ ...anchor, mode:scroll.dataset.mode, left:scroll.scrollLeft } }, '');
      } catch { /* No history support on some file URLs. */ }
    });

    function positionPopup(anchor, popup, prefix) {
      const size = popup.getBoundingClientRect();
      const viewportWidth = root.document?.documentElement?.clientWidth || root.innerWidth;
      const x = Math.max(8, Math.min(anchor.left, viewportWidth - size.width - 8));
      const below = anchor.bottom + 8;
      const maxTop = root.innerHeight - size.height - 8;
      const y = Math.max(8, Math.min(below <= maxTop ? below : anchor.top - size.height - 8, maxTop));
      popup.style.setProperty('--' + prefix + '-x', x + 'px');
      popup.style.setProperty('--' + prefix + '-y', y + 'px');
    }

    function positionWeek(button) {
      positionPopup(button.getBoundingClientRect(), button.querySelector('.calendar-week-range'), 'week-popup');
    }

    function dismissWeeks(except) {
      for (const week of axis.querySelectorAll('[aria-expanded="true"], [data-calendar-week]:focus, [data-calendar-week]:hover')) {
        if (week === except) continue;
        week.setAttribute('aria-expanded', 'false');
        week.dataset.dismissed = '';
      }
    }

    function showWeek(week) {
      if ('dismissed' in week.dataset) return;
      dismissWeeks(week);
      if (activeTrigger) {
        dismissedTrigger = activeTrigger;
        const restoreFocus = tooltip.contains(root.document?.activeElement);
        hideDetails();
        if (restoreFocus) dismissedTrigger.focus({ preventScroll: true });
      }
      positionWeek(week);
    }

    function reposition() {
      for (const button of axis.querySelectorAll('[aria-expanded="true"], [data-calendar-week]:hover, [data-calendar-week]:focus-visible')) positionWeek(button);
      if (!activeTrigger) return;
      const anchor = activeTrigger.getBoundingClientRect();
      const bounds = scroll.getBoundingClientRect();
      if (anchor.bottom < Math.max(0, bounds.top) || anchor.top > Math.min(root.innerHeight, bounds.bottom) ||
          anchor.right < Math.max(0, bounds.left) || anchor.left > Math.min(root.innerWidth, bounds.right)) {
        hideDetails();
        return;
      }
      positionPopup(anchor, tooltip, 'tooltip');
    }

    function hideDetails() {
      stopTravel();
      activeTrigger?.setAttribute('aria-expanded', 'false');
      activeTrigger = undefined;
      sticky = false;
      tooltip.hidden = true;
    }

    // Focus may arrive while the browser is still scrolling in two nested
    // viewports. Finish that reveal before measuring the popup anchor.
    function revealFocused(trigger) {
      const rect = trigger.getBoundingClientRect();
      const bounds = scroll.getBoundingClientRect();
      if (rect.top < Math.max(0, bounds.top) || rect.bottom > Math.min(root.innerHeight, bounds.bottom)) {
        trigger.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
    }

    function showDetails(trigger, pin = false) {
      if (!pin && trigger === dismissedTrigger) return;
      dismissWeeks();
      stopTravel();
      if (trigger !== activeTrigger) {
        activeTrigger?.setAttribute('aria-expanded', 'false');
        activeTrigger = trigger;
        trigger.setAttribute('aria-expanded', 'true');
        tooltip.innerHTML = renderDetails(rowById.get(trigger.dataset.calendarEvent), data.games, currentWindow);
        lastViewed = rowAnchor(trigger);
        tooltip.scrollTop = 0;
      }
      sticky = pin;
      tooltip.hidden = false;
      reposition();
    }

    function stopTravel() {
      root.clearTimeout(closeTimer);
      passage = undefined;
    }

    function detailHeld() {
      return sticky || tooltip.contains(root.document?.activeElement || null) || activeTrigger?.matches(':focus-visible');
    }

    function closeSoon() {
      stopTravel();
      if (activeTrigger && !detailHeld()) closeTimer = root.setTimeout(hideDetails, 160);
    }

    function travelTo(event, destination) {
      stopTravel();
      if (!activeTrigger || detailHeld() || event.pointerType === 'touch') return;
      const next = event.relatedTarget;
      if (next && destination.contains(next)) return;
      // Keep the popup while the pointer crosses the gap toward its facing edge.
      passage = next && pointerPassage(event, destination.getBoundingClientRect());
      if (!passage) closeSoon();
    }

    function hoverWeek(event) {
      if (stillUnderPopup(event)) return false;
      const week = event.target.closest?.('[data-calendar-week]');
      if (!week || event.pointerType === 'touch' || week.contains(event.relatedTarget || null)) return false;
      if (activeTrigger && (detailHeld() || (passage && inPointerPassage(passage, event)))) {
        week.dataset.dismissed = '';
        suppressedWeek = week;
      } else {
        if (suppressedWeek === week) {
          delete week.dataset.dismissed;
          suppressedWeek = undefined;
        }
        showWeek(week);
      }
      return true;
    }

    // Hiding a popup can cause pointerover on the row underneath even if the
    // pointer never moved. Do not reopen either popup after an Escape press.
    function stillUnderPopup(event) {
      if (!dismissedAt) return false;
      if (Math.abs(event.clientX-dismissedAt.x)<1 && Math.abs(event.clientY-dismissedAt.y)<1) return true;
      dismissedAt = null;
      return false;
    }
    function hoverRow(event) {
      if (stillUnderPopup(event)) return false;
      const trigger = event.target.closest?.('[data-calendar-event]');
      if (!trigger || event.pointerType === 'touch' || trigger.contains(event.relatedTarget || null)) return false;
      if (trigger === activeTrigger) stopTravel();
      else if (activeTrigger && (detailHeld() || (passage && inPointerPassage(passage, event)))) return true;
      dismissedTrigger = undefined;
      if (!sticky) showDetails(trigger);
      return true;
    }

    function render() {
      const window = windowFor();
      currentWindow = window;
      const gameFilter = selected(games, 'calendarGame');
      const typeFilter = selected(types, 'calendarType');
      const entries = deadlinePanel ? deadlinesWithin72h(data.events, window.now, gameFilter, typeFilter) : [];
      if (deadlineCount) {
        const count = entries.length + '건' + (entries.length ? ' · ' + entries[0].display + '부터' : '');
        if (deadlineCount.textContent !== count) deadlineCount.textContent = count;
      }
      if (deadlinePanel?.open) {
        const markup = renderDeadlines(entries, data.games, window.today, tomorrowChanges(data.events, window.now, gameFilter, typeFilter));
        if (markup !== deadlineMarkup) {
          const focused = root.document.activeElement;
          const keys = node => node.dataset.deadlineDay || node.dataset.deadlineBundle;
          const opened = new Set([...deadlineList.querySelectorAll('details[open]')].map(keys));
          deadlineList.innerHTML = markup;
          for (const el of deadlineList.querySelectorAll('details')) el.open = opened.has(keys(el));
          if (focused?.dataset.calendarJump && !focused.isConnected) {
            const replacement = [...deadlineList.querySelectorAll('[data-calendar-jump]')].find(el => el.dataset.calendarJump === focused.dataset.calendarJump);
            (replacement || deadlinePanel.querySelector('summary')).focus({preventScroll:true});
          }
          deadlineMarkup = markup;
        }
      }
      if (resetButton) resetButton.hidden = isDefaultFilters(gameFilter, typeFilter);
      const events = data.events.filter(event => visible(event, window, gameFilter, typeFilter));
      tools?.update(events, gameFilter, window, typeFilter);
      const target = eventById.get(linkedId);
      const temporary = target && !events.includes(target);
      if (temporary) events.push(target);
      if (notice) {
        notice.hidden = !linkedId;
        const past = target && deadlineTime(target) <= window.now;
        const message = !target ? '일정을 찾을 수 없습니다.' : target.cancelled ? '취소된 일정' :
          past ? (target.redemptionEnd && stamp(target.redemptionEnd) > window.now ? '참여 종료 · 수령 가능' : '지난 일정') :
          temporary ? '공유 일정만 추가로 표시 중' : '선택한 일정';
        const text = esc(message) + ' <button type="button" data-calendar-return>목록으로</button>';
        if (linkedId && notice.innerHTML !== text) notice.innerHTML = text;
      }
      const items = groupEvents(events, window.today).sort(compareRows);
      if (axisStart !== window.start) {
        axisStart = window.start;
        weeks = weeksFor(window);
        const grid = weeks.filter(week => week.left > 0).map(week => {
          const before = 'calc(' + week.left + '% - .5px)';
          const after = 'calc(' + week.left + '% + .5px)';
          return 'linear-gradient(to right, transparent ' + before + ', var(--line) ' + before + ' ' + after + ', transparent ' + after + ')';
        }).join(', ');
        scroll.style.setProperty('--today', pct(window.today, window) + '%');
        scroll.style.setProperty('--calendar-grid', grid);
      }
      const nextAxisMarkup = renderWeeks(weeks, data.games.filter(game => gameFilter.has(game.id)), data.versionTimeline);
      if (axisMarkup !== nextAxisMarkup) {
        const focusedWeek = root.document?.activeElement?.dataset.calendarWeek;
        axis.innerHTML = nextAxisMarkup;
        axisMarkup = nextAxisMarkup;
        if (focusedWeek) {
          const replacement = [...axis.querySelectorAll('[data-calendar-week]')].find(button => button.dataset.calendarWeek === focusedWeek);
          (replacement || scroll).focus({ preventScroll: true });
        }
      }
      section.querySelector('[data-calendar-range]').textContent = shortDate(window.today) + '–' + shortDate(window.end - DAY) + ' · 한국 시간';
      const grouped = items.filter(item => item.members).length;
      section.querySelector('[data-calendar-count]').textContent = events.length + '개 일정' +
        (grouped ? ' · ' + items.length + '개 막대 (묶음 ' + grouped + '개)' : '');
      const nextSignature = JSON.stringify([window.start, items.map(item => item.members?.map(member => member.id) || item.id)]);
      if (nextSignature !== signature) {
        const focused = root.document?.activeElement;
        const pinned = tooltip.contains(focused) || sticky;
        const current = rowAnchor(focused?.dataset?.calendarEvent ? focused : activeTrigger);
        const anchor = current || (scroll.scrollTop > 0 ? firstVisible() || lastViewed : null);
        hideDetails();
        rowById = new Map(items.map(item => [item.id, item]));
        const needsCheck = items.filter(item => needsReview(item, window));
        const main = items.filter(item => !needsReview(item, window));
        rows.innerHTML = main.map(item => renderRow(item, window, data.games)).join('') +
          (needsCheck.length ? '<div class="calendar-recheck"><strong>종료 미공개 · 재확인 필요</strong>' +
            needsCheck.map(item => renderRow(item, window, data.games)).join('') + '</div>' : '');
        signature = nextSignature;
        const restored = restorePosition(anchor, Boolean(focused?.dataset?.calendarEvent || pinned));
        if (pinned && restored && findTrigger(anchor.id) === restored) showDetails(restored, true);
      }
      section.querySelector('[data-calendar-empty]').hidden = events.length > 0;
      section.querySelector('[data-calendar-checked]').textContent = data.checkedAt.replaceAll('-', '.') + ' 확인';
    }

    for (const button of [...games, ...types]) {
      button.addEventListener('click', () => {
        clearLinkedGame();
        button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
        saveFilters(storage, selected(games, 'calendarGame'), selected(types, 'calendarType'), validGames);
        render();
      });
    }
    resetButton?.addEventListener('click', () => {
      clearLinkedGame();
      applyFilterState(validGames, DEFAULT_TYPES);
      try { storage?.removeItem(FILTER_STORAGE_KEY); } catch { /* Ignore storage restrictions. */ }
      render();
      games[0]?.focus?.({ preventScroll: true });
    });
    axis.addEventListener('click', event => {
      const week = event.target.closest('[data-calendar-week]');
      if (!week) return;
      const open = week.getAttribute('aria-expanded') !== 'true';
      week.setAttribute('aria-expanded', String(open));
      if (open) {
        delete week.dataset.dismissed;
        showWeek(week);
      }
      else week.dataset.dismissed = '';
    });
    axis.addEventListener('pointerover', hoverWeek);
    axis.addEventListener('focusin', event => {
      const week = event.target.closest('[data-calendar-week]');
      if (week) showWeek(week);
    });
    axis.addEventListener('pointerout', event => {
      const week = event.target.closest('[data-calendar-week]');
      if (week && !week.contains(event.relatedTarget)) {
        delete week.dataset.dismissed;
        if (suppressedWeek === week) suppressedWeek = undefined;
      }
    });
    axis.addEventListener('focusout', event => {
      const week = event.target.closest('[data-calendar-week]');
      if (week) delete week.dataset.dismissed;
    });
    rows.addEventListener('pointerover', hoverRow);
    rows.addEventListener('pointerout', event => {
      const trigger = event.target.closest('[data-calendar-event]');
      if (trigger && trigger === activeTrigger && !trigger.contains(event.relatedTarget)) travelTo(event, tooltip);
    });
    rows.addEventListener('focusin', event => {
      const trigger = event.target.closest('[data-calendar-event]');
      if (trigger && (!sticky || trigger !== activeTrigger)) {
        if (trigger.matches?.(':focus-visible')) revealFocused(trigger);
        showDetails(trigger);
      }
    });
    rows.addEventListener('focusout', event => {
      if (event.target === dismissedTrigger) dismissedTrigger = undefined;
      if (!tooltip.contains(event.relatedTarget)) closeSoon();
    });
    rows.addEventListener('click', event => {
      const trigger = event.target.closest('[data-calendar-event]');
      if (!trigger) return;
      if (sticky && trigger === activeTrigger) {
        dismissedTrigger = trigger;
        hideDetails();
      } else {
        dismissedTrigger = undefined;
        if (event.detail === 0) revealFocused(trigger);
        showDetails(trigger, true);
        if (event.detail === 0 && !tooltip.hidden) tooltip.focus({ preventScroll: true });
      }
    });
    tooltip.addEventListener('pointerenter', stopTravel);
    tooltip.addEventListener('pointerleave', event => {
      if (activeTrigger) travelTo(event, activeTrigger);
    });
    tooltip.addEventListener('focusout', event => {
      if (!tooltip.contains(event.relatedTarget)) hideDetails();
    });
    root.document?.addEventListener('pointerdown', event => {
      if (activeTrigger && !activeTrigger.contains(event.target) && !tooltip.contains(event.target)) hideDetails();
      if (!axis.contains(event.target)) dismissWeeks();
    });
    root.document?.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch') {
        lastPointer = {x:event.clientX, y:event.clientY};
        if (dismissedAt && !stillUnderPopup(event)) {
          if (!hoverWeek(event)) hoverRow(event);
        }
      }
      if (!passage || event.pointerType === 'touch') return;
      if (activeTrigger.contains(event.target) || tooltip.contains(event.target)) stopTravel();
      else if (!inPointerPassage(passage, event)) {
        stopTravel();
        if (!hoverWeek(event) && !hoverRow(event)) closeSoon();
      }
    });
    root.document?.addEventListener('pointerout', event => {
      if (passage && !event.relatedTarget) closeSoon();
    });
    root.document?.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (activeTrigger) dismissedAt = lastPointer;
      if (linkedId) return returnFromLink();
      if (activeTrigger) {
        dismissedTrigger = activeTrigger;
        const restoreFocus = tooltip.contains(root.document.activeElement);
        hideDetails();
        if (restoreFocus) dismissedTrigger.focus({ preventScroll: true });
      }
      dismissWeeks();
    });
    root.addEventListener('resize', reposition);
    root.addEventListener('scroll', reposition, true);
    root.addEventListener('focus', render);
    root.addEventListener('pageshow', () => {
      render();
      const anchor = root.history?.state?.calendarReturn;
      if (anchor) {
        updateView(anchor.mode);
        scroll.scrollLeft = anchor.left;
        restorePosition(anchor, true);
        try {
          const state = {...root.history.state};
          delete state.calendarReturn;
          root.history.replaceState(state, '');
        } catch { /* file: */ }
      } else if (linkedId && !activeTrigger) openLinked();
    });
    if (deadlinePanel) {
      const refreshWhileVisible = () => {
        root.clearInterval(refreshTimer);
        if (root.document.visibilityState === 'hidden') return;
        render();
        refreshTimer = root.setInterval(render, 60000);
      };
      root.document.addEventListener('visibilitychange', refreshWhileVisible);
      refreshWhileVisible();
    } else render();
    return { render };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TYPES, DEFAULT_TYPES, FILTER_STORAGE_KEY, rewardSummary, weekEnd, attendanceDeadline, tomorrowChanges, needsReview, stamp, windowFor, visible, deadlinesWithin72h, compareRows, groupEvents, position, weeksFor, period, dDay, readFilters, saveFilters, renderWeeks, renderRow, renderDetails, renderDeadlines, mount };
  } else {
    root.ArchiveCalendar = { rewardSummary, weekEnd, stamp };
    const section = document.querySelector('[data-game-calendar]');
    if (section) mount(section, JSON.parse(document.getElementById('game-calendar-data').textContent));
  }
})(typeof window !== 'undefined' ? window : globalThis);
