(function (root) {
  'use strict';
  // Shared KST window and exclusive deadlines for the calendar and search.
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

  const TYPE_PRIORITY = { gacha: 0, event: 1, endgame: 1, pass: 1, web: 1, login: 2, claim: 2, broadcast: 3, update: 3, offline: 4 };

  const stamp = value => Date.parse(value.length === 10 ? value + 'T00:00:00+09:00' : value);
  const kstDate = value => new Date(value + KST_OFFSET);
  const shortDate = value => {
    const date = kstDate(value);
    return (date.getUTCMonth() + 1) + '/' + date.getUTCDate();
  };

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

  // A shared or 72-hour link may outlive participation. Place only the
  // remaining claim on the axis and retain the original schedule for details.
  function linkedEvent(event, now) {
    if (!event.redemptionEnd || event.cancelled || event.cancelledParts?.includes('redemptionEnd') ||
        deadlineTime(event) > now || stamp(event.redemptionEnd) <= now) return event;
    return { ...event, claimFor: event, start: event.redemptionEnd, end: null, instant: true };
  }

  function compareRows(a, b) {
    return deadlineTime(a) - deadlineTime(b) || TYPE_PRIORITY[a.type] - TYPE_PRIORITY[b.type] ||
      stamp(a.start) - stamp(b.start) || a.id.localeCompare(b.id);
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

  function redemptionText(value) {
    return value.length === 10 ? dateText(value, true) : dateText(value) + ' 전';
  }

  // A short label never infers an end from the next patch or claims an
  // unknown banner is still open after its announced start.
  function scheduleLabel(row, range) {
    if (row.claimFor) return '수령 ' + redemptionText(row.redemptionEnd);
    if (row.instant) return dateText(row.start) + (row.startEstimated ? ' 예상' : '');
    if (stamp(row.start) > range.now || row.endUnknown) {
      return dateText(row.start) + (row.startEstimated ? ' 시작 예상' : ' 시작') +
        (row.endUnknown && !row.endVersion ? ' · 종료 미공개' : '');
    }
    return row.endDisplay || row.endPrecision ? endText(row) : '~' + endText(row);
  }

  function activeSchedules(rows, range) {
    const games = new Set(rows.map(row => row.game)), types = new Set(Object.keys(TYPES));
    return rows.map(row => linkedEvent(row, range.now))
      .filter(row => visible(row, range, games, types) && !needsReview(row, range)).sort(compareRows);
  }

  // Character pickups, autocomplete and filtered results cross the same
  // boundaries. Leave an idle tab alone until the clock can change a result.
  function watchTimes(rows, refresh, { deadlines = false } = {}) {
    const changes = new Set();
    for (const row of rows) {
      if (row.cancelled) continue;
      const start = stamp(row.start);
      changes.add(start);
      // An instant remains visible at its exact timestamp.
      if (row.instant && row.start.length > 10) changes.add(start + 1);
      for (const field of ['end', 'redemptionEnd', 'purchaseEnd', 'webPurchaseEnd']) {
        if (!row[field] || row.cancelledParts?.includes(field)) continue;
        const at = stamp(row[field]);
        changes.add(at);
        if (deadlines) changes.add(at - 3 * DAY);
      }
    }
    const times = [...changes].sort((a,b) => a - b);
    let timer, next = 0, last = 0;
    function check() {
      clearTimeout(timer);
      if (root.document.hidden) return;
      const range = windowFor();
      if (range.now >= next || range.now < last) {
        next = Math.min(times.find(t => t > range.now) ?? Infinity, range.today + DAY);
        last = range.now;
        refresh(range);
      }
      timer = setTimeout(check, Math.max(20, next - Date.now() + 20));
    }
    root.addEventListener('pageshow', check);
    root.document.addEventListener('visibilitychange', check);
    check();
  }

  const api = { DAY, WEEK, TYPES, TYPE_PRIORITY, stamp, kstDate, shortDate, windowFor, matchesFilters, visible, needsReview, deadlineTime, linkedEvent, compareRows, dateText, endText, redemptionText, scheduleLabel, activeSchedules, watchTimes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ArchiveCalendarWindow = api;
})(typeof window !== 'undefined' ? window : globalThis);
