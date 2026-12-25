const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { parse, targets, compare } = require('../site/stat-difference.js');

test('browser global and CommonJS expose the same stat comparison API', () => {
  const source = readFileSync(require.resolve('../site/stat-difference.js'), 'utf8');
  const context = { window: {}, module: { exports: {} } };
  vm.runInNewContext(source, context);
  assert.equal(context.window.ArchiveStatDifference, context.module.exports);
  const browser = { window: {} };
  vm.runInNewContext(source, browser);
  const api = browser.window.ArchiveStatDifference;
  assert.equal(api.compare(api.parse('134+'), '133.4').delta, -0.6);
});

test('literal targets, combat context, grouped thousands, bounds and rate units', () => {
  for (const [source, low, high, unit, kind] of [
    ['0', 0, 0, '', 'exact'],
    ['전투 3,600', 3600, 3600, '', 'exact'],
    ['마을 131.3+', 131.3, null, '', 'min'],
    ['비전투 최대 2200', null, 2200, '', 'max'],
    ['최대 74,444', null, 74444, '', 'max'],
    ['95 미만', null, 95, '', 'lt'],
    ['50%까지', null, 50, '%p', 'max'],
    ['≥ 260%', 260, null, '%p', 'min'],
    ['> 20%', 20, null, '%p', 'gt'],
    ['초당 2.88', 2.88, 2.88, '초당', 'exact'],
    ['초당 3.7 이상', 3.7, null, '초당', 'min'],
    ['초당 2.88+', 2.88, null, '초당', 'min'],
    ['전투 90~100%', 90, 100, '%p', 'range'],
    ['58.6–65.8%', 58.6, 65.8, '%p', 'range'],
    ['67%~97%+', 67, 97, '%p', 'range-plus'],
    ['0~120%+', 0, 120, '%p', 'range-plus'],
    ['3,400–3,800+', 3400, 3800, '', 'range-plus'],
  ]) {
    assert.deepEqual(parse(source), { low, high, unit, kind }, source);
  }
});

test('명시된 목표는 선택별로 보존하고 단위가 섞인 선택지는 계산하지 않는다', () => {
  const values = targets('134 / 143 / 160+');
  assert.deepEqual(values.map(item => item.label), ['134', '143', '160+']);
  assert.deepEqual(values.map(({ target }) => compare(target, '150').delta), [16, 7, -10]);
  assert.deepEqual(targets('50% / 30%').map(({ target }) => target.unit), ['%p', '%p']);
  assert.equal(targets('전투 135 또는 160').length, 2);
  assert.equal(targets('최대 178 / 최대 177.4')[1].target.high, 177.4);
  for (const raw of ['기본 속도 또는 134+', '134 / 160%', '마을 120 / 전투 150', '134/160', '약 100', null]) {
    assert.deepEqual(targets(raw), []);
  }
});

test('mixed contexts, choices, approximate and malformed targets are not comparable', () => {
  for (const source of [
    null, undefined, false, 0, '', '—', '최대한', '기본 속도', '투자 생략',
    '134/160', '190+ / 200+', '170 또는 200', '기본 속도 또는 134+', '속도 신발',
    '80% (전투 100%)', '156.5% (최소 120%)', '최대 178 / 최대 177.4',
    '딜러보다 +1', '딜러보다 1~2 느리게', '아하 타임 +0.1', '생존 담당 −1~2',
    '약 8,000', '약 120~140%', '70% 안팎', '134+ 160', '80% + 10%',
    '12,34', '1,00,000', '1.3.4', '1e2', '80%%', '초당 2.8%',
    '최대 110+', '최소 100~120', '70%~60%', '80%~90', '200~210 이상',
    '-1', 'Infinity', '9007199254740993', '10\n20',
  ]) assert.equal(parse(source), null, String(source));
});

test('브로냐의 후행 범위는 딜러 기준의 선행 목표와 분리한다', () => {
  const { comparisons, relativeGoal } = require('../site/stat-difference.js');
  const behind = comparisons('딜러보다 1~2 느리게')[0].target;
  assert.equal(behind.relative, '딜러');
  for (const [ally, low, high] of [['135',133,134], ['135.6',133.6,134.6]]) {
    const value = relativeGoal(behind, ally);
    assert.deepEqual(value, { kind:'range', unit:'', low, high, reference:true });
    assert.deepEqual(compare(value, String(high)), { state:'within', delta:0 });
  }
  for (const invalid of ['', '  ', '0', '-1', '2', 'a', '135%', '13.5.6']) {
    assert.equal(relativeGoal(behind, invalid), null);
  }
  assert.deepEqual(comparisons('딜러보다 1~2 느리게 (임의 버프)'), []);
});

test('signed differences preserve strict boundaries and the displayed upper end of a range', () => {
  for (const [target, input, state, delta] of [
    ['마을 131.3+', '130.9', 'below', -0.4],
    ['134+', '134', 'equal', 0],
    ['134+', '135.1', 'within', 1.1],
    ['≤ 50%', '48%', 'within', -2],
    ['50%까지', '50%', 'equal', 0],
    ['최대 74,444', '74,445', 'above', 1],
    ['95 미만', '95', 'above', 0],
    ['95 미만', '94.99', 'within', -0.01],
    ['> 20%', '20%', 'below', 0],
    ['> 20%', '20.01', 'within', 0.01],
    ['초당 2.88', '초당 2.9', 'above', 0.02],
    ['0.3%', '0.1', 'below', -0.2],
    ['2,000~2,200', '1,950', 'below', -50],
    ['2,000~2,200', '2,200', 'within', 0],
    ['58.6–65.8%', '62.5%', 'within', 0],
    ['67%~97%+', '98.3%', 'above', 1.3],
    ['169–190+', '191', 'above', 1],
    ['0~120%+', '0', 'within', 0],
    ['50%', ' 0% ', 'below', -50],
    ['0', '0', 'equal', 0],
  ]) assert.deepEqual(compare(parse(target), input), { state, delta }, target + ' / ' + input);
});

test('blank input, unknown targets and wrong input units never become zero', () => {
  const percent = parse('70%');
  for (const blank of ['', '   ', '\n']) {
    assert.deepEqual(compare(percent, blank), { state: 'empty', delta: null });
  }
  const invalid = { state: 'invalid', delta: null };
  for (const value of [
    null, undefined, 0, NaN, true, [], '—', '-1', '+5', '3+', '2~3', '134/160',
    '2,00', '2,5', '0x10', '1e2', '3.', '1..2', 'Infinity', '초당 20', '20%p',
    '20%%', '전투 30%', '20\n30', '9007199254740993',
  ]) assert.deepEqual(compare(percent, value), invalid, String(value));
  assert.deepEqual(compare(parse('120'), '120%'), invalid);
  assert.deepEqual(compare(parse('초당 2.88'), '2.88%'), invalid);
  assert.deepEqual(compare(parse('134/160'), '140'), invalid);
});

test('catalog comparison is limited to explicit recommended and final cells across all five games', () => {
  const catalogs = {
    hsr: require('../site/profiles.json').flatMap(p => p.targetBuilds.flatMap(b => b.targetStats)),
    zzz: require('../site/zzz-agent-profiles.json').profiles.flatMap(p => p.stats),
  };
  for (const game of ['genshin', 'wuwa', 'nte']) {
    const { characters } = require('../site/game-catalogs/' + game + '.json');
    catalogs[game] = characters.flatMap(p => (p.builds || []).flatMap(b => b.targetStats));
  }
  for (const [game, rows] of Object.entries(catalogs)) {
    let comparable = 0;
    for (const row of rows) {
      for (const text of [row.value ?? row.recommended, row.final]) {
        const target = parse(text);
        if (!text || text === '—' || /\/|또는|약 |안팎|\(|보다|담당|아하 타임|기본 속도|투자 생략|속도 신발|최대한/.test(text)) {
          assert.equal(target, null, game + ' ' + text);
          continue;
        }
        assert.ok(target, game + ' ' + text);
        assert.equal(target.unit, text.includes('%') ? '%p' : text.startsWith('초당') ? '초당' : '');
        const numbers = text.replaceAll(',', '').match(/\d+(?:\.\d+)?/g).map(Number);
        const ends = [...new Set([target.low, target.high].filter(end => end !== null))];
        assert.deepEqual(ends, [...new Set(numbers)], game + ' ' + text);
        if (numbers.length === 2) {
          assert.equal(target.kind, text.endsWith('+') ? 'range-plus' : 'range', text);
        }
        for (const end of [target.low, target.high]) {
          if (end !== null) assert.equal(compare(target, String(end)).delta, 0, game + ' ' + text);
        }
        comparable++;
      }
    }
    assert.ok(comparable > 0, game);
  }
});
