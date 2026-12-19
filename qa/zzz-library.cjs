const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { engines, profiles } = require('../site/zzz-agent-profiles.json')
const skillBook = require('../site/skill-guides/zzz.json')
const engineRanks = new Map(engines.map(({ gameId, rank }) => [gameId, rank]))
const catalog = require('../site/zzz-catalog-assets.json')
const { catalogAssetKinds } = require('../site/zzz-catalog-icons.cjs')
const { entries: bangboos } = require('../site/zzz-bangboo.json')
const catalogAssets = catalogAssetKinds.flatMap(kind => Object.values(catalog[kind]))
const assets = [...new Set([...catalogAssets.map(asset => asset.path), ...bangboos.map(item => item.image)])]
const { teams } = require('../site/zzz-boss-teams.json')
const { orderedBosses } = require('../site/zzz-boss-atlas.cjs')
const { previewFor } = require('../site/preview-images.cjs')
const { bosses, listed, rotations } = require('./field-guide.cjs')
const publishedMembers = new Map(teams.map(team => [team.id, team.members.map(member => member.agentId)]))

async function verifyZzzLibrary(browser, qaContext, testUrl) {
  for (const width of [320, 390, 1280]) {
    const context = await qaContext(browser, { viewport: { width, height: 800 }, hasTouch: width < 600 })
    try {
      const page = await context.newPage()
      const index = testUrl('games', 'zzz', 'bosses', 'index.html')
      // Test the historical index after all recorded seasons have ended.
      const lastEnd = Math.max(...rotations.map(r => Date.parse(r.end)).filter(Number.isFinite))
      await page.clock.setFixedTime(new Date(lastEnd + 1))
      await page.goto(index)
      const links = page.locator('[data-zzz-boss-card] [data-zzz-boss-link]')
      const cards = page.locator('section.zzz-boss:not(.zzz-stage)')
      const stageIds = [...rotations].sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
        .flatMap(r => r.battles.filter(b => b.bossId === null).map(b => b.id))
      assert.deepEqual(await page.locator('section.zzz-stage').evaluateAll(nodes => nodes.map(n => n.id)), stageIds)
      assert.equal(await cards.count(), 0)
      assert.deepEqual(await links.evaluateAll(nodes => nodes.map(n => n.dataset.zzzBossLink)),
        orderedBosses(listed).map(({ boss }) => boss.id))
      for (const id of ['enemy-30004', 'enemy-300042', 'integrated-girtablullu']) {
        const link = links.and(page.locator(`[data-zzz-boss-link="${id}"]`))
        if (width < 600) await link.tap()
        else {
          await link.focus()
          await page.keyboard.press('Enter')
        }
        const boss = bosses.find(b => b.id === id)
        const card = page.locator(`section#${id}`)
        await card.waitFor({ state: 'visible' })
        assert.equal(page.url(), testUrl('games', 'zzz', 'bosses', id, 'index.html'))
        assert.ok((await card.innerText()).includes(boss.counter))
        const portrait = await card.locator('.zzz-boss-title img').evaluate(async img => {
          await img.decode()
          return { original: img.src, displayed: img.currentSrc }
        })
        assert.equal(portrait.original, testUrl(boss.image))
        assert.equal(portrait.displayed, testUrl(previewFor(boss.image) || boss.image))
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await Promise.all([page.waitForURL(index), page.goBack()])
      }
      if (width === 1280) {
        const checked = await page.evaluate(async urls => {
          const dimensions = []
          for (let i = 0; i < urls.length; i += 16) {
            const group = await Promise.all(urls.slice(i, i + 16).map(async url => {
              const image = new Image()
              image.src = url
              await image.decode()
              return [image.naturalWidth, image.naturalHeight]
            }))
            dimensions.push(...group)
          }
          return dimensions
        }, assets.map(asset => testUrl(asset)))
        assert.equal(checked.length, assets.length)
        assert.ok(checked.every(([w, h]) => w > 0 && h > 0))
      }
    } finally {
      await context.close()
    }
  }
  if (existsSync(join(__dirname, '../games/zzz/agents', profiles[0].agentId, 'index.html'))) {
    await verifyZzzProfilePages(browser, qaContext, testUrl)
  }
  console.log(`PASS 젠레스 보스 ${bosses.length}개 · 실제 이미지 ${assets.length}개 디코딩 · 320/390/1280px`)
}

async function verifyZzzProfilePages(browser, qaContext, testUrl) {
  for (const width of [320, 390, 1280]) {
    const context = await qaContext(browser, { viewport: { width, height: 800 }, hasTouch: width < 600 })
    try {
      const page = await context.newPage()
      const cases = width === 1280 ? profiles : profiles.filter(p => ['1011', '1121', '1381', '1551'].includes(p.agentId))
      for (const profile of cases) {
        await page.goto(testUrl('games', 'zzz', 'agents', profile.agentId, 'index.html'))
        const body = page.locator(`[data-zzz-agent-profile="${profile.agentId}"]`)
        assert.equal(await body.locator('h1').innerText(), profile.name)
        const operations = body.locator('#zzz-profile-operations')
        assert.ok(await operations.evaluate(el => el.open))
        const skills = skillBook.characters[profile.agentId].skills
        assert.deepEqual(await operations.locator('.skill-priority:visible .skill-caption').evaluateAll(captions =>
          captions.map(el => el.firstChild.textContent.trim())), skills.map(skill => skill.label))
        assert.ok(await operations.locator('.skill-flow:visible img').count() >= 2)
        for (const option of profile.weaponOptions) {
          const button = body.locator(`[data-profile-choice="w-engine"] [data-profile-option="${option.id}"]`)
          if (width < 600) await button.tap()
          else await button.press('Enter')
          const panel = body.locator(`#w-engine-${option.id}`)
          await panel.waitFor({ state: 'visible' })
          assert.ok((await panel.innerText()).includes(option.reason))
          const rank = engineRanks.get(option.id)
          for (const region of [button, panel.locator('h3')]) {
            if (rank) assert.equal(await region.locator(`[data-engine-rank="${rank}"]`).innerText(), `${rank}급`)
            if (option.kind) assert.equal(await region.locator('.weapon-meta small').first().innerText(), option.kind)
          }
          const src = await button.locator('img').evaluate(async img => { await img.decode(); return img.currentSrc })
          assert.equal(src, testUrl(option.image))
        }
        for (const build of profile.discBuilds) {
          const button = body.locator(`[data-profile-choice="disc"] [data-profile-option="${build.id}"]`)
          if (profile.discBuilds.length === 1) assert.equal(await button.count(), 0)
          else if (width < 600) await button.tap()
          else await button.press('Enter')
          const panel = body.locator(`#disc-${build.id}`)
          await panel.waitFor({ state: 'visible' })
          assert.deepEqual(await panel.locator('[data-disc-slot] [data-disc-main-stat]').allTextContents(),
            build.slots.map(s => s.mainStat))
          assert.deepEqual(await panel.locator('[data-disc-slot] img').evaluateAll(images =>
            Promise.all(images.map(async img => { await img.decode(); return img.currentSrc }))),
            build.slots.map(s => testUrl(s.image)))
        }
        for (const item of profile.cinema) {
          const step = body.locator(`#mindscape details[data-mindscape="${item.level}"]`)
          assert.equal(await step.getAttribute('open'), null)
          await step.locator(':scope > summary').press('Enter')
          const actual = await step.innerText()
          if (item.verified === false) assert.ok(actual.includes(item.name) && actual.includes('미공개'))
          else assert.ok(actual.includes(item.name) && actual.includes(item.effect))
        }
        if (profile.teamIds.length) {
          const selector = body.locator('[data-zzz-formation]')
          const payload = JSON.parse(await selector.locator('[data-zzz-formation-data]').textContent())
          const choices = new Set(payload.groups.flatMap(group => group.entries.map(entry => entry.id)))
          const templateRows = await selector.locator('template[data-zzz-formation-template]').evaluateAll(nodes =>
            nodes.map(template => {
              const card = template.content.querySelector('[data-zzz-team]')
              return [
                template.dataset.zzzFormationTemplate,
                card?.dataset.zzzTeam,
                [...template.content.querySelectorAll('[data-zzz-team-primary]')].map(person => person.dataset.zzzTeamPrimary),
              ]
            }))
          const templates = new Map(templateRows.map(([key, cardId, members]) => [key, {cardId, members}]))
          assert.equal(templates.size, templateRows.length, '동일 편성으로 연결되는 템플릿은 하나만 있어야 한다')
          const current = selector.locator('[data-zzz-formation-active] [data-zzz-team]')
          assert.equal(await current.count(), 1, '열려 있는 편성 하나만 실제 본문에 표시한다')
          for (const id of profile.teamIds) {
            assert.ok(choices.has(id), profile.agentId + '/' + id + ' selection')
            assert.equal(templates.get(id)?.cardId, id, profile.agentId + '/' + id + ' card')
            assert.deepEqual(templates.get(id).members, publishedMembers.get(id), profile.agentId + '/' + id + ' ordered members')
          }
          if (profile === cases[0]) {
            const activeId = await current.getAttribute('data-zzz-team')
            const other = profile.teamIds.find(id => id !== activeId)
            if (other) {
              const shared = new URL(page.url())
              shared.searchParams.set('formation', other)
              shared.hash = 'recommended-teams'
              await page.goto(shared.href)
              await selector.locator('[data-zzz-formation-active] [data-zzz-team="' + other + '"]').waitFor({ state: 'visible' })
              assert.deepEqual(await current.locator('[data-zzz-team-primary]').evaluateAll(nodes =>
                nodes.map(person => person.dataset.zzzTeamPrimary)), publishedMembers.get(other))
            }
          }
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
    } finally {
      await context.close()
    }
  }
  console.log(`PASS 젠레스 에이전트 ${profiles.length}명 · W-엔진 전환 · 세팅별 6슬롯 · M1~M6 · 팀 링크`)
}

module.exports = { verifyZzzLibrary, verifyZzzProfilePages }
