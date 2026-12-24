const { equipment, catalysts } = require('./verified-silver.json');
const rotations = require('./verified-rotations.json');
const { statValues, triggerState } = require('./verified-guides.js');

function verifiedSetReason(game, build, escape) {
  const condition = game === 'silverpalace' && equipment.sets[build.id]?.condition;
  if (!condition) return escape(build.reason);
  const at = build.reason.indexOf(condition);
  if (at === -1) throw new Error(`장비 발동 조건을 다시 확인하세요. ${build.id}`);
  return escape(build.reason.slice(0, at))
    + `<mark class="verified-trigger"><span class="sr-only">장비 발동 조건 </span>${escape(condition)}</mark>`
    + escape(build.reason.slice(at + condition.length));
}

function verifiedTriggerComparison(game, builds, escape) {
  if (game !== 'silverpalace') return '';
  const choices = builds.flatMap(build => {
    const set = equipment.sets[build.id];
    if (!set?.condition) return [];
    if (!set.conditionalEffect || !set.source || !build.reason.includes(set.condition)) {
      throw new Error(`세트 발동 효과 재검증 필요: ${build.id}`);
    }
    const { stat, unit } = triggerState(set.condition, '');
    return [{ name: build.name, condition: set.condition, effect: set.conditionalEffect, stat, unit }];
  });
  if (!choices.length) return '';
  const options = choices.map((choice, index) =>
    `<option value="${index}" data-condition="${escape(choice.condition)}" data-effect="${escape(choice.effect)}">${escape(choice.name)}</option>`).join('');
  return `<details class="vg-trigger-comparison" data-vg-condition>
    <summary>세트 발동 조건 · 교체 전후</summary>
    <div class="vg-trigger-cards">${['교체 전', '교체 후'].map(label => `
      <fieldset><legend>${label}</legend>
        <select aria-label="${label} 세트" ${choices.length === 1 ? 'hidden' : ''}>${options}</select>
        ${choices.length === 1 ? `<strong>${escape(choices[0].name)}</strong>` : ''}
        <label><span>${escape(choices[0].stat)} (${escape(choices[0].unit)})</span>
          <input type="text" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="장착 후 총합">
        </label>
        <small data-vg-need>${escape(choices[0].condition)}</small>
        <p data-vg-effect>${escape(choices[0].effect)}</p>
      </fieldset>`).join('')}
    </div>
    <p role="status"></p>
  </details>`;
}

// The slot, main stat and unenhanced extra line must match the actual piece.
// A set added later without a verified table simply gets no comparison.
function verifiedEquipment(game, build, escape) {
  const set = game === 'silverpalace' && equipment.sets[build.id];
  if (!set) return '';
  const level = equipment.levels.at(-1);
  const rows = build.slots.map(slot => {
    const piece = set.pieces[slot.id];
    const baseName = slot.mainStat.split('\n')[0].split(' ')[0];
    const main = equipment.base[baseName];
    const stages = equipment.stages[piece?.stage];
    const expected = `${baseName} ${main?.at(-1).toLocaleString('ko-KR')}\n${piece?.bonus} ${piece?.stage}`;
    if (!stages || piece.name !== slot.name || slot.mainStat !== expected) {
      throw new Error(`강화표의 장비명과 기본 수치 불일치. ${build.id} ${slot.id}`);
    }
    const percent = piece.stage.endsWith('%');
    const { values, increase } = statValues(stages, stages.length - 1, percent);
    const options = stages.map((_, n) =>
      `<option value="${n}"${n === stages.length - 1 ? ' selected' : ''}>+${n}</option>`).join('');
    return `<tr data-vg-main="${main.join(',')}" data-vg-stages="${stages.join(',')}" data-vg-rate="${percent}">
      <th scope="row">${escape(slot.label)}<small>${escape(baseName)} <span data-vg-base>${main.at(-1).toLocaleString('ko-KR')}</span></small></th>
      <td>${escape(piece.bonus)}<strong data-vg-values>${values}</strong><small data-vg-increase>${increase}</small></td>
      <td><select aria-label="${escape(slot.label)} 강화 단계" data-vg-stage>${options}</select></td>
    </tr>`;
  });
  return `<details class="verified-equipment">
    <summary>강화 전후 비교 <small>${equipment.rarity}성 · <span data-vg-current>Lv.${level}</span></small></summary>
    <div class="verified-equipment-tools">
      <label>장비 레벨 <select data-vg-level>${equipment.levels.map((lv, n) =>
        `<option value="${n}"${lv === level ? ' selected' : ''}>Lv.${lv}</option>`).join('')}</select></label>
      <button type="button" data-vg-max>모두 +5</button>
    </div>
    <table><caption class="sr-only">${escape(build.name)} 강화 전후 수치</caption>
      <thead><tr><th scope="col">부위</th><th scope="col">추가 능력치</th><th scope="col">강화</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    <span class="sr-only" role="status"></span>
  </details>`;
}

// Store one small candidate dictionary per page, not a second copy inside each party.
function verifiedPartyData(game, teams, prefix) {
  if (game !== 'silverpalace') return '';
  const people = {}, items = {}, lineups = {};
  for (const team of teams) {
    const members = team.members.map(row => row.character);
    const candidates = members.map(m => m.equipmentGroups.find(g => g.id === 'catalyst')?.items);
    if (members.length !== 4 || candidates.some(group => !group?.length)) continue;
    lineups[team.id] = members.map(m => m.id);
    members.forEach((m, i) => {
      if (Object.hasOwn(people, m.id)) return;
      people[m.id] = { name: m.name, choices: candidates[i].map(item => item.id) };
      for (const item of candidates[i]) {
        items[item.id] = { name: item.name, image: prefix + item.image, detail: item.detail };
      }
    });
  }
  if (!Object.keys(lineups).length) return '';
  const { costs, sameHolder, inParty, combined } = catalysts;
  const payload = { lineups, people, items, costs, sameHolder, inParty, combined };
  return `<script type="application/json" data-verified-catalysts>${JSON.stringify(payload).replace(/</g, '\\u003c')}</script>`;
}

function verifiedFlows(game, character, icons, teams = []) {
  const original = character.skills.flows || [];
  const rotationsByTeam = rotations[game];
  if (!rotationsByTeam) return original;
  const examples = teams.flatMap(team => {
    const rotation = rotationsByTeam[team.id];
    if (!rotation || !team.members.some(m => m.character.id === character.id)) return [];
    const requirement = rotation.condition;
    const stepIndex = requirement ? rotation.steps.findIndex(([id]) => id === requirement.actor) : -1;
    if (requirement && (stepIndex < 0 || !requirement.label?.trim() || !requirement.detail?.trim())) {
      throw new Error(`편성 운용 조건 오류. ${game} ${team.id}`);
    }
    const steps = rotation.steps.map(([id, key, condition], index) => {
      const member = team.members.find(m => m.character.id === id)?.character;
      const ability = member?.skills?.skills.find(skill => skill.key === key);
      if (!ability || !icons[ability.icon]) throw new Error(`편성 운용 참조 오류. ${game} ${team.id} ${id} ${key}`);
      return { key, icon: ability.icon, label: member.name, condition,
        ...(index === stepIndex && { detail: requirement.detail }) };
    });
    return [{ formation: team.id, name: '파티 운용 예시 · ' + team.name, steps,
      ...(requirement && { requirement: { stepIndex, label: requirement.label, optional: requirement.optional } }) }];
  });
  if (!examples.length) return original;
  return [...examples, ...original.map(flow => ({ ...flow, name: '개인 운용 · ' + (flow.name || character.name) }))];
}

module.exports = { verifiedSetReason, verifiedEquipment, verifiedTriggerComparison, verifiedPartyData, verifiedFlows };
