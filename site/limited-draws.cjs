const { stamp, period } = require('./calendar.js');
const rules = require('./draw-rules.json');
const silver = require('./silver-palace.json');

function gameRule(game, { hsrRoster, zzzRoster, assets, catalogs }) {
  const r = { ...rules[game], id: game };
  if (game === 'silverpalace') {
    const [hero, gear] = silver.banners;
    return { ...r, currency: silver.currency, weapon: gear.target, price: silver.crystalsPerPull, icon: silver.image,
      ticket: hero.ticket, weaponTicket: gear.ticket, charLimit: hero.limit, weaponLimit: gear.limit };
  }
  const roster = game === 'hsr' ? hsrRoster.characters : game === 'zzz' ? zzzRoster.agents : catalogs.get(game)?.roster;
  if (!roster) return null;
  const low = roster.filter(item => item.releaseStatus !== 'upcoming' &&
    [4, 'A', 'four', 'a'].includes(item.rarity || item.rank || item.classification?.rarity?.id));
  r.lowAll = new Set(low.map(item => item.name)).size;
  r.lowSize = game === 'nte' ? 3 : low.filter(item => !r.exclude?.includes(item.id)).length;
  // Partially registered games can still use the fixed ceiling when the pool is unavailable.
  if (!r.lowSize || (r.refund.pool.length && !roster.some(item => r.refund.pool.includes(item.id)))) {
    return { ...r, refund: null };
  }
  r.people = [...r.refund.pool, ...r.refund.extra].map(id => {
    const item = roster.find(person => person.id === id);
    if (!item || item.releaseStatus === 'upcoming') throw new Error('픽뚫 후보 확인 ' + game + '/' + id);
    return { id, name: item.name, portrait: item.portrait || assets.characters[id].path };
  });
  return r;
}

// Only persistent, named controls belong in a backup. Numbers denote an input
// limit, arrays a select's possible values and booleans a checkbox.
function drawBackupRules(options) {
  const range = (start,end) => Array.from({length:end-start+1}, (_,i) => String(i+start));
  return Object.fromEntries(options.games.flatMap(({id}) => {
    const r = gameRule(id,options);
    if (!r) return [];
    const fields = {
      crystals:1e9, paid:1e9, convert:true, target:range(0,6), weaponCopies:range(1,5),
      'character-count': r.charLimit-1, 'motive-count': r.weaponLimit-1,
    };
    if (id !== 'silverpalace') fields.current = range(-1,5);
    if (r.paidUnknown) fields.paidEquivalent = 1e9;
    if (r.weaponTicket) fields['character-tickets'] = fields['motive-tickets'] = 1e9;
    else fields.tickets = 1e9;
    for (const [name,type] of [['charMode',r.charType],['weaponMode',r.weaponType]]) {
      if (type === 'split') fields[name] = ['half','guaranteed'];
      if (type === 'fate') fields[name] = ['half','featured','guaranteed'];
    }
    if (r.weaponType === 'arc') fields.arcSince = 5;
    if (r.refund) {
      Object.assign(fields,{ credit:1e9, exchange:true, full:r.lowSize, unowned:r.lowSize,
        manual:true, lowStack:9, lowHits:2000, gearHits:2000 });
      if (r.weaponType !== 'arc') fields.gearStack = 9;
      if (r.shop) {
        fields.coins = 1e9;
        fields.shopChar = range(0,r.shop.character);
        if (r.shop.weapon) fields.shopWeapon = range(0,r.shop.weapon);
      }
      for (const person of r.people) {
        fields['rank-' + person.id] = range(-1,6);
        if (r.refund.extra.length) fields['pool-' + person.id] = true;
      }
    }
    return [[id,{ fields, poolSize:r.refund?.pool.length || 0 }]];
  }));
}

function rewardChoices(rule, events) {
  // Calendar, calculator and offline checks share the same banner ticket data.
  if (rule.id === 'silverpalace') rule = gameRule('silverpalace', {});
  const choices = [];
  const seen = new Set();
  for (const event of events) {
    if (event.game !== rule.id || !['endgame', 'event', 'login', 'claim'].includes(event.type) ||
        !event.end || event.instant || event.endPrecision || event.endUnknown || event.endEstimated ||
        event.startEstimated || event.end.length === 10 || !(stamp(event.start) < stamp(event.end))) continue;
    for (const prize of event.rewards || []) {
      // Opt in each reviewed reward. A numeric amount alone says nothing about
      // purchase requirements, lotteries or a second notice for the same gift.
      if (prize.drawPreview !== true || !Number.isSafeInteger(prize.quantity) || prize.quantity < 1) continue;
      const type = prize.name === rule.currency ? 'crystals' : prize.name === rule.ticket
        ? (rule.weaponTicket ? 'charTickets' : 'tickets')
        : rule.weaponTicket && prize.name === rule.weaponTicket ? 'weaponTickets' : null;
      if (!type || seen.has(event.id + '/' + type)) continue;
      seen.add(event.id + '/' + type);
      choices.push({ id: event.id, title: event.title, start: stamp(event.start), end: stamp(event.end),
        permanent: Number.isSafeInteger(prize.permanent) ? prize.permanent : 0,
        time: period(event).split(' → ').at(-1), type, titleUnit: prize.name, cap: prize.quantity, image: prize.image });
    }
  }
  return choices.sort((a, b) => a.end - b.end);
}

function pickupDeadlines(game, events) {
  return events.filter(event => event.game === game && event.type === 'gacha' && event.end &&
    !event.endUnknown && !event.endEstimated && !event.startEstimated && !event.endPrecision &&
    event.end.length > 10 && stamp(event.start) < stamp(event.end))
    .map(event => ({ id:event.id, end:stamp(event.end), label:period(event).split(' → ').at(-1) + ' · ' + event.title }))
    .sort((a,b) => a.end - b.end);
}

function rewardPanel(choices, prefix, escape, pickups) {
  if (!choices.length) return '';
  return `<details class="draw-rewards" id="draw-rewards" data-reward-panel hidden>
    <summary>일정 보상 미리 계산 <span data-reward-summary></span></summary>
    <label class="draw-deadline">픽업 종료 기준
      <select data-pickup-cutoff>
        <option value="">진행 중인 보상</option>
        ${pickups.map(event => `<option value="${escape(event.id)}" data-until="${event.end}">${escape(event.label)}</option>`).join('')}
        <option value="custom">직접 입력 (한국 시간)</option>
      </select>
      <input hidden type="datetime-local" data-custom-cutoff aria-label="픽업 마지막 1분 (한국 시간)">
    </label>
    <p data-pickup-hint>받을 수량만 선택하세요. 보유량은 유지됩니다.</p>

    <output class="reward-projection" data-reward-projection></output>
    <div class="reward-list">${choices.map(row =>
      `<div data-reward-event="${escape(row.id)}" data-start="${row.start}" data-end="${row.end}" data-type="${row.type}" data-permanent="${row.permanent}" hidden>
        <label><input type="checkbox" aria-label="${escape(row.title)} ${escape(row.titleUnit)} 반영">
          <span>${escape(row.title)}<small>~${escape(row.time)}</small></span>
        </label>
        <div class="reward-amount">
          ${row.image ? `<img src="${escape(prefix + row.image)}" width="23" height="23" alt="${escape(row.titleUnit)}">` : escape(row.titleUnit)}
          <input type="number" inputmode="numeric" min="0" max="${row.cap}" value="${row.cap}" step="1"
            aria-label="${escape(row.title)} 남은 ${escape(row.titleUnit)}" disabled>
        </div>
        <small hidden>0~${row.cap} 사이 정수</small>
      </div>`).join('')}</div>
  </details>`;
}

function limitedDrawsPage(options) {
  const { prefix, escape, games } = options;
  function field(name, label, unit = '개', max = 1e9, icon = '') {
    const hint = 'draw-error-' + name;
    return `<label class="draw-entry"><span>${icon ? `<img src="${prefix + escape(icon)}" alt="" width="25" height="25">` : ''}${escape(label)}</span>
      <span class="draw-input"><input id="draw-${name}" name="${name}" value="0" inputmode="numeric" type="text" autocomplete="off"
        aria-describedby="${hint}" data-limit="${max}"><span>${unit}</span></span>
      <small id="${hint}" hidden></small></label>`;
  }
  function select(name, label, choices, value) {
    return `<label class="draw-select"><span>${escape(label)}</span><select name="${name}">${choices.map(([id, text]) =>
      `<option value="${id}"${value === id ? ' selected' : ''}>${escape(text)}</option>`).join('')}</select></label>`;
  }
  const ranks = Array.from({ length: 7 }, (_, i) => [i, i ? i + '돌' : '명함']);
  const levels = [[-1, '미보유'], ...ranks];

  function mode(name, type, game) {
    if (type === 'fixed' || type === 'arc') return '';
    const states = type === 'fate'
      ? [['half', '반천 · 0pt'], ['featured', '픽업 둘 중 하나 · 0pt'], ['guaranteed', '목표 확정 · 1pt']]
      : [['half', name === 'charMode' ? (game === 'genshin' ? '반천 · 별빛 포착 가능' : '반천 · 50%') : '반천 · 75%'], ['guaranteed', '픽뚫 후 확정']];
    return select(name, type === 'fate' ? '신의 궤도' : '다음 최고 등급', states, 'half');
  }

  function shopPanel(r) {
    if (!r.refund || !r.shop) return '';
    const { name, period, unit, character, weapon } = r.shop;
    const count = max => Array.from({ length: max + 1 }, (_, i) => [i, i + '회']);
    return `<details class="draw-basis draw-shop" data-shop>
      <summary>${period} 티켓 교환 <span data-shop-yield></span></summary>
      <div class="draw-shop-fields">
        ${field('coins', name)}
        ${select('shopChar', weapon ? '캐릭터 남은 한도' : '남은 한도', count(character), character)}
        ${weapon ? select('shopWeapon', r.weapon + ' 남은 한도', count(weapon), weapon) : ''}
      </div>
      <p>${escape(name)} ${unit}개당 1회 · ${weapon ? '캐릭터 → ' + escape(r.weapon) + ' 순으로 ' : ''}목표에 필요한 만큼만 교환</p>
    </details>`;
  }

  function personalize(r) {
    if (!r.refund) return '';
    const rates = r.refund;
    const pool = rates.pool.length;
    const configured = rates.extra.length > 0;
    const rows = r.people.map(({ id, portrait, name }, index) => `
      <div class="draw-person">${configured ? `<input type="checkbox" name="pool-${id}" id="pool-${id}" aria-label="${escape(name)} 후보 포함"${index < pool ? ' checked' : ''}>` : ''}
        <label for="${configured ? 'pool-' : 'rank-'}${id}"><img width="32" height="32" loading="lazy" src="${prefix + escape(portrait)}" alt="">${escape(name)}</label>
        <select id="rank-${id}" name="rank-${id}" aria-label="${escape(name)} 현재 돌파">${levels.map(([k, text]) => `<option value="${k}">${text}</option>`).join('')}</select>
      </div>`).join('');
    return `<details class="draw-refund" id="draw-payback">
      <summary>페이백 가정 시 <span data-estimate-label></span></summary>
      <div class="refund-content">
        <p class="refund-result" data-refund-detail></p>
        <div class="draw-grid">
          <section><h3>${r.lowRank} · 전체 ${r.lowAll}명${r.lowAll !== r.lowSize ? ' · 대상 ' + r.lowSize + '명' : ''}</h3>
            ${r.lowNote ? `<p>${escape(r.lowNote)}</p>` : ''}
            ${field('full', '풀돌', '명', r.lowSize)}
            ${field('unowned', '미보유', '명', r.lowSize)}
            <p data-owned></p>
          </section>
          <section><h3>${r.lowRank} 획득 가정</h3>
            <label class="draw-toggle"><input type="checkbox" name="manual"> 획득 수 직접 입력</label>
            <div data-auto-low>
              ${field('lowStack', r.id === 'nte' ? '포인트 선물 스택' : '캐릭터 쪽 스택', '회', 9)}
              ${r.weaponType !== 'arc' ? field('gearStack', r.weapon + ' 쪽 스택', '회', 9) : ''}
            </div>
            <div data-manual-low hidden>${field('lowHits', '캐릭터', '회', 2000)}${field('gearHits', r.weapon, '회', 2000)}</div>
            <p data-drop-count></p><p data-payout-breakdown></p>
          </section>
        </div>
        ${pool ? `<details data-pool><summary>상시·픽뚫 캐릭터 <span data-pool-label></span></summary>
          <p>${configured ? '실제 지정한 ' + pool + '명을 선택하세요. ' : ''}미보유는 첫 획득으로 계산합니다.</p>
          <div class="rank-presets">${[[-1,'미보유'],[0,'명함'],[6,'풀돌']].map(([k, title]) =>
            `<button type="button" data-rank-preset="${k}">모두 ${title}</button>`).join('')}</div>
          <div class="draw-pool">${rows}</div>
        </details>` : ''}
        <details class="refund-rules"><summary>환급 기준 · ${escape(rates.name)} ${rates.unit}개당 1회</summary>
          <table><thead><tr><th>등급</th><th>첫 획득</th><th>중복</th><th>풀돌 후</th><th>${escape(r.weapon)}</th></tr></thead><tbody>
          ${['low', 'high'].map(k => `<tr><th>${k === 'low' ? r.lowRank : r.lowRank === '4성' ? '5성' : 'S급'}</th>${rates[k].map(t => `<td>${t}</td>`).join('')}<td>${k === 'low' ? rates.lowerWeapon : rates.higherWeapon}</td></tr>`).join('')}
          </tbody></table>
          <p>${r.id === 'nte'
            ? '보드는 10회마다 포인트 선물(캐릭터 20% · 아크 80%)만, 연구는 묶음당 A급 이상 1개만 셉니다. 보드 일반 칸까지 넣으려면 직접 입력하세요.'
            : r.lowRank + '은 기본 10회당 1개로 가정하며 캐릭터 쪽은 캐릭터, 장비 쪽은 장비로 셉니다. 실제와 다르면 직접 입력하세요.'}</p>
          <p>${r.lowRank}은 보유 비율을 고정하고 픽업 가중치는 제외합니다.${pool ? ' 픽뚫은 선택한 후보를 균등하게 보고 중복 시 돌파를 갱신합니다.' : ''} 마지막 결제 후 받은 환급은 제외합니다.</p>
        </details>
      </div>
    </details>`;
  }

  function renderGame(game, r) {
    const arc = r.weaponType === 'arc';
    const hasPaidRate = !r.paidUnknown;
    const goal = [['character', '캐릭터'], ['motive', r.weapon], ['both', '둘 다']];
    const { sources, people, notes, ...publicRule } = r;
    const candidates = (options.finders?.get(game.id)?.roster || []).map(({id,name,portrait,low,unlock}) =>
      [id,name,prefix + portrait,!!low,!!unlock]);
    return `<template data-game-template="${game.id}" data-rules="${escape(JSON.stringify(publicRule))}">
      <form data-draw-planner autocomplete="off" novalidate>
        <script type="application/json" data-recruits>${JSON.stringify(candidates).replace(/</g,'\\u003c')}</script>
        <div class="draw-recruit" data-recruit hidden>
          <img width="44" height="44" alt="">
          <div><small>가상 영입</small><strong data-recruit-name></strong></div>
          <a class="text-link" data-recruit-return>비교로 돌아가기</a>
          <button type="button" data-recruit-apply>명함으로 계산</button>
          <button type="button" data-recruit-save hidden>목표 저장</button>
          <button type="button" data-recruit-cancel hidden>미리보기 끝내기</button>
          <small data-recruit-excluded hidden>개별 확정 계산 제외</small>
        </div>
        <div class="draw-controls">
          <div role="group" aria-label="목표">${goal.map(([id, name]) =>
            `<button type="button" aria-pressed="${id === 'both'}" data-draw-goal="${id}">${name}</button>`).join('')}
          </div>
          <button type="reset" aria-label="${game.name} 초기화">초기화</button>
        </div>
        <section class="draw-totals" aria-label="계산 결과" role="status" aria-atomic="true">
          <div><span>픽업 확정까지</span><strong data-needed>—</strong><small data-funded></small></div>
          <div class="draw-needed"><span data-total-label>부족한 ${r.currency}</span><strong data-shortfall>—</strong><small data-conversion></small></div>
          <small data-draw-funds hidden></small>
          <small data-ticket-balance hidden></small>
          ${r.refund ? '<a class="draw-projection" href="#draw-payback" data-projection hidden>페이백 가정 시 보기 ↓</a>' : ''}
        </section>
        ${rewardPanel(rewardChoices(r, options.calendar?.events || []), prefix, escape, pickupDeadlines(r.id, options.calendar?.events || []))}
        <section class="draw-wallet" aria-label="보유 재화">
          ${field('crystals', r.currency, '개', 1e9, r.icon)}
          ${!r.weaponTicket ? field('tickets', r.ticket, '장', 1e9, r.ticketIcon) : ''}
          <div><label class="draw-toggle"><input type="checkbox" name="convert"${hasPaidRate ? ' checked' : ''}> ${hasPaidRate ? '유료 재화 포함' : '유료 재화 환산 가정'}</label>
          ${field('paid', r.paid)}
          ${hasPaidRate ? '' : `<div data-paid-convert hidden>${field('paidEquivalent','교환 후 결정 합계')}
            <p>교환비 미확인 · 확정 예산 제외</p><output data-paid-projection></output></div>`}</div>
          ${r.refund ? `<div><label class="draw-toggle"><input type="checkbox" name="exchange" checked> 티켓 교환 포함</label>
            ${field('credit', r.refund.name)}</div>` : ''}
        </section>
        ${shopPanel(r)}
        <div class="draw-lanes">
          <section class="draw-lane" data-banner="character" aria-label="캐릭터">
            <header><h2>캐릭터</h2><span data-remaining></span></header>
            ${r.id === 'silverpalace' ? select('target','추가 목표',ranks.map(([i]) => [i, (i + 1) + '개']),0)
              : `<div class="draw-pair">${select('current','현재',levels.slice(0,-1),-1)}${select('target','목표',ranks,0)}</div>`}
            ${mode('charMode',r.charType,r.id)}
            ${field('character-count', r.charType === 'fixed' ? '한정 누적' : '현재 스택','회',r.charLimit - 1)}
            ${r.weaponTicket ? field('character-tickets',r.ticket,'개',1e9,r.ticketIcon) : ''}
          </section>
          <section class="draw-lane" data-banner="motive" aria-label="${r.weapon}">
            <header><h2>${r.weapon}</h2><span data-remaining></span></header>
            ${select('weaponCopies','추가 목표',Array.from({ length: 5 }, (_, i) => [i + 1,(i + 1) + '개']),1)}
            ${mode('weaponMode',r.weaponType)}
            ${field('motive-count',arc ? '한정 누적 · 10연' : r.weaponType === 'fixed' ? '한정 누적' : '현재 스택',arc ? '묶음' : '회',r.weaponLimit - 1)}
            ${arc ? field('arcSince','S급 이후 · 10연','묶음',5) : ''}
            ${r.weaponTicket ? field('motive-tickets',r.weaponTicket,'개',1e9,r.weaponTicketIcon) : ''}
          </section>
        </div>
        <p data-extra-tickets hidden></p>
        <details class="draw-basis draw-order" data-draw-order>
          <summary>두 픽업 순서 비교</summary>
          <p data-order-targets></p>
          <div data-order-same hidden>
            <label class="draw-select"><span data-order-quantity></span>
              <select data-order-copies>${ranks.map(([n])=>`<option value="${n+1}">${n+1}개</option>`).join('')}</select>
            </label>
            <label class="draw-toggle"><input type="checkbox" data-order-confirm> 같은 천장·티켓, 순서 선택 가능</label>
          </div>
          <div class="draw-order-cards" data-order-results aria-live="polite"></div>
          <p data-order-note></p>
        </details>
        ${personalize(r)}
        <a class="text-link draw-compare" href="${prefix}tools/${game.id}-parties/index.html?compare=1">영입하면 열리는 파티 →</a>
        <details class="draw-basis"><summary>계산 기준 · ${escape(game.name)}</summary>
          <ul><li>1회 = ${r.currency} ${r.price}개. 캐릭터 ${r.charLimit}회 · ${r.weapon} ${r.weaponLimit * (arc ? 10 : 1)}회 이내에 최고 등급 1개${arc ? ' (아크는 한정 기준)' : ''}.</li>
            <li>확정 예산은 보유 재화와 선택한 교환분 기준입니다.${r.refund ? ' 페이백은 캐릭터 → ' + escape(r.weapon) + ' 순서로 가정합니다.' : ''}</li>
            ${r.notes.map(note => `<li>${escape(note)}</li>`).join('')}
          </ul>
        </details>
        <p class="draw-notice" role="status" data-notice></p>
      </form></template>`;
  }
  const supported = games.map(g => [g, gameRule(g.id, options)]).filter(([, r]) => r);
  return `<div class="draw-tool">
    <a class="back-link" data-catalog-return href="${prefix}tools/index.html">← 게임 도구</a>
    <h1>통합 가챠 계산기</h1>
    <div class="draw-switch" role="group" aria-label="게임 선택">${supported.map(([game]) =>
      `<button type="button" data-draw-game="${game.id}" aria-label="${escape(game.name)}" aria-pressed="false"><img width="30" height="30" src="${prefix + escape(game.image)}" alt="">${escape(game.compact || game.name)}</button>`).join('')}</div>
    <div data-draw-mount></div>
    ${supported.map(([game, rule]) => renderGame(game, rule)).join('')}
    <noscript>계산하려면 자바스크립트를 켜 주세요.</noscript>
  </div>`;
}

module.exports = { limitedDrawsPage, gameRule, rewardChoices, drawBackupRules, pickupDeadlines };
