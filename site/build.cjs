const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const gameImages = require('./game-images.json');
const { partyFinderTools } = require('./my-parties.cjs');
const { guideLineups } = require('./zzz-formation-catalog.cjs');
const { materialsPage, materialBackupRules } = require('./materials.cjs');
const { limitedDrawsPage, drawBackupRules } = require('./limited-draws.cjs');
const limitedDraws = require('./silver-palace.json');
const drawRules = require('./draw-rules.json');
const { profileNavigation } = require('./character-guide.cjs');
const { guideLinks, gearDictionary, searchDirectory, searchEvents } = require('./search-directory.cjs');
const { hsrAliases } = require('./character-aliases.cjs');
const { withPreviews, previewScript } = require('./preview-images.cjs');
const hsrSkillBook = require('./skill-guides/hsr.json');
const zzzSkillBook = require('./skill-guides/zzz.json');
const zzzPotential = require('./zzz-potential.json');
const { createVisuals } = require('./visual.cjs');
const { searchParties } = require('./party-browser.cjs');
const { agentCatalog, agentTeams, catalogAgents } = require('./zzz-agents.cjs');
const zzzRoster = require('./zzz-agents.json');
const { loadRecommendations } = require('./zzz-recommendation-data.cjs');
const { agentRecommendationContent } = require('./zzz-recommendation-views.cjs');
const { bossAtlasPage, bossAtlasPath, bossDetailPage, bossDetailPath, listedBosses } = require('./zzz-boss-atlas.cjs');
const { bangbooEntries, bangbooSearchTerms, bangbooCatalogPath, bangbooPath, renderBangbooCatalog, renderBangbooDetail } = require('./zzz-bangboo.cjs');
const { loadAgentProfiles, agentProfilePage, agentProfilePath } = require('./zzz-agent-profile.cjs');
const { loadCatalogAssets, catalogAssetPath } = require('./zzz-catalog-icons.cjs');
const { loadRegisteredCatalogs } = require('./registered-catalog.cjs');
const { calendarSection, calendarPayload } = require('./calendar.cjs');
const { backupPanel } = require('./archive-backup.cjs');
const { guideTargets } = require('./stat-library.cjs');
const { endgameEntry, endgamePage } = require('./endgame.cjs');
const { equipmentPage, equipmentIndex } = require('./equipment.cjs');
const { registeredEquipmentIndex, registeredEquipmentTools } = require('./registered-equipment.cjs');
const { zzzEquipmentPage, zzzEquipmentIndex } = require('./zzz-equipment.cjs');
const { teamPlannerPage } = require('./team-planner.cjs');
const { directoryModel, directoryContent, gamePicker, toolLabel } = require('./tool-directory.cjs');

const games = [
  {
    id: 'hsr',
    name: '붕괴: 스타레일',
    englishName: 'Honkai: Star Rail',
    short: 'HSR', compact: '붕스',
    subtitle: '별을 잇는 여행',
    color: 'violet',
    official: 'https://hsr.hoyoverse.com/ko-kr/',
  },
  {
    id: 'zzz',
    name: '젠레스 존 제로',
    englishName: 'Zenless Zone Zero',
    short: 'ZZZ', compact: '젠존제',
    subtitle: '뉴에리두의 일상',
    color: 'orange',
    official: 'https://zenless.hoyoverse.com/ko-kr/main',
  },
  {
    id: 'genshin',
    name: '원신',
    englishName: 'Genshin Impact',
    short: 'GENSHIN',
    subtitle: '티바트의 모험',
    color: 'blue',
    official: 'https://genshin.hoyoverse.com/kr/home',
  },
  {
    id: 'nte',
    name: '이환',
    englishName: 'Neverness to Everness',
    short: 'NTE',
    subtitle: '도시에서 만나는 이상',
    color: 'pink',
    official: 'https://nte.perfectworld.com/kr/',
  },
  {
    id: 'wuwa',
    name: '명조',
    englishName: 'Wuthering Waves',
    short: 'WUWA',
    subtitle: '파도를 넘어서는 여정',
    color: 'green',
    official: 'https://wutheringwaves.kurogames.com/kr/main',
  },
  {
    id: 'silverpalace',
    name: '실버 팰리스',
    englishName: 'Silver Palace',
    compact: '실팰', catalogLabel: '캐릭터 도감',
    subtitle: '실버니아의 탐정 수첩',
    color: 'silver',
    official: 'https://silverpalace.elementagames.com/ko-kr/',
  },
].map(game => ({ ...game, image: gameImages[game.id].local,
  searchNames: [game.name, game.englishName, game.short, game.compact].filter(Boolean) }));
const SITE_ORIGIN = 'https://pasame.github.io/fluffy-archive/';
const kinds = {
  character: '캐릭터 육성',
  party: '파티',
  guide: '입문 가이드',
  tool: '도구',
  boss: '보스',
  bangboo: '방부',
  endgame: '엔드 콘텐츠',
};
const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

function buildArchive(root, art) {
  const calendar = JSON.parse(fs.readFileSync(path.join(root, 'site/calendar.json'), 'utf8'));
  const assetHashes = new Map();
  const assetVersion = file => {
    if (!assetHashes.has(file)) {
      const bytes = fs.readFileSync(path.join(root, 'site', file));
      assetHashes.set(file, createHash('sha256').update(bytes).digest('hex').slice(0, 12));
    }
    return assetHashes.get(file);
  };
  const calendarVersion = assetVersion('calendar.js');
  const styleVersion = assetVersion('styles.css');
  const scriptVersion = assetVersion('app.js');
  const docs = JSON.parse(fs.readFileSync(path.join(root, 'site/content.json'), 'utf8'));
  const recommendations = loadRecommendations({ root, docs, roster: zzzRoster });
  const zzzAssets = loadCatalogAssets(root);
  const agentProfiles = loadAgentProfiles({ root, docs, roster: zzzRoster, catalogAssets: zzzAssets });
  const zzzSchedules = calendar.events.filter(event => event.game === 'zzz' && event.type === 'endgame');
  const zzzPartyStyles = ['zzz-agents.css', 'zzz-recommendations.css', 'zzz-lineup-choices.css'];
  const styleLinks = (prefix, files) => files.map(file =>
    `<link rel="stylesheet" href="${prefix}site/${file}?v=${assetVersion(file)}">`).join('\n    ');
  // Record the departure even if a visitor leaves before external scripts arrive.
  const catalogNavigationScript = fs.readFileSync(path.join(root, 'site/catalog-navigation.js'), 'utf8').trimEnd();
  const searchKinds = { ...kinds, character: '캐릭터' };
  const searchScript = 'search-directory.generated.js';
  const previewsScript = 'preview-images.generated.js';
  write('site/' + previewsScript, previewScript());
  const zzzProfileVersion = assetVersion('zzz-agent-profile.js');
  const zzzSquadDataScript = 'zzz-squad-data.generated.js';
  const zzzSquadData = JSON.parse(fs.readFileSync(path.join(root, 'site/zzz-additional-abilities.json'), 'utf8'));
  write('site/' + zzzSquadDataScript, '// Generated from zzz-additional-abilities.json by build.js.\nwindow.zzzSquadAbilityData = ' + JSON.stringify(zzzSquadData) + ';\n');
  const fieldScript = (prefix, name) => `\n<script src="${prefix}site/${name}?v=${assetVersion(name)}" defer></script>`;
  const catalogs = loadRegisteredCatalogs(root, games);
  const schedules = calendarPayload(calendar, recommendations, catalogs);
  const bossModes = new Map(recommendations.rotations.map(({ id, mode }) =>
    [id, ({ 'shiyu-defense':'shiyu', 'deadly-assault':'assault' })[mode]]));
  const currentEvents = searchEvents(schedules, calendar.checkedAt);
  const pickupsByGuide = new Map();
  for (const event of schedules) {
    if (event.type !== 'gacha' || event.cancelled || event.startEstimated || event.endEstimated) continue;
    for (const pickup of event.pickups || []) {
      if (pickup.kind !== 'character' || !pickup.guideHref) continue;
      const entry = currentEvents.find(row => row.id === event.id);
      if (!entry) continue;
      const rows = pickupsByGuide.get(pickup.guideHref) || [];
      if (!rows.includes(entry)) rows.push(entry);
      pickupsByGuide.set(pickup.guideHref, rows);
    }
  }
  const profiles = JSON.parse(fs.readFileSync(path.join(root, 'site/profiles.json'), 'utf8'));
  const hsrRoster = JSON.parse(fs.readFileSync(path.join(root, 'site/hsr-roster.json'), 'utf8'));
  const assets = JSON.parse(fs.readFileSync(path.join(root, 'site/assets-manifest.json'), 'utf8'));
  const partyGroups = JSON.parse(fs.readFileSync(path.join(root, 'site/party-groups.json'), 'utf8'));
  const previewCones = require('./hsr-upcoming-assets.json').cones;
  const visual = createVisuals({ profiles, assets, docs, escape, partyGroups, skillBook: hsrSkillBook });
  const ids = new Set();
  const partyKeys = new Set();
  for (const doc of docs) {
    if (!/^[a-z0-9-]+$/.test(doc.id) || ids.has(doc.id)) {
      throw new Error(`문서 ID를 확인해 주세요: ${doc.id}`);
    }
    ids.add(doc.id);
    if (doc.party) {
      const key = `${doc.game}:${doc.party.category}:${[...(doc.party.coreMemberIds || [])].sort().join(',')}`;
      if (partyKeys.has(key)) throw new Error(`Duplicate party core: ${doc.id}`);
      partyKeys.add(key);
    }

    if (
      !games.some(game => game.id === doc.game) ||
      !kinds[doc.kind] ||
      !doc.title ||
      !doc.summary ||
      (!doc.sections?.length && !doc.party?.steps?.length) ||
      !doc.sources?.length
    ) {
      throw new Error(`문서 필수 항목 누락: ${doc.id}`);
    }

    for (const source of doc.sources) {
      if (!/^https:\/\//.test(source.url)) {
        throw new Error(`출처 주소 오류: ${doc.id}`);
      }
    }
  }

  const aliases = new Set();
  for (const doc of docs) {
    for (const alias of doc.aliases || []) {
      if (!/^[a-z0-9-]+$/.test(alias) || ids.has(alias) || aliases.has(alias)) {
        throw new Error(`Invalid guide alias: ${alias}`);
      }
      aliases.add(alias);
    }
  }

  const groupedParties = new Map();
  const groupDocs = partyGroups.map(group => {
    if (!/^[a-z0-9-]+$/.test(group.id) || ids.has(group.id) || aliases.has(group.id) || !group.variants?.length) {
      throw new Error(`Invalid party group: ${group.id}`);
    }
    ids.add(group.id);
    const variants = group.variants.map(id => {
      const doc = docs.find(item => item.id === id);
      if (!doc?.party || doc.party.category !== group.category || groupedParties.has(id)) {
        throw new Error(`Invalid party variant: ${id}`);
      }
      groupedParties.set(id, group);
      return doc;
    });
    return {
      id: group.id, game: 'hsr', kind: 'party', title: group.title,
      summary: '메인 딜러를 선택하면 운영과 대체 후보가 함께 바뀝니다.',
      tags: variants.flatMap(doc => [doc.party.lead, ...(doc.tags || [])]),
      party: { category: group.category, lead: group.title },
      partyGroup: group,
    };
  });

  const lineups = guideLineups(zzzRoster.agents, recommendations);
  const archiveTools = [
    {
      id: 'aha', title: '아하 속도 계산기', hubHint: '전투 속도와 아하 타임 순서',
      summary: '파티의 전투 속도와 아하 타임 행동 순서를 계산합니다.',
      tags: ['아하', '속도', 'SPD', '행동 순서', '계산기'],
      images: [assets.characters['1511'].path],
    },
    {
      id: 'hsr-equipment', title: '장비 역검색', hubHint: '광추·유물·장신구',
      summary: '광추나 유물을 고르면 추천 캐릭터와 육성 세팅을 볼 수 있습니다.',
      tags: ['광추', '유물', '장신구', '세트', '장비 검색', '장비 역검색'],
      images: [assets.relicSets['308'].pieces.sphere], module: 'equipment', render: equipmentPage,
    },
    ...(agentProfiles.size && zzzAssets.engines ? [{
      id: 'zzz-equipment', game: 'zzz', title: '젠레스 장비 역검색', hubHint: 'W-엔진·디스크',
      summary: 'W-엔진과 디스크를 쓰는 에이전트와 추천 세팅을 찾습니다.',
      tags: ['W-엔진', '엔진', '디스크', '세트', '장비 역검색'],
      images: [catalogAssetPath(zzzAssets, 'engines', '13004') || zzzRoster.agents[0].portrait],
      module: 'equipment', render: options => zzzEquipmentPage({ ...options, roster: zzzRoster, agentProfiles, catalogAssets: zzzAssets }),
    }] : []),
    {
      id: 'hsr-teams', title: '엔드게임 파티 편성', hubHint: '중복 없이 2·3파티 구성',
      summary: '2·3파티를 직접 짜거나 추천 편성에서 시작하세요.',
      tags: ['엔드게임', '두 파티', '세 파티', '2파티', '3파티', '자유 편성', '전반', '후반', '중복', '대체'],
      images: [assets.characters['1204'].path, assets.characters['1213'].path], module: 'team-planner', render: teamPlannerPage,
    },
    ...registeredEquipmentTools(games, catalogs),
    ...partyFinderTools({ games, catalogs, profiles, assets, hsrRoster, docs, partyGroups, zzzRoster, lineups }),
    {
      id: 'materials', game: 'all', title: '육성 재료', hubHint: '여러 캐릭터의 돌파 재료 합산',
      summary: '여러 목표의 공통 재료를 모아 보유량과 부족량을 확인합니다.',
      tags: ['파밍', '재료', '돌파', '승급', '특성', '비경', '요일', '무기', '소재', '육성 계산기',
        ...games.flatMap(item => item.searchNames)],
      images: ['site/assets/calendar/audit-hz/hsr-travelers-guide.png'], module: 'materials', render: materialsPage,
    },
    {
      id: 'gacha', game: 'all', title: '통합 가챠 계산기', hubHint: '픽업 확정까지 필요한 뽑기',
      summary: '보유 재화와 티켓, 스택으로 픽업 확정까지 필요한 뽑기와 중복 환급을 계산합니다.',
      tags: ['뽑기', '워프', '기원', '튜닝', '천장', '반천', '확천', '픽뚫', '개막', '페이백', '판별 탄환', '추리 탄환',
        ...games.flatMap(item => item.searchNames)],
      images: [limitedDraws.image], module: 'limited-draws', render: limitedDrawsPage,
    },
  ].map(tool => ({ game: 'hsr', ...tool, kind: 'tool', href: `tools/${tool.id}/index.html` }));
  const roomTool = { id: 'zzz-rooms', game: 'zzz', kind: 'tool', href: bossAtlasPath + '#zzz-room-planner',
    title: '시유·강습 3파티 편성', summary: '세 방의 에이전트와 방부를 중복 없이 배정합니다.',
    hubHint: '시유 방어전·위험한 강습전', tags: ['젠존제', '위험한 강습전', '시유 방어전', '보스', '세 방'], images: [games.find(game => game.id === 'zzz').image] };
  const sharedTool = archiveTools.find(item => item.id === 'gacha');
  const directory = directoryModel(games, archiveTools, roomTool);
  const toolForGame = (tool, game) => tool.game === 'all'
    ? { ...tool, href: tool.href + '?game=' + game } : tool;
  const entries = [...docs.filter(doc => !groupedParties.has(doc.id)), ...groupDocs, ...archiveTools];
  const hrefFor = doc => doc.href || `guides/${doc.id}/index.html`;
  const gameImage = id => games.find(game => game.id === id).image;
  const badge = game => `<img class="game-symbol" src="../../${escape(game.image)}" alt="" width="64" height="64">`;
  function representativeImage(doc, share = false) {
    const profile = doc.upcoming || profiles.find(item => item.id === doc.id);
    const party = doc.partyGroup ? docs.find(item => item.id === doc.partyGroup.variants[0]) : doc;
    const artwork = art[party?.art];
    return doc.images?.[0]
      || doc.portrait
      || assets.characters[profile?.characterId]?.path
      || (artwork && (!share || !artwork.startsWith('data:')) ? artwork : null)
      || assets.characters[party?.party?.coreMemberIds?.[0]]?.path
      || gameImage(doc.game);
  }

  const imageFor = (doc, prefix) => {
    if (doc.kind === 'tool' && doc.images) {
      return `<span class="tool-faces" aria-hidden="true">${doc.images.map(src => `<img class="doc-avatar" src="${prefix}${escape(src)}" alt="" width="52" height="52" loading="lazy">`).join('')}</span>`;
    }
    const image = representativeImage(doc);
    const src = image.startsWith('data:') ? image : prefix + image;
    return `<img class="doc-avatar" src="${escape(src)}" alt="" width="52" height="52" loading="lazy">`;
  };

  const dedupeSearchText = parts => {
    const seen = new Set();
    const phrases = [];
    for (const part of parts) {
      const text = String(part || '').trim().replace(/\s+/g,' ');
      const key = text.normalize('NFKC').toLocaleLowerCase('ko');
      if (!text || seen.has(key)) continue;
      seen.add(key);
      phrases.push(text);
    }
    // Preserve word order and short repeated words for the visible search excerpt.
    return phrases.join(' · ');
  };

  // Keep exact equipment searches on the same routes used by the reverse lookup tools.
  const gearByGuide = new Map();
  const gearTokens = gearDictionary();
  const searchGear = [];
  const gearPeers = new Map();
  const { collectGearPeers } = require('./gear-recipients.cjs');
  const { pickupPreviews } = require('./calendar-gear.cjs');
  const searchWeapons = (game, data) => {
    collectGearPeers(gearPeers, game, data);
    for (const item of data.items) {
      const released = item.matches.filter(row => !data.characters[row.character].status).length;
      searchGear.push([game, item.name, item.id, item.image, data.categories[item.kind], released, item.matches.length - released]);
    }
    for (const item of pickupPreviews(game, data, { events: calendar.events, validate: true })) {
      searchGear.push([game, item.name, item.id, item.image, data.categories[item.kind], 0, 0, true]);
    }
    return data;
  };
  function indexEquipment({ items }, idPrefix) {
    for (const { name, matches } of items) {
      for (const { character, recommendations } of matches) {
        const id = idPrefix + character;
        if (!gearByGuide.has(id)) gearByGuide.set(id, []);
        gearByGuide.get(id).push([name, recommendations[0].suffix]);
      }
    }
  }
  indexEquipment(searchWeapons('hsr', equipmentIndex({ profiles, assets, docs, prefix: '' })), '');
  indexEquipment(searchWeapons('zzz', zzzEquipmentIndex({ roster: zzzRoster, agentProfiles, catalogAssets: zzzAssets, prefix: '' })), 'zzz-agent-');
  for (const [game, catalog] of catalogs) {
    if (directory.some(row => row.game.id === game && row.common.some(tool => tool.module === 'equipment'))) {
      searchWeapons(game, registeredEquipmentIndex(game, catalog));
    }
  }

  const nameFor = doc => doc.kind === 'character'
    ? profiles.find(row => row.id === doc.id)?.name || doc.upcoming?.name || doc.title : doc.title;
  const searchRow = doc => {
    const game = doc.game === 'all' ? { name: '모든 게임' } : games.find(item => item.id === doc.game);
    const profile = profiles.find(item => item.id === doc.id);
    const characterName = doc.kind === 'character' ? nameFor(doc)
      : doc.kind === 'boss' || doc.kind === 'bangboo' ? doc.title : '';
    const equipmentNames = profile ? [
      ...profile.cones.map(cone => cone.name),
      ...profile.relicBuilds.flatMap(build => [
        build.name,
        ...build.cavernSets.map(set => assets.relicSets[set.id].name),
        assets.relicSets[build.planarSet].name,
      ]),
      ...(profile.targetBuilds || []).flatMap(build => build.relicBuild ? [
        build.name,
        ...build.relicBuild.cavernSets.map(set => assets.relicSets[set.id].name),
        assets.relicSets[build.relicBuild.planarSet].name,
      ] : []),
    ] : doc.equipmentNames || [];
    const equipmentDetails = profile ? profile.cones.flatMap(cone => [cone.short, cone.detail]) : [];
    const sectionText = (doc.sections || []).flatMap(section => [
      section.title,
      ...(section.paragraphs || []),
      ...(section.bullets || []),
    ]);
    const searchableText = dedupeSearchText([
      doc.title, characterName,
      ...(game.searchNames || [game.name]),
      kinds[doc.kind],
      ...(doc.tags || []),
      ...equipmentNames,
      doc.summary,
      ...sectionText,
      ...equipmentDetails,
    ]);
    const gear = doc.equipmentLinks || gearByGuide.get(doc.id);
    const row = ['../' + hrefFor(doc), searchableText, doc.summary];
    if (gear?.length) row[3] = gearTokens.pack(gear);
    if (doc.kind === 'bangboo') row[4] = doc.tags.join('|');
    if (doc.images) row[5] = doc.images;
    return row;
  };
  const card = (doc, prefix) => {
    const game = doc.game === 'all' ? { name:'모든 게임' } : games.find(item => item.id === doc.game);
    const actionLabel = doc.kind === 'tool' ? '도구 열기' : '읽어보기';
    return `
      <a class="doc-card" href="${prefix}${hrefFor(doc)}">
        <div class="doc-top">
          <span class="eyebrow">${escape(game.name)} · ${kinds[doc.kind]}</span>${imageFor(doc,prefix)}
        </div>
        <h3>${escape(doc.title)}</h3>
        <p>${escape(doc.summary)}</p>
        <span class="doc-more">${actionLabel} <span aria-hidden="true">↗</span></span>
      </a>`;
  };

  function layout({ title, description, prefix = '', body, pageStyles = [], active = '', legacy = false, canonicalPath = '', ogImage = 'site/raccoon.png', ogType = 'website', catalogGame }) {
    const legacyScript = legacy
      ? `
        <script>
          function forwardCalculatorShare() {
            if (location.hash === '#tools') {
              location.replace(new URL('tools/index.html', location.href).href);
              return;
            }
            if (location.hash.startsWith('#aha=')) {
              location.replace(new URL('tools/aha/index.html' + location.search + location.hash, location.href).href);
            }
          }
          forwardCalculatorShare();
          addEventListener('hashchange', forwardCalculatorShare);
        </script>`
      : '';
    const gamesCurrent = active === 'games' ? ' aria-current="page"' : '';
    const searchCurrent = active === 'search' ? ' aria-current="page"' : '';
    const game = games.find(row => row.id === catalogGame);
    const isCharacter = body.includes('class="profile-heading-copy"');
    const isGameHome = game && canonicalPath === 'games/' + game.id + '/index.html';
    const pickups = isCharacter ? pickupsByGuide.get(canonicalPath) : undefined;
    if (isCharacter || isGameHome) {
      const events = isGameHome ? schedules.filter(item => item.game === catalogGame && !item.cancelled && !item.startEstimated && !item.endEstimated &&
        !item.endPrecision && !item.endUnknown && !item.instant && item.end && !['offline', 'version', 'update', 'pass'].includes(item.type))
        .map(item => {
          const time = value => Date.parse(value.length === 10 ? value + 'T00:00:00+09:00' : value);
          const mode = item.type === 'endgame' && (item.endgameMode || bossModes.get(item.id) || true);
          return { id:item.id, start: time(item.start), end: time(item.end), title: item.title, mode };
        }).filter(item => Number.isFinite(item.start) && Number.isFinite(item.end)).sort((a,b) => a.end - b.end) : [];
      body += `<script type="application/json" data-catalog-context>${JSON.stringify({ game: catalogGame, path: isCharacter ? canonicalPath : '', events, pickups }).replace(/</g, '\\u003c')}</script>`;
    }
    const contextualTitle = isCharacter && game && !title.includes(game.name) ? title + ' · ' + game.name : title;
    const pageTitle = `${contextualTitle} · Fluffy Archive`;
    const shareUrl = new URL(canonicalPath, SITE_ORIGIN).href;
    const shareImage = new URL(ogImage, SITE_ORIGIN).href;
    const toolModule = archiveTools.find(tool => tool.href === canonicalPath)?.module;
    const dynamicImages = legacy || canonicalPath === 'search/index.html' || canonicalPath.endsWith('/endgame/index.html')
      || (catalogGame === 'hsr' && (isGameHome || body.includes('data-guide-rows')))
      || ['equipment', 'materials', 'my-parties', 'team-planner', 'limited-draws'].includes(toolModule);
    const toolAssets = toolModule
      ? `    <link rel="stylesheet" href="${prefix}site/${toolModule}.css?v=${assetVersion(toolModule + '.css')}">\n    <script src="${prefix}site/${toolModule}.js?v=${assetVersion(toolModule + '.js')}" defer></script>\n`
      : '';
    if (toolModule === 'equipment') {
      body = body.replace('</header>', () => gamePicker(directory, prefix, escape, catalogGame) + '</header>');
    }
    const squadPage = catalogGame === 'zzz' && /\bdata-(?:zzz-(?:team=|room-planner\b)|squad-explorer=|party-finder=)/.test(body);
    const squadStyles = squadPage ? `\n    <link rel="stylesheet" href="${prefix}site/zzz-squad-badges.css?v=${assetVersion('zzz-squad-badges.css')}">` : '';
    const squadScripts = squadPage ? ['zzz-additional-abilities.js', zzzSquadDataScript, 'zzz-squad-badges.js']
      .map(name => fieldScript(prefix, name)).join('') : '';
    const ownershipScript = isGameHome || toolModule === 'my-parties' || body.includes('data-owner-game=') || body.includes('data-zzz-room-planner') || body.includes('data-multi-planner')
      ? fieldScript(prefix, 'party-collection.js') : '';
    const plannerAssets = body.includes('data-multi-planner')
      ? `<link rel="stylesheet" href="${prefix}site/multi-planner.css?v=${assetVersion('multi-planner.css')}">` + fieldScript(prefix, 'multi-planner.js') : '';
    const extraScripts = [];
    const extraStyles = [];
    if (canonicalPath.includes('/endgame/') || canonicalPath.startsWith('games/zzz/bosses/')) extraStyles.push('endgame-upgrades.css');
    if (body.includes('data-energy-guide') || body.includes('data-vg-condition') || body.includes('data-verified-flows') || (catalogGame === 'silverpalace' && (body.includes('data-registered-team') || body.includes('data-squad-explorer') || body.includes('data-registered-slot')))) {
      extraStyles.push('verified-guides.css');
      extraScripts.push('verified-guides.js');
    }
    if (canonicalPath === 'tools/index.html') {
      extraScripts.push('tool-directory.js', 'guide-loadouts.js', 'material-backup.js', 'draw-backup.js', 'archive-backup.js');
      extraStyles.push('archive-backup.css');
    }
    if (body.includes('data-game-calendar')) {
      extraStyles.push('calendar-tools.css');
      extraScripts.push('calendar-tools.js');
    }
    if (canonicalPath === 'tools/nte-equipment/index.html') {
      extraStyles.push('nte-compatibility.css');
      extraScripts.push('nte-compatibility.js');
    }
    if (canonicalPath === 'tools/wuwa-equipment/index.html') {
      body = body.replace('</header>', () => '</header>'+require('./echo-planner.cjs').echoPlanner(catalogs.get('wuwa'),prefix));
      extraStyles.push('echo-planner.css');
      extraScripts.push('echo-planner.js');
    }
    if (isCharacter && body.includes('profile-gear-slots')) {
      extraStyles.push('guide-loadouts.css');
      extraScripts.push('guide-loadouts.js');
    }
    if (isCharacter && gearPeers.has(canonicalPath)) {
      const peers = JSON.stringify(gearPeers.get(canonicalPath)).replace(/</g, '\\u003c');
      body += `<script type="application/json" data-gear-peers data-prefix="${prefix}">${peers}</script>`;
      extraScripts.push('gear-recipients.js');
    }
    if (isCharacter || /\bdata-(party-finder|squad-explorer|zzz-room-planner|multi-planner)\b/.test(body)) extraStyles.push('party-upgrades.css');
    if (isCharacter && /data-(guide-party|registered-team|zzz-team)=/.test(body)) extraScripts.push('guide-parties.js');
    const statsPage = body.includes('data-stat-value=');
    const linkParty = canonicalPath === 'guides/hsr-evanescia/index.html' && body.includes('data-stat-value="아하 타임 +0.1"');
    const statScripts = (statsPage || canonicalPath === 'tools/index.html'
      ? fieldScript(prefix, 'stat-difference.js') + fieldScript(prefix, 'stat-saves.js') : '') +
      (statsPage ? fieldScript(prefix, 'stat-compare.js') : '') +
      (linkParty ? ['engine.js','state.js'].map(file => `<script src="${prefix}${file}?v=${assetVersion('../' + file)}" defer></script>`).join('') +
        fieldScript(prefix, 'stat-party-speed.js') : '');

    return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${escape(pageTitle)}</title>
    <meta name="description" content="${escape(description)}">
    <meta property="og:site_name" content="Fluffy Archive">
    <meta property="og:type" content="${escape(ogType)}">
    <meta property="og:title" content="${escape(pageTitle)}">
    <meta property="og:description" content="${escape(description)}">
    <meta property="og:url" content="${escape(shareUrl)}">
    <meta property="og:image" content="${escape(shareImage)}">
    <meta name="twitter:card" content="summary">
    <meta name="twitter:title" content="${escape(pageTitle)}">
    <meta name="twitter:description" content="${escape(description)}">
    <meta name="twitter:image" content="${escape(shareImage)}">
    <link rel="icon" href="${prefix}site/favicon.svg" type="image/svg+xml">
    <script>try{const t=localStorage.getItem('fluffy-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch{}</script>${catalogGame ? `
    <script data-archive-base="${prefix}" data-catalog-game="${catalogGame}">
${catalogNavigationScript}
    </script>` : ''}
    <link rel="stylesheet" href="${prefix}site/styles.css?v=${styleVersion}">
    ${styleLinks(prefix, pageStyles)}${squadStyles}${legacyScript}${catalogGame === 'hsr' ? `
    <noscript><style>.character-guide :is(.build-choices, .weapon-grid) { display: none; }</style></noscript>` : ''}
    ${dynamicImages ? fieldScript(prefix, previewsScript) : ''}${body.includes('data-squad-explorer=') ? fieldScript(prefix, 'party-browser.js') : ''}${ownershipScript}${plannerAssets}
    ${legacy || pickups || canonicalPath === 'search/index.html' ? fieldScript(prefix, 'calendar-window.js') : ''}
    ${isGameHome || isCharacter ? fieldScript(prefix, 'catalog-personal.js') : ''}${canonicalPath === 'search/index.html'
      ? [searchScript, 'archive-finder.js', 'search-card.js', 'archive-search.js'].map(file => fieldScript(prefix, file)).join('')
      : legacy ? fieldScript(prefix, 'archive-finder.js') + fieldScript(prefix, 'home-search.js') : ''}
    <script src="${prefix}site/app.js?v=${scriptVersion}" defer></script>${statScripts}
${toolAssets}${styleLinks(prefix, extraStyles)}${extraScripts.map(file => fieldScript(prefix, file)).join('')}
  </head>
  <body>
    <a class="skip-link" href="#main">본문으로 건너뛰기</a>
    <header class="site-header">
      <div class="header-inner">
        <a class="brand" href="${prefix}index.html" aria-label="Fluffy Archive 홈">
          <img src="${prefix}site/favicon.svg" width="40" height="40" alt=""><span>Fluffy <strong>Archive</strong></span>
        </a>
        <nav aria-label="주 메뉴">
          <a href="${prefix}index.html#games"${gamesCurrent}>게임</a>
          <a href="${prefix}tools/index.html${game ? '?game=' + game.id : ''}"${active === 'tools' ? ' aria-current="page"' : ''}>도구</a>
          <a class="nav-search" aria-label="검색" href="${prefix}search/index.html"${searchCurrent}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="10" cy="10" r="6"></circle>
              <path d="m15 15 5 5"></path>
            </svg><span>검색</span>
          </a>
          <button type="button" class="theme-toggle" data-theme-toggle aria-label="화면 테마 변경 (현재: 시스템)">시스템</button>
        </nav>
      </div>
    </header>
    <main id="main" tabindex="-1"${statsPage ? ` data-stat-page="${escape(canonicalPath)}"` : ''}>${body}${squadScripts}</main>
    <footer class="site-footer">
      <a class="footer-brand" href="${prefix}index.html">Fluffy Archive</a>
      <a class="footer-source" href="https://github.com/Pasame/fluffy-archive/blob/main/docs/sources.md" target="_blank" rel="noopener noreferrer">자료 출처 ↗</a>
      <small>비공식 팬 자료실 · 게임 이미지와 명칭의 권리는 각 권리자에게 있습니다.</small>
    </footer>
  </body>
</html>`.replace(/^[ \t]+$/gm, '');
  }

  const guideGoals = new Map();
  const guides = new Map();
  function write(relative, html) {
    if (relative.endsWith('.html')) html = withPreviews(html);
    if (relative.endsWith('/index.html') && html.includes('class="profile-nav')) guides.set(relative, guideLinks(html));
    if (html.includes('data-stat-page=')) guideGoals.set(relative, guideTargets(html));
    const destination = path.join(root, relative);
    // Tests rebuild immediately after the CLI. Avoid reopening unchanged pages for writing on Windows.
    if (fs.existsSync(destination) && fs.readFileSync(destination, 'utf8') === html) return;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, html);
  }

  function writeRedirect(id, destination, doc) {
    const resolved = new URL(destination, `${SITE_ORIGIN}guides/${id}/`).href;
    const canonicalPath = resolved.startsWith(SITE_ORIGIN) ? resolved.slice(SITE_ORIGIN.length) : destination;
    const ogImage = representativeImage(doc, true);
    const html = layout({
      title: doc.title,
      description: doc.summary,
      canonicalPath,
      ogImage,
      ogType: 'article',
      prefix: '../../',
      body: `<a class="button" href="${escape(destination)}">${escape(doc.title)} →</a>`,
    }).replace('</head>', `    <meta http-equiv="refresh" content="0;url=${escape(destination)}">\n    <link rel="canonical" href="${escape(destination)}">\n  </head>`);
    write(`guides/${id}/index.html`, html);
  }

  const gameCards = games.map(game => `
    <a class="game-card ${game.color}" href="games/${game.id}/index.html" aria-label="${escape(game.name)}">
      <img class="game-cover" src="${escape(game.image)}" alt="" width="54" height="54">
      <strong><span class="game-full">${game.name}</span>${game.compact ? `<span class="game-abbr" aria-hidden="true">${game.compact}</span>` : ''}</strong>
    </a>`).join('');
  const redeemCodes = JSON.parse(fs.readFileSync(path.join(root, 'site/redeem-codes.json'), 'utf8'));
  const codeFilters = games.map((game, index) => {
    const short = game.compact;
    const label = short ? `<span class="code-game-name">${escape(game.name)}</span><span class="code-game-short">${short}</span>` : escape(game.name);
    return `<button type="button" data-code-filter="${game.id}" aria-pressed="${index === 0}" aria-controls="redeem-code-list" aria-label="${escape(game.name)}"><img src="${escape(game.image)}" alt="" width="20" height="20">${label}</button>`;
  }).join('');
  const codeEnd = ({ validThrough, availability }) => !validThrough
    ? (availability === 'permanent' ? Infinity : Number.MAX_SAFE_INTEGER)
    : Date.parse(validThrough.length === 10 ? validThrough + 'T23:59:59+09:00' : validThrough);
  const searchCodes = [];
  const codeRows = redeemCodes.codes.slice().sort((a,b) => codeEnd(a) - codeEnd(b))
    .map(({ game, code, validFrom, validThrough, redeemUrl, availability, deadlineNote, region, rewards, condition }) => {
    const name = games.find(entry => entry.id === game).name;
    const start = validFrom ? Date.parse(validFrom.length === 10 ? validFrom+'T00:00:00+09:00' : validFrom) : undefined;
    if (validFrom && !Number.isFinite(start)) throw new Error('리딤 시작일 확인 · ' + code);
    const permanent = availability === 'permanent';
    if (permanent && validThrough) throw new Error('상시 코드의 개별 마감일 확인 · ' + code);
    let end = '', date = permanent ? '영구' : '??/??';
    let deadline = permanent ? '영구' : '기한 미공개';
    if (validThrough?.length === 10) {
      end = Date.parse(validThrough + 'T00:00:00+09:00') + 86400000;
      date = validThrough.slice(5).replace('-', '/');
      deadline = validThrough.replaceAll('-', '/') + ' KST까지';
    } else if (validThrough) {
      end = Date.parse(validThrough) + 1000;
      const kst = new Date(end - 1000 + 9 * 3600000).toISOString();
      date = kst.slice(5, 10).replace('-', '/');
      if (kst.slice(11,16) !== '23:59') date += ' ' + kst.slice(11,16);
      deadline = kst.slice(0, 10).replaceAll('-', '/') + ' ' + kst.slice(11, 19) + ' KST까지';
    }
    const value = `<code>${escape(code)}</code>`;
    const link = redeemUrl ? `<a class="code-value" href="${escape(redeemUrl)}" aria-label="${escape(name + ' ' + code + ' 공식 교환 페이지')}">${value}</a>` : `<span class="code-value">${value}</span>`;
    searchCodes.push([game, code, start, end, date, redeemUrl]);
    deadline = escape([deadline, deadlineNote, region, condition].filter(Boolean).join(' · '));
    const prizes = (rewards || []).map(({name, quantity, image}) =>
      `<span>${image ? `<img loading="lazy" src="${escape(image)}" width="22" height="22" alt="">` : ''}${escape(name)}${Number.isFinite(quantity) ? ' × ' + quantity.toLocaleString('ko-KR') : ''}</span>`).join('');
    const expiry = `<details class="code-expiry" name="redeem-expiry" aria-label="${deadline}"><summary class="code-deadline" title="${deadline}" aria-label="${date} · 교환 조건 및 보상">~${date}</summary><span class="code-expiry-detail"><span>${deadline}</span>${prizes ? `<span class="code-prizes">${prizes}</span>` : ''}</span></details>`;
    return `<li data-game="${escape(game)}"${start == null ? '' : ` data-start="${start}"`} data-end="${end}" hidden><div class="code-entry">${link}${expiry}</div><button type="button" class="code-copy" aria-label="${escape(code)} 복사">복사</button></li>`;
  }).join('');

  const homeCodes = `<details class="home-codes" id="redeem-codes" hidden>
          <summary>리딤코드 <span data-code-caption></span> <small></small></summary>
          <div class="code-game-filters" role="group" aria-label="리딤코드 게임 선택">
            ${codeFilters}
          </div>
          <ul id="redeem-code-list">${codeRows}</ul>
          <p data-empty hidden>현재 안내할 코드가 없습니다.</p>
          <footer>${escape(redeemCodes.checkedAt)} 확인</footer>
          <p role="status"></p>
        </details>
        <script defer src="site/redeem-codes.js?v=${assetVersion('redeem-codes.js')}"></script>`;

  const writeHome = () => write('index.html', layout({
    title: '복슬복슬호 자료실',
    description: '여섯 게임의 캐릭터와 장비, 추천 편성, 픽업 일정과 게임 도구를 한곳에서 확인하세요.',
    canonicalPath: '',
    ogImage: 'site/raccoon.png',
    legacy: true,
    pageStyles: ['redeem-codes.css'],
    body: `
      <section id="games" class="home-section home-game-links" aria-labelledby="library-title">
        <div class="library-head">
          <h1 id="library-title">게임 자료실</h1>
          <form class="search-box" action="search/index.html" role="search" data-directory="site/${searchScript}?v=${assetVersion(searchScript)}">
            <label class="sr-only" for="home-search">가이드와 도구 검색</label>
            <input id="home-search" type="search" name="q" placeholder="캐릭터·장비·일정·도구" maxlength="120" autocomplete="off" enterkeyhint="search">
            <button type="submit" aria-label="검색">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="10" cy="10" r="6"></circle>
                <path d="m15 15 5 5"></path>
              </svg>
            </button>
            <div class="quick-results" id="home-results" role="listbox" aria-label="바로 가기" hidden></div>
            <span class="sr-only" data-find-status role="status"></span>
          </form>
        </div>
        <div class="game-grid">${gameCards}</div>
      </section>
      ${calendarSection(calendar, games, escape, calendarVersion, recommendations, catalogs, homeCodes, schedules)}`,
  }));

  const statPages = Object.fromEntries([
    ...profiles.map(row => [`guides/${row.id}/index.html`, [row.name, assets.characters[row.characterId].path]]),
    ...zzzRoster.agents.map(row => [agentProfilePath(row.id), [row.name, row.portrait]]),
    ...[...catalogs.values()].flatMap(catalog => catalog.entries.map(row => [row.href, [row.title, row.portrait]])),
  ]);
  const writeDirectory = () => write('tools/index.html', layout({
    title: '게임 도구', description: '내 파티 찾기, 통합 가챠 계산기, 아하 속도, 파티 편성, 육성 재료, 장비 역검색',
    prefix: '../', active: 'tools', catalogGame: 'tools', canonicalPath: 'tools/index.html',
    body: `<section class="tool-directory" aria-label="게임 도구">
        ${directoryContent(directory, '../', escape)}
        <details data-stat-library hidden>
          <summary>저장한 스탯 <span data-saved-count></span></summary>
          <div data-saved-guides></div>
          <script type="application/json">${JSON.stringify(statPages).replace(/</g, '\\u003c')}</script>
        </details>
        ${backupPanel({ games, tools: archiveTools, docs, bangbooEntries, escape, codes: redeemCodes.codes,
          announcements: [...docs.filter(d => d.upcoming).map(d => 'guides/'+d.id+'/index.html'),
            ...(zzzRoster.announced || []).map(row => agentProfilePath(row.id))],
          draw: drawBackupRules({ games, assets, catalogs, hsrRoster, zzzRoster }),
          materials: require('./materials.json'), materialBackupRules,
          events: schedules,
          ahaVersion: [assetVersion('../engine.js'),assetVersion('../state.js')],
          plannerVersion: assetVersion('team-planner.js') })}
      </section>`,
  }));
  // Keep saved links working without publishing a second calculator.
  const formerDrawPath = toolForGame(sharedTool, 'silverpalace').href;
  write('tools/silverpalace-draws/index.html', `<!doctype html><html lang="ko"><head><meta charset="utf-8">
    <meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=../../${formerDrawPath}">
    <title>통합 가챠 계산기 · 실팰</title></head><body><a href="../../${formerDrawPath}">실팰 뽑기 계산 →</a></body></html>`);

  function toolCard(game, tool) {
    const equipment = tool.module === 'equipment';
    const name = toolLabel(tool);
    const hint = tool.hubHint || tool.summary;
    const ticket = drawRules[game.id]?.ticketIcon;
    const image = tool.module === 'limited-draws' && ticket ? ticket
      : equipment && catalogs.get(game.id)?.roster.find(member => member.weapons.length)?.weapons[0].image;
    const icon = image ? { ...tool, images: [image] } : tool;
    return `<a class="catalog-tool" href="../../${escape(tool.href)}" data-hub-tool="${tool.id}" data-hub-label="${escape(game.compact || game.name)}"${equipment ? ' data-gear-tool' : ''}>
      ${imageFor(icon, '../../')}<span><strong>${escape(name)}</strong><small>${escape(hint)}</small></span>
      <span aria-hidden="true">→</span></a>`;
  }

  const endgameEntries = games.map(endgameEntry);
  for (const game of games) {
    const finder = archiveTools.find(tool => tool.game === game.id && tool.module === 'my-parties');
    const ownDocs = entries.filter(doc => doc.game === game.id && doc.kind !== 'tool');
    const { common, extras } = directory.find(item => item.game === game);
    const catalogOptions = {
      prefix: '../../', escape, docs: ownDocs,
      guideCards: ownDocs.filter(doc => doc.kind === 'guide').map(doc => card(doc, '../../')),
      toolCards: [...common, ...extras].map(tool => toolCard(game, tool)).join(''),
    };
    const hasAgents = game.id === 'zzz';
    const isStarRail = game.id === 'hsr';
    const registered = catalogs.get(game.id);
    const hasCatalog = hasAgents || isStarRail || Boolean(registered);
    const endgame = endgameEntries.find(doc => doc.game === game.id);
    write(endgame.href, layout({
      title: endgame.title, description: endgame.summary, prefix: '../../../',
      canonicalPath: endgame.href, ogImage: game.image, active: 'games', catalogGame: game.id,
      pageStyles: ['endgame.css'], body: endgamePage({ game, catalog: registered, calendar, finder: finder?.partyData,
        profiles, assets, recommendations, zzzRoster, zzzAssets, escape }) + fieldScript('../../../', 'endgame.js') +
        (game.id === 'genshin' ? fieldScript('../../../', 'endgame-theater.js') : ''),
    }));

    const changes = require('./guide-updates.cjs').guideUpdates(game.id,escape);
    write(`games/${game.id}/index.html`, layout({
      title: game.name,
      description: hasAgents ? '젠레스 존 제로 에이전트 육성, 추천 파티, 도구와 보스·방부 도감' : isStarRail
        ? '붕괴: 스타레일 캐릭터 육성, 추천 편성, 아하 속도 계산기' : registered && !registered.previewsOnly
          ? `${game.name} 캐릭터 도감, 추천 파티와 도구, 입문 가이드` : `${game.name} 출시 예정 캐릭터와 입문 가이드`,
      pageStyles: [hasAgents && 'zzz-agents.css', hasCatalog && 'party-browser.css'].filter(Boolean),
      catalogGame: game.id,
      canonicalPath: `games/${game.id}/index.html`,
      ogImage: game.image,
      prefix: '../../',
      active: 'games',
      body: `
        <div class="page-heading${hasCatalog ? ' catalog-page-heading' : ''}">
          <div class="catalog-actions">
            ${changes ? '<a class="catalog-changes" href="#guide-updates">변경점</a>' : ''}
            ${finder ? `<a class="catalog-endgame catalog-finder" href="../../${finder.href}" data-finder-link aria-label="내 파티 찾기">내 파티<span> 찾기</span></a>` : ''}
            <a href="endgame/index.html" class="catalog-endgame" data-endgame-link>엔드<span> 콘텐츠</span></a>
            <a class="back-link" href="../../index.html#games" aria-label="모든 게임">← <span>모든 게임</span></a>
          </div>
          <div class="game-title">
            ${badge(game)}
            <div>
              <p class="eyebrow" lang="en">${escape(game.englishName)}</p>
              <h1>${game.name}</h1>
            </div>
          </div>
        </div>
        <div class="game-page">
          ${registered ? registered.hub(catalogOptions) : hasAgents
            ? agentCatalog({ ...catalogOptions, catalogAssets: zzzAssets, lineups })
            : visual.starRailCatalog({ ...catalogOptions, partyData: finder.partyData })}
          <aside class="info-board">
            <h2>빠른 이동</h2>
            <div data-game-recent></div>
            ${changes}
            <a class="game-activity" data-game-live href="endgame/index.html" hidden></a>
            <a class="game-activity" data-game-deadline href="../../index.html?schedule=${game.id}#calendar-title" hidden></a>
            <a class="text-link" href="${game.official}" target="_blank" rel="noopener noreferrer">공식 홈페이지 <span aria-hidden="true">↗</span></a>
          </aside>
        </div>`,
    }));
  }

  for (const [game, catalog] of catalogs) {
    for (const profile of catalog.profiles) {
      const prefix = '../../../../';
      write(profile.path, layout({
        title: profile.title + ' · ' + games.find(item => item.id === game).name, description: profile.description, canonicalPath: profile.path,
        prefix, active: 'games', catalogGame: game, ogType: 'article', ogImage: profile.portrait,
        body: profile.render({ prefix, escape }),
      }));
    }
  }

  const bossPageOptions = { recommendations, agents: zzzRoster.agents, schedules: zzzSchedules, catalogAssets: zzzAssets, escape };
  const bossStyles = [...zzzPartyStyles, 'zzz-boss-atlas.css', 'zzz-bangboo.css'];
  const bossPortrait = boss => catalogAssetPath(zzzAssets, 'bosses', boss.id) || boss.image;
  write(bossAtlasPath, layout({
    title: '젠레스 존 제로 보스 도감',
    description: '젠레스 존 제로의 강습전과 시유 방어전 회차, 보스별 조건과 추천 편성',
    prefix: '../../../',
    active: 'games',
    canonicalPath: bossAtlasPath,
    ogImage: gameImage('zzz'),
    pageStyles: [...bossStyles, 'zzz-room-planner.css', 'zzz-room-planner-extra.css'],
    catalogGame: 'zzz',
    body: bossAtlasPage({ ...bossPageOptions, prefix: '../../../' }) + fieldScript('../../../', 'zzz-bosses.js')
      + fieldScript('../../../', 'zzz-encounter-links.js') + fieldScript('../../../', 'zzz-room-planner.js'),
  }));
  for (const boss of recommendations.bosses) {
    const prefix = '../../../../';
    const destination = bossDetailPath(boss.id);
    write(destination, layout({
      title: `${boss.name}${boss.variant && boss.variant !== '기본' && boss.variant !== boss.name ? ` · ${boss.variant}` : ''} 보스 정보`,
      description: `${boss.name}의 약점·저항, 대응법과 회차별 추천 편성`, canonicalPath: destination,
      prefix, active: 'games', catalogGame: 'zzz', ogType: 'article', ogImage: bossPortrait(boss) || gameImage('zzz'),
      pageStyles: bossStyles,
      body: bossDetailPage({ ...bossPageOptions, prefix, bossId: boss.id }) + fieldScript(prefix, 'zzz-bosses.js')
        + fieldScript(prefix, 'zzz-encounter-links.js'),
    }));
  }
  const bangbooStyles = ['zzz-agents.css', 'zzz-bangboo.css'];
  write(bangbooCatalogPath, layout({
    title: '젠레스 존 제로 방부 도감', description: '방부 등급, 추가 능력 발동 조건과 편성별 추천',
    canonicalPath: bangbooCatalogPath, prefix: '../../../', active: 'games', catalogGame: 'zzz', ogImage: gameImage('zzz'),
    pageStyles: bangbooStyles, body: renderBangbooCatalog({ prefix: '../../../' }) + fieldScript('../../../', 'zzz-bangboo.js'),
  }));
  for (const bangboo of bangbooEntries) {
    const prefix = '../../../../';
    const destination = bangbooPath(bangboo.id);
    write(destination, layout({
      title: `${bangboo.name} · 방부 도감`, description: bangboo.summary, canonicalPath: destination,
      prefix, active: 'games', catalogGame: 'zzz', ogType: 'article', ogImage: bangboo.image, pageStyles: bangbooStyles,
      body: renderBangbooDetail(bangboo.id, { prefix }) + fieldScript(prefix, 'zzz-bangboo.js'),
    }));
  }

  for (const agent of catalogAgents) {
    const prefix = '../../../../';
    const destination = agentProfilePath(agent.id);
    const teamHtml = agent.releaseStatus === 'upcoming' ? '' : agentRecommendationContent({ agent, recommendations, agents: zzzRoster.agents, prefix, escape, catalogAssets: zzzAssets });
    write(destination, layout({
      title: `${agent.name} ${agent.releaseStatus === 'upcoming' ? '출시 예고' : '육성'}`, description: agent.releaseStatus === 'upcoming'
        ? [agent.releaseVersion, `${agent.name} 공식 출시 예고`].filter(Boolean).join(' · ') : `${agent.name}의 세팅과 추천 편성`,
      prefix, active: 'games', canonicalPath: destination, ogImage: agent.portrait, ogType: 'article',
      pageStyles: [...zzzPartyStyles, 'zzz-agent-profile.css', 'zzz-mindscape.css', 'zzz-bangboo.css'],
      catalogGame: 'zzz',
      body: agentProfilePage({ agent, profile: agentProfiles.get(agent.id), teamHtml, docs, hrefFor, skillBook: zzzSkillBook, potential: zzzPotential[agent.id],
        prefix, escape, catalogAssets: zzzAssets, scriptVersion: zzzProfileVersion })
        + (teamHtml.includes('data-zzz-formation-manual') ? fieldScript(prefix, 'zzz-bangboo.js') : '')
        + (teamHtml.includes('data-zzz-formation-data') ? fieldScript(prefix, 'zzz-formation-selector.js') : '')
        + (teamHtml ? fieldScript(prefix, 'zzz-encounter-links.js') : ''),
    }));
  }

  for (const doc of docs) {
    const group = groupedParties.get(doc.id);
    if (group) {
      writeRedirect(doc.id, `../${group.id}/index.html?party=${doc.id}`, doc);
      continue;
    }
    const profile = profiles.find(item => item.id === doc.id);
    if (profile || doc.party) {
      write(`guides/${doc.id}/index.html`, layout({
        title: doc.title,
        description: doc.summary,
        canonicalPath: `guides/${doc.id}/index.html`,
        ogImage: representativeImage(doc, true),
        ogType: 'article',
        prefix: '../../',
        active: 'games', catalogGame: 'hsr',
        body: doc.party ? visual.partyDetail(doc, '../../') : visual.characterDetail(doc, '../../'),
      }));
      continue;
    }
    const game = games.find(item => item.id === doc.game);
    const related = (doc.related || [])
      .map(id => entries.find(entry => entry.id === id))
      .filter(Boolean).map(item => toolForGame(item, doc.game));
    const sections = doc.sections.map((section, index) => {
      const paragraphs = (section.paragraphs || []).map(text => `<p>${escape(text)}</p>`).join('');
      const bullets = section.bullets?.length
        ? `<ul>${section.bullets.map(text => `<li>${escape(text)}</li>`).join('')}</ul>`
        : '';
      return `
        <section class="${doc.upcoming ? 'visual-section' : 'article-section'}" id="section-${index + 1}">
          <h2>${escape(section.title)}</h2>
          ${paragraphs}
          ${bullets}
        </section>`;
    }).join('');
    const preview = doc.upcoming;
    const facts = doc.quickFacts;
    const quickFacts = facts?.length ? `
      <section class="quick-facts" aria-label="핵심 요약">
        <h2>먼저 확인하세요</h2>
        <dl>
          ${facts.map(([label, value]) => `
            <div>
              <dt>${escape(label)}</dt>
              <dd>${escape(value)}</dd>
            </div>`).join('')}
        </dl>
      </section>` : '';
    const sources = doc.sources.map(source => `
      <li>
        <a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.label)} ↗</a>
      </li>`).join('');
    const contents = doc.sections.map((section, index) => `
      <a href="#section-${index + 1}">${escape(section.title)}</a>`).join('');
    const relatedSection = related.length ? `
      <section class="home-section related">
        <h2>함께 보면 좋아요</h2>
        <div class="doc-grid">${related.map(entry => card(entry, '../../')).join('')}</div>
      </section>` : '';

    if (preview) {
      const navigation = doc.sections.map((section, index) => ({ id: `section-${index + 1}`, label: escape(section.title) }));
      const cone = previewCones[preview.coneId];
      if (preview.coneId && (!cone || cone.characterId !== preview.characterId || !fs.existsSync(path.join(root, cone.path)))) {
        throw new Error(`예고 광추 연결 오류: ${doc.id}`);
      }
      if (cone) navigation.push({ id: 'preview-cone', label: '전용 광추' });
      write(`guides/${doc.id}/index.html`, layout({
        title: doc.title, description: doc.summary, canonicalPath: `guides/${doc.id}/index.html`,
        ogImage: representativeImage(doc, true), ogType: 'article', prefix: '../../', active: 'games', catalogGame: doc.game,
        body: `<article class="character-guide"><a class="back-link" data-catalog-return href="../../games/${doc.game}/index.html?view=character">← 캐릭터 목록</a>
          ${visual.characterPreviewHeading(doc, '../../')}
          ${profileNavigation(navigation)}<div class="visual-article character-guide-sections">${sections}
          ${cone ? `<section id="preview-cone" class="visual-section">
            <h2>전용 광추</h2>
            <div class="weapon-identity"><img src="../../${escape(cone.path)}" width="60" height="68" alt="">
              <div class="weapon-copy"><strong>${escape(cone.name)}</strong>
                <span class="weapon-meta"><span class="cone-stars" role="img" aria-label="${cone.rarity}성">${'★'.repeat(cone.rarity)}</span>세월의 응고</span></div></div>
          </section>` : ''}
          <details class="article-sources"><summary>출처와 확인 범위</summary><p>${escape(doc.basis)}</p><ul>${sources}</ul></details></div></article>${relatedSection}`,
      }));
      continue;
    }
    write(`guides/${doc.id}/index.html`, layout({
      title: doc.title,
      description: doc.summary,
      canonicalPath: `guides/${doc.id}/index.html`,
      ogImage: representativeImage(doc, true),
      ogType: 'article',
      prefix: '../../',
      catalogGame: doc.game,
      body: `
        <div class="article-header">
          <a class="back-link" data-catalog-return href="../../games/${doc.game}/index.html${doc.kind === 'guide' ? '?view=guide' : ''}">← ${doc.kind === 'guide' ? '입문 가이드' : game.name}</a>
          <p class="eyebrow">${kinds[doc.kind]}</p>
          <h1>${escape(doc.title)}</h1>
          <p class="article-summary">${escape(doc.summary)}</p>
          <div class="article-meta">
            <span>확인 ${escape(doc.updated)}</span>
          </div>
        </div>
        <div class="article-layout">
          <article>
            ${quickFacts}
            ${sections}
            <details class="article-sources">
              <summary>출처와 확인 범위</summary>
              <p>${escape(doc.basis)}</p>
              <ul>${sources}</ul>
            </details>
          </article>
          <aside class="article-nav">
            <p class="eyebrow">이 문서에서</p>
            <nav aria-label="문서 목차">${contents}</nav>
            <a class="text-link" href="../../games/${doc.game}/index.html">${game.name} 자료 더 보기 →</a>
          </aside>
        </div>${relatedSection}`,
    }));
  }

  for (const doc of docs) {
    for (const alias of doc.aliases || []) {
      const group = groupedParties.get(doc.id);
      const destination = group ? `../${group.id}/index.html?party=${doc.id}` : `../${doc.id}/index.html`;
      writeRedirect(alias, destination, doc);
    }
  }

  for (const group of groupDocs) {
    write(`guides/${group.id}/index.html`, layout({
      title: group.title,
      description: '메인 딜러별 운영법과 지원 캐릭터의 대체 후보를 확인하세요.',
      canonicalPath: `guides/${group.id}/index.html`,
      ogImage: representativeImage(group, true),
      ogType: 'article',
      prefix: '../../',
      active: 'games', catalogGame: 'hsr',
      body: visual.partyGroupDetail(group.partyGroup, '../../'),
    }));
  }

  const gameOptions = games.map(game => `
    <option value="${game.id}">${game.name}</option>`).join('');
  const kindOptions = Object.entries(searchKinds).map(([key, value]) => `
    <option value="${key}">${value}</option>`).join('');
  const agentEntries = catalogAgents.map(agent => {
    const profile = agentProfiles.get(agent.id);
    return {
      id: `zzz-agent-${agent.id}`, game: 'zzz', kind: 'character', title: agent.name, href: agentProfilePath(agent.id),
      portrait: agent.portrait,
      searchAliases: agent.aliases || [],
      equipmentNames: [...(profile?.weaponOptions || []).map(option => option.name),
        ...(profile?.discBuilds || []).flatMap(build => [build.name, ...build.sets, ...(build.setItems || []).map(set => set.name)])],
      summary: [agent.element, agent.specialty, agent.faction, agent.releaseStatus === 'upcoming' && (agent.releaseVersion ? `${agent.releaseVersion} 미출시` : '출시 예정')].filter(Boolean).join(' · '),
      tags: [...(agent.aliases || []), agent.rank, agent.internalRank, agent.baseElement, ...(agent.releaseStatus === 'upcoming' ? ['미출시', '출시 예정'] : [])].filter(Boolean),
    };
  });
  const bossEntries = listedBosses(recommendations).map(boss => {
    const variant = boss.variant && boss.variant !== '기본' && boss.variant !== boss.name ? boss.variant
      : recommendations.bosses.some(other => other.id !== boss.id && other.name === boss.name) ? '기본 개체' : '';
    return {
      id: boss.id, game: 'zzz', kind: 'boss', title: boss.name, href: bossDetailPath(boss.id),
      portrait: bossPortrait(boss),
      summary: [variant, ...(boss.contents || [])].filter(Boolean).join(' · '),
      searchAliases: [variant, ...(boss.aliases || [])].filter(Boolean),
      tags: [variant, ...(boss.aliases || [])],
    };
  });
  const extraEntries = [...catalogs.values()].flatMap(catalog => catalog.entries);
  const bangbooSearchEntries = bangbooEntries.map(item => ({
    id: `zzz-bangboo-${item.id}`, game: 'zzz', kind: 'bangboo', title: item.name, href: bangbooPath(item.id),
    portrait: item.image, summary: item.summary, tags: [item.rank, ...bangbooSearchTerms(item)], searchAliases: [item.englishName].filter(Boolean),
  }));
  const partySearch = {};
  const partyPages = [];
  for (const game of games) {
    const teams = game.id === 'zzz' ? agentTeams(lineups) : catalogs.get(game.id)?.teams;
    if (!teams?.length) continue;
    partySearch[game.id] = searchParties(game, teams);
    partyPages.push({ game: game.id, id: game.id + '-lineups', kind: 'party',
      href: 'games/' + game.id + '/index.html?view=party',
      title: game.name + ' 파티', summary: teams.length + '개 파티', portrait: game.image });
  }
  const searchEntries = [...entries, roomTool, ...partyPages, ...agentEntries, ...bossEntries, ...bangbooSearchEntries, ...extraEntries, ...endgameEntries]
    .map(doc => {
      if (doc.game !== 'hsr' || doc.kind !== 'character') return doc;
      const aliases = hsrAliases(guides.get(hrefFor(doc))?.member);
      return aliases.length ? { ...doc, searchAliases:[...new Set([...(doc.searchAliases || []), ...aliases])] } : doc;
    });
  const materialCosts = JSON.parse(fs.readFileSync(path.join(root, 'site/materials.json'), 'utf8'));
  const directoryData = searchDirectory({ games, kinds: searchKinds, entries: searchEntries, hrefFor, nameFor, guides,
    imageFor: representativeImage, gear: searchGear, modes: require('./endgame.json'),
    codes:searchCodes, partySearch, materials:require('./materials.js').materialDirectory(materialCosts) });
  write('site/' + searchScript, '// Generated by site/build.cjs.\nwindow.ArchiveDirectory = ' + JSON.stringify(directoryData) + ';\n');
  writeHome();

  const cards = require('./search-card.js')(directoryData);
  const rows = searchEntries.map(searchRow);
  write('search/index.html', layout({
    title: '자료 검색',
    description: '캐릭터와 장비, 파티, 진행 중인 일정과 앞으로 6주간의 일정, 게임 도구를 검색하세요.',
    canonicalPath: 'search/index.html',
    catalogGame: 'search',
    ogImage: 'site/raccoon.png',
    prefix: '../',
    active: 'search',
    body: `
      <div class="page-heading">
        <h1>자료 검색</h1>
      </div>
      <section data-catalog class="search-page">
        <h2 class="sr-only">검색 결과</h2>
        <form class="search-box" role="search" data-search-form>
          <label class="sr-only" for="archive-query">자료 검색</label>
          <input id="archive-query" name="q" type="search" placeholder="캐릭터·장비·일정·도구" maxlength="120" data-query>
          <button type="submit">검색</button>
        </form>
        <div class="search-filters">
          <label>게임<select data-game-filter>
              <option value="">모든 게임</option>${gameOptions}
            </select></label>
          <label>종류<select data-type-filter>
              <option value="">모든 자료</option>${kindOptions}<option value="equipment">장비</option><option value="schedule">일정 · 6주</option>
            </select></label>
        </div>
        <script type="application/json" data-search-events>${JSON.stringify(currentEvents).replace(/</g, '\\u003c')}</script>
        <div data-search-start hidden>
          <div class="search-recent" data-search-recent></div>
          <nav class="draw-switch game-picker" aria-label="게임 자료실">${games.map(g =>
            `<a href="../games/${g.id}/index.html" data-search-link aria-label="${escape(g.name)}"><img src="../${escape(g.image)}" alt="" width="28" height="28">${escape(g.compact || g.name)}</a>`).join('')}</nav>
        </div>
        <div data-search-leading></div>
        <p class="result-count" data-count role="status">자료 ${searchEntries.length}개</p>
        <script type="application/json" data-search-parties>${JSON.stringify(partySearch).replace(/</g, '\\u003c')}</script>
        <div class="doc-grid">${rows.slice(0,20).map(row => cards.markup(cards.record(row))).join('')}</div>
        <script type="application/json" data-next-entries>${JSON.stringify(rows.slice(20)).replace(/</g, '\\u003c')}</script>
        <script type="application/json" data-search-gear-tokens>${JSON.stringify(gearTokens.values).replace(/</g, '\\u003c')}</script>
        <button class="small-action search-more" data-search-more type="button" hidden>더 보기</button>
        <div class="empty-state" data-empty hidden>
          <img class="empty-raccoon" src="../site/raccoon.png" alt="" width="62" height="81" loading="lazy">
          <h2>검색 결과가 없어요</h2>
          <p>캐릭터 이름을 짧게 입력하거나 다른 게임·종류를 선택해 주세요.</p>
          <div data-search-recover></div>
          <button class="button" type="button" data-clear>검색 조건 지우기</button>
        </div>
      </section>`,
  }));

  for (const tool of archiveTools.filter(item => item.render)) {
    const prefix = '../../';
    write(tool.href, layout({
      title: tool.title, description: tool.summary, canonicalPath: tool.href, ogImage: tool.images[0],
      prefix, active: 'tools', catalogGame: tool.game,
      body: tool.render({ profiles, assets, docs, escape, prefix, partyGroups, games, catalogs, hsrRoster, zzzRoster, calendar,
        materialCosts: tool.module === 'materials' && materialCosts,
        finders: new Map(archiveTools.filter(t => t.partyData).map(t => [t.game, t.partyData])),
        finder: archiveTools.find(t => t.game === tool.game && t.module === 'my-parties')?.partyData }),
    }));
  }

  for (const [href, goals] of guideGoals) if (statPages[href]) statPages[href].push(goals);
  writeDirectory();

  const sitemapPaths = [
    '',
    'search/index.html', 'tools/index.html',
    ...archiveTools.map(tool => tool.href),
    ...games.map(game => `games/${game.id}/index.html`),
    bossAtlasPath, ...bossEntries.map(entry => entry.href),
    bangbooCatalogPath, ...bangbooSearchEntries.map(entry => entry.href),
    ...agentEntries.map(entry => entry.href),
    ...extraEntries.map(doc => doc.href),
    ...endgameEntries.map(doc => doc.href),
    ...docs.filter(doc => !groupedParties.has(doc.id)).map(doc => `guides/${doc.id}/index.html`),
    ...partyGroups.map(group => `guides/${group.id}/index.html`),
  ];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPaths.map(relative => `  <url><loc>${escape(new URL(relative, SITE_ORIGIN).href)}</loc></url>`).join('\n')}\n</urlset>\n`;
  write('sitemap.xml', sitemapXml);
  return { documents: docs.length, games: games.length };
}

module.exports = { buildArchive, games };
