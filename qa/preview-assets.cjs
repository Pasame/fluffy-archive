'use strict';
// Optional maintenance step. Generate small browser sources from unchanged
// local artwork. The production build needs only Node and the checked-in files.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const manifest = path.join(root, 'site', 'preview-index.json');
const folder = path.join(root, 'site', 'previews');

// Run after a normal build. Do not bundle unused artwork or Aha's
// self-contained calculator icons into every visitor's lookup table.
function publishedImages() {
  const found = new Set();
  for (const dir of ['', 'games', 'guides', 'search', 'tools']) {
    const files = dir ? fs.readdirSync(path.join(root, dir), { recursive:true }) : ['index.html'];
    for (const file of files) {
      if (!file.endsWith('index.html')) continue;
      const html = fs.readFileSync(path.join(root, dir, file), 'utf8');
      for (const [source] of html.matchAll(/site\/(?:assets\/[^'"&\\?#\s<>]+?|raccoon)\.(?:png|webp|jpe?g)/ig)) found.add(source);
    }
  }
  return found;
}

function checksum(data) {
  return createHash('sha256').update(data).digest('hex').slice(0, 20);
}
const profile = 'max192-webp90-v1';
function key(bytes) {
  return createHash('sha256').update(profile).update(bytes).digest('hex').slice(0, 20);
}

async function encode(page, buffer) {
  return page.evaluate(async encoded => {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const source = await createImageBitmap(new Blob([bytes]));
    const scale = Math.min(1, 192 / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close();
    return canvas.toDataURL('image/webp', .9).split(',')[1];
  }, buffer.toString('base64'));
}

function check(source, row, bytes) {
  const [id, digest] = row;
  assert.equal(id, key(bytes), source + ' 원본이 변경되었습니다. 미리보기를 다시 생성하세요.');
  const file = fs.readFileSync(path.join(folder, id + '.webp'));
  assert.equal(file.toString('ascii', 8, 12), 'WEBP', source);
  assert.equal(checksum(file), digest, source);
  assert.ok(file.length < bytes.length, source);
  return file.length;
}

async function refresh(write) {
  const index = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  let next = index;
  if (write) {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_CHROME_PATH || undefined });
    try {
      const page = await browser.newPage({ offline:true });
      fs.mkdirSync(folder, { recursive:true });
      next = {};
      for (const source of [...publishedImages()].sort()) {
        assert.match(source, /^site\/(?:raccoon\.png|assets\/(?!.*\.\.\/).+)$/);
        const file = path.join(root, source);
        if (fs.statSync(file).size < 32768) continue;
        const bytes = fs.readFileSync(file);
        if (bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.includes('ANIM')) continue;
        const id = key(bytes);
        const output = path.join(folder, id + '.webp');
        if (index[source]?.[0] === id && fs.existsSync(output) && checksum(fs.readFileSync(output)) === index[source][1]) {
          next[source] = index[source];
          continue;
        }
        const small = Buffer.from(await encode(page, bytes), 'base64');
        if (small.length * 1.4 >= bytes.length) continue;
        assert.equal(small.toString('ascii',8,12), 'WEBP', source);
        fs.writeFileSync(output, small);
        next[source] = [id, checksum(small)];
      }
    } finally { await browser.close(); }
  }
  let original = 0, small = 0;
  for (const [source, row] of Object.entries(next)) {
    const bytes = fs.readFileSync(path.join(root, source));
    original += bytes.length;
    small += check(source, row, bytes);
  }
  assert.ok(small > 0);
  if (write) fs.writeFileSync(manifest, JSON.stringify(next, null, 2) + '\n');
  console.log('PASS',Object.keys(next).length,'개 미리보기',original,'→',small,'bytes');
  const used = new Set(Object.values(next).map(([key]) => key + '.webp'));
  const unused = fs.readdirSync(folder).filter(name => !used.has(name));
  if (unused.length) console.warn('사용하지 않는 파일', unused.length, unused.slice(0,3));
}

if (require.main === module) refresh(process.argv.includes('--write')).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
