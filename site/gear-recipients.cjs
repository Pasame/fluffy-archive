// Derive the short list from the reverse index. "Can equip" and unconfirmed
// users are never recommendations. The same item can belong to several builds.
function collectGearPeers(byPath, game, { items, characters }) {
  for (const { id, name, matches } of items) {
    const released = matches.filter(m => !characters[m.character].status && m.recommendations.length);
    if (!released.length) continue;
    for (const { character, recommendations } of matches) {
      const other = released.filter(m => m.character !== character);
      if (!other.length) continue;
      const path = characters[character].href;
      if (!byPath.has(path)) byPath.set(path, { game, people:{}, items:[] });
      const record = byPath.get(path);
      const faces = other.slice(0, 3).map(({ character:key, recommendations:choices }) => {
        const { name, image, href } = characters[key];
        record.people[key] = [name, image, href];
        return [key, choices[0].suffix];
      });
      const builds = [...new Set(recommendations.map(r => r.suffix))];
      record.items.push({ id, name, builds, faces, more:other.length - faces.length });
    }
  }
}
module.exports = { collectGearPeers };
