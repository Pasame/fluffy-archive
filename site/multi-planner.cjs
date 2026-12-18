'use strict';

const { stamp } = require('./calendar.js');

const starward = new Set(['memory','fiction','shadow']);
const supported = { manual: 2, memory: 2, fiction: 2, shadow: 2, arbitration: 3, abyss: 2, toa: 4, whiwa: 2, orbit: 2 };

function plannerIndex(game, data, modes, calendar, profiles, prefix) {
  if (!data || !modes.length) return '';
  const people = Object.fromEntries(data.roster.map(p => [p.id, { name:p.name, img:prefix + p.portrait,
    href: p.detail && prefix + p.detail, aliases: p.aliases }]));
  const lookup = new Map(profiles.map(p => [p.id, p.characterId]));
  const teams = data.teams.map(t => ({ members: t.members, href: prefix + t.href }));
  const events = new Map(calendar.events.map(e => [e.id, e]));
  const sources = {};
  for (const mode of modes) {
    if (!supported[mode.id]) continue;
    sources[mode.id] = (mode.cycles || []).map(cycle => {
      const e = events.get(cycle.event);
      if (!e || !e.end || e.endUnknown || e.endPrecision) return null;
      const rooms = (cycle.rooms || []).slice(0, starward.has(mode.id) ? 3 : supported[mode.id]).map(room => {
        const members = (room.party || []).map(id => game === 'hsr' ? lookup.get(id) : id);
        const complete = members.length === (data.teams[0].members.length) && members.every(id => people[id]);
        return { label:room.name, tip:game === 'wuwa' ? room.tip : undefined, boss:room.boss,
          members: complete ? members : [] };
      });
      return { id:cycle.event, start:stamp(e.start), end:stamp(e.end),
        estimated: !!(e.endEstimated || e.startEstimated), rooms };
    }).filter(Boolean);
  }
  if (!Object.keys(sources).length) return '';
  return '<script type="application/json" data-plan-index>' +
    JSON.stringify({ game, people, teams, sources, prefix }).replace(/</g, '\\u003c') + '</script>';
}

function plannerPanel(id, prefix, game) {
  if (!supported[id]) return '';
  const label = { toa:'탑별 편성·피로도', abyss:'나선 전·후반 편성', orbit:'전·후반 편성·공유 시간', manual:'보유 캐릭터로 자동 편성' }[id] || '보유 우선 편성';
  const num = supported[id];
  return `<details class="multi-plan" data-multi-planner="${id}" data-size="${num}" hidden>
    <summary>${label}</summary>
    <div class="mp-tools">
      ${starward.has(id) ? '<label><input type="checkbox" data-mp-starward> 스타라이즈 3파티</label>' : ''}
      <label><input type="checkbox" data-mp-own checked> 보유 우선</label>
      <a href="${prefix}tools/${game}-parties/index.html">보유 목록 →</a>
      <button type="button" data-mp-reset>고정 해제</button>
      <small data-mp-storage></small>
    </div>
    <div class="mp-status" data-mp-status role="status"></div>
    <div class="mp-grid" data-mp-grid></div>
    <div data-mp-materials></div>
    ${id === 'manual' ? '<button type="button" data-mp-apply>현재 편성에 적용</button>' : ''}
    ${id === 'orbit' ? `<fieldset class="mp-timer"><legend>6번째 역부터 · 공유 시간(초)</legend>
      ${['제한 시간','목표 잔여','전반 소요'].map(label => `<label>${label}<input type="number" min="0" step="1" inputmode="numeric"></label>`).join('')}
      <output aria-live="polite">시간을 입력하세요.</output></fieldset>` : ''}
  </details>`;
}
module.exports = { plannerIndex, plannerPanel };
