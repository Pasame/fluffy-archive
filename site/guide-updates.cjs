'use strict';
const archive = require('./guide-updates.json');
const labels = { weapons:'추천 장비', builds:'세팅', teams:'편성' };
function guideUpdates(game, escape, batches=archive) {
  const changes = batches.filter(b=>b.games[game]?.entries.length);
  const updates = changes.map(({date,games})=>{
    const {entries,version}=games[game];
    const rows = entries.map(({href,name,differences})=>{
      const lines = differences.map(({field,added,removed,changed,targets=[]})=>{
        const fragment = game==='zzz' ? {weapons:'w-engines',builds:'drive-discs',teams:'recommended-teams'}[field] :
          {weapons:game==='hsr'?'cones':'weapons',builds:game==='hsr'?'relics':'equipment',teams:'parties'}[field];
        const display=(kind,names)=>names.length ? `<span><b>${kind}</b> ${names.map(escape).join(' / ')}</span>` : '';
        const otherChanges = changed.filter(name=>!targets.some(t=>t.name===name && !t.gear));
        const general = display('추가',added)+display('변경',otherChanges)+display('제외',removed);
        const targetLinks = targets.map(target=>{
          const id = game==='hsr' ? target.id.replace(/^target-/,'') : target.id;
          const query = game==='hsr' && id==='targets' ? '' : '?' + (game==='zzz'?'disc':'build') + '=' + encodeURIComponent(id);
          const anchor = game==='zzz' ? 'setup' : 'targets';
          return `<li><a href="../../${escape(href+query)}#${anchor}">${escape(target.name)} →</a>${target.values.map(value=>`<span>${escape(value)}</span>`).join('')}</li>`;
        }).join('');
        return (general ? `<li><a href="../../${escape(href)}#${fragment}">${labels[field]} →</a>${general}</li>` : '') + targetLinks;
      }).join('');
      return `<details data-changed-guide="${escape(href)}"><summary>${escape(name)} <small>${differences.map(d=>labels[d.field]).join(' · ')}</small></summary><ul>${lines}</ul></details>`;
    }).join('');
    return `<section><h3>${escape(version)} · ${escape(date.replaceAll('-','.'))}</h3>${rows}</section>`;
  }).join('');
  if (!updates) return '';
  return `<details class="guide-updates" id="guide-updates">
    <summary>공략 변경점</summary>
    <label hidden><input type="checkbox"> 즐겨찾기만</label>
    <div>${updates}</div><p hidden role="status">즐겨찾기한 캐릭터의 변경점이 없습니다.</p>
  </details>`;
}
module.exports={guideUpdates};
