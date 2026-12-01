const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildArchive } = require('../site/build.cjs');
const { agents } = require('../site/zzz-agents.json');

const root = path.join(__dirname, '..');
const prefix = '/fluffy-archive/';
const catalogPath = prefix + 'games/zzz/index.html';
const bossPath = prefix + 'games/zzz/bosses/index.html';
const origins = {
  recommendations: 'https://zzz-recommendations.test',
  schedules: 'https://zzz-schedules.test',
  empty: 'https://zzz-empty.test',
};
const schedules = [{
  id: 'qa-zzz-schedule', game: 'zzz', type: 'endgame', version: '3.3', title: '시유 방어전 · 검증 회차',
  start: '2026-11-20T05:00:00+09:00', end: '2026-12-02T05:00:00+09:00',
  sourceUrl: 'https://zenless.hoyoverse.com/ko-kr/news/166963', rewards: [],
}];
const agent = id => agents.find(item => item.id === id);
const official = { label: '공식 자료', url: 'https://example.com/zzz-qa-source' };
const fixture = {
  teams: [
    {
      id: 'qa-starter', name: '기본 편성 예시', reason: '격파와 지원 뒤에 딜러가 공격합니다.', sources: [official],
      members: [
        { agentId: '1081', role: '공격', alternatives: [{ agentId: '1041', condition: '불 약점이 있을 때' }] },
        { agentId: '1011', role: '격파' },
        { agentId: '1031', role: '지원' },
      ],
      variants: [{
        changes: [{ fromAgentId: '1081', toAgentId: '1061' }, { fromAgentId: '1011', toAgentId: '1071' }],
        condition: '두 슬롯을 함께 바꾸는 경우',
      }],
    },
    ...[
      ['qa-other', '다른 편성 예시', '1091', '1101'],
      ['qa-extra', '추가 편성 예시', '1111', '1121'],
    ].map(([id, name, attacker, support]) => ({
      id, name, reason: '격파 후 공격합니다.',
      members: [{ agentId: attacker, role: '공격' }, { agentId: '1011', role: '격파' }, { agentId: support, role: '지원' }],
    })),
  ],
  bosses: [
    { id: 'qa-boss', name: '전투 검증 대상', image: agent('1081').portrait, weaknesses: ['불'], tips: ['공격 전에 패턴을 확인합니다.'] },
    { id: 'qa-traits', name: '약점만 확인한 대상', resistances: ['물리'] },
  ],
  rotations: [{
    id: 'qa-rotation', mode: '위험한 강습전', version: '3.3', label: '검증용 과거 회차',
    start: '2026-11-11', end: '2026-12-01T16:00+09:00',
    encounters: [{
      id: 'qa-encounter', bossId: 'qa-boss', label: '시련', modifier: '이 회차에서만 적용되는 보정',
      recommendations: [{ teamId: 'qa-starter', reason: '이 지점의 약점을 활용합니다.' }],
    }],
  }],
};

function buildPages(variant) {
  const temp = path.resolve(os.tmpdir());
  const work = fs.mkdtempSync(path.join(temp, 'fluffy-zzz-qa-'));
  const site = path.join(work, 'site');
  try {
    fs.mkdirSync(site);
    for (const file of fs.readdirSync(path.join(root, 'site'), { withFileTypes: true })) {
      if (file.isFile() && /\.(css|js|json)$/.test(file.name) && file.name !== 'zzz-recommendations.json') {
        fs.copyFileSync(path.join(root, 'site', file.name), path.join(site, file.name));
      }
    }
    const calendar = JSON.parse(fs.readFileSync(path.join(site, 'calendar.json'), 'utf8'));
    calendar.events = calendar.events.filter(event => event.game !== 'zzz' || event.type !== 'endgame');
    if (variant === 'schedules') calendar.events.push(...schedules);
    fs.writeFileSync(path.join(site, 'calendar.json'), JSON.stringify(calendar));
    if (variant === 'recommendations') fs.writeFileSync(path.join(site, 'zzz-recommendations.json'), JSON.stringify(fixture));
    buildArchive(work, require('../art.json'));
    return new Map([catalogPath, bossPath].map(url =>
      [url, fs.readFileSync(path.join(work, url.slice(prefix.length)), 'utf8')]));
  } finally {
    assert.equal(path.dirname(path.resolve(work)), temp);
    assert.ok(path.basename(work).startsWith('fluffy-zzz-qa-'));
    fs.rmSync(work, { recursive: true, force: true });
  }
}

async function servePages(context, pages) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const output = pages.get(url.origin);
    if (!output || !url.pathname.startsWith(prefix)) return route.abort();
    if (output.has(url.pathname)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: output.get(url.pathname) });
    }
    const relative = url.pathname.slice(prefix.length);
    if (!/^site\/[\w./-]+$/.test(relative) || relative.split('/').includes('..')) return route.abort();
    const file = path.join(root, relative);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
}

async function verifyZzzRecommendations(browser) {
  const pages = new Map(Object.entries(origins).map(([variant, origin]) => [origin, buildPages(variant)]));
  for (const width of [320, 390, 1280]) {
    const touch = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: width === 320 ? 568 : 844 },
      hasTouch: touch,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    try {
      if (width === 390) {
        await context.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
      }
      await servePages(context, pages);
      const page = await context.newPage();
      const activate = control => touch ? control.tap() : control.click();
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(origins.recommendations + catalogPath);
      const first = await page.locator('[data-agent]').first().boundingBox();
      assert.ok(first.y + first.height <= page.viewportSize().height, '추천 진입 링크가 첫 카드 위치를 밀지 않는다');
      const search = page.locator('[data-character-query]');
      const sort = page.locator('[data-character-sort]');
      await search.fill('ㅇ');
      await sort.selectOption('name-desc');
      await activate(page.locator('.zzz-filters summary'));
      const lightning = page.locator('[data-character-element="전기"]');
      await activate(lightning);
      const tile = page.locator('[data-agent="1011"]');
      const dialog = page.locator('#agent-detail');
      const recommendations = dialog.locator('[data-agent-recommendations]');
      const names = () => page.locator('[data-agent]:visible .zzz-agent-name').allTextContents();
      const beforeNames = await names();
      if (touch) await activate(tile);
      else await tile.press('Enter');
      await dialog.waitFor({ state: 'visible' });
      assert.equal(await dialog.getByRole('heading', { level: 2 }).innerText(), agent('1011').name);
      const starter = recommendations.locator('[data-zzz-team="qa-starter"]');
      assert.equal(await starter.count(), 1);
      assert.equal(await starter.locator('.zzz-team-members > li').count(), 3);
      const current = starter.locator('.zzz-team-person.zzz-team-current strong');
      assert.equal(await current.evaluate(el => el.firstChild.textContent), agent('1011').name);
      assert.match(await current.textContent(), /현재 보고 있는 에이전트/);
      assert.ok(await starter.locator('.zzz-team-members > li > div img').evaluateAll(async images => {
        await Promise.all(images.map(image => image.decode()));
        return images.every(image => image.naturalWidth > 0 && new URL(image.src).pathname.startsWith('/fluffy-archive/site/assets/'));
      }));
      const more = recommendations.locator('.zzz-other-teams');
      assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 2);
      assert.ok(await fits());
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));

      if (width === 320) {
        await activate(starter.locator('.zzz-team-alternatives summary'));
        assert.equal(await starter.locator('.zzz-team-alternatives li p').innerText(), '불 약점이 있을 때');
        await activate(starter.locator('.zzz-team-variants summary'));
        assert.equal(await starter.locator('.zzz-team-variants .zzz-team-changes li').count(), 2);
        assert.equal(await starter.locator('.zzz-team-variants p').innerText(), '두 슬롯을 함께 바꾸는 경우');
        await activate(more.locator('summary'));
        assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 3);
        const evidence = starter.locator('.zzz-team-evidence');
        assert.ok(!(await evidence.getByRole('link').isVisible()));
        await activate(evidence.locator('summary'));
        assert.equal(await evidence.getByRole('link', { name: official.label }).count(), 1);
      }

      const link = dialog.locator('[data-agent-boss="qa-boss"]');
      await link.scrollIntoViewIfNeeded();
      assert.ok(await dialog.getByRole('button', { name: '닫기' }).evaluate(button => {
        const b = button.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight;
      }));
      const urlBefore = page.url();
      const previousScroll = await dialog.evaluate(el => [window.scrollY, el.scrollTop]);
      if (width === 320) assert.ok(previousScroll[1] > 0, '긴 상세의 스크롤 복귀를 검증한다');
      await Promise.all([
        page.waitForURL(origins.recommendations + bossPath + '#qa-boss'),
        activate(link),
      ]);
      const subject = page.locator('#qa-boss');
      assert.equal(await page.locator(':target').getAttribute('id'), 'qa-boss');
      const matchup = subject.locator('.zzz-encounter');
      assert.equal(await matchup.locator('[data-zzz-team="qa-starter"]').count(), 1);
      assert.equal(await matchup.locator('.zzz-team-reason').innerText(), '이 지점의 약점을 활용합니다.');
      assert.match(await matchup.locator('.zzz-encounter-period').innerText(), /검증용 과거 회차.*2026-11-11 ~ 2026-12-01 16:00 KST/);
      assert.equal(await matchup.locator('time').last().getAttribute('datetime'), fixture.rotations[0].end);
      assert.ok(await subject.locator('.zzz-boss-title img').evaluate(async image => {
        await image.decode();
        return image.naturalWidth > 0;
      }));
      assert.ok(await subject.isVisible());
      assert.ok(await page.locator('#qa-traits').isHidden(), '선택한 보스의 설명만 보여 준다');
      assert.ok(await fits());

      if (width !== 320) {
        await activate(page.locator('.zzz-boss-index a[href="#qa-traits"]'));
        const traits = page.locator('#qa-traits');
        assert.ok(await traits.isVisible());
        assert.equal(await traits.locator('[data-zzz-team]').count(), 0);
        assert.equal(await traits.locator('.zzz-boss-traits dd').innerText(), '물리');
        assert.ok(await subject.isHidden());
        await activate(page.locator('[data-zzz-catalog-return]'));
      } else {
        await page.goBack();
      }
      await page.waitForURL(urlBefore);
      await dialog.waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.activeElement?.matches('[data-agent-boss="qa-boss"]'));
      assert.equal(await sort.inputValue(), 'name-desc');
      assert.equal(await search.inputValue(), 'ㅇ');
      assert.equal(await lightning.getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await names(), beforeNames);
      const afterScroll = await dialog.evaluate(el => [window.scrollY, el.scrollTop]);
      afterScroll.forEach((value, index) => assert.ok(Math.abs(value - previousScroll[index]) < 8, '뒤로 갈 때 목록과 상세의 스크롤을 유지한다'));
      if (width === 320) assert.equal(await recommendations.locator('[data-zzz-team]:visible').count(), 3);
      const close = dialog.getByRole('button', { name: '닫기' });
      if (touch) await activate(close);
      else await close.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await tile.evaluate(el => el === document.activeElement));
      assert.deepEqual(pageErrors, []);

      if (width === 390) {
        await page.goto(origins.schedules + catalogPath);
        const calendar = page.getByRole('link', { name: /강습전·시유 방어전 일정/ });
        await Promise.all([page.waitForURL(origins.schedules + bossPath), activate(calendar)]);
        assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '강습전·시유 방어전');
        assert.deepEqual(await page.locator('.zzz-endgame-schedules h2').allTextContents(), schedules.map(item => item.title));
        const urls = await page.getByRole('link', { name: /공식 회차 공지/ }).evaluateAll(links => links.map(link => link.href));
        assert.deepEqual(urls, schedules.map(item => new URL(item.sourceUrl).href));
        assert.equal(await page.locator('[data-zzz-team]').count(), 0);

        await page.goto(origins.empty + catalogPath);
        assert.equal(await page.locator('.info-board a[href*="/bosses/"]').count(), 0);
        await page.goto(origins.empty + bossPath + '#qa-boss');
        assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '보스별 추천');
        assert.ok(await page.getByRole('link', { name: /젠레스 존 제로 자료실/ }).isVisible());
        assert.equal(await page.locator('[data-zzz-team], .zzz-boss-index').count(), 0);
      }
    } finally {
      await context.close();
    }
  }
}

module.exports = { verifyZzzRecommendations };
