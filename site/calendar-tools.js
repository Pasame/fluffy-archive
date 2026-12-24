((global) => {
  'use strict';
  const hour = 3600000;
  const day = 24 * hour;
  const stamp = v => Date.parse(v.length === 10 ? v + 'T00:00:00+09:00' : v);
  const date = time => new Date(time + 9 * hour).toISOString().slice(0, 10).replaceAll('-', '');
  const instant = time => new Date(time).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/,'');
  const escape = text => String(text).replace(/\\/g,'\\\\').replace(/[;,]/g,'\\$&').replace(/\r\n|\r|\n/g,'\\n');
  // RFC 5545 folds at 75 octets including the leading continuation space.
  function fold(line) {
    let out = '', length = 0;
    for (const c of line) {
      const n = c.codePointAt(0);
      const bytes = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
      if (length + bytes > 75) { out += '\r\n '; length = 1; }
      out += c;
      length += bytes;
    }
    return out;
  }
  const cutoffs = [['purchaseEnd','구매 마감'],['webPurchaseEnd','웹 구매 마감'],['redemptionEnd','보상 수령 마감']];
  const estimated = item => Boolean(item.startEstimated || item.endEstimated);
  function partsFor(item, now = -Infinity) {
    if (item.cancelled) return [];
    const start = stamp(item.start);
    const end = item.end && !item.endUnknown ? stamp(item.end) : null;
    const parts = [];
    const startDay = item.start.length === 10;
    const endDay = Boolean(end && (item.end.length === 10 || item.endPrecision));
    const period = !item.instant && end && end > start;
    const past = period ? end <= now : startDay ? start + day <= now : start < now;
    const precision = item.endPrecision && item.endDisplay ? item.endDisplay : '';
    if (!past) {
      if (period && startDay === endDay) {
        parts.push({ id:'period', start, end, allDay:startDay, label:precision });
      } else {
        // Mixed precision is represented by separate milestones. A server
        // date is never treated as a KST clock time or alarm.
        parts.push({ id:'start', start, allDay:startDay, label:item.instant ? '' : '시작' });
        if (period) parts.push({ id:'end', start:endDay ? end - 1 : end, allDay:endDay, label:precision || '종료' });
      }
      if (item.endPrecision === 'rotation' && end) {
        parts.push({ id:'rotation', start:end, allDay:true, label:'교체' });
      }
    }
    for (const [id,label] of cutoffs) {
      if (!item[id] || stamp(item[id]) <= now) continue;
      const allDay = item[id].length === 10;
      parts.push({ id, label, allDay, start:stamp(item[id]) - (allDay ? 1 : 0) });
    }
    return parts.filter(part => !item.cancelledParts?.includes(part.id))
      .map(part => ({ ...part, estimated:estimated(item) }));
  }

  const prefix = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fluffy Archive//Schedules//KO','CALSCALE:GREGORIAN'];
  const uid = (event, id) => [event.game,event.id,id].join('.') + '@pasame.github.io';
  function records(events, games, now, allowEstimated) {
    const entries = new Map();
    for (const item of events) {
      const game = games.find(entry => entry.id === item.game);
      if (!game || !/^[A-Za-z0-9._-]+$/.test(item.id)) continue;
      for (const part of partsFor(item, now)) {
        const key = uid(item, part.id);
        if (entries.has(key) || !Number.isFinite(part.start) || (part.estimated && !allowEstimated)) continue;
        const title = [part.estimated && '(예상)', game.compact || game.name, item.title, part.label].filter(Boolean).join(' · ');
        const lines = ['SUMMARY:'+escape(title),'TRANSP:TRANSPARENT'];
        if (part.allDay) {
          lines.push('DTSTART;VALUE=DATE:'+date(part.start), 'DTEND;VALUE=DATE:'+date(part.end || part.start + day));
        } else {
          lines.push('DTSTART:'+instant(part.start));
          if (part.end) lines.push('DTEND:'+instant(part.end));
        }
        if (part.estimated) lines.push('STATUS:TENTATIVE');
        entries.set(key, { lines, sequence:0 });
      }
    }
    return entries;
  }

  function serialize(entries, now) {
    if (!entries.size) return '';
    const lines = [...prefix];
    for (const [id, entry] of entries) {
      lines.push('BEGIN:VEVENT','UID:'+id,'DTSTAMP:'+instant(now),'SEQUENCE:'+entry.sequence,
        ...entry.lines,'END:VEVENT');
    }
    return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n');
  }
  function file(events, games, now, allowEstimated = false) {
    return serialize(records(events,games,now,allowEstimated), now);
  }

  // Only recognize the archive's own calendar and event IDs. Never copy
  // arbitrary user-supplied fields into a new file, even for cancellations.
  function previousCalendar(text) {
    if (typeof text !== 'string' || text.length > 2_000_000) return null;
    const rows = text.replace(/^\uFEFF/,'').replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
    if (rows[0] !== prefix[0] || !rows.includes(prefix[2]) || !rows.includes('END:VCALENDAR')) return null;
    const entries = new Map();
    let block;
    for (const row of rows) {
      if (row === 'BEGIN:VEVENT') block = { sequence:0, fields:[] };
      if (!block) continue;
      if (/^UID:[a-z]+[.][a-zA-Z0-9._-]+[.](?:period|start|end|rotation|purchaseEnd|webPurchaseEnd|redemptionEnd)@pasame\.github\.io$/.test(row)) block.id = row.slice(4);
      if (/^SEQUENCE:\d{1,9}$/.test(row)) block.sequence = Number(row.slice(9));
      if (/^DT(?:START|END)(?::\d{8}T\d{6}Z|;VALUE=DATE:\d{8})$/.test(row) || /^STATUS:(?:CANCELLED|TENTATIVE)$/.test(row)) block.fields.push(row);
      if (row === 'END:VEVENT') {
        if (block.id && block.fields.some(field => field.startsWith('DTSTART')) &&
            (!entries.has(block.id) || entries.get(block.id).sequence < block.sequence)) entries.set(block.id, block);
        block = null;
      }
    }
    return entries.size ? entries : null;
  }

  function changesFile(previous, events, games, now, allowEstimated = false) {
    const old = previousCalendar(previous);
    if (!old) return null;
    const current = records(events,games,-Infinity,allowEstimated);
    const updates = new Map(), seen = new Set();
    let cancelled = 0;
    const isTime = row => /^(DTSTART|DTEND|STATUS)/.test(row);
    const partIds = ['period','start','end','rotation',...cutoffs.map(([id]) => id)];
    for (const item of events) {
      const game = games.find(entry => entry.id === item.game);
      if (!game) continue;
      const previousParts = partIds.filter(id => old.has(uid(item,id)));
      if (!previousParts.length) continue;
      const changedPrecision = previousParts.includes('period') &&
        current.has(uid(item,'start')) && current.has(uid(item,'end')) ||
        (previousParts.includes('end') || previousParts.includes('start')) && current.has(uid(item,'period'));
      for (const part of partIds) {
        const key = uid(item,part);
        const before = old.get(key);
        const after = current.get(key);
        // A previously open-ended event can acquire an official cutoff later.
        const newBoundary = part === 'end' && previousParts.includes('start') ||
          part === 'rotation' && previousParts.some(id => id === 'end' || id === 'period');
        if (!before && !(after && (newBoundary || changedPrecision && ['period','start','end'].includes(part)))) continue;
        if (before) seen.add(key);
        if (after) {
          if (before && before.fields.join('\n') === after.lines.filter(isTime).join('\n')) continue;
          updates.set(key, { ...after, sequence:before ? before.sequence + 1 : 0 });
        } else if (before && !before.fields.includes('STATUS:CANCELLED') &&
            (item.cancelled || item.cancelledParts?.includes(part) ||
              (changedPrecision && ['period','start','end'].includes(part)))) {
          const title = (game.compact || game.name) + ' · ' + item.title;
          updates.set(key, {sequence:before.sequence + 1, lines:['SUMMARY:'+escape(title),
            ...before.fields.filter(text => text.startsWith('DT')), 'STATUS:CANCELLED']});
          cancelled++;
        }
      }
    }
    return { file:serialize(updates,now), changed:updates.size - cancelled, cancelled, absent:old.size - seen.size };
  }

  function groupByGame(rows) {
    const result = new Map();
    for (const row of rows) {
      if (!result.has(row.game)) result.set(row.game, new Map());
      const grouped = result.get(row.game);
      if (!grouped.has(row.name)) grouped.set(row.name, { count:0, image:row.image, events:[] });
      const group = grouped.get(row.name);
      group.count += row.quantity;
      group.events.push(row.id);
    }
    return result;
  }

  const short = time => {
    const day = new Date(time + 9 * hour);
    return (day.getUTCMonth() + 1) + '/' + day.getUTCDate();
  };
  function remainingDeadline(event, now) {
    const first = partsFor(event,now).sort((a,b) => a.start - b.start)[0];
    if (!first || !cutoffs.some(([id]) => id === first.id)) return;
    const end = event[first.id];
    const time = end.length === 10 ? '' : ' ' + new Date(first.start + 9 * hour).toISOString().slice(11,16) + ' 전';
    return { ...event, end, endUnknown:false, instant:false, tailLabel:first.label + ' ' + short(first.start) + time };
  }

  function mount(section, data, { period, types, matchesFilters, rewardSummary, weekEnd, compareRows, filteredLink }) {
    const $ = s => section.querySelector(s);
    const make = (tag, label = '', cls = '') => {
      const node = document.createElement(tag);
      if (label) node.textContent = label;
      if (cls) node.className = cls;
      return node;
    };
    const btn = (label, title, action) => {
      const button = make('button',label);
      button.type = 'button';
      button.setAttribute('aria-label',title);
      button.addEventListener('click',action);
      return button;
    };
    const categories = $('.calendar-categories');
    const track = $('.calendar-scroll');
    const heading = $('.game-calendar .section-heading');
    const title = $('#calendar-title');
    const skip = btn(title.textContent,'지금부터 6주 · 일정표로 이동',() => {
      track.focus({ preventScroll: true });
      track.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    skip.dataset.calendarJump = '';
    title.replaceChildren(skip);

    const compact = global.matchMedia('(max-width: 1023px)');
    const toolbar = $('.calendar-toolbar');
    let expanded = Boolean(filteredLink);
    const top = make('div','','calendar-top');
    const options = make('div','','calendar-options');
    const toggle = btn('','일정 필터',() => {
      expanded = !expanded;
      showControls();
    });
    options.id = 'calendar-options';
    toggle.className = 'calendar-filters-toggle';
    toggle.setAttribute('aria-controls',options.id);
    const icons = make('span','','calendar-selected-games');
    const summary = make('span');
    toggle.append(icons,summary);
    function showControls() {
      const open = expanded || !compact.matches;
      const focus = document.activeElement;
      if (compact.matches && options.lastElementChild !== toolbar) options.append(toolbar);
      if (!compact.matches && options.firstElementChild !== toolbar) options.prepend(toolbar);
      options.hidden = !open;
      toggle.hidden = !compact.matches;
      toggle.setAttribute('aria-expanded',String(open));
      if (!open && options.contains(focus)) toggle.focus({ preventScroll:true });
      else if (toggle.hidden && focus === toggle) skip.focus({ preventScroll:true });
      else if (toolbar.contains(focus) && document.activeElement !== focus) focus.focus({ preventScroll:true });
      if (open) {
        measure();
        if (filters?.selectedTypes.size === 1) reveal(categories.querySelector('[aria-pressed="true"]'));
      }
    }
    function summarize(games, selectedTypes) {
      const active = data.games.filter(g => games.has(g.id));
      icons.replaceChildren(...active.map(game => {
        const icon = make('img');
        icon.src = game.image;
        icon.alt = '';
        return icon;
      }));
      if (!active.length) icons.textContent = '게임 미선택';
      summary.textContent = '분류 ' + selectedTypes.size + '개';
      toggle.setAttribute('aria-label','일정 필터 · ' + (active.map(g => g.name).join(', ') || '게임 미선택') +
        ' · ' + summary.textContent + ' ' + [...selectedTypes].map(type => types[type]).join(', '));
    }
    compact.addEventListener('change', showControls);
    const strip = make('div','','calendar-strip');
    let backwards = false;
    function hiddenTypes() {
      const bounds = categories.getBoundingClientRect();
      const all = [...categories.children];
      const before = all.filter(el => el.getBoundingClientRect().left < bounds.left - 1);
      const after = all.filter(el => el.getBoundingClientRect().right > bounds.right + 1);
      if (!before.length) backwards = false;
      else if (!after.length) backwards = true;
      const outside = backwards ? before : after;
      const selected = outside.filter(el => el.getAttribute('aria-pressed') === 'true');
      // Show the selected categories first. On the way back, visit the
      // intermediate pages too, including any skipped, unselected filters.
      const next = backwards ? outside.slice(-2) : (selected.length ? selected : outside).slice(0,2);
      if (next.length > 1 && next[1].offsetLeft + next[1].offsetWidth - next[0].offsetLeft > bounds.width + 1) {
        next.pop();
      }
      return { bounds, next, outside };
    }
    const tail = btn('›','일정 유형 더 보기',() => {
      const { bounds, next } = hiddenTypes();
      if (!next.length) return;
      categories.scrollLeft += backwards ? next.at(-1).getBoundingClientRect().right - bounds.right
        : next[0].getBoundingClientRect().left - bounds.left;
    });
    strip.append(categories,tail);
    heading.before(top);
    top.append(heading,toggle,options);
    options.append($('.calendar-controls'),strip,toolbar);
    const nav = make('div','','calendar-nav');
    const jump = n => {
      track.scrollLeft = n ? track.scrollLeft + n * $('[data-calendar-axis]').scrollWidth * 7 / 43 : 0;
    };
    const prev = btn('‹','이전 주',() => jump(-1));
    const next = btn('›','다음 주',() => jump(1));
    const range = make('span','','calendar-visible-range');
    nav.append(prev,btn('오늘','오늘로 이동',() => jump(0)),next,range);
    function measureFilters() {
      const over = !options.hidden && categories.scrollWidth > strip.clientWidth + 1;
      tail.hidden = !over;
      if (over) {
        const { next, outside } = hiddenTypes();
        const selected = el => el.getAttribute('aria-pressed') === 'true';
        const allSelected = next.every(selected);
        const labels = next.map(el => (!allSelected && selected(el) ? '✓' : '') + el.textContent).join('·');
        tail.textContent = (backwards ? '‹ ' : '') + (allSelected ? '✓ ' : '') + labels + (backwards ? '' : ' ›');
        tail.title = outside.map(el => el.title + (selected(el) ? ' 선택' : ' 미선택')).join(', ');
        tail.setAttribute('aria-label', (backwards ? '앞' : '뒤') + ' 항목 보기 · ' + tail.title);
      }
    }
    function measureTrack() {
      const width = track.clientWidth;
      const pan = track.scrollLeft;
      track.style.setProperty('--chart-view',width+'px');
      track.style.setProperty('--chart-pan',pan+'px');
      nav.hidden = track.dataset.mode === 'list' || track.scrollWidth <= width + 1;
      track.toggleAttribute('data-pan', !nav.hidden);
      if (!nav.hidden && filters) {
        const axis = $('[data-calendar-axis]');
        const scale = (filters.window.end - filters.window.start) / Math.max(1,axis.clientWidth);
        const offset = track.getBoundingClientRect().left - axis.getBoundingClientRect().left;
        range.textContent = short(filters.window.start + Math.max(0,offset) * scale) + '–' +
          short(Math.min(filters.window.end - 1, filters.window.start + (offset + width) * scale));
      }
      prev.disabled = track.scrollLeft < 1;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    }
    function measure() {
      measureFilters();
      measureTrack();
    }
    categories.addEventListener('scroll', measureFilters, {passive:true});
    function reveal(button) {
      if (!button) return;
      const bounds = categories.getBoundingClientRect();
      const rect = button.getBoundingClientRect();
      categories.scrollLeft += Math.min(0, rect.left - bounds.left) + Math.max(0, rect.right - bounds.right);
    }
    categories.addEventListener('focusin', e => reveal(e.target));
    track.addEventListener('scroll', measureTrack, {passive:true});
    if (global.ResizeObserver) {
      const observer = new ResizeObserver(measure);
      for (const box of [section, categories, track]) observer.observe(box);
    }

    const weekly = make('details','','calendar-weekly');
    const weeklyList = make('div');
    const scope = make('div','','calendar-view-controls');
    const weeklyTitle = make('summary','이번 주 마감 보상');
    const scopeRange = make('small');
    scope.setAttribute('role','group');
    scope.setAttribute('aria-label','보상 기간');
    weekly.append(weeklyTitle,scope,scopeRange,weeklyList);
    $('[data-weekly-tools]').append(weekly);
    let rewardScope = 'week', filters, prior;
    const scopes = [['week','이번 주 마감'],['active','진행 중 전체']].map(([name,label]) => {
      const button = btn(label,label,() => {
        rewardScope = name;
        renderWeekly();
      });
      button.dataset.rewardScope = name;
      scope.append(button);
      return button;
    });
    function renderWeekly() {
      const {selected,window,selectedTypes} = filters;
      const until = rewardScope === 'week' ? weekEnd(window.now) : Infinity;
      const report = rewardSummary(data.events, {games:selected, types:selectedTypes, now:window.now, until});
      const signature = JSON.stringify([rewardScope,window.today,report]);
      if (signature === prior) return;
      prior = signature;
      weeklyTitle.textContent = rewardScope === 'week' ? '이번 주 마감 보상' : '진행 중 전체 보상';
      scopes.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.rewardScope === rewardScope)));
      scopeRange.textContent = (Number.isFinite(until) ? short(until - 7 * day) + '–' + short(until - 1) + ' · ' : '') +
        '선택한 일정의 기간 한정 재화 · 전체 참여 기준';
      weeklyList.replaceChildren();
      const groups = groupByGame(report.limited);
      function quantities(parent, rewards) {
        for (const [name, group] of rewards) {
          const span = make('span');
          if (group.image) {
            const img = make('img');
            img.srcset = globalThis.ArchivePreview?.(group.image) || '';
            img.src = group.image;
            img.alt = '';
            span.append(img);
          }
          span.append(name + ' × ' + group.count.toLocaleString('ko-KR'));
          parent.append(span);
        }
      }
      for (const game of data.games) {
        const rewards = groups.get(game.id);
        if (!rewards) continue;
        const link = make('a');
        link.append(make('strong',game.compact || game.name));
        quantities(link,rewards);
        const ids = new Set([...rewards.values()].flatMap(group => group.events));
        link.href = 'tools/gacha/index.html?' + new URLSearchParams({game:game.id,events:[...ids].join(','),scope:'limited'}) + '#draw-rewards';
        link.append(make('b','→'));
        weeklyList.append(link);
      }
      if (!groups.size) weeklyList.append(make('p','합산할 기간 한정 재화가 없습니다.'));
      const kept = groupByGame(report.permanent);
      for (const game of data.games) if (kept.has(game.id)) {
        const line = make('div','','calendar-kept');
        line.append(make('strong',(game.compact || game.name) + ' · 상시'));
        quantities(line,kept.get(game.id));
        weeklyList.append(line);
      }
      for (const [label,items] of [['수량 미확인',report.unknown],['추첨·배율',report.extras]]) {
        if (!items.length) continue;
        const disclosure = make('details');
        disclosure.append(make('summary',label+' '+items.length+'건'));
        for (const item of items) disclosure.append(make('p',item.title+' · '+item.name));
        weeklyList.append(disclosure);
      }
    }

    const exporter = make('details','','calendar-export');
    const panel = make('div');
    const list = make('div', '', 'calendar-export-list');
    const estimate = make('input');
    estimate.type = 'checkbox';
    const notice = make('label');
    notice.append(estimate,'예상 일정 포함');
    function download(ics,suffix = '') {
      if (!ics) return;
      const src = URL.createObjectURL(new Blob([ics],{ type:'text/calendar;charset=utf-8' }));
      const link = make('a');
      link.href = src;
      link.download = 'fluffy-'+date(Date.now())+suffix+'.ics';
      panel.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(src), 30000);
    }
    const save = btn('선택하세요','선택 일정 달력 파일로 받기',() => {
      const now = Date.now();
      const ids = new Set(chosen().map(event => event.id));
      download(file(data.events.filter(event => ids.has(event.id)),data.games,now,estimate.checked));
    });
    const ticks = new Set();
    const count = make('span','','calendar-export-count');
    count.setAttribute('role','status');
    const clear = btn('선택 해제','담은 일정 전체 선택 해제', () => {
      ticks.clear();
      list.querySelectorAll('input').forEach(input => { input.checked=false; });
      updateCount();
    });
    let events = [], oldIds, remaining = [], oldFile, pending;
    const available = event => estimate.checked || !estimated(event);
    const chosen = () => remaining.filter(event => available(event) && ticks.has(event.id));
    function updateCount() {
      const selected = chosen();
      const visible = new Set(events.filter(available).map(item => item.id));
      const hidden = selected.filter(item => !visible.has(item.id)).length;
      count.textContent = '선택 ' + selected.length + '건' + (hidden ? ' 중 숨김 ' + hidden + '건' : '');
      save.disabled = !selected.length;
      clear.hidden = !ticks.size;
      save.textContent = selected.length ? selected.length + '건 받기 · .ics' : '일정 선택';
    }
    function renderList() {
      const next = JSON.stringify([estimate.checked,events.map(event => [event.id, event.tailLabel])]);
      if (next === oldIds) { updateCount(); return; }
      oldIds = next;
      notice.hidden = !events.some(estimated) && !estimate.checked;
      list.replaceChildren();
      for (const event of events.filter(available).sort(compareRows)) {
        const label = make('label');
        const check = make('input');
        check.type = 'checkbox';
        check.checked = ticks.has(event.id);
        check.dataset.exportEvent = event.id;
        check.addEventListener('change', () => {
          if (check.checked) ticks.add(event.id);
          else ticks.delete(event.id);
          updateCount();
        });
        const game = data.games.find(g => g.id === event.game);
        const text = make('span',(estimated(event) ? '(예상) ' : '')+ event.title);
        text.append(make('small',[game.compact || game.name,types[event.type],event.tailLabel || period(event)].join(' · ')));
        label.append(check,text);
        list.append(label);
      }
      if (!list.childElementCount) list.append(make('p','선택할 일정이 없습니다.'));
      updateCount();
    }
    // Compare only a local, previously exported file. No file contents or
    // selections are sent to a server or kept after leaving the page.
    const revise = make('details','','calendar-revise');
    const input = make('input');
    input.type = 'file';
    input.accept = '.ics,text/calendar';
    input.setAttribute('aria-label','이전 달력 파일 선택');
    const message = make('p');
    message.setAttribute('role','status');
    const patch = btn('변경분 받기','변경된 일정과 취소만 받기',() => download(pending?.file,'-changes'));
    patch.hidden = true;
    function compare() {
      pending = oldFile && changesFile(oldFile,data.events,data.games,Date.now(),estimate.checked);
      patch.hidden = !pending?.file;
      message.textContent = !pending ? '이 사이트에서 받은 달력 파일을 선택해 주세요.' :
        '변경 ' + pending.changed + '건 · 취소 ' + pending.cancelled + '건' +
        (pending.absent ? ' · 확인 불가 ' + pending.absent + '건' : '');
    }
    input.addEventListener('change',async () => {
      const candidate = input.files[0];
      patch.hidden = true;
      oldFile = undefined;
      try {
        const value = candidate && candidate.size <= 2_000_000 ? await candidate.text() : '';
        if (candidate !== input.files[0]) return;
        oldFile = value;
      } catch { /* The original file remains untouched. */ }
      compare();
    });
    revise.append(make('summary','기존 달력 변경분'),input,message,patch,
      make('small','앱에 따라 다시 가져올 때 중복되거나 취소가 반영되지 않을 수 있습니다.'));
    estimate.addEventListener('change', () => {
      if (!estimate.checked) for (const event of remaining) if (estimated(event)) ticks.delete(event.id);
      renderList();
      if (oldFile) compare();
    });
    exporter.addEventListener('toggle', () => { if (exporter.open) renderList(); });
    const tools = make('div','','calendar-export-actions');
    tools.append(notice,count,clear,save);
    panel.append(tools,list,revise);
    exporter.append(make('summary','달력에 추가'),panel);
    $('[data-calendar-actions]').append(nav,exporter);
    showControls();
    return { measure, update(nextEvents,selected,window,selectedTypes) {
      const revealType = !filters && selectedTypes.size === 1;
      filters = {selected,window,selectedTypes};
      summarize(selected,selectedTypes);
      // The participation window may be over while a separate code or
      // purchase deadline is still live. Export only the outstanding parts.
      const visible = new Set(nextEvents.map(item => item.id));
      const inRange = new Set();
      remaining = [];
      for (const event of data.events) {
        const parts = partsFor(event,window.now);
        if (!parts.length || !parts.some(part => part.start < window.end)) continue;
        const tail = remainingDeadline(event,window.now);
        const exportable = tail || event;
        remaining.push(exportable);
        if (visible.has(event.id) || tail && matchesFilters(event,selected,selectedTypes)) inRange.add(event.id);
      }
      events = remaining.filter(event => inRange.has(event.id));
      const valid = new Set(remaining.map(event => event.id));
      for (const id of ticks) if (!valid.has(id)) ticks.delete(id);
      if (exporter.open) renderList();
      renderWeekly();
      requestAnimationFrame(() => {
        measure();
        if (revealType) reveal(categories.querySelector('[aria-pressed="true"]'));
      });
    }};
  }
  const tools = { file, partsFor, remainingDeadline, changesFile, previousCalendar, groupByGame, mount };
  if (typeof module !== 'undefined') module.exports = tools;
  else global.ArchiveCalendarTools = tools;
})(globalThis);
