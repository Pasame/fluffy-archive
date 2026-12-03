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
const { bangbooEngine } = require('./zzz-bangboo.js');
const { asTeam, gameMatch, conditionText, recommendBangboo } = bangbooEngine(bangbooEntries,
  defaultAgents.map(agent => ({ ...agent, shortName: shortNames[agent.id] })));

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
  const chip = ({ item, use, star, type, effect }, choice) => {
    const href = escape(contextualPath(item, prefix, party, rows));
    const { kind, min, grade3Min, value, values } = item.condition;
    const required = star >= 3 ? grade3Min ?? min : min;
    const hint = effect.energyHint || (item.id === '54019' ? '여진 연계'
      : item.id === '54008' ? '전기 이상 축적'
      : type === 'fallback' ? `범용 · ${use}`
      : kind === 'agent' && values.length === 1 ? `${defaultRoster.get(values[0]).name} ${required}명`
      : values?.length > 1 ? item.role : `${value ?? values[0]} ${required}명${required === 1 ? ' 이상' : ''}`);
    const choiceLabel = choice ? `${choice} · ` : '';
    const accessible = `${item.name} ${groupName} 상세 · ${choiceLabel}${effect.energyHint || use || item.role} · ${conditionText(item, star)}${item.id === '54019' ? '과 여진 명중' : ''}${star > 1 ? ` · ${star}★ 기준` : ''}`;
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

// Ship the same rule inputs with each page so a copied link works offline.
const contextualAgents = Object.fromEntries(defaultAgents.filter(agent => agent.releaseStatus !== 'upcoming')
  .map(({ id, name, specialty, faction, element, baseElement, attackType }) =>
    [id, { id, name, specialty, faction, element, baseElement, attackType, shortName: shortNames[id] }]));
const contextualItems = Object.fromEntries(bangbooEntries.map(({ id, name, rank, image, role, condition }) =>
  [id, { id, name, rank, image, role, condition }]));

function contextPayload(id, prefix) {
  return JSON.stringify({ id, prefix, ranks: Object.fromEntries(Object.entries(catalogAssets.ranks).map(([grade, asset]) => [grade, asset.path])),
    agents: contextualAgents, buddies: contextualItems,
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
      <p class="zzz-bangboo-condition" data-zzz-bangboo-party-use hidden></p>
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
