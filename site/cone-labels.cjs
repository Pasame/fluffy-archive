const coneLabels = require('./cone-labels.json').cones;

function coneDisplay(cone, characterName) {
  const metadata = coneLabels[cone.id];
  if (![3, 4, 5].includes(metadata?.rarity)) throw new Error(`Missing cone rarity: ${cone.id}`);
  const { owner, rarity } = metadata;
  const ownership = owner ? `${owner === characterName ? '(전광)' : '(대체)'} ${owner} 광추` : '';
  const refinement = cone.tag.match(/([1-5])\s*(?:중첩|재)/)?.[1];
  const refinementLabel = refinement && !(rarity === 5 && refinement === '1') ? `${refinement}재` : '';
  return { rarity, ownership, refinementLabel };
}

module.exports = { coneDisplay };
