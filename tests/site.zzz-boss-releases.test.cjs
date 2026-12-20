const assert = require('node:assert/strict');
const { test } = require('node:test');
const { listedBosses } = require('../site/zzz-boss-atlas.cjs');
const { loadRecommendations } = require('../site/zzz-recommendation-data.cjs');
const { releases, unknown = {} } = require('../site/zzz-boss-releases.json');
const { releases: patchReleases } = require('../site/zzz-agent-releases.json');

test('release evidence accounts for each distinct endgame enemy ID', () => {
  const gameIds = new Set(listedBosses(loadRecommendations()).map(boss => boss.gameId));
  const releasesAndUnknown = [...Object.keys(releases), ...Object.keys(unknown)];
  assert.equal(new Set(releasesAndUnknown).size, releasesAndUnknown.length);
  assert.deepEqual(new Set(releasesAndUnknown), gameIds);

  const patchStarts = new Map();
  for (const { version, date } of patchReleases) {
    if (!patchStarts.has(version)) patchStarts.set(version, date);
  }
  const starts = [...patchStarts.values()];
  for (const [gameId, { version, date, source, dataSource, additionalSource, evidence }] of Object.entries(releases)) {
    const start = patchStarts.get(version);
    assert.ok(start, `${gameId} needs a known public patch`);
    assert.ok(evidence, `${gameId} needs a release note`);
    for (const url of [source, ...(dataSource ? [dataSource] : []), ...(additionalSource ? [additionalSource] : [])]) {
      assert.equal(new URL(url).protocol, 'https:');
      assert.doesNotMatch(url, /\/beta(?:\/|\?|$)/);
    }
    if (!date) continue;
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10), date);
    const next = starts[starts.indexOf(start) + 1];
    assert.ok(date >= start && (!next || date < next), `${gameId} must open during its cited patch`);
  }
  for (const [gameId, entry] of Object.entries(unknown)) {
    assert.ok(entry.evidence && entry.source, `${gameId} needs a note and combat evidence`);
    assert.equal(entry.version, undefined);
    assert.equal(entry.date, undefined);
  }
});

test('client preload and similar enemy names do not override actual debut', () => {
  assert.equal(releases['30021'].version, '1.2');
  assert.equal(releases['300211'].version, '1.5');
  assert.equal(releases['300211'].date, '2025-02-21');

  assert.equal(releases['30020'].version, '1.1');
  assert.equal(releases['930175'], undefined);
  assert.equal(releases['930176'], undefined);
  assert.match(unknown['930175'].evidence, /2\.0.*2\.1/);
  assert.match(unknown['930176'].evidence, /2\.0.*2\.1/);
  assert.equal(releases['40005'].version, '2.8');
  assert.equal(releases['40011'].version, '3.2');
  assert.equal(releases['40010'].version, '3.2');
  assert.equal(releases['30056'].version, '3.3', '탈피·체페슈 첫 공개와 3.4 시유 출전은 다르다');
  assert.equal(releases['30056'].date, undefined);
  assert.equal(releases['40018'].version, '3.4');
  assert.equal(releases['40018'].date, '2026-12-02');

  assert.equal(releases['300052'].version, '1.0');
  assert.equal(releases['300062'].version, '1.0');
  assert.equal(releases['300062'].date, undefined);
  assert.equal(releases['300022'].date, '2024-07-04');
  assert.match(releases['300022'].source, /Critical_Node\/2024-07-04/);
});
