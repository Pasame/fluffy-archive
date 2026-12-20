const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const scripts = require('../package.json').scripts;
const docs = ['.', 'docs', 'docs/history', 'qa', 'site'].flatMap(dir =>
  fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.md')).map(f => path.join(dir, f))
);

test('작업 지침의 상대 링크와 현재 실행 명령이 실제 저장소를 가리킨다', () => {
  const missing = [];
  for (const doc of docs) {
    const file = path.join(root, doc);
    const text = fs.readFileSync(file, 'utf8');
    for (const [, href] of text.matchAll(/\]\(([^()\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(href)) continue;
      const [url, anchor] = href.split('#');
      const relative = decodeURIComponent(url.split('?')[0]);
      const target = relative ? path.resolve(path.dirname(file), relative) : file;
      if (!fs.existsSync(target)) missing.push(doc + ' → ' + href);
      else if (anchor && target.endsWith('.md')) {
        const headings = fs.readFileSync(target, 'utf8').split(/\r?\n/).filter(line => /^#+ /.test(line))
          .map(line => line.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-'));
        if (!headings.includes(decodeURIComponent(anchor))) missing.push(doc + ' → ' + href);
      }
    }
    // Historical reports quote the commands of the version they tested.
    if (path.dirname(doc) === path.join('docs', 'history')) continue;
    for (const [, files] of text.matchAll(/\bnode +(?:--test +)?((?:[\w./-]+\.c?js\b *)+)/g)) {
      for (const src of files.trim().split(/ +/)) {
        if (!fs.existsSync(path.join(root, src))) missing.push(doc + ' → ' + src);
      }
    }
    for (const [, script] of text.matchAll(/\bnpm run ([\w:-]+)/g)) {
      if (!Object.hasOwn(scripts, script)) missing.push(doc + ' → npm run ' + script);
    }
  }
  assert.deepEqual(missing, []);
});
