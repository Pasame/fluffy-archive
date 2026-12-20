const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readFileSync, readdirSync } = require('node:fs')
const { basename, join } = require('node:path')
const { test } = require('node:test')
const audit = require('../qa/zzz-boss-portraits-3.4.json')
const manifest = require('../site/zzz-catalog-assets.json')

function dimensions(image) {
  if (image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    assert.equal(image.toString('ascii', 12, 16), 'IHDR')
    assert.equal(image[25], 6, 'PNG는 RGBA여야 한다')
    return [image.readUInt32BE(16), image.readUInt32BE(20)]
  }
  assert.equal(image.toString('ascii', 0, 4), 'RIFF')
  assert.equal(image.toString('ascii', 8, 12), 'WEBP')
  if (image.toString('ascii', 12, 16) === 'VP8L') {
    assert.equal(image[20], 0x2f)
    const bits = image.readUInt32LE(21)
    assert.ok(bits & (1 << 28), '무손실 WebP 알파 채널')
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
  }
  assert.equal(image.toString('ascii', 12, 16), 'VP8X')
  assert.ok(image[20] & 0x10, '확장 WebP 알파 채널')
  return [1 + image.readUIntLE(24, 3), 1 + image.readUIntLE(27, 3)]
}

const assets = Object.values(manifest.bosses)
const entries = new Map(assets.map(row => [row.gameId, row]))
const pending = new Map(manifest.pending.filter(row => row.kind === 'bosses').map(row => [row.gameId, row]))

test('게임 버전별 보스 초상과 로컬 이미지의 출처·비율·해시가 맞는다', () => {
  const season = `/release/${audit.version}/${audit.revision}?lang=ko`
  assert.equal(audit.source, `https://zzz.gachabase.net/enemies/all${season}`)
  assert.equal(entries.size, assets.length, '게임 ID가 중복되지 않는다')
  const audited = new Set()
  for (const row of audit.portraits) {
    assert.ok(!audited.has(row.gameId), row.gameId)
    audited.add(row.gameId)
    const card = new URL(row.cardSource)
    assert.equal(card.origin, 'https://zzz.gachabase.net')
    assert.equal(card.pathname.split('/')[3], row.gameId)
    assert.ok(row.cardSource.endsWith(season), row.gameId)
    assert.match(row.gameIconPathHash, /^\d+$/)
    if (row.status === 'unavailable') {
      assert.equal(entries.has(row.gameId), false, '원본 없는 변형에 다른 초상을 연결하지 않는다')
      assert.equal(pending.get(row.gameId).checkedSource, row.cardSource)
      assert.equal(pending.get(row.gameId).gameSprite, row.gameSprite)
      continue
    }
    const entry = entries.get(row.gameId)
    assert.equal(entry.gameSprite, row.gameSprite)
    assert.match(row.gameArt, /^https:\/\/i\.gachabase\.net\/[\w-]+\/q:50\/f:webp\/plain\/zzz\/assets\/[a-f0-9]+\.png$/)
    assert.match(entry.path, new RegExp(`^site/assets/zzz/bosses/${row.gameId}\\.(webp|png)$`))
    const bytes = readFileSync(join(__dirname, '..', entry.path))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256)
    const [width, height] = dimensions(bytes)
    assert.deepEqual([width, height], row.size)
    assert.ok(width >= 260 && height >= 360)
    assert.ok(Math.abs((width / height) / (484 / 668) - 1) <= 0.015, row.gameId)
    if (row.status !== 'existing-match') {
      assert.equal(entry.source, row.gameArt)
      assert.equal(entry.identitySource, row.cardSource)
      assert.deepEqual([width, height], [484, 668])
    }
  }
  assert.deepEqual([...audited].sort(), [...entries.keys(), ...pending.keys()].sort())
  for (const gameId of audit.excludedGameIds) assert.ok(!audited.has(gameId), gameId)
  assert.deepEqual(readdirSync(join(__dirname, '..', 'site/assets/zzz/bosses')).sort(), assets.map(row => basename(row.path)).sort())
})

test('서로 다른 초상은 동일한 로컬 파일을 공유하지 않는다', () => {
  const withArt = audit.portraits.filter(row => row.gameArt)
  for (const [i, first] of withArt.entries()) {
    for (const second of withArt.slice(i + 1)) {
      const localShared = entries.get(first.gameId).sha256 === entries.get(second.gameId).sha256
      const gameShared = first.gameArt === second.gameArt
      assert.equal(localShared, gameShared, `${first.gameId}·${second.gameId}`)
      assert.equal(first.gameIconPathHash === second.gameIconPathHash, gameShared)
    }
  }
})
