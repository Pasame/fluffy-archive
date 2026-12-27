const { bangbooPath, bangbooEntries, recommendBangboo } = require('./zzz-bangboo.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');
const { lastPlayableMinute } = require('./zzz-boss-teams.cjs');

const modeKeys = { 'shiyu-defense': 'shiyu', 'deadly-assault': 'trial' };
const evidenceLabels = { clear: '실전 기록', guide: '전투 공략', interaction: '효과·스킬 대조' };
const time = date => Date.parse(date?.length === 10 ? date + 'T00:00:00+09:00' : date);
const local = date => date.replace('T', ' ').replace('+09:00', '').replace(/(\d{2}:\d{2}):00$/, '$1');
const sourceLinks = sources => (sources || []).filter(source => /^https:\/\//i.test(source?.url || ''))
  .map(({ url, label }) => ({ url, label }));

// Use only changed positions when same-name guides occur in the same room.
// Keep the stable team ID and full title for the selected card and links.
function roomChoiceLabels(teams, people) {
  const short = id => id === '1211' ? '리나' : people.get(id).name.replace(/[「」]/g, '');
  return teams.map(team => {
    const same = teams.filter(row => row.name === team.name && row.direct === team.direct);
    if (same.length < 2) return team;
    const changed = team.members.filter((id, i) => same.some(row => row.members[i] !== id));
    const choice = changed.length ? changed.map(short).join('·') : team.name + ' ' + (same.indexOf(team) + 1);
    return { ...team, choice };
  });
}

function buildRoomPlannerData({ recommendations, agents = [], prefix = '', encounterHref = () => '' }) {
  const people = new Map(agents.map(agent => [agent.id, agent]));
  const teams = new Map((recommendations?.teams || []).map(team => [team.id, team]));
  const bosses = new Map((recommendations?.bosses || []).map(boss => [boss.id, boss]));
  const usedPeople = new Set();

  function packTeam(team, rotation, details) {
    const members = team?.members?.map(member => member.agentId) || [];
    if (!team || !details.sources.length || (team.scope !== 'general' && team.rotationId !== rotation.id)
      || members.length !== 3 || new Set(members).size !== 3
      || members.some(id => !people.has(id) || people.get(id).releaseStatus === 'upcoming')) return null;
    members.forEach(id => usedPeople.add(id));
    const { representative, alternatives } = recommendBangboo(team.members, { agents, teamId: team.id });
    const rows = [representative, ...alternatives].filter(Boolean);
    const bangboos = rows.map(({ item, type, reason }, index) => {
      const query = new URLSearchParams({ party: members.join(','), boos: rows.map(row => row.item.id).join(',') });
      return { id: item.id, name: item.name, image: prefix + item.image,
        href: prefix + bangbooPath(item.id) + '?' + query, type, reason, alternative: index > 0 };
    });
    return { id: team.id, name: team.name, members, bangboos, ...details };
  }

  const rotations = (recommendations?.rotations || []).flatMap(rotation => {
    const mode = modeKeys[rotation.mode];
    const start = time(rotation.start), end = time(rotation.end);
    if (!mode || !(start < end)) return [];
    const frontier = mode === 'shiyu' ? Math.max(0, ...rotation.encounters.map(e => e.frontier || 0)) : 0;
    function packRoom(room, number, label, allowLinkedTeams) {
      const direct = new Map(), linked = new Map();
      for (const record of room?.recommendations || []) {
        const team = record.teamSnapshot ?? teams.get(record.teamId);
        const evidence = evidenceLabels[record.evidence];
        if (!evidence) continue;
        const primary = packTeam(team, rotation, { direct: true, evidence, reason: record.reason, sources: sourceLinks(record.sources) });
        if (!primary) continue;
        direct.set(primary.id, primary);
        // In Adversity, a Trial/general swap is not evidence of a run on this boss.
        if (!allowLinkedTeams) continue;
        // A room inherits a single step from an authored rotation snapshot. Do not
        // mix candidates across seats, follow another substitution, or add a generic team.
        const options = [...team.members.flatMap(member => member.alternatives || []), ...(team.variants || [])];
        for (const option of options) {
          if (linked.has(option.teamId)) continue;
          const alternative = packTeam(teams.get(option.teamId), rotation, { direct: false, evidence: '등록된 교체',
            reason: option.condition, from: primary.name, sources: sourceLinks(option.sources) });
          if (alternative) linked.set(alternative.id, alternative);
        }
      }
      const boss = bosses.get(room?.bossId);
      return { number, label, id: room?.id ?? '', bossId: room?.bossId ?? '',
        boss: boss?.name || '', href: room ? encounterHref(room.bossId, room.id) : '',
        affinity: room?.affinityVerified ? room.bossAffinity : null,
        fixed: { weaknesses: boss?.weaknesses, resistances: boss?.resistances },
        teams: roomChoiceLabels([...direct.values(), ...[...linked.values()].filter(team => !direct.has(team.id))], people) };
    }
    const rooms = [1, 2, 3].map(number => {
      const room = rotation.encounters.find(encounter => mode === 'shiyu'
        ? encounter.frontier === frontier && encounter.room === number
        : encounter.difficulty === '시련' && encounter.position === number);
      const label = mode === 'shiyu' ? `${frontier ? frontier + '지점 · ' : ''}${number}번 방` : `시련 ${number}`;
      return packRoom(room, number, label, true);
    });
    const adversity = mode === 'trial' && rotation.encounters.find(encounter =>
      encounter.difficulty === '절망' && encounter.position === 1);
    return [{ id: rotation.id, mode, start, end, label: `${rotation.version} · ${rotation.label}`,
      period: `${local(rotation.start)} ~ ${local(lastPlayableMinute(rotation.end))} KST`, rooms,
      ...(adversity && { despair: packRoom(adversity, 1, '절망 편성', false) }) }];
  });

  const bangboos = bangbooEntries.map(({ id, name, image }) => ({ id, name, image: prefix + image }));
  return { rotations, bangboos, prefix, people: Object.fromEntries([...usedPeople].map(id => {
    const { name, portrait, baseElement, element, specialty } = people.get(id);
    return [id, { name, element: baseElement || element, specialty, portrait: portrait ? prefix + portrait : '', href: prefix + agentProfilePath(id) }];
  })) };
}

function renderRoomPlanner(options) {
  const data = buildRoomPlannerData(options);
  const json = JSON.stringify(data).replace(/[<&>\u2028\u2029]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  return `<section class="zzz-room-planner" id="zzz-room-planner" aria-labelledby="zzz-room-planner-title" data-zzz-room-planner hidden>
    <header><h2 id="zzz-room-planner-title"><button type="button" class="zzz-room-planner__toggle" data-zzz-room-toggle aria-expanded="false" aria-controls="zzz-room-planner-body">세 방 함께 짜기</button></h2></header>
    <div class="zzz-room-planner__body" id="zzz-room-planner-body" data-zzz-room-body hidden>
      <p class="zzz-room-planner__hint">한 방을 고정하면 나머지 두 방의 편성을 다시 찾습니다.</p>
      <div class="zzz-room-planner__modes" role="group" aria-label="편성할 콘텐츠">
        <button type="button" data-zzz-room-mode="shiyu" aria-pressed="false" aria-controls="zzz-room-planner-round">시유 방어전</button>
        <button type="button" data-zzz-room-mode="trial" aria-pressed="false" aria-controls="zzz-room-planner-round">위험한 강습전</button>
      </div>
      <div class="zzz-preference">
        <label><input type="checkbox" data-prefer-owned> 보유 우선</label>
        <label><input type="checkbox" data-only-owned> 보유만</label>
        <a href="${options.prefix || ''}tools/zzz-parties/index.html">보유 캐릭터 선택 →</a>
        <small data-zzz-room-storage></small>
        <details><summary><span data-boo-count>내 방부</span></summary>
          <label><input type="checkbox" data-all-boos> 전체 방부</label>
          <div data-room-boos></div>
        </details>
        <details class="zzz-dealer-rooms" data-dealer-rooms>
          <summary>딜러로 이번 회차 방 찾기</summary>
          <select data-room-dealer aria-label="시유·강습·절망 출전 딜러"></select>
          <div data-dealer-matches aria-live="polite"></div>
        </details>
      </div>
      <div class="zzz-room-planner__round" id="zzz-room-planner-round">
        <p class="zzz-room-planner__period" data-zzz-room-period></p>
        <button type="button" data-zzz-room-current hidden>현재 회차로 돌아가기</button>
        <h3 class="zzz-room-planner__group-title" data-zzz-room-trial-title hidden>강습 · 시련 3팀</h3>
        <p id="zzz-room-planner-status" class="zzz-room-planner__status" data-zzz-room-status role="status" aria-atomic="true"></p>
        <div class="zzz-room-planner__rooms" id="zzz-room-planner-rooms" data-zzz-room-rooms></div>
        <div data-zzz-room-materials hidden></div>
        <section class="zzz-room-planner__despair" aria-labelledby="zzz-room-planner-despair-title" data-zzz-room-despair hidden>
          <h3 class="zzz-room-planner__group-title" id="zzz-room-planner-despair-title">강습 · 절망</h3>
          <p class="zzz-room-planner__hint">시련 9★ 달성 시 개방 · 시련의 에이전트·방부 재사용 가능</p>
          <div data-zzz-room-despair-content></div>
          <div data-zzz-despair-materials hidden></div>
        </section>
        <details class="article-sources" data-zzz-room-sources hidden><summary>선택 편성 출처</summary><ul></ul></details>
      </div>
    </div>
    <script type="application/json" data-zzz-room-data>${json}</script>
  </section>`;
}

module.exports = { buildRoomPlannerData, renderRoomPlanner };
