const fs = require('node:fs');
const path = require('node:path');
const { characterClassification } = require('./character-catalog.cjs');

const rankLabels = { S: 'S급', A: 'A급', '∞': '전용 등급 (∞)' };
const catalogAssetKinds = ['ranks', 'elements', 'specialties', 'bosses', 'agents', 'announcedAgents', 'engines', 'discs', 'bangboos', 'factions'];

function catalogAssetPath(catalogAssets, kind, value) {
  const asset = catalogAssets?.[kind]?.[value];
  return typeof asset === 'string' ? asset : asset?.path;
}

function loadCatalogAssets(root) {
  const file = path.join(root, 'site/zzz-catalog-assets.json');
  if (!fs.existsSync(file)) return {};
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  const directories = new Map();
  function existsWithCase(relative) {
    if (!/^site\/assets\/.+\.(?:avif|webp|png|jpe?g|svg)$/i.test(relative) || /[\\?#]/.test(relative) || path.posix.normalize(relative) !== relative) return false;
    let dir = root;
    for (const segment of relative.split('/')) {
      if (!directories.has(dir)) directories.set(dir, new Set(fs.readdirSync(dir)));
      if (!directories.get(dir).has(segment)) return false;
      dir = path.join(dir, segment);
    }
    return fs.statSync(dir).isFile();
  }
  for (const kind of catalogAssetKinds) {
    for (const value of Object.keys(catalog[kind] || {})) {
      const relative = catalogAssetPath(catalog, kind, value);
      if (typeof relative !== 'string' || !existsWithCase(relative)) {
        throw new Error('젠레스 이미지 파일을 확인해 주세요. ' + kind + '/' + value + ' → ' + relative);
      }
    }
  }
  return catalog;
}

function zzzIcon(kind, value, { catalogAssets, prefix = '', escape, label = rankLabels[value] || value, fallback = true, decorative = false }) {
  if (!value) return '';
  const assetPath = catalogAssetPath(catalogAssets, kind, value);
  if (!assetPath && !fallback) return '';
  const accessible = decorative ? 'aria-hidden="true"' : `role="img" aria-label="${escape(label)}" title="${escape(label)}"`;
  return `<span class="zzz-icon zzz-icon--${kind}" data-zzz-icon-value="${escape(value)}" ${accessible}>${assetPath
    ? `<img src="${prefix}${escape(assetPath)}" alt="" width="20" height="20" decoding="async">`
    : `<span aria-hidden="true">${escape(value)}</span>`}</span>`;
}

function agentClassification(agent, { showRankLabel = false, ...options }) {
  const { escape } = options;
  const decorative = { ...options, fallback: false, decorative: true };
  const rank = !agent.rank ? '' : showRankLabel
    ? zzzIcon('ranks', agent.rank, decorative) + `<span class="character-rank-label">${escape(rankLabels[agent.rank] || agent.rank)}</span>`
    : zzzIcon('ranks', agent.rank, options);
  const traits = [
    { category: '속성', label: agent.element, icon: zzzIcon('elements', agent.element, decorative) },
    { category: '특성', label: agent.specialty, icon: zzzIcon('specialties', agent.specialty, decorative) },
  ].filter(trait => trait.label);
  return characterClassification({ rank, traits, reserveRank: !showRankLabel }, escape);
}

function zzzCatalogTabs({ active, prefix = '', interactive = false }) {
  const items = [
    ['agents', '에이전트 도감', 'games/zzz/index.html?view=agents'],
    ['bosses', '보스 도감', 'games/zzz/bosses/index.html'],
    ['bangboo', '방부 도감', 'games/zzz/bangboo/index.html'],
    ['guide', '입문 가이드', 'games/zzz/index.html?view=guide'],
  ];
  return `<nav class="filter-chips catalog-tabs zzz-catalog-tabs" aria-label="자료 종류">${items.map(([key, title, path]) => {
    const current = key === active;
    const [name, suffix] = title.split(' ');
    const label = `<span>${name}<span class="zzz-tab-suffix"> ${suffix}</span></span>`;
    return interactive && (key === 'agents' || key === 'guide')
      ? `<button type="button" data-zzz-catalog-tab="${key}" aria-label="${title}" data-view="${key}" aria-controls="catalog-${key}" aria-pressed="${current}">${label}</button>`
      : `<a data-zzz-catalog-tab="${key}" aria-label="${title}" href="${prefix}${path}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
  }).join('')}</nav>`;
}

module.exports = { agentClassification, catalogAssetKinds, catalogAssetPath, loadCatalogAssets, rankLabels, zzzCatalogTabs, zzzIcon };
