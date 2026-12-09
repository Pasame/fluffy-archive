(() => {
  // Shared by static lineup cards and contextual details, including file:// browsing.
  function bangbooEngine(bangbooEntries, defaultAgents) {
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

    function compactCondition({ condition }, star = 1) {
      const { kind, value, values, min, grade3Min } = condition;
      const required = star >= 3 ? grade3Min ?? min : min;
      const name = kind === 'agent' ? values.map(id => defaultRoster.get(id)?.name ?? id).join('·')
        : values?.join('·') ?? value;
      return `${name} ${required}명`;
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
      if (!entry || !squad) return false;
      const { matching, required } = assess(entry, squad, star);
      return matching >= required;
    };

    const evidenceSources = {
      sunbringer: ['태양을 가져온 자 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/sunbringer-teams'],
      remielle: ['레미엘 한국어 편성 가이드', 'https://gaming.io.kr/zenless-zone-zero-remielle-dan-guide/'],
      wind: ['벨리나 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/velina-teams'],
      phoenix: ['피닉스 방부 실전 분석', 'https://141store.com/blogs/articles/zzz-recommended-bangboo'],
      promeia: ['프로미아 편성 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/promeia-teams'],
      ether: ['공명부 조합·운용 사례', 'https://pity.gg/zenless-zone-zero/bangboos/resonaboo'],
      trigger: ['트리거·0호·엔비 방부 실전 가이드', 'https://www.icy-veins.com/zenless-zone-zero/trigger-teams'],
      claret: ['클라렛 편성별 방부 사용 사례', 'https://www.prydwen.gg/zenless/characters/claret'],
    };

    // Unupgraded kits with explicit Aftershock DMG. Seed counts toward Defense Force,
    // but his follow-up becomes Aftershock only with Mindscape 2.
    const nativeAftershock = new Set(['1301', '1351', '1361', '1381', '1391', '1661']);
    const usesEnergy = agent => !['명파', '단조'].includes(agent.specialty);
    const energyBoo = new Set(['53012', '54004', '54018', '54022', '54023']);
    const energyRequired = new Set(['53012', '54004', '54022']);
    const shortName = agent => agent.shortName || agent.name;
    const starFor = (stars, id) => Number.isInteger(stars[id]) && stars[id] >= 1 && stars[id] <= 5 ? stars[id] : 1;

    function assess(item, squad, star = 1) {
      const { condition } = item;
      const required = star >= 3 ? condition.grade3Min ?? condition.min : condition.min;
      const matching = squad.filter(agent => matchesAgent(condition, agent)).length;
      const recipients = energyBoo.has(item.id) ? squad.filter(usesEnergy).map(shortName) : null;
      const hasAftershock = squad.some(agent => nativeAftershock.has(agent.id));
      const energyHint = recipients?.length === 1 ? '에너지 회복 · ' + recipients[0] + '만'
        : recipients?.length === 0 ? '에너지 회복 대상 없음' : '';
      return { required, matching, recipients, hasAftershock, energyHint,
        relevant: matching >= required && (!energyRequired.has(item.id) || recipients.length > 0)
          && (item.id !== '54019' || hasAftershock) };
    }

    const resourceCaveat = squad => squad.some(agent => !usesEnergy(agent))
      ? `${squad.some(agent => agent.specialty === '명파') ? '명파의 아드레날린' : ''}${squad.some(agent => agent.specialty === '명파') && squad.some(agent => agent.specialty === '단조') ? '이나 ' : ''}${squad.some(agent => agent.specialty === '단조') ? '단조의 예리' : ''}에는 적용되지 않습니다.` : '';
    const appendCaveat = (reason, caveat) => caveat ? `${reason} ${caveat}` : reason;

    function fallbackBangboo(squad, stars) {
      const options = [];
      const add = (id, use, reason) => {
        const item = byId.get(id);
        const star = starFor(stars, id);
        const effect = assess(item, squad, star);
        if (!effect.relevant) return;
        options.push({ item, reason, use, star, effect, type: 'fallback', evidence: '게임 스킬 기반 활용' });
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
        if (!item) return;
        const effect = assess(item, squad, star);
        if (!effect.relevant) return;
        const row = { item, reason, priority, star, effect, type: 'tailored', evidence: sourceKey ? '실전 가이드' : tier === 'guide' ? '공식 효과 기반 활용' : '편성 조건과 스킬 확인', source: evidenceSources[sourceKey] };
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
      const claretElectric = has('1611') && countElement('전기') >= 2;
      if (has('1611') && has('1211') && squad.filter(usesEnergy).length >= 2) {
        input('54022', 101, appendCaveat('로스캘리퍼 조건으로 에이전트 콤보를 이을 때 에너지 순환을 돕습니다.', resourceCaveat(squad)), 'claret');
      }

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
      input('54019', 94, '방위군 인원 조건을 충족하고, 에이전트의 여진 명중으로 「머큐리」의 다음 액티브 피해를 높입니다.', anbyTriggerGuide);
      if (anbyElectric) {
        input('54008', 83, '전기 에이전트 두 명으로 방부 콤보의 전기 이상 축적이 늘어납니다. 감전이 필요할 때 맞고, 여진 자체를 강화하지는 않습니다.', anbyTriggerGuide, 'guide');
      }
      if (claretElectric) {
        input('54008', 88, '전기 에이전트 두 명으로 플러그부 자신의 콤보 스킬이 쌓는 전기 이상 축적만 늘어납니다. 감전 축적이 필요한 전투의 대안이며, 클라렛의 전기 피해·절상·예리를 직접 강화하지 않습니다.', 'claret');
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
      const plugboo = candidates.get('54008');
      const featuredAlternative = plugboo && representative !== plugboo &&
        ((representative?.item.id === '54019' && anbyElectric) || claretElectric) ? plugboo : undefined;
      const alternatives = (featuredAlternative ? [featuredAlternative, ...selected.slice(1).filter(row => row !== featuredAlternative)] : selected.slice(1)).slice(0, 2);
      return { representative, alternatives, featuredAlternative,
        ...(!representative && { reason: '이 세 명에 맞춘 추천과 그로기·실드·에너지 등 목적이 확인되는 대체 방부가 없습니다. 기본 공격만으로는 추천하지 않습니다.' }),
        ...(teamId && { teamId }) };
    }
    return { asTeam, gameMatch, conditionText, compactCondition, matchesAgent, recommendBangboo, assess };
  }

  function teamChipModel(engine, members, { agents, teamId, stars } = {}) {
    const { representative, alternatives, featuredAlternative } = engine.recommendBangboo(members, { agents, teamId, stars });
    if (!representative) return null;
    const party = engine.asTeam(members, agents);
    const rows = [representative, ...alternatives];
    const query = new URLSearchParams({ party: party.map(agent => agent.id).join(','), boos: rows.map(row => row.item.id).join(',') });
    const upgrades = rows.filter(row => row.star > 1).map(row => `${row.item.id}.${row.star}`);
    if (upgrades.length) query.set('bstar', upgrades.join(','));
    const groupName = representative.type === 'fallback' ? '범용 방부' : '추천 방부';
    return { groupName, chips: (featuredAlternative ? [representative, featuredAlternative] : [representative])
      .map(({ item, use, star, type, effect }, index) => {
        const choice = featuredAlternative ? (index ? '대체 · ' : '대표 · ') : '';
        return { item, type, query: query.toString(), hint: engine.compactCondition(item, star),
          accessible: `${item.name} ${groupName} 상세 · ${choice}${effect.energyHint || use || item.role} · ${engine.conditionText(item, star)}${item.id === '54019' ? '과 여진 명중' : ''}${star > 1 ? ` · ${star}★ 기준` : ''}` };
      }) };
  }

  function resolveParty(data, params) {
    const party = (params.get('party') || '').split(',');
    if (party.length !== 3 || new Set(party).size !== 3 || !party.every(id => /^\d{4}$/.test(id) && Object.hasOwn(data.agents, id))) return null;
    const candidate = data.buddies[data.id];
    if (!candidate) return null;
    const stars = Object.fromEntries((params.get('bstar') || '').split(',').slice(0, 8)
      .filter(value => /^\d{5}\.[2-5]$/.test(value)).map(value => value.split('.'))
      .filter(([id]) => Object.hasOwn(data.buddies, id)).map(([id, n]) => [id, Number(n)]));
    const engine = bangbooEngine(Object.values(data.buddies), Object.values(data.agents));
    const squad = engine.asTeam(party);
    if (!squad) return null;
    const { representative, alternatives: others } = engine.recommendBangboo(party, { stars });
    // The link carries the trio and investment, not an authority to add an
    // arbitrary Bangboo to the recommendations.
    const recommendations = [representative, ...others].filter(Boolean);
    const current = recommendations.find(row => row.item.id === data.id);
    const star = stars[data.id] || 1;
    const asAlternative = row => ({
      id: row.item.id, candidate: row.item, ...row.effect, star: row.star, reason: row.reason, type: row.type, source: row.source,
      condition: engine.conditionText(row.item, row.star),
    });
    const selected = { id: data.id, star, candidate, ...engine.assess(candidate, squad, star),
      condition: engine.conditionText(candidate, star), reason: current?.reason, type: current?.type, source: current?.source };
    const alternatives = recommendations.filter(row => row !== current).map(asAlternative);
    const forward = new URLSearchParams();
    forward.set('party', party.join(','));
    if (recommendations.length) forward.set('boos', recommendations.map(row => row.item.id).join(','));
    const activeStars = Object.entries(stars).map(([id, grade]) => `${id}.${grade}`);
    if (activeStars.length) forward.set('bstar', activeStars.join(','));
    const upgradedAlternatives = [...Object.values(data.buddies)].flatMap(item => {
      if (item.id === data.id || !item.condition.grade3Min || engine.gameMatch(item.id, party, { star: stars[item.id] || 1 })
          || !engine.gameMatch(item.id, party, { star: 3 })) return [];
      const upgraded = engine.recommendBangboo(party, { stars: { ...stars, [item.id]: 3 } });
      const pick = [upgraded.representative, ...upgraded.alternatives].find(row => row?.item.id === item.id);
      if (!pick) return [];
      const link = new URLSearchParams(forward);
      link.set('bstar', [...activeStars.filter(value => !value.startsWith(item.id + '.')), `${item.id}.3`].join(','));
      return [{ ...asAlternative(pick), query: link.toString() }];
    });
    return { names: squad.map(agent => agent.name), selected, alternatives, upgradedAlternatives, query: forward.toString() };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { bangbooEngine, teamChipModel, resolveParty };
    return;
  }
  const make = (tag, className, value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value) element.textContent = value;
    return element;
  };
  function appendCondition(target, item, text, prefix) {
    if (item.factionIcon) {
      const emblem = make('img', 'zzz-bangboo-faction-icon');
      emblem.src = prefix + item.factionIcon;
      emblem.alt = '';
      emblem.width = emblem.height = 14;
      target.append(emblem);
    }
    target.append(text);
  }
  function renderTeamChips(target, members, { agents, buddies, prefix }) {
    const model = teamChipModel(bangbooEngine(Object.values(buddies), Object.values(agents)), members);
    target.replaceChildren();
    if (!model) return;
    const group = make('div', 'zzz-team-bangboo-chips');
    group.dataset.zzzBangbooTeam = '';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', model.groupName);
    for (const { item, type, query, hint, accessible } of model.chips) {
      const anchor = make('a', 'zzz-bangboo-name zzz-team-bangboo-chip');
      anchor.href = `${prefix}games/zzz/bangboo/${item.id}/index.html?${query}`;
      anchor.dataset.zzzBangbooId = item.id;
      anchor.dataset.zzzBangbooKind = type;
      anchor.setAttribute('aria-label', accessible);
      const image = make('img');
      image.src = prefix + item.image;
      image.alt = '';
      image.width = image.height = 32;
      const copy = make('span', 'zzz-team-bangboo-copy');
      const caption = make('small', '', '발동 조건 · ');
      const condition = make('span', 'zzz-bangboo-inline-condition');
      appendCondition(condition, item, hint, prefix);
      caption.append(condition);
      copy.append(make('strong', '', item.name), caption);
      anchor.append(image, copy);
      group.append(anchor);
    }
    target.append(group);
  }
  window.zzzBangboo = { renderTeamChips };
  const catalog = document.querySelector('[data-zzz-bangboo-catalog]');
  const key = 'zzz:bangboo:catalog-return';
  if (!catalog) {
    const detail = document.querySelector('.zzz-bangboo-detail');
    const source = detail?.querySelector('[data-zzz-bangboo-context]');
    if (!source) return;
    const data = JSON.parse(source.textContent);
    const context = resolveParty(data, new URL(location.href).searchParams);
    if (!context) return;
    const status = detail.querySelector('[data-zzz-bangboo-party-status]');
    status.hidden = false;
    status.textContent = `${context.names.join(' · ')} — 편성 조건 ${context.selected.matching >= context.selected.required ? '충족' : '미충족'} (${context.selected.matching}/${context.selected.required}명 · ${context.selected.star}★)`;
    if (context.selected.id === '54019' && context.selected.matching >= context.selected.required && !context.selected.hasAftershock) {
      status.textContent += ' · 기본 스킬에 여진 없음';
    }
    if (context.selected.energyHint) status.textContent += ' · ' + context.selected.energyHint;
    const use = detail.querySelector('[data-zzz-bangboo-party-use]');
    use.hidden = false;
    use.textContent = context.selected.reason
      ? `${context.selected.type === 'fallback' ? '범용 활용' : '이 편성의 추천'} · ${context.selected.reason}`
      : '이 편성의 추천에는 포함되지 않습니다.';
    if (context.selected.source) {
      const source = make('a', 'text-link zzz-bangboo-evidence', context.selected.source[0]);
      source.href = context.selected.source[1];
      use.append(' ', source);
    }
    const explainer = detail.querySelector('[data-zzz-bangboo-alt-explainer]');
    explainer.closest('details').querySelector('summary').textContent = '다른 방부 비교';
    explainer.textContent = context.alternatives.length || context.upgradedAlternatives.length
      ? '같은 세 명이 쓰는 방부를 비교합니다. 3★가 필요한 후보는 따로 표시합니다.'
      : '현재 편성에 맞는 대체 후보가 없습니다.';
    const list = detail.querySelector('[data-zzz-bangboo-alternatives]');
    list.classList.add('zzz-bangboo-compare-grid');
    list.replaceChildren(...[...context.alternatives, ...context.upgradedAlternatives].map(row => {
      const wrapper = make('li');
      const link = make('a', 'zzz-bangboo-tile zzz-bangboo-tile-compact');
      link.href = `${data.prefix}games/zzz/bangboo/${row.id}/index.html?${row.query || context.query}`;
      link.dataset.zzzBangbooId = row.id;
      const portrait = make('img');
      portrait.src = data.prefix + row.candidate.image;
      portrait.alt = '';
      portrait.width = 48;
      portrait.height = 48;
      portrait.loading = 'lazy';
      portrait.decoding = 'async';
      const copy = make('div');
      const meta = make('span', 'zzz-bangboo-meta');
      const grade = make('img');
      grade.src = data.prefix + data.ranks[row.candidate.rank];
      grade.width = grade.height = 18;
      grade.alt = row.candidate.rank + '급';
      meta.append(grade, make('span', '', row.candidate.role));
      copy.append(make('h3', '', row.candidate.name), meta);
      if (row.query) copy.append(make('strong', 'zzz-bangboo-effect-hint', '3★부터 조건 충족'));
      const condition = make('small', 'zzz-bangboo-effect-hint');
      condition.classList.add('zzz-bangboo-inline-condition');
      appendCondition(condition, row.candidate, `${row.condition} · 현재 ${row.matching}명`, data.prefix);
      copy.append(condition);
      if (row.candidate.condition.grade3Min) {
        const { min, grade3Min } = row.candidate.condition;
        copy.append(make('small', 'zzz-bangboo-effect-hint', `필요 인원 · 1–2★ ${min}명 / 3–5★ ${grade3Min}명`));
      }
      if (row.energyHint) copy.append(make('small', 'zzz-bangboo-effect-hint', row.energyHint));
      if (row.reason) copy.append(make('small', 'zzz-bangboo-comparison-reason', row.reason));
      link.append(portrait, copy);
      wrapper.append(link);
      return wrapper;
    }));
    return;
  }
  const form = catalog.querySelector('[data-zzz-bangboo-filters]');
  const search = form.elements.namedItem('bangboo');
  const rank = form.elements.namedItem('bangbooRank');
  const empty = catalog.querySelector('[data-zzz-bangboo-empty]');
  const status = form.querySelector('[data-zzz-bangboo-status]');
  const groups = [...catalog.querySelectorAll('[data-zzz-bangboo-group]')].map(group => ({ group,
    count: group.querySelector('[data-zzz-bangboo-count]'), items: [...group.querySelectorAll('[data-zzz-bangboo-search]')] }));
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[\s·「」'’.-]+/gu, '');
  const initials = value => value.replace(/[가-힣]/g, char =>
    String.fromCharCode(0x1100 + Math.floor((char.charCodeAt(0) - 0xac00) / 588)));
  const termsByRow = new Map(groups.flatMap(({ items }) => items.map(row => {
    const words = row.dataset.zzzBangbooSearch.split('|').map(normalize);
    return [row, { words, initials: words.map(initials) }];
  })));
  function updateUrl() {
    try {
      const url = new URL(location.href);
      for (const field of [search, rank]) {
        if (field.value.trim()) url.searchParams.set(field.name, field.value.trim());
        else url.searchParams.delete(field.name);
      }
      if (url.href !== location.href) history.replaceState(history.state, '', url.href);
    } catch { /* Filtering still works on file URLs. */ }
  }
  function filter() {
    const queries = search.value.trim().split(/\s+/u).map(normalize);
    let total = 0;
    for (const { group, count, items } of groups) {
      let visible = 0;
      for (const row of items) {
        const terms = termsByRow.get(row);
        row.hidden = Boolean(rank.value && rank.value !== group.dataset.zzzBangbooGroup) || !queries.every(query =>
          terms.words.some(word => word.includes(query)) || (/[\u1100-\u1112]/u.test(query) && terms.initials.some(word => word.includes(query))));
        if (!row.hidden) ++visible;
      }
      count.textContent = `${visible}종`;
      group.hidden = !visible;
      total += visible;
    }
    status.textContent = `${total}종의 방부`;
    empty.hidden = !!total;
  }
  function fromUrl() {
    const params = new URL(location.href).searchParams;
    search.value = params.get(search.name) || '';
    rank.value = ['S', 'A'].includes(params.get(rank.name)) ? params.get(rank.name) : '';
    filter();
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      const id = saved?.url === location.href && /^\d{5}$/.test(saved.id) && saved.id;
      const link = id && catalog.querySelector(`[data-zzz-bangboo-id="${id}"]`);
      if (link && !link.closest('li').hidden) link.focus({ preventScroll: true });
    } catch { /* Restoring focus is optional. */ }
  }
  form.hidden = false;
  fromUrl();
  form.addEventListener('input', () => { filter(); updateUrl(); });
  form.addEventListener('submit', event => { event.preventDefault(); filter(); updateUrl(); });
  catalog.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-zzz-bangboo-id]');
    if (!link) return;
    try { sessionStorage.setItem(key, JSON.stringify({ id: link.dataset.zzzBangbooId, url: location.href })); } catch { /* Not required to navigate. */ }
  });
  window.addEventListener('popstate', fromUrl);
})();
