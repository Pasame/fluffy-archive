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

  // Only fields changed by this edit win over a newer record from another tab.
  function mergeDrawRecord(before, edit, latest) {
    const fields = { ...latest.fields };
    for (const [key, value] of Object.entries(edit.fields)) {
      if (before.fields[key] !== value) fields[key] = value;
    }
    return { goal: before.goal === edit.goal ? latest.goal : edit.goal, fields };
  }

  if (typeof module === 'object' && module.exports) module.exports = { amount, calculate, plan, poolRefund, rewardPlan, mergeDrawRecord };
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
    if (event.key === null || event.key.startsWith('fluffy-calendar-done-v1:')) syncRewards();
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
    clearTimeout(clock);
    refreshRewards = null;
    for (const b of games) b.setAttribute('aria-pressed', String(b.dataset.drawGame === game));
    if (updateURL) {
      const url = new URL(location.href);
      url.searchParams.set('game', game);
      url.searchParams.delete('event');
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

    const rewards = $('[data-reward-panel]');
    const events = [...form.querySelectorAll('[data-reward-event]')].map(row => ({
      row, id: row.dataset.rewardEvent, type: row.dataset.type, start: Number(row.dataset.start),
      end: Number(row.dataset.end), tick: row.querySelector('input[type=checkbox]'),
      quantity: row.querySelector('input[type=number]'), error: row.querySelector('small[hidden]'),
    }));
    const linkedId = location.hash === '#draw-rewards' && new URLSearchParams(location.search).get('event');
    const linked = events.find(row => row.id === linkedId);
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
      let deadline = Infinity;
      const selected = [];
      let visible = 0;
      for (const { row, id, type, start, end, tick, quantity, error } of events) {
        if (start > now || end > now) deadline = Math.min(deadline, start > now ? start : end);
        let collected = false;
        try { collected = localStorage.getItem('fluffy-calendar-done-v1:' + id + ':claim') === '1'; } catch { /* manual choice */ }
        const active = start <= now && now < end && !collected;
        if (reset || !active) {
          tick.checked = false;
          quantity.value = quantity.defaultValue;
        }
        row.hidden = !active || type === 'charTickets' && goal === 'motive' || type === 'weaponTickets' && goal === 'character';
        if (switchGoal && row === linked.row) switchGoal.hidden = !active || !row.hidden;
        if (!row.hidden) visible++;
        quantity.disabled = row.hidden || !tick.checked;
        const cap = Number(quantity.max);
        const count = amount(quantity.value, cap);
        const invalid = !quantity.disabled && count === null;
        error.hidden = !invalid;
        quantity.setAttribute('aria-invalid', String(invalid));
        if (!quantity.disabled) selected.push({ id, type, count, cap });
      }
      clearTimeout(clock);
      if (Number.isFinite(deadline)) clock = setTimeout(syncRewards, Math.min(86400000, deadline - now + 10));
      rewards.hidden = visible === 0 && (!switchGoal || switchGoal.hidden);
      if (reset) rewards.open = false;
      const projected = baseline && selected.length && rewardPlan(rule, input, selected);
      // Count draws actually covered for the chosen target. Do not include
      // payback, excess tickets for a different banner, or leftover pulls.
      const covered = projected && baseline.missing - projected.missing;
      const gain = covered > 0 ? '+' + format(covered) + '회 · ' : '';
      const message = projected ? gain + (projected.missing ? rule.currency + ' ' + format(projected.shortfall) + '개 부족' : '목표 충당 가능')
        : selected.length ? '입력 확인' : '';
      set('reward-summary', message || (visible ? visible + '개 일정' : '목표 확인'));
      const output = $('[data-reward-projection]');
      output.hidden = !selected.length;
      output.textContent = message;
    }

    function save(reset = false) {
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
      let invalid = false, invalidForecast = false;
      const flag = (el, message) => {
        const note = el.closest('.draw-entry').querySelector('small');
        el.setAttribute('aria-invalid', String(!!message));
        note.textContent = message || '';
        note.hidden = !message;
        if (!message) return;
        if (el.closest('.draw-refund')) invalidForecast = true;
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
      const result = input && plan(rule, input);
      preview(input, result, reset);
      for (const part of form.querySelectorAll('[data-banner]')) {
        const lane = part.dataset.banner === 'character' ? result?.char : result?.weapon;
        part.querySelector('[data-remaining]').textContent = lane
          ? (lane.unit === 10 ? (lane.remaining / 10) + '묶음 · ' : '') + format(lane.remaining) + '회' : '—';
      }
      set('needed', result ? format(result.draws) + '회' : '—');
      set('funded', result ? '보유 ' + format(result.funded) + '회분' : '');
      set('total-label', (result && !result.missing ? '남는 ' : '부족한 ') + rule.currency);
      set('shortfall', result ? format(result.shortfall || result.surplus) + '개' : '—');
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
      summary.textContent = '예상 페이백 +' + format(est.extra) + '회' +
        (result.missing ? ' · ' + (est.shortfall ? rule.currency + ' ' + format(est.shortfall) + '개 부족' : '부족분 충당 예상') : '') + ' ↓';
      set('estimate-label', !ticked('exchange') ? '교환 제외' : extra + (est.missing ? ' · ' + format(est.missing) + '회 부족' : ' · 충당 가능'));
      set('refund-detail', rule.refund.name + ' 약 ' + format(est.tokens) + '개' +
        (ticked('exchange') ? ' → ' + extra + ' 추가 · ' + (est.shortfall ? rule.currency + ' ' + format(est.shortfall) + '개 부족' : '부족분 없음') : ' · 티켓 교환 끔'));
      set('drop-count', '캐릭터 ' + format(est.charDrops) + '개 · ' + rule.weapon + ' ' + format(est.gearDrops) + '개');
      set('payout-breakdown', rule.lowRank + ' 환급 ' + format(est.low) + ' · 최고 등급 ' + format(est.high));
    }

    refreshBalance = () => {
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
    form.addEventListener('input', event => {
      if (event.target.closest('[data-reward-panel]')) render();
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
