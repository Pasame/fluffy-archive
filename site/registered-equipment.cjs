const { renderEquipmentPage } = require('./equipment.cjs');

const types = {
  genshin: { weapon: '무기', set: '성유물' },
  wuwa: { weapon: '무기', set: '화음 이펙트', echo: '에코' },
  nte: { weapon: '아크', cartridge: '카트리지' },
  silverpalace: { weapon: '동기', set: '장비', epiphany: '깨달음', catalyst: '촉매제' },
};
const compare = new Intl.Collator('ko', { numeric: true }).compare;
const fileStem = url => url.split('/').at(-1).replace(/\.[^.]+$/, '');

// Read the same validated pieces and build IDs that render the character page.
// A two-piece set may start at a different slot on a different character.
function registeredEquipmentIndex(game, catalog, prefix = '') {
  const categories = types[game];
  const characters = {};
  const items = new Map();
  for (const weapon of catalog.unassignedWeapons) {
    const id = 'weapon-' + weapon.id;
    items.set(id, { id, kind: 'weapon', name: weapon.name, image: prefix + weapon.image,
      detail: weapon.rank + ' · ' + weapon.weaponClass, effect: weapon.effect,
      aliases: new Set([weapon.weaponClass]), matches: new Map() });
  }
  for (const person of catalog.roster) {
    if (!person.weapons.length && !person.builds.length && !person.equipmentGroups.length) continue;
    const { id: character, name, portrait } = person;
    characters[character] = { id: character, name, image: prefix + portrait,
      href: prefix + `games/${game}/characters/${character}/index.html` };

    function add(kind, key, source, detail, aliases, recommendation, main = false) {
      const id = kind + '-' + key;
      if (!items.has(id)) items.set(id, { id, kind, name: source.name, image: prefix + source.image, detail,
        aliases: new Set(), matches: new Map() });
      const item = items.get(id);
      if (source.name !== item.name || item.detail !== detail || (game === 'silverpalace' && item.image !== prefix + source.image)) {
        throw new Error(`장비 불일치: ${game}/${id}`);
      }
      for (const alias of aliases) if (alias && alias !== item.name) item.aliases.add(alias);
      if (!item.matches.has(character)) item.matches.set(character, { character, recommendations: [], mains: [] });
      const match = item.matches.get(character);
      (main ? match.mains : match.recommendations).push(recommendation);
    }

    const perCharacter = game === 'genshin' || game === 'silverpalace';
    for (const weapon of person.weapons) {
      const kind = game === 'silverpalace' ? person.classification.path?.label : !perCharacter && weapon.kind;
      add('weapon', weapon.id, weapon, [weapon.rank, kind].filter(Boolean).join(' · '), [kind],
        { name: perCharacter ? weapon.kind : weapon.name, detail: weapon.refinement, suffix: `?weapon=${weapon.id}#weapons` });
    }
    for (const group of person.equipmentGroups) {
      if (!categories[group.id]) throw new Error(`장비 분류 확인: ${game}/${group.id}`);
      for (const item of group.items) {
        add(group.id, item.id, item, '', [], { name: item.name, detail: item.detail, suffix: `#${group.id}-${item.id}` });
      }
    }
    for (const build of person.builds) {
      const suffix = `?build=${build.id}#equipment`;
      const label = [build.echoPattern, build.usage || build.name].filter(Boolean).join(' · ');
      if (game === 'nte') {
        const [cartridge] = build.slots;
        add('cartridge', fileStem(cartridge.image), cartridge, '', [], { name: build.name, detail: cartridge.mainStat, suffix });
        continue;
      }
      let offset = 0;
      for (const part of build.name.split(' + ')) {
        const set = part.match(/^(.+) (\d+)세트$/);
        if (!set) continue;
        const [, title, count] = set;
        const pieces = game === 'wuwa'
          ? build.slots.filter(slot => !slot.harmony || slot.harmony === title)
          : build.slots.slice(offset, offset + Number(count));
        offset += Number(count);
        if (pieces.length !== Number(count)) throw new Error(`세트 수량 확인: ${game}/${character}/${part}`);
        const key = game === 'silverpalace' ? build.id :
          game === 'genshin' ? fileStem(pieces[0].image).split('-')[0] : title.replaceAll(' ', '-');
        add('set', key, { name: title, image: pieces[0].image }, '',
          game === 'wuwa' ? [part, build.echoPattern] : [part, ...pieces.map(piece => piece.name)],
          { name: label, detail: game === 'wuwa' ? `${count}세트 · 메인 ${build.slots[0].name}` : '', suffix });
      }
      if (game === 'wuwa') build.slots.forEach((slot, index) => {
        add('echo', fileStem(slot.image), slot, slot.cost + '코', [],
          { name: label, detail: (index === 0 ? '메인' : '서브 예시') + ' · ' + slot.mainStat, suffix }, index === 0);
      });
    }
  }
  const order = Object.keys(categories);
  return { categories, characters, items: [...items.values()]
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || compare(a.name, b.name))
    .map(item => ({ ...item, aliases: [...item.aliases], matches: [...item.matches.values()]
      .sort((a, b) => Number(!!b.mains.length) - Number(!!a.mains.length) || compare(characters[a.character].name, characters[b.character].name))
      .map(({ character, mains, recommendations }) => ({ character, recommendations: [...mains, ...recommendations] })) })) };
}

function registeredEquipmentTools(games, catalogs) {
  const hasEquipment = catalog => catalog?.unassignedWeapons.length ||
    catalog?.roster.some(row => row.builds.length || row.weapons.length || row.equipmentGroups.length);
  return games.filter(g => types[g.id] && hasEquipment(catalogs.get(g.id))).map(game => {
    const tags = Object.values(types[game.id]);
    const summary = tags.join('·') + ' → 추천 캐릭터';
    return { id: game.id + '-equipment', game: game.id, title: game.name + ' 장비 역검색', hubHint: tags.join('·'),
      summary, tags: [...tags, '장비 역검색'], images: [game.image], module: 'equipment',
      render: ({ prefix, escape }) => renderEquipmentPage({
        data: registeredEquipmentIndex(game.id, catalogs.get(game.id), prefix), escape, description: summary,
        gameHref: prefix + 'games/' + game.id + '/index.html', gameLabel: game.name + ' 자료실',
      }),
    };
  });
}
module.exports = { registeredEquipmentIndex, registeredEquipmentTools };
