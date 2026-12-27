'use strict';

const { plannerPanel, plannerIndex } = require('./multi-planner.cjs');
const modes = require('./endgame.json');
const art = require('./endgame-images.json');
const { stamp, period } = require('./calendar.js');
const { calendarEvents } = require('./calendar.cjs');
const { bossEncounterPath } = require('./zzz-boss-atlas.cjs');
const { catalogAssetPath } = require('./zzz-catalog-icons.cjs');
const { agentProfilePath } = require('./zzz-agent-profile.cjs');

const endgamePath = game => `games/${game}/endgame/index.html`;
const prefix = '../../../';

// Keep dates and reward amounts in the same record as the calendar.
function endgameEntry(game) {
  const list = modes[game.id];
  return {
    id: game.id + '-endgame', game: game.id, kind: 'endgame',
    title: game.name + ' 엔드 콘텐츠', href: endgamePath(game.id), portrait: game.image,
    summary: list.map(m => m.title).join(' · '),
    tags: ['엔드컨텐츠', '엔드게임', ...list.flatMap(m => [m.short, m.title.replace(/\s/g, ''),
      ...(m.cycles || []).flatMap(c => c.rooms.map(r => r.boss))])],
  };
}

function zenlessCycles(mode, { recommendations, zzzAssets, events }) {
  const bosses = new Map(recommendations.bosses.map(boss => [boss.id, boss]));
  const teams = new Map(recommendations.teams.map(team => [team.id, team]));
  const cycles = recommendations.rotations.filter(entry => entry.mode === mode.mode).map(rotation => ({
    event: rotation.id,
    rooms: rotation.encounters.filter(e => mode.id === 'assault' || e.frontier === 5).map(e => {
      const boss = bosses.get(e.bossId);
      const record = e.recommendations?.find(r => r.teamSnapshot || teams.has(r.teamId));
      const members = (record?.teamSnapshot ?? teams.get(record?.teamId))?.members;
      if (!boss) throw new Error('Missing encounter boss ' + e.id);
      return {
        name: mode.id === 'shiyu' ? '시유 · ' + e.room : e.difficulty === '절망' ? '강습 · 절망' : '강습 · 시련 ' + e.position,
        encounter: e.id,
        plan: members?.length === 3 && record?.sources?.length ? 'games/zzz/bosses/index.html?' +
          new URLSearchParams({ mode: mode.id==='shiyu' ? 'shiyu' : 'trial', round:rotation.id, battle:e.id, owned:'0' })+'#zzz-room-planner' : '',
        boss: boss.name, href: bossEncounterPath(boss.id, e.id),
        image: catalogAssetPath(zzzAssets, 'bosses', boss.id) || boss.image,
        // A stage recommendation and a codex default are not evidence of a
        // rotation modifier. Historical records can have unverified values.
        weaknesses: e.affinityVerified ? e.bossAffinity?.weaknesses : null,
        resists: e.affinityVerified ? e.bossAffinity?.resistances : null,
        tip: e.score || e.modifier || e.effects?.[0]?.description || record?.reason || '',
        party: members?.map(m => m.agentId),
      };
    }),
  }));
  const linked = new Set(recommendations.rotations.map(r => r.id));
  for (const event of events.values()) {
    if (!linked.has(event.id) && event.title.startsWith(mode.title)) cycles.push({ event: event.id, rooms: [] });
  }
  return cycles.sort((a, b) => stamp(events.get(a.event).start) - stamp(events.get(b.event).start));
}

function endgamePage({ game, calendar, finder, escape: esc, profiles, assets, catalog, zzzRoster, zzzAssets, recommendations }) {
  const hsr = game.id === 'hsr', zzz = game.id === 'zzz';
  const records = calendar.events.filter(e => e.game === game.id && e.type === 'endgame');
  // The boss guide may have a confirmed rotation before the reward notice arrives.
  const events = new Map((zzz ? calendarEvents(records, recommendations) : records).map(e => [e.id, e]));
  const people = new Map(hsr ? profiles.map(p => [p.id, {
    name: p.name, image: assets.characters[p.characterId]?.path, href: 'guides/' + p.id + '/index.html',
  }]) : zzz ? zzzRoster.agents.map(p => [p.id, { name: p.name, image: p.portrait, href: agentProfilePath(p.id) }])
    : (catalog?.entries || []).map(p => [p.id.slice((game.id + '-character-').length), { name: p.title, image: p.portrait, href: p.href }]));
  const icon = name => hsr ? Object.values(assets.filters).find(x => x.name === name)?.path
    : zzz ? catalogAssetPath(zzzAssets, 'elements', name)
      : catalog?.roster.find(p => p.classification.element?.label === name)?.classification.element.icon;
  const image = (file, size) => file ? `<img src="${prefix}${esc(file)}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async">` : '';
  const affinities = (title, names) => !names?.length
    ? zzz ? `<span class="eg-elements">${title} <span>${names ? '없음' : '미확인'}</span></span>` : ''
    : `<span class="eg-elements">${title}${names.map(name =>
      `<span>${image(icon(name), 20)}${esc(name)}</span>`).join('')}</span>`;

  function portraits(ids, label, room, index) {
    if (!ids?.length || !ids.every(id => people.has(id))) return '';
    const cards = ids.map(id => {
      const p = people.get(id);
      return `<a href="${prefix}${esc(p.href)}" title="${esc(p.name)}">${image(p.image, 38)}<span>${esc(p.name)}</span></a>`;
    });
    const exact = room && catalog?.teams.find(team => team.members.length === ids.length &&
      team.members.every((m,i) => ids[i] === m.character.id));
    const roster = hsr && ids.map(id=>profiles.find(p=>p.id===id)?.characterId);
    const guide = roster && finder?.teams.find(t=>t.members.length===roster.length && roster.every((id,i)=>t.members[i]===id));
    const same = !guide && roster && finder?.teams.find(t=>t.members.length===roster.length && roster.every(id=>t.members.includes(id)));
    const href = room?.plan || guide?.href || same?.href || (exact && people.get(ids[0]).href+'?formation='+exact.id+'#parties');
    const detail = href ? `<a class="eg-party-more"${room?.plan ? ` data-room-plan="${esc(room.encounter)}"` : ''} href="${prefix}${esc(href)}">${same ? '같은 멤버 공략' : '편성 보기'} ↗</a>` : '';
    const pin = finder && !zzz && Number.isInteger(index) && (!hsr || index<3) ? `<button type="button" hidden data-eg-pin="${index}" aria-label="${esc(room.name)} 편성 고정">편성 고정</button>` : '';
    return `<div class="eg-party"><div>${label}${detail ? ' · '+detail : ''}${pin}</div><div class="eg-members">${cards.join('')}</div></div>`;
  }

  function battle(room,index) {
    if (room.art && (!room.art.startsWith(game.id + '-') || !art[room.art]?.path)) throw new Error('Unknown endgame image ' + room.art);
    const picture = room.image || art[room.art]?.path;
    const elements = (room.recommendedTypes?.length ? affinities('추천 속성', room.recommendedTypes) : '') +
      affinities('약점', room.weaknesses) + affinities('저항', room.resists);
    const title = `${image(picture, 58)}<span><small>${esc([room.name,room.need,room.budget].filter(Boolean).join(' · '))}</small>${esc(room.boss)}</span>`;
    return `<article class="eg-room">
      <h4>${room.href ? `<a href="${prefix}${esc(room.href)}"${room.encounter ? ` data-room-boss="${esc(room.encounter)}"` : ''}>${title}<span aria-hidden="true">↗</span></a>` : title}</h4>
      ${elements ? `<div class="eg-affinity">${elements}</div>` : ''}
      ${room.tip ? `<p>${esc(room.tip)}</p>` : ''}
      ${portraits(room.party,'회차 예시',room,index)}
      ${portraits(room.leaders,'주력 후보')}
      ${room.general ? `<details><summary>일반 편성 예시 · ${room.general.length}개</summary>${room.general.map((ids,i)=> portraits(ids,i?'대안':'기본',room)).join('')}</details>` : ''}
    </article>`;
  }

  function battleList(c) {
    if (!c.sides) return `<div class="eg-rooms">${c.rooms.map(battle).join('')}</div>`;
    const chambers = [...new Set(c.rooms.map(r=>r.chamber))];
    const groups = chambers.map(chamber => c.sides.map(s=>c.rooms.find(r=>r.chamber===chamber && r.side===s.side)));
    if (groups.some(pair=>pair.some(room=>!room)) || c.rooms.length!==chambers.length*c.sides.length)
      throw new Error('Incomplete endgame chamber '+c.event);
    return `<div class="eg-rooms eg-two-sides">${c.sides.map((side,i)=>`
      <div data-eg-side="${esc(side.side)}">
        <h4>${esc(side.name)}</h4><p>${esc(side.tip)}</p>
        ${portraits(side.party,'회차 예시',side,i)}
      </div>`).join('')}</div>
      <div class="eg-rooms eg-two-sides" data-eg-chambers>${groups.map(pair=>pair.map(r=>battle(r)).join('')).join('')}</div>`;
  }

  function theater(c,m) {
    if (!c.elements) return '';
    const names = c.elements.map(id=>catalog.roster.find(p=>p.classification.element?.id===id)?.classification.element.label);
    if (names.some(name=>!name)) throw new Error('Missing theater element '+c.event);
    const payload={ elements:c.elements, opening:c.opening, guests:c.guests, difficulties:m.difficulties,
      acts:c.rooms.map(room=>({number:room.act, need:room.need, boss:room.boss})) };
    return `<div class="eg-theater" data-eg-theater>
        ${affinities('지정 원소', names)}
        <div class="eg-theater-rosters">${portraits(c.opening,'개막 · 체험 가능')}${portraits(c.guests,'특별 초청 · 보유 또는 지원')}</div>
        <script type="application/json" data-theater-data>${JSON.stringify(payload).replace(/</g,'\\u003c')}</script>
        <div data-theater-controls hidden></div>
        <a class="eg-party-more" href="../index.html?view=party">일반 파티 전체 ↗</a>
      </div>`;
  }

  function scores(c) {
    if (!c.points) return '';
    return `<details class="eg-points"><summary>보상까지 남은 점수</summary>${c.points.map(row=>`
      <div class="eg-track-fields" data-eg-points="${row.score}" data-required="${row.required||0}" data-threshold="${row.threshold||0}">
        <b>${esc(row.label)} · 목표 ${row.score.toLocaleString('ko-KR')}점</b>
        <div class="eg-inputs">${Array.from({length:row.count}, (_,i)=>`<label>${row.count===1?'점수':row.threshold?(i+1)+'팀':(i+7)+'단계'}<input type="text" maxlength="7" inputmode="numeric" placeholder="—" autocomplete="off"></label>`).join('')}
        ${row.threshold?'<label>나머지 팀 합계<input type="text" maxlength="7" inputmode="numeric" placeholder="—" autocomplete="off"></label>':''}</div>
        <output aria-live="polite"></output>
      </div>`).join('')}</details>`;
  }

  function cycle(c,m) {
    const rec = events.get(c.event);
    const versionCutoff = rec?.endUnknown && !rec.end && rec.endVersion && rec.endDisplay;
    if (!rec || !rec.start || !Number.isFinite(stamp(rec.start)) ||
        (!versionCutoff && (!rec.end || !(stamp(rec.start) < stamp(rec.end))))) {
      throw new Error('Missing endgame calendar record ' + c.event);
    }
    const end = versionCutoff ? `data-until-version="${esc(rec.endVersion)}"` : `data-end="${stamp(rec.end)}"`;
    const rewards = (rec.rewards || []).filter(item => item.quantity > 0);
    const title = rec.title.replace(/^.*?[•·]\s*/, '').replace(/^궤도 너머\s*/, '').replace(/ 특별 노선$/, '');
    return `<details class="eg-round" data-event="${esc(rec.id)}" data-start="${stamp(rec.start)}" ${end}${rec.endEstimated || rec.startEstimated ? ' data-estimated' : ''}${rec.endDisplay?.includes('시각 미공개') ? ' data-imprecise' : ''}${zzz && c.rooms.length ? ' data-eg-battles' : ''}>
      <summary><span class="eg-round-label"><strong data-cycle-state>회차</strong> ${esc(title)}<small data-eg-remaining hidden></small></span>
        <span class="eg-period">${esc(period(rec))}</span>
        ${rewards.length ? `<span class="eg-rewards">${rewards.map(r => `<span>${image(r.image, 22)}${esc(r.name)} ×${r.quantity.toLocaleString('ko-KR')}</span>`).join('')}</span>` : ''}</summary>
      <div class="eg-round-body">
        ${c.tip ? `<p>${esc(c.tip)}</p>` : ''}${c.extra ? `<p>${esc(c.extra)}</p>` : ''}
        ${theater(c,m)}${scores(c)}
        ${c.approaches ? `<details class="eg-approaches"><summary>8~11역 대응</summary><ul>${c.approaches.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></details>` : ''}
        ${c.rooms.length ? battleList(c) : `<p class="eg-pending">${game.id==='genshin'?'보스 미확인':'세부 전투 정보 미확인'}</p>`}
      </div>
    </details>`;
  }

  function tracker(m) {
    if (!m.score) return '';
    const { rounds, target, star, cap } = m.score;
    const label = rounds ? '라운드' : '점';
    return `<details class="eg-tracker" data-budget="${rounds ? 'rounds' : 'score'}" data-cap="${cap}">
      <summary>${rounds ? '남은 라운드 계산' : '필요 점수 계산'}</summary>
      <div class="eg-track-fields">
        <select aria-label="${esc(m.title)} 목표">
          ${[target, ...star].map((n, i) => `<option value="${n}" data-size="${i ? 3 : 2}">${['일반 ★★★', '스타라이즈 ★★★', '스타라이즈 프리즘'][i]} · ${n.toLocaleString('ko-KR')}${label}</option>`).join('')}
        </select>
        <div class="eg-inputs">${[1,2,3].map(n => `<label${n===3?' hidden':''}>${n}전 ${rounds ? '사용' : '점수'}<input inputmode="numeric" type="text" placeholder="—" autocomplete="off" maxlength="7"></label>`).join('')}</div>
        <output aria-live="polite"></output>
        <button data-eg-size type="button" hidden></button>
      </div>
    </details>`;
  }

  function panel(m) {
    const cycles = zzz ? zenlessCycles(m, { recommendations, zzzAssets, events }) : m.cycles;
    const rooms = zzz && cycles.some(c => c.rooms.length)
      ? prefix + 'games/zzz/bosses/index.html?mode=' + (m.id === 'shiyu' ? 'shiyu' : 'trial') + '#zzz-room-planner' : '';
    const link = hsr ? ['tools/hsr-teams/index.html','2·3파티 편성']
        : zzz ? ['games/zzz/bosses/index.html', '보스 도감']
          : catalog?.teams.length ? [`games/${game.id}/index.html?view=party`,'파티 보기']
            : [`games/${game.id}/index.html`, catalog ? '캐릭터 보기' : '자료실'];
    return `<section class="eg-panel" data-mode="${m.id}" id="${m.id}" aria-labelledby="eg-${m.id}">
      <div class="eg-lead">
        <h2 id="eg-${m.id}">${esc(m.title)}</h2>
        ${(m.breaks || []).map(p => `<small data-eg-break data-start="${stamp(p.start)}" data-end="${stamp(p.end)}" hidden>휴식기</small>`).join('')}
        ${m.preview ? '<small>출시 전 공개 정보</small>' : ''}
        ${zzz ? '<small data-eg-availability hidden>현재 회차 미등록</small>' : ''}
        ${m.id==='theater' ? '<button type="button" class="eg-action" data-theater-open hidden>조건별 편성 ↓</button>'
          : `<a class="eg-action" href="${prefix}${link[0]}"${rooms ? ` data-eg-rooms="${rooms}"` : ''}>${link[1]} ↗</a>`}
        <p>${esc(m.goal)}</p>
      </div>
      <div class="eg-actions">
        ${tracker(m)}
        <details class="eg-rules"${!cycles.length ? ' open' : ''}><summary>${m.preview ? '플레이 방식' : '도전 방법과 보상'}</summary>
          <ul>${m.how.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>
      </div>
      ${finder ? plannerPanel(m.id, prefix, game.id) : ''}
      ${cycles.length ? `<div class="eg-rounds">${cycles.map(c=>cycle(c,m)).join('')}
        <details class="eg-archive" data-eg-history hidden><summary>지난 회차 <span></span></summary></details>
      </div>` : ''}
    </section>`;
  }
  const list = modes[game.id];
  return `<div class="endgame" data-endgame>
    <a class="back-link" href="../index.html" data-catalog-return>← ${esc(game.name)}</a>
    <div class="eg-heading">${image(game.image, 45)}<h1>엔드 콘텐츠</h1><span>${esc(game.name)}</span></div>
    ${list.length > 1 ? `<nav class="eg-menu" aria-label="콘텐츠 선택">${list.map(m =>
      `<a href="#${m.id}" data-eg-tab="${m.id}" aria-controls="${m.id}">${esc(m.short)}</a>`).join('')}</nav>` : ''}
    ${hsr && finder ? `<details class="eg-compare" data-eg-compare hidden>
      <summary>네 모드 동료 비교</summary>
      <div data-eg-comparison></div>
    </details>` : ''}
    ${list.map(panel).join('')}
    ${finder ? plannerIndex(game.id, finder, list, calendar, profiles, prefix) : ''}
  </div>`;
}

module.exports = { endgameEntry, endgamePage, endgamePath };
