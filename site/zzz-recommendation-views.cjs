const bossPath = 'games/zzz/bosses/index.html';

function relatedTeams(teams, agentId) {
  return teams.flatMap(team => {
    const primary = team.members.some(member => member.agentId === agentId);
    const alternative = team.members.some(member => member.alternatives?.some(choice => choice.agentId === agentId))
      || team.variants?.some(variant => variant.changes.some(change => change.toAgentId === agentId));
    return primary || alternative ? [{ team, primary }] : [];
  }).sort((a, b) => Number(b.primary) - Number(a.primary));
}

function bossRecommendations(recommendations) {
  const teams = new Map((recommendations?.teams || []).map(team => [team.id, team]));
  const encounters = new Map();
  for (const rotation of recommendations?.rotations || []) {
    for (const encounter of rotation.encounters) {
      const available = encounter.recommendations.filter(item => teams.has(item.teamId));
      if (!encounters.has(encounter.bossId)) encounters.set(encounter.bossId, []);
      encounters.get(encounter.bossId).push({ rotation, encounter, available });
    }
  }
  const bosses = (recommendations?.bosses || []).filter(boss =>
    encounters.has(boss.id) || boss.weaknesses?.length || boss.resistances?.length || boss.tips?.length || boss.sources?.length);
  return { teams, encounters, bosses };
}

function hasBossRecommendations(recommendations) {
  return bossRecommendations(recommendations).bosses.length > 0;
}

function teamViews({ agents, prefix, escape }) {
  const roster = new Map(agents.map(agent => [agent.id, agent]));
  const name = id => escape(roster.get(id).name);

  function portrait(id, size) {
    const agent = roster.get(id);
    return `<img src="${prefix}${escape(agent.portrait)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  }

  function memberTile(member, viewedAgent) {
    const current = member.agentId === viewedAgent;
    const choices = member.alternatives || [];
    return `<li class="zzz-team-member">
        <div class="zzz-team-person${current ? ' zzz-team-current' : ''}">
          ${portrait(member.agentId, 44)}<strong>${name(member.agentId)}${current ? '<span class="sr-only"> · 현재 보고 있는 에이전트</span>' : ''}</strong>
          <span>${escape(member.role)}</span>
        </div>
        ${choices.length ? `<details class="zzz-team-alternatives"${choices.some(choice => choice.agentId === viewedAgent) ? ' open' : ''}>
          <summary aria-label="${name(member.agentId)} 대체 에이전트">대체</summary>
          <ul>${choices.map(choice => `<li${choice.agentId === viewedAgent ? ' class="zzz-team-current"' : ''}>
            ${portrait(choice.agentId, 28)}<strong>${name(choice.agentId)}</strong><p>${escape(choice.condition)}</p>
          </li>`).join('')}</ul>
        </details>` : ''}
      </li>`;
  }

  return (team, { viewedAgent, primary, reason, sources = [] } = {}) => {
    const variants = team.variants || [];
    const usesViewedAgent = variant => variant.changes.some(change => change.toAgentId === viewedAgent);
    const evidence = sourceLinks(sources.length ? sources : team.sources, escape);
    return `<article class="zzz-team" data-zzz-team="${escape(team.id)}">
      <h4>${escape(team.name)}</h4>
      ${viewedAgent && !primary ? '<p class="zzz-team-context">대체 멤버로 참여할 수 있습니다.</p>' : ''}
      <ul class="zzz-team-members">${team.members.map(member => memberTile(member, viewedAgent)).join('')}</ul>
      <p class="zzz-team-reason">${escape(reason || team.reason)}</p>
      ${variants.length ? `<details class="zzz-team-variants"${variants.some(usesViewedAgent) ? ' open' : ''}>
        <summary>여러 슬롯 함께 교체</summary>
        <ul>${variants.map(variant => `<li${usesViewedAgent(variant) ? ' class="zzz-team-current"' : ''}>
          <ul class="zzz-team-changes">${variant.changes.map(change => `<li>${name(change.fromAgentId)} <span aria-hidden="true">→</span><span class="sr-only">에서</span> ${portrait(change.toAgentId, 24)} <strong>${name(change.toAgentId)}</strong><span class="sr-only">로 교체</span></li>`).join('')}</ul>
          <p>${escape(variant.condition)}</p>
        </li>`).join('')}</ul>
      </details>` : ''}
      ${evidence ? `<details class="zzz-team-evidence"><summary>근거</summary>${evidence}</details>` : ''}
    </article>`;
  };
}

function sourceLinks(sources, escape) {
  if (!sources?.length) return '';
  return `<ul class="zzz-recommendation-sources" aria-label="출처">${sources.map(source =>
    `<li><a class="text-link" href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.label)} <span aria-hidden="true">↗</span></a></li>`
  ).join('')}</ul>`;
}

function agentRecommendationTemplates({ recommendations, agents, prefix, escape }) {
  const { teams, encounters, bosses } = bossRecommendations(recommendations);
  const teamCard = teamViews({ agents, prefix, escape });
  return agents.map(agent => {
    const related = relatedTeams([...teams.values()], agent.id);
    if (!related.length) return '';
    const teamIds = new Set(related.filter(item => item.primary).map(item => item.team.id));
    const relatedBosses = bosses.filter(boss => encounters.get(boss.id)?.some(({ available }) =>
      available.some(item => teamIds.has(item.teamId))
    ));
    const list = items => items.map(({ team, primary }) => teamCard(team, { viewedAgent: agent.id, primary })).join('');
    return `<template id="zzz-agent-recommendations-${escape(agent.id)}">
      <h3 class="zzz-recommendations-title">추천 편성</h3>
      ${list(related.slice(0, 2))}
      ${related.length > 2 ? `<details class="zzz-other-teams"><summary>다른 추천 편성 ${related.length - 2}개</summary>${list(related.slice(2))}</details>` : ''}
      ${relatedBosses.length ? `<ul class="zzz-boss-links" aria-label="이 에이전트의 보스별 추천">${relatedBosses.map(boss =>
        `<li><a class="text-link" href="${prefix}${bossPath}#${escape(boss.id)}" data-agent-boss="${escape(boss.id)}">${escape(boss.name)} 추천 보기 <span aria-hidden="true">→</span></a></li>`
      ).join('')}</ul>` : ''}
    </template>`;
  }).join('');
}

const modeLabels = { 'deadly-assault': '위험한 강습전', 'shiyu-defense': '시유 방어전' };

function periodLabel(start, end, escape) {
  const date = value => {
    const local = value.replace('T', ' ').replace('+09:00', '').replace(/(\d{2}:\d{2}):00$/, '$1');
    return `<time datetime="${escape(value)}">${escape(local)}</time>`;
  };
  if (start && end) return `${date(start)} ~ ${date(end)} KST`;
  if (start) return `${date(start)} KST 시작`;
  if (end) return `${date(end)} KST 종료`;
  return '';
}

function bossPage({ recommendations, agents, prefix, escape, schedules = [] }) {
  const { teams, encounters, bosses } = bossRecommendations(recommendations);
  const heading = title => `<div class="page-heading">
      <a class="back-link" data-zzz-catalog-return href="${prefix}games/zzz/index.html">← 젠레스 존 제로 자료실</a>
      <h1>${title}</h1>
    </div>`;
  if (!bosses.length) {
    return `<div class="zzz-boss-page">
      ${heading(schedules.length ? '강습전·시유 방어전' : '보스별 추천')}
      ${schedules.length ? `<ul class="zzz-endgame-schedules">${schedules.map(schedule => {
        const period = periodLabel(schedule.start, schedule.end, escape);
        return `<li>
          <h2>${escape(schedule.title)}</h2>
          ${period ? '<p>' + period + '</p>' : ''}
          ${schedule.sourceUrl ? sourceLinks([{ label: '공식 회차 공지', url: schedule.sourceUrl }], escape) : ''}
        </li>`;
      }).join('')}</ul>` : '<p class="empty-state">확인된 보스 정보와 일정이 없습니다.</p>'}
    </div>`;
  }
  const teamCard = teamViews({ agents, prefix, escape });

  return `<div class="zzz-boss-page">
    ${heading('보스별 추천')}
    <nav class="zzz-boss-index" id="zzz-boss-list" aria-label="보스 선택"><ul>${bosses.map(boss =>
      `<li><a href="#${escape(boss.id)}">${boss.image ? `<img src="${prefix}${escape(boss.image)}" width="36" height="36" alt="" loading="lazy">` : ''}${escape(boss.name)}</a></li>`
    ).join('')}</ul></nav>
    ${bosses.map(boss => `<section class="zzz-boss" id="${escape(boss.id)}" tabindex="-1" aria-labelledby="zzz-boss-${escape(boss.id)}">
      <div class="zzz-boss-title">
        ${boss.image ? `<img src="${prefix}${escape(boss.image)}" width="72" height="72" alt="" loading="lazy" decoding="async">` : ''}
        <h2 id="zzz-boss-${escape(boss.id)}">${escape(boss.name)}</h2>
      </div>
      ${boss.weaknesses?.length || boss.resistances?.length ? `<dl class="zzz-boss-traits">
        ${boss.weaknesses?.length ? `<div><dt>약점</dt><dd>${boss.weaknesses.map(escape).join(' · ')}</dd></div>` : ''}
        ${boss.resistances?.length ? `<div><dt>저항</dt><dd>${boss.resistances.map(escape).join(' · ')}</dd></div>` : ''}
      </dl>` : ''}
      ${boss.tips?.length ? `<ul class="zzz-boss-tips">${boss.tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul>` : ''}
      ${sourceLinks(boss.sources, escape)}
      ${(encounters.get(boss.id) || []).map(({ rotation, encounter, available }) => {
        const mode = modeLabels[rotation.mode] || rotation.mode;
        const period = periodLabel(rotation.start, rotation.end, escape);
        return `<div class="zzz-encounter">
          <h3>${escape(mode)} · ${escape(encounter.label)}</h3>
          <p class="zzz-encounter-period">${escape(rotation.version)} · ${escape(rotation.label)}${period ? ' · ' + period : ''}</p>
          ${encounter.modifier ? `<p>${escape(encounter.modifier)}</p>` : ''}
          ${available.map(item => teamCard(teams.get(item.teamId), { reason: item.reason, sources: item.sources })).join('')}
          ${sourceLinks(encounter.sources?.length ? encounter.sources : rotation.sources, escape)}
        </div>`;
      }).join('')}
      <a class="text-link zzz-boss-list-link" href="#zzz-boss-list">보스 목록으로 ↑</a>
    </section>`).join('')}
  </div>`;
}

module.exports = { agentRecommendationTemplates, bossPage, bossPath, hasBossRecommendations };
