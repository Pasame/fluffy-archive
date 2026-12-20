'use strict';

function echoPlanner(catalog, prefix) {
  const members = catalog.roster.filter(c => c.releaseStatus !== 'upcoming' && c.builds.some(b => b.echoPattern))
    .map(c => ({ id:c.id, name:c.name, portrait:prefix+c.portrait,
      builds:c.builds.filter(b => b.echoPattern).map(b => ({
        id:b.id, name:[b.echoPattern,b.usage || b.name].join(' · '),
        slots:b.slots.map(e => ({ name:e.name, image:prefix+e.image, cost:e.cost, main:e.mainStat,
          harmony:e.harmony || b.name.replace(/ 5세트$/, '') }))
      })) })).sort((a,b) => a.name.localeCompare(b.name,'ko'));
  if (!members.length) return '';
  return `<details id="echo-plan" class="echo-plan" data-echo-plan>
    <summary>에코 배치 비교</summary>
    <p>같은 에코·세트·주옵션을 1개씩 보유한 기준입니다. 유지할 부위를 누르세요.</p>
    <div class="echo-roster"></div>
    <p role="status" data-echo-status></p>
    <div data-echo-conflicts></div>
    <script type="application/json" data-echo-roster>${JSON.stringify(members).replace(/</g,'\\u003c')}</script>
  </details>`;
}

module.exports = { echoPlanner };
