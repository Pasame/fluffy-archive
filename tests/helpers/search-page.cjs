'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const searchCards = require('../../site/search-card.js');

// Validate every entry including those outside the first 20. Use the actual
// directory built for the fixture (which may contain a different roster).
function searchPage(root = path.resolve(__dirname, '../..')) {
  const read = file => fs.readFileSync(path.join(root,file),'utf8');
  const html = read('search/index.html');
  const window = {};
  vm.runInNewContext(read('site/search-directory.generated.js'),{window});
  const { record, markup } = searchCards(window.ArchiveDirectory);
  const tag = /<script type="application\/json" data-next-entries>(.*?)<\/script>/s;
  const pending = JSON.parse(html.match(tag)[1]);
  const rows = pending.map(row => {
    const result = record(row);
    assert.ok(result,'카드 경로가 검색 디렉터리에 없습니다. ' + row[0]);
    return markup(result);
  });
  assert.equal(pending.length + (html.match(/<a [^>]*\bdata-entry\b/g) || []).length,
    window.ArchiveDirectory.pages.length,'초기 및 추가 카드를 합친 수가 검색 경로 수와 일치해야 합니다.');
  return html.replace(tag,() => rows.join(''));
}
module.exports = { searchPage };
