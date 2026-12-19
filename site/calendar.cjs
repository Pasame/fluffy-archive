const { TYPES, DEFAULT_TYPES } = require('./calendar.js');
const pickups = require('./calendar-pickups.json');
const { rewardChoices } = require('./limited-draws.cjs');
const drawRules = require('./draw-rules.json');
const modeByEvent = new Map(Object.entries(require('./endgame.json')).flatMap(([game, modes]) =>
  modes.flatMap(mode => (mode.cycles || []).map(cycle => [game + '/' + cycle.event, mode.id]))));
const profiles = require('./profiles.json');
const assets = require('./assets-manifest.json');
const docs = require('./content.json');
const { agents } = require('./zzz-agents.json');
const { bossAtlasAppearances, bossEncounterPath } = require('./zzz-boss-atlas.cjs');
const zzzPortraits = new Map(agents.map(agent => [agent.id, agent.portrait]));
const filterNames = { gacha: '픽업', event: '인게임', endgame: '엔드', web: '웹', login: '출석', claim: '접속', broadcast: '방송', update: '버전', offline: '행사' };
const EVENT_FIELDS = [
  'id', 'version', 'game', 'type', 'title', 'start', 'end', 'endDisplay', 'endVersion',
  'instant', 'endUnknown', 'ongoingAsOf', 'checkedAt', 'attendance', 'cancelled', 'cancelledParts', 'startEstimated', 'endEstimated', 'location',
  'purchaseEnd', 'webPurchaseEnd', 'redemptionEnd', 'endPrecision', 'purchaseDisplay',
];
const REWARD_FIELDS = ['name', 'quantity', 'image', 'note', 'maximum', 'permanent'];

// Reuse only a verified image of the same in-game item. Do not infer it from the reward class.
const images = new Map();
for (const event of require('./calendar.json').events) for (const reward of event.rewards || []) {
  if (reward.image) images.set(event.game + '/' + reward.name, reward.image);
}

const profileIds = new Map(profiles.map(profile => [profile.id, profile.characterId]));
const hsrGuideByImage = new Map();
for (const doc of docs) {
  if (doc.game !== 'hsr' || doc.kind !== 'character') continue;
  const asset = assets.characters?.[doc.upcoming?.characterId || profileIds.get(doc.id)];
  if (asset?.path) hsrGuideByImage.set(asset.path, `guides/${doc.id}/index.html`);
}

function pickFields(source, fields) {
  const result = {};
  for (const field of fields) {
    if (source[field] !== undefined) result[field] = source[field];
  }
  return result;
}

function compactEvent(event, featured, catalogs) {
  const entry = pickFields(event, EVENT_FIELDS);
  const mode = event.type === 'endgame' && modeByEvent.get(event.game + '/' + event.id);
  if (mode) entry.endgameMode = mode;
  if (event.rewards?.length) {
    const reviewed = drawRules[event.game] ? rewardChoices({ ...drawRules[event.game], id: event.game }, [event]) : [];
    if (reviewed.length) entry.drawPreview = true;
    entry.rewards = event.rewards.map(reward => {
      const fields = pickFields(reward, REWARD_FIELDS);
      const sameItem = images.get(event.game + '/' + reward.name);
      if (!fields.image && sameItem) fields.image = sameItem;
      if (reward.permanent != null && (!Number.isSafeInteger(reward.permanent) || reward.permanent <= 0 ||
          !Number.isSafeInteger(reward.quantity) || reward.permanent > reward.quantity)) throw new Error('상시 보상 확인 · ' + event.id);
      if (reward.drawPreview === true && reviewed.some(item => item.titleUnit === reward.name && item.cap === reward.quantity)) {
        fields.drawPreview = true;
      }
      return fields;
    });
  }
  // Only premium rate-ups enter the timeline. Other rewards and roster counts are independent.
  const items = (featured || event.pickups || []).filter(pickup =>
    event.type !== 'gacha' || pickup.rarity === 5 || pickup.rarity === 'S');
  if (items?.length) {
    entry.pickups = items.map(pickup => {
      const characterKey = pickup.characterId && `${event.game}-character-${pickup.characterId}`;
      const profile = catalogs?.get(event.game)?.entries.find(character => characterKey
        ? character.id === characterKey && [character.title, ...(character.searchAliases || [])].includes(pickup.name)
        : character.title === pickup.name && character.portrait === pickup.image);
      const agentPortrait = event.game === 'zzz' && zzzPortraits.get(pickup.agentId);
      const image = profile?.portrait || agentPortrait || pickup.image;
      let guideHref = profile?.href;
      if (event.game === 'hsr') guideHref = hsrGuideByImage.get(pickup.image);
      if (agentPortrait) guideHref = `games/zzz/agents/${pickup.agentId}/index.html`;
      return {
        name: pickup.name,
        kind: pickup.kind || (guideHref || pickup.characterId || pickup.agentId || /\/characters\//.test(image) ? 'character' :
          /^genshin-72-(?:polyphonic-harmony|frosty-court)-ode$/.test(event.id) ? 'outfit' : 'weapon'),
        ...(image ? { image } : {}),
        ...(guideHref ? { guideHref } : {}),
      };
    });
  }
  return entry;
}

function calendarEvents(events, recommendations, catalogs) {
  const entries = new Map(events.map(event => [event.id, compactEvent(event, pickups[event.id], catalogs)]));
  const bossNames = new Map((recommendations?.bosses || []).map(boss => [boss.id, boss.name]));
  for (const rotation of recommendations?.rotations || []) {
    const mode = rotation.mode === 'shiyu-defense' ? '시유 방어전' : rotation.mode === 'deadly-assault' ? '위험한 강습전' : '';
    if (!mode || !rotation.id || !(Date.parse(rotation.start) < Date.parse(rotation.end))) continue;
    const entry = entries.get(rotation.id) || {
      id: rotation.id, game: 'zzz', type: 'endgame', title: `${mode} · ${rotation.version} ${rotation.label}`,
    };
    const battles = bossAtlasAppearances({ rotations: [rotation] }).filter(row => bossNames.has(row.bossId)).map(row => ({
      label: row.kind === 'despair' ? '절망' : (row.kind === 'shiyu' ? '시유' : '강습') + '·' + row.slot.split('-')[1],
      boss: bossNames.get(row.bossId), href: bossEncounterPath(row.bossId, row.encounterId),
    }));
    entries.set(rotation.id, { ...entry, version: rotation.version, start: rotation.start, end: rotation.end, battles });
  }
  return [...entries.values()];
}

function calendarPayload(data, recommendations, catalogs) {
  return calendarEvents(data.events, recommendations, catalogs).map(event =>
    event.type === 'gacha' && event.endUnknown
      ? { ...event, checkedAt: event.ongoingAsOf || event.checkedAt || data.checkedAt } : event);
}

function calendarSection(data, games, escape, scriptVersion, recommendations, catalogs, homeCodes = '', events = calendarPayload(data, recommendations, catalogs)) {
  const payload = {
    checkedAt: data.checkedAt,
    versionTimeline: data.versionTimeline,
    games: games.map(({ id, name, image, compact }) => ({ id, name, image, compact })),
    events,
  };
  return `<div data-game-calendar>
    <div class="calendar-overview">
      <details class="calendar-deadlines" data-calendar-deadlines><summary>72시간 내 마감 <span data-calendar-deadline-count></span></summary><div data-calendar-deadline-list role="region" aria-label="한국 시간 기준 마감 목록" tabindex="0"></div></details>
      ${homeCodes}
    </div>
    <section class="home-section game-calendar" aria-labelledby="calendar-title">
    <div class="section-heading horizontal"><h2 id="calendar-title">지금부터 6주</h2><span class="calendar-range" data-calendar-range></span></div>
    <div class="calendar-controls"><div class="calendar-games" role="group" aria-label="게임 일정 표시">${games.map(game => `<button type="button" data-calendar-game="${game.id}" aria-pressed="true" aria-label="${escape(game.name)}"><img src="${escape(game.image)}" width="28" height="28" alt=""><span class="game-full">${escape(game.name)}</span>${game.compact ? `<span class="game-abbr" aria-hidden="true">${escape(game.compact)}</span>` : ''}</button>`).join('')}</div><button type="button" class="calendar-reset" data-calendar-reset hidden>기본 필터</button></div>
    <div class="calendar-categories" role="group" aria-label="일정 유형 표시">${Object.entries(TYPES).map(([id, label]) => `<button type="button" data-calendar-type="${id}" data-kind="${id}" aria-pressed="${DEFAULT_TYPES.has(id)}" aria-label="${label}" title="${label}"><i aria-hidden="true"></i>${filterNames[id] || label}</button>`).join('')}</div>
    <div data-calendar-notice role="status" hidden></div>
    <div class="calendar-toolbar">
      <div data-weekly-tools></div>
      <div class="calendar-view-controls" role="group" aria-label="일정 보기">
        <button type="button" data-calendar-view="list" aria-pressed="false">마감 목록</button>
        <button type="button" data-calendar-view="chart" aria-pressed="true">6주 막대</button>
      </div>
      <div data-calendar-actions></div>
    </div>
    <div class="calendar-scroll" tabindex="0" role="region" aria-label="6주 일정표. 상하좌우로 스크롤할 수 있습니다."><div class="calendar-head"><div class="calendar-axis" data-calendar-axis></div></div><div data-calendar-rows></div><p class="calendar-empty" data-calendar-empty hidden>선택한 항목의 확정 일정이 없습니다.</p></div>
    <div class="calendar-tooltip" id="calendar-tooltip" data-calendar-tooltip role="region" aria-label="일정 상세" tabindex="-1" hidden></div>
    <div class="calendar-footer"><span data-calendar-count role="status" aria-live="polite"></span><span data-calendar-checked></span></div>
    <noscript><p>일정표의 게임 선택과 기간 표시에는 JavaScript가 필요합니다.</p></noscript>
    <script type="application/json" id="game-calendar-data">${JSON.stringify(payload).replace(/</g, '\\u003c')}</script><script src="site/calendar.js?v=${scriptVersion}" defer></script>
  </section></div>`;
}
module.exports = { calendarSection, calendarEvents, calendarPayload, compactEvent, hsrGuideByImage };
