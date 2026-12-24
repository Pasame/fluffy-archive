(function attachZzzAdditionalAbilities(root, makeApi) {
  const api = makeApi();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.zzzAdditionalAbilities = api;
})(typeof globalThis === 'object' ? globalThis : this, function makeZzzAdditionalAbilities() {
  'use strict';

  const has = (record, key) => Object.hasOwn(record || {}, key);
  const fields = {
    element: 'elementIds',
    subElement: 'subElementId',
    specialty: 'specialtyId',
    faction: 'factionId',
    attackType: 'attackTypeIds',
    assist: 'assistType',
  };
  const getValues = value => value == null ? null : Array.isArray(value) ? value : [value];
  const valuesFor = (field, member) => {
    if (field === 'id') return [member.id];
    if (!has(fields, field)) return null;
    return getValues(member.classification?.[fields[field]]);
  };

  // Keep condition logic separate from event-triggered combat effects. An
  // alternative consists of one or more teammate requirements in conjunction.
  function match(requirement, owner, teammate) {
    if (teammate.status !== 'verified') return null;
    const possible = requirement.same
      ? valuesFor(requirement.field, owner)
      : getValues(requirement.values);
    const actual = valuesFor(requirement.field, teammate);
    if (!possible || !actual) return null;
    return actual.some(value => possible.includes(value));
  }

  function checkRequirement(requirement, owner, teammates) {
    const minimum = requirement.min ?? 1;
    const matched = [];
    let unknown = 0;
    for (const teammate of teammates) {
      const result = match(requirement, owner, teammate);
      if (result) matched.push(teammate);
      else if (result === null) unknown += 1;
    }
    if (matched.length >= minimum) return { state: 'met', matched };
    return { state: matched.length + unknown >= minimum ? 'unknown' : 'unmet', matched: [] };
  }

  function checkCondition(alternatives, owner, teammates) {
    if (!alternatives?.length) return { state: 'unknown', matchedMembers: [] };
    const matchedIds = new Set();
    let uncertain = false;
    let met = false;
    for (const alternative of alternatives) {
      const checks = alternative.map(requirement => checkRequirement(requirement, owner, teammates));
      if (!checks.length) continue;
      if (checks.every(check => check.state === 'met')) {
        met = true;
        for (const check of checks) for (const member of check.matched) matchedIds.add(member.id);
      } else if (!checks.some(check => check.state === 'unmet')) {
        uncertain = true;
      }
    }
    return {
      state: met ? 'met' : uncertain ? 'unknown' : 'unmet',
      matchedMembers: teammates
        .filter(member => matchedIds.has(member.id))
        .map(({ id, name }) => ({ id, name })),
    };
  }

  function describeEffects(effects, squad) {
    return (effects || []).flatMap(effect => {
      const { trigger, target, description, byTeamCount, requiredMemberIds } = effect;
      if (requiredMemberIds && !requiredMemberIds.every(id => squad.some(member =>
        member.id === id && member.status === 'verified'))) return [];
      // For Remielle, this count includes the owner. Only describe the exact
      // magnitude if every filled slot can be classified from the release data.
      let specificDescription;
      if (byTeamCount && squad.every(member =>
        member.status === 'verified' && valuesFor(byTeamCount.field, member))) {
        const count = squad.filter(member => valuesFor(byTeamCount.field, member)
          .includes(byTeamCount.value)).length;
        specificDescription = byTeamCount.descriptions[count];
      }
      return [{ trigger, target, description: specificDescription || description }];
    });
  }

  function evaluateSquad(members, abilityData, { enhancedIds = [] } = {}) {
    const records = abilityData?.agents || abilityData || {};
    const enhanced = new Set(Array.from(enhancedIds || [], String));
    const seen = new Set();
    const squad = [];
    for (const entry of members || []) {
      if (entry == null) continue;
      const id = String(typeof entry === 'object' ? entry.id ?? '' : entry);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const record = has(records, id) ? records[id] : null;
      squad.push({
        id, name: entry.name || record?.name || id,
        classification: record?.classification,
        status: record?.status,
        record,
      });
    }

    const results = squad.map(owner => {
      const mode = enhanced.has(owner.id) && owner.record?.enhanced ? 'enhanced' : 'base';
      const ability = owner.record?.[mode];
      const condition = owner.status === 'verified'
        ? checkCondition(ability?.alternatives, owner, squad.filter(other => other.id !== owner.id))
        : { state: 'unknown', matchedMembers: [] };
      const effects = describeEffects(ability?.effects, squad);
      return {
        id: owner.id, name: owner.name, ...condition,
        eligible: condition.state === 'unknown' ? null : condition.state === 'met',
        title: ability?.title || '',
        conditionText: ability?.conditionText || '',
        effects,
        effectText: effects.map(({ trigger, target, description }) => [trigger, target, description].filter(Boolean).join(' · ')).join(' / '),
        sourceUrl: owner.record?.sourceUrl || '',
        enhanced: mode === 'enhanced',
      };
    });
    return {
      occupiedCount: results.length,
      verifiedCount: results.filter(result => result.state !== 'unknown').length,
      metCount: results.filter(result => result.state === 'met').length,
      members: results,
    };
  }

  // The guide's default is potential level 6. A base-only exception follows
  // the agent ID, not the current page or the order in which slots were filled.
  function squadPotential(members, abilityData, baseIds = []) {
    const disabled = new Set(baseIds);
    const eligible = members.filter(id => abilityData.agents[id]?.enhanced);
    const enhancedIds = eligible.filter(id => !disabled.has(id));
    const result = evaluateSquad(members, abilityData, { enhancedIds });
    if (!eligible.length) return { ...result, switches: [] };
    // The alternate kit changes its owner's condition, not other agents'
    // element, specialty or faction. Compare each owner, not just the total.
    const opposite = evaluateSquad(members, abilityData, {
      enhancedIds: eligible.filter(id => disabled.has(id)),
    });
    const switches = result.members.filter((entry, index) => entry.state !== opposite.members[index].state);
    return { ...result, switches };
  }

  return { evaluateSquad, squadPotential };
});
