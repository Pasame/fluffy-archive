(function () {
  'use strict';
  function amount(text, max = Number.MAX_SAFE_INTEGER) {
    if (typeof text !== 'string' || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text.trim())) return null;
    const n = Number(text.replaceAll(',', ''));
    return Number.isSafeInteger(n) && n <= max ? n : null;
  }

  // Tickets cannot be transferred between banners, but crystals share one wallet.
  function calculate(banners, crystals, price) {
    if (!banners.length || !Number.isSafeInteger(crystals) || crystals < 0 || !Number.isSafeInteger(price) || price < 1) return null;
    const parts = [];
    for (const { count, tickets, guarantee } of banners) {
      if (![count, tickets, guarantee].every(n => Number.isSafeInteger(n) && n >= 0) || count >= guarantee) return null;
      const remaining = guarantee - count;
      parts.push({ remaining, exchange: Math.max(0, remaining - tickets) });
    }
    const total = parts.reduce((n, part) => n + part.exchange, 0);
    const cost = total * price;
    if (!Number.isSafeInteger(cost)) return null;
    return { parts, total, cost, shortfall: Math.max(0, cost - crystals), surplus: Math.max(0, crystals - cost) };
  }

  const valid = (x, cap = 1e9) => Number.isSafeInteger(x) && x >= 0 && x <= cap;

  // The next high-rarity item can be featured without being the chosen
  // Genshin weapon. Only a Fate Point skips the other possible drop.
  function lane(type, limit, stack, mode, copies, tickets) {
    const unit = type === 'arc' ? 10 : 1;
    const canMiss = type === 'split' || type === 'fate';
    if (!valid(limit) || !limit || !valid(stack, limit - 1) || !valid(tickets) ||
        !valid(copies, 7) || !copies || (canMiss && !['half', 'guaranteed'].includes(mode)
          && !(type === 'fate' && mode === 'featured'))) return null;
    const losses = canMiss ? copies - Number(mode === 'guaranteed') : 0;
    const guarantee = (copies + losses) * limit * unit;
    const count = stack * unit;
    return { count, tickets, guarantee, remaining: guarantee - count, copies, losses, unit };
  }

  // Same candidate may be drawn more than once. A hit at 5 copies of
  // advancement completes the character. Only the *next* hit is overflow.
  function payout(level, values) {
    return values[level < 0 ? 0 : level < 6 ? 1 : 2];
  }

  function poolRefund(levels, hits, values) {
    if (!hits) return 0;
    const states = Array(8).fill(0);
    for (const level of levels) states[level + 1] += 1;
    let sum = 0;
    for (let hit = 0; hit < hits; hit++) {
      for (let i = 7; i >= 0; i--) {
        const chance = states[i] / levels.length;
        sum += chance * payout(i - 1, values);
        if (i < 7) {
          states[i] -= chance;
          states[i + 1] += chance;
        }
      }
    }
    return sum;
  }

  function refundEstimate(rule, input, char, weapon, credit) {
    const rates = rule.refund;
    const off = input.off || [];
    if (!rates) return null;
    if (char?.losses && (off.length !== rates.pool.length || !off.length ||
        !off.every(rank => Number.isInteger(rank) && rank >= -1 && rank <= 6))) return { error: 'pool' };
    const size = rule.lowSize;
    if (!valid(input.full, size) || !valid(input.unowned, size - input.full)) return { error: 'full' };
    const charDraws = char?.remaining || 0, weaponDraws = weapon?.remaining || 0;
    const nte = rule.weaponType === 'arc';
    // The last pull (or last indivisible ten-pull) cannot fund itself.
    const final = weapon ? weapon.unit : 1;
    const charBefore = charDraws - (weapon ? 0 : 1);
    const weaponBefore = weapon ? weaponDraws - final : 0;
    const charHigh = char ? char.copies + char.losses - Number(!weapon) : 0;
    const arcMisses = weapon && nte
      ? weapon.copies - 1 + Number(6 - input.arcSince < rule.weaponLimit - input.weaponCount) : 0;
    const gearHigh = weapon ? weapon.copies - 1 + weapon.losses + arcMisses : 0;
    const gifts = Math.floor((charBefore + input.lowStack) / 10);
    const charSlots = charBefore - charHigh + (nte ? gifts : 0);
    const gearSlots = weaponBefore - gearHigh;
    const manual = input.lowHits != null || input.gearHits != null;
    const charDrops = manual ? input.lowHits : nte ? gifts * .2 : Math.min(charSlots, gifts);
    const gearDrops = manual ? input.gearHits : nte ? gifts * .8 + Math.max(0, weaponBefore / 10 - gearHigh)
      : Math.min(gearSlots, Math.floor((weaponBefore + input.gearStack) / 10));
    if ((manual && (!valid(charDrops) || !valid(gearDrops))) ||
        (!manual && (!valid(input.lowStack, 9) || !valid(input.gearStack, 9))) ||
        charDrops + gearDrops > charSlots + gearSlots + 1e-9 || (nte && charDrops > charSlots)) return { error: 'drops' };
    const other = size - input.full - input.unowned;
    const low = charDrops * (input.full * rates.low[2] + other * rates.low[1] +
      input.unowned * rates.low[0]) / size + gearDrops * rates.lowerWeapon;
    let high = gearHigh * rates.higherWeapon;
    if (char) {
      for (let i = 0; i < char.copies - Number(!weapon); i++) high += payout(input.current + i, rates.high);
      high += poolRefund(off, char.losses, rates.high) + char.losses * (rates.offBonus || 0);
    }
    const tokens = Math.floor(low + high + 1e-9);
    return { tokens, low, high, charDrops, gearDrops, extra: Math.floor((tokens + credit % rates.unit) / rates.unit),
      final, charHigh, gearHigh };
  }

  function plan(rule, input) {
    const charActive = input.goal !== 'motive', weaponActive = input.goal !== 'character';
    if (!['character', 'motive', 'both'].includes(input.goal)) return null;
    const shared = !rule.weaponTicket;
    const paid = !input.convert ? 0 : rule.paidUnknown ? input.paidEquivalent : input.paid;
    const credit = rule.refund && input.exchange ? input.credit : 0;
    if (input.convert && rule.paidUnknown && (!valid(input.paid) || (input.paid > 0) !== (paid > 0))) return null;
    if (![input.crystals, paid, credit].every(n => valid(n))) return null;
    if (charActive && (!valid(input.current + 1, 6) || !valid(input.target, 6) || input.target <= input.current)) return null;
    if (weaponActive && (!valid(input.weaponCopies, 5) || !input.weaponCopies)) return null;
    if (weaponActive && rule.weaponType === 'arc' && !valid(input.arcSince, Math.min(5, input.weaponCount))) return null;
    const char = charActive && lane(rule.charType, rule.charLimit, input.charCount, input.charMode,
      input.target - input.current, shared ? 0 : input.charTickets);
    const weapon = weaponActive && lane(rule.weaponType, rule.weaponLimit, input.weaponCount,
      input.weaponMode, input.weaponCopies, shared ? 0 : input.weaponTickets);
    if ((charActive && !char) || (weaponActive && !weapon) || (shared && !valid(input.tickets))) return null;
    const lanes = [char, weapon].filter(Boolean);
    const price = rule.price;
    const wallet = input.crystals + paid;
    const result = calculate(lanes, wallet, price);
    if (!result) return null;
    const tickets = shared ? input.tickets : 0;
    // Limited shop and unlimited duplicate exchange spend different balances.
    // Honor each lane's cap after its own tickets, without reusing coins.
    let shop = 0;
    if (rule.shop && rule.refund && input.exchange) {
      const { character, weapon: weaponLimit, unit } = rule.shop;
      const coins = input.coins === undefined ? 0 : input.coins;
      const charCap = input.shopChar ?? character, weaponCap = input.shopWeapon ?? weaponLimit;
      if (!valid(coins) || !valid(charCap, character) || !valid(weaponCap, weaponLimit)) return null;
      const gap = lane => lane ? Math.max(0, lane.remaining - lane.tickets) : 0;
      const capacity = shared ? Math.min(charCap, Math.max(0, result.total - tickets))
        : Math.min(charCap, gap(char)) + Math.min(weaponCap, gap(weapon));
      shop = Math.min(capacity, Math.floor(coins / unit));
    }
    const exchange = rule.refund ? Math.floor(credit / rule.refund.unit) + shop : 0;
    const required = Math.max(0, result.total - tickets - exchange);
    const left = wallet - required * price;
    const draws = lanes.reduce((sum, part) => sum + part.remaining, 0);
    const funded = draws - result.total + tickets + exchange + Math.floor(wallet / price);
    const surplusTickets = Math.max(0, tickets + exchange - result.total) +
      lanes.reduce((n, lane) => n + Math.max(0, lane.tickets - lane.remaining), 0);
    const estimate = refundEstimate(rule, input, char, weapon, credit);
    if (estimate && !estimate.error) {
      estimate.applied = input.exchange ? Math.min(estimate.extra, required) : 0;
      estimate.shortfall = Math.max(0, -left - estimate.applied * price);
      estimate.missing = Math.ceil(estimate.shortfall / price);
    }
    return { char, weapon, draws, funded, wallet, required, exchange, shop, surplusTickets, estimate,
      shortfall: Math.max(0, -left), surplus: Math.max(0, left), missing: Math.max(0, draws - funded) };
  }

  function rewardPlan(rule, input, selected) {
    const next = { ...input };
    const seen = new Set();
    for (const { id, type, count, cap } of selected) {
      if (!valid(cap) || !valid(count, cap) || seen.has(id + '/' + type)) return null;
      seen.add(id + '/' + type);
      const allowed = type === 'crystals' || (!rule.weaponTicket && type === 'tickets') ||
        (rule.weaponTicket && ((type === 'charTickets' && input.goal !== 'motive') ||
          (type === 'weaponTickets' && input.goal !== 'character')));
      if (!allowed || !valid(next[type])) return null;
      next[type] += count;
    }
    return plan(rule, next);
  }

  function confirmedInput(rule,input) {
    return rule.paidUnknown ? { ...input, convert:false } : input;
  }

  function recruitCandidate(people, game, params) {
    if (params.get('game') !== game) return null;
    const pick = people.find(person => person.id === params.get('try'));
    if (!pick) return null;
    const other = people.find(person => person.id === params.get('other') && person.id !== pick.id);
    const key = params.get('returnKey');
    const slot = params.get('slot') === '1' ? 1 : 0;
    return { pick, other, slot, query:new URLSearchParams({ compare:'1', try:pick.id,
      ...(other && { other:other.id }), ...(key && /^[a-z0-9]{1,32}$/i.test(key) && { returnKey:key }), slot:String(slot) }).toString() };
  }

  // Use exclusive cutoffs throughout. Open-ended or later rewards don't count
  // toward a confirmed budget, even if the event itself is already open.
  function inBudget(now, event, cutoff) {
    return now < event.end && (cutoff == null ? event.start <= now : Number.isFinite(cutoff) &&
      now < cutoff && event.start < cutoff && event.end <= cutoff);
  }

  // Compare complete guarantees only. A shared balance is spent in order,
  // while a stack belongs to its banner and cannot be applied twice.
  function compareOrder(rule, input, { confirmed = false, copies = 1, currentSlot = 0 } = {}) {
    if (!input) return null;
    const baseline = plan(rule,confirmedInput(rule,input));
    if (!baseline) return null;
    const pair = input.goal === 'both';
    const character = input.goal === 'character';
    if (!pair && (confirmed !== true || !valid(copies,character ? 7 : 5) || !copies ||
        ![0,1].includes(currentSlot))) return null;
    const shared = !rule.weaponTicket;
    const exchange = rule.refund && input.exchange;
    const shop = exchange && rule.shop;
    const first = baseline.char || baseline.weapon;
    function scenario(order) {
      let wallet = baseline.wallet;
      let limited = shop ? Math.floor((input.coins || 0) / shop.unit) : 0;
      let credit = exchange ? Math.floor(input.credit / rule.refund.unit) : 0;
      const cap = { char:shop ? input.shopChar ?? shop.character : 0, weapon:shop ? input.shopWeapon ?? shop.weapon : 0 };
      const tickets = shared ? { shared:input.tickets } :
        { char:baseline.char?.tickets || 0, weapon:baseline.weapon?.tickets || 0 };
      return order.map((index,step) => {
        const kind = pair ? (index ? 'weapon' : 'char') : character ? 'char' : 'weapon';
        const changedPath = !pair && !character && rule.weaponType === 'fate' &&
          index !== currentSlot && input.weaponMode === 'guaranteed' && !step;
        const target = pair ? baseline[kind] : lane(rule[kind+'Type'],rule[kind+'Limit'],
          step ? 0 : input[kind+'Count'], step || changedPath ? 'half' : input[kind+'Mode'],
          index === currentSlot ? first.copies : copies,0);
        const ticket = shared ? 'shared' : kind;
        const ceiling = shared ? 'char' : kind;
        const used = Math.min(target.remaining,tickets[ticket]);
        tickets[ticket] -= used;
        const fromShop = Math.min(target.remaining-used, limited, cap[ceiling]);
        limited -= fromShop;
        cap[ceiling] -= fromShop;
        const fromCredit = Math.min(target.remaining-used-fromShop,credit);
        credit -= fromCredit;
        const cost = (target.remaining-used-fromShop-fromCredit) * rule.price;
        wallet -= cost;
        const shopLeft = Math.min(limited, shared || !pair ? cap[ceiling] : cap.char + cap.weapon);
        return { index, draws:target.remaining, cost, changedPath, tickets:{...tickets}, shopLeft,
          used, fromShop, fromCredit, credit, surplus:Math.max(0,wallet), shortfall:Math.max(0,-wallet) };
      });
    }
    return [scenario([0,1]), scenario([1,0])];
  }

  // Only fields changed by this edit win over a newer record from another tab.
  function mergeDrawRecord(before, edit, latest) {
    const fields = { ...latest.fields };
    for (const [key, value] of Object.entries(edit.fields)) {
      if (before.fields[key] !== value) fields[key] = value;
    }
    return { goal: before.goal === edit.goal ? latest.goal : edit.goal, fields };
  }

  if (typeof module === 'object' && module.exports) module.exports = {
    amount, calculate, plan, poolRefund, rewardPlan, mergeDrawRecord, confirmedInput, recruitCandidate, compareOrder, inBudget,
  };
  if (typeof document === 'undefined') return;

  const mount = document.querySelector('[data-draw-mount]');
  if (!mount) return;
  const games = [...document.querySelectorAll('[data-draw-game]')];
  const tabs = new Map([...document.querySelectorAll('[data-game-template]')].map(t => [t.dataset.gameTemplate, t]));
  const format = n => n.toLocaleString('ko-KR');
  const key = 'fluffy.draws.v1.';
  const cache = new Map();
  let currentId;
  let clock;
  let refreshRewards, refreshBalance;
  function syncRewards() { refreshRewards?.(); }
  window.addEventListener('storage', event => {
    if (event.key === null || event.key === key + currentId) refreshBalance?.();
  });
  window.addEventListener('pageshow', () => { refreshBalance?.(); syncRewards(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncRewards(); });
  function read(game) {
    if (cache.has(game)) return cache.get(game);
    try { return JSON.parse(localStorage.getItem(key + game)); } catch { return null; }
  }

  function switchGame(game, updateURL) {
    if (!tabs.has(game)) game = games[0].dataset.drawGame;
    if (game === currentId) return;
    currentId = game;
    window.ArchiveToolGame?.(game);
    clearTimeout(clock);
    refreshRewards = null;
    for (const b of games) b.setAttribute('aria-pressed', String(b.dataset.drawGame === game));
    if (updateURL) {
      const url = new URL(location.href);
      url.searchParams.set('game', game);
      for (const param of ['event','events','compare','try','other','slot','returnKey','scope','pickup']) url.searchParams.delete(param);
      if (url.hash === '#draw-rewards') url.hash = '';
      try { history.replaceState(history.state, '', url); } catch { /* file URL */ }
    }
    const source = tabs.get(game);
    const rule = JSON.parse(source.dataset.rules);
    mount.replaceChildren(source.content.cloneNode(true));
    const form = mount.querySelector('form');
    const $ = selector => form.querySelector(selector);
    const set = (attr, value) => { const out = $('[data-' + attr + ']'); if (out) out.textContent = value; };
    const field = name => form.elements.namedItem(name);
    const selected = name => field(name)?.value;
    const ticked = name => !!field(name)?.checked;
    const controls = [...form.querySelectorAll('input[name],select[name]')];
    const goals = [...form.querySelectorAll('[data-draw-goal]')];
    let goal = 'both';
    const snapshot = () => ({ goal, fields: Object.fromEntries(controls.map(el =>
      [el.name, el.type === 'checkbox' ? el.checked : el.value])) });
    const defaults = snapshot();
    function stored() {
      const record = read(game);
      const fields = { ...defaults.fields };
      for (const el of controls) {
        const value = record?.fields?.[el.name];
        if (el.type === 'checkbox' ? typeof value === 'boolean' :
          typeof value === 'string' && value.length <= 32 &&
          (el.tagName !== 'SELECT' || [...el.options].some(o => o.value === value))) fields[el.name] = value;
      }
      return { fields, goal: goals.some(b => b.dataset.drawGoal === record?.goal) ? record.goal : 'both' };
    }
    function apply(record, keep) {
      goal = record.goal;
      for (const el of controls) {
        const prop = el.type === 'checkbox' ? 'checked' : 'value';
        if (el !== keep && el[prop] !== record.fields[el.name]) el[prop] = record.fields[el.name];
      }
    }
    apply(stored());
    let before, pending;
    const people = JSON.parse($('[data-recruits]').textContent).map(([id,name,portrait,low,unlock])=>({id,name,portrait,low,unlock}));
    const candidate = recruitCandidate(people,game,new URLSearchParams(location.search));
    const recruit = $('[data-recruit]');
    const useCandidate = $('[data-recruit-apply]');
    const saveCandidate = $('[data-recruit-save]');
    const cancelCandidate = $('[data-recruit-cancel]');
    const comparison = $('[data-draw-order]');
    const another = $('[data-order-copies]');
    const confirmed = $('[data-order-confirm]');
    let applied = false, comparisonGoal;
    if (candidate) {
      const { pick, query } = candidate;
      recruit.hidden = false;
      const portrait = recruit.querySelector('img');
      portrait.srcset = globalThis.ArchivePreview?.(pick.portrait) || '';
      portrait.src = pick.portrait;
      set('recruit-name',pick.name);
      const back = new URL($('.draw-compare').href);
      back.search = query;
      $('[data-recruit-return]').href = back.href;
      $('.draw-compare').hidden = true;
      useCandidate.hidden = !!(pick.low || pick.unlock);
      $('[data-recruit-excluded]').hidden = !useCandidate.hidden;
      if (pick.unlock) set('recruit-excluded','해금 캐릭터 · 영입 비용 없음');
      useCandidate.addEventListener('click', () => {
        if (pick.low || pick.unlock || applied) return;
        apply(stored());
        before = snapshot();
        goal = 'character';
        if (field('current')) field('current').value = '-1';
        field('target').value = '0';
        applied = true;
        comparisonGoal = null;
        render();
        saveCandidate.focus();
      });
      saveCandidate.addEventListener('click', () => {
        if (!applied) return;
        applied = false;
        save();
        useCandidate.focus();
      });
      cancelCandidate.addEventListener('click', () => {
        applied = false;
        apply(stored());
        before = snapshot();
        render();
        useCandidate.focus();
      });
    }

    function renderOrder(input,reset) {
      const both = goal === 'both', char = goal === 'character';
      if (reset || comparisonGoal !== goal) {
        comparisonGoal = goal;
        confirmed.checked = false;
        another.value = '1';
        for (const option of another.options) option.disabled = !char && Number(option.value)>5;
        if (reset) comparison.open = false;
      }
      if (!comparison.open) return;
      const active = applied && char ? candidate.slot : 0;
      const letters = ['A','B'];
      const names = both ? ['캐릭터',rule.weapon] : Array(2).fill(char ? '캐릭터' : rule.weapon);
      if (applied && char) {
        names[active] = candidate.pick.name;
        if (candidate.other && !candidate.other.low) names[1-active] = candidate.other.name;
      }
      const copies = Number(another.value);
      const counts = [input?.target-input?.current,input?.weaponCopies];
      if (!both) {
        counts[active] = char ? counts[0] : counts[1];
        counts[1-active] = copies;
      }
      set('order-targets',names.map((name,i)=>letters[i] + ' ' + name +
        (counts[i] ? ' × ' + counts[i] : '')).join(' · '));
      $('[data-order-same]').hidden = both;
      set('order-quantity',letters[1-active] + ' 추가 목표');
      const results = $('[data-order-results]');
      const scenarios = compareOrder(rule,input,{ confirmed:confirmed.checked, copies, currentSlot:active });
      results.replaceChildren();
      if (!scenarios) {
        set('order-note', !both && !confirmed.checked ? '천장 공유와 선택 순서를 확인해 주세요.' : '입력을 확인하세요.');
        return;
      }
      const element = (tag,text) => {
        const out = document.createElement(tag);
        out.textContent = text;
        return out;
      };
      for (const steps of scenarios) {
        const card = document.createElement('section');
        card.append(element('h3',letters[steps[0].index] + ' 먼저'));
        for (const step of steps) {
          const {shared, char, weapon} = step.tickets;
          const leftover = [shared && '공용 ' + format(shared) + '장', char && '캐릭터 ' + format(char) + '장',
            weapon && rule.weapon + ' ' + format(weapon) + '장', step.credit && '중복 교환 ' + format(step.credit) + '회',
            step.shopLeft && '상점 교환 ' + format(step.shopLeft) + '회'].filter(Boolean);
          card.append(element('p',letters[step.index] + ' · 확정 ' + format(step.draws) + '회'),
            element('strong',(step.shortfall ? '누적 부족 ' : '잔액 ') + format(step.shortfall || step.surplus) + '개'));
          if (leftover.length) card.append(element('small',leftover.join(' · ')));
        }
        results.append(card);
      }
      const lost = scenarios.some(order=>order.some(step=>step.changedPath));
      set('order-note',rule.currency + ' 기준 · ' + (both ? '천장 별도' : '현재 스택은 첫 목표에만 적용') +
        (lost ? ' · 목표 변경 시 운명 포인트 소멸' : '') + ' · 예상 환급 제외');
    }

    const rewards = $('[data-reward-panel]');
    const cutoffSelect = $('[data-pickup-cutoff]');
    const pickupGoal = $('[data-pickup-goal]');
    const customCutoff = $('[data-custom-cutoff]');
    const events = [...form.querySelectorAll('[data-reward-event]')].map(row => ({
      row, id: row.dataset.rewardEvent, type: row.dataset.type, start: Number(row.dataset.start),
      end: Number(row.dataset.end), tick: row.querySelector('input[type=checkbox]'),
      full:Number(row.querySelector('input[type=number]').max), permanent:Number(row.dataset.permanent || 0),
      quantity: row.querySelector('input[type=number]'), error: row.querySelector('small[hidden]'),
    }));
    const query = new URLSearchParams(location.search);
    if (cutoffSelect && query.get('game') === game &&
        [...cutoffSelect.options].some(o=>o.dataset.until && o.value === query.get('pickup') && Number(o.dataset.until)>Date.now())) {
      cutoffSelect.value = query.get('pickup');
      rewards.open = true;
    }
    pickupGoal?.addEventListener('click', () => {
      const option = cutoffSelect.selectedOptions[0];
      if (Number(option?.dataset.until) > Date.now()) {
        goals.find(button => button.dataset.drawGoal === option.dataset.goal)?.click();
      }
      cutoffSelect.focus();
    });
    const linkedIds = new Set(location.hash === '#draw-rewards' && query.get('game') === game
      ? (query.get('events') || query.get('event') || '').split(',') : []);
    const highlighted = events.filter(row => linkedIds.has(row.id));
    const linked = highlighted[0];
    for (const row of highlighted.slice(1).reverse()) {
      row.row.setAttribute('data-linked-reward', '');
      row.row.parentElement.prepend(row.row);
    }
    const switchGoal = linked && ['charTickets', 'weaponTickets'].includes(linked.type) ? document.createElement('button') : null;
    if (linked) {
      // A schedule link highlights a reward, but must not select it or change
      // an existing weapon/character goal without a user action.
      linked.row.setAttribute('data-linked-reward', '');
      linked.row.parentElement.prepend(linked.row);
      if (switchGoal) {
        const character = linked.type === 'charTickets';
        const target = character ? 'character' : 'motive';
        switchGoal.type = 'button';
        switchGoal.className = 'reward-switch';
        switchGoal.textContent = (character ? rule.ticket : rule.weaponTicket) + ' · ' +
          (character ? '캐릭터' : rule.weapon) + ' 계산으로 전환';
        switchGoal.addEventListener('click', () => {
          goals.find(button => button.dataset.drawGoal === target).click();
          linked.tick.focus();
        });
        linked.row.parentElement.before(switchGoal);
      }
    }
    function preview(input, baseline, reset) {
      if (!rewards) return;
      const now = Date.now();
      if (reset) { cutoffSelect.value = ''; customCutoff.value = ''; }
      let deadline = Infinity;
      let lastPickup = 0;
      for (const option of cutoffSelect.options) {
        if (!option.dataset.until) continue;
        const end = Number(option.dataset.until);
        option.hidden = option.disabled = end <= now;
        if (end > now) {
          deadline = Math.min(deadline,end);
          lastPickup = Math.max(lastPickup,end);
        }
      }
      const custom = cutoffSelect.value === 'custom';
      customCutoff.hidden = !custom;
      const until = custom ? Date.parse(customCutoff.value + ':00+09:00') + 60000 :
        cutoffSelect.value ? Number(cutoffSelect.selectedOptions[0]?.dataset.until) : null;
      const invalidCutoff = until !== null && !(until > now);
      // A banner link selects only a deadline. Changing a visitor's target
      // (and consequently which tickets apply) requires a separate action.
      const target = cutoffSelect.selectedOptions[0]?.dataset.goal;
      pickupGoal.hidden = invalidCutoff || !['character', 'motive'].includes(target) || target === goal;
      if (!pickupGoal.hidden) {
        const weapon = target === 'motive';
        pickupGoal.textContent = (weapon && rule.weaponTicket || rule.ticket) + ' · ' +
          (weapon ? rule.weapon : '캐릭터') + ' 계산으로 전환';
      }
      if (custom && until > now) deadline = Math.min(deadline,until);
      customCutoff.setAttribute('aria-invalid', String(custom && invalidCutoff));
      const limited = until !== null || query.get('scope') === 'limited';
      set('pickup-hint',invalidCutoff ? '남아 있는 픽업 기한을 선택하세요.' :
        until !== null ? '픽업까지 마감되는 한정 보상만 합산합니다. 예상 페이백 제외.' :
        limited ? '기간 한정 보상 중 받을 수량만 선택하세요.' : '받을 수량만 선택하세요. 보유량은 유지됩니다.');
      const selected = [];
      let visible = 0;
      let upcoming = 0;
      for (const { row, id, type, start, end, tick, quantity, error, full, permanent } of events) {
        if (start > now || end > now) deadline = Math.min(deadline, start > now ? start : end);
        const cap = full - (limited ? permanent : 0);
        const active = cap > 0 && inBudget(now,{start,end},until);
        if (reset || now >= end) {
          tick.checked = false;
          quantity.value = quantity.defaultValue;
        }
        if (Number(quantity.max) !== cap) {
          quantity.max = String(cap);
          if (!tick.checked || Number(quantity.value) > cap) quantity.value = String(cap);
          error.textContent = '0~' + cap + ' 사이 정수';
        }
        const applies = !(type === 'charTickets' && goal === 'motive' || type === 'weaponTickets' && goal === 'character');
        row.hidden = !active || !applies;
        if (applies && full > permanent && start > now && end <= lastPickup) upcoming++;
        if (switchGoal && row === linked.row) switchGoal.hidden = !active || !row.hidden;
        if (!row.hidden) visible++;
        quantity.disabled = row.hidden || !tick.checked;
        const count = amount(quantity.value, cap);
        const invalid = !quantity.disabled && count === null;
        error.hidden = !invalid;
        quantity.setAttribute('aria-invalid', String(invalid));
        if (!quantity.disabled) selected.push({ id, type, count, cap });
      }
      clearTimeout(clock);
      if (Number.isFinite(deadline)) clock = setTimeout(syncRewards, Math.min(86400000, deadline - now + 10));
      // Keep the controls reachable while a deadline is selected or a
      // linked ticket offers a goal switch. Do not show an empty prelaunch panel.
      const canPlan = !cutoffSelect.value && !visible && upcoming > 0;
      rewards.hidden = !visible && !canPlan && !cutoffSelect.value && (!switchGoal || switchGoal.hidden);
      if (canPlan) set('pickup-hint','픽업 기한을 고르면 예정 보상을 확인할 수 있습니다.');
      if (reset) rewards.open = false;
      const projected = baseline && selected.length && rewardPlan(rule, input, selected);
      // Count draws actually covered for the chosen target. Do not include
      // payback, excess tickets for a different banner, or leftover pulls.
      const covered = projected && baseline.missing - projected.missing;
      const gain = covered > 0 ? '+' + format(covered) + '회 · ' : '';
      const message = projected ? gain + (projected.missing ? rule.currency + ' ' + format(projected.shortfall) + '개 부족' : '목표 충당 가능')
        : selected.length ? '입력 확인' : '';
      set('reward-summary', message || (visible ? visible + '개 보상' : canPlan ? '예정 ' + upcoming + '건' : '해당 보상 없음'));
      const output = $('[data-reward-projection]');
      output.hidden = !selected.length && (visible > 0 || invalidCutoff || canPlan);
      output.textContent = projected ? '보유 ' + format(baseline.funded) + '회분 → 선택 포함 ' +
        format(projected.funded) + '회분 · ' + message : message || '해당 기간과 목표에 맞는 보상이 없습니다.';
    }

    function save(reset = false) {
      if (applied) {
        if (reset) apply(defaults);
        render(reset);
        return;
      }
      const next = reset ? defaults : mergeDrawRecord(before, snapshot(), stored());
      apply(next);
      render(reset);
      const record = before = snapshot();
      pending = null;
      set('notice', '');
      try {
        if (reset) localStorage.removeItem(key + game);
        else localStorage.setItem(key + game, JSON.stringify(record));
        cache.delete(game);
      } catch {
        cache.set(game, record);
        set('notice', '저장 공간을 사용할 수 없어 이 탭에서만 유지됩니다.');
      }
    }

    function render(reset = false) {
      const char = goal !== 'motive', gear = goal !== 'character';
      const manual = ticked('manual');
      for (const b of goals) b.setAttribute('aria-pressed', String(b.dataset.drawGoal === goal));
      for (const part of form.querySelectorAll('[data-banner]')) {
        const show = part.dataset.banner === 'character' ? char : gear;
        part.hidden = !show;
        part.querySelectorAll('input,select').forEach(el => { el.disabled = !show; });
      }
      const current = Number(selected('current') ?? -1);
      for (const opt of field('target').options) opt.disabled = Number(opt.value) <= current;
      if (Number(selected('target')) <= current) field('target').value = String(current + 1);
      if (candidate) {
        useCandidate.hidden = !!(applied || candidate.pick.low || candidate.pick.unlock);
        saveCandidate.hidden = cancelCandidate.hidden = !applied;
        set('notice', applied ? '미리보기 · 저장 전까지 기존 목표가 유지됩니다.' : '');
      }
      field('paid').disabled = !ticked('convert');
      if (rule.paidUnknown) {
        $('[data-paid-convert]').hidden = !ticked('convert');
        field('paidEquivalent').disabled = !ticked('convert');
      }
      const off = [];
      if (rule.refund) {
        field('credit').disabled = !ticked('exchange');
        if (rule.shop) {
          $('[data-shop]').hidden = !ticked('exchange');
          field('coins').disabled = !ticked('exchange');
          field('shopChar').disabled = !!rule.weaponTicket && !char;
          if (field('shopWeapon')) field('shopWeapon').disabled = !gear;
        }
        $('[data-auto-low]').hidden = manual;
        $('[data-manual-low]').hidden = !manual;
        field('lowStack').disabled = manual || !char;
        if (field('gearStack')) field('gearStack').disabled = manual || !gear;
        field('lowHits').disabled = !manual || (game === 'nte' && !char);
        field('gearHits').disabled = !manual;
        if ($('[data-pool]')) {
          const losses = char && Number(selected('target')) - current > Number(selected('charMode') === 'guaranteed');
          $('[data-pool]').hidden = !losses;
          for (const el of form.querySelectorAll('select[name^="rank-"]')) {
            const check = field('pool-' + el.name.slice(5));
            el.disabled = !!check && !check.checked;
            if (!el.disabled) off.push(Number(el.value));
          }
          set('pool-label', off.length + '/' + rule.refund.pool.length + '명');
        }
      }
      const values = {};
      let invalid = false, invalidForecast = false, invalidPaid = false;
      const flag = (el, message) => {
        const note = el.closest('.draw-entry').querySelector('small');
        el.setAttribute('aria-invalid', String(!!message));
        note.textContent = message || '';
        note.hidden = !message;
        if (!message) return;
        if (rule.paidUnknown && (el.name === 'paid' || el.name === 'paidEquivalent')) invalidPaid = true;
        else if (el.closest('.draw-refund')) invalidForecast = true;
        else invalid = true;
      };
      for (const el of form.querySelectorAll('input[type=text]')) {
        const max = Number(el.dataset.limit);
        const value = el.disabled ? 0 : amount(el.value, max);
        values[el.name] = value;
        flag(el, value === null ? !el.value.trim() ? '값을 입력하세요.' : '0~' + format(max) + ' 사이 정수' : '');
      }
      if (rule.paidUnknown && ticked('convert') && (values.paid > 0) !== (values.paidEquivalent > 0)) {
        flag(field('paidEquivalent'), '보유량과 환산값을 함께 입력하세요.');
      }
      if (gear && values.arcSince > values['motive-count']) flag(field('arcSince'), '한정 누적 이하로 입력하세요.');
      if (rule.refund) {
        const partial = rule.lowSize - values.full - values.unowned;
        if (partial < 0) flag(field('unowned'), '합계 ' + rule.lowSize + '명 이하');
        set('owned', invalidForecast ? '' : '명함~5돌 ' + partial + '명');
      }
      const input = invalid ? null : { ...values, goal, current, target: Number(selected('target')),
        paid: values.paid, convert: ticked('convert'), exchange: ticked('exchange'),
        shopChar: Number(selected('shopChar') ?? 0), shopWeapon: Number(selected('shopWeapon') ?? 0),
        charMode: selected('charMode'), weaponMode: selected('weaponMode'), weaponCopies: Number(selected('weaponCopies')),
        charCount: values['character-count'], charTickets: values['character-tickets'],
        weaponCount: values['motive-count'], weaponTickets: values['motive-tickets'], off, gearStack: values.gearStack ?? 0,
        lowHits: manual ? values.lowHits : undefined, gearHits: manual ? values.gearHits : undefined };
      const balance = $('[data-ticket-balance]');
      balance.hidden = !rule.weaponTicket || goal === 'both';
      if (!balance.hidden) {
        const label = (name,key) => name + ' ' + (amount(field(key).value) ?? '—') + '장';
        const char = label(rule.ticket,'character-tickets'), gear = label(rule.weaponTicket,'motive-tickets');
        balance.textContent = goal === 'character' ? char+' 적용 · '+gear+' 별도' : gear+' 적용 · '+char+' 별도';
      }
      const budget = input && confirmedInput(rule,input);
      const result = budget && plan(rule,budget);
      preview(budget, result, reset);
      renderOrder(budget,reset);
      if (rule.paidUnknown) {
        const manual = input?.convert && !invalidPaid && plan(rule,input);
        set('paid-projection',invalidPaid ? '환산값을 확인하세요.' : manual && input.paid
          ? '직접 환산 시 ' + format(manual.shortfall || manual.surplus) + (manual.shortfall ? '개 부족' : '개 남음') : '');
      }
      for (const part of form.querySelectorAll('[data-banner]')) {
        const lane = part.dataset.banner === 'character' ? result?.char : result?.weapon;
        part.querySelector('[data-remaining]').textContent = lane
          ? (lane.unit === 10 ? (lane.remaining / 10) + '묶음 · ' : '') + format(lane.remaining) + '회' : '—';
      }
      set('needed', result ? format(result.draws) + '회' : '—');
      set('funded', result ? '보유 ' + format(result.funded) + '회분' : '');
      set('total-label', (result && !result.missing ? '남는 ' : '확정 부족분 · ') + rule.currency);
      set('shortfall', result ? format(result.shortfall || result.surplus) + '개' : '—');
      const conditions = result ? [
        budget.convert && budget.paid && '유료 ' + format(budget.paid) + '개',
        result.exchange && '보유분 교환 ' + format(result.exchange) + '회',
      ].filter(Boolean) : [];
      $('[data-draw-funds]').hidden = !conditions.length;
      set('draw-funds',conditions.join(' · '));
      set('conversion', result ? (result.missing ? format(result.missing) + '회 부족' : '목표 달성 가능') : '입력을 확인하세요.');
      $('[data-extra-tickets]').hidden = !result?.surplusTickets;
      set('extra-tickets', result?.surplusTickets ? '남는 티켓·교환분 ' + format(result.surplusTickets) + '개' : '');
      if (!rule.refund) return;
      set('shop-yield', result?.shop ? '+' + result.shop + '회' : '');
      const est = result?.estimate;
      if (!est || invalidForecast || est.error) {
        const error = est?.error === 'pool' ? '픽뚫 후보 ' + rule.refund.pool.length + '명을 선택하세요.'
          : est?.error === 'drops' ? '목표까지 가능한 획득 횟수를 초과했습니다.' : '입력을 확인하세요.';
        $('[data-projection]').hidden = true;
        set('estimate-label', error);
        set('refund-detail', error);
        set('drop-count', '');
        set('payout-breakdown', '');
        return;
      }
      const extra = '약 ' + format(est.extra) + '회';
      const summary = $('[data-projection]');
      summary.hidden = !ticked('exchange') || !est.extra;
      set('estimate-label', !ticked('exchange') ? '교환 제외' : manual ? '직접 입력' : '자동 추정');
      set('refund-detail', rule.refund.name + ' 약 ' + format(est.tokens) + '개' +
        (ticked('exchange') ? ' → ' + extra + ' 추가 · ' + (est.shortfall ? rule.currency + ' ' + format(est.shortfall) + '개 부족' : '부족분 없음') : ' · 티켓 교환 끔'));
      set('drop-count', '캐릭터 ' + format(est.charDrops) + '개 · ' + rule.weapon + ' ' + format(est.gearDrops) + '개');
      set('payout-breakdown', rule.lowRank + ' 환급 ' + format(est.low) + ' · 최고 등급 ' + format(est.high));
    }

    refreshBalance = () => {
      if (applied) return;
      const latest = stored();
      const active = document.activeElement;
      pending = controls.includes(active) && active.type === 'text' &&
        latest.fields[active.name] !== snapshot().fields[active.name] ? active : null;
      if (!cache.has(game)) set('notice', pending ? '다른 탭에서 변경됨 · 계속 입력하면 이 값을 저장합니다.' : '');
      apply(latest, pending);
      render();
      before = snapshot();
    };
    form.addEventListener('focusout', event => {
      if (pending === event.target) queueMicrotask(() => { if (pending && game === currentId) refreshBalance(); });
    });
    for (const b of goals) b.addEventListener('click', () => {
      goal = b.dataset.drawGoal;
      save();
    });
    for (const b of form.querySelectorAll('[data-rank-preset]')) b.addEventListener('click', () => {
      for (const select of form.querySelectorAll('select[name^="rank-"]:enabled')) select.value = b.dataset.rankPreset;
      save();
    });
    comparison.addEventListener('toggle', () => { if (comparison.open && currentId === game) render(); });
    form.addEventListener('input', event => {
      if (event.target.closest('[data-reward-panel],[data-draw-order]')) render();
      else save();
    });
    if (rewards) {
      refreshRewards = () => render();
      rewards.addEventListener('toggle', syncRewards);
    }
    $('[data-projection]')?.addEventListener('click', event => {
      event.preventDefault();
      const panel = $('#draw-payback');
      panel.open = true;
      panel.querySelector('summary').focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'start' });
    });
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('reset', event => {
      event.preventDefault();
      save(true);
    });
    render();
    before = snapshot();
    if (rewards && !rewards.hidden && location.hash === '#draw-rewards') {
      rewards.open = true;
      if (linked && !linked.row.hidden) linked.tick.focus({ preventScroll: true });
      else if (switchGoal && !switchGoal.hidden) switchGoal.focus({ preventScroll: true });
      rewards.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function loadGame() { switchGame(new URL(location.href).searchParams.get('game'), false); }
  for (const b of games) b.addEventListener('click', () => switchGame(b.dataset.drawGame, true));
  window.addEventListener('popstate', loadGame);
  loadGame();
})();
