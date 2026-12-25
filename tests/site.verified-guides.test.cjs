const test = require('node:test');
const assert = require('node:assert/strict');
const silver = require('../site/game-catalogs/silverpalace.json');
const { equipment, catalysts } = require('../site/verified-silver.json');
const { statValues, readCapacity, flowChoice, checkCatalysts, distinctPicks } = require('../site/verified-guides.js');
const { verifiedEquipment, verifiedSetReason, verifiedPartyData, verifiedFlows } = require('../site/verified-guides.cjs');
const rotations = require('../site/verified-rotations.json');
const { skillGuide } = require('../site/skill-guide.cjs');

const characters = new Map(silver.characters.map(c => [c.id, c]));
const parties = silver.teams.map(team => ({
  ...team, members: team.members.map(({ id }) => ({ character: characters.get(id) })),
}));
const builds = new Map(silver.characters.flatMap(c => c.builds).map(b => [b.id, b]));
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const parseData = script => JSON.parse(script.split('>')[1].split('</script')[0]);

test('직접 링크와 목록 복귀에서 선택한 파티에만 일치하는 운용을 보여 준다', () => {
  const parties = ['party-first', 'party-other', 'party-unknown'];
  const examples = ['party-first', 'party-other'];
  assert.equal(flowChoice(parties, examples, null), 'party-first');
  assert.equal(flowChoice(parties, examples, 'party-other'), 'party-other');
  assert.equal(flowChoice(parties, examples, 'party-unknown'), null);
  assert.equal(flowChoice(parties, examples, 'party-deleted'), 'party-first');
  assert.equal(flowChoice(['party-other'], examples, 'party-first'), 'party-other');
  assert.equal(flowChoice([], examples, null), null);
});

for (const [game, minimum] of Object.entries({ genshin: 73, wuwa: 51, nte: 11, silverpalace: 11 })) {
  test(`${game} 운용 예시는 해당 편성과 실제 스킬 아이콘을 사용하고 기존 육성 순서를 보존한다`, () => {
    const catalog = require('../site/game-catalogs/' + game + '.json');
    const roster = new Map(catalog.characters.map(c => [c.id, c]));
    const teams = catalog.teams.map(team => ({
      ...team, members: team.members.map(({ id }) => ({ character: roster.get(id) })),
    }));
    const seen = new Set();
    for (const [id, { sources, steps, condition }] of Object.entries(rotations[game])) {
      const team = teams.find(row => row.id === id);
      assert.ok(team, id);
      assert.ok(sources.length && sources.every(url => new URL(url).protocol === 'https:'), id);
      assert.ok(steps.length >= 3 && steps.length <= 5, id);
      assert.deepEqual(new Set(steps.map(([actor]) => actor)), new Set(team.members.map(m => m.character.id)), id);
      if (game === 'wuwa') assert.match(steps.map(s => s[2]).join(' '), /반주|변주/, id);
      for (const { character } of team.members) {
        seen.add(character.id);
        const previous = structuredClone(character.skills.skills);
        const flows = verifiedFlows(game, character, catalog.icons, teams);
        const flow = flows.find(row => row.formation === id);
        assert.ok(flow?.name.includes(team.name), id);
        const html = skillGuide(catalog, character.skills, '../../../../', esc, { flows });
        assert.ok(html.includes('data-verified-flows="' + id + '"'));
        assert.ok(html.includes('class="skill-priority"'));
        if (character.skills.flows?.length) {
          const personal = flows.filter(row => !row.formation);
          assert.deepEqual(personal.map(row => row.steps), character.skills.flows.map(row => row.steps));
          assert.ok(html.includes('개인 운용 · '), id);
        }
        if (condition) {
          const step = steps.findIndex(([actor]) => actor === condition.actor);
          const anchor = 'flow-' + id + '-step-' + (step + 1);
          assert.equal(flow.requirement.stepIndex, step, id);
          assert.equal(flow.steps[step].detail, condition.detail, id);
          const caption = condition.optional ? '추가 효과' : '이 순서 기준';
          assert.ok(html.includes('href="#' + anchor + '">' + caption + ' · ' + condition.label), id);
          assert.equal(html.split('id="' + anchor + '" tabindex="-1"').length, 2, id);
        } else assert.equal(flow.requirement, undefined, id);
        assert.deepEqual(character.skills.skills, previous);
        for (const [index, [actor, key, caption]] of steps.entries()) {
          const hero = roster.get(actor);
          const skill = hero.skills.skills.find(s => s.key === key);
          assert.equal(flow.steps[index].icon, skill.icon);
          assert.equal(flow.steps[index].label, hero.name);
          assert.ok(caption.trim());
          assert.ok(catalog.icons[skill.icon].path.startsWith('site/assets/'));
        }
      }
    }
    assert.ok(seen.size >= minimum);
    assert.deepEqual(verifiedFlows(game, { id: 'unknown', skills: {} }, catalog.icons, teams), []);
    const own = [{ name: '기존 운용' }];
    assert.equal(verifiedFlows(game, { skills: { flows: own } }, catalog.icons, teams), own);
  });
}

test('베넷 돌파와 엘림의 아크 조건은 해당 운용과 해당 동작에만 붙는다', () => {
  const order = rotations.genshin['party-diluc'];
  assert.equal(order.condition.actor, 'bennett');
  assert.equal(order.condition.label, '베넷 6돌');
  assert.match(order.condition.detail, /5돌 이하.*원소폭발/);
  const arc = rotations.nte['team-shinku-akane-rin-elyms-iroi'].condition;
  assert.equal(arc.optional, true);
  assert.match(arc.detail, /추가 공격 피해를 3회.*아크 없이도/);
  const character = characters.get('cinderella');
  const single = parties.filter(row => row.id === 'team-cinderella-susan-cynthia-ii-feys');
  assert.equal(verifiedFlows('silverpalace', character, silver.icons, single), character.skills.flows);
});

test('실팰 16세트의 64부위는 강화 전 원본과 일치하고 레벨·강화 단계별 표가 있다', () => {
  const sources = new Set();
  const slotLabel = new Map(silver.slots.map(s => [s.id, s.label]));
  assert.equal(equipment.rarity, 5);
  assert.deepEqual(equipment.levels, [20, 40, 60, 70]);
  assert.equal(Object.keys(equipment.sets).length, 16);
  for (const [id, record] of Object.entries(equipment.sets)) {
    const build = builds.get(id);
    assert.ok(build.sources.some(s => s.url === record.source), id);
    const marked = verifiedEquipment('silverpalace', { ...build,
      slots: build.slots.map(s => ({ ...s, label: slotLabel.get(s.id) })) }, esc);
    assert.equal((marked.match(/data-vg-stage>/g) || []).length, 4);
    assert.equal((marked.match(/data-vg-level>/g) || []).length, 1);
    for (const piece of build.slots) {
      const setting = record.pieces[piece.id];
      assert.ok(setting, piece.id);
      assert.equal(setting.name, piece.name);
      assert.equal(new URL(setting.source).protocol, 'https:');
      sources.add(setting.source);
      const values = equipment.stages[setting.stage];
      assert.equal(values.length, 6);
      assert.ok(values.every((n, index) => Number.isFinite(n) && (!index || values[index - 1] < n)));
      assert.equal(parseFloat(setting.stage), values[0]);
      assert.ok(marked.includes('data-vg-stages="' + values.join(',') + '"'));
    }
  }
  assert.equal(sources.size, 64);
  assert.equal(verifiedEquipment('wuwa', builds.get('embers-and-flame'), esc), '');
  assert.equal(verifiedEquipment('silverpalace', { id: 'unverified' }, esc), '');
  const stale = structuredClone(builds.get('embers-and-flame'));
  stale.slots[0].mainStat = 'HP 1,764\n공격력 163';
  assert.throws(() => verifiedEquipment('silverpalace', stale, esc), /불일치/);
});

test('고정 기본 능력치와 강화하는 추가 능력치, 발동 조건을 구분한다', () => {
  assert.deepEqual(equipment.base.HP, [529, 705, 970, 1764]);
  assert.deepEqual(equipment.stages['162'], [162, 194, 226, 259, 291, 324]);
  assert.deepEqual(statValues(equipment.stages['162'], 2, false), { values: '162 → 226', increase: '+64' });
  assert.deepEqual(statValues(equipment.stages['12%'], 1, true), { values: '12% → 14.4%', increase: '+2.4%p' });
  assert.equal(statValues(equipment.stages['22.5%'], 0, true).increase, '강화 전');
  assert.equal(statValues(equipment.stages['22.5%'], 5, true).values, '22.5% → 45%');
  assert.throws(() => statValues([162], 5, false), /확인된/);
  const reason = id => verifiedSetReason('silverpalace', builds.get(id), esc);
  assert.match(reason('queens-divine-right'), /치명타 확률 50% 초과<\/mark>/);
  assert.match(reason('to-serve-and-protect'), /공명 치명타 확률 50% 이상<\/mark>/);
  assert.match(reason('the-hunter-and-the-hunted'), /충전 효율 150% 이상<\/mark>/);
  assert.doesNotMatch(reason('embers-and-flame'), /70%|권장|종결|<mark/);
  assert.equal(verifiedSetReason('genshin', { ...builds.get('queens-divine-right'), reason: '<부위>' }, esc), '&lt;부위>');
});

test('촉매제의 본인 장착과 파티 발동은 별도이며 미입력 한도를 임의로 정하지 않는다', () => {
  assert.equal(readCapacity(''), null);
  assert.equal(readCapacity('0'), 0);
  assert.equal(readCapacity(' 7 '), 7);
  for (const bad of ['2.4', '1e2', '-1', '1pt', '9007199254740993']) assert.ok(Number.isNaN(readCapacity(bad)));
  for (const [id, need] of Object.entries(catalysts.sameHolder)) {
    assert.deepEqual(checkCatalysts([[id], [need]], catalysts).missing, [{ id, need, member: 0, same: true }]);
    assert.equal(checkCatalysts([[id, need]], catalysts).missing.length, 0);
  }
  for (const [id, need] of Object.entries(catalysts.inParty)) {
    assert.deepEqual(checkCatalysts([[id]], catalysts).missing, [{ id, need, member: 0, same: false }]);
    assert.equal(checkCatalysts([[id], [need]], catalysts).missing.length, 0);
  }
  assert.equal(checkCatalysts([['gem-10', 'gem-08', 'gem-09']], catalysts).cost, 7);
  assert.equal(checkCatalysts([['gem-08', 'gem-09'], ['gem-10']], catalysts).cost, 4);
  assert.deepEqual(checkCatalysts([['gem-20'], ['gem-20'], ['gem-20']], catalysts).duplicates, ['gem-20']);
  assert.throws(() => checkCatalysts([['gem-03', 'gem-04', 'gem-05', 'gem-06']], catalysts), /슬롯/);
});

test('실팰 전체 4인 편성에 대한 예시는 후보를 조합하되 중복·연동 누락·출력 초과를 허용하지 않는다', () => {
  assert.equal(verifiedPartyData('genshin', parties, '../../'), '');
  const payload = parseData(verifiedPartyData('silverpalace', parties, '../../'));
  const single = parseData(verifiedPartyData('silverpalace', [parties[0]], '../../../../'));
  assert.equal(Object.keys(payload.lineups).length, silver.teams.length);
  assert.deepEqual(Object.keys(single.lineups), [parties[0].id]);
  assert.equal(Object.keys(single.people).length, 4);
  assert.ok(single.items['gem-20'].image.startsWith('../../../../site/assets/'));
  for (const team of parties) {
    const ids = payload.lineups[team.id];
    assert.deepEqual(ids, team.members.map(m => m.character.id));
    const choices = ids.map(id => payload.people[id].choices);
    const first = choices.map(options => options.slice(0, 1));
    for (const cap of [0, 3, 4, 5, 6, null]) {
      const example = distinctPicks(choices, first, payload, cap);
      const result = checkCatalysts(example, payload);
      assert.equal(result.duplicates.length, 0, team.id);
      assert.equal(result.missing.length, 0, team.id);
      if (cap !== null) assert.ok(result.cost <= cap);
      assert.ok(example.every((row, i) => row.every(id => choices[i].includes(id))));
      if (cap === null) assert.ok(result.empty <= 1, team.id);
    }
    if (team.id === 'team-cinderella-cordelia-cynthia-ii-gratia') {
      assert.ok(checkCatalysts(first, payload).duplicates.includes('gem-20'));
      assert.deepEqual(distinctPicks(choices, first, payload, null),
        [['gem-01'], ['gem-04'], ['gem-20'], ['gem-10', 'gem-08']]);
    }
  }
});
