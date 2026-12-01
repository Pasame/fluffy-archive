const fs = require('node:fs');
const path = require('node:path');

const rankLabels = { S: 'S급', A: 'A급', '∞': '전용 등급 (∞)' };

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
  for (const kind of ['ranks', 'elements', 'specialties', 'bosses', 'agents', 'engines', 'discs', 'bangboos']) {
    for (const value of Object.keys(catalog[kind] || {})) {
      const relative = catalogAssetPath(catalog, kind, value);
      if (typeof relative !== 'string' || !existsWithCase(relative)) {
        throw new Error('젠레스 이미지 파일을 확인해 주세요. ' + kind + '/' + value + ' → ' + relative);
      }
    }
  }
  return catalog;
}

function zzzIcon(kind, value, { catalogAssets, prefix = '', escape, label = rankLabels[value] || value, fallback = true }) {
  if (!value) return '';
  const assetPath = catalogAssetPath(catalogAssets, kind, value);
  if (!assetPath && !fallback) return '';
  return `<span class="zzz-icon zzz-icon--${kind}" data-zzz-icon-value="${escape(value)}" role="img" aria-label="${escape(label)}" title="${escape(label)}">${assetPath
    ? `<img src="${prefix}${escape(assetPath)}" alt="" width="20" height="20" decoding="async">`
    : `<span aria-hidden="true">${escape(value)}</span>`}</span>`;
}

function agentMetaIcons(agent, options) {
  const { showLabels = false, escape } = options;
  const metadata = [
    ['ranks', agent.rank, rankLabels[agent.rank] || agent.rank, ''],
    ['elements', agent.element, agent.element, '속성 '],
    ['specialties', agent.specialty, agent.specialty, '특성 '],
  ];
  const icons = metadata.map(([kind, value, name, category]) => {
    const icon = zzzIcon(kind, value, { ...options, label: category + name, fallback: showLabels ? false : options.fallback });
    if (!showLabels || !value) return icon;
    return `<span class="zzz-meta-entry">${icon ? `<span aria-hidden="true">${icon}</span>` : ''}<span class="zzz-meta-label">${category ? `<span class="sr-only">${category}</span>` : ''}${escape(name)}</span></span>`;
  }).join('');
  return `<span class="zzz-meta-icons${showLabels ? ' zzz-meta-icons--labeled' : ''}">${icons}</span>`;
}

function zzzCatalogTabs({ active, prefix = '', interactive = false }) {
  const items = [
    ['agents', '에이전트 도감', 'games/zzz/index.html?view=agents'],
    ['bosses', '보스 도감', 'games/zzz/bosses/index.html'],
    ['guide', '입문 가이드', 'games/zzz/index.html?view=guide'],
  ];
  return `<nav class="filter-chips catalog-tabs zzz-catalog-tabs" aria-label="자료 종류">${items.map(([key, title, path]) => {
    const current = key === active;
    return interactive && key !== 'bosses'
      ? `<button type="button" data-zzz-catalog-tab="${key}" data-view="${key}" aria-controls="catalog-${key}" aria-pressed="${current}">${title}</button>`
      : `<a data-zzz-catalog-tab="${key}" href="${prefix}${path}"${current ? ' aria-current="page"' : ''}>${title}</a>`;
  }).join('')}</nav>`;
}

module.exports = { agentMetaIcons, catalogAssetPath, loadCatalogAssets, rankLabels, zzzCatalogTabs, zzzIcon };
