'use strict';
const { basisKey } = require('./stat-saves.js');
const { comparisons:targets } = require('./stat-difference.js');

// Match the textContent used by stat-compare.js. Include the annotation text,
// column context and row label. A changed condition invalidates that row only.
const entities = { '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#39;':"'" };
const plain = s => s.replace(/<[^>]*>/g, '').replace(/&(amp|gt|lt|quot|#39);/g, m => entities[m]).trim();
function guideTargets(html) {
  const goals = Object.create(null);
  for (const [, table] of html.matchAll(/<table class="stat-tier-table[^"]*">([\s\S]+?)<\/table>/g)) {
    const headers = [...table.matchAll(/<th scope="col">([\s\S]*?)<\/th>/g)].slice(1).map(m => plain(m[1]));
    for (const [, name, title, row] of table.matchAll(/<th scope="row" data-stat-name="([^"]+)"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)) {
      for (const [,id,goal,tier,cell] of row.matchAll(/<td id="([^"]+)" data-stat-value="([^"]+)" data-tier="([^"]+)">([\s\S]*?)<\/td>/g)) {
        if (!targets(plain(goal)).length) continue;
        const basis = [headers.find(name=>name.startsWith(tier)), plain(title), plain(cell)].join('|');
        const key = basisKey(id,basis);
        if (Object.hasOwn(goals,key)) throw Error('Duplicate stat target ' + id);
        goals[key] = [plain(name), plain(goal)];
      }
    }
  }
  return goals;
}
module.exports = { guideTargets };
