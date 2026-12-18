(() => {
  'use strict';
  const { archiveBase: prefix, catalogGame: game } = document.querySelector('[data-archive-base]').dataset;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  function materials(card, members) {
    if (!window.ArchivePartyCollection || !members.length) return;
    const host = card.querySelector('[data-guide-materials]') || make('div');
    if (!host.parentElement) {
      host.dataset.guideMaterials = '';
      card.append(host);
    }
    const byId = new Map(members.map(item => [item.id, item]));
    window.ArchivePartyCollection.materialPicker(host, game, [...byId.keys()], id => byId.get(id), prefix);
  }
  // Keep a single expanded seat per lineup. A suggestion is always a
  // published team, never a cartesian product of two replacement lists.
  function swaps(slot, name, items, choose) {
    if (!items.length) return;
    const trigger = make('button', 'seat-open', '교체 ' + items.length);
    trigger.type = 'button';
    trigger.setAttribute('aria-label', name + ' 교체 ' + items.length + '명');
    trigger.setAttribute('aria-expanded', 'false');
    const panel = make('div', 'seat-options');
    panel.hidden = true;
    for (const item of items) {
      const button = make('button');
      button.type = 'button';
      const image = make('img');
      image.alt = '';
      image.src = item.src;
      image.loading = 'lazy';
      button.append(image, item.name);
      if (item.note) button.append(make('small', '', item.note));
      button.addEventListener('click', () => {
        if (!panel.hidden) trigger.click();
        choose(item);
      });
      panel.append(button);
    }
    trigger.addEventListener('click', () => {
      if (panel.hidden) slot.parentNode.querySelector('.seat-open[aria-expanded="true"]')?.click();
      panel.hidden = !panel.hidden;
      trigger.setAttribute('aria-expanded', String(!panel.hidden));
      slot.classList.toggle('seat-active', !panel.hidden);
    });
    slot.append(trigger);
    // The full row is available for long names without changing the seat order.
    slot.parentNode.after(panel);
  }

  for (const link of document.querySelectorAll('[data-guide-party]')) {
    const data = JSON.parse(link.dataset.guideParty);
    const href = link.getAttribute('href');
    const card = make('article', 'guide-party-card');
    card.dataset.guideCard = data.id + ':' + data.pinned + ':' + (new URL(href, document.baseURI).searchParams.get('slot') || '');
    const seats = make('ol', 'registered-team-members');
    seats.style.setProperty('--registered-team-size', data.members.length);
    link.before(card);
    link.querySelector('.party-faces').remove();
    card.append(link.querySelector('strong'), seats, link);
    link.className = 'guide-party-go';
    link.firstElementChild.textContent = link.firstElementChild.textContent.split(' · ')[0];
    const names = link.querySelector('.pinned-party-roster');
    names.classList.add('sr-only');
    let lastRendered = false;
    function render(sub) {
      const roster = data.members.map(item => item.id === sub?.replaces ? sub : item);
      const target = new URL(href, document.baseURI);
      if (sub) target.searchParams.set('lineup', roster.map(v => v.id).join(','));
      link.href = target.href;
      const slotChoices = { ...history.state?.guideSlots };
      if (sub) slotChoices[card.dataset.guideCard] = [sub.id, sub.replaces];
      else delete slotChoices[card.dataset.guideCard];
      if (lastRendered) {
        try { history.replaceState({ ...history.state, guideSlots: slotChoices }, ''); } catch { /* file URL */ }
      }
      lastRendered = true;
      names.textContent = roster.map(v => v.name).join(' · ');
      seats.replaceChildren();
      card.querySelectorAll('.seat-options').forEach(el => el.remove());
      for (const [index, member] of roster.entries()) {
        const slot = make('li');
        seats.append(slot);
        const fixed = member.id === data.pinned;
        const face = make(!fixed && member.guide ? 'a' : 'span');
        const portrait = make('img');
        portrait.src = prefix + member.face;
        portrait.alt = '';
        portrait.loading = 'lazy';
        face.append(portrait, make('strong', '', member.name));
        if (fixed) {
          slot.dataset.formationCurrent = '';
          face.append(make('small', '', '현재 캐릭터'));
        } else if (member.guide) {
          face.href = prefix + 'guides/' + member.guide + '/index.html';
          face.className = 'text-link';
          face.dataset.partyMember = data.id + ':' + data.pinned + ':' + member.id;
        }
        slot.append(face);
        if (fixed) continue;
        const base = data.members[index];
        const options = data.choices.filter(v => v.replaces === base.id && v.id !== member.id);
        if (member !== base) options.unshift(base);
        swaps(slot, member.name, options.map(v => ({
          ...v, src: prefix + v.face,
          note: v === base ? '기본' : sub && member !== sub ? data.members.find(m => m.id === sub.replaces).name + ' 복귀' : '',
        })), v => {
          render(v === base ? null : v);
          seats.children[index].querySelector('button,a')?.focus({ preventScroll: true });
        });
      }
      materials(card, roster);
    }
    const [pick, replace] = history.state?.guideSlots?.[card.dataset.guideCard] || [];
    render(data.choices.find(m => m.id === pick && m.replaces === replace));
  }

  const teams = [...document.querySelectorAll('[data-registered-team]')].map(card => ({
    card, members: [...card.querySelectorAll('[data-registered-member]')].map(slot => ({
      slot, id: slot.dataset.registeredMember, src: slot.querySelector('img').src,
      name: slot.querySelector('strong').textContent,
    })),
  }));
  for (const { card, members } of teams) {
    materials(card, members);
    for (const member of members) {
      if (member.slot.hasAttribute('data-formation-current')) continue;
      const alternatives = [];
      for (const other of teams) {
        if (other.card === card || other.members.length !== members.length ||
            other.card.dataset.formationScope !== card.dataset.formationScope) continue;
        const extra = other.members.filter(v => !members.some(m => m.id === v.id));
        if (extra.length === 1 && !other.members.some(v => v.id === member.id)) {
          alternatives.push({ ...extra[0], note: other.card.querySelector('h3').textContent, card: other.card });
        }
      }
      swaps(member.slot, member.name, alternatives, item => {
        document.querySelector('[data-choice][aria-controls="' + item.card.id + '"]')?.click();
        const point = item.slot.querySelector('a') || item.card;
        point.focus({ preventScroll:true });
        point.scrollIntoView({ block: 'nearest' });
      });
    }
  }
  // Active ZZZ formations are replaced from <template> on each choice.
  // The manual anomaly trio has its own picker and is never a recommendation.
  const formation = document.querySelector('[data-zzz-formation]');
  if (formation) {
    const { people } = JSON.parse(formation.querySelector('[data-zzz-formation-data]').textContent);
    for (const [event, target] of [
      ['zzz:formation-change', '[data-zzz-formation-active] [data-zzz-team]'],
      ['zzz:formation-manual-change', '[data-zzz-formation-manual]'],
    ]) {
      formation.addEventListener(event, ({ detail }) => {
        const card = formation.querySelector(target);
        if (!card) return;
        const selected = detail.members.filter(id => people[id]);
        if (selected.length !== 3) {
          card.querySelector('[data-guide-materials]')?.remove();
          return;
        }
        materials(card, selected.map(id => ({ id, name: people[id].name })));
      });
    }
  }
})();
