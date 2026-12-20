const assert = require('node:assert/strict');
const profiles = require('../site/profiles.json');
const engine = require('../engine.js');

function simulateMilestone(calculation, speed) {
  const cfg = engine.defaults();
  cfg.slots = [engine.slot('custom', speed), ...Array.from({ length: 3 }, () => engine.slot('empty', 0))];
  cfg.horizon = calculation.windowAV || calculation.limitAV;
  cfg.events = [];
  const initial = (calculation.advances || []).filter(advance => advance.afterAction === 0).reduce((sum, advance) => sum + advance.fraction, 0);
  cfg.slots[0].initialAdvance = initial * 100;
  const firstAction = 10000 * (1 - initial) / speed;
  for (const advance of calculation.advances || []) {
    if (!advance.afterAction) continue;
    assert.ok(Number.isInteger(advance.afterAction) && advance.afterAction < calculation.actions, 'the manual ultimate occurs before the last modeled action');
    const previousAdvance = (calculation.advances || [])
      .filter(item => item.afterAction < advance.afterAction)
      .reduce((sum, item) => sum + item.fraction, 0);
    const actionTime = (advance.afterAction - previousAdvance) * 10000 / speed;
    cfg.events.push({ type: 'advance', time: actionTime + 0.000001, target: 0, value: advance.fraction * 100 });
  }
  if (calculation.kind === 'first-action-speed-buff') {
    cfg.events.push({ type: 'flat', time: firstAction + 0.000001, target: 0, value: calculation.buff });
  }
  const result = engine.simulate(cfg);
  assert.deepEqual(result.errors || [], [], 'milestone scenario is a valid existing-engine configuration');
  return result.counts[0].natural;
}

let calculated = 0;
let simulated = 0;
for (const profile of profiles) {
  for (const build of profile.targetBuilds || []) {
    for (const stat of build.targetStats) {
      assert.ok(!Object.hasOwn(stat, 'nearFinal'));
      if (!stat.breakpoint) continue;
      calculated++;
      assert.notEqual(stat.breakpoint.value, '—');
      assert.match(stat.breakpoint.note || '', /자체 (계산|분류|산정)/, `${profile.id}/${build.id}: explain the derived target`);
      assert.ok(build.sources.length, 'derived targets retain sources for their conditions');
      const calculation = stat.calculation;
      if (!calculation) continue;
      if (['natural-actions', 'advanced-actions', 'first-action-speed-buff'].includes(calculation.kind)) {
        simulated++;
        assert.equal(simulateMilestone(calculation, calculation.speed), calculation.actions, `${profile.id}/${build.id} reaches the stated natural actions`);
        if (calculation.kind === 'first-action-speed-buff') {
          assert.equal(calculation.buff, calculation.baseSpeed * calculation.buffRatio);
          assert.equal(simulateMilestone(calculation, calculation.speed - 0.01), calculation.actions - 1, 'one hundredth below the calculated threshold loses the last turn');
          assert.equal(simulateMilestone(calculation, calculation.recommendedSpeed), calculation.actions - 1, 'the recommended build has not already reached the milestone');
        } else {
          const advance = (calculation.advances || []).reduce((sum, item) => sum + item.fraction, 0);
          const boundary = (calculation.actions - advance) * 10000 / calculation.windowAV;
          assert.equal(simulateMilestone(calculation, boundary - 0.01), calculation.actions - 1, 'the stated threshold is an action breakpoint');
        }
      } else if (calculation.kind === 'additive-threshold') {
        assert.equal(calculation.base + calculation.bonus, calculation.total);
        assert.equal(parseFloat(stat.breakpoint.value), calculation.base);
      } else if (calculation.kind === 'linear-cap') {
        assert.equal(calculation.base + calculation.step * calculation.stacks, calculation.threshold);
        assert.equal(calculation.startingBonus + calculation.stacks, calculation.cap);
        assert.equal(parseFloat(stat.breakpoint.value), calculation.threshold);
      }
    }
  }
}
assert.ok(calculated > 0 && simulated > 0, 'real researched milestones are covered');
console.log(`PASS ${calculated} explained condition thresholds, including ${simulated} independent engine action replays`);

// StarDB Master explicitly subtracts in-combat set effects from these four targets.
for (const [name, build, label, target, bonus] of [
  ['castorice', 'poet-high-crit', '치명타 확률', [95, 100], 32],
  ['castorice', 'poet-high-crit', '치명타 피해', [200], 28],
  ['mydei', 'scholar', '치명타 피해', [250], 28],
  ['dr-ratio', 'sheet-final', '치명타 확률', [85], 8],
]) {
  const plan = profiles.find(p => p.id === 'hsr-' + name).targetBuilds.find(b => b.id === build);
  const row = plan.targetStats.find(r => r.label === label);
  assert.equal(row.value, target.map(value => value - bonus).join('~') + (target.length > 1 ? '%' : '%+'));
  assert.deepEqual(row.calculated, ['value']);
  assert.ok(row.notes.value.includes(bonus + '%p'));
  assert.ok(plan.sources.some(item => item.url.includes('gid=112366291')));
}

// Lv.60 / core F. Energy is stored in hundredths. Use integer arithmetic before truncating the in-game display.
const agents = require('../site/zzz-agent-profiles.json').profiles;
const baseAndCore = {
  1161: [119, 18], 1361: [113, 18], 1391: [118, 0],
  1171: [118, 0], 1181: [115, 36], 1221: [112, 36], 1261: [112, 36],
  1281: [116, 0], 1511: [90, 36], 1541: [112, 36],
};
const energyByAgent = { 1171: 156, 1301: 156, 1311: 120, 1561: 120, 1621: 120 };
const fixedStats = {
  '충격력': { slot: 18, sets: { 31200: 6 }, engines: { 14116: 18 } },
  '이상 장악력': { slot: 30, sets: { 33000: 8 }, engines: { 14151: 30, 14154: 30 } },
  '에너지 자동 회복': { slot: 60, sets: { 31600: 20, 33400: 20 }, engines: { 14130: 60, 14156: 60, 14162: 60 } },
};
let fixedChecks = 0;
for (const { agentId, discBuilds, weaponOptions, stats } of agents) {
  for (const row of stats.filter(stat => stat.calculated?.length)) {
    const build = discBuilds.find(option => option.id === row.profileId);
    const main = build.slots.find(item => item.slot === 6).mainStat;
    const signature = weaponOptions.find(option => option.kind === '전용');
    assert.ok(signature, agentId + ' 전용 엔진 확인');
    const { slot, sets, engines } = fixedStats[main];
    const bonus = slot + (sets[build.fourPiece] || 0) + (sets[build.twoPiece] || 0) + (engines[signature.id] || 0);
    const isEnergy = main === '에너지 자동 회복';
    const base = isEnergy ? energyByAgent[agentId] : baseAndCore[agentId].reduce((a, b) => a + b);
    const value = Math.floor(base * (100 + bonus) / 100);
    const expected = row.name === '에너지 자동 회복 보너스' ? bonus + '%' : isEnergy ? '초당 ' + value / 100 : String(value);
    for (const tier of row.calculated) {
      assert.equal(row[tier], expected, `${agentId} ${build.id} ${row.name} ${tier}`);
      assert.ok(row.annotations[tier] && row.sources.some(s => s.url.includes('/store/zzz/avatars.json')));
      fixedChecks++;
    }
  }
}
assert.equal(fixedChecks, 19);
console.log(`PASS 4 HSR set adjustments and ${fixedChecks} ZZZ fixed stat checks`);
