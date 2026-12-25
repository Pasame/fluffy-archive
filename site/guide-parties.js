(() => {
  'use strict';
  const { archiveBase: prefix, catalogGame: game } = document.querySelector('[data-archive-base]').dataset;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  function thumbnail(src, preview = window.ArchivePreview?.(src)) {
    const img = make('img');
    img.alt = '';
    img.loading = 'lazy';
    if (preview) img.srcset = preview;
    img.src = src;
    return img;
  }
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
  // Apply only choices backed by a full, published lineup. On narrow screens
  // the same buttons move to a labelled dialog, preserving focus and context.
  function swaps(slot, name, items, choose, roleIcon) {
    if (!items.length) return;
    const role = slot.querySelector('p')?.textContent || '';
    const trigger = make('button', 'seat-open', '교체 ' + items.length);
    trigger.type = 'button';
    trigger.setAttribute('aria-label', [name, role, '교체 ' + items.length + '명'].filter(Boolean).join(' · '));
    trigger.setAttribute('aria-expanded', 'false');
    const portrait = slot.querySelector('.formation-portrait');
    const mark = make('span','seat-role');
    mark.setAttribute('aria-hidden','true');
    mark.title = role;
    if (roleIcon) {
      mark.append(thumbnail(roleIcon));
    } else {
      // Small role marks accompany the exact role written by the guide.
      const glyph = /힐|회복|치유/.test(role) ? 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'
        : /보호막|실드|방어막|프로텍터/.test(role) ? 'M12 2 21 6v6q0 6-9 10-9-4-9-10V6Z'
        : /딜러|공격수/.test(role) ? 'M21 3 20 9 11 17 7 13 15 4ZM3 12l9 9M4 20l5-5'
        : /지원|서포터|버퍼/.test(role) ? 'M4 18 12 10 20 18M4 10 12 2 20 10'
        : 'M3 8h17l-4-4M21 16H4l4 4';
      mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="' + glyph + '"/></svg>';
    }
    portrait?.append(mark);
    const panel = make('div', 'seat-options');
    panel.hidden = true;
    const title = name + ' 교체';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', title);
    let dialog;
    const close = () => {
      trigger.setAttribute('aria-expanded', 'false');
      panel.hidden = true;
      if (dialog) {
        if (dialog.open) dialog.close();
        slot.append(panel);
        dialog.remove();
        dialog = null;
      }
    };
    for (const item of items) {
      const button = make('button');
      button.type = 'button';
      button.append(thumbnail(item.src, item.preview), item.name);
      if (item.note) button.append(make('small', '', item.note));
      button.addEventListener('click', () => {
        close();
        choose(item);
      });
      panel.append(button);
    }
    trigger.addEventListener('click', () => {
      if (!panel.hidden) return close();
      slot.parentNode.querySelector('.seat-open[aria-expanded="true"]')?.click();
      trigger.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      if (matchMedia('(max-width: 640px)').matches && typeof HTMLDialogElement !== 'undefined') {
        dialog = make('dialog','seat-dialog');
        dialog.setAttribute('aria-label', title);
        const dismiss = make('button', 'seat-dismiss', '닫기');
        dismiss.type = 'button';
        dismiss.addEventListener('click', close);
        dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        dialog.append(make('strong','',title), dismiss, panel);
        document.body.append(dialog);
        dialog.showModal();
        panel.querySelector('button')?.focus();
      }
    });
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        trigger.focus();
      }
    });
    slot.append(trigger, panel);
  }

  // Keep the first real team visible, even for a support with dozens of
  // different dealers. A deep link starts at its own strategy and dealer.
  function teamSelector(host, rows, choose) {
    if (rows.length < 2) return () => {};
    const controls = make('div','guide-selector');
    const tags = [...new Set(rows.map(row => row.tag))];
    const strategy = make('select');
    const category = make('label', '', '운용');
    for (const tag of tags) strategy.add(new Option(tag, tag));
    category.append(strategy);
    category.hidden = tags.length < 2;
    strategy.addEventListener('change', () => choose(rows.find(row => row.tag === strategy.value)));
    const dealers = make('div','guide-leads');
    dealers.setAttribute('role','group');
    const explicitLead = rows.every(row => !row.button || /메인 딜러|주력 딜러/.test(row.lead.role));
    dealers.setAttribute('aria-label', explicitLead ? '메인 딜러 선택' : '대표 캐릭터 선택');
    const leads = new Map();
    for (const row of rows) {
      if (leads.has(row.lead.id)) continue;
      const button = make('button');
      button.type = 'button';
      button.append(thumbnail(row.lead.src, row.lead.preview), row.lead.name);
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-pressed') === 'true') return;
        choose(rows.find(item => item.tag === strategy.value && item.lead.id === row.lead.id));
      });
      leads.set(row.lead.id,button);
      dealers.append(button);
    }
    const choices = make('select');
    const label = make('label', '', '편성');
    label.append(choices);
    choices.addEventListener('change', () => choose(rows.find(row => row.id === choices.value)));
    controls.append(category, dealers, label);
    host.before(controls);
    return current => {
      strategy.value = current.tag;
      const options = rows.filter(row => row.tag === current.tag);
      const possible = new Set(options.map(row => row.lead.id));
      for (const [id, button] of leads) {
        button.hidden = !possible.has(id);
        button.setAttribute('aria-pressed', String(id === current.lead.id));
      }
      dealers.hidden = possible.size < 2;
      const same = options.filter(row => row.lead.id === current.lead.id);
      // A direct substitute already has a control next to that member.
      if (current.button) {
        for (const row of rows) {
          const diff = window.ArchivePartyCollection.seatDiff(current.ids,row.ids);
          const related = row.family === current.family;
          row.button.hidden = row === current || related && diff.left.length === 1 || !same.includes(row);
          if (row.button.hidden) continue;
          const changed = row.members.filter(item => diff.joined.includes(item.id));
          const faces = make('span','registered-companions');
          for (const item of changed) faces.append(thumbnail(item.src,item.preview));
          const title = related && changed.length ? changed.map(item => item.name).join(' · ') : row.title;
          row.button.replaceChildren(faces,make('span','',title));
          row.button.setAttribute('aria-label',(related ? '함께 교체 · ' : '다른 운용 · ') + title);
        }
        host.hidden = rows.every(row => row.button.hidden);
        label.hidden = true;
      } else {
        choices.replaceChildren(...same.map(row => new Option(row.label, row.id)));
        choices.value = current.id;
        label.hidden = same.length < 2;
      }
      controls.hidden = category.hidden && dealers.hidden && label.hidden;
    };
  }

  const rail = document.querySelector('[data-guide-rows]');
  if (rail) {
    const people = JSON.parse(document.querySelector('[data-guide-people]').textContent);
    const person = id => ({ id, ...people[id], src:prefix + people[id].face });
    const rows = [];
    for (const link of rail.querySelectorAll('[data-guide-party]')) {
      const data = JSON.parse(link.dataset.guideParty);
      const original = link.getAttribute('href');
      const title = link.querySelector('strong').textContent;
      const position = link.querySelector('strong + span').textContent;
      for (const members of [data.members, ...data.variants]) {
        const target = new URL(original, document.baseURI);
        const changes = members.flatMap((id,i) => id === data.members[i] ? [] :
          [people[data.members[i]].name + ' → ' + people[id].name]);
        if (changes.length) target.searchParams.set('lineup', members.join(','));
        rows.push({
          id:members.join('-'), members, lead:person(data.lead), tag:data.tag, title,
          label: data.labels?.[members.join(',')] || [position, ...changes].join(' · '), href:target.href, data,
        });
      }
    }
    const select = teamSelector(rail, rows, row => show(row, true));
    function show(row, update) {
      if (!row) return;
      const { data, members } = row;
      const card = make('article','guide-party-card');
      card.dataset.guideCard = row.id;
      const seats = make('ol', 'registered-team-members');
      seats.style.setProperty('--registered-team-size', members.length);
      const link = make('a','guide-party-go text-link','공략 보기 →');
      link.href = row.href;
      link.dataset.partyOpen = '';
      card.append(make('strong','',row.title), seats, link);
      const peer = rows.find(other => other.data.id !== data.id && members.every(id => other.members.includes(id)));
      if (peer) {
        const other = make('button', 'text-link', '같은 멤버, 다른 운용 · ' + peer.title);
        other.type = 'button';
        other.dataset.guidePeer = '';
        other.addEventListener('click', () => {
          show(peer, true);
          rail.querySelector('[data-guide-peer]')?.focus({ preventScroll:true });
        });
        card.append(other);
      }
      rail.replaceChildren(card);
      for (const [index,id] of members.entries()) {
        const member = person(id);
        const slot = make('li');
        seats.append(slot);
        const fixed = id === data.pinned;
        const face = make(!fixed && member.guide ? 'a' : 'span');
        const frame = make('span','formation-portrait');
        frame.append(thumbnail(member.src));
        face.append(frame, make('strong', '', member.name));
        if (fixed) {
          slot.dataset.formationCurrent = '';
          face.append(make('small', '', '현재 캐릭터'));
        } else if (member.guide) {
          face.href = prefix + 'guides/' + member.guide + '/index.html?formation=' + row.id + '#parties';
          face.className = 'text-link';
          face.dataset.partyMember = data.id + ':' + data.pinned + ':' + member.id;
        }
        slot.append(face, make('p','',data.roles?.[index]?.[id] || member.role));
        if (fixed) continue;
        const options = rows.filter(other => other.data.id === data.id && other.members[index] !== id &&
          members.every((key,i) => i === index || other.members[i] === key));
        swaps(slot, member.name, options.map(other => ({
          ...person(other.members[index]), note:data.roles?.[index]?.[other.members[index]], row:other,
        })), item => {
          show(item.row, true);
          rail.querySelectorAll('li')[index]?.querySelector('button,a')?.focus({preventScroll:true});
        }, prefix + member.icon);
      }
      materials(card, members.map(person));
      select(row);
      if (update) {
        const url = new URL(location.href);
        url.searchParams.set('formation',row.id);
        try { history.replaceState(history.state,'',url); } catch { /* Local files. */ }
      }
    }
    function readTeam() {
      const key = new URLSearchParams(location.search).get('formation');
      show(rows.find(row => row.id === key) || rows[0], false);
    }
    readTeam();
    window.addEventListener('popstate',readTeam);
  }

  const teams = [...document.querySelectorAll('[data-registered-team]')].map(card => ({
    card, members: [...card.querySelectorAll('[data-registered-member]')].map(slot => ({
      slot, id: slot.dataset.registeredMember, src: slot.querySelector('img').src,
      preview: slot.querySelector('img').srcset,
      name: slot.querySelector('strong').textContent,
      role: slot.querySelector('p').textContent,
    })),
  }));
  const registered = document.querySelector('[data-choice-param="formation"] .registered-team-choices');
  if (registered && teams.length > 1) {
    const rows = teams.map(({ card, members }) => ({
      id:card.dataset.registeredTeam, tag:card.dataset.teamStrategy, lead:members[0],
      ids:members.map(member => member.id), family:card.dataset.seatFamily, members,
      title:card.querySelector('h3').textContent,
      button:registered.querySelector('[aria-controls="' + card.id + '"]'),
    }));
    const sync = teamSelector(registered, rows, row => row.button.click());
    const refresh = () => sync(rows.find(row => row.button.getAttribute('aria-pressed') === 'true') || rows[0]);
    registered.addEventListener('click', () => {
      const restore = registered.contains(document.activeElement);
      refresh();
      if (restore) {
        const title = teams.find(t => !t.card.hidden)?.card.querySelector('h3');
        if (title) { title.tabIndex = -1; title.focus({ preventScroll:true }); }
      }
    });
    window.addEventListener('popstate', refresh);
    refresh();
  }
  for (const { card, members } of teams) {
    materials(card, members);
    for (const [index,member] of members.entries()) {
      if (member.slot.hasAttribute('data-formation-current')) continue;
      const alternatives = [];
      for (const other of teams) {
        if (other.card === card || other.members.length !== members.length ||
            other.card.dataset.formationScope !== card.dataset.formationScope ||
            other.card.dataset.seatFamily !== card.dataset.seatFamily) continue;
        const { left, joined, moved } = window.ArchivePartyCollection.seatDiff(members.map(m => m.id), other.members.map(m => m.id));
        if (left.length === 1 && left[0] === member.id) {
          const extra = other.members.find(m => m.id === joined[0]);
          const positions = moved.map(m => members[m.from-1].name + ' ' + m.from + '→' + m.to);
          alternatives.push({ ...extra, note:[extra.role,...positions].join(' · '), card:other.card });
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
