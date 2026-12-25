const { renderEquipmentPage } = require('./equipment.cjs');

const types = {
  genshin: { weapon: '무기', set: '성유물' },
  wuwa: { weapon: '무기', set: '화음 이펙트', echo: '에코' },
  nte: { weapon: '아크', cartridge: '카트리지' },
  silverpalace: { weapon: '동기', set: '장비', epiphany: '깨달음', catalyst: '촉매제' },
};
const compare = new Intl.Collator('ko', { numeric: true }).compare;
const fileStem = url => url.split('/').at(-1).replace(/\.[^.]+$/, '');

// Arc compatibility uses the character's Arc type, never their element or role.
// https://thegameswiki.com/nte/wiki/arcs-and-weapons
// https://www.prydwen.gg/neverness-to-everness/arcs
// The Korean types, modules and target values are sourced per profile in nte.json.
const arcLabels = { solid: '고체', liquid: '액체', gas: '기체', plasma: '플라스마', combination: '결합' };
function addArcCompatibility(catalog, characters, items, prefix) {
  const classes = new Map();
  const arcTypes = new Map();
  for (const person of catalog.roster) {
    const type = person.classification?.path;
    const profile = characters[person.id];
    if (!profile || person.releaseStatus !== 'released' || !person.sources?.length
      || !type || !Object.hasOwn(arcLabels, type.id) || arcLabels[type.id] !== type.label) continue;
    classes.set(person.id, type.label);
    for (const weapon of person.weapons) {
      if (weapon.kind === type.label + ' 아크' && weapon.sources?.length) arcTypes.set('weapon-' + weapon.id, type.label);
    }
    profile.consoleBuilds = person.builds.flatMap(build => {
      const cartridge = build.slots.find(row => row.id === 'cartridge');
      const modules = build.slots.find(row => row.id === 'modules');
      if (!cartridge || !modules || !build.sources?.length) return [];
      const stats = !!build.targetStats?.some(row => row.sources?.length &&
        [row.recommended, row.final].some(value => value && value !== '—'));
      return [{ id: build.id, name: build.name, cartridge: cartridge.name,
        image: prefix + cartridge.image, modules: modules.name, stats }];
    });
  }
  const released = [...classes.keys()].sort((a, b) => compare(characters[a].name, characters[b].name));
  for (const weapon of catalog.unassignedWeapons) {
    if (weapon.sources?.length && Object.values(arcLabels).includes(weapon.weaponClass)) {
      arcTypes.set('weapon-' + weapon.id, weapon.weaponClass);
    }
  }
  for (const [id, type] of arcTypes) {
    const item = items.get(id);
    if (!item || [...item.matches.keys()].some(character => classes.get(character) !== type)) continue;
    // Keep the existing recommendation index and its counts entirely separate.
    item.compatible = released.filter(character => classes.get(character) === type && !item.matches.has(character));
  }
}

// Read the same validated pieces and build IDs that render the character page.
// A two-piece set may start at a different slot on a different character.
function registeredEquipmentIndex(game, catalog, prefix = '') {
  const categories = types[game];
  const characters = {};
  const people = new Map(catalog.roster.map(person => [person.id, person]));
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
    characters[character] = { id: character, name, aliases: person.aliases, image: prefix + portrait, buildSlots: {},
      ...(person.releaseStatus === 'upcoming' && { status: [person.releaseVersion, '미출시'].filter(Boolean).join(' ') }),
      ...(['genshin', 'wuwa'].includes(game) && { weaponType: person.classification.path?.label }),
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

    for (const weapon of person.weapons) {
      const kind = ['silverpalace', 'genshin'].includes(game) ? person.classification.path?.label : weapon.kind;
      const owner = people.get(weapon.ownerId);
      const reason = game === 'wuwa' && weapon.detail?.startsWith('Lv.90 부가 능력치 · ')
        ? weapon.detail.slice('Lv.90 부가 능력치 · '.length) + ' (Lv.90)' : weapon.reason;
      const use = owner ? (owner.id === character ? '전용' : '대체')
        : ['genshin', 'silverpalace'].includes(game) ? weapon.kind : '추천';
      add('weapon', weapon.id, weapon, [weapon.rank, kind, owner && owner.name + ' 전용'].filter(Boolean).join(' · '), [kind],
        { name: reason, detail: [use, weapon.refinement].filter(Boolean).join(' · '), suffix: `?weapon=${weapon.id}#weapons` });
      const item = items.get('weapon-' + weapon.id);
      if (owner) Object.assign(item, { owner: owner.name, ownerAliases: owner.aliases });
      if (characters[character].weaponType === kind) item.weaponType = kind;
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
      characters[character].buildSlots[suffix] = build.slots.map((slot, index) => {
        const name = game === 'wuwa' ? `${index === 0 ? '메인 · ' : ''}${slot.cost}코 ${slot.name}`
          : game === 'nte' ? slot.label : `${slot.label} · ${slot.name}`;
        return [name, game === 'nte' ? slot.name : slot.mainStat.replace(/\s*\n\s*/g, ' · '), prefix + slot.image];
      });
      if (game === 'nte') {
        const cartridge = build.slots.find(slot => slot.id === 'cartridge');
        if (!cartridge) continue;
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
  if (game === 'nte') addArcCompatibility(catalog, characters, items, prefix);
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
      render: ({ prefix, escape, calendar }) => renderEquipmentPage({
        game: game.id, prefix, calendar,
        data: registeredEquipmentIndex(game.id, catalogs.get(game.id), prefix), escape, description: summary,
        gameHref: prefix + 'games/' + game.id + '/index.html', gameLabel: game.name + ' 자료실',
      }),
    };
  });
}
module.exports = { registeredEquipmentIndex, registeredEquipmentTools };
