const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { codes, checkedAt } = require('../site/redeem-codes.json');
const { games } = require('../site/build.cjs');

// Set the clock to the dataset's verification date so past broadcast codes remain testable.
const now = Date.parse(checkedAt + 'T12:00:00+09:00');
const kstDay = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' });
function active(code) {
  if (code.validFrom && now < Date.parse(code.validFrom)) return false;
  if (!code.validThrough) return true;
  const end = code.validThrough.length === 10 ? Date.parse(code.validThrough + 'T15:00:00Z') : Date.parse(code.validThrough) + 1000;
  return now < end;
}
function compactDeadline({ validThrough, availability }) {
  if (availability === 'permanent') return '~영구';
  if (!validThrough) return '~??/??';
  if (validThrough.length === 10) return '~'+validThrough.slice(5).replace('-', '/');
  const time = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'}).format(new Date(validThrough));
  return '~'+kstDay.format(new Date(validThrough))+(time==='23:59'?'':' '+time);
}
const expires = c => c.availability==='permanent' ? Infinity : !c.validThrough ? Number.MAX_SAFE_INTEGER :
  Date.parse(c.validThrough.length===10 ? c.validThrough+'T14:59:59Z' : c.validThrough);
const activeCodes = game => codes.filter(c=>c.game===game && active(c)).sort((a,b)=>expires(a)-expires(b));

function measureSingleLines(panel) {
  const inBounds = (inner, outer) => inner && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
  const midY = box => (box.top + box.bottom) / 2;
  function textRects(element) {
    const range = document.createRange();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const rects = [];
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.textContent.trim() || text.parentElement.closest('.sr-only') || getComputedStyle(text.parentElement).visibility !== 'visible') continue;
      range.selectNodeContents(text);
      rects.push(...[...range.getClientRects()].filter(rect => rect.width > 0));
    }
    return rects;
  }
  const viewport = { left: 0, right: innerWidth };
  const panelBox = panel.getBoundingClientRect();
  const filters = [...panel.querySelectorAll('[data-code-filter]')];
  const first = filters[0].getBoundingClientRect();
  const tabs = filters.map((button, index) => {
    const box = button.getBoundingClientRect();
    const logo = button.querySelector('img').getBoundingClientRect();
    const labels = textRects(button);
    return box.height >= 44 && inBounds(box, panelBox) && inBounds(box, viewport) &&
      Math.abs(box.top - first.top) <= 1 && (!index || filters[index - 1].getBoundingClientRect().right <= box.left + 1) &&
      labels.length === 1 && inBounds(labels[0], box) && inBounds(logo, box) &&
      logo.right <= labels[0].left + 1 && Math.abs(midY(logo) - midY(labels[0])) <= 3;
  });
  const rows = [...panel.querySelectorAll('li:not([hidden])')].map(row => {
    const rowBox = row.getBoundingClientRect();
    const code = row.querySelector('code');
    const deadline = row.querySelector('.code-deadline');
    const copy = row.querySelector('button');
    const copyBox = copy.getBoundingClientRect();
    const codeText = textRects(code);
    const deadlineText = textRects(deadline);
    const copyText = textRects(copy);
    const sameLine = [codeText, deadlineText, copyText].every(rects => rects.length === 1) &&
      codeText[0].right <= deadlineText[0].left + 1 && deadlineText[0].right <= copyBox.left + 1 &&
      [deadlineText[0], copyText[0]].every(rect => Math.abs(midY(rect) - midY(codeText[0])) <= 3);
    return { code: code.textContent, sameLine, fits: inBounds(rowBox, panelBox) && inBounds(rowBox, viewport) &&
      [codeText[0], deadlineText[0], copyBox].every(rect => inBounds(rect, rowBox)) &&
      inBounds(codeText[0], code.parentElement.getBoundingClientRect()) &&
      inBounds(deadlineText[0], deadline.getBoundingClientRect()) && inBounds(copyText[0], copyBox) };
  });
  return { tabs, rows };
}

async function verifyRedeemGames(page, home) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto(new URL('#redeem-codes', home).href);
  const panel = page.locator('#redeem-codes');
  const summary = panel.locator(':scope > summary');
  const buttons = panel.locator('[data-code-filter]');
  await buttons.first().waitFor();
  assert.equal(await panel.evaluate(node => node.open), true);
  assert.deepEqual(await buttons.evaluateAll(nodes => nodes.map(button => button.dataset.codeFilter)), games.map(({id}) => id));
  const calendarFilter = await page.locator('[data-calendar-game]').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-pressed')));
  for (const [index, {id, name}] of games.entries()) {
    const button = panel.getByRole('button', { name, exact: true });
    if (index) await button.press('Enter');
    assert.equal(await button.getAttribute('data-code-filter'), id);
    assert.equal(await panel.locator('[data-code-filter][aria-pressed="true"]').count(), 1);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.ok(await button.locator('img').evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }));
    const expected = activeCodes(id);
    const rows = panel.locator('li:visible');
    assert.deepEqual(await rows.locator('code').allTextContents(), expected.map(({code}) => code), id);
    assert.deepEqual(await rows.locator('.code-deadline').allInnerTexts(), expected.map(compactDeadline), id);
    assert.deepEqual(await rows.evaluateAll(nodes => nodes.map(row => row.dataset.game)), expected.map(() => id), id);
    for (const [rowIndex, item] of expected.entries()) {
      if (!item.validThrough && item.availability !== 'permanent') continue;
      const row = rows.nth(rowIndex);
      const title = await row.locator('.code-deadline').getAttribute('title');
      const snapshot = await row.ariaSnapshot();
      assert.ok(title && snapshot.includes(title), `${item.code} exposes the full deadline to screen readers · ${snapshot}`);
    }
    assert.equal(await summary.locator('small').innerText(), expected.length ? expected.length + '개' : '현재 없음');
    assert.doesNotMatch(await summary.innerText(), /미사용|사용함/);
    assert.equal(await panel.locator('input[type=checkbox]').count(),0);
    assert.equal(await panel.locator('[data-empty]').isVisible(), expected.length === 0);
    const geometry = await panel.evaluate(measureSingleLines);
    for (const [i, fits] of geometry.tabs.entries()) assert.ok(fits, `${games[i].id} has an unclipped logo and name on the single filter line`);
    for (const {code, fits, sameLine} of geometry.rows) {
      assert.ok(sameLine, `${id}/${code} has the full code, deadline, and copy on one line`);
      assert.ok(fits, `${id}/${code} is not clipped at the viewport edge`);
    }
    for (const [index, item] of expected.entries()) {
      const row = rows.nth(index);
      const disclosure = row.locator('summary.code-deadline');
      const title = await disclosure.getAttribute('title');
      const detail = row.getByText(title, { exact: true });
      assert.ok(await detail.isHidden());
      await disclosure.press('Enter');
      assert.ok(await detail.isVisible(), `${item.code} shows its detailed deadline on demand`);
      assert.ok(await detail.evaluate(node => {
        const box = node.getBoundingClientRect();
        const row = node.closest('li').getBoundingClientRect();
        return box.left >= row.left - 1 && box.right <= row.right + 1 && node.scrollWidth <= node.clientWidth + 1;
      }), `${item.code} keeps deadline details inside the list`);
      await disclosure.press('Enter');
      assert.ok(await detail.isHidden());
    }
  }
  assert.deepEqual(await page.locator('[data-calendar-game]').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-pressed'))), calendarFilter);
  const firstCode = codes.find(active);
  if (!firstCode) return;
  const selected = firstCode.game;
  const other = games.find(({id}) => id !== selected && codes.some(code => code.game === id && active(code))) || games.find(({id}) => id !== selected);
  const choose = panel.locator(`[data-code-filter="${selected}"]`);
  const chooseOther = panel.locator(`[data-code-filter="${other.id}"]`);
  // A touch-capable Windows host can report touch points even in a mouse-only desktop context.
  if (page.viewportSize().width < 768) await choose.tap();
  else await choose.click();
  await summary.press('Space');
  await summary.press('Space');
  assert.equal(await choose.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: text => { window.lastCopiedRedeemCode = text; return Promise.resolve(); } },
  }));
  const copy = panel.getByRole('button', { name: firstCode.code + ' 복사', exact: true });
  await copy.press('Enter');
  assert.equal(await page.evaluate(() => window.lastCopiedRedeemCode), firstCode.code, 'copy uses only the exact code');
  assert.equal(await panel.getByRole('status').textContent(), firstCode.code + ' 복사됨');
  await page.evaluate(() => { navigator.clipboard.writeText = () => new Promise(resolve => { window.finishRedeemCopy = resolve; }); });
  await copy.press('Enter');
  await chooseOther.press('Space');
  await page.evaluate(() => window.finishRedeemCopy());
  assert.equal(await panel.getByRole('status').textContent(), '');
  await choose.press('Enter');
  // Expire just this game's records, with keyboard focus on the disappearing row.
  await copy.focus();
  await panel.locator(`li[data-game="${selected}"]`).evaluateAll(rows => {
    rows.forEach(row => { row.dataset.end = '1'; });
    window.dispatchEvent(new Event('pageshow'));
  });
  assert.equal(await panel.locator('li:visible').count(), 0);
  assert.equal(await panel.locator('[data-empty]').innerText(), '현재 안내할 코드가 없습니다.');
  assert.equal(await summary.locator('small').innerText(), '현재 없음');
  assert.ok(await choose.evaluate(b => b === document.activeElement));
  await chooseOther.press('Enter');
  assert.deepEqual(await panel.locator('li:visible code').allTextContents(), activeCodes(other.id).map(({code}) => code));
  assert.deepEqual(await page.locator('[data-calendar-game]').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-pressed'))), calendarFilter);
}

async function verifyRedemptionWindow(browser, home) {
  const item = codes.find(code => code.validFrom && code.validThrough?.includes('T'));
  if (!item) return;
  const start = Date.parse(item.validFrom);
  const end = Date.parse(item.validThrough) + 1000;
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, offline: home.startsWith('file:') });
  try {
    await page.clock.install({ time: new Date(start - 20000) });
    await page.clock.pauseAt(new Date(start - 1000));
    await page.goto(new URL('#redeem-codes', home).href);
    const panel = page.locator('#redeem-codes');
    const button = panel.locator('[data-code-filter="' + item.game + '"]');
    await button.press('Enter');
    const row = panel.locator('li').filter({ has: page.getByText(item.code, { exact: true }) });
    assert.equal(await row.count(), 1);
    assert.ok(await row.isHidden());
    if (await panel.locator('[data-empty]').isVisible()) assert.match(await panel.locator('[data-empty]').innerText(), /KST부터/);
    await page.clock.fastForward(1000);
    assert.ok(await row.isVisible(), 'code appears at the announced opening time');
    assert.equal(await row.locator('.code-deadline').innerText(), compactDeadline(item));
    assert.ok((await panel.evaluate(measureSingleLines)).rows.every(code => code.sameLine && code.fits));
    await row.locator('button').focus();
    await page.clock.fastForward(end - start - 1);
    assert.ok(await row.isVisible());
    await page.clock.fastForward(1);
    assert.ok(await row.isHidden());
    assert.ok(await button.evaluate(node => node === document.activeElement));
  } finally { await page.close(); }
}

module.exports = { verifyRedeemGames };
if (require.main === module) {
  (async () => {
    const home = process.argv[2] || pathToFileURL(path.join(__dirname, '../index.html')).href;
    const browser = await require('playwright').chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH || undefined });
    try {
      await verifyRedemptionWindow(browser, home);
      for (const width of [320, 390, 1280]) {
        for (const colorScheme of ['light', 'dark']) {
          const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : 844 },
            colorScheme, offline: home.startsWith('file:'), hasTouch: width < 768 });
          try {
            const page = await context.newPage();
            await verifyRedeemGames(page, home);
            console.log(`PASS ${width}px ${colorScheme}: six single-line game filters, compact code rows, expiry, keyboard, and copy`);
          } finally { await context.close(); }
        }
      }
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
