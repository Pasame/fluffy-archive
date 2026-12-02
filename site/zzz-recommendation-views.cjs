const { catalogAssetPath, zzzCatalogTabs, zzzIcon } = require('./zzz-catalog-icons.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { renderFormationSelector } = require('./zzz-formation-views.cjs');
const { formationSeatNotes } = require('./zzz-formation-seat-notes.cjs');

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

const evidenceLabels = { clear: '실전 클리어 기록', guide: '전투 공략', interaction: '상성·스킬 대조' };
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
    ${option.sourceCondition ? `<p class="zzz-team-source-condition"><strong>${escape(option.sourceCondition.teamName)} 기준 기록</strong> ${escape(option.sourceCondition.condition)}</p>` : ''}
    ${sourceDisclosure(option.sources, escape)}`;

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

  function teamCard(team, { reason, sources = [], evidence, viewedAgent, compact = false, fixedAgentIds, operation } = {}) {
    const variants = team.variants || [];
    const bangboo = team.bangboo;
    const bangbooImage = bangboo?.gameId && catalogAssetPath(catalogAssets, 'bangboos', bangboo.gameId);
    const [leadReason, remainingReason] = compact ? splitTeamReason(reason || team.reason) : [];
    if (compact) {
      const seatNotes = formationSeatNotes(team.members);
      const potentialClass = ({ agentId, potential }) => potential && agentId === viewedAgent ? ' operation-after' : '';
      const potentialLabel = ({ potential }) => potential ? `잠재력 ${potential}단계면 · ` : '';
      const seatSources = seatNotes.flatMap(({ agentId, kit, guide, potential }) => {
        const agentName = roster.get(agentId).name;
        return [{ label: `${agentName} · ${potential ? `잠재력 ${potential}단계 ` : ''}자리 규칙 스킬`, url: kit },
          ...(guide ? [{ label: `${agentName} · 자리 연계 공략`, url: guide }] : [])];
      });
      const notes = seatNotes.map(note =>
        `<p class="zzz-team-reason zzz-formation-seat-note${potentialClass(note)}" data-zzz-slot-rule="${escape(note.agentId)}" data-zzz-slot-from="${note.from}" data-zzz-slot-target="${note.target}">
          ${potentialLabel(note)}빠른 지원 · <strong>${note.from}번 ${name(note.agentId)}</strong> → ${note.direction === 'previous' ? '앞자리' : '뒷자리'} <strong>${note.target}번 ${name(note.targetId)}</strong>${note.wraps ? ' (순환)' : ''}
        </p>`).join('');
      const seatDetails = seatNotes.map(note => `<div class="zzz-formation-seat-details${potentialClass(note)}">
        <p><strong>${name(note.agentId)}</strong> · ${potentialLabel(note)}${escape(note.trigger)} → ${escape(note.effect)}.</p>
        ${note.detail ? `<p class="zzz-formation-seat-condition">${escape(note.detail)}</p>` : ''}
        ${note.placement ? `<p class="zzz-formation-seat-placement">${escape(note.placement)}</p>` : ''}</div>`).join('');
      return `<article class="zzz-team zzz-team--current-formation" data-zzz-team="${escape(team.id)}">
      <h4>${escape(team.name)}${operation ? ` <small class="zzz-team-scope">${escape(operation)}</small>` : ''}</h4>
      <ol class="zzz-team-members" aria-label="실제 편성 순서">${team.members.map((member, index) => memberTile(member, viewedAgent, index, true, fixedAgentIds)).join('')}</ol>
      ${team.lumen ? `<p class="zzz-formation-lumen">루멘 · <strong>${escape(team.lumen.element)}</strong> <span>(레미엘 바로 다음 · ${name(team.lumen.agentId)})</span></p>` : ''}
      ${notes}
      <p class="zzz-team-reason">${escape(leadReason)}</p>
      <div data-zzz-formation-condition hidden></div>
      ${remainingReason || team.formationNote || team.sources?.length || seatDetails ? `<details class="zzz-team-evidence"><summary>${remainingReason || team.formationNote || seatDetails ? '운용·근거' : '편성 근거'}</summary>${remainingReason ? `<p class="zzz-formation-reason-more">${escape(remainingReason)}</p>` : ''}${formationNote(team)}${seatDetails}${sourceLinks([...(team.sources || []), ...seatSources], escape)}</details>` : ''}
      ${bangboo ? `<details class="zzz-team-bangboo"><summary>${bangbooImage ? `<img class="zzz-bangboo-icon" src="${prefix}${escape(bangbooImage)}" alt="" width="24" height="24" loading="lazy" decoding="async">` : ''}방부 · ${escape(bangboo.name)}</summary><p>${escape(bangboo.condition)}</p>${sourceLinks(bangboo.sources, escape)}</details>` : ''}
    </article>`;
    }
    return `<article class="zzz-team" data-zzz-team="${escape(team.id)}">
      <h4>${escape(team.name)}${team.scope === 'rotation' ? '<span class="zzz-team-scope">회차 한정</span>' : ''}</h4>
      <ul class="zzz-team-members${team.members.some(member => member.alternatives?.length) ? ' zzz-team-members--with-alternatives' : ''}">${team.members.map((member, index) => memberTile(member, viewedAgent, index)).join('')}</ul>
      <p class="zzz-team-reason">${escape(reason || team.reason)}</p>${formationNote(team)}
      ${variants.length ? `<details class="zzz-team-variants"${variants.some(variant => variant.changes.some(change => change.toAgentId === viewedAgent)) ? ' open' : ''}>
        <summary>${variants.every(variant => variant.reordered) ? '순서와 대체 멤버 함께 변경' : '여러 슬롯 함께 교체'} · ${variants.length}개 편성</summary>
        <ul${choiceList(variants.length, '여러 슬롯을 함께 교체하는 편성 목록')}>${variants.map(variant => linkedVariant(variant, viewedAgent, team.members)).join('')}</ul>
      </details>` : ''}
      ${bangboo ? `<details class="zzz-team-bangboo"><summary>${bangbooImage ? `<img class="zzz-bangboo-icon" src="${prefix}${escape(bangbooImage)}" alt="" width="24" height="24" loading="lazy" decoding="async">` : ''}방부 · ${escape(bangboo.name)}</summary><p>${escape(bangboo.condition)}</p>${sourceLinks(bangboo.sources, escape)}</details>` : ''}
      ${sourceDisclosure(sources.length ? sources : team.sources, escape, evidenceLabels[evidence])}
    </article>`;
  }

  return { teamCard };
}

function sourceLinks(sources, escape) {
  if (!sources?.length) return '';
  const unique = [...new Map(sources.map(source => [source.url, source])).values()];
  return `<ul class="zzz-recommendation-sources" aria-label="출처">${unique.map(source =>
    `<li><a class="text-link" href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.label)} <span aria-hidden="true">↗</span></a></li>`
  ).join('')}</ul>`;
}

function sourceDisclosure(sources, escape, kind) {
  return sources?.length || kind
    ? `<details class="zzz-team-evidence"><summary>근거${kind ? ' · ' + kind : ''}</summary>${sourceLinks(sources, escape)}</details>`
    : '';
}

function agentRecommendationContent({ agent, recommendations, agents, prefix, escape, catalogAssets }) {
  const related = recommendations?.agentGuideTeams?.get(agent.id) || [];
  if (!related.length) return '';
  const { formationCatalog } = require('./zzz-formation-catalog.cjs');
  const { teamCard } = teamViews({ agents, prefix, escape, catalogAssets });
  const selector = renderFormationSelector(formationCatalog({ agent, cards: related, agents }), { agent, agents, prefix, escape, teamCard, catalogAssets });
  const { teams, encounters, bosses, stages } = bossRecommendations(recommendations);
  const primary = [];
  const alternatives = [];
  const collect = (name, id, rows) => {
    let anyPrimary = false;
    for (const { encounter, available } of rows) {
      const shown = available.map(item => item.teamSnapshot ?? teams.get(item.teamId));
      const hasPrimary = shown.some(team => team.members.some(member => member.agentId === agent.id));
      if (hasPrimary) anyPrimary = true;
      else if (shown.some(team => team.members.some(member => (member.alternatives || []).some(option => option.agentId === agent.id))
        || (team.variants || []).some(variant => (variant.targetMembers || []).some(member => member.agentId === agent.id)))) {
        alternatives.push({ id: encounter.id, name, encounter: id === encounter.id ? '' : encounter.label });
      }
    }
    if (anyPrimary) primary.push({ id, name });
  };
  for (const boss of bosses) collect(boss.name, boss.id, encounters.get(boss.id) || []);
  for (const record of stages) collect(record.encounter.label, record.encounter.id, [record]);
  const links = (items, isAlternative = false) => `<ul class="zzz-boss-links" aria-label="${isAlternative ? '회차에 등록된 대체 가능 편성' : '이 에이전트의 보스별 추천'}">${items.map(item =>
    `<li><a class="text-link" href="${prefix}${bossPath}#${escape(item.id)}" data-agent-boss="${escape(item.id)}"${isAlternative ? ' data-agent-boss-alternative' : ''}>${escape(item.name)}${item.encounter ? ' · ' + escape(item.encounter) : ''} ${isAlternative ? '<small>교체 가능</small>' : '추천 보기'} <span aria-hidden="true">→</span></a></li>`
  ).join('')}</ul>`;
  return selector + (primary.length ? links(primary.slice(0, 2)) : '') +
    (primary.length > 2 ? `<details class="zzz-other-battles"><summary>다른 전투 추천 ${primary.length - 2}개</summary>${links(primary.slice(2))}</details>` : '') +
    (alternatives.length ? `<details class="zzz-other-battles"><summary>교체 가능한 회차 ${alternatives.length}개</summary>${links(alternatives, true)}</details>` : '') +
    (agent.id === '1581' ? `<details class="zzz-other-battles"><summary>별도 실전 기록</summary>
      <p class="zzz-formation-note">3.3 위험한 강습전 제1기 · 레미엘·피닉스·버니스</p>
      <a class="text-link" href="https://labz55.com/zzzteamforge/en/performance-explorer/rotation/da-3-3-phase-1" target="_blank" rel="noopener noreferrer">해당 회차 기록 보기 <span aria-hidden="true">↗</span></a>
    </details>` : '');
}

const modeLabels = { 'deadly-assault': '위험한 강습전', 'shiyu-defense': '시유 방어전' };

function dateLabel(value, escape) {
  const local = value.replace('T', ' ').replace('+09:00', '').replace(/(\d{2}:\d{2}):00$/, '$1');
  return `<time datetime="${escape(value)}">${escape(local)}</time>`;
}

function periodLabel(start, end, escape) {
  if (start && end) return `${dateLabel(start, escape)} ~ ${dateLabel(end, escape)} KST`;
  if (start) return `${dateLabel(start, escape)} KST 시작`;
  if (end) return `${dateLabel(end, escape)} KST 종료`;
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
    ? `<a class="text-link" href="#${escape(baseVariant.id)}">${escape(baseVariant.name)}${variantLabel(baseVariant) ? ` · ${escape(variantLabel(baseVariant))}` : ''}</a>`
    : boss.baseEnemy && escape(boss.baseEnemy.name);
  const contents = boss.contents?.length ? boss.contents.map(escape).join(' · ') : '미확인';
  const story = storyRule && boss.contents?.includes('스토리');
  return `${affinity([['고정 약점', boss.weaknesses], ['고정 저항', boss.resistances]], icons)}
      ${boss.affinityNote ? `<p class="zzz-boss-affinity-note">${escape(boss.affinityNote)}</p>` : ''}
      <dl class="zzz-boss-traits zzz-boss-intel">
        <div><dt>출현 콘텐츠</dt><dd>${contents}</dd></div>
        ${original ? `<div><dt>원형</dt><dd>${original}</dd></div>` : ''}
      </dl>
      ${boss.contentNote ? `<p class="zzz-boss-affinity-note">${escape(boss.contentNote)}</p>` : ''}
      ${story ? `<details class="zzz-boss-story"><summary>${escape(storyRule.content)} 상성 · ${escape(storyRule.fromVersion)}부터</summary>
        ${affinity([['약점', storyRule.weaknesses], ['저항', storyRule.resistances]], icons)}
        <p>${escape(storyRule.note)}</p>${sourceLinks(storyRule.sources, escape)}
      </details>` : ''}
      ${boss.tips?.length ? `<div class="zzz-boss-counter"><h3>대응</h3><ul class="zzz-boss-tips">${boss.tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul></div>` : ''}
      ${sourceDisclosure([
        ...(boss.sources || []),
        ...(boss.intelSource ? [{ label: '고정 전투 개체 데이터', url: boss.intelSource }] : []),
        ...(boss.baseEnemy?.source ? [{ label: '원형 전투 개체 데이터', url: boss.baseEnemy.source }] : []),
      ], escape)}`;
}

function encounterView({ rotation, encounter, available }, teamCard, teams, iconOptions, boss) {
  const { escape } = iconOptions;
  const period = periodLabel(rotation.start, rotation.end, escape);
  const hasBoss = encounter.bossId !== null;
  const mode = modeLabels[rotation.mode] || rotation.mode;
  const details = encounter.modifier || encounter.score || encounter.effects?.length || encounter.otherEnemies?.length;
  const actual = encounter.bossAffinity;
  const affinityChanged = actual && ['weaknesses', 'resistances'].some(key => {
    const current = actual[key];
    const fixed = boss?.[key];
    return current !== fixed && (!Array.isArray(current) || !Array.isArray(fixed)
      || current.length !== fixed.length || current.some(attribute => !fixed.includes(attribute)));
  });
  const actualAffinity = affinityChanged && affinity([
    ['회차 보스 약점', actual.weaknesses],
    ['회차 보스 저항', actual.resistances],
  ], iconOptions);
  const stageAffinity = affinity([
    ['지점 권장 속성', encounter.recommendedAttributes],
    ['지점 저항', encounter.resistances],
  ], iconOptions);
  return `<div class="zzz-encounter"${hasBoss ? ` id="${escape(encounter.id)}" tabindex="-1"` : ''}>
    ${hasBoss ? `<h3>${escape(mode)} · ${escape(encounter.label)}</h3>` : ''}
    <p class="zzz-encounter-period">${escape(rotation.version)} · ${escape(rotation.label)}${period ? ' · ' + period : ''}</p>
    ${actualAffinity || ''}${stageAffinity}
    ${details ? `<details class="zzz-encounter-effects">
      <summary>회차 조건·효과</summary>
      ${encounter.modifier ? `<p>${escape(encounter.modifier)}</p>` : ''}
      ${encounter.score ? `<p><strong>조작 점수</strong> ${escape(encounter.score)}</p>` : ''}
      ${encounter.effects?.length ? `<p><strong>${encounter.effectMode === 'choose-one' ? '택일 효과' : '자동 적용 효과'}</strong></p>
        <ul>${encounter.effects.map(effect => `<li><strong>${escape(effect.name)}</strong><p>${escape(effect.description)}</p>
          ${sourceDisclosure(effect.sources, escape)}</li>`).join('')}</ul>` : ''}
      ${encounter.otherEnemies?.length ? `<p><strong>${hasBoss ? '동반 적' : '출현 적'}</strong> ${encounter.otherEnemies.map(escape).join(' · ')}</p>` : ''}
    </details>` : ''}
    ${available.map(item => teamCard(item.teamSnapshot ?? teams.get(item.teamId), {
      reason: item.reason, sources: item.sources, evidence: item.evidence,
    })).join('')}
    ${sourceDisclosure([...(encounter.sources || []), ...(rotation.sources || [])], escape, '회차')}
  </div>`;
}

function bossPage({ recommendations, agents, prefix, escape, schedules = [], catalogAssets }) {
  const { teams, encounters, bosses, stages, positions } = bossRecommendations(recommendations);
  const icons = { catalogAssets, prefix, escape };
  const heading = title => `<div class="page-heading">
      <a class="back-link" data-zzz-catalog-return href="${prefix}games/zzz/index.html">← 젠레스 존 제로 자료실</a>
      <h1>${title}</h1>
    </div>`;
  const tabs = zzzCatalogTabs({ active: 'bosses', prefix });
  if (!bosses.length && !stages.length) {
    return `<div class="zzz-boss-page">
      ${heading(schedules.length ? '강습전·시유 방어전' : '보스별 추천')}
      ${tabs}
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
  const { teamCard } = teamViews({ agents, prefix, escape, catalogAssets });
  const byId = new Map(bosses.map(boss => [boss.id, boss]));
  const names = new Map();
  for (const boss of bosses) names.set(boss.name, (names.get(boss.name) || 0) + 1);
  const variantLabel = boss => boss.variant && boss.variant !== '기본' && boss.variant !== boss.name
    ? boss.variant : names.get(boss.name) > 1 ? '기본 개체' : '';
  const pendingFaces = new Set((catalogAssets?.pending || []).filter(asset => asset.kind === 'bosses').map(asset => asset.gameId));
  function face(boss, size) {
    const path = catalogAssetPath(catalogAssets, 'bosses', boss.id) || boss.image;
    if (path) return `<img src="${prefix}${escape(path)}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async">`;
    return pendingFaces.has(boss.gameId) ? '<span class="zzz-boss-face-pending">초상 미확보</span>' : '';
  }
  const codexTime = recommendations.bossCodex?.verifiedAt ?? recommendations.verifiedAt;

  return `<div class="zzz-boss-page">
    ${heading('보스 도감')}
    ${tabs}
    ${codexTime ? `<p class="zzz-boss-cutoff">확인 기준 ${dateLabel(codexTime, escape)} KST</p>` : ''}
    <nav class="zzz-boss-index" id="zzz-boss-list" aria-label="보스와 지점 선택">
      ${positions.length ? `<details class="zzz-stage-index"><summary>시유 방어전 지점별 보기</summary><ul>${positions.map(({ encounter }) =>
        `<li><a href="#${escape(encounter.id)}">${escape(encounter.label)}${encounter.recommendedAttributes?.length ? ` <span class="zzz-stage-attributes">${encounter.recommendedAttributes.map(escape).join(' · ')}</span>` : ''}</a></li>`
      ).join('')}</ul></details>` : ''}
      ${bosses.length ? `<label class="search-box character-search zzz-boss-search">
        <span class="sr-only">보스 이름·변형 또는 초성 검색</span><span aria-hidden="true">⌕</span>
        <input type="search" maxlength="80" placeholder="이름·변형 또는 초성 검색" data-zzz-boss-search>
      </label>
      <p class="result-count" role="status" data-zzz-boss-count>${bosses.length}종</p>
      <ul class="zzz-boss-grid">${bosses.map(boss => {
        const variant = variantLabel(boss);
        const search = [boss.name, ...(boss.aliases || []), variant].filter(Boolean);
        return `<li data-zzz-boss-card data-search="${escape(search.join('|'))}">
          <a class="zzz-boss-tile" href="#${escape(boss.id)}">${face(boss, 64)}<span class="zzz-boss-name">${escape(boss.name)}</span>${variant ? `<span class="zzz-boss-variant">${escape(variant)}</span>` : ''}</a>
        </li>`;
      }).join('')}</ul>
      <p class="empty-state" data-zzz-boss-empty hidden>이 조건에 맞는 보스가 없습니다.</p>` : ''}
    </nav>
    ${bosses.map(boss => `<section class="zzz-boss" id="${escape(boss.id)}" tabindex="-1" aria-labelledby="zzz-boss-${escape(boss.id)}">
      <div class="zzz-boss-title">
        ${face(boss, 72)}
        <div><h2 id="zzz-boss-${escape(boss.id)}">${escape(boss.name)}</h2>
          ${variantLabel(boss) ? `<p class="zzz-boss-variant">${escape(variantLabel(boss))}</p>` : ''}
        </div>
      </div>
      ${bossIntel(boss, byId.get(boss.variantOf), variantLabel, recommendations.bossCodex?.storyRule, icons)}
      ${(encounters.get(boss.id) || []).map(record => encounterView(record, teamCard, teams, icons, boss)).join('')}
      <a class="text-link zzz-boss-list-link" href="#zzz-boss-list">보스 목록으로 ↑</a>
    </section>`).join('')}
    ${stages.map(record => {
      const { rotation, encounter } = record;
      const id = escape(encounter.id);
      return `<section class="zzz-boss zzz-stage" id="${id}" tabindex="-1" aria-labelledby="zzz-stage-${id}">
        <div class="zzz-boss-title"><h2 id="zzz-stage-${id}">${escape(modeLabels[rotation.mode] || rotation.mode)} · ${escape(encounter.label)}</h2></div>
        ${encounterView(record, teamCard, teams, icons)}
        <a class="text-link zzz-boss-list-link" href="#zzz-boss-list">지점 목록으로 ↑</a>
      </section>`;
    }).join('')}
  </div>`;
}

module.exports = { agentRecommendationContent, bossPage, bossPath, hasBossRecommendations };
