const assert = require('node:assert/strict');
const fs = require('node:fs');
const { TYPES, DEFAULT_TYPES, FILTER_STORAGE_KEY, stamp, windowFor, visible, linkedEvent, compareRows, groupEvents, position, weeksFor, period, dDay, readFilters, saveFilters, renderWeeks, renderRow, renderDetails, mount } = require('../site/calendar.js');
const { calendarSection, calendarEvents, compactEvent } = require('../site/calendar.cjs');
const data = require('../site/calendar.json');
const pickups = require('../site/calendar-pickups.json');
const now = stamp('2026-11-28T12:00:00+09:00');
const window = windowFor(now), selected = new Set(['hsr']);
const allTypes = new Set(Object.keys(TYPES));
assert.deepEqual([...allTypes], ['gacha', 'event', 'endgame', 'pass', 'web', 'login', 'claim', 'broadcast', 'update', 'offline']);
assert.deepEqual([...DEFAULT_TYPES], ['gacha', 'event', 'broadcast', 'update']);
const onlineTypes = new Set([...allTypes].filter(type => type !== 'offline'));
assert.equal(window.start, stamp('2026-11-27'), 'the axis starts one day before today');
assert.equal(window.today, stamp('2026-11-28'));
assert.equal(window.end, stamp('2027-01-09'));
assert.equal(windowFor(stamp('2026-11-27T16:00:00Z')).start, window.start, 'KST day, not UTC day');
const weeks = weeksFor(window);
const decemberWeek = weeks.find(week => week.sunday === stamp('2026-12-13'));
assert.equal(decemberWeek.number, 51);
assert.equal(decemberWeek.year, 2026);
assert.equal(decemberWeek.range, '26/12/13(일) ~ 26/12/19(토)');
assert.deepEqual(weeks.slice(-2).map(week => [week.year, week.number]), [[2026, 53], [2027, 1]]);
assert.equal(weeks.at(-2).range, '26/12/27(일) ~ 27/01/02(토)');
assert.equal(weeks[0].left, 0);
assert.equal(weeks.at(-1).left + weeks.at(-1).width, 100);
assert.match(renderWeeks(weeks), /data-calendar-week=.*2026년 W51, 26\/12\/13\(일\) ~ 26\/12\/19\(토\)/);
assert.match(renderWeeks(weeks), /calendar-today-label/);
const versionGames = [{ id: 'hsr', name: '붕괴: 스타레일' }, { id: 'zzz', name: '젠레스 존 제로' }];
const versionTimeline = {
  hsr: [{ start: '2026-11-11', version: '4.7' }, { start: '2026-12-16', version: '4.8', estimated: true }],
  zzz: [{ start: '2026-10-21', version: '3.3' }, { start: '2026-12-20T00:00:00', version: '3.4' }],
};
const versionTransition = renderWeeks([decemberWeek], versionGames, versionTimeline, now);
assert.match(versionTransition, /calendar-week-versions/);
assert.match(versionTransition, /붕괴: 스타레일 : 4\.7 → 4\.8/);
assert.doesNotMatch(versionTransition, /4\.8 \(예상\)/, 'transition week stays concise');
assert.match(versionTransition, /젠레스 존 제로 : 3\.3/);
assert.doesNotMatch(versionTransition, /3\.4/, 'a KST Sunday update begins in the next week');
const followUpWeek = weeks.find(week => week.sunday === stamp('2026-12-20'));
const projected = renderWeeks([followUpWeek], versionGames, versionTimeline, now);
assert.match(projected, /붕괴: 스타레일 : 4\.8 \(예상\)/);
assert.match(projected, /젠레스 존 제로 : 3\.3 → 3\.4/);
const yearEndWeek = weeks.at(-2);
const beforeConfirmedStart = renderWeeks([yearEndWeek], versionGames, versionTimeline, now);
assert.match(beforeConfirmedStart, /젠레스 존 제로 : 3\.4/);
assert.doesNotMatch(beforeConfirmedStart, /3\.4 \(예상\)/);
const afterConfirmedStart = renderWeeks([yearEndWeek], versionGames, versionTimeline, stamp('2026-12-22'));
assert.match(afterConfirmedStart, /젠레스 존 제로 : 3\.4/);
assert.doesNotMatch(afterConfirmedStart, /3\.4 \(예상\)/);
assert.match(afterConfirmedStart, /4\.8 \(예상\)/, 'an elapsed estimate remains tentative until it is confirmed');
assert.doesNotMatch(renderWeeks([decemberWeek], [], versionTimeline, now), /calendar-week-versions/);
const dec6 = weeksFor(windowFor(stamp('2026-12-01'))).find(week => week.sunday === stamp('2026-12-06'));
const dec6Versions = renderWeeks([dec6], versionGames, data.versionTimeline);
assert.match(dec6Versions, /젠레스 존 제로 : 3\.4/);
assert.doesNotMatch(dec6Versions, /3\.4 \(예상\)/);
const boundedTimeline = { hsr: [{ start: '2026-11-11', end: '2026-12-19T21:00:00+09:00', version: '4.7' }] };
assert.match(renderWeeks([decemberWeek], versionGames, boundedTimeline, now), /4\.7 → 미정/);
const afterUnknownEnd = renderWeeks([followUpWeek], versionGames, boundedTimeline, now);
assert.match(afterUnknownEnd, /붕괴: 스타레일 : 미정/);
assert.doesNotMatch(afterUnknownEnd, /4\.7|미정 \(예상\)/);
const ongoing = { id: 'ongoing', game: 'hsr', type: 'event', title: '행사', start: '2026-11-01', end: '2026-12-02' };
assert.equal(visible(ongoing, window, selected, onlineTypes), true);
assert.equal(position(ongoing, window).left, 0);
assert.equal(position(ongoing, window).before, true);
assert.equal(visible({ ...ongoing, end: '2026-11-28T10:00:00+09:00' }, window, selected, allTypes), false, 'already ended today');
assert.equal(visible({ ...ongoing, end: '2026-11-28T12:00:00+09:00' }, window, selected, allTypes), false, 'end is exclusive');
assert.equal(visible({ ...ongoing, start: '2027-01-09', end: '2027-01-10' }, window, selected, allTypes), false);
assert.equal(visible({ ...ongoing, game: 'zzz' }, window, selected, allTypes), false);
assert.equal(visible(ongoing, window, selected, new Set(['gacha'])), false);
const offline = { ...ongoing, type: 'offline' };
assert.equal(visible(offline, window, new Set(), allTypes), true, 'offline ignores all game switches');
assert.equal(visible(offline, window, selected, onlineTypes), false, 'offline off hides even selected game');
const broadcast = { ...ongoing, type: 'broadcast', instant: true, start: '2026-11-29T21:00:00+09:00', end: null };
assert.equal(visible(broadcast, window, selected, onlineTypes), true);
assert.equal(position(broadcast, window).point, true);
assert.equal(position(broadcast, window).width, 0, 'broadcast is a point, not fabricated duration');
assert.equal(visible({ ...broadcast, start: '2026-11-27' }, window, selected, onlineTypes), false);
assert.equal(visible({ ...broadcast, start: '2026-11-28T11:00:00+09:00' }, window, selected, onlineTypes), false, 'finished timed broadcast');
assert.equal(visible({ ...broadcast, start: '2026-11-28' }, window, selected, onlineTypes), true, 'date-only update stays for its date');
const unknown = { ...ongoing, end: null, endUnknown: true };
assert.equal(visible(unknown, window, selected, onlineTypes), false, 'unknown end does not imply indefinitely ongoing');
assert.equal(visible({ ...unknown, start: '2026-11-27' }, window, selected, onlineTypes), false, 'the extra axis day does not revive past start markers');
assert.equal(position(unknown, window).point, true);
assert.equal(position(unknown, window).width, 0);
assert.match(period(unknown), /종료 미공개/);
const observed = { ...unknown, ongoingAsOf: '2026-11-28' };
assert.ok(visible(observed, window, selected, allTypes));
assert.ok(position(observed, window).width > 0);
assert.equal(visible(observed, windowFor(stamp('2026-11-29')), selected, allTypes), false);
assert.equal(period({ ...ongoing, end: '2026-12-02' }), '11/1 → 12/1');
assert.equal(period({ ...ongoing, end: '2026-12-02T13:00:00+09:00' }), '11/1 → 12/2 12:59');
const categories = ['offline', 'update', 'broadcast', 'claim', 'login', 'web', 'event', 'gacha'];
const tiedRows = categories.map(type => ({ ...ongoing, type }));
tiedRows.push({ ...ongoing, id: 'earlier-end', type: 'offline', end: '2026-11-30' });
tiedRows.push({ ...ongoing, id: 'later-start', type: 'gacha', start: '2026-11-30', end: '2026-12-01' });
tiedRows.sort((a, b) => compareRows(a, b, window));
assert.deepEqual(tiedRows.map(event => event.id === ongoing.id ? event.type : event.id),
  ['earlier-end', 'later-start', 'gacha', 'web', 'event', 'claim', 'login', 'update', 'broadcast', 'offline']);
const games = ['hsr', 'zzz', 'genshin', 'nte', 'wuwa', 'silverpalace'].map(id => ({ id, name: id, image: `site/assets/games/${id}.jpg` }));
const calendarHTML = calendarSection({ events: [], coverage: [{ note: '검증 설명' }] }, games, String, 'test');
const typeControls = [...calendarHTML.matchAll(/data-calendar-type="([^"]+)" data-kind="[^"]+" aria-pressed="(true|false)"/g)];
assert.deepEqual(typeControls.map(match => match[1]), [...allTypes]);
assert.deepEqual(typeControls.filter(match => match[2] === 'true').map(match => match[1]), [...DEFAULT_TYPES]);
assert.doesNotMatch(calendarHTML, /calendar-sources/);
assert.match(calendarHTML, /id="calendar-tooltip"[^>]*tabindex="-1"/);
assert.doesNotMatch(calendarHTML, /data-calendar-deadline|calendar-overview|72시간 내 마감/);
assert.match(calendarHTML, /data-calendar-view="list"[^>]*>마감 목록<[\s\S]*data-calendar-view="chart"[^>]*>6주 막대</);
const homeHTML = fs.readFileSync('index.html','utf8');
assert.doesNotMatch(homeHTML, /calendar-deadlines|data-calendar-deadline|72시간 내 마감/);
assert.match(homeHTML, /id="library-title"[\s\S]*id="redeem-codes"[\s\S]*id="calendar-title"/);
const fixture = { ...ongoing, sourceUrl: 'https://example.org/?a=1&b=2', sourceLabel: '공식 공지 상세', notes: '장황한 일정 설명', title: '<img onerror=x>', rewards: [{ name: '성옥', quantity: null }], pickups: [{ name: '아하', image: 'site/assets/test.png' }] };
const row = renderRow(fixture, window, games);
assert.ok(!row.includes('<img onerror'));
assert.ok(!row.includes('×0'));
for (const duration of [fixture, { ...fixture, end: '2027-03-01' }, { ...fixture, instant: true, end: null }]) {
  const bar = renderRow(duration, window, games);
  assert.equal((bar.match(/class="calendar-bar-heading"/g) || []).length, 1);
  assert.equal((bar.match(/class="calendar-bar-meta"/g) || []).length, 1);
  assert.doesNotMatch(bar, /calendar-short-label|is-short/);
}
assert.match(row, /calendar-today/);
assert.match(row, /calendar-banner/);
assert.match(row, /aria-controls="calendar-tooltip"/);
const details = renderDetails(fixture, games);
assert.doesNotMatch(details, /href=|공식 공지 상세|장황한 일정 설명/);
assert.match(details, /11\/1 → 12\/1/);
assert.match(details, /아하/);
assert.match(details, /성옥/);
assert.match(details, /수량 미확인/);
const capped = { ...fixture, rewards: [{ name: '원석', quantity: 800, maximum: true, note: '36별' }] };
assert.match(renderDetails(capped, games), /× 800.*36별/);
assert.match(renderRow(capped, window, games), /× 800/);
assert.doesNotMatch(renderDetails(capped, games), /최대/);
const manyRewards = { ...ongoing, rewards: Array.from({ length: 13 }, (_, i) => ({ name: `보상${i}` })) };
assert.match(renderRow(manyRewards, window, games), /calendar-reward-extra">\+10/);
assert.match(renderDetails(manyRewards, games), /보상12/);
const versionedPickup = {
  ...fixture,
  id: 'warp-aha',
  type: 'gacha',
  title: '아하 워프',
  version: '4.7',
  start: '2026-11-30T12:00:00+09:00',
  end: '2026-12-03',
};
const samePeriodPickup = {
  ...versionedPickup,
  id: 'warp-sparxie',
  title: '스파키 복각',
  start: '2026-11-30T03:00:00Z',
  end: '2026-12-02T15:00:00Z',
  rewards: [{ name: '성옥', quantity: 500, note: '기간 한정' }],
  pickups: [
    { name: '스파키', image: 'site/assets/sparxie.png' },
    { name: '공용 이미지의 다른 픽업 대상', image: 'site/assets/test.png' },
    ...versionedPickup.pickups,
  ],
};
const separateEvents = [
  { ...versionedPickup, id: 'estimated-end', endEstimated: true },
  { ...versionedPickup, id: 'different-end', end: '2026-12-03T00:01:00+09:00' },
  { ...versionedPickup, id: 'different-start', start: '2026-11-30T12:01:00+09:00' },
  { ...versionedPickup, id: 'different-type', type: 'event' },
  { ...versionedPickup, id: 'different-version', version: '4.8' },
  { ...versionedPickup, id: 'different-game', game: 'zzz' },
  { ...versionedPickup, id: 'unverified-version-a', version: undefined },
  { ...versionedPickup, id: 'unverified-version-b', version: undefined },
  { ...versionedPickup, id: 'offline-a', type: 'offline' },
  { ...versionedPickup, id: 'offline-b', type: 'offline' },
  { ...versionedPickup, id: 'unknown-end-a', end: null, endUnknown: true },
  { ...versionedPickup, id: 'unknown-end-b', end: null, endUnknown: true },
  { ...versionedPickup, id: 'instant-a', end: null, instant: true },
  { ...versionedPickup, id: 'instant-b', end: null, instant: true },
];
const groupFixture = [versionedPickup, samePeriodPickup, ...separateEvents];
const [grouped, ...singles] = groupEvents(groupFixture, window.today);
assert.deepEqual(singles, separateEvents, 'only identical known game, version, category, start and end can be grouped');
assert.deepEqual(grouped.members.map(event => event.id), ['warp-aha', 'warp-sparxie']);
assert.equal(stamp(grouped.start), stamp(samePeriodPickup.start), 'offset timestamps normalize to the same start instant');
assert.equal(stamp(grouped.end), stamp(samePeriodPickup.end), 'date-only and explicitly offset exclusive ends group by instant');
assert.equal(grouped.representativeTitle, '아하 · 스파키 픽업');
const groupedRow = renderRow(grouped, window, games);
assert.match(groupedRow, /아하 · 스파키 픽업/);
assert.equal([...groupedRow.matchAll(/src="site\/assets\/test\.png"/g)].length, 1);
assert.equal([...groupedRow.matchAll(/src="site\/assets\/sparxie\.png"/g)].length, 1);
const groupedDetails = renderDetails(grouped, games);
assert.match(groupedDetails, /11\/30 12:00 → 12\/2/);
assert.equal([...groupedDetails.matchAll(/calendar-tooltip-period/g)].length, 3, 'one shared and two individual periods');
assert.equal([...groupedDetails.matchAll(/>아하<\/span>/g)].length, 2, 'show the target within each participating banner');
assert.match(groupedDetails, /공용 이미지의 다른 픽업 대상/);
assert.match(groupedDetails, /스파키 복각/);
assert.doesNotMatch(groupedDetails, /href=|장황한 일정 설명/);
assert.match(groupedDetails, /기간 한정/);
const titleOnlyMembers = [
  { ...versionedPickup, rewards: [] },
  { ...samePeriodPickup, pickups: [], rewards: [] },
];
const titleOnlyDetails = renderDetails(groupEvents(titleOnlyMembers, window.today)[0], games);
assert.match(titleOnlyDetails, /스파키 복각/, 'a member without pickup data keeps its original title');
assert.match(titleOnlyDetails, /data-calendar-share="warp-aha"/);
assert.doesNotMatch(titleOnlyDetails, /data-check-event|참여 완료|수령 완료/);
const clippedTogether = [
  { ...versionedPickup, start: '2026-11-02' },
  { ...samePeriodPickup, start: '2026-11-03' },
];
assert.ok(clippedTogether.every(event => position(event, window).left === 0));
const [pastGroup] = groupEvents(clippedTogether, window.today);
assert.deepEqual(pastGroup.members, clippedTogether);
assert.match(period(pastGroup), /종료$/);
for (const event of clippedTogether) assert.ok(renderDetails(pastGroup, games).includes(period(event)));
const todayStart = { ...versionedPickup, start: '2026-11-28T00:00:00+09:00' };
const todayLater = { ...versionedPickup, start: '2026-11-28T01:00:00+09:00' };
assert.equal(groupEvents([...clippedTogether, todayStart, todayLater], window.today).length, 3);
assert.equal(groupEvents([...clippedTogether, todayStart, todayLater], stamp('2026-11-29')).length, 1);
assert.equal(groupEvents([clippedTogether[0], { ...clippedTogether[1], type: 'event' }], window.today).length, 2);
const screenshotIds = ['zzz-33-spooky-funhouse', 'zzz-33-hobbling-crow', 'zzz-33-drifting-art', 'zzz-33-combat-bounty', 'genshin-72-block-smashing'];
const screenshotRows = groupEvents(data.events.filter(event => screenshotIds.includes(event.id)), window.today);
assert.equal(screenshotRows.length, 2);
assert.equal(screenshotRows.find(event => event.game === 'zzz').members.length, 4);
const actualWarps = data.events.filter(event => event.type === 'gacha').map(event => ({ ...event, pickups: pickups[event.id] }));
const actualWarpRows = groupEvents(actualWarps, window.today);
const ahaWarp = actualWarpRows.find(event => event.id === 'hsr-47-aha');
const phaseTwoWarp = actualWarpRows.find(event => event.id === 'hsr-47-phase-2-reruns');
assert.ok(ahaWarp && phaseTwoWarp, 'Aha and phase two reruns must appear as separate rows');
assert.equal(ahaWarp.end, phaseTwoWarp.end);
assert.notEqual(ahaWarp.start, phaseTwoWarp.start);
const severianAndNorma = actualWarpRows.find(event => event.members?.some(member => member.id === 'zzz-33-severian'));
assert.deepEqual(severianAndNorma?.members.map(member => member.id), ['zzz-33-severian', 'zzz-33-norma']);
assert.equal(severianAndNorma.representativeTitle, '세베리안 · 노르마 픽업');
for (const pickup of severianAndNorma.members.flatMap(event => event.pickups)) {
  assert.ok(renderRow(severianAndNorma, window, games).includes(pickup.image), pickup.name);
  assert.ok(renderDetails(severianAndNorma, games).includes(pickup.name), pickup.name);
}
const ids = new Set();
for (const event of data.events) {
  assert.ok(!ids.has(event.id)); ids.add(event.id);
  assert.ok(games.some(g => g.id === event.game));
  assert.ok(TYPES[event.type]);
  assert.ok(Number.isFinite(stamp(event.start)));
  assert.ok(event.end ? stamp(event.end) > stamp(event.start) : event.instant || event.endUnknown, event.id);
  assert.match(event.sourceUrl, /^https:\/\//);
  if (event.type === 'offline') assert.ok(event.location, event.id);
  for (const reward of event.rewards) {
    assert.ok(reward.quantity == null || Number.isFinite(reward.quantity) && reward.quantity > 0);
    if (reward.image) { assert.match(reward.image, /^site\/assets\//); assert.ok(fs.existsSync(reward.image)); }
  }
}
assert.equal(ids.size, data.events.length);
const decemberProgram = data.events.find(event => event.id === 'genshin-73-special-program');
assert.equal(decemberProgram.type, 'broadcast');
assert.equal(stamp(decemberProgram.start), Date.parse('2026-12-04T12:00:00Z'));
assert.equal(decemberProgram.instant, true);
// A broadcast link can still show a claim until the announced redemption deadline.
const redemptionCodes = require('../site/redeem-codes.json').codes;
const previewCutoff = stamp('2026-12-14T01:00:00+09:00');
for (const [id, codes] of [
  ['hsr-48-preview', ['HT4DV8SBYFTB', '7SLDDQTSZESF', '4A5DU8BBHXT3']],
  ['wuwa-40-preview-broadcast', ['NEWFEDERATION', 'CHAPTEROFTHEYEAR', 'MECHREADY']],
]) {
  const preview = compactEvent(data.events.find(event => event.id === id));
  const game = new Set([preview.game]);
  const broadcasts = new Set(['broadcast']);
  const rewards = redemptionCodes.filter(code => game.has(code.game) && codes.includes(code.code));
  assert.equal(rewards.length, 3);
  assert.equal(stamp(preview.redemptionEnd), previewCutoff);
  assert.ok(rewards.every(code => Date.parse(code.validThrough) + 1000 === previewCutoff));
  assert.equal(preview.rewards[0].quantity, 300);
  assert.equal(rewards.reduce((sum, code) => sum + code.rewards.find(r => r.name === preview.rewards[0].name).quantity, 0), 300);
  assert.equal(visible(preview, windowFor(previewCutoff - 1), game, broadcasts), false);
  assert.equal(linkedEvent(preview, previewCutoff - 1).claimFor, preview);
  assert.equal(linkedEvent(preview, previewCutoff), preview);
  assert.equal(visible(linkedEvent(preview, previewCutoff), windowFor(previewCutoff), game, broadcasts), false);
}
const cloudRing = data.events.find(event => event.id === 'nte-15-cloud-ring');
assert.equal(stamp(cloudRing.start), Date.parse('2026-12-02T21:00:00Z'));
assert.equal(stamp(cloudRing.end), Date.parse('2026-12-16T21:00:00Z'));
const tuning = actualWarps.filter(event => event.id.startsWith('wuwa-38-p2-'));
assert.equal(tuning.length, 6);
const [tuningRow] = groupEvents(tuning, stamp('2026-12-03'));
assert.equal(tuningRow.members.length, 6);
assert.deepEqual(tuningRow.pickups.map(p => p.name).sort(),
  ['양양·현령', '아득히 푸른 하늘', '수수', '노을에 깃든 이슬', '히유키', '서린 불꽃'].sort(),
  '명조 여섯 배너를 묶어도 5성 공명자와 무기만 노출한다');
assert.ok(tuningRow.pickups.every(pickup => pickup.image && fs.existsSync(pickup.image)));
assert.equal(stamp(tuningRow.end), Date.parse('2026-12-21T04:00:00Z'));
assert.deepEqual(new Set(data.events.filter(e => e.type === 'pass').map(e => e.game)), new Set(games.map(g => g.id)));
// The six-week schedule keeps expiry order and per-event D-Day badges.
const deadlineNow = stamp('2026-12-01T12:00:00+09:00');
const deadlineWindow = windowFor(deadlineNow);
const candidates = [
  { ...ongoing, id:'later', end:'2026-12-04T03:00:00Z' },
  { ...ongoing, id:'claim', type:'claim', end:'2026-12-03T01:00:00+09:00' },
  { ...ongoing, id:'local-event', game:'zzz', type:'offline', end:'2026-12-03' },
  { ...ongoing, id:'expired', end:'2026-12-01T03:00:00Z' },
];
const displayed = (games,types) => candidates.filter(e => visible(e,deadlineWindow,games,types)).sort(compareRows);
const near = displayed(selected,allTypes);
assert.deepEqual(near.map(e => e.id), ['local-event','claim','later']);
assert.deepEqual(near.map(e => dDay(e,deadlineWindow)), ['D-1','D-2','D-3']);
assert.deepEqual(displayed(new Set(),allTypes).map(e => e.id), ['local-event']);
assert.equal(displayed(new Set(),onlineTypes).length,0);
const fund = compactEvent(data.events.find(event => event.id === 'zzz-34-new-eridu-city-fund'));
const purchaseTime = stamp(fund.purchaseEnd);
const { partsFor } = require('../site/calendar-tools.js');
const fundParts = now => partsFor(fund, now).map(part => part.id);
assert.match(renderDetails(fund, games), /1\/11 04:59.*구매 마감 1\/11 03:59/);
assert.ok(fundParts(purchaseTime - 1).includes('purchaseEnd'));
assert.ok(!fundParts(purchaseTime).includes('purchaseEnd'));
assert.ok(fundParts(purchaseTime).includes('end'));
assert.deepEqual(fundParts(stamp(fund.end)), []);
const premiere = compactEvent(data.events.find(event => event.id === 'zzz-34-premiere'));
assert.match(renderDetails(premiere, games), /S급 W-엔진 선택 보상.*7,000.*S급 에이전트 선택 보상.*10,000.*잠들지 않는 낮.*15,000/);
const premiereRewards = renderDetails(premiere, games);
for (const choice of ['거미가 남긴 악장', '너구리의 7단 변신', '복을 뿜는 맹호', '심금을 울리는 야상곡',
  '유즈하', '귤복복', '이블린', '종료 후 칩 4개 지급', '종료 후 특별 초대장 2장 지급']) {
  assert.ok(premiereRewards.includes(choice), choice);
}
const polychromes = fund.rewards.filter(reward => reward.name === '폴리크롬');
assert.deepEqual(polychromes.map(reward => reward.quantity), [680, 208]);
assert.match(polychromes[0].note, /성장 플랜 해제 즉시/);
assert.match(polychromes[1].note, /프리미엄 플랜 해제 즉시 추가/);
const zzz33 = compactEvent(data.events.find(event => event.id === 'zzz-version-33'));
assert.match(period(zzz33), /12\/2 06:59$/);
assert.equal(dDay(zzz33, deadlineWindow), 'D-1');
assert.doesNotMatch(renderDetails(zzz33, games), /data-check-event/);
const versionWithRewards = compactEvent(data.events.find(event => event.type === 'update' && event.rewards.length));
assert.doesNotMatch(renderDetails(versionWithRewards, games), /data-check-event/);
const discordQuest = compactEvent(data.events.find(event => event.id === 'hsr-47-discord-quest'));
const codeEnd = stamp(discordQuest.redemptionEnd);
assert.equal(linkedEvent(discordQuest, deadlineNow), discordQuest);
assert.equal(linkedEvent(discordQuest, codeEnd - 1).claimFor, discordQuest);
assert.equal(linkedEvent(discordQuest, codeEnd), discordQuest);
assert.match(renderDetails(discordQuest,games), /12\/1<.*코드 입력·보상 수령 마감 12\/21 12:00 전/);
const simultaneous = groupEvents(data.events.filter(e => e.game === 'nte' && e.type === 'gacha' &&
  e.end && stamp(e.end) === stamp(zzz33.end)),deadlineWindow.today);
assert.equal(simultaneous.length, 1);
const groupHTML = renderDetails(simultaneous[0],games,deadlineWindow);
assert.deepEqual([...groupHTML.matchAll(/data-calendar-share="([^"]+)"/g)].map(m=>m[1]).sort(),
  ['nte-15-elyms','nte-15-echo-arc','nte-15-shinku','nte-15-resolve-arc'].sort());
assert.doesNotMatch(groupHTML + calendarHTML, /data-check-event|data-hide-completed|완료 숨기기/);
const zzzUpdate = data.events.find(e => e.id === 'zzz-version-34-launch');
assert.ok(position(zzzUpdate, window).width > 0);
assert.equal(period(zzzUpdate), '12/2 → 1/13 06:59');
assert.equal(data.versionTimeline.zzz.find(v => v.version === '3.4').end, zzzUpdate.end);
assert.ok(stamp(data.events.find(e => e.id === 'zzz-34-kafka').end) > stamp(zzzUpdate.end));
for (const [id, featured] of Object.entries(pickups)) {
  assert.equal(data.events.find(event => event.id === id)?.type, 'gacha', id);
  for (const pickup of featured) {
    assert.ok(pickup.name, id);
    const game = data.events.find(e => e.id === id).game;
    assert.equal(pickup.rarity, ['zzz', 'nte'].includes(game) ? 'S' : 5, id + ' ' + pickup.name);
    if (pickup.image) {
      assert.match(pickup.image, /^site\/assets\//);
      assert.doesNotMatch(pickup.image, /\/games\//, 'a game logo cannot identify a featured item');
      assert.ok(fs.existsSync(pickup.image), pickup.image);
    }
  }
}
// Exercise actual control handlers, including repeated game switches and independent offline state.
function control(dataset = {}) {
  return {
    dataset, attrs: { 'aria-pressed': 'true' }, events: {}, style: { setProperty() {} },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(k, v) { this.events[k] = v; },
    contains() { return false; },
    querySelectorAll() { return []; },
    matches() { return false; },
  };
}
const buttons = games.map(g => control({ calendarGame: g.id }));
const typeButtons = [...allTypes].map(type => {
  const button = control({ calendarType: type });
  button.setAttribute('aria-pressed', String(DEFAULT_TYPES.has(type)));
  return button;
});
const nodes = Object.fromEntries(['rows', 'axis', 'range', 'count', 'empty', 'checked', 'tooltip'].map(id => [`[data-calendar-${id}]`, control()]));
nodes['.calendar-scroll'] = control();
const bounds = { left: 0, top: 0, right: 800, bottom: 560, width: 800, height: 560 };
nodes['.calendar-scroll'].getBoundingClientRect = () => bounds;
const tooltip = nodes['[data-calendar-tooltip]'];
tooltip.getBoundingClientRect = () => ({ width: 320, height: 250 });
const trigger = control({ calendarEvent: 'ongoing' });
trigger.closest = () => trigger;
trigger.getBoundingClientRect = () => ({ left: 40, right: 100, top: 140, bottom: 185 });
const documentStub = control();
trigger.focus = () => { documentStub.activeElement = trigger; };
tooltip.focus = () => { documentStub.activeElement = tooltip; };
tooltip.contains = node => node === tooltip;
const section = {
  querySelectorAll(s) { return s === '[data-calendar-game]' ? buttons : typeButtons; },
  querySelector(s) { return nodes[s]; },
};
const oldFocus = globalThis.addEventListener;
globalThis.addEventListener = () => {};
globalThis.document = documentStub;
globalThis.innerWidth = 800;
globalThis.innerHeight = 600;
const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const testEvents = [...allTypes].map(type => ({
  ...unknown,
  id: type === 'event' ? unknown.id : `${type}-row`,
  type,
  start: today,
  ...(type === 'event' ? { pickups: fixture.pickups, rewards: fixture.rewards } : {}),
}));
const activeTimeline = { hsr: [{ start: '2020-01-01', version: '4.7' }], zzz: [{ start: '2020-01-01', version: '3.3' }] };
const mounted = mount(section, { checkedAt: today, games, events: testEvents, versionTimeline: activeTimeline });
const rowsNode = nodes['[data-calendar-rows]'];
const axisNode = nodes['[data-calendar-axis]'];
const initialAxis = axisNode.innerHTML;
assert.match(initialAxis, /hsr : 4\.7/);
assert.match(initialAxis, /zzz : 3\.3/);
for (const event of testEvents) {
  assert.equal(rowsNode.innerHTML.includes(`data-calendar-row="${event.id}"`), DEFAULT_TYPES.has(event.type));
}
typeButtons.filter(button => !DEFAULT_TYPES.has(button.dataset.calendarType)).forEach(button => button.events.click());
const initialHTML = rowsNode.innerHTML;
let replacements = 0;
Object.defineProperty(rowsNode, 'innerHTML', { get() { return this.html ?? initialHTML; }, set(value) { replacements++; this.html = value; } });
mounted.render();
assert.equal(replacements, 0, 'focus refresh must preserve open disclosures and keyboard focus');
const rowEvents = rowsNode.events;
rowEvents.pointerover({ target: trigger, pointerType: 'mouse', relatedTarget: null });
assert.equal(tooltip.hidden, false, 'hover reveals details');
assert.match(tooltip.innerHTML, /종료 미공개/);
assert.match(tooltip.innerHTML, /아하/);
assert.match(tooltip.innerHTML, /성옥/);
const weekButton = control({ calendarWeek: 'test-week' });
weekButton.setAttribute('aria-expanded', 'false');
weekButton.closest = () => weekButton;
weekButton.getBoundingClientRect = () => ({ left: 745, right: 790, top: 10, bottom: 50 });
const weekPopup = control();
const weekPlacement = {};
weekPopup.getBoundingClientRect = () => ({ width: 250, height: 180 });
weekPopup.style.setProperty = (property, value) => { weekPlacement[property] = value; };
weekButton.querySelector = () => weekPopup;
axisNode.querySelectorAll = () => weekButton.getAttribute('aria-expanded') === 'true' ? [weekButton] : [];
axisNode.events.click({ target: weekButton });
assert.equal(tooltip.hidden, true, 'opening a week closes the event details');
assert.equal(weekButton.getAttribute('aria-expanded'), 'true');
assert.equal(weekPlacement['--week-popup-x'], '542px', 'the week popup is clamped to the viewport');
rowEvents.pointerover({ target: trigger, pointerType: 'mouse', relatedTarget: null });
assert.equal(weekButton.getAttribute('aria-expanded'), 'false', 'opening an event closes the week details');
assert.equal(tooltip.hidden, false);
documentStub.events.keydown({ key: 'Escape' });
assert.equal(tooltip.hidden, true);
rowEvents.click({ target: trigger, detail: 1 });
assert.equal(tooltip.hidden, false, 'tap reveals the same details');
rowEvents.click({ target: trigger, detail: 1 });
assert.equal(tooltip.hidden, true, 'the same tap target can close its details');
rowEvents.focusout({ target: trigger, relatedTarget: null });
trigger.focus();
rowEvents.focusin({ target: trigger });
assert.equal(tooltip.hidden, false, 'keyboard focus reveals details');
rowEvents.click({ target: trigger, detail: 0 });
assert.equal(documentStub.activeElement, tooltip, 'keyboard activation focuses the details');
documentStub.events.keydown({ key: 'Escape' });
assert.equal(tooltip.hidden, true);
assert.equal(documentStub.activeElement, trigger, 'Escape restores focus from the details');
documentStub.activeElement = null;

// A slow pointer route to an upward popup can cross another event, a week, and open space.
const tooltipPosition = {};
tooltip.style.setProperty = (property, value) => { tooltipPosition[property] = parseInt(value); };
tooltip.getBoundingClientRect = () => {
  const left = tooltipPosition['--tooltip-x'] ?? 8;
  const top = tooltipPosition['--tooltip-y'] ?? 8;
  return { left, top, right: left + 320, bottom: top + 250, width: 320, height: 250 };
};
trigger.getBoundingClientRect = () => ({ left: 690, right: 790, top: 400, bottom: 440 });
const neighbor = control({ calendarEvent: 'gacha-row' });
neighbor.closest = selector => selector === '[data-calendar-event]' ? neighbor : null;
neighbor.getBoundingClientRect = () => ({ left: 690, right: 790, top: 365, bottom: 400 });
const plain = { closest: () => null };
const point = (target, clientX, clientY, relatedTarget = null) => ({ target, clientX, clientY, relatedTarget, pointerType: 'mouse' });
const oldTimeout = globalThis.setTimeout;
const oldClear = globalThis.clearTimeout;
let closeCallback;
globalThis.setTimeout = callback => { closeCallback = callback; return 1; };
globalThis.clearTimeout = () => { closeCallback = undefined; };
try {
  rowEvents.pointerover(point(trigger, 740, 411));
  assert.equal(tooltipPosition['--tooltip-x'], 472, 'event popup remains inside the right viewport edge');
  assert.equal(tooltipPosition['--tooltip-y'], 142, 'event popup opens above a low row');
  rowEvents.pointerout(point(trigger, 740, 399, neighbor));
  rowEvents.pointerover(point(neighbor, 741, 398, trigger));
  documentStub.events.pointermove(point(neighbor, 742, 397));
  axisNode.events.pointerover(point(weekButton, 746, 396, neighbor));
  assert.ok('dismissed' in weekButton.dataset, 'the sticky week does not replace the event details during travel');
  documentStub.events.pointermove(point(plain, 750, 394));
  assert.equal(neighbor.getAttribute('aria-expanded'), undefined);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(closeCallback, undefined, 'crossing the gap never starts a close timer');
  tooltip.events.pointerenter(point(tooltip, 753, 390, plain));
  documentStub.events.pointermove(point(tooltip, 754, 384));
  assert.equal(tooltip.hidden, false);
  assert.match(tooltip.innerHTML, /성옥/, 'same details are available to scroll or check after entry');

  // A deliberate route away from the corridor hands off immediately to a neighboring bar.
  documentStub.events.keydown({ key: 'Escape' });
  rowEvents.pointerover(point(neighbor, 754, 384, tooltip));
  assert.equal(tooltip.hidden, true, 'Escape를 눌렀을 때 포인터 아래 다른 일정이 있어도 다시 열지 않는다');
  rowEvents.pointerover(point(trigger, 740, 411));
  rowEvents.pointerout(point(trigger, 740, 399, neighbor));
  rowEvents.pointerover(point(neighbor, 741, 398, trigger));
  documentStub.events.pointermove(point(neighbor, 100, 396));
  assert.equal(neighbor.getAttribute('aria-expanded'), 'true');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  rowEvents.click({ target: neighbor, detail: 1 });
  rowEvents.pointerover(point(trigger, 740, 411));
  assert.equal(neighbor.getAttribute('aria-expanded'), 'true', 'pinned details ignore competing row hover');
  axisNode.events.pointerover(point(weekButton, 746, 396, plain));
  assert.equal(tooltip.hidden, false, 'pinned details ignore competing week hover');
  rowEvents.click({ target: trigger, detail: 1 });
  assert.equal(trigger.getAttribute('aria-expanded'), 'true', 'an explicit click still switches pinned details');
  assert.equal(neighbor.getAttribute('aria-expanded'), 'false');
  documentStub.events.pointerdown({ target: plain });
  assert.equal(tooltip.hidden, true, 'outside click dismisses pinned details');

  rowEvents.pointerover(point(trigger, 740, 411));
  rowEvents.pointerout(point(trigger, 740, 443, plain));
  documentStub.events.pointermove(point(plain, 740, 464));
  assert.equal(typeof closeCallback, 'function', 'moving away into empty space closes normal hover');
  closeCallback();
  assert.equal(tooltip.hidden, true);

  documentStub.events.pointerdown({ target: trigger, pointerType: 'touch' });
  rowEvents.focusin({ target: trigger, sourceCapabilities: { firesTouchEvents: true } });
  assert.equal(tooltip.hidden, true, '터치 도중 초점만으로 팝업이 터치 대상을 덮지 않는다');
  rowEvents.click({ target: trigger, detail: 1 });
  assert.equal(tooltip.hidden, false);
  documentStub.events.keydown({ key: 'Escape' });
  rowEvents.pointerover(point(neighbor, 710, 380, tooltip));
  assert.equal(tooltip.hidden, true, '터치로 연 상세를 닫으면 아래쪽 일정이 저절로 열리지 않는다');
  documentStub.events.pointermove({ ...point(neighbor, 720, 383), type: 'pointermove' });
  assert.equal(neighbor.getAttribute('aria-expanded'), 'true', '마우스를 움직이면 다시 상세를 열 수 있다');
  documentStub.events.keydown({ key: 'Escape' });
} finally {
  globalThis.setTimeout = oldTimeout;
  globalThis.clearTimeout = oldClear;
}
for (const button of typeButtons) {
  const type = button.dataset.calendarType;
  button.events.click();
  for (const event of testEvents) {
    assert.equal(rowsNode.innerHTML.includes(`data-calendar-row="${event.id}"`), event.type !== type, `${type} only filters its own rows`);
  }
  button.events.click();
  assert.equal(rowsNode.innerHTML, initialHTML, `${type} can be restored independently`);
  assert.equal(axisNode.innerHTML, initialAxis, 'categories do not change game version lines');
}
buttons.forEach(b => b.events.click());
assert.doesNotMatch(axisNode.innerHTML, /calendar-week-versions/, 'no selected games leaves only the dates');
assert.deepEqual([...rowsNode.innerHTML.matchAll(/data-calendar-row="([^"]+)"/g)].map(match => match[1]), ['offline-row']);
const offlineButton = typeButtons.find(button => button.dataset.calendarType === 'offline');
offlineButton.events.click();
assert.equal(rowsNode.innerHTML, '');
assert.equal(nodes['[data-calendar-empty]'].hidden, false);
buttons[0].events.click();
assert.match(axisNode.innerHTML, /hsr : 4\.7/);
assert.doesNotMatch(axisNode.innerHTML, /zzz : 3\.3/);
assert.equal(nodes['[data-calendar-empty]'].hidden, true);
assert.equal(offlineButton.getAttribute('aria-pressed'), 'false');
typeButtons.filter(button => button !== offlineButton).forEach(button => button.events.click());
assert.equal(nodes['[data-calendar-empty]'].hidden, false);
assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
assert.equal(offlineButton.getAttribute('aria-pressed'), 'false');
globalThis.addEventListener = oldFocus;
delete globalThis.document;
delete globalThis.innerWidth;
delete globalThis.innerHeight;

const builtHome = fs.readFileSync('index.html', 'utf8');
const embeddedMatch = builtHome.match(/<script type="application\/json" id="game-calendar-data">([\s\S]*?)<\/script>/);
assert.ok(embeddedMatch, 'built index.html embeds compact calendar data');
const embeddedCalendar = JSON.parse(embeddedMatch[1]);
assert.equal('coverage' in embeddedCalendar, false, 'embedded calendar omits maintenance coverage metadata');
assert.ok(embeddedCalendar.versionTimeline && Object.keys(embeddedCalendar.versionTimeline).length >= games.length, 'embedded calendar preserves versionTimeline');
const recommendations = require('../site/zzz-recommendation-data.cjs').loadRecommendations({
  root: require('node:path').resolve(__dirname, '..'), docs: require('../site/content.json'), roster: require('../site/zzz-agents.json'),
});
const expectedIds = new Set([...data.events.map(event => event.id), ...recommendations.rotations.map(rotation => rotation.id)]);
assert.deepEqual(new Set(embeddedCalendar.events.map(event => event.id)), expectedIds);
assert.equal(embeddedCalendar.events.length, expectedIds.size, '교차 등록된 전투는 일정 한 줄에만 표시');
const sourcePass = data.events.find(event => event.purchaseEnd && event.webPurchaseEnd);
assert.ok(sourcePass, 'source calendar has a pass with purchaseEnd and webPurchaseEnd');
const embeddedPass = embeddedCalendar.events.find(event => event.id === sourcePass.id);
assert.equal(embeddedPass.purchaseEnd, sourcePass.purchaseEnd, 'embedded calendar preserves purchaseEnd');
assert.equal(embeddedPass.webPurchaseEnd, sourcePass.webPurchaseEnd, 'embedded calendar preserves webPurchaseEnd');
assert.match(renderDetails(embeddedPass, games), /구매 마감.*웹 구매/, 'pass purchase deadlines still render from embedded data');
assert.ok(embeddedCalendar.events.every(event => !('verificationUrls' in event) && !('sourceUrl' in event)), 'embedded calendar strips verification provenance URLs');
assert.ok(embeddedCalendar.events.every(event => (event.rewards || []).every(reward => !('imageUrl' in reward) && !('verificationUrls' in reward))), 'embedded rewards strip remote image and verification URLs');

// Only confirmed guides, equipment IDs and supported pickup deadlines become internal links.
const embeddedAha = embeddedCalendar.events.find(event => event.id === 'hsr-47-aha');
const ahaDetails = renderDetails(embeddedAha, games, window);
assert.deepEqual(embeddedAha.pickups.map(p => p.name), ['에이언즈★아하', '『아하』가 처음 울리는 순간']);
for (const [id, excluded] of Object.entries({
  'hsr-47-aha': /아스타|어공|링스|우주 시장 동향/,
  'hsr-48-ellen': /나타샤|한아|페라|두 사람의 콘서트/,
  'nte-15-exe': /하니엘|우미츠키|스키아/,
  'genshin-72-p2-linnea': /일루가|아이노|응광/,
  'wuwa-38-p2-hiyuki': /단근|설지|연무/,
  'silverpalace-cinderella': /벤담|퍼소|아르고스/,
})) {
  const item = embeddedCalendar.events.find(e => e.id === id);
  assert.doesNotMatch(renderRow(item, window, games), excluded);
  assert.doesNotMatch(renderDetails(item, games, window), excluded);
}
assert.deepEqual(compactEvent({ type: 'gacha' }, [
  { name: '등급 미공개' }, { name: '4성', rarity: 4 }, { name: 'A급', rarity: 'A' },
  { name: '5성', rarity: 5 }, { name: 'S급', rarity: 'S' },
]).pickups.map(p => p.name), ['5성', 'S급']);
assert.match(ahaDetails, /href="guides\/hsr-aha\/index\.html"[^>]*>(?:(?!<\/a>).)*에이언즈★아하<\/span><\/a>/, 'individual HSR pickup links verified character guide');
assert.match(ahaDetails, /href="tools\/hsr-equipment\/index\.html\?equipment=cone-23065"><img src="site\/assets\/hsr\/cones\/23065\.png"[^>]*><span>『아하』가 처음 울리는 순간<\/span><\/a>/, 'light cone opens the matching item, not a character guide');
assert.match(ahaDetails, /href="tools\/gacha\/index\.html\?game=hsr&amp;pickup=hsr-47-aha#draw-rewards"/);
assert.doesNotMatch(ahaDetails, /href="https?:/, 'external source links remain excluded from details');
for (const [id, character, guide, cone] of [
  ['hsr-48-ellen', '엘렌', 'hsr-ellen-joe', '비 오는 날엔 근무 배정 금지'],
  ['hsr-48-astra-yao', '아스트라 야오', 'hsr-astra-yao', '밝게 빛나는 그녀처럼'],
]) {
  const event = embeddedCalendar.events.find(row => row.id === id);
  const href = `guides/${guide}/index.html`;
  assert.equal(event.pickups.find(item => item.name === character).guideHref, href);
  assert.equal(event.pickups.find(item => item.name === cone).guideHref, undefined);
  assert.ok(renderDetails(event, games, window).includes(`href="${href}"`));
  assert.doesNotMatch(renderRow(event, window, games), /<a\b/);
}
const embeddedPhase1 = embeddedCalendar.events.find(event => event.id === 'hsr-47-phase-1-reruns');
const phase1Details = renderDetails(embeddedPhase1, games, window);
assert.match(phase1Details, /href="guides\/hsr-silver-wolf-lv-999\/index\.html"/);
assert.match(phase1Details, /href="guides\/hsr-sparxie\/index\.html"/);
assert.match(phase1Details, /href="guides\/hsr-yao-guang\/index\.html"/);
const groupedHsr = groupEvents([
  { ...embeddedAha, start: '2026-11-11', end: '2026-12-02T13:00:00+09:00' },
  { ...embeddedPhase1, start: '2026-11-11', end: '2026-12-02T13:00:00+09:00' },
], window.today)[0];
const groupedHsrDetails = renderDetails(groupedHsr, games, window);
assert.match(groupedHsrDetails, /href="guides\/hsr-aha\/index\.html"/, 'grouped HSR pickup preserves verified character guide link');
assert.match(groupedHsrDetails, /href="guides\/hsr-sparxie\/index\.html"/);
for (const item of groupedHsr.members) assert.ok(groupedHsrDetails.includes('data-draw-for="' + item.id + '"'), '묶음 안에서 개별 픽업 기한을 선택한다');
assert.doesNotMatch(renderRow(embeddedAha, window, games), /<a\b/, 'calendar bar button never nests anchor links');
const forgedPickupDetails = renderDetails({ ...ongoing, pickups: [{ name: '외부', image: 'site/assets/test.png', guideHref: 'https://evil.example/guide' }] }, games, window);
assert.doesNotMatch(forgedPickupDetails, /href=/, 'external or forged guideHref values are rejected');
for (const id of ['engine-14163', 'weapon-arc-47', 'cone-23065&game=zzz', '../cone-23065', 'javascript:alert(1)']) {
  const pickup = { name: '광추', kind: 'weapon', equipmentId: id, guideHref: 'guides/hsr-aha/index.html' };
  assert.doesNotMatch(renderDetails({ ...embeddedAha, drawBanner: undefined, pickups: [pickup] }, games, window), /href=/, id);
}
for (const state of [
  { endUnknown: true }, { endEstimated: true }, { startEstimated: true }, { end: '2026-12-22' },
  { endPrecision: 'rotation' }, { endPrecision: 'server' }, { cancelled: true }, { instant: true },
  { drawBanner: 'separate' }, { id: 'zzz-34-kafka' }, { id: 'hsr-47-aha&event=abc' },
]) assert.doesNotMatch(renderDetails({ ...embeddedAha, ...state }, games, window), /data-draw-for=/, JSON.stringify(state));
const zzzPortraits = new Map(require('../site/zzz-agents.json').agents.map(agent => [agent.id, agent.portrait]));
for (const event of embeddedCalendar.events.filter(row => row.game === 'zzz' && row.pickups?.length)) {
  for (const [index, pickup] of (pickups[event.id] || []).entries()) {
    if (zzzPortraits.has(pickup.agentId)) assert.equal(event.pickups[index].image, zzzPortraits.get(pickup.agentId));
    else assert.equal(event.pickups[index].image, pickup.image, '엔진은 전용 이미지를 유지한다');
  }
}
const zzzPickupDetails = renderDetails(embeddedCalendar.events.find(event => event.id === 'zzz-33-severian'), games, window);
assert.match(zzzPickupDetails, /href="games\/zzz\/agents\/1631\/index\.html"/);
assert.equal((zzzPickupDetails.match(/href="games\/zzz\/agents\//g) || []).length, 1, '세베리안만 도감에 연결한다');
assert.match(zzzPickupDetails, /href="tools\/zzz-equipment\/index\.html\?equipment=engine-14163"/);
assert.match(zzzPickupDetails, /href="tools\/gacha\/index\.html\?game=zzz&amp;pickup=zzz-33-severian#draw-rewards"/);
{
  const limitedDraws = fs.readFileSync('tools/gacha/index.html', 'utf8');
  const tools = new Map();
  for (const event of embeddedCalendar.events.filter(row => row.type === 'gacha')) {
    const option = '<option value="' + event.id + '" data-until=';
    assert.equal(limitedDraws.includes(option), !!event.drawBanner, event.id);
    if (event.drawBanner) assert.ok(limitedDraws.includes(option + '"' + stamp(event.end) + '" data-goal="' + event.drawBanner + '"'), event.id);
    for (const item of event.pickups || []) {
      if (!item.equipmentId) continue;
      const path = 'tools/' + event.game + '-equipment/index.html';
      if (!tools.has(path)) tools.set(path, fs.readFileSync(path, 'utf8'));
      const mode = pickups[event.id].find(row => row.equipmentId === item.equipmentId).pickupOnly ? 'preview' : 'item';
      assert.ok(tools.get(path).includes('data-equipment-' + mode + '="' + item.equipmentId + '"'), path + ' ' + item.name);
    }
  }
}
const crossGame = compactEvent({ game: 'genshin', pickups: [{ name: '동명이인', agentId: '1631' }] });
assert.equal(crossGame.pickups[0].guideHref, undefined);
for (const [id, game, character] of [
  ['genshin-73-p1-danica', 'genshin', 'danica'],
  ['nte-16-nitsa', 'nte', 'nitsa'],
  ['wuwa-40-p1-characters', 'wuwa', 'anna'],
  ['wuwa-40-p2-characters', 'wuwa', 'lucielle'],
]) {
  const event = embeddedCalendar.events.find(row => row.id === id);
  const href = `games/${game}/characters/${character}/index.html`;
  assert.ok(event.pickups.some(row => row.guideHref === href));
  assert.ok(renderDetails(event, games, window).includes(`href="${href}"`));
  const otherGame = game === 'wuwa' ? 'genshin' : 'wuwa';
  assert.doesNotMatch(renderDetails({ ...event, game: otherGame }, games, window), /href=/);
}
// 등록형 도감의 신규 초상과 픽업 일러스트는 다르다. 게임, 캐릭터 ID와 이름이 모두 맞을 때만 연결한다.
const namedRoster = new Map([['nte', { entries: [
  { id: 'nte-character-exe', title: 'Exe', searchAliases: ['EXE'], portrait: 'portrait.webp', href: 'games/nte/characters/exe/index.html' },
] }]]);
const namedPickup = (name, characterId) => compactEvent({
  game: 'nte', pickups: [{ name, image: 'banner.webp', characterId }],
}, null, namedRoster).pickups[0].guideHref;
assert.equal(namedPickup('EXE', 'exe'), 'games/nte/characters/exe/index.html');
assert.equal(namedPickup('Exe', 'other'), undefined);
assert.equal(namedPickup('다른 캐릭터', 'exe'), undefined);
assert.equal(namedPickup('Exe', undefined), undefined);
for (const [id, featured] of Object.entries(pickups)) {
  const event = embeddedCalendar.events.find(event => event.id === id);
  if (!['genshin', 'nte', 'wuwa', 'silverpalace'].includes(event?.game)) continue;
  for (const [index, row] of featured.entries()) {
    const href = row.characterId ? `games/${event.game}/characters/${row.characterId}/index.html` : undefined;
    assert.equal(event.pickups[index].guideHref, href, `${id} / ${row.name}`);
    if (href) {
      const person = require('../site/game-catalogs/' + event.game + '.json').characters.find(c => c.id === row.characterId);
      assert.equal(event.pickups[index].image, person.portrait, row.name);
      assert.ok(fs.existsSync(href), href);
      assert.ok(renderDetails(event, games, window).includes(`href="${href}"`), href);
    }
  }
}
const bogus = compactEvent({ game: 'zzz', pickups: [{ name: '장비', agentId: '99999', guideHref: 'https://example.com' }] });
assert.equal(bogus.pickups[0].guideHref, undefined);
const roundId = 'zzz-34-deadly-assault-20261202';
const currentRound = embeddedCalendar.events.find(event => event.id === roundId);
const atlasOnly = calendarEvents(data.events.filter(event => event.id !== roundId), recommendations).find(event => event.id === roundId);
assert.deepEqual([atlasOnly.start, atlasOnly.end, atlasOnly.battles], [currentRound.start, currentRound.end, currentRound.battles]);
assert.deepEqual(currentRound.battles.map(battle => battle.label), ['강습·1', '강습·2', '강습·3', '절망']);
assert.equal(currentRound.rewards.find(reward => reward.name === '폴리크롬').quantity, 300);
for (const battle of currentRound.battles) {
  const [file, id] = battle.href.split('#');
  assert.ok(fs.readFileSync(file, 'utf8').includes(`id="${id}"`), '정확한 보스 전투 섹션이 존재한다');
  assert.ok(renderDetails(currentRound, games).includes(`href="${battle.href}"`));
}
assert.doesNotMatch(renderRow(currentRound, window, games), /<a\b/);
assert.doesNotMatch(renderDetails({ ...currentRound, battles: [{ href: 'https://example.com' }] }, games), /href=/);

// P1-3: KST last-day D-day calculation excludes estimated, unknown, and instant schedules.
assert.equal(dDay({ ...ongoing, end: '2026-11-29' }, window), 'D-Day', 'date-only next day exclusive ends today KST');
assert.equal(dDay({ ...ongoing, end: '2026-11-28T16:00:00+09:00' }, window), 'D-Day', 'same-day timed event still active is D-Day');
assert.equal(dDay({ ...ongoing, end: '2026-11-29T00:00:00+09:00' }, window), 'D-Day', 'midnight exclusive belongs to previous KST day');
assert.equal(dDay({ ...ongoing, end: '2026-11-30' }, window), 'D-1');
assert.equal(dDay({ ...ongoing, end: '2026-12-02' }, window), 'D-3');
assert.equal(dDay({ ...ongoing, end: '2026-12-03' }, window), '', 'more than 3 days away shows no D-day');
assert.equal(dDay({ ...ongoing, end: '2026-11-29', endEstimated: true }, window), '', 'estimated end is excluded from D-day');
assert.equal(dDay({ ...ongoing, end: null, endUnknown: true }, window), '', 'unknown end is excluded from D-day');
assert.equal(dDay({ ...ongoing, end: null, instant: true }, window), '', 'instant schedule is excluded from D-day');
assert.match(renderRow({ ...ongoing, end: '2026-11-30' }, window, games), /calendar-dday">D-1</);
assert.match(renderDetails({ ...ongoing, end: '2026-11-29' }, games, window), /calendar-dday">D-Day</);

// P1-1: Filter persistence distinguishes first visit, all-off, offline-only, and corrupt storage.
function memoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
}
const validGamesSet = new Set(games.map(g => g.id));
assert.equal(readFilters(memoryStorage(), validGamesSet, allTypes), null, 'first visit has no saved filter');
const beforeSilver = { games: ['hsr', 'zzz', 'genshin', 'nte', 'wuwa'], types: ['gacha'] };
for (const [prefs, expected] of [[beforeSilver, [...validGamesSet]], [{ ...beforeSilver, allGames: false }, beforeSilver.games],
    [{ ...beforeSilver, games: ['nte'] }, ['nte']]]) {
  const saved = memoryStorage({ [FILTER_STORAGE_KEY]: JSON.stringify(prefs) });
  assert.deepEqual([...readFilters(saved, validGamesSet, allTypes).games], expected, '기존 전체와 직접 고른 게임을 구분');
}
const emptyAllOff = readFilters(memoryStorage({ [FILTER_STORAGE_KEY]: JSON.stringify({ games: [], types: [] }) }), validGamesSet, allTypes);
assert.deepEqual([...emptyAllOff.games], [], 'explicit all-off games state is preserved');
assert.deepEqual([...emptyAllOff.types], [], 'explicit all-off types state is preserved');
const offlineOnly = readFilters(memoryStorage({ [FILTER_STORAGE_KEY]: JSON.stringify({ games: [], types: ['offline'] }) }), validGamesSet, allTypes);
assert.deepEqual([...offlineOnly.games], []);
assert.deepEqual([...offlineOnly.types], ['offline'], 'offline filter persists independently of games');
for (const bad of ['{broken', 'null', '[]', JSON.stringify({ games: ['unknown'], types: ['gacha'] }), JSON.stringify({ games: 'hsr', types: [] })]) {
  assert.equal(readFilters(memoryStorage({ [FILTER_STORAGE_KEY]: bad }), validGamesSet, allTypes), null, 'corrupt storage falls back to defaults');
}
const persistedStore = memoryStorage({ [FILTER_STORAGE_KEY]: JSON.stringify({ games: [], types: ['offline'] }) });
const pButtons = games.map(g => control({ calendarGame: g.id }));
const pTypeButtons = [...allTypes].map(type => {
  const button = control({ calendarType: type });
  button.setAttribute('aria-pressed', String(DEFAULT_TYPES.has(type)));
  return button;
});
const pReset = control();
const pNodes = Object.fromEntries(['rows', 'axis', 'range', 'count', 'empty', 'checked', 'tooltip'].map(id => [`[data-calendar-${id}]`, control()]));
pNodes['.calendar-scroll'] = control();
pNodes['[data-calendar-reset]'] = pReset;
const pDoc = control();
pButtons[0].focus = () => { pDoc.activeElement = pButtons[0]; };
globalThis.addEventListener = () => {};
globalThis.document = pDoc;
mount({
  querySelectorAll(s) { return s === '[data-calendar-game]' ? pButtons : pTypeButtons; },
  querySelector(s) { return pNodes[s]; },
}, { checkedAt: today, games, events: testEvents, versionTimeline: activeTimeline }, { storage: persistedStore });
assert.ok(pButtons.every(b => b.getAttribute('aria-pressed') === 'false'), 'mounted calendar restores all-off games');
assert.equal(pTypeButtons.find(b => b.dataset.calendarType === 'offline').getAttribute('aria-pressed'), 'true');
assert.equal(pReset.hidden, false, 'reset button is visible when customized');
assert.deepEqual([...pNodes['[data-calendar-rows]'].innerHTML.matchAll(/data-calendar-row="([^"]+)"/g)].map(m => m[1]), ['offline-row']);
pReset.events.click();
assert.ok(pButtons.every(b => b.getAttribute('aria-pressed') === 'true'), 'reset restores all games');
assert.equal(pReset.hidden, true, 'reset hides after restoring defaults');
assert.equal(pDoc.activeElement, pButtons[0], 'keyboard reset moves focus to the first game filter');
assert.equal(persistedStore.getItem(FILTER_STORAGE_KEY), null, 'reset clears persisted storage');
{
  const oldLocation = globalThis.location, oldHistory = globalThis.history;
  const prefs = JSON.stringify({ games: [], types: ['offline'] });
  const storage = memoryStorage({ [FILTER_STORAGE_KEY]: prefs });
  const events = [...testEvents, { ...unknown, id: 'genshin-pickup', type: 'gacha', game: 'genshin', start: today }];
  function searchRows(search) {
    globalThis.location = new URL('https://example.test/archive/' + search + '#calendar-title');
    mount({
      querySelectorAll(s) { return s === '[data-calendar-game]' ? pButtons : pTypeButtons; },
      querySelector(s) { return pNodes[s]; },
    }, { checkedAt: today, games, events, versionTimeline: activeTimeline }, { storage });
    assert.equal(storage.getItem(FILTER_STORAGE_KEY), prefs, 'search does not replace stored preferences');
    return [...pNodes['[data-calendar-rows]'].innerHTML.matchAll(/data-calendar-row="([^"]+)"/g)].map(m => m[1]).sort();
  }
  try {
    globalThis.history = { replaceState(_state, _title, url) { globalThis.location = url; } };
    assert.deepEqual(searchRows('?schedule=genshin&category=pickup'), ['genshin-pickup']);
    assert.deepEqual(searchRows('?category=pickup'), ['gacha-row', 'genshin-pickup']);
    assert.deepEqual(searchRows('?schedule=genshin&category=offline'), ['offline-row']);
    assert.deepEqual(searchRows('?category=unknown'), ['offline-row']);
    assert.deepEqual(searchRows('?schedule=hsr'), ['offline-row'], 'game-only links retain saved types');
    assert.deepEqual(searchRows('?category=pickup&calendarEvent=ongoing'), ['offline-row', 'ongoing']);
    assert.deepEqual(searchRows(''), ['offline-row']);
    for (const type of allTypes) {
      assert.deepEqual(searchRows('?schedule=hsr&category=' + type), [type === 'event' ? 'ongoing' : type + '-row']);
    }
    searchRows('?schedule=genshin&category=pickup&keep=1');
    pTypeButtons.find(b => b.dataset.calendarType === 'event').events.click();
    assert.equal(globalThis.location.search, '?keep=1');
    assert.equal(globalThis.location.hash, '#calendar-title');
    assert.deepEqual([...readFilters(storage, validGamesSet, allTypes).types], ['gacha', 'event']);
  } finally {
    if (oldLocation) globalThis.location = oldLocation; else delete globalThis.location;
    if (oldHistory) globalThis.history = oldHistory; else delete globalThis.history;
  }
}
globalThis.addEventListener = oldFocus;
delete globalThis.document;


// Public calendar. Use the compact source directly to keep these checks
// independent of build time, browser time zone and the date of the next run.
{
  const { rewardSummary, weekEnd, attendanceDeadline, needsReview } = require('../site/calendar.js');
  const { file, changesFile, previousCalendar, groupByGame, remainingDeadline } = require('../site/calendar-tools.js');
  const now = stamp('2026-12-20T01:40:00+09:00'), w = windowFor(now);
  const gamesSet = new Set(games.map(game => game.id));
  const source = JSON.parse(calendarSection(data, games, String, 'test').match(/id="game-calendar-data">(.*?)<\/script>/s)[1]).events;
  const byId = id => source.find(row => row.id === id);
  const compactLabel = row => renderRow(row,w,games).match(/class="calendar-bar-cutoff">([^<]*)</)[1];
  assert.equal(compactLabel(byId('hsr-48-ellen')), '12/23 → 2/1 04:59');
  assert.equal(compactLabel({...byId('hsr-48-ellen'), end:null, endUnknown:true}), '12/23 → 종료 미공개');
  assert.equal(compactLabel(byId('wuwa-endstate-matrix-nightmares-end-1')), '12/29 05:00 → 4.1 점검 전');
  assert.equal(compactLabel(byId('zzz-34-kafka')), '1/1 → 1/21 15:59');
  const shiyu = byId('zzz-34-shiyu-defense-20261225');
  assert.equal(compactLabel(shiyu), '12/25 → 1/8 04:59');
  assert.equal(period(shiyu), '12/25 05:00 → 1/8 04:59');
  assert.equal(compactLabel(byId('wuwa-40-main-quest-reward')), '12/22 → 2/1 12:59');
  assert.equal(compactLabel(byId('wuwa-40-return-invitation')), '12/22 → 2/2 00:59');
  const cinderella = byId('silverpalace-cinderella');
  assert.equal(compactLabel(cinderella), '1/4 12:59');
  assert.equal(period(cinderella), '12/14 12:00 → 1/4 12:59');
  const { drawDeadline } = require('../site/calendar.js');
  for (const [id,kind] of [['silverpalace-cinderella','character'],['silverpalace-motive','motive']]) {
    assert.equal(byId(id).drawBanner,kind);
    assert.equal(drawDeadline(byId(id)),stamp('2027-01-04T13:00:00+09:00'));
  }
  for (const id of ['wuwa-40-collab-characters','wuwa-40-collab-weapons']) assert.equal(drawDeadline(byId(id)),null);
  assert.equal(byId('hsr-48-robin-summer').end, byId('hsr-48-aventurine-wave').start);
  assert.equal(compactLabel(byId('hsr-fate-ubw-collaboration-warps')), '종료 미공개 · 12/30 확인');
  for (const [id, lastMinute, quantity] of [
    ['nte-16-stream-drops', '1/6 00:59', 50],
    ['nte-16-discord-login', '1/24 00:59', 100],
    ['nte-16-next-time', '1/13 06:59', 60],
    ['wuwa-40-discord', '1/5', 100],
  ]) {
    const check = byId(id);
    assert.equal(check.type, 'web');
    assert.ok(period(check).endsWith(lastMinute), id);
    assert.equal(check.rewards.filter(r => r.name === (check.game === 'nte' ? '환석' : '별의 소리'))
      .reduce((sum, reward) => sum + reward.quantity, 0), quantity, id);
    assert.deepEqual(rewardSummary([check], { now: stamp('2026-12-30') }).limited, [], id);
  }
  const discount = byId('wuwa-38-hiyuki-lune-noire-discount');
  const maintenance = stamp(byId('wuwa-40-embers-of-the-everbright').start);
  assert.equal(stamp(discount.end), maintenance);
  assert.equal(visible(discount,windowFor(maintenance - 1),gamesSet,DEFAULT_TYPES),true);
  assert.equal(visible(discount,windowFor(maintenance),gamesSet,DEFAULT_TYPES),false);
  assert.equal(compactLabel(discount),'12/22 04:59');
  assert.deepEqual(rewardSummary([discount],{now}).limited, [], 'a paid outfit is not a free draw reward');
  const stygian = byId('genshin-73-stygian-onslaught');
  assert.equal(period(stygian), '12/23 11:00 → 1/26 04:59');
  assert.equal(visible(stygian,windowFor(stamp('2027-01-26T05:00:00+09:00')),gamesSet,allTypes),false);
  assert.match(renderDetails(stygian,games,w), /혼란 폭주 1\/2 04:59까지/);
  assert.equal(period(byId('genshin-73-winds-refrain')), '12/31 11:00 → 1/18 04:59');
  const honor = byId('hsr-48-nameless-honor');
  const honorNow = stamp('2027-01-30');
  assert.match(renderDetails(honor,games),/2\/1 04:59.*구매 마감 2\/1 03:59 · 웹 구매 1\/31 04:59/);
  assert.deepEqual(partsFor(honor,stamp(honor.webPurchaseEnd)).map(p => p.id),['start','end','purchaseEnd']);
  assert.deepEqual(rewardSummary([honor],{now:honorNow}).limited, [], 'paid pass rewards stay out of free draw totals');
  const quest = byId('hsr-47-discord-quest');
  const marker = linkedEvent(quest,now);
  assert.equal(visible(quest,w,gamesSet,allTypes),false, 'participation is over');
  assert.equal(position(marker,w).point,true);
  assert.ok(position(marker,w).left > 0);
  assert.equal(compactLabel(marker),'보상 수령 · 12/21 12:00 전');
  assert.ok(compareRows(marker,discount) < 0 && compareRows(marker,{...discount,end:'2026-12-21'}) > 0);
  assert.match(renderDetails(marker,games,w),/11\/11 → 12\/1.*코드 입력·보상 수령 마감 12\/21 12:00 전/);
  assert.equal(linkedEvent(quest, stamp(quest.end)-1),quest);
  assert.equal(linkedEvent(quest, stamp(quest.redemptionEnd)),quest);
  assert.equal(linkedEvent({...quest, cancelledParts:['redemptionEnd']},now).claimFor, undefined);
  const order = types => groupEvents(source.filter(item => visible(item,w,gamesSet,types)),w.today).sort(compareRows);
  const defaultRows = order(DEFAULT_TYPES);
  const findRow = (rows, id) => rows.findIndex(row => (row.members || [row]).some(item => item.id === id));
  const names = defaultRows.map(row => row.representativeTitle || row.title);
  assert.ok(names.findIndex(name => name.includes('활력제 충전')) >= 0);
  assert.ok(names.findIndex(name => name.includes('활력제 충전')) < names.findIndex(name => name.includes('코스튬 선물')));
  assert.match(order(allTypes)[0].title, /성수 현장 인증/);
  const ahaRow = defaultRows[findRow(defaultRows, 'hsr-47-aha')];
  assert.match(ahaRow.representativeTitle, /아하·아케론 외 2명 \/ 광추 4종/);
  assert.equal(ahaRow.pickups.length,8);
  const details = renderDetails(ahaRow,games,w);
  for (const member of ahaRow.members) {
    assert.ok(details.includes('data-calendar-share="' + member.id + '"') && details.includes(period(member)));
  }
  for (const types of [DEFAULT_TYPES, allTypes, new Set(['gacha','event'])]) {
    const rows = order(types);
    const ends = rows.map(row => row.instant ? stamp(row.start) : row.end ? stamp(row.end) : Infinity);
    assert.ok(ends.every((time,i) => i === 0 || ends[i-1] <= time));
  }
  const earlyType = { ...ongoing, type:'gacha', start:'2026-11-20' };
  assert.ok(compareRows(earlyType,ongoing) < 0, 'equal deadlines prioritize a later-starting pickup');
  assert.ok(compareRows(ongoing,{...ongoing,start:earlyType.start}) < 0, 'ties use the uncut start');
  const alert = { ...byId('hsr-fate-ubw-collaboration-warps'), ongoingAsOf: '2026-12-12' };
  assert.ok(needsReview(alert,w));
  assert.match(period(alert),/종료 미공개 · 12\/12 확인/);
  assert.equal(dDay(alert,w),'');
  assert.equal(partsFor(alert,now).length,0);
  const replacement = byId('silverpalace-red-rose');
  assert.match(period(replacement),/1\/24까지 · 1\/25 교체/);
  assert.match(file([replacement],games,now),/DTSTART;VALUE=DATE:20270125/);
  assert.doesNotMatch(file([replacement,byId('silverpalace-cinderella')],games,now),/BEGIN:VALARM|DTSTART:20270124T150000Z/);
  assert.equal(dDay(replacement,windowFor(stamp('2027-01-23'))),'');
  assert.doesNotMatch(renderDetails(marker,games,w),/참여 완료|수령 완료|<input/);
  const event = byId('zzz-34-visitor-login');
  const login = attendanceDeadline(event);
  assert.equal(login.start,stamp('2027-01-05T05:00:00+09:00'));
  assert.equal(login.cutoff,stamp('2027-01-06T05:00:00+09:00'));
  assert.match(renderDetails(event,games,w),/첫 로그인 1\/6 04:59까지/);
  for (const attendance of [undefined,{days:7,resetHourKST:5},{days:7,resetHourKST:5,makeup:true}]) {
    assert.equal(attendanceDeadline({...event,attendance}),null);
  }
  assert.equal(weekEnd(now),stamp('2026-12-27'));
  assert.equal(weekEnd(stamp('2026-12-26T23:59:59+09:00')),weekEnd(now));
  assert.equal(weekEnd(stamp('2026-12-27')),stamp('2027-01-03'));
  const sample = { ...ongoing, start:'2026-12-19', end:'2026-12-27T00:00:00+09:00', rewards:[
    {name:'성옥',quantity:1200,permanent:200,drawPreview:true},
    {name:'성옥',quantity:1200,permanent:200,drawPreview:true},
    {name:'전용 티켓',quantity:null},{name:'침식 터널 보상 2배',quantity:null},
    {name:'추첨권',quantity:2,drawPreview:true},{name:'미검증',quantity:900},
  ] };
  const fixture = [sample,{...sample,id:'next',end:'2026-12-27T00:01:00+09:00'},
    {...sample,id:'other-game',game:'zzz'},{...sample,id:'other-type',type:'login'},
    {...sample,id:'cancelled',cancelled:true},{...sample,id:'uncertain',endEstimated:true},
    {...sample,id:'not-open',start:'2026-12-21'},{...sample,id:'ended',end:'2026-12-20'}];
  const options = { now,games:new Set(['hsr']),types:DEFAULT_TYPES,until:weekEnd(now) };
  const summary = rewardSummary(fixture,options);
  assert.deepEqual(summary.limited.map(p => p.quantity),[1000]);
  assert.deepEqual(summary.permanent.map(p => p.quantity),[200]);
  assert.deepEqual(summary.unknown.map(p => p.name),['전용 티켓']);
  assert.deepEqual(summary.extras.map(p => p.kind),['배율','추첨']);
  assert.equal(groupByGame(rewardSummary(fixture,{...options,until:Infinity}).limited).get('hsr').get('성옥').count,2000);
  assert.equal(rewardSummary(fixture,{...options,types:new Set()}).limited.length,0);
  const live = rewardSummary(source,options);
  assert.equal(groupByGame(live.limited).get('hsr').get('성옥').count,1520);
  assert.equal(groupByGame(live.permanent).get('hsr').get('성옥').count,200);
  for (const name of ['Bangboo 티켓','영웅의 경험','모라','신용 포인트']) {
    const images = source.flatMap(row => row.rewards || []).filter(row => row.name === name).map(row => row.image);
    assert.ok(images.length > 0 && images.every(Boolean) && new Set(images).size === 1,name);
  }

  // An ended activity can still carry a future independent claim deadline.
  const post = byId('hsr-47-discord-quest');
  assert.equal(remainingDeadline(post,now).id,post.id);
  assert.equal(remainingDeadline(post,stamp(post.redemptionEnd)),undefined);
  const afterPlay = file([post],games,now);
  assert.equal(previousCalendar(afterPlay).size,1);
  assert.match(afterPlay,/\.redemptionEnd@pasame.github.io/);
  assert.doesNotMatch(afterPlay,/\.period@|\.start@/);
  const pending = {...sample, id:'purchase', end:'2026-12-19T04:00:00+09:00',purchaseEnd:'2026-12-22T01:00:00+09:00',webPurchaseEnd:'2026-12-22'};
  assert.deepEqual(partsFor(pending,now).map(p => p.id),['purchaseEnd','webPurchaseEnd']);
  const first = {...sample,start:'2026-12-19T01:00:00+09:00',id:'stable'};
  const second = {...first,end:'2026-12-29T05:00:00+09:00'};
  const extra = {...first,id:'other'};
  const original = file([first,first,extra],games,now);
  assert.equal(previousCalendar(original).size,2);
  assert.equal(changesFile(original,[first,extra],games,now+1).file,'');
  const delta = changesFile(original,[second,extra],games,now+1);
  assert.equal(delta.changed,1);
  assert.equal(delta.cancelled,0);
  assert.match(delta.file,/SEQUENCE:1/);
  assert.match(delta.file,/DTEND:20261228T200000Z/);
  assert.deepEqual([...previousCalendar(delta.file).keys()],['hsr.stable.period@pasame.github.io']);
  assert.equal(changesFile(delta.file,[second],games,now+2).file,'');
  const cancel = changesFile(delta.file,[{...second,cancelled:true}],games,now+3);
  assert.equal(cancel.cancelled,1);
  assert.match(cancel.file,/SEQUENCE:2/);
  assert.match(cancel.file,/STATUS:CANCELLED/);
  assert.equal(changesFile(cancel.file,[{...second,cancelled:true}],games,now+4).file,'');
  const archived = changesFile(original,[extra],games,now);
  assert.equal(archived.absent,1);
  assert.equal(archived.file,'','a missing source entry is not a verified cancellation');
  const altered = changesFile(original,[{...second,start:'2026-12-19'},extra],games,now);
  assert.equal(altered.changed,2);
  assert.equal(altered.cancelled,1);
  assert.equal(changesFile('invalid',[first],games,now),null);
}

console.log(`PASS calendar: ${ids.size} source-backed events, KST and week-year boundaries, ordering, independent filters, details and assets`);
