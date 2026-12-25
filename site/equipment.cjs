const { coneDisplay } = require('./cone-labels.cjs');
const { cones } = require('./cone-labels.json');
const { characterRarityStars } = require('./character-catalog.cjs');
const { pickupPreviews } = require('./calendar-gear.cjs');
const categories = { cone: '광추', cavern: '동굴 유물', planar: '차원 장신구' };
const aliases = {
  'cone-21018': ['댄댄댄', 'DDD'],
  'cavern-110': ['매 세트', '매셋'],
  'planar-308': ['바커공'],
};
const byName = (a, b) => a.name.localeCompare(b.name, 'ko') || a.id.localeCompare(b.id);

function equipmentIndex({ profiles, assets, docs, prefix }) {
  const guideIds = new Set(docs.filter(doc => doc.game === 'hsr' && doc.kind === 'character').map(doc => doc.id));
  const characters = {};
  const byId = new Map();

  function add(profile, kind, assetId, recommendation) {
    const id = `${kind}-${assetId}`;
    let item = byId.get(id);
    if (!item) {
      const asset = kind === 'cone' ? assets.cones[assetId] : assets.relicSets[assetId];
      const image = kind === 'cone' ? asset?.path : asset?.pieces?.[kind === 'cavern' ? 'head' : 'sphere'];
      if (!asset?.name || !image) throw new Error(`Missing equipment asset: ${id}`);
      item = { id, kind, name: asset.name, image: prefix + image, aliases: aliases[id], matches: new Map() };
      if (kind === 'cone') {
        const { owner, rarity } = cones[assetId];
        item.weaponType = profile.path;
        item.rarity = rarity;
        if (owner) item.owner = owner;
        item.detail = owner ? owner + ' 전광' : '공용';
      }
      byId.set(id, item);
    }
    // Show same-path guides only when all confirmed users agree on the path.
    if (kind === 'cone' && item.weaponType !== profile.path) delete item.weaponType;
    if (!item.matches.has(profile.id)) item.matches.set(profile.id, []);
    item.matches.get(profile.id).push(recommendation);
  }

  for (const profile of profiles) {
    if (!guideIds.has(profile.id)) continue;
    const image = assets.characters[profile.characterId]?.path;
    if (!image) throw new Error(`Missing equipment result portrait: ${profile.id}`);
    const href = `${prefix}guides/${profile.id}/index.html`;
    characters[profile.id] = { id: profile.id, name: profile.name, image: prefix + image, href,
      aliases: docs.find(doc => doc.id === profile.id)?.searchAliases, weaponType: profile.path, buildSlots: {} };

    for (const cone of profile.cones) {
      const { ownership, refinementLabel } = coneDisplay(cone, profile.name);
      const detail = [ownership, refinementLabel].filter(Boolean).join(' · ');
      add(profile, 'cone', cone.id, { name: cone.short, detail, suffix: `?cone=${encodeURIComponent(cone.id)}#cones` });
    }

    const buildParameter = profile.targetBuilds ? 'build' : 'relic';
    const builds = profile.targetBuilds || profile.relicBuilds.map(relicBuild => ({ id: relicBuild.id, name: relicBuild.name, relicBuild }));
    for (const build of builds) {
      const relic = build.relicBuild || profile.relicBuilds.find(item => item.id === build.relicBuildId);
      if (!relic) throw new Error(`Missing build equipment: ${profile.id}/${build.id}`);
      const suffix = build.id ? `?${buildParameter}=${encodeURIComponent(build.id)}#relics` : '#relics';
      const variable = { body: '몸통', feet: '신발', sphere: '구체', rope: '매듭' };
      characters[profile.id].buildSlots[suffix] = Object.entries(variable)
        .filter(([slot]) => relic.mainStats?.[slot]).map(([slot, name]) => [name, relic.mainStats[slot]]);
      for (const set of relic.cavernSets) {
        add(profile, 'cavern', set.id, { name: build.name, detail: `${set.pieces}세트`, suffix });
      }
      add(profile, 'planar', relic.planarSet, { name: build.name, detail: '2세트', suffix });
    }
  }

  const items = [...byId.values()].sort(byName).map(item => ({
    ...item,
    matches: [...item.matches].sort(([a], [b]) => byName(characters[a], characters[b]))
      .map(([character, recommendations]) => ({ character, recommendations })),
  }));
  return { categories, characters, items };
}

function equipmentPage({ profiles, assets, docs, escape, prefix, calendar }) {
  const data = equipmentIndex({ profiles, assets, docs, prefix });
  return renderEquipmentPage({ game: 'hsr', prefix, calendar, data, escape, gameHref: prefix + 'games/hsr/index.html', gameLabel: '스타레일 자료실',
    description: '붕괴: 스타레일 장비를 골라 추천 캐릭터와 육성 세팅을 찾아보세요.' });
}

function renderEquipmentPage({ game, prefix, calendar, data, escape, gameHref, gameLabel, description, resultLabel = '추천 캐릭터' }) {
  const { categories } = data;
  const previews = game ? pickupPreviews(game, data, { events: calendar?.events, prefix }) : [];
  const hasOwner = data.items.some(item => item.owner);
  const notices = new Map(data.items
    .filter(item => !item.matches.some(row => !data.characters[row.character].status))
    .map(item => [item.id, item.matches.length ? '미출시 정보만' : '효과만 확인']));
  const recommendationLabel = Object.values(data.characters).some(person => person.status)
    ? `출시 ${resultLabel.replace(/^추천 /, '')} 추천만` : '추천이 있는 장비만';
  const placeholder = ['장비명', data.items.some(item => item.aliases?.length) && '별칭', hasOwner && '주인'].filter(Boolean).join(' · ');
  const filterButtons = Object.entries(categories).map(([kind, label]) =>
    `<button type="button" data-equipment-filter="${escape(kind)}" aria-pressed="false">${escape(label)}</button>`).join('');
  const options = [...data.items, ...previews].map(item => `
    <li${item.pickupOnly ? ' hidden' : ''}><button type="button" data-equipment-${item.pickupOnly ? 'preview' : 'item'}="${escape(item.id)}" aria-pressed="false">
      <img src="${escape(item.image)}" width="44" height="44" alt="" loading="lazy">
      <span>${escape(item.name)}<small>${item.rarity ? characterRarityStars(item.rarity) + ' ' : ''}${escape([categories[item.kind], item.detail].filter(Boolean).join(' · '))}</small>${item.owner ? '<small class="owner-tag" hidden>전용</small>' : ''}${notices.has(item.id) ? `<small class="effect-tag">${notices.get(item.id)}</small>` : ''}</span>
    </button></li>`).join('');

  return `<div class="equipment-page" data-equipment-tool>
    <header class="page-heading">
      <a class="back-link" data-catalog-return href="${escape(gameHref)}">← ${escape(gameLabel)}</a>
      <h1>장비 역검색</h1>
      <p>${escape(description)}</p>
    </header>
    <div class="equipment-layout">
      <section class="equipment-picker" aria-labelledby="equipment-picker-title">
        <h2 id="equipment-picker-title">장비 선택</h2>
        <form class="search-box" role="search" data-equipment-search>
          <label class="sr-only" for="equipment-query" data-equipment-query-label>${escape(placeholder)}</label>
          <input type="search" id="equipment-query" name="q" data-equipment-query placeholder="${escape(placeholder)}" maxlength="80" autocomplete="off">
          <button type="submit">검색</button>
        </form>
        <div class="filter-chips" role="group" aria-label="장비 분류">${filterButtons}</div>
        <div class="gear-scopes">
          <label class="gear-recommended"><input type="checkbox" data-equipment-by-character aria-label="${escape(resultLabel)}로 검색"> ${escape(resultLabel.replace(/^추천 /, ''))} 검색</label>
          ${notices.size ? `<label class="gear-recommended"><input type="checkbox" data-equipment-recommended> ${escape(recommendationLabel)}</label>` : ''}
        </div>
        <div class="equipment-picker-meta">
          <p role="status" data-equipment-count>장비 ${data.items.length}개</p>
          <button type="button" data-equipment-reset hidden>조건 지우기</button>
        </div>
        <p class="equipment-empty" data-equipment-empty hidden>장비를 찾지 못했어요. 이름을 짧게 입력하거나 분류를 바꿔 보세요.</p>
        <div class="equipment-empty" data-equipment-excluded hidden>
          <span role="status" data-equipment-reasons></span>
          <button type="button" class="text-link" data-equipment-unlimit>추천 필터 해제</button>
        </div>
        <ul class="equipment-options" data-equipment-options>${options}</ul>
      </section>
      <section class="equipment-results" data-equipment-results aria-labelledby="equipment-results-title">
        <div class="equipment-results-header">
          <div class="equipment-current">
            <img data-equipment-portrait alt="" width="44" height="44" hidden>
            <h2 id="equipment-results-title" tabindex="-1" data-equipment-results-title>${escape(resultLabel)}</h2>
          </div>
          <button type="button" data-equipment-return hidden>선택한 장비로 돌아가기</button>
        </div>
        <p role="status" data-equipment-result-count>장비를 선택해 주세요.</p>
        ${categories.cartridge ? `<details class="gear-extra" data-equipment-reassign hidden>
          <summary>같은 아크 재배치</summary>
          <div class="gear-arc-picks">
            <label>유지할 캐릭터<select data-arc-keep></select></label>
            <label>교체할 캐릭터<select data-arc-move></select></label>
            <label>대체 아크<select data-arc-next></select></label>
          </div>
          <div class="gear-arc-change" data-arc-change role="status"></div>
        </details>` : ''}
        <ul class="equipment-matches" data-equipment-matches></ul>
        <details class="gear-extra" data-equipment-upcoming hidden><summary></summary><ul class="equipment-matches"></ul></details>
        <details class="gear-extra" data-equipment-compatible hidden><summary></summary><ul class="gear-compatible-list"></ul></details>
      </section>
    </div>
    <script type="application/json" data-equipment-data>${JSON.stringify({ ...data, ...(previews.length && { pickupPreviews: previews }), ...(resultLabel !== '추천 캐릭터' && { resultLabel }) }).replace(/</g, '\\u003c')}</script>
  </div>`;
}

module.exports = { equipmentIndex, equipmentPage, renderEquipmentPage };
