'use strict';

const { stamp } = require('./calendar.js');
const { characterCost } = require('./party-costs.cjs');

const starward = new Set(['memory','fiction','shadow']);
const supported = { manual: 2, memory: 2, fiction: 2, shadow: 2, arbitration: 3, abyss: 2, stygian: 3, toa: 4, whiwa: 2, orbit: 2, brainstorm: 2 };

function plannerIndex(game, data, modes, calendar, profiles, prefix) {
  if (!data || !modes.length) return '';
  const elements = game === 'genshin' ? new Map(require('./game-catalogs/genshin.json').characters.map(c=>[c.id,c.element])) : null;
  const people = Object.fromEntries(data.roster.map(p => [p.id, { name:p.name, img:prefix + p.portrait,
    href: p.detail && prefix + p.detail, aliases: p.aliases,
    element: elements?.get(p.id),
    cost: game === 'hsr' ? characterCost(p.id) : undefined }]));
  const lookup = new Map(profiles.map(p => [p.id, p.characterId]));
  const teams = data.teams.map(t => ({ members: t.members, href: prefix + t.href }));
  const events = new Map(calendar.events.map(e => [e.id, e]));
  const sources = {};
  for (const mode of modes) {
    if (!supported[mode.id]) continue;
    sources[mode.id] = (mode.cycles || []).map(cycle => {
      const e = events.get(cycle.event);
      if (!e || !e.end || e.endUnknown || e.endPrecision) return null;
      // A single pair of teams clears all chambers. A chamber is not a party.
      const rooms = (cycle.sides || cycle.rooms || []).slice(0, starward.has(mode.id) ? 3 : supported[mode.id]).map(room => {
        const members = (room.party || []).map(id => game === 'hsr' ? lookup.get(id) : id);
        const complete = members.length === (data.teams[0].members.length) && members.every(id => people[id]);
        return { label:room.name, tip:game === 'wuwa' || cycle.sides ? room.tip : undefined, boss:room.boss,
          side:room.side, check:room.check, general:room.general,
          members: complete ? members : [] };
      });
      return { id:cycle.event, start:stamp(e.start), end:stamp(e.end),
        track:cycle.track, time:cycle.time,
        estimated: !!(e.endEstimated || e.startEstimated), rooms };
    }).filter(Boolean);
  }
  if (!Object.keys(sources).length) return '';
  return '<script type="application/json" data-plan-index>' +
    JSON.stringify({ game, people, teams, sources, prefix }).replace(/</g, '\\u003c') + '</script>';
}

function orbitTimer() {
  const input = (label,field) => `<label>${label}<input type="number" min="0" step="1" inputmode="numeric" data-sec="${field}"></label>`;
  return `<label class="mp-track">구간<select data-mp-track><option value="shared">전·후반 · 공유 시간</option><option value="split">시즌 17부터 종착역 · 개별 시간</option></select></label>
    <div class="mp-clocks">
    <fieldset class="mp-timer" data-clock="shared"><legend>6번째 역부터 · 공유 시간(초)</legend>
      ${input('제한 시간','limit')}${input('목표 잔여','target')}${input('전반 소요','front')}
      ${input('후반 소요','back')}${input('추가 목표 잔여','other')}
      <output aria-live="polite">제한·목표·전반 시간을 입력하세요.</output></fieldset>
    ${['상단','중단','하단'].map(t => `<fieldset class="mp-timer" data-clock="split" hidden><legend>${t} · 개별 시간(초)</legend>
      ${input('제한 시간','limit')}${input('목표 잔여','target')}${input('소요','front')}
      <output aria-live="polite">시간을 입력하세요.</output></fieldset>`).join('')}
    </div>`;
}

function plannerPanel(id, prefix, game) {
  if (!supported[id]) return '';
  const label = { toa:'탑별 편성·피로도', abyss:'나선 전·후반 편성', stygian:'난이도별 3라운드 편성', brainstorm:'가설별 두 팀 편성', orbit:'구간별 편성·남은 시간', manual:'보유 캐릭터로 자동 편성' }[id] || '보유 우선 편성';
  const num = supported[id];
  return `<details class="multi-plan" data-multi-planner="${id}" data-size="${num}" hidden>
    <summary>${label}</summary>
    ${id === 'orbit' ? orbitTimer() : ''}
    ${id === 'stygian' ? '<label class="mp-track">난이도<select data-mp-difficulty><option value="easy">보통</option><option value="trained">숙련</option><option value="hard">어려움</option><option value="menacing" selected>위험</option><option value="fearless">극한</option><option value="dire">절망</option></select></label>' : ''}
    <div class="mp-tools">
      ${starward.has(id) ? '<label><input type="checkbox" data-mp-starward> 스타라이즈 3파티</label>' : ''}
      <label><input type="checkbox" data-mp-own checked> 보유 우선</label>
      <label><input type="checkbox" data-mp-only> 보유만</label>
      <a href="${prefix}tools/${game}-parties/index.html">보유 목록 →</a>
      <button type="button" data-mp-reset>고정 해제</button>
      <small data-mp-storage></small>
    </div>
    <div class="mp-status" data-mp-status role="status"></div>
    <div class="mp-grid" data-mp-grid></div>
    ${game === 'hsr' && id !== 'manual' ? `<a data-mp-copy hidden href="${prefix}tools/hsr-teams/index.html">자유 편성에서 비교 →</a>` : ''}
    <div data-mp-materials></div>
    ${id === 'manual' ? '<button type="button" data-mp-apply>현재 편성에 적용</button>' : ''}
  </details>`;
}
module.exports = { plannerIndex, plannerPanel };
