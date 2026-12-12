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

  if (typeof module === 'object' && module.exports) module.exports = { amount, calculate };
  if (typeof document === 'undefined') return;
  const form = document.querySelector('[data-draw-planner]');
  if (!form) return;
  const controls = [...form.querySelectorAll('[data-draw-goal]')];
  const panels = [...form.querySelectorAll('[data-banner]')];
  const price = Number(form.dataset.price);
  const currency = form.elements.namedItem('crystals');
  const format = n => n.toLocaleString('ko-KR');
  const summary = form.querySelector('[data-shortfall]');
  const label = form.querySelector('[data-total-label]');
  const conversion = form.querySelector('[data-conversion]');

  function read(input) {
    const limit = input.dataset.limit;
    const value = amount(input.value, limit == null ? undefined : Number(limit));
    const hint = document.getElementById(input.getAttribute('aria-describedby'));
    hint.hidden = value !== null;
    hint.textContent = hint.hidden ? '' : limit ? '0~' + limit + '회로 입력하세요.' : '0 이상의 정수를 입력하세요.';
    input.setAttribute('aria-invalid', String(!hint.hidden));
    return value;
  }
  function refresh() {
    const active = panels.filter(section => !section.hidden);
    const banners = active.map(section => ({
      guarantee: Number(section.dataset.guarantee),
      count: read(form.elements.namedItem(section.dataset.banner + '-count')),
      tickets: read(form.elements.namedItem(section.dataset.banner + '-tickets')),
    }));
    const result = calculate(banners, read(currency), price);
    active.forEach((section, i) => {
      const item = result?.parts[i];
      section.querySelector('[data-remaining]').textContent = item
        ? item.remaining + '회 · ' + (item.exchange ? '교환 ' + item.exchange + '회' : '탄환 충분') : '—';
    });
    label.textContent = result && !result.shortfall ? '확정 후 남는 결정' : '추가로 필요한 결정';
    summary.textContent = result ? format(result.shortfall || result.surplus) + '개' : '—';
    conversion.textContent = result ? '교환 ' + result.total + '회 × ' + price + '개 = ' + format(result.cost) + '개' : '입력값을 확인하세요.';
  }
  function select(mode) {
    for (const control of controls) control.setAttribute('aria-pressed', String(control.dataset.drawGoal === mode));
    for (const panel of panels) {
      panel.hidden = mode !== 'both' && panel.dataset.banner !== mode;
      for (const field of panel.querySelectorAll('input')) field.disabled = panel.hidden;
    }
    refresh();
  }
  controls.forEach(button => button.addEventListener('click', () => select(button.dataset.drawGoal)));
  form.addEventListener('input', refresh);
  form.addEventListener('reset', event => {
    // The native reset can run after a microtask scheduled by a pointer event.
    event.preventDefault();
    for (const input of form.querySelectorAll('input')) input.value = input.defaultValue;
    select('both');
  });
  form.addEventListener('focusin', event => { if (event.target.value === '0') event.target.select(); });
  form.addEventListener('submit', event => event.preventDefault());
  refresh();
})();
