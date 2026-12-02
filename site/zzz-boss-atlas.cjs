const { catalogAssetPath, zzzCatalogTabs } = require('./zzz-catalog-icons.cjs');

const bossAtlasPath = 'games/zzz/bosses/index.html';
const bossDetailPath = id => 'games/zzz/bosses/' + id + '/index.html';
const bossEncounterPath = (bossId, encounterId) => bossId
  ? bossDetailPath(bossId) + (encounterId ? '#' + encounterId : '')
  : bossAtlasPath + (encounterId ? '#' + encounterId : '');
const badgeLabels = { shiyu: '시유', trial: '강습', despair: '절망' };

function badgeKind(mode, encounter) {
  if (mode === 'shiyu-defense' && encounter.frontier === 5) return 'shiyu';
  if (mode === 'deadly-assault' && encounter.difficulty === '시련') return 'trial';
  if (mode === 'deadly-assault' && encounter.difficulty === '절망') return 'despair';
  return null;
}

function rotationTime(value) {
  return Date.parse(value?.length === 10 ? value + 'T00:00:00+09:00' : value);
}

function bossAtlasAppearances(recommendations) {
  return (recommendations?.rotations || []).flatMap(rotation => {
    const start = rotationTime(rotation.start);
    const end = rotationTime(rotation.end);
    if (!(start < end)) return [];
    return rotation.encounters.flatMap(encounter => {
      const kind = badgeKind(rotation.mode, encounter);
      return encounter.bossId && kind ? [{
        bossId: encounter.bossId, encounterId: encounter.id, kind, start, end,
        label: encounter.label, version: rotation.version,
      }] : [];
    });
  });
}

function activeAppearances(appearances, now) {
  return appearances.filter(item => item.start <= now && now < item.end);
}

function listedBosses(recommendations) {
  const seen = new Set((recommendations?.rotations || [])
    .filter(rotation => rotation.mode === 'shiyu-defense' || rotation.mode === 'deadly-assault')
    .flatMap(rotation => rotation.encounters.map(encounter => encounter.bossId)));
  for (const encounter of recommendations?.bossHistory || []) {
    if (encounter.mode === 'shiyu-defense' || encounter.mode === 'deadly-assault') seen.add(encounter.bossId);
  }
  return (recommendations?.bosses || []).filter(boss => seen.has(boss.id));
}

function bossAtlasRoutes(recommendations) {
  const routes = new Map((recommendations?.bosses || []).map(boss => [boss.id, bossDetailPath(boss.id)]));
  for (const rotation of recommendations?.rotations || []) {
    for (const encounter of rotation.encounters) {
      if (encounter.bossId) routes.set(encounter.id, bossEncounterPath(encounter.bossId, encounter.id));
    }
  }
  return routes;
}

function jsonScript(value) {
  return JSON.stringify(value).replace(/[<&>\u2028\u2029]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}

function face(boss, { prefix, escape, catalogAssets, lead = false }) {
  const path = catalogAssetPath(catalogAssets, 'bosses', boss.id) || boss.image;
  return '<span class="zzz-atlas-face">' + (path
    ? '<img src="' + prefix + escape(path) + '" width="160" height="160" alt=""' +
      (lead ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async">'
    : '<span class="zzz-boss-face-pending">초상 미확보</span>') + '</span>';
}

function atlasLookups(bosses) {
  const byId = new Map(bosses.map(boss => [boss.id, boss]));
  const names = new Map();
  for (const boss of bosses) names.set(boss.name, (names.get(boss.name) || 0) + 1);
  const variantLabel = boss => boss.variant && boss.variant !== '기본' && boss.variant !== boss.name
    ? boss.variant : names.get(boss.name) > 1 ? '기본 개체' : '';
  return { byId, variantLabel };
}

function activeBadge(item, escape) {
  return '<span hidden class="zzz-atlas-badge zzz-atlas-badge--' + item.kind + '" data-zzz-appearance="' +
    item.start + ' ' + item.end + '" title="' + escape(item.version + ' · ' + item.label) + '">' + badgeLabels[item.kind] +
    '</span>';
}

function bossAtlasPage(options) {
  // Lazy require keeps the reusable link builders available to the agent views.
  const { bossRecommendations, teamViews, encounterView, dateLabel, periodLabel, sourceLinks, modeLabels } =
    require('./zzz-recommendation-views.cjs');
  const { recommendations, agents, prefix, escape, schedules = [], catalogAssets } = options;
  const { teams, stages, positions } = bossRecommendations(recommendations);
  const bosses = listedBosses(recommendations);
  const tabs = zzzCatalogTabs({ active: 'bosses', prefix });
  const { variantLabel } = atlasLookups(recommendations?.bosses || []);
  const appearances = bossAtlasAppearances(recommendations);
  const codexTime = recommendations?.bossCodex?.verifiedAt || recommendations?.verifiedAt;
  const heading = '<div class="page-heading"><a class="back-link" data-zzz-catalog-return href="' + prefix +
    'games/zzz/index.html">← 젠레스 존 제로 자료실</a><h1>보스 도감</h1></div>';
  if (!bosses.length && !stages.length) {
    return '<div class="zzz-boss-page">' + heading + tabs + (schedules.length
      ? '<ul class="zzz-endgame-schedules">' + schedules.map(schedule =>
        '<li><h2>' + escape(schedule.title) + '</h2><p>' + periodLabel(schedule.start, schedule.end, escape) + '</p>' +
        (schedule.sourceUrl ? sourceLinks([{ label: '공식 회차 공지', url: schedule.sourceUrl }], escape) : '') +
        '</li>').join('') + '</ul>'
      : '<p class="empty-state">확인된 보스 정보와 일정이 없습니다.</p>') + '</div>';
  }

  const { teamCard } = teamViews({ agents, prefix, escape, catalogAssets });

  function tile(boss, items) {
    const variant = variantLabel(boss);
    return '<a class="zzz-boss-tile zzz-atlas-tile" href="' + escape(prefix + bossDetailPath(boss.id)) +
      '" data-zzz-boss-link="' + escape(boss.id) + '">' +
      '<span class="zzz-atlas-portrait">' + face(boss, options) + '<span class="zzz-atlas-badges">' +
      items.map(item => activeBadge(item, escape)).join('') + '</span></span>' +
      '<span class="zzz-boss-name">' + escape(boss.name) + '</span>' +
      (variant ? '<span class="zzz-boss-variant">' + escape(variant) + '</span>' : '') + '</a>';
  }

  const multiplePositionRotations = new Set(positions.map(item => item.rotation.id)).size > 1;
  const positionsList = positions.length ? '<details class="zzz-stage-index" data-zzz-boss-positions><summary>시유 방어전 지점별 보기</summary><ul>' +
    positions.map(({ encounter, rotation }) => '<li><a href="' +
      escape(encounter.bossId ? prefix + bossEncounterPath(encounter.bossId, encounter.id) : '#' + encounter.id) + '">' +
      escape(encounter.label) +
      (multiplePositionRotations ? ' · ' + escape(rotation.version + ' ' + rotation.label) : '') +
      (encounter.recommendedAttributes?.length ? ' <span class="zzz-stage-attributes">' +
        encounter.recommendedAttributes.map(escape).join(' · ') + '</span>' : '') + '</a></li>').join('') +
    '</ul></details>' : '';
  const bossList = bosses.length ? '<div class="zzz-atlas-tools">' +
    '<label class="search-box character-search zzz-boss-search"><span class="sr-only">보스 이름·변형 또는 초성 검색</span><span aria-hidden="true">⌕</span>' +
    '<input type="search" maxlength="80" placeholder="이름·변형 또는 초성 검색" data-zzz-boss-search></label>' +
    '<label hidden class="zzz-atlas-toggle" data-zzz-boss-toggle-label>' +
    '<input type="checkbox" data-zzz-boss-active aria-controls="zzz-boss-grid"> 현재 시유·강습 보스만</label></div>' +
    '<p class="result-count" role="status" data-zzz-boss-count>' + bosses.length + '종</p>' +
    '<ul class="zzz-boss-grid zzz-atlas-grid" id="zzz-boss-grid">' + bosses.map(boss => {
      const variant = variantLabel(boss);
      const search = [boss.name, ...(boss.aliases || []), variant].filter(Boolean);
      return '<li data-zzz-boss-card data-search="' + escape(search.join('|')) + '">' +
        tile(boss, appearances.filter(item => item.bossId === boss.id)) + '</li>';
    }).join('') + '</ul><p class="empty-state" data-zzz-boss-empty hidden>이 조건에 맞는 보스가 없습니다.</p>' : '';
  const routes = Object.fromEntries([...bossAtlasRoutes(recommendations)].map(([id, href]) => [id, prefix + href]));
  const stageSections = stages.map(record => {
    const { rotation, encounter } = record;
    const id = escape(encounter.id);
    return '<section class="zzz-boss zzz-stage" id="' + id + '" tabindex="-1" aria-labelledby="zzz-stage-' + id + '">' +
      '<div class="zzz-boss-title"><h2 id="zzz-stage-' + id + '">' + escape(modeLabels[rotation.mode] || rotation.mode) +
      ' · ' + escape(encounter.label) + '</h2></div>' + encounterView(record, teamCard, teams, { catalogAssets, prefix, escape }) +
      '<a class="text-link zzz-boss-list-link" href="#zzz-boss-list">보스 목록으로 ↑</a></section>';
  }).join('');
  return '<div class="zzz-boss-page zzz-atlas-page" data-zzz-boss-atlas>' + heading + tabs +
    '<nav class="zzz-boss-index" id="zzz-boss-list" aria-label="보스와 지점 선택">' +
    '<h2 class="sr-only">시유·강습 보스</h2>' + bossList + positionsList +
    (codexTime ? '<p class="zzz-boss-cutoff">도감 확인 기준 ' + dateLabel(codexTime, escape) + ' KST</p>' : '') +
    '</nav>' + stageSections +
    '<script type="application/json" data-zzz-boss-routes>' + jsonScript(routes) + '</script></div>';
}

function detailAffinities(boss, records, icons) {
  const { affinity, sourceLinks } = require('./zzz-recommendation-views.cjs');
  const { escape } = icons;
  const traits = (name, values) => affinity([
    [name + ' 약점', values?.weaknesses ?? null],
    [name + ' 저항', values?.resistances ?? null],
  ], icons);
  const fixed = '<div class="zzz-atlas-affinity-panel"><h2>도감 고정 상성</h2>' + traits('고정', boss) + '</div>';
  const current = records.map(({ rotation, encounter }) => {
    const start = rotationTime(rotation.start);
    const end = rotationTime(rotation.end);
    if (!(start < end)) return '';
    const mode = rotation.mode === 'shiyu-defense' ? '이번 시유 방어전'
      : rotation.mode === 'deadly-assault' ? '이번 위험한 강습전' : '';
    if (!mode) return '';
    return '<article hidden class="zzz-atlas-affinity-panel zzz-atlas-affinity-current" data-zzz-appearance="' + start + ' ' + end + '">' +
      '<h2>' + escape(mode) + '</h2><p class="zzz-encounter-period">' +
      '<a href="#' + escape(encounter.id) + '">' + escape(encounter.label) + '</a> · ' +
      escape(rotation.version + ' ' + rotation.label) + '</p>' +
      traits('실제 보스', encounter.affinityVerified ? encounter.bossAffinity : null) +
      (encounter.affinityVerified && encounter.affinitySources?.length
        ? '<details class="zzz-atlas-affinity-sources"><summary>상성 근거</summary>' + sourceLinks(encounter.affinitySources, escape) + '</details>'
        : '') + '</article>';
  }).join('');
  return '<div class="zzz-atlas-affinity-comparison">' + fixed + current + '</div>';
}

function bossDetailPage(options) {
  const { bossRecommendations, teamViews, bossIntel, encounterView } = require('./zzz-recommendation-views.cjs');
  const { recommendations, agents, prefix, escape, catalogAssets, bossId } = options;
  const { teams, bosses, encounters } = bossRecommendations(recommendations);
  const { byId, variantLabel } = atlasLookups(bosses);
  const boss = byId.get(bossId);
  if (!boss) throw new Error('등록되지 않은 젠레스 보스: ' + bossId);
  const { teamCard } = teamViews({ agents, prefix, escape, catalogAssets });
  const icons = { catalogAssets, prefix, escape, bossDetailPath, skipAffinity: true };
  const records = [...(encounters.get(bossId) || [])].sort((a, b) =>
    (rotationTime(b.rotation.start) || 0) - (rotationTime(a.rotation.start) || 0));
  const atlasHref = escape(prefix + bossAtlasPath);
  return '<div class="zzz-boss-page zzz-atlas-page zzz-atlas-detail" data-zzz-boss-detail>' +
    '<div class="page-heading"><a class="back-link" data-zzz-catalog-return href="' + atlasHref + '">← 보스 도감</a></div>' +
    zzzCatalogTabs({ active: 'bosses', prefix }) +
    '<section class="zzz-boss" id="' + escape(boss.id) + '" tabindex="-1" aria-labelledby="zzz-boss-heading">' +
    '<header class="zzz-boss-title zzz-atlas-detail-head">' + face(boss, { ...options, lead: true }) +
    '<div><h1 id="zzz-boss-heading">' + escape(boss.name) + '</h1>' +
    (variantLabel(boss) ? '<p class="zzz-boss-variant">' + escape(variantLabel(boss)) + '</p>' : '') +
    '<span class="zzz-atlas-badges">' + bossAtlasAppearances(recommendations).filter(item => item.bossId === bossId)
      .map(item => activeBadge(item, escape)).join('') + '</span></div></header>' +
    detailAffinities(boss, records, icons) +
    bossIntel(boss, byId.get(boss.variantOf), variantLabel, recommendations.bossCodex?.storyRule, icons) +
    '<section class="zzz-atlas-encounters" aria-labelledby="zzz-atlas-encounters-title"><h2 id="zzz-atlas-encounters-title">출현 회차와 편성</h2>' +
    (records.length ? records.map(record => encounterView(record, teamCard, teams, icons, boss)).join('')
      : '<p class="empty-state">등록된 시유 방어전·위험한 강습전 회차 편성이 없습니다.</p>') +
    '</section><a class="text-link zzz-boss-list-link" data-zzz-boss-list-return href="' + atlasHref +
    '">보스 목록으로 ↑</a></section></div>';
}

module.exports = {
  bossAtlasPath, bossDetailPath, bossEncounterPath, bossAtlasRoutes, listedBosses,
  bossAtlasAppearances, activeAppearances, bossAtlasPage, bossDetailPage,
};
