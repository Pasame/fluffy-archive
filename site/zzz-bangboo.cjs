const { entries: bangbooEntries } = require('./zzz-bangboo.json');
const { agents: defaultAgents } = require('./zzz-agents.json');
const { entries: partners, shortNames } = require('./zzz-bangboo-partners.json');
const catalogAssets = require('./zzz-catalog-assets.json');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { zzzIcon, zzzCatalogTabs } = require('./zzz-catalog-icons.cjs');

const bangbooCatalogPath = 'games/zzz/bangboo/index.html';
const bangbooPath = id => `games/zzz/bangboo/${id}/index.html`;
const byId = new Map(bangbooEntries.map(item => [item.id, item]));
const defaultRoster = new Map(defaultAgents.map(agent => [agent.id, agent]));
// 3.4 live game data, attack_type_ids contains 103. Not the Agent's specialty.
const pierce = new Set(['1081', '1111', '1171', '1181', '1201', '1241', '1301', '1361', '1591', '1661']);
const factionGroups = new Map([
  ['뉴에리두 치안국', new Set(['형사특수팀', '도시 관리부', '뉴에리두 치안국'])],
  ['방위군', new Set(['오볼로스 소대', '방위군·실버 소대', '방위군'])],
  ['로스캘리퍼', new Set(['외무전략국', '공역순찰국', '플린트 공방', '로스캘리퍼'])],
]);
const hasFaction = (agent, value) => factionGroups.get(value)?.has(agent.faction) || agent.faction === value;
const isElement = (agent, value) => agent.element === value || (agent.element !== '루멘' && agent.baseElement === value);
const elementMatching = [
  ['얼음', '54001', '53001'], ['불', '54006', '53007'], ['전기', '54008', '53010'],
  ['에테르', '54009', '54003'], ['물리', '54013', '53002'],
];

const readAgent = (agentId, roster) => roster.get(agentId) || defaultRoster.get(agentId);
const asRoster = agents => agents instanceof Map ? agents : (Array.isArray(agents) ? new Map(agents.map(a => [String(a.id), a])) : defaultRoster);
const asTeam = (members, agents) => {
  if (!Array.isArray(members) || members.length !== 3) return null;
  const roster = asRoster(agents);
  const ids = members.map(member => String(typeof member === 'object' ? member?.agentId ?? member?.id : member));
  if (new Set(ids).size !== 3) return null;
  const squad = ids.map(id => {
    const agent = readAgent(id, roster);
    return agent && { ...defaultRoster.get(id), ...agent, id };
  });
  return squad.every(a => a && a.releaseStatus !== 'upcoming') ? squad : null;
};

function conditionText({ condition }, star = 1) {
  const { kind, value, values, min } = condition;
  const required = star >= 3 ? condition.grade3Min ?? min : min;
  const names = kind === 'agent' ? values.map(id => defaultRoster.get(id)?.name ?? id).join(' 또는 ') : (values?.join(' 또는 ') ?? value);
  const suffix = { faction: ' 소속', element: ' 속성', specialty: ' 특성', attack: ' 공격 방식', agent: '' }[kind];
  return `${names}${suffix} ${required}명 이상`;
}

function matches({ condition }, squad, star = 1) {
  const { kind, value, values, min } = condition;
  const required = star >= 3 ? condition.grade3Min ?? min : min;
  return squad.filter(agent => matchesAgent({ kind, value, values }, agent)).length >= required;
}

function matchesAgent({ kind, value, values }, agent) {
  if (kind === 'agent') return values.includes(agent.id);
  if (kind === 'specialty') return values.includes(agent.specialty);
  if (kind === 'attack') return agent.attackType === value || (value === '꿰뚫기' && pierce.has(agent.id));
  if (kind === 'element') return isElement(agent, value);
  if (kind === 'faction') return hasFaction(agent, value);
  return false;
}

const gameMatch = (id, members, { agents, star = 1 } = {}) => {
  const entry = byId.get(String(id));
  const squad = asTeam(members, agents);
  return Boolean(entry && squad && matches(entry, squad, star));
};

const evidenceSources = {
  sunbringer: ['태양을 가져온 자 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/sunbringer-teams'],
  remielle: ['레미엘 한국어 편성 가이드', 'https://gaming.io.kr/zenless-zone-zero-remielle-dan-guide/'],
  wind: ['벨리나 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/velina-teams'],
  phoenix: ['피닉스 방부 실전 분석', 'https://141store.com/blogs/articles/zzz-recommended-bangboo'],
  promeia: ['프로미아 편성 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/promeia-teams'],
  ether: ['공명부 조합·운용 사례', 'https://pity.gg/zenless-zone-zero/bangboos/resonaboo'],
  trigger: ['트리거·0호·엔비 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/trigger-teams'],
};

// Unupgraded kits with explicit Aftershock DMG. Seed counts toward Defense Force,
// but his follow-up becomes Aftershock only with Mindscape 2.
const nativeAftershock = new Set(['1301', '1351', '1361', '1381', '1391', '1661']);
const usesEnergy = agent => !['명파', '단조'].includes(agent.specialty);
const resourceCaveat = squad => squad.some(agent => !usesEnergy(agent))
  ? `${squad.some(agent => agent.specialty === '명파') ? '명파의 아드레날린' : ''}${squad.some(agent => agent.specialty === '명파') && squad.some(agent => agent.specialty === '단조') ? '이나 ' : ''}${squad.some(agent => agent.specialty === '단조') ? '단조의 예리' : ''}에는 적용되지 않습니다.` : '';
const appendCaveat = (reason, caveat) => caveat ? `${reason} ${caveat}` : reason;

function fallbackBangboo(squad, stars) {
  const options = [];
  const add = (id, use, reason) => {
    const item = byId.get(id);
    const star = starFor(stars, id);
    if (!matches(item, squad, star)) return;
    options.push({ item, reason, use, star, type: 'fallback', evidence: '게임 스킬 기반 활용' });
  };
  const hasStun = squad.some(agent => agent.specialty === '격파');
  const hasDefense = squad.some(agent => agent.specialty === '방어');
  const hasSupport = squad.some(agent => agent.specialty === '지원');
  const energyUsers = squad.filter(usesEnergy);
  if (hasStun) add('53004', '그로기 보조', '격파 에이전트가 그로기를 쌓는 편성에서 그로기 수치가 50%를 넘긴 적에게 액티브 그로기가 18% 늘어납니다. 강제 그로기를 만들거나 딜러의 피해에 직접 적용되는 효과는 아닙니다.');
  if (hasDefense) add('53005', '실드·도발', '방어 에이전트가 있으면 방부 콤보 명중 시 파티에 실드를 줍니다. 액티브의 도발과 함께 피격 부담을 줄이고 싶을 때 선택합니다.');
  if (hasSupport && energyUsers.length >= 2) {
    const names = energyUsers.map(agent => agent.name).join('·');
    add('53012', '대기 에너지', appendCaveat(`${names}의 에너지 수급이 필요할 때 사용합니다. 조작 에이전트가 거품에 닿으면 지원 조건으로 대기 에이전트에게도 기존 회복량의 60%가 적용됩니다.`, resourceCaveat(squad)));
  }
  if (hasSupport && options.length < 2) add('53008', '체력 회복', '과즙탄에 닿으면 체력을 회복합니다. 지원 에이전트가 있어 회복량이 20% 증가하고 회복 기회가 늘어납니다. 체력 유지가 필요한 전투에서만 고릅니다.');
  return options.slice(0, 3);
}

const starFor = (stars, id) => Number.isInteger(stars[id]) && stars[id] >= 1 && stars[id] <= 5 ? stars[id] : 1;

function recommendBangboo(members, { agents, teamId, stars = {} } = {}) {
  const squad = asTeam(members, agents);
  if (!squad) return { representative: null, alternatives: [], reason: '출시된 에이전트 세 명을 정하면 방부를 확인할 수 있습니다.' };
  const ids = new Set(squad.map(agent => agent.id));
  const has = id => ids.has(id);
  const hasSpecialty = specialty => squad.some(agent => agent.specialty === specialty);
  const countElement = element => squad.filter(agent => isElement(agent, element)).length;
  const countFaction = faction => squad.filter(agent => hasFaction(agent, faction)).length;
  const candidates = new Map();
  const input = (id, priority, reason, sourceKey, tier = 'verified') => {
    const item = byId.get(id);
    const star = starFor(stars, id);
    if (!item || !matches(item, squad, star)) return;
    const row = { item, reason, priority, star, type: 'tailored', evidence: sourceKey ? '실전 가이드' : tier === 'guide' ? '공식 효과 기반 활용' : '편성 조건과 스킬 확인', source: evidenceSources[sourceKey] };
    if (!candidates.has(id) || candidates.get(id).priority < priority) candidates.set(id, row);
  };

  if (has('1601')) {
    input('54024', 120, '태양을 가져온 자에게 다른 피해 증가와 별개로 계산되는 전용 효과를 줍니다.', 'sunbringer');
    if (hasSpecialty('격파')) input('53004', 62, '몽유부가 없고 그로기 보조가 필요하면 대체합니다. 태양을 가져온 자의 전용 피해 증가는 없습니다.', null, 'guide');
  }
  if (has('1431')) {
    input('54021', 117, '엽빛나의 에테르 장막·결단에 맞춰 필드에 검을 만듭니다. 다른 방부는 이 검을 추가 생성하지 않습니다.');
    input('54017', 70, '운규산 조건을 만족할 때 궁극기로 액티브 대기시간을 줄이는 대체입니다. 결단 장막의 검은 만들지 않습니다.', null, 'guide');
  }
  if (has('1661') || has('1651')) input('54025', 110, '편성에 있는 로빈 또는 카프카를 직접 강화합니다. 둘 다 있으면 두 에이전트 모두 적용됩니다.', null);

  if (has('1561') && (has('1641') || has('1171'))) {
    input('54022', 115, appendCaveat('벨리나의 난류로 에너지를 돌려받고, 방부가 불 이상 축적을 보조합니다.', resourceCaveat(squad)), has('1641') && has('1581') ? 'phoenix' : 'wind');
    if (has('1581')) input('54023', 95, '불 축적 대신 집결·체력·에너지 회복을 중시할 때 대체합니다.', 'remielle');
  }
  if (has('1581')) {
    input('54023', 105, '레미엘이 출전하므로 액티브의 집결과 체력·에너지 회복을 확정으로 얻습니다.', has('1541') && has('1561') ? 'promeia' : 'remielle');
    if (has('1561')) input('54022', 89, appendCaveat('난류를 이어 파티 에너지를 회복하는 대체입니다. 아리엘의 집결과 회복은 없어집니다.', resourceCaveat(squad)), 'wind');
  } else if (has('1561')) input('54022', 100, appendCaveat('로스캘리퍼 조건과 벨리나의 난류가 맞아 에너지 회복을 활용합니다.', resourceCaveat(squad)), 'wind');
  if (!has('1561') && countFaction('로스캘리퍼') && (has('1601') || (has('1571') && countElement('불') >= 2))) {
    input('54022', 78, appendCaveat('로스캘리퍼 조건을 만족하며 이 편성에서는 에이전트 콤보로 에너지를 회복합니다.', resourceCaveat(squad)), null, 'guide');
  }

  if (countFaction('AOD')) {
    input('54010', 104, 'AOD 인원 조건이 맞아 응원 회복에 파티 공격력과 방부 콤보 이상 축적이 더해집니다.');
    if (countFaction('AOD') >= 2) input('54009', 80, '아리아와 남궁우처럼 에테르가 둘이면 집결과 에테르 이상 축적을 보조합니다.', null, 'guide');
    if (candidates.has('54010') && hasSpecialty('지원')) input('53008', 57, '팬팬 대신 HP 회복만 필요할 때 쓰는 A급 대안입니다. 파티 공격력과 에테르 이상 축적은 제공하지 않습니다.', null, 'guide');
  }
  if (countFaction('대공동 6과') >= 2 && (hasSpecialty('이상') || countElement('전기') >= 2)) {
    input('54014', 96, '대공동 6과 인원을 충족합니다. 감전은 피해를, 다른 이상 상태는 방부의 전기 축적을 강화합니다.');
  }
  const anbyElectric = has('1381') && countElement('전기') >= 2;
  const anbyTriggerGuide = has('1381') && has('1361') ? 'trigger' : undefined;
  if (squad.some(agent => nativeAftershock.has(agent.id))) {
    input('54019', 94, '방위군 인원 조건을 충족하고, 에이전트의 여진 명중으로 「머큐리」의 다음 액티브 피해를 높입니다.', anbyTriggerGuide);
  }
  if (anbyElectric) {
    input('54008', 83, '전기 에이전트 두 명으로 방부 콤보의 전기 이상 축적이 늘어납니다. 감전이 필요할 때 맞고, 여진 자체를 강화하지는 않습니다.', anbyTriggerGuide, 'guide');
  }
  if (countFaction('크람푸스의 검은 가지') && hasSpecialty('격파')) {
    input('54020', 93, '강화 특수 스킬로 방부 그로기 보조를 강화합니다. 그로기 타이밍을 앞당기고 싶을 때 맞습니다.');
  }
  if (countFaction('괴담방')) input('54018', 90, '괴담방 인원 조건을 만족해 체력과 에너지 회복량이 높아집니다.');
  if (countFaction('빅토리아 하우스키핑') >= 2) input('54004', 89, '빅토리아 하우스키핑 인원을 충족해 액티브 에너지 회복량이 높아집니다.');
  if (countFaction('스타즈 오브 리라') >= 2) input('54015', 90, '회피 반격·빠른 지원·지원 돌격으로 피해 증가를 받고, 스타즈 오브 리라 인원 조건으로 체력도 회복합니다.');
  if (countFaction('모킹버드') && squad.some(agent => ['강공', '격파', '이상'].includes(agent.specialty))) {
    input('54016', 85, '모킹버드 조건을 충족합니다. 조작 중인 강공·격파·이상 에이전트에 따라 카드가 달라집니다.');
  }
  if (countFaction('운규산')) input('54017', 82, '운규산 인원을 충족해 궁극기로 방부 재사용 대기시간을 줄입니다.');
  if (countFaction('뉴에리두 치안국') >= 2) input('54012', 76, '형사특수팀과 도시 관리부를 합쳐 치안국 인원 조건을 충족합니다.');
  if (countFaction('벨로보그 중공업') >= 2) input('54002', 75, '벨로보그 인원을 충족하며 적의 연소·감전에 방부 콤보 피해가 더 올라갑니다.');
  if (countFaction('교활한 토끼굴') >= 2) input('54005', 73, '교활한 토끼굴 인원을 충족합니다. 적이 적은 전투에서 방부 콤보 피해가 늘어납니다.');
  if (countFaction('칼리돈의 자손') >= 2) input('54011', 72, '칼리돈의 자손 인원을 충족합니다. 가장 먼 적을 당겨와 범위 공격으로 묶을 수 있습니다.');

  for (const [element, best, budget] of elementMatching) {
    if (countElement(element) < 2) continue;
    const anomaly = squad.some(agent => agent.specialty === '이상' && agent.element === element);
    const usefulEther = element === '에테르' && (has('1031') || has('1241') || has('1501'));
    const usefulIce = element === '얼음' && squad.some(agent => agent.element === '얼음') && has('1091');
    if (!anomaly && !usefulEther && !usefulIce) continue;
    const detail = usefulIce && !anomaly ? '일반 얼음 축적을 보조합니다. 미야비의 서리 축적 게이지에 합쳐지지 않습니다.'
      : `${element} 속성 두 명 조건을 만족하고 ${element} 이상 축적을 보조합니다.`;
    const primary = anomaly || usefulEther ? 83 : 67;
    input(best, primary, usefulEther ? `${detail} 블랙홀로 적도 모을 수 있습니다.` : detail, has('1241') && has('1031') && usefulEther ? 'ether' : undefined, 'guide');
    input(budget, primary - 8, `${detail} S급 대안이 없을 때 쓰는 A급 후보입니다.`, null, 'guide');
  }

  if (candidates.size) {
    const hasCloseSubstitute = [...candidates.values()].some(row => row.priority >= 94 && row.item.id !== '54024' && row.item.id !== '54025');
    if (!hasCloseSubstitute && hasSpecialty('격파') && (has('1601') || has('1661') || countFaction('크람푸스의 검은 가지') >= 2)) {
      input('53004', 59, '그로기 수치가 절반을 넘긴 적에게 그로기 보조가 필요한 경우에 한해 고려합니다.', null, 'guide');
    }
    if (hasSpecialty('지원') && squad.filter(usesEnergy).length >= 2 && (candidates.has('54004') || candidates.has('54018'))) {
      input('53012', 59, appendCaveat('에너지 회복이 목적일 때만 쓰는 A급 대안입니다. 지원 동료가 있어 대기 에이전트도 회복합니다.', resourceCaveat(squad)), null, 'guide');
    }
  }

  const ordered = [...candidates.values()].sort((a, b) => b.priority - a.priority || a.item.id.localeCompare(b.item.id, 'en'));
  const selected = ordered.length ? ordered : fallbackBangboo(squad, stars);
  const representative = selected[0] ?? null;
  const featuredAlternative = representative?.item.id === '54019' && anbyElectric ? candidates.get('54008') : undefined;
  const alternatives = (featuredAlternative ? [featuredAlternative, ...selected.slice(1).filter(row => row !== featuredAlternative)] : selected.slice(1)).slice(0, 2);
  return { representative, alternatives, featuredAlternative,
    ...(!representative && { reason: '이 세 명에 맞춘 추천과 그로기·실드·에너지 등 목적이 확인되는 대체 방부가 없습니다. 기본 공격만으로는 추천하지 않습니다.' }),
    ...(teamId && { teamId }) };
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const pic = (item, prefix) => `<img loading="lazy" decoding="async" src="${escape(prefix + item.image)}" alt="" width="72" height="72">`;
const rank = (item, prefix) => zzzIcon('ranks', item.rank, { catalogAssets, prefix, escape });

function contextualPath(item, prefix, party, rows) {
  const params = new URLSearchParams();
  params.set('party', party.map(agent => agent.id).join(','));
  params.set('boos', rows.map(row => row.item.id).join(','));
  const upgrades = rows.filter(row => row.star > 1).map(row => `${row.item.id}.${row.star}`);
  if (upgrades.length) params.set('bstar', upgrades.join(','));
  return `${prefix}${bangbooPath(item.id)}?${params}`;
}

function renderBangbooTeamCard(members, { agents, prefix = '', teamId, stars } = {}) {
  const { representative, alternatives, featuredAlternative } = recommendBangboo(members, { agents, teamId, stars });
  if (!representative) return '';
  const party = asTeam(members, agents);
  const rows = [representative, ...alternatives];
  const groupName = representative.type === 'fallback' ? '범용 방부' : '추천 방부';
  const chip = ({ item, use, star, type }, choice) => {
    const href = escape(contextualPath(item, prefix, party, rows));
    const { kind, min, grade3Min, value, values } = item.condition;
    const required = star >= 3 ? grade3Min ?? min : min;
    const hint = item.id === '54019' ? '여진 연계'
      : item.id === '54008' ? '전기 이상 축적'
      : type === 'fallback' ? `범용 · ${use}`
      : kind === 'agent' && values.length === 1 ? `${defaultRoster.get(values[0]).name} ${required}명`
      : values?.length > 1 ? item.role : `${value ?? values[0]} ${required}명${required === 1 ? ' 이상' : ''}`;
    const choiceLabel = choice ? `${choice} · ` : '';
    const accessible = `${item.name} ${groupName} 상세 · ${choiceLabel}${use || item.role} · ${conditionText(item, star)}${item.id === '54019' ? '과 여진 명중' : ''}${star > 1 ? ` · ${star}★ 기준` : ''}`;
    return `<a class="zzz-bangboo-name zzz-team-bangboo-chip" href="${href}" data-zzz-bangboo-id="${escape(item.id)}" data-zzz-bangboo-kind="${type}" aria-label="${escape(accessible)}">${pic(item, prefix)}<span class="zzz-team-bangboo-copy"><strong>${escape(item.name)}</strong><small>${escape(hint)}</small></span></a>`;
  };
  return `<div class="zzz-team-bangboo-chips" data-zzz-bangboo-team${teamId ? ` data-zzz-bangboo-team-id="${escape(teamId)}"` : ''} role="group" aria-label="${groupName}">${chip(representative, featuredAlternative ? '대표' : '')}${featuredAlternative ? chip(featuredAlternative, '대체') : ''}</div>`;
}

function bangbooSearchTerms(item) {
  const groups = partners[item.id] || [];
  const labels = groups.flatMap(group => [group.label, ...group.agents.flatMap(id => {
    const agent = defaultRoster.get(id);
    return [agent.name, shortNames[id], ...(agent.aliases || [])].filter(Boolean);
  })]);
  return [...new Set([item.name, item.englishName, item.role, conditionText(item), ...labels])];
}

function tile(item, prefix, compact = false) {
  const search = compact ? '' : ` data-zzz-bangboo-search="${escape(bangbooSearchTerms(item).join('|'))}"`;
  return `<li${search}><a class="zzz-bangboo-tile${compact ? ' zzz-bangboo-tile-compact' : ''}" data-zzz-bangboo-id="${escape(item.id)}" href="${escape(prefix + bangbooPath(item.id))}">
    ${pic(item, prefix)}<div><h3>${escape(item.name)}</h3><span class="zzz-bangboo-meta">${rank(item, prefix)}<span>${escape(item.role)}</span></span></div></a></li>`;
}

function renderBangbooCatalog({ prefix = '' } = {}) {
  const sections = ['S', 'A'].map(grade => {
    const rows = bangbooEntries.filter(item => item.rank === grade).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return `<section class="zzz-bangboo-list-group" aria-label="${grade}급 방부" data-zzz-bangboo-group="${grade}">
      <h2>${grade}급 <small data-zzz-bangboo-count>${rows.length}종</small></h2>
      <ul class="zzz-bangboo-grid">${rows.map(item => tile(item, prefix)).join('')}</ul></section>`;
  }).join('');
  return `<article class="zzz-bangboo-catalog" data-zzz-bangboo-catalog>
    <div class="page-heading"><a class="back-link" data-zzz-catalog-return href="${escape(prefix + 'games/zzz/index.html')}">← 젠레스 존 제로</a></div>
    ${zzzCatalogTabs({ active: 'bangboo', prefix })}
    <h1>방부 도감</h1>
    <form hidden class="zzz-bangboo-filters" data-zzz-bangboo-filters role="search">
      <label>방부 검색<input type="search" name="bangboo" placeholder="방부·에이전트·역할" autocomplete="off"></label>
      <label>등급<select name="bangbooRank"><option value="">전체</option><option value="S">S급</option><option value="A">A급</option></select></label>
      <span class="sr-only" role="status" data-zzz-bangboo-status></span>
    </form>
    <p hidden data-zzz-bangboo-empty>조건에 맞는 방부가 없습니다.</p>${sections}</article>`;
}

function partnerGroups(item, prefix) {
  const groups = partners[item.id];
  if (!groups?.length) return '';
  const rows = groups.map(group => {
    const icon = group.icon ? zzzIcon(...group.icon, { catalogAssets, prefix, escape, decorative: true, fallback: false }) : '';
    const label = group.conditionGroup && item.condition.grade3Min
      ? `${group.label} ${item.condition.min}명 · 3★부터 ${item.condition.grade3Min}명` : group.label;
    const agents = group.agents.map(id => {
      const agent = defaultRoster.get(id);
      return `<li><a class="zzz-bangboo-partner" href="${escape(prefix + agentProfilePath(id))}" data-zzz-bangboo-partner="${escape(id)}" aria-label="${escape(agent.name)} 육성" title="${escape(agent.name)}">
        <img src="${escape(prefix + agent.portrait)}" alt="" width="46" height="46" loading="lazy" decoding="async"><span>${escape(shortNames[id] || agent.name)}</span></a></li>`;
    }).join('');
    return `<div class="zzz-bangboo-partner-group"><h3>${icon}${escape(label)}</h3><ul>${agents}</ul></div>`;
  }).join('');
  return `<section><h2>함께 쓰는 에이전트</h2><div class="zzz-bangboo-partners">${rows}</div></section>`;
}

const mechanics = {
  53001: '미야비는 두 명 조건의 얼음 속성 인원에 포함되지만, 방부의 얼음 축적은 미야비의 서리 게이지에 합쳐지지 않습니다.',
  53004: '격파 동료를 넣는 조건과 적의 그로기 게이지가 50%를 넘기는 전투 조건을 모두 충족해야 18% 보조가 적용됩니다.',
  53005: '방어 동료는 실드를 켜는 편성 조건입니다. 실제 실드는 방부의 콤보 스킬이 적에게 명중한 뒤 생깁니다.',
  53012: '명파의 아드레날린과 단조의 예리는 일반 에너지와 다릅니다. 압력부는 에너지를 사용하는 동료의 스킬 순환을 보조합니다.',
  54001: '미야비는 두 명 조건의 얼음 속성 인원에 포함되지만, 방부의 얼음 축적은 미야비의 서리 게이지에 합쳐지지 않습니다.',
  54010: '3★부터는 AOD 한 명으로 추가 능력이 발동하며 파티 공격력은 75pt, 방부 콤보 이상 축적은 22.5% 증가합니다. 5★는 각각 100pt, 30%입니다. AOD 조건과 무관하게 액티브의 기본 체력 회복은 가능합니다.',
  54012: '형사특수팀과 도시 관리부는 뉴에리두 치안국으로 함께 셉니다.',
  54016: '이 방부 로빈과 협업 에이전트 로빈은 서로 다릅니다. 모킹버드가 있어도 조작 에이전트가 강공·격파·이상이 아니면 지정 카드 조건을 만족하지 않습니다.',
  54019: '실버 소대와 오볼로스 소대는 방위군에 함께 포함됩니다. 방위군 인원을 갖춰도 여진 공격 피해를 실제로 줘야 다음 액티브가 강화됩니다.',
  54021: '엽빛나가 있어도 장막 밖에서는 검을 추가 생성하지 않습니다. 사야 같은 대체는 이 검 생성 효과를 이어받지 않습니다.',
  54022: '편성 조건과 전투 중 발동 조건은 별개입니다. 로스캘리퍼 동료가 있어야 하며 실제 난류나 에이전트 콤보 스킬도 필요합니다. 방부 자체의 이상 축적은 불입니다.',
  54023: '아리엘이 에테르 피해를 주어도 레미엘이 에테르 에이전트로 바뀌거나 에테르 방부의 인원 조건을 채우는 것은 아닙니다.',
  54024: '태양을 가져온 자의 전용 피해 보정은 대체 방부가 제공하지 않습니다. 5★에서 해당 보정은 5%입니다.',
  54025: '2027년 1월 12일 04:59 KST까지 한정 이벤트에서 획득할 수 있습니다. 카프카의 첫 변조는 2027년 1월 1일 예정이며, 로빈만으로도 추가 능력이 켜집니다. 방부가 쌓는 이상은 물리입니다.',
};

const releasedAgents = defaultAgents.filter(agent => agent.releaseStatus !== 'upcoming');
// Precompute the qualifying agent set from the same server-side rules. Browser
// detail filters can validate shared links without importing a competing ruleset.
const contextualItems = bangbooEntries.map(item => [item.id, {
  name: item.name, rank: item.rank, image: item.image, role: item.role, alternatives: item.alternatives,
  need: item.condition.min, need3: item.condition.grade3Min, condition: conditionText(item), condition3: item.condition.grade3Min && conditionText(item, 3),
  allowed: releasedAgents.filter(agent => matchesAgent(item.condition, agent)).map(agent => agent.id),
}]);

function contextPayload(id, prefix) {
  const booleans = { 53012: 'energy', 54004: 'energy', 54018: 'recovery', 54022: 'energy', 54019: 'aftershock' };
  return JSON.stringify({ id, prefix, ranks: Object.fromEntries(Object.entries(catalogAssets.ranks).map(([grade, asset]) => [grade, asset.path])),
    agents: Object.fromEntries(releasedAgents.map(agent => [agent.id, [agent.name, usesEnergy(agent), nativeAftershock.has(agent.id)]])),
    buddies: Object.fromEntries(contextualItems.map(([key, item]) => [key, { ...item, effect: booleans[key] }])),
  }).replace(/</g, '\\u003c');
}

function renderBangbooDetail(id, { prefix = '' } = {}) {
  const item = byId.get(String(id));
  if (!item) return '';
  const upgraded = item.condition.grade3Min ? `<small>3★부터 ${escape(conditionText(item, 3))}</small>` : '';
  return `<article class="zzz-bangboo-catalog zzz-bangboo-detail" data-zzz-bangboo-id="${escape(item.id)}">
    <div class="page-heading"><a class="back-link" data-zzz-catalog-return href="${escape(prefix + bangbooCatalogPath)}">← 방부 도감</a></div>
    ${zzzCatalogTabs({ active: 'bangboo', prefix })}
    <header class="zzz-bangboo-detail-header">${pic(item, prefix)}<div>
      <h1>${escape(item.name)}</h1><div class="zzz-bangboo-meta">${rank(item, prefix)} ${escape(item.role)}</div></div></header>
    <section class="zzz-bangboo-ability"><h2>추가 능력</h2>
      <dl><div><dt>편성 조건</dt><dd><strong>${escape(conditionText(item))}</strong>${upgraded}</dd></div>
      <div><dt>효과 <small>1★</small></dt><dd>${escape(item.effect)}</dd></div></dl>
      <p class="zzz-bangboo-condition" data-zzz-bangboo-party-status hidden></p>
    </section>
    ${partnerGroups(item, prefix)}
    <details class="zzz-bangboo-notes"><summary>스킬·획득 정보</summary><p>${escape(item.summary)}</p>
      ${mechanics[item.id] ? `<p class="zzz-bangboo-mechanic">${escape(mechanics[item.id])}</p>` : ''}
      ${item.releaseDate ? `<p>첫 출시 <time datetime="${escape(item.releaseDate)}">${escape(item.releaseDate)}</time></p>` : ''}
      ${item.availability ? `<p>${escape(item.availability)}</p>` : ''}</details>
    <details class="zzz-bangboo-notes"><summary>대체 방부</summary><p class="zzz-bangboo-condition" data-zzz-bangboo-alt-explainer>비슷한 역할의 방부</p>
      <ul class="zzz-bangboo-grid zzz-bangboo-alt-grid" data-zzz-bangboo-alternatives>${item.alternatives.map(id => tile(byId.get(id), prefix, true)).join('')}</ul></details>
    <script type="application/json" data-zzz-bangboo-context>${contextPayload(item.id, prefix)}</script></article>`;
}

module.exports = { renderBangbooTeamCard, renderBangbooCatalog, renderBangbooDetail, bangbooCatalogPath, bangbooPath, bangbooEntries, bangbooSearchTerms, recommendBangboo, gameMatch, conditionText };
