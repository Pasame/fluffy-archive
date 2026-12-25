const pickups = require('./calendar-pickups.json');
const upcomingCones = require('./hsr-upcoming-assets.json').cones;
const kinds = { hsr: 'cone', zzz: 'engine', nte: 'weapon', wuwa: 'weapon', genshin: 'weapon', silverpalace: 'weapon' };
const plain = name => name.normalize('NFKC').replace(/[「」『』\s]/g, '');

// Check the ID against the actual per-game reverse lookup. Similar spelling
// alone is not evidence of a recommendation, a build, or compatibility.
function pickupPreviews(game, data, { events = [], prefix = '', validate = false }) {
  const kind = kinds[game];
  const index = new Map(data.items.map(item => [item.id, item]));
  const previews = new Map();
  for (const event of events) {
    if (event.type !== 'gacha' || event.game !== game) continue;
    for (const row of pickups[event.id] || []) {
      const id = row.equipmentId;
      if (!id) continue;
      const item = index.get(id);
      if (validate) {
        const name = plain(row.name);
        const known = item?.kind === kind && plain(item.name) === name &&
          (game !== 'hsr' || item.image === prefix + row.image);
        const cone = game === 'hsr' && upcomingCones[id.slice(kind.length + 1)];
        const pending = row.pickupOnly === true && !item && row.image && row.sourceUrl &&
          (game !== 'hsr' || (cone?.name === row.name && cone.path === row.image)) &&
          !data.items.some(entry => entry.kind === kind && plain(entry.name) === name);
        if (!id.startsWith(kind + '-') || !/^[a-z0-9-]+$/.test(id) || row.agentId || row.characterId ||
            (row.pickupOnly ? !pending : !known) || (previews.has(id) && previews.get(id).name !== row.name)) {
          throw new Error('픽업 장비 확인 · ' + event.id + ' / ' + id + ' / ' + row.name);
        }
      }
      if (row.pickupOnly && !item) {
        previews.set(id, { id, kind, name: row.name, image: prefix + row.image, matches: [],
          pickupOnly: true, detail: '픽업 정보만', ...(game === 'hsr' && { rarity: row.rarity }) });
      }
    }
  }
  return [...previews.values()];
}

module.exports = { pickupPreviews };
