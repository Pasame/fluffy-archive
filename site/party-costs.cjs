const { characters } = require('./hsr-roster.json');
const { cones } = require('./cone-labels.json');
const { exchange, offBanner } = require('./party-costs.json');
const profiles = require('./profiles.json');

const roster = new Map(characters.map(character => [character.id, character]));
const zeroCostFiveStars = new Set([...exchange, ...offBanner].flatMap(update => update.characters));
const exchangeCones = new Set(exchange.flatMap(update => update.cones));
const signatures = new Map(Object.entries(cones).filter(([, cone]) => cone.rarity === 5 && cone.owner).map(([id, cone]) => [cone.owner, id]));
const signatureByCharacter = new Map(profiles.map(profile => [profile.characterId, signatures.get(profile.name)]));

function characterCost(id, eidolon = 0) {
  const character = roster.get(id);
  if (!character || !Number.isInteger(eidolon) || eidolon < 0 || eidolon > 6) throw new RangeError(`Unknown character or eidolon: ${id}/${eidolon}`);
  if (character.rarity === 4 || character.name.startsWith('개척자(') || zeroCostFiveStars.has(id)) return 0;
  return 1 + eidolon;
}

function coneCost(id, refinement = 1) {
  const cone = cones[id];
  if (!cone || !Number.isInteger(refinement) || refinement < 1 || refinement > 5) throw new RangeError(`Unknown cone or refinement: ${id}/${refinement}`);
  if (cone.rarity < 5 || !cone.owner || exchangeCones.has(id)) return 0;
  return refinement;
}

function twoEidolonGoalCost(id) {
  const signature = signatureByCharacter.get(id);
  return characterCost(id, 2) + (signature ? coneCost(signature) : 0);
}

function investmentLadder(members, steps) {
  const eidolons = new Map(members.map(member => [member.id, 0]));
  const equipped = new Set();
  let total = members.reduce((sum, member) => sum + characterCost(member.id), 0);
  return steps.map(step => {
    if (!eidolons.has(step.member)) throw new Error(`Investment outside the party: ${step.member}`);
    if (!!step.cone === !!step.eidolon) throw new Error(`Choose one investment per step: ${step.member}`);
    let extra;
    if (step.cone) {
      if (equipped.has(step.member) || signatureByCharacter.get(step.member) !== step.cone) throw new Error(`Invalid signature: ${step.member}/${step.cone}`);
      extra = coneCost(step.cone);
      equipped.add(step.member);
    } else {
      const previous = eidolons.get(step.member);
      const next = {0: 1, 1: 2, 2: 4}[previous];
      if (step.eidolon !== next || !next) throw new Error(`Unexpected eidolon target: ${step.member} E${previous} → E${step.eidolon}`);
      extra = characterCost(step.member, next) - characterCost(step.member, previous);
      eidolons.set(step.member, next);
    }
    total += extra;
    return { ...step, extra, total };
  });
}

module.exports = { characterCost, coneCost, twoEidolonGoalCost, investmentLadder };
