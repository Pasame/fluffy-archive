'use strict';
// Compare the curated guide fields, never the generated HTML or prose. Git is
// needed only by the editor choosing a comparison point, never by the build.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const target = path.join(root,'site/guide-updates.json');
const read = file => JSON.parse(fs.readFileSync(path.join(root,'site',file),'utf8'));
function collect(load, only='') {
  const byGame = {};
  function add(game, id, name, href, weapons=[], builds=[], groups=[]) {
    const section = byGame[game] ||= new Map();
    const sets = builds.map(b => ({ id:b.id, name:b.name,
      stats:(b.targetStats || []).map(t => [t.name || t.label,t.recommended ?? t.value,t.final,t.breakpoint?.value]),
      pieces:(b.slots || []).map(p => [p.id || p.setId || p.name,p.cost,p.mainStat ?? p.main,p.harmony]),
      sets:[b.cavernSets,b.planarSet,b.fourPiece,b.twoPiece],
      main:b.mainStats }));
    section.set(String(id),{ id:String(id), name, href, builds:sets, teams:new Map(),
      weapons:[...weapons,...groups.flatMap(g => g.items)].map(w=>({id:String(w.id),name:w.name})) });
  }
  function party(game,team) {
    if (team.scope && team.scope !== 'general') return;
    const cards = byGame[game];
    const members = team.members.map(m=>String(m.agentId || m.id));
    if (!members.every(id => cards.has(id))) return;
    const names = members.map(id=>cards.get(id).name).join(' · ');
    for (const id of members) cards.get(id).teams.set(members.join('/'),names);
  }
  if (!only || only==='hsr') for (const c of load('profiles.json')) {
    const targets = (c.targetBuilds || []).map(t => ({ ...t, id:'target-'+t.id }));
    if (c.targetStats?.length) targets.push({id:'targets',name:'목표 스탯',targetStats:c.targetStats});
    add('hsr',c.characterId,c.name,'guides/'+c.id+'/index.html',c.cones,[...c.relicBuilds,...targets]);
  }
  if (!only || only==='hsr') for (const doc of load('content.json')) if (doc.game==='hsr' && doc.party) party('hsr',doc.party);
  if (!only || only==='zzz') for (const c of load('zzz-agent-profiles.json').profiles) {
    const builds = c.discBuilds.map(b=>({...b, targetStats:(c.stats || []).filter(t=>!t.profileId || t.profileId===b.id)}));
    add('zzz',c.agentId,c.name,'games/zzz/agents/'+c.agentId+'/index.html',c.weaponOptions,builds);
  }
  if (!only || only==='zzz') for (const t of load('zzz-boss-teams.json').teams) party('zzz',t);
  for (const game of ['genshin','wuwa','nte','silverpalace']) {
    if (only && game!==only) continue;
    const data = load('game-catalogs/'+game+'.json');
    for (const c of data.characters) {
      if (c.releaseStatus === 'upcoming') continue;
      add(game,c.id,c.name,'games/'+game+'/characters/'+c.id+'/index.html',c.weapons,c.builds,c.equipmentGroups);
    }
    for (const t of data.teams || []) party(game,t);
  }
  return byGame;
}

function changedTargets(previous, next) {
  function values(build) {
    const output = new Map();
    for (const [name,recommended,final,trigger] of build.stats) {
      for (const [level,value] of [['권장',recommended],['종결',final],['발동',trigger]]) {
        if (value != null && value !== '' && value !== '—') output.set(name+' · '+level, String(value));
      }
    }
    return output;
  }
  const a = values(previous), b = values(next);
  return [...new Set([...b.keys(),...a.keys()])].flatMap(label => {
    const from = a.get(label), to = b.get(label);
    if (from === to) return [];
    return [label+' '+(from ? from+' → ' : '')+(to || '—')];
  });
}

function delta(previous,latest) {
  const updates = [];
  for (const [id,card] of latest) {
    const old = previous.get(id) || { weapons:[], builds:[], teams:new Map() };
    const differences = [];
    for (const field of ['weapons','builds','teams']) {
      const rows = c => field === 'teams' ? [...c.teams].map(([id,name])=>({id,name})) : c[field];
      const before = rows(old), after = rows(card);
      const extra = (a,b) => a.filter(x=>!b.some(y=>y.id===x.id)).map(x=>x.name);
      const added = extra(after,before), removed = extra(before,after);
      const targets = [];
      const changed = field==='builds' ? after.filter(b => {
        const earlier = before.find(x=>x.id===b.id);
        if (!earlier) return false;
        const gear = ['pieces','sets','main'].some(k=>JSON.stringify(earlier[k]) !== JSON.stringify(b[k]));
        const values = changedTargets(earlier,b);
        if (values.length && b.stats.length) {
          targets.push({ id:b.id, name:b.name, values, ...(gear && {gear:true}) });
        }
        return gear || values.length;
      }).map(b=>b.name) : [];
      if (field==='weapons' && before[0] && after[0] && before[0].id!==after[0].id &&
          !added.length && !removed.length) changed.push(before[0].name+' → '+after[0].name);
      if (added.length || removed.length || changed.length) {
        differences.push({field,added,removed,changed,...(targets.length && {targets})});
      }
    }
    if (differences.length) updates.push({ id, name:card.name, href:card.href, differences });
  }
  return updates.sort((a,b)=>a.name.localeCompare(b.name,'ko'));
}

function compare(base,date,{game:only='',to=''}={}) {
  if (![base, ...(to ? [to] : [])].every(r=>/^[a-f0-9]{7,40}$/.test(r)) || !/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('커밋 ID와 KST 날짜 필요');
  const snapshot = ref => collect(file=>JSON.parse(execFileSync('git',['show',ref+':site/'+file],
    {cwd:root,encoding:'utf8',maxBuffer:32*1024*1024})),only);
  const previous = snapshot(base);
  const current = to ? snapshot(to) : collect(read,only);
  if (only && !current[only]) throw Error('대상 게임 확인');
  const timeline=read('calendar.json').versionTimeline;
  const games={};
  for(const game of Object.keys(current)) {
    const version=timeline[game].filter(r=>r.start.slice(0,10)<=date && !r.startEstimated).at(-1)?.version;
    const entries=delta(previous[game],current[game]);
    if (entries.length) games[game]={version,entries};
  }
  return {base,date,games};
}

if (require.main===module) {
  const [base,date,...flags] = process.argv.slice(2);
  const option = name=>flags.find(f=>f.startsWith('--'+name+'='))?.split('=')[1];
  const batch=compare(base,date,{game:option('game'),to:option('to')});
  console.log(Object.entries(batch.games).map(([game,rows])=>[game,rows.version,rows.entries.length,
    rows.entries.slice(0,3).map(e=>e.name)]));
  if (flags.includes('--write')) {
    const archive=fs.existsSync(target) ? JSON.parse(fs.readFileSync(target,'utf8')) : [];
    if (option('to')) batch.to = option('to');
    if (option('game')) batch.games = {...archive.find(x=>x.date===date)?.games,...batch.games};
    const next = [batch,...archive.filter(x=>x.date!==date)].sort((a,b)=>b.date.localeCompare(a.date));
    fs.writeFileSync(target,JSON.stringify(next,null,2)+'\n');
  }
}
module.exports={collect,delta,compare};
