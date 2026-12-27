const { zzzIcon } = require('./zzz-catalog-icons.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { renderFormationSelector } = require('./zzz-formation-views.cjs');
const { formationSeatNotes } = require('./zzz-formation-seat-notes.cjs');
const { renderBangbooTeamCard } = require('./zzz-bangboo.cjs');
const { battleReplacementTeams } = require('./zzz-recommendation-data.cjs');
const { lastPlayableMinute } = require('./zzz-boss-teams.cjs');

const bossPath = 'games/zzz/bosses/index.html';

function bossRecommendations(recommendations) {
  const teams = new Map((recommendations?.teams || []).map(team => [team.id, team]));
  const encounters = new Map();
  const stages = [];
  const positions = [];
  for (const rotation of recommendations?.rotations || []) {
    for (const encounter of rotation.encounters) {
      const available = encounter.recommendations.filter(item => {
        const team = teams.get(item.teamId);
        return team && (team.scope !== 'rotation' || team.rotationId === rotation.id);
      });
      const record = { rotation, encounter, available };
      if (rotation.mode === 'shiyu-defense' || encounter.bossId === null) positions.push(record);
      if (encounter.bossId === null) {
        stages.push(record);
        continue;
      }
      if (!encounters.has(encounter.bossId)) encounters.set(encounter.bossId, []);
      encounters.get(encounter.bossId).push(record);
    }
  }
  const bosses = recommendations?.bosses || [];
  return { teams, encounters, bosses, stages, positions };
}

function hasBossRecommendations(recommendations) {
  const { bosses, stages } = bossRecommendations(recommendations);
  return bosses.length > 0 || stages.length > 0;
}

const sentenceSegments = new Intl.Segmenter('ko', { granularity: 'sentence' });

function splitTeamReason(reason) {
  const first = sentenceSegments.segment(reason)[Symbol.iterator]().next().value?.segment || reason;
  return [first.trimEnd(), reason.slice(first.length).trimStart()];
}

function teamViews({ agents, prefix, escape, catalogAssets }) {
  const roster = new Map(agents.map(agent => [agent.id, agent]));
  const name = id => escape(roster.get(id).name);

  function portrait(id, size) {
    const agent = roster.get(id);
    return `<img src="${prefix}${escape(agent.portrait)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  }

  function memberProfile(id, viewedAgent, size, key, className) {
    const current = id === viewedAgent;
    const contents = `${portrait(id, size)}<strong>${name(id)}</strong>`;
    return current ? `<span class="${className}">${contents}<small class="zzz-team-current-marker">현재 캐릭터</small></span>`
      : `<a class="${className}" href="${prefix}${agentProfilePath(id)}" data-party-member="${escape(key)}">${contents}<span class="sr-only"> 육성 보기</span></a>`;
  }

  const choiceList = (count, label) => count >= 5 ? ` class="zzz-team-many-choices" tabindex="0" aria-label="${label}"` : '';
  const formationNote = item => item.formationNote ? `<p class="zzz-team-reason">${escape(item.formationNote)}</p>` : '';
  const optionEvidence = option => `<p>${escape(option.condition)}</p>${formationNote(option)}
    ${option.sourceCondition ? `<p class="zzz-team-source-condition"><strong>${escape(option.sourceCondition.teamName)} 기준 기록</strong> ${escape(option.sourceCondition.condition)}</p>` : ''}`;

  function alternativeTile(choice, replaced, viewedAgent, compact) {
    const current = choice.agentId === viewedAgent;
    const person = memberProfile(choice.agentId, viewedAgent, 28, `alternative:${replaced}:${choice.teamId}:${choice.agentId}`, 'zzz-team-alt-person');
    const condition = optionEvidence(choice);
    return `<li data-zzz-team-alternative="${escape(choice.agentId)}" data-zzz-replaces="${escape(replaced)}"${current ? ' class="zzz-team-current"' : ''} data-zzz-alternative-team="${escape(choice.teamId)}">
      ${person}${compact ? `<details class="zzz-team-alternative-option"${current ? ' open' : ''}><summary><span class="sr-only">${name(choice.agentId)} </span>교체 조건</summary>${condition}</details>` : condition}
    </li>`;
  }

  function linkedVariant(variant, viewedAgent, members) {
    if (variant.reordered) {
      const priorSlots = new Map(members.map(({ agentId }, index) => [agentId, index + 1]));
      return `<li data-zzz-team-variant="${escape(variant.teamId)}" data-zzz-team-reorder>
        <strong>순서와 대체 멤버 함께 변경</strong>
        <ol class="zzz-team-changes zzz-team-reorder" aria-label="변경 후 편성 순서">${variant.targetMembers.map(({ agentId }, index) => {
          const before = priorSlots.get(agentId);
          const status = before === index + 1 ? '유지' : before ? `${before}번에서 이동` : '새 멤버';
          return `<li data-zzz-team-position="${index + 1}" data-zzz-team-target-member="${escape(agentId)}"${agentId === viewedAgent ? ' class="zzz-team-current"' : ''}>
            <span>${index + 1}번</span>${memberProfile(agentId, viewedAgent, 28, `reorder:${variant.teamId}:${index + 1}:${agentId}`, 'zzz-team-alt-person')}
            <span class="zzz-team-position-status">${status}</span>
          </li>`;
        }).join('')}</ol>
        ${optionEvidence(variant)}
      </li>`;
    }
    return `<li data-zzz-team-variant="${escape(variant.teamId)}">
      <ul class="zzz-team-changes">${variant.changes.map(change => `<li data-zzz-team-alternative="${escape(change.toAgentId)}" data-zzz-replaces="${escape(change.fromAgentId)}"${change.toAgentId === viewedAgent ? ' class="zzz-team-current"' : ''}>
        <span>${name(change.fromAgentId)} <span aria-hidden="true">→</span><span class="sr-only">에서</span></span>
        ${memberProfile(change.toAgentId, viewedAgent, 28, `variant:${variant.teamId}:${change.fromAgentId}:${change.toAgentId}`, 'zzz-team-alt-person')}
      </li>`).join('')}</ul>
      ${optionEvidence(variant)}
    </li>`;
  }

  function memberTile(member, viewedAgent, index, compact, fixedAgentIds) {
    const current = member.agentId === viewedAgent;
    const choices = compact ? [] : member.alternatives || [];
    const roleIcon = compact ? zzzIcon('specialties', member.specialty, {
      catalogAssets, prefix, escape, label: `특성 ${member.specialty}`, fallback: false,
    }) : '';
    return `<li class="zzz-team-member"${compact ? ` data-zzz-formation-seat="${escape(member.agentId)}"` : ''}>
        <div class="zzz-team-person${current ? ' zzz-team-current' : ''}" data-zzz-team-primary="${escape(member.agentId)}">
          ${memberProfile(member.agentId, viewedAgent, 44, `roster:${index + 1}:${member.agentId}`, 'zzz-team-person-link')}
          ${!current && fixedAgentIds?.includes(member.agentId) ? '<small class="zzz-team-current-marker">이 운용에서 고정</small>' : ''}
          <span class="zzz-team-role">${roleIcon}${escape(member.role)}</span>
        </div>
        ${choices.length ? `<details class="zzz-team-alternatives"${choices.some(choice => choice.agentId === viewedAgent) ? ' open' : ''}>
          <summary>${name(member.agentId)} 대체 ${choices.length}명</summary>
          <ul${choiceList(choices.length, `${name(member.agentId)} 대체 후보 목록`)}>${choices.map(choice => alternativeTile(choice, member.agentId, viewedAgent, choices.length > 2)).join('')}</ul>
        </details>` : ''}
      </li>`;
  }

  function teamCard(team, { reason, viewedAgent, compact = false, fixedAgentIds, operation } = {}) {
    const variants = team.variants || [];
    const bangbooCard = renderBangbooTeamCard(team.members, { agents, prefix, teamId: team.id });
    const scope = compact ? operation : team.scope === 'rotation' ? '회차 한정' : '';
    const heading = `<header class="zzz-team-heading"><h4>${escape(team.name)}${scope ? ` <small class="zzz-team-scope">${escape(scope)}</small>` : ''}</h4>${bangbooCard}</header>`;
    const [leadReason, remainingReason] = compact ? splitTeamReason(reason || team.reason) : [];
    if (compact) {
      const seatNotes = formationSeatNotes(team.members);
      const potentialClass = ({ agentId, potential }) => potential && agentId === viewedAgent ? ' operation-after' : '';
      const potentialLabel = ({ potential }) => potential ? `잠재력 ${potential}단계면 · ` : '';
      const potentialAttr = note => note.potential ? ` data-zzz-seat-potential="${escape(note.agentId)}"` : '';
      const norma = seatNotes.find(note => note.agentId === '1571');
      const handoff = norma?.targetId === '1421' && seatNotes.find(note => note.agentId === '1421');
      // A support can itself call another agent. This requires a second
      // action; it is not one automatic assist or a request to reorder.
      const ordered = handoff ? [norma, ...seatNotes.filter(note => note !== norma)] : seatNotes;
      const notes = ordered.map(note =>
        `<p class="zzz-formation-seat-note${potentialClass(note)}" data-zzz-slot-rule="${escape(note.agentId)}" data-zzz-slot-from="${note.from}" data-zzz-slot-target="${note.target}"${potentialAttr(note)}>
          ${potentialLabel(note)}${note === handoff ? '강화 특수 적중 후' : '빠른 지원'} · <strong>${note.from}번 ${note.agentId === '1571' ? '노르마' : name(note.agentId)}</strong> → ${note.direction === 'previous' ? '앞자리' : '뒷자리'} <strong>${note.target}번 ${name(note.targetId)}</strong>${note.wraps ? ' (순환)' : ''}
        </p>`).join('');
      const seatDetails = ordered.map(note => `<div class="zzz-formation-seat-details${potentialClass(note)}"${potentialAttr(note)}>
        <p><strong>${name(note.agentId)}</strong> · ${potentialLabel(note)}${escape(note.trigger)} → ${escape(note.effect)}.</p>
        ${note.detail ? `<p class="zzz-formation-seat-condition">${escape(note.detail)}</p>` : ''}
        ${note.placement && !['1421', '1621'].includes(note.targetId) ? `<p class="zzz-formation-seat-placement">${escape(note.placement)}</p>` : ''}</div>`).join('');
      return `<article class="zzz-team zzz-team--current-formation" data-zzz-team="${escape(team.id)}">
      ${heading}
      <ol class="zzz-team-members" aria-label="실제 편성 순서">${team.members.map((member, index) => memberTile(member, viewedAgent, index, true, fixedAgentIds)).join('')}</ol>
      ${team.lumen ? `<p class="zzz-formation-lumen">루멘 · <strong>${escape(team.lumen.element)}</strong> <span>(레미엘 바로 다음 · ${name(team.lumen.agentId)})</span></p>` : ''}
      ${notes}
      <p class="zzz-team-reason">${escape(leadReason)}</p>
      <div data-zzz-formation-condition hidden></div>
      ${remainingReason || team.formationNote || seatDetails ? `<details class="zzz-team-evidence"><summary>운용 자세히</summary>${remainingReason ? `<p class="zzz-formation-reason-more">${escape(remainingReason)}</p>` : ''}${formationNote(team)}${seatDetails}</details>` : ''}
    </article>`;
    }
    return `<article class="zzz-team" data-zzz-team="${escape(team.id)}">
      ${heading}
      <ul class="zzz-team-members${team.members.some(member => member.alternatives?.length) ? ' zzz-team-members--with-alternatives' : ''}">${team.members.map((member, index) => memberTile(member, viewedAgent, index)).join('')}</ul>
      <p class="zzz-team-reason">${escape(reason || team.reason)}</p>${formationNote(team)}
      ${variants.length ? `<details class="zzz-team-variants"${variants.some(variant => variant.changes.some(change => change.toAgentId === viewedAgent)) ? ' open' : ''}>
        <summary>${variants.every(variant => variant.reordered) ? '순서와 대체 멤버 함께 변경' : '여러 슬롯 함께 교체'} · ${variants.length}개 편성</summary>
        <ul${choiceList(variants.length, '여러 슬롯을 함께 교체하는 편성 목록')}>${variants.map(variant => linkedVariant(variant, viewedAgent, team.members)).join('')}</ul>
      </details>` : ''}
    </article>`;
  }

  return { teamCard };
}

function encounterAgentRecommendations(recommendations, agentId) {
  const { teams, encounters, bosses, stages } = bossRecommendations(recommendations);
  const names = new Map(bosses.map(({ id, name }) => [id, name]));
  const records = [...encounters.values()].flat().concat(stages);
  return records.flatMap(({ rotation, encounter, available }) => {
    const shown = available.map(item => item.teamSnapshot ?? teams.get(item.teamId));
    const direct = shown.find(team => team.members.some(member => member.agentId === agentId));
    const label = names.get(encounter.bossId);
    if (direct) return [{ rotation, encounter, label, team: direct, kind: 'direct' }];
    const candidates = shown.flatMap(team => battleReplacementTeams(team, teams)
      .filter(option => option.newAgents.includes(agentId)).map(option => ({ rotation, encounter, label, team, ...option })));
    const replacement = candidates.find(option => option.kind === 'single') ?? candidates[0];
    return replacement ? [replacement] : [];
  });
}

const rotationTime = value => Date.parse(value?.length === 10 ? value + 'T00:00:00+09:00' : value);

function agentBossRecommendations(agent, recommendations, prefix, escape) {
  const rows = encounterAgentRecommendations(recommendations, agent.id);
  if (!rows.length) return '';
  const { bossAtlasRoutes } = require('./zzz-boss-atlas.cjs');
  const routes = bossAtlasRoutes(recommendations);
  const periods = (recommendations.rotations || []).map(rotation =>
    [rotation.id, rotation.mode, rotationTime(rotation.start), rotationTime(rotation.end)]);
  const priority = ({ rotation, encounter }) => rotation.mode === 'shiyu-defense' && encounter.room ? 0
    : encounter.difficulty === '시련' ? 1 : encounter.difficulty === '절망' ? 2 : 3;
  const tag = ({ rotation, encounter }) => rotation.mode === 'shiyu-defense'
    ? encounter.room ? `시유·${encounter.room}` : '시유'
    : encounter.difficulty === '절망' ? '절망' : `강습·${encounter.position}`;
  const action = { direct: '직접 출전', single: '한 자리 교체', pair: '두 자리 함께 교체', reorder: '순서와 멤버 변경' };
  const historyOrder = (a, b) => (rotationTime(b.rotation.start) || 0) - (rotationTime(a.rotation.start) || 0)
    || priority(a) - priority(b) || a.encounter.id.localeCompare(b.encounter.id);
  const row = record => {
    const { rotation, encounter, team, label, kind, teamId } = record;
    const route = routes.get(encounter.id) ?? `${bossPath}#${encounter.id}`;
    const path = route.split('#')[0];
    const params = new URLSearchParams({ team: team.id });
    if (teamId) params.set('replace', teamId);
    const href = prefix + path + '?' + params + '#' + encounter.id;
    return `<li data-zzz-agent-encounter="${escape(rotation.id)}" data-zzz-encounter-priority="${priority(record)}">
      <a class="text-link zzz-agent-encounter-link" href="${escape(href)}" data-agent-boss="${escape(encounter.id)}"${encounter.bossId ? ` data-agent-boss-id="${escape(encounter.bossId)}"` : ''} data-agent-boss-kind="${kind}"${teamId ? ' data-agent-boss-alternative' : ''}>
        <span class="zzz-agent-encounter-tag">${escape(tag(record))}</span>
        <span class="zzz-agent-encounter-copy"><strong>${escape(label || encounter.label)}</strong>
          <small>${escape([rotation.version, rotation.label, label && encounter.label, action[kind]].filter(Boolean).join(' · '))}</small></span>
        <span aria-hidden="true">→</span>
      </a></li>`;
  };
  return `<section class="zzz-agent-encounters" data-zzz-agent-encounters="${escape(JSON.stringify(periods))}" aria-labelledby="zzz-agent-encounters-heading">
    <h3 id="zzz-agent-encounters-heading">보스·전투 추천</h3>
    <section data-zzz-agent-current hidden><h4>현재 회차</h4><ul class="zzz-boss-links"></ul></section>
    <p data-zzz-agent-no-current hidden>현재 진행 중인 회차에 등록된 추천이 없습니다.</p>
    <details class="zzz-other-battles" data-zzz-agent-history><summary>전체 회차 및 기록 · ${rows.length}개</summary>
      <ul class="zzz-boss-links">${rows.sort(historyOrder).map(row).join('')}</ul></details>
    <details class="zzz-other-battles" data-zzz-agent-future hidden><summary>예정 회차</summary><ul class="zzz-boss-links"></ul></details>
  </section>`;
}

function agentRecommendationContent({ agent, recommendations, agents, prefix, escape, catalogAssets }) {
  const related = recommendations?.agentGuideTeams?.get(agent.id) || [];
  const { formationCatalog } = require('./zzz-formation-catalog.cjs');
  const { teamCard } = teamViews({ agents, prefix, escape, catalogAssets });
  const selector = related.length ? renderFormationSelector(formationCatalog({ agent, cards: related, agents }), { agent, agents, prefix, escape, teamCard, catalogAssets }) : '';
  return selector + agentBossRecommendations(agent, recommendations, prefix, escape) +
    (agent.id === '1581' ? `<details class="zzz-other-battles"><summary>별도 실전 기록</summary>
      <p class="zzz-formation-note">3.3 위험한 강습전 제1기 · 레미엘·피닉스·버니스</p>
      <a class="text-link" href="https://labz55.com/zzzteamforge/en/performance-explorer/rotation/da-3-3-phase-1" target="_blank" rel="noopener noreferrer">해당 회차 기록 보기 <span aria-hidden="true">↗</span></a>
    </details>` : '');
}

const modeLabels = { 'deadly-assault': '위험한 강습전', 'shiyu-defense': '시유 방어전' };

function dateLabel(value, escape, exclusiveEnd = false) {
  // 기계 판독용 datetime은 회차 경계를 유지하고 화면만 마지막 플레이 가능 분으로 표시한다.
  const display = exclusiveEnd ? lastPlayableMinute(value) : value;
  const local = display.replace('T', ' ').replace('+09:00', '').replace(/(\d{2}:\d{2}):00$/, '$1');
  return `<time datetime="${escape(value)}">${escape(local)}</time>`;
}

function periodLabel(start, end, escape) {
  if (start && end) return `${dateLabel(start, escape)} ~ ${dateLabel(end, escape, true)} KST`;
  if (start) return `${dateLabel(start, escape)} KST 시작`;
  if (end) return `${dateLabel(end, escape, true)} KST까지`;
  return '';
}

function affinity(rows, iconOptions) {
  const { escape } = iconOptions;
  const present = rows.filter(([, values]) => values !== undefined);
  if (!present.length) return '';
  return `<dl class="zzz-boss-traits">${present.map(([label, values]) =>
    `<div><dt>${label}</dt><dd>${values === null ? '미확인' : values.length ? values.map(value =>
      `<span class="zzz-affinity-attribute"><span aria-hidden="true">${zzzIcon('elements', value, { ...iconOptions, fallback: false })}</span>${escape(value)}</span>`
    ).join('') : '없음'}</dd></div>`
  ).join('')}</dl>`;
}

function bossIntel(boss, baseVariant, variantLabel, storyRule, icons) {
  const { escape } = icons;
  const original = baseVariant
    ? `<a class="text-link" href="${icons.prefix}${require('./zzz-boss-atlas.cjs').bossDetailPath(baseVariant.id)}">${escape(baseVariant.name)}${variantLabel(baseVariant) ? ` · ${escape(variantLabel(baseVariant))}` : ''}</a>`
    : boss.baseEnemy && escape(boss.baseEnemy.name);
  const contents = boss.contents?.length ? boss.contents.map(escape).join(' · ') : '미확인';
  const story = storyRule && boss.contents?.includes('스토리');
  return `${icons.skipAffinity ? '' : affinity([['고정 약점', boss.weaknesses], ['고정 저항', boss.resistances]], icons)}
      ${boss.affinityNote ? `<p class="zzz-boss-affinity-note">${escape(boss.affinityNote)}</p>` : ''}
      <dl class="zzz-boss-traits zzz-boss-intel">
        <div><dt>출현 콘텐츠</dt><dd>${contents}</dd></div>
        ${original ? `<div><dt>원형</dt><dd>${original}</dd></div>` : ''}
      </dl>
      ${boss.contentNote ? `<p class="zzz-boss-affinity-note">${escape(boss.contentNote)}</p>` : ''}
      ${story ? `<details class="zzz-boss-story"><summary>${escape(storyRule.content)} 상성 · ${escape(storyRule.fromVersion)}부터</summary>
        ${affinity([['약점', storyRule.weaknesses], ['저항', storyRule.resistances]], icons)}
        <p>${escape(storyRule.note)}</p>
      </details>` : ''}
      ${boss.tips?.length ? `<div class="zzz-boss-counter"><h3>대응</h3><ul class="zzz-boss-tips">${boss.tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul></div>` : ''}
      `;
}

function encounterView({ rotation, encounter, available }, teamCard, teams, iconOptions, boss) {
  const { escape } = iconOptions;
  const period = periodLabel(rotation.start, rotation.end, escape);
  const hasBoss = encounter.bossId !== null;
  const mode = modeLabels[rotation.mode] || rotation.mode;
  const details = encounter.modifier || encounter.score || encounter.effects?.length || encounter.otherEnemies?.length;
  const actual = encounter.affinityVerified ? encounter.bossAffinity : null;
  const affinityChanged = actual && ['weaknesses', 'resistances'].some(key => {
    const current = actual[key];
    const fixed = boss?.[key];
    return current !== fixed && (!Array.isArray(current) || !Array.isArray(fixed)
      || current.length !== fixed.length || current.some(attribute => !fixed.includes(attribute)));
  });
  const showExact = hasBoss && iconOptions.exactAffinities;
  const traitLabel = showExact ? '실제 보스' : '회차 보스';
  const actualAffinity = (showExact || affinityChanged) && affinity([
    [`${traitLabel} 약점`, actual?.weaknesses ?? null],
    [`${traitLabel} 저항`, actual?.resistances ?? null],
  ], iconOptions);
  const stageAffinity = affinity([
    ['지점 권장 속성', encounter.recommendedAttributes],
    ['지점 저항', encounter.resistances],
  ], iconOptions);
  return `<div class="zzz-encounter"${hasBoss ? ` id="${escape(encounter.id)}" tabindex="-1"` : ''}>
    ${hasBoss ? `<h3>${escape(mode)} · ${escape(encounter.label)}</h3>` : ''}
    <p class="zzz-encounter-period">${escape(rotation.version)} · ${escape(rotation.label)}${period ? ' · ' + period : ''}</p>
    ${actualAffinity || ''}${stageAffinity}
    ${iconOptions.ownedTeamLink || ''}
    ${details ? `<details class="zzz-encounter-effects">
      <summary>회차 조건·효과</summary>
      ${encounter.modifier ? `<p>${escape(encounter.modifier)}</p>` : ''}
      ${encounter.score ? `<p><strong>조작 점수</strong> ${escape(encounter.score)}</p>` : ''}
      ${encounter.effects?.length ? `<p><strong>${encounter.effectMode === 'choose-one' ? '택일 효과' : '자동 적용 효과'}</strong></p>
        <ul>${encounter.effects.map(effect => `<li><strong>${escape(effect.name)}</strong><p>${escape(effect.description)}</p></li>`).join('')}</ul>` : ''}
      ${encounter.otherEnemies?.length ? `<p><strong>${hasBoss ? '동반 적' : '출현 적'}</strong> ${encounter.otherEnemies.map(escape).join(' · ')}</p>` : ''}
    </details>` : ''}
    ${available.map(item => teamCard(item.teamSnapshot ?? teams.get(item.teamId), {
      reason: item.reason,
    })).join('')}
  </div>`;
}

function bossPage(options) {
  return require('./zzz-boss-atlas.cjs').bossAtlasPage(options);
}

module.exports = {
  agentRecommendationContent, splitTeamReason, bossPage, bossPath, hasBossRecommendations, bossRecommendations, teamViews,
  bossIntel, encounterView, dateLabel, periodLabel, modeLabels, affinity, encounterAgentRecommendations,
};
