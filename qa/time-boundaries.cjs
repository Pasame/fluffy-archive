'use strict';

// Maintainer-only audit. An empty window is a research lead, not a release
// date, a replacement code, or a reason to publish an invented rotation.
const fs = require('node:fs');
const path = require('node:path');
const { stamp } = require('../site/calendar.js');
const { calendarEvents } = require('../site/calendar.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { roundState } = require('../site/endgame.js');
const day = 86400000;
const local = time => new Date(time + 9 * 3600000).toISOString().slice(0, -1) + '+09:00';

function codeInterval(row) {
  if (row.availability === 'permanent' && row.validThrough) throw new Error('영구 코드 기한 중복 ' + row.code);
  const {validFrom, validThrough} = row;
  return {
    id: row.code,
    start: validFrom ? stamp(validFrom) : -Infinity,
    // The notice says "through", whereas the site uses an exclusive end.
    end: validThrough ? stamp(validThrough) + (validThrough.length === 10 ? day : 1000) : Infinity,
  };
}

function timedRecord(id, row) {
  if (!row?.start) throw new Error('시작 정보 누락 ' + id);
  const kst = value => stamp(value.length > 10 && !/(?:Z|[+-]\d\d:?\d\d)$/i.test(value) ? value + '+09:00' : value);
  return {
    id, start:kst(row.start), end:row.end ? kst(row.end) : Infinity,
    estimated:Boolean(row.estimated || row.startEstimated || row.endEstimated),
    dayOnly:row.start.length === 10,
    imprecise:Boolean(row.endPrecision || row.end?.length === 10 || row.endDisplay?.includes('시각 미공개')),
  };
}

function windows(calendar, modes, codes, recommendations) {
  const events = new Map(calendarEvents(calendar.events.filter(e => e.type === 'endgame'), recommendations)
    .map(e => [e.id, e]));
  const groups = [];
  for (const [game, list] of Object.entries(modes)) {
    const versions = calendar.versionTimeline[game] || [];
    groups.push({ game, kind:'version', label:'버전', rows:versions.map(r => timedRecord(r.version, r)) });
    groups.push({ game, kind:'code', label:'리딤', rows:codes.filter(r => r.game === game).map(codeInterval) });
    for (const mode of list) {
      if (game !== 'zzz' && !mode.cycles?.length) continue;
      const ids = game === 'zzz'
        ? recommendations.rotations.filter(r => r.mode === mode.mode).map(r => r.id)
        : mode.cycles.map(c => c.event);
      groups.push({ game, kind:'round', mode:mode.id, label:mode.title,
        breaks:(mode.breaks || []).map(b => {
          if (!b.source || !(stamp(b.start) < stamp(b.end))) throw new Error('휴식기 근거·기간 확인 ' + mode.title);
          return { start:stamp(b.start), end:stamp(b.end) };
        }),
        rows:ids.map(id => timedRecord(id, events.get(id))) });
    }
  }
  return groups;
}

function snapshot(group, when) {
  const active = group.rows.filter(row => row.start <= when && when < row.end);
  // The calendar week label follows the latest announced version start.
  // A day-only start may coincide with an older version's timed maintenance.
  const selected = group.kind === 'version' ? active.slice(-1) : active;
  return selected.map(row => ({ id:row.id, state:roundState(row, when) }));
}

function scanTimeBoundaries(groups, now = Date.now(), until = now + 42 * day) {
  const checks = [], gaps = [];
  for (const group of groups) {
    const { game, kind, label, mode } = group;
    const tags = { game, kind, label, ...(mode && { mode }) };
    const times = new Set();
    const seen = new Set();
    for (const row of group.rows) {
      if (!row.id || seen.has(row.id) || !(row.start < row.end)) throw new Error(game + ' ' + label + ' ID·기간 확인 ' + row.id);
      seen.add(row.id);
      if (Number.isFinite(row.start)) times.add(row.start);
      if (Number.isFinite(row.end)) times.add(row.end);
    }
    for (const pause of group.breaks || []) {
      times.add(pause.start);
      times.add(pause.end);
    }
    const sorted = [...times].sort((a,b) => a-b);
    for (const time of sorted) {
      const samples = [time - 1, time, time + 1].map(t => snapshot(group, t));
      checks.push({ ...tags, at:local(time), before:samples[0], exact:samples[1], after:samples[2] });
    }
    // Only report present or upcoming gaps to editors. Keep all historical
    // before/at/after samples in JSON for repeatable boundary regressions.
    for (const at of [now, ...sorted.filter(t => t > now && t <= until)]) {
      if (snapshot(group, at).length || group.breaks?.some(b => b.start <= at && at < b.end)) continue;
      const next = sorted.find(t => t > at && snapshot(group, t).length);
      const previous = gaps.at(-1);
      if (previous?.game === game && previous.label === label && previous.next === (next ? local(next) : null)) continue;
      gaps.push({ ...tags, at:local(at), next:next ? local(next) : null });
    }
  }
  gaps.sort((a,b) => a.at.localeCompare(b.at));
  return { at:local(now), until:local(until), checks, gaps };
}

function rotationWarnings(groups, now = Date.now()) {
  const warnings = [];
  for (const group of groups.filter(g => g.kind === 'round')) {
    const active = group.rows.filter(r => r.start <= now && now < r.end);
    const end = active.length ? Math.max(...active.map(r => r.end)) : now;
    if (end > now + 3 * day) continue;
    const next = group.rows.filter(r => r.start > now && r.end > end).sort((a,b) => a.start-b.start)[0];
    const pause = group.breaks?.find(r => r.start <= end && end < r.end);
    const uncertain = active.some(r => r.end === end && (r.estimated || r.imprecise));
    // Do not infer a maintenance window from a gap between two unrelated notices.
    const status = pause ? '휴식기' : next?.estimated || uncertain ? '시각 확인' :
      next ? (active.length && next.start <= end ? '교체 예정' : '공개 예정') : '후속 자료 미등록';
    warnings.push({ game:group.game, mode:group.mode, label:group.label, status,
      end:active.length ? local(end) : null, next:next ? local(next.start) : null,
      dateOnly:!!next?.dayOnly, endTimeUnknown:active.some(r => r.end === end && r.imprecise),
      resume:pause ? local(pause.end) : null });
  }
  return warnings.sort((a,b) => (a.end || '').localeCompare(b.end || ''));
}

function dataWindows() {
  const read = file => JSON.parse(fs.readFileSync(path.join(__dirname,'..','site',file),'utf8'));
  return windows(read('calendar.json'), read('endgame.json'), read('redeem-codes.json').codes, loadRecommendations());
}

function reportRotations(rows, write = console.log) {
  const short = (date, dayOnly) => date.slice(5,dayOnly ? 10 : 16).replace('T',' ');
  for (const row of rows) {
    const missing = row.status === '후속 자료 미등록';
    const flag = process.env.GITHUB_ACTIONS && missing ? '::warning::' : '';
    write(flag + '[회차 · KST] ' + row.game + ' ' + row.label + ' · ' +
      (row.end ? short(row.end, row.endTimeUnknown) + (row.endTimeUnknown ? ' 교체일 · ' : ' 종료 · ') : '현재 회차 없음 · ') + row.status +
      (row.resume || row.next ? ' ' + short(row.resume || row.next, !row.resume && row.dateOnly) : ''));
  }
}

function audit(now = Date.now()) {
  const groups = dataWindows();
  return { ...scanTimeBoundaries(groups, now), warnings:rotationWarnings(groups, now) };
}

if (require.main === module) {
  const arg = process.argv.find(value => value.startsWith('--at='));
  const now = arg ? stamp(arg.slice(5)) : Date.now();
  if (!Number.isFinite(now)) throw new Error('--at=2026-12-18T05:00:00+09:00 형식으로 지정해 주세요.');
  const report = audit(now);
  if (process.argv.includes('--alerts')) reportRotations(report.warnings);
  else if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('KST ' + report.at + ' · 경계 ' + report.checks.length + '개 · 6주 내 확인할 공백 ' + report.gaps.length + '건');
    for (const gap of report.gaps) {
      console.log(gap.at.slice(0,16).replace('T',' ') + '  ' + gap.game + ' · ' + gap.label +
        (gap.next ? ' → ' + gap.next.slice(0,16).replace('T',' ') : ' · 후속 자료 미등록'));
    }
  }
}

module.exports = { codeInterval, windows, snapshot, scanTimeBoundaries, rotationWarnings, reportRotations, audit };
