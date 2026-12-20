const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { agents: roster, announced } = require('../site/zzz-agents.json')
const { catalogAssetKinds } = require('../site/zzz-catalog-icons.cjs')
const parties = require('../site/zzz-boss-teams.json')
const atlas = require('../site/zzz-boss-atlas-rotations.json')
const bangboo = require('../site/zzz-bangboo.json')
const builds = require('../site/zzz-agent-profiles.json')
const manifest = require('../site/zzz-catalog-assets.json')
const audit = require('../qa/zzz-boss-index-3.3.json')
const { teamsForAgent, battleGuide } = require('../site/zzz-boss-teams.cjs')

function index(records, key) {
  const indexed = new Map(records.map(record => [record[key], record]))
  assert.equal(indexed.size, records.length, '중복 ' + key)
  return indexed
}

function sameMembers(actual, expected) {
  assert.deepEqual([...actual].sort(), [...expected].sort())
}

function korean(text) {
  assert.equal(typeof text, 'string')
  assert.match(text, /[가-힣]/)
  assert.doesNotMatch(text, /<Term:|<color=|OfficialName_|CardSkillDesc_/)
}

function source(url) {
  assert.equal(new URL(url).protocol, 'https:')
}

const allAssets = catalogAssetKinds.flatMap(kind => Object.values(manifest[kind]))
const art = index(allAssets, 'id')
const pending = index(manifest.pending, 'gameId')
const agents = index(roster, 'id')
const kits = index(builds.profiles, 'agentId')
const engines = index(builds.engines, 'gameId')
const discs = index(builds.discSets, 'gameId')
const bosses = index(parties.bosses, 'id')
const bossCards = index(parties.bosses, 'gameId')
const references = index(parties.sources, 'id')

test('추천 W-엔진에 실제 장비 등급과 검증 출처가 있다', () => {
  for (const engine of engines.values()) {
    assert.ok(['S', 'A', 'B'].includes(engine.rank), engine.name)
    source(engine.raritySource || engine.source)
  }
  assert.equal(engines.get('13101').rank, 'A')
  for (const id of ['14160', '14165', '14166']) assert.equal(engines.get(id).rank, 'S')
})

test('한국 출시 ID, 한국어 이름, 육성·장비·범용 편성을 전수 대조한다', () => {
  assert.equal(builds.verifiedAt, manifest.verifiedAt)
  assert.match(builds.verifiedAt, /\+09:00$/)
  builds.releaseSources.forEach(source)
  sameMembers(kits.keys(), agents.keys())
  const skillTypes = ['핵심 스킬', '일반 공격', '회피', '지원 스킬', '특수 스킬', '콤보 스킬']
  for (const [id, kit] of kits) {
    const agent = agents.get(id)
    assert.equal(kit.name, agent.name)
    korean(kit.role)
    const upcoming = agent.releaseStatus === 'upcoming'
    if (!upcoming) sameMembers(kit.skills, skillTypes)
    assert.ok(kit.sources.some(s => s.url.endsWith('/' + id + '.json')))
    if (!upcoming) assert.ok(kit.sources.some(s => s.url.startsWith('https://www.prydwen.gg/zenless/characters/')))
    for (const section of [kit, ...kit.weaponOptions, ...kit.discBuilds, ...kit.stats, ...kit.cinema]) {
      assert.ok(section.sources.length)
      for (const s of section.sources) {
        korean(s.label)
        source(s.url)
      }
    }
    if (!upcoming) assert.ok(kit.summary.includes(kit.role) && kit.summary.includes(kit.skills.join(' → ')))
    sameMembers(kit.teamIds, teamsForAgent(parties, id).map(t => t.id))
    if (upcoming) {
      assert.match(kit.summary, /프리뷰/)
      assert.match(kit.summary, /2027년 1월 1일 13:00 KST/)
      assert.match(kit.cinemaNote, /프리뷰/)
      assert.deepEqual([kit.teamIds, kit.skills], [[], []])
      assert.deepEqual(kit.discBuilds.map(b => [b.id, b.fourPiece, b.twoPiece]), [['preview', '31300', '33400']])
      for (const target of kit.stats) {
        assert.ok(!target.final && !target.recommended && target.profileId === 'preview')
        assert.match(target.breakpoint.note, /출시 전 자체 계산/)
      }
      assert.ok(kit.cinema.every(row => !row.recommended))
      assert.ok(kit.weaponOptions.length > 0 && kit.weaponOptions.every(e => e.condition.includes('프리뷰')))
    } else {
      assert.ok(kit.teamIds.length)
      assert.ok(kit.weaponOptions.length >= 2)
    }
    index(kit.weaponOptions, 'id')
    assert.ok(kit.weaponOptions.some(e => e.kind.startsWith('전용')))
    for (const e of kit.weaponOptions) {
      const engine = engines.get(e.id)
      assert.equal(engine?.specialty, agent.specialty)
      assert.equal(e.name, engine.name)
      assert.equal(e.image, manifest.engines[e.id].path)
      korean(e.reason)
    }
    if (!upcoming) assert.ok(kit.stats.some(row => row.final) && kit.cinema.some(row => row.recommended))
    for (const target of kit.stats) {
      if (target.condition) korean(target.condition)
      if (target.profileId) assert.ok(kit.discBuilds.some(b => b.id === target.profileId))
      const tiers = ['recommended', 'final'].filter(tier => target[tier])
      assert.ok(tiers.length || (target.breakpoint?.value && target.breakpoint.note), kit.name)
      for (const tier of tiers) assert.match(target[tier], /\d/)
      for (const [tier, note] of Object.entries(target.annotations || {})) {
        assert.ok(tiers.includes(tier), kit.name + ' ' + tier)
        korean(note)
      }
      assert.equal(Object.hasOwn(target, 'nearFinal'), false)
    }
    assert.deepEqual(kit.cinema.map(c => c.level), [1, 2, 3, 4, 5, 6])
    for (const c of kit.cinema) {
      // Some official Korean titles use Latin letters, including Roxy M4.
      assert.ok(c.name.trim())
      if (c.effect === null) {
        assert.equal(c.verified, false)
        assert.match(kit.cinemaNote, /미공개|미확인/)
      }
      else korean(c.effect)
    }
    for (const point of kit.cinema.filter(c => c.recommended)) {
      assert.ok(point.effect && point.verified !== false)
      korean(point.reason)
    }
    assert.equal(art.get('agents-' + id)?.path, agent.portrait)
    for (const [kind, name] of [['elements', agent.element], ['ranks', agent.rank], ['specialties', agent.specialty]]) {
      assert.equal(manifest[kind][name]?.name, name, id + ' ' + name)
    }
  }
  assert.notEqual(kits.get('1011').weaponOptions[0].id, kits.get('1381').weaponOptions[0].id)
  assert.notEqual(kits.get('1081').weaponOptions[0].id, kits.get('1531').weaponOptions[0].id)
})

test('권장·종결에 세팅 조건을 보존하고 발동 수치와 실전 목표를 구분한다', () => {
  const stats = id => kits.get(id).stats
  const attack = stats('1311').find(row => row.name === '공격력')
  assert.deepEqual([attack.recommended, attack.final], ['3,429', '3,430+'])
  assert.match(attack.annotations.recommended, /버프 상한/)
  assert.match(attack.annotations.recommended, /3,200 이상.*에너지 자동 회복/)
  assert.ok(attack.sources.some(s => s.url.includes('prydwen.gg/')) && attack.sources.some(s => s.url.includes('ejk.gg/')))
  const shield = stats('1121').find(row => row.profileId === 'default' && row.name === '방어력')
  assert.equal(shield.recommended, '2,000+')
  assert.ok(shield.sources.some(source => source.url === 'https://game8.jp/zenless/607796'))
  assert.equal(shield.final, undefined, '반격용 방어력은 실드 세팅에 적용하지 않는다')
  assert.equal(stats('1121').find(row => row.profileId === 'counter').final, '1,400–2,600+')
  for (const id of ['monument-woodpecker', 'monument-inferno']) {
    const defense = stats('1601').find(row => row.profileId === id && row.name === '방어력')
    assert.equal(defense.final, id === 'monument-inferno' ? '2,750+' : '2,300–2,600+')
    if (id === 'monument-inferno') assert.match(defense.basis.final, /명함.*전용 W-엔진/)
    assert.equal(defense.nearFinal, undefined, '종결 범위의 하한을 준종결로 쓰지 않는다')
  }
  const kafka = stats('1651').find(row => row.name === '에너지 자동 회복')
  assert.equal(kafka.breakpoint.value, '초당 ' + (1.2 + 0.12 * 14).toFixed(2))
  assert.match(kafka.breakpoint.note, /지원 또는 다른 이상.*초당 1\.2.*카프카 자신.*30초/)
  assert.equal(kafka.final, undefined)
})

test('4+2 세트와 슬롯별 주·부옵션, 장비 목록의 양방향 참조를 검사한다', () => {
  const usedDiscs = new Set()
  const usedEngines = new Set()
  const fixed = ['HP', '공격력', '방어력']
  const base = ['공격력%', '방어력%', 'HP%']
  const allowed = [
    ...fixed.map(stat => [stat]),
    [...base, '치명타 확률', '치명타 피해', '이상 마스터리'],
    [...base, '관통률', '물리 피해', '불 속성 피해', '전기 속성 피해', '얼음 속성 피해', '에테르 피해', '바람 속성 피해'],
    [...base, '충격력', '이상 장악력', '에너지 자동 회복'],
  ]
  const subs = [...fixed, ...base, '치명타 확률', '치명타 피해', '관통 수치', '이상 마스터리']
  for (const kit of kits.values()) {
    for (const e of kit.weaponOptions) usedEngines.add(e.id)
    if (agents.get(kit.agentId).releaseStatus !== 'upcoming') assert.ok(kit.discBuilds.length)
    index(kit.discBuilds, 'id')
    for (const build of kit.discBuilds) {
      korean(build.condition)
      assert.notEqual(build.fourPiece, build.twoPiece)
      const four = discs.get(build.fourPiece)
      const two = discs.get(build.twoPiece)
      assert.deepEqual(build.sets, [four.name + ' 4세트', two.name + ' 2세트'])
      assert.ok(build.reason.includes(four.fourPiece) && build.reason.includes(two.twoPiece))
      sameMembers(build.slots.map(s => s.setId), [four, four, four, four, two, two].map(d => d.gameId))
      usedDiscs.add(build.fourPiece)
      usedDiscs.add(build.twoPiece)
      assert.deepEqual(build.slots.map(s => s.slot), [1, 2, 3, 4, 5, 6])
      for (const slot of build.slots) {
        assert.equal(slot.image, manifest.discs[slot.setId].path)
        assert.equal(slot.name, discs.get(slot.setId).name)
        assert.ok(allowed[slot.slot - 1].includes(slot.mainStat), kit.name + ' ' + slot.mainStat)
        assert.ok(slot.substats.length)
        assert.equal(new Set(slot.substats).size, slot.substats.length)
        assert.ok(slot.substats.every(s => subs.includes(s) && s !== slot.mainStat))
      }
    }
  }
  sameMembers(usedEngines, engines.keys())
  sameMembers(usedDiscs, discs.keys())
  for (const item of [...engines.values(), ...discs.values()]) {
    korean(item.name)
    const asset = art.get(item.assetId)
    assert.equal(asset?.gameId, item.gameId)
    assert.equal(asset.name, item.name)
    source(item.source)
    if (discs.has(item.gameId)) {
      korean(item.fourPiece)
      assert.match(item.twoPiece, /[가-힣]|HP/)
    }
  }
})

test('인게임 보스 카드, 변형 계보, 이미지 보류, 회차별 전투와 지점을 대조한다', () => {
  source(audit.source)
  sameMembers(audit.registeredIds, bossCards.keys())
  sameMembers(Object.keys(audit.localizedNames), bossCards.keys())
  sameMembers(Object.keys(audit.gameSprites), bossCards.keys())
  const excluded = index(audit.excluded, 'gameId')
  for (const id of excluded.keys()) assert.ok(!bossCards.has(id))
  for (const b of bosses.values()) {
    korean(b.name)
    korean(b.counter)
    source(b.intelSource)
    assert.ok(b.intelSource.endsWith('/monster/' + b.gameId + '.json'))
    assert.ok([b.name, ...(b.aliases ?? [])].includes(audit.localizedNames[b.gameId]), '도감 원문의 한국어 이름 ' + b.gameId)
    if (!b.contents.length) assert.match(b.contentNote, /미확인/)
    b.contents.forEach(korean)
    for (const field of ['weaknesses', 'resistances']) {
      if (b[field] === null) korean(b.affinityNote)
      else {
        assert.ok(Array.isArray(b[field]))
        assert.equal(new Set(b[field]).size, b[field].length)
        for (const element of b[field]) assert.ok(manifest.elements[element], element)
      }
    }
    for (const ref of b.sources) source(references.get(ref).url)
    const seen = new Set([b.id])
    let parent = b.variantOf
    while (parent) {
      assert.ok(bosses.has(parent) && !seen.has(parent), b.name + ' 원본 관계')
      seen.add(parent)
      parent = bosses.get(parent).variantOf
    }
    if (b.baseEnemy) {
      assert.ok(!bossCards.has(b.baseEnemy.gameId))
      korean(b.baseEnemy.name)
      source(b.baseEnemy.source)
    }
    const a = art.get('bosses-' + b.gameId)
    if (a) {
      assert.equal(a.name, b.name)
      assert.equal(a.path, b.image)
      assert.equal(manifest.bosses[b.id].id, a.id)
      assert.equal(a.gameSprite, audit.gameSprites[b.gameId])
      assert.ok(!pending.has(b.gameId))
    } else {
      assert.equal(b.image, undefined)
      assert.equal(pending.get(b.gameId)?.name, b.name)
    }
  }
  assert.ok(Date.parse(parties.bossCodex.verifiedAt) < Date.parse(builds.verifiedAt))
  assert.equal(parties.bossCodex.version, '3.3')
  assert.equal(builds.version, '3.4')
  const story = parties.bossCodex.storyRule
  assert.deepEqual(story.weaknesses, [])
  assert.deepEqual(story.resistances, [])
  story.sources.forEach(id => source(references.get(id).url))
  for (const entry of pending.values()) {
    assert.equal(entry.gameSprite, audit.gameSprites[entry.gameId])
    assert.ok(bossCards.has(entry.gameId))
    source(entry.source)
    source(entry.identitySource)
    korean(entry.reason)
  }
  const rotation = parties.rotations.find(r => r.id === 'zzz-33-shiyu-defense-20261127')
  assert.equal(rotation.battles.filter(b => b.bossId === null).length, 6)
  for (const r of parties.rotations) {
    for (const b of r.battles) {
      const guide = battleGuide(parties, r.id, b.id)
      assert.equal(guide.boss, b.bossId ? bosses.get(b.bossId) : null)
      for (const rec of guide.recommendations) {
        for (const member of rec.team.members) {
          const ids = kits.get(member.agentId).teamIds
          if (rec.team.scope === 'general') assert.ok(ids.includes(rec.team.id))
        }
      }
    }
  }
  for (const team of parties.teams.filter(t => t.bangboo)) {
    assert.equal(art.get('bangboos-' + team.bangboo.gameId)?.name, team.bangboo.name)
  }
  assert.deepEqual(bossCards.get('30012').weaknesses, ['얼음', '에테르'])
  assert.deepEqual(bossCards.get('40009').resistances, [])
  assert.equal(bossCards.get('40009').variantOf, bossCards.get('40006').id)
  assert.notDeepEqual(bossCards.get('30008').resistances, bossCards.get('300083').resistances)
})

test('그림마다 로컬 경로·출처·확인한 파일 해시가 있고 고아 파일이 없다', () => {
  const paths = new Set()
  for (const asset of art.values()) {
    assert.match(asset.path, /^site\/assets\/(?:[\w-]+\/)+[\w-]+\.(?:webp|png|jpe?g)$/)
    source(asset.source)
    if (asset.identitySource) source(asset.identitySource)
    if (asset.kind === 'announcedAgents') {
      assert.match(asset.agentId, /^[a-z]+(?:-[a-z0-9]+)*$/)
      assert.equal(Object.hasOwn(asset, 'gameId'), false)
    } else assert.match(asset.gameId, /^\d+$/)
    const binary = fs.readFileSync(path.join(__dirname, '..', asset.path))
    assert.equal(createHash('sha256').update(binary).digest('hex'), asset.sha256, asset.name)
    paths.add(asset.path)
  }
  const indicators = require('../site/zzz-ability-indicator-assets.json')
  source(indicators.source)
  for (const icon of Object.values(indicators.indicators)) {
    assert.match(icon.path, /^site\/assets\/zzz\/abilities\/(?:met|unmet)\.webp$/)
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', icon.path))).digest('hex'), icon.sha256)
    paths.add(icon.path)
  }
  const dir = path.join(__dirname, '..', 'site/assets/zzz')
  for (const file of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) {
      const relative = path.relative(path.resolve(__dirname, '..'), path.join(file.parentPath ?? file.path, file.name))
      assert.ok(paths.has(relative.split(path.sep).join('/')), relative)
    }
  }
  for (const category of ['agents', 'engines', 'discs']) {
    const expected = category === 'agents' ? agents : category === 'engines' ? engines : discs
    sameMembers(Object.keys(manifest[category]), expected.keys())
  }
  sameMembers(Object.keys(manifest.announcedAgents), announced.map(agent => agent.id))
  for (const agent of announced) {
    const asset = manifest.announcedAgents[agent.id]
    assert.equal(asset?.agentId, agent.id)
    assert.equal(asset.name, agent.name)
    assert.equal(asset.path, agent.portrait)
    assert.equal(asset.source, agent.portraitSource)
    assert.equal(new URL(asset.source).hostname, 'fastcdn.hoyoverse.com')
    assert.equal(new URL(asset.identitySource).pathname, '/ko-kr/character')
    assert.ok(agent.sources.some(({ url }) => url === asset.identitySource))
    assert.ok(!agents.has(agent.id) && !kits.has(agent.id))
  }
  sameMembers(Object.keys(manifest.bosses), [...parties.bosses, ...atlas.bosses].filter(b => b.image).map(b => b.id))
  sameMembers(Object.keys(manifest.bangboos), new Set(parties.teams.flatMap(t => t.bangboo ? [t.bangboo.gameId] : [])))
  for (const [kind, key] of [['elements', 'element'], ['specialties', 'specialty'], ['ranks', 'rank']]) {
    sameMembers(Object.keys(manifest[kind]), new Set(roster.map(a => a[key])))
  }
  for (const [name, id] of [['서리','1091'], ['현묵','1371'], ['서슬','1431'], ['루멘','1581'], ['요원','1601']]) {
    const icon = manifest.elements[name]
    assert.equal(icon.agentId, id)
    source(icon.identitySource)
  }
  assert.equal(manifest.elements['요원'].baseElement, '불')
  source(manifest.elements['요원'].baseElementSource)
  const infinity = art.get('ranks-4-infinity')
  assert.equal(infinity.agentId, '1551')
  assert.notEqual(infinity.sha256, art.get('ranks-4').sha256)
})

test('일반 전투 방부 전용 도감은 43종의 실제 초상·조건·대체만 제공한다', () => {
  const entries = index(bangboo.entries, 'id')
  assert.equal(entries.size, 43)
  assert.ok(!entries.has('55098'), '이아스는 일반 전투 방부 목록에서 제외한다')
  const pictures = new Set()
  for (const item of entries.values()) {
    assert.match(item.id, /^5[34]\d{3}$/)
    assert.ok(['S', 'A'].includes(item.rank), item.name)
    for (const value of [item.name, item.summary, item.role, item.effect]) korean(value)
    source(item.source)
    assert.equal(item.image, manifest.bangboos[item.id]?.path || `site/assets/zzz-bangboo/${item.id}.webp`)
    const bytes = fs.readFileSync(path.join(__dirname, '..', item.image))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', item.name)
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', item.name)
    assert.ok(bytes.length > 100)
    assert.ok(Number.isInteger(item.condition.min) && item.condition.min >= 1 && item.condition.min <= 3, item.name)
    assert.ok(item.alternatives.length && item.alternatives.every(id => id !== item.id && entries.has(id)), item.name)
    if (item.image.startsWith('site/assets/zzz-bangboo/')) pictures.add(path.basename(item.image))
  }
  assert.deepEqual(new Set(fs.readdirSync(path.join(__dirname, '..', 'site/assets/zzz-bangboo'))), pictures)
})
