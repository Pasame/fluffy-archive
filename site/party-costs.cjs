const { characters } = require('./hsr-roster.json');
const { cones } = require('./cone-labels.json');
const { exchange, offBanner, sharedSteps: defaultSharedSteps } = require('./party-costs.json');
const profiles = require('./profiles.json');

const roster = new Map(characters.map(character => [character.id, character]));
const zeroCostFiveStars = new Set([...exchange, ...offBanner].flatMap(update => update.characters));
const exchangeCones = new Set(exchange.flatMap(update => update.cones));
const signatures = new Map(Object.entries(cones).filter(([, cone]) => cone.rarity === 5 && cone.owner).map(([id, cone]) => [cone.owner, id]));
const signatureByCharacter = new Map(profiles.map(profile => [profile.characterId, signatures.get(profile.name)]));
const nextEidolon = {0: 1, 1: 2, 2: 4};
const stepFields = new Set(['member', 'eidolon', 'cone', 'reason', 'source', 'sources']);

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

function investmentTarget(step) {
  const investsInCone = Object.hasOwn(step, 'cone');
  if (investsInCone === Object.hasOwn(step, 'eidolon')) throw new Error(`Choose one investment per step: ${step.member}`);
  if (investsInCone) {
    if (!step.cone || signatureByCharacter.get(step.member) !== step.cone) throw new Error(`Invalid signature: ${step.member}/${step.cone}`);
    return 'S1';
  }
  if (!Object.values(nextEidolon).includes(step.eidolon)) throw new Error(`Invalid eidolon target: ${step.member}/${step.eidolon}`);
  return `E${step.eidolon}`;
}

function investmentLadder(members, steps) {
  const eidolons = new Map(members.map(member => [member.id, 0]));
  const equipped = new Set();
  let total = members.reduce((sum, member) => sum + characterCost(member.id), 0);
  return steps.map(step => {
    if (!eidolons.has(step.member)) throw new Error(`Investment outside the party: ${step.member}`);
    let extra;
    if (investmentTarget(step) === 'S1') {
      if (equipped.has(step.member)) throw new Error(`Duplicate signature: ${step.member}/${step.cone}`);
      extra = coneCost(step.cone);
      equipped.add(step.member);
    } else {
      const previous = eidolons.get(step.member);
      const next = nextEidolon[previous];
      if (step.eidolon !== next || !next) throw new Error(`Unexpected eidolon target: ${step.member} E${previous} → E${step.eidolon}`);
      extra = characterCost(step.member, next) - characterCost(step.member, previous);
      eidolons.set(step.member, next);
    }
    total += extra;
    return { ...step, extra, total };
  });
}

function isRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function isSource(value) {
  if (typeof value !== 'string') return false;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function validateStepEvidence(step, key) {
  if (!isRecord(step) || Object.keys(step).some(field => !stepFields.has(field))) throw new Error(`Invalid investment step fields: ${key}/${step?.member}`);
  if (typeof step.reason !== 'string' || !step.reason.trim() || !isSource(step.source) ||
      (step.sources !== undefined && (!Array.isArray(step.sources) || !step.sources.every(isSource)))) {
    throw new Error(`Invalid investment step evidence: ${key}/${step.member}`);
  }
}

function resolvePartyInvestments(party, plan, sharedSteps = defaultSharedSteps) {
  const lineupKey = members => members.map(member => member.id).join(',');
  const base = {
    key: lineupKey(party.members), members: party.members, ladder: investmentLadder(party.members, plan.steps),
    note: plan.note, sources: plan.sources,
  };
  if (sharedSteps !== undefined && !isRecord(sharedSteps)) throw new Error('Shared investment steps must be an object');
  const sharedReferences = new Map(Object.entries(sharedSteps || {}));
  for (const [key, step] of sharedReferences) {
    validateStepEvidence(step, `@${key}`);
    if (!roster.has(step.member) || key !== `${step.member}:${investmentTarget(step)}`) throw new Error(`Invalid shared investment step key: @${key}`);
  }
  if (plan.variants === undefined) return { base, variants: [] };
  if (!Array.isArray(plan.variants)) throw new Error('Investment variants must be an array');

  const baseSteps = new Map(plan.steps.map(step => [`${step.member}:${investmentTarget(step)}`, step]));
  const keys = new Set([base.key]);
  const baseIds = new Set(party.members.map(member => member.id));
  const variants = plan.variants.map(variant => {
    if (!isRecord(variant) || !isRecord(variant.replacements) || !Object.keys(variant.replacements).length) {
      throw new Error('Investment variant must replace at least one slot');
    }
    const replacements = new Map();
    for (const [slot, id] of Object.entries(variant.replacements)) {
      if (party.coreMemberIds.includes(slot)) throw new Error(`Cannot replace party core: ${slot}`);
      const candidate = (party.alternatives || []).find(member => member.replaces === slot && member.id === id);
      if (!baseIds.has(slot) || baseIds.has(id) || !candidate) throw new Error(`Invalid investment replacement: ${slot}/${id}`);
      replacements.set(slot, candidate);
    }
    const members = party.members.map(member => replacements.get(member.id) || member);
    const key = lineupKey(members);
    if (new Set(members.map(member => member.id)).size !== members.length) throw new Error(`Duplicate investment party member: ${key}`);
    if (members.filter(member => Number(member.id) >= 8000).length > 1) throw new Error(`Duplicate Trailblazer in investment party: ${key}`);
    if (keys.has(key)) throw new Error(`Duplicate investment variant: ${key}`);
    keys.add(key);

    if (typeof variant.note !== 'string' || !variant.note.trim() || !Array.isArray(variant.sources) ||
        !variant.sources.length || !variant.sources.every(isSource)) throw new Error(`Missing or invalid investment variant evidence: ${key}`);
    if (!Array.isArray(variant.steps) || !variant.steps.length) throw new Error(`Missing investment variant steps: ${key}`);
    const steps = variant.steps.map(entry => {
      if (typeof entry === 'string') {
        const shared = entry.startsWith('@');
        const step = shared ? sharedReferences.get(entry.slice(1)) : baseSteps.get(entry);
        if (!step) throw new Error(`Unknown ${shared ? 'shared' : 'base'} investment step: ${key}/${entry}`);
        return step;
      }
      validateStepEvidence(entry, key);
      return entry;
    });
    return { key, members, ladder: investmentLadder(members, steps), note: variant.note, sources: variant.sources };
  });
  return { base, variants };
}

module.exports = { characterCost, coneCost, twoEidolonGoalCost, investmentLadder, resolvePartyInvestments };
