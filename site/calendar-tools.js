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
  function partsFor(item) {
    const start = stamp(item.start);
    const end = item.end && !item.endUnknown ? stamp(item.end) : null;
    const parts = [];
    const estimated = Boolean(item.startEstimated || item.endEstimated);
    const startDay = item.start.length === 10;
    const endDay = Boolean(end && (item.end.length === 10 || item.endPrecision));
    const period = !item.instant && end && end > start;
    if (period && startDay === endDay) {
      parts.push({ id:'period', start, end, allDay:startDay, estimated, label:'' });
    } else {
      // A day-only boundary cannot be converted to a midnight alarm. Preserve
      // the published precision separately at each end of a mixed interval.
      parts.push({ id:'start', start, allDay:startDay, estimated, label:item.instant ? '' : '시작' });
      if (period) parts.push({ id:'end', start:endDay ? end - 1 : end, allDay:endDay, estimated, label:'종료' });
    }
    for (const [id,label] of [['purchaseEnd','구매 마감'],['webPurchaseEnd','웹 구매 마감'],['redemptionEnd','보상 수령 마감']]) {
      if (!item[id]) continue;
      const allDay = item[id].length === 10;
      parts.push({ id, label, allDay, estimated, start:stamp(item[id]) - (allDay ? 1 : 0) });
    }
    return parts;
  }
  function file(events, games, now, allowEstimated = false) {
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fluffy Archive//Schedules//KO','CALSCALE:GREGORIAN'];
    const keys = new Set();
    for (const item of events) {
      const game = games.find(entry => entry.id === item.game);
      if (!game || !/^[A-Za-z0-9._-]+$/.test(item.id)) continue;
      for (const part of partsFor(item)) {
        const key = [item.game,item.id,part.id].join('.') + '@pasame.github.io';
        if (keys.has(key) || !Number.isFinite(part.start) || (part.estimated && !allowEstimated)) continue;
        keys.add(key);
        const title = [part.estimated && '(예상)', game.compact || game.name, item.title, part.label].filter(Boolean).join(' · ');
        lines.push('BEGIN:VEVENT','UID:'+key,'DTSTAMP:'+instant(now),'SUMMARY:'+escape(title),'TRANSP:TRANSPARENT');
        if (part.allDay) {
          lines.push('DTSTART;VALUE=DATE:'+date(part.start), 'DTEND;VALUE=DATE:'+date(part.end || part.start + day));
        } else {
          lines.push('DTSTART:'+instant(part.start));
          if (part.end) lines.push('DTEND:'+instant(part.end));
        }
        if (part.estimated) lines.push('STATUS:TENTATIVE');
        lines.push('END:VEVENT');
      }
    }
    return keys.size ? [...lines,'END:VCALENDAR',''].map(fold).join('\r\n') : '';
  }

  // Only the opt-in rewards already reviewed for the gacha calculator are
  // eligible. This is a checklist total, not a projection of daily income.
  function rewardsThisWeek(events, selected, now, checked) {
    const result = new Map();
    const seen = new Set();
    for (const event of events) {
      if (!selected.has(event.game) || !event.drawPreview || !event.end ||
          !['event','login','claim','endgame'].includes(event.type) ||
          event.startEstimated || event.endEstimated || event.endUnknown || event.endPrecision ||
          stamp(event.start) > now || stamp(event.end) <= now || checked(event.id, 'claim')) continue;
      for (const item of event.rewards || []) {
        const key = [event.game, event.id, item.name].join('/');
        if (!item.drawPreview || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || seen.has(key)) continue;
        seen.add(key);
        if (!result.has(event.game)) result.set(event.game, new Map());
        const groups = result.get(event.game);
        if (!groups.has(item.name)) groups.set(item.name, { count:0, image:item.image, events:[] });
        const group = groups.get(item.name);
        group.count += item.quantity;
        group.events.push(event.id);
      }
    }
    return result;
  }
  function mount(section, data, { period, checked, types }) {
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
    const strip = make('div','','calendar-strip');
    const tail = btn('›','일정 유형 더 보기',() => {
      const right = categories.scrollLeft + categories.clientWidth + 1 < categories.scrollWidth;
      categories.scrollBy({ left: (right ? 1 : -1) * Math.max(140, categories.clientWidth - 60) });
    });
    categories.before(strip);
    strip.append(categories,tail);
    const nav = make('div','','calendar-nav');
    const jump = n => {
      track.scrollLeft = n ? track.scrollLeft + n * $('[data-calendar-axis]').scrollWidth * 7 / 43 : 0;
    };
    const prev = btn('‹','이전 주',() => jump(-1));
    const next = btn('›','다음 주',() => jump(1));
    nav.append(prev,btn('오늘','오늘로 이동',() => jump(0)),next);
    function measure() {
      const over = categories.scrollWidth > categories.clientWidth + 1;
      tail.hidden = !over;
      if (over) {
        const bounds = categories.getBoundingClientRect();
        const more = [...categories.children].filter(el => {
          const rect = el.getBoundingClientRect();
          return (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) && el.getAttribute('aria-pressed') === 'true';
        }).length;
        const right = categories.scrollLeft + categories.clientWidth + 1 < categories.scrollWidth;
        tail.textContent = (more ? '+' + more + ' ' : '') + (right ? '›' : '‹');
        tail.setAttribute('aria-label', (right ? '뒤' : '앞')+' 항목 보기 · 화면 밖 선택 '+more+'개');
      }
      nav.hidden = track.scrollWidth <= track.clientWidth + 1;
      prev.disabled = track.scrollLeft < 1;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    }
    categories.addEventListener('scroll', measure, {passive:true});
    categories.addEventListener('focusin', e => {
      const bounds = categories.getBoundingClientRect();
      const rect = e.target.getBoundingClientRect();
      categories.scrollLeft += Math.min(0, rect.left - bounds.left - 3) + Math.max(0, rect.right - bounds.right + 3);
    });
    track.addEventListener('scroll', measure, {passive:true});
    if (global.ResizeObserver) {
      const observer = new ResizeObserver(measure);
      for (const box of [section, categories, track]) observer.observe(box);
    }

    const weekly = make('details','','calendar-weekly');
    const weeklyList = make('div');
    weekly.append(make('summary','이번 주 진행 중 · 미수령 보상'),weeklyList);
    $('[data-weekly-tools]').append(weekly);
    let prior = '';
    function renderWeekly(selected, now) {
      const groups = rewardsThisWeek(data.events, selected, now, checked);
      const signature = JSON.stringify([...groups].map(([id,rewards])=>[id,[...rewards]]));
      if (signature === prior) return;
      prior = signature;
      weeklyList.replaceChildren();
      for (const game of data.games) {
        const rewards = groups.get(game.id);
        if (!rewards) continue;
        const link = make('a');
        const head = make('strong', game.compact || game.name);
        link.append(head);
        const ids = new Set();
        for (const [name, group] of rewards) {
          const span = make('span');
          if (group.image) {
            const img = make('img');
            img.src = group.image;
            img.alt = '';
            span.append(img);
          }
          span.append(name + ' × ' + group.count.toLocaleString('ko-KR'));
          link.append(span);
          for (const id of group.events) ids.add(id);
        }
        link.href = 'tools/gacha/index.html?' + new URLSearchParams({game:game.id,events:[...ids].join(',')}) + '#draw-rewards';
        link.append(make('b','→'));
        weeklyList.append(link);
      }
      weeklyList.append(make('small',groups.size ? '수령 체크 전인 일정의 전체 보상 · 출석은 전부 참여 기준' : '선택한 게임에 미수령 뽑기 보상이 없습니다.'));
    }

    const exporter = make('details','','calendar-export');
    const panel = make('div');
    const list = make('div', '', 'calendar-export-list');
    const estimate = make('input');
    estimate.type = 'checkbox';
    const notice = make('label');
    notice.append(estimate,'예상 일정 포함');
    const save = btn('선택하세요','선택 일정 달력 파일로 받기', () => {
      const ics = file(chosen(),data.games,Date.now(),estimate.checked);
      if (!ics) return;
      const src = URL.createObjectURL(new Blob([ics],{ type:'text/calendar;charset=utf-8' }));
      const link = make('a');
      link.href = src;
      link.download = 'fluffy-'+date(Date.now())+'.ics';
      panel.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(src), 30000);
    });
    const ticks = new Set();
    let events = [], oldIds;
    const available = event => estimate.checked || !(event.startEstimated || event.endEstimated);
    const chosen = () => events.filter(event => available(event) && ticks.has(event.id));
    function updateCount() {
      const n = chosen().length;
      save.disabled = !n;
      save.textContent = n ? n+'건 받기 · .ics' : '일정 선택';
    }
    function renderList() {
      const next = JSON.stringify([estimate.checked,events.map(event => event.id)]);
      if (next === oldIds) return;
      oldIds = next;
      notice.hidden = !events.some(event => event.startEstimated || event.endEstimated);
      list.replaceChildren();
      for (const event of events.filter(available).sort((a,b) => stamp(a.end||a.start)-stamp(b.end||b.start))) {
        const label = make('label');
        const check = make('input');
        check.type = 'checkbox';
        check.checked = ticks.has(event.id);
        check.addEventListener('change', () => {
          if (check.checked) ticks.add(event.id);
          else ticks.delete(event.id);
          updateCount();
        });
        const game = data.games.find(g => g.id === event.game);
        const text = make('span',(event.startEstimated || event.endEstimated ? '(예상) ' : '')+ event.title);
        text.append(make('small',[game.compact || game.name,types[event.type],period(event)].join(' · ')));
        label.append(check,text);
        list.append(label);
      }
      if (!list.childElementCount) list.append(make('p','표시 중인 확정 일정이 없습니다.'));
      updateCount();
    }
    estimate.addEventListener('change', () => {
      if (!estimate.checked) for (const event of events) if (!available(event)) ticks.delete(event.id);
      renderList();
    });
    exporter.addEventListener('toggle', () => { if (exporter.open) renderList(); });
    const tools = make('div','','calendar-export-actions');
    tools.append(notice,save);
    panel.append(tools,list);
    exporter.append(make('summary','달력에 추가'),panel);
    $('[data-calendar-actions]').append(nav,exporter);
    return { update(nextEvents,selected,window) {
      events = nextEvents;
      for (const id of ticks) if (!events.some(event => event.id === id)) ticks.delete(id);
      if (exporter.open) renderList();
      renderWeekly(selected,window.now);
      requestAnimationFrame(measure);
    }};
  }
  const tools = { file, partsFor, rewardsThisWeek, mount };
  if (typeof module !== 'undefined') module.exports = tools;
  else global.ArchiveCalendarTools = tools;
})(globalThis);
