(() => {
  const script = document.currentScript;
  const base = new URL(script.dataset.archiveBase, document.baseURI);
  const game = script.dataset.catalogGame;
  const path = url => url.pathname.replace(/\/index\.html$/, '/');
  const address = url => path(url) + url.search + url.hash;
  const here = new URL(location.href);
  const returnSelector = '[data-catalog-return], [data-zzz-catalog-return], [data-party-return]';
  // A visitor can open a link before deferred scripts insert comparison controls.
  // Keep saved disclosure indices tied to the static document across both loads.
  const addedPanels = ['stat-compare', 'guide-loadouts', 'verified-catalysts', 'zzz-formation-transition', 'gear-extra', 'gear-parts', 'gear-peers'];
  const staticDisclosures = () => document.querySelectorAll('details:not(' + addedPanels.map(name => '.' + name).join(', ') + ')');
  const teamScopeSelector = '[data-party-preview], [data-zzz-team], [data-registered-team], [data-guide-card]';
  const scrollSelector = '[data-character-filter-row], .many-alternatives, .zzz-team-many-choices, [data-zzz-current-strip], .squad-members, [data-party-types], [data-equipment-options], .finder-grid';

  function route(url) {
    if (!url || url.protocol !== base.protocol || url.origin !== base.origin || !path(url).startsWith(base.pathname)) return '';
    const relative = path(url).slice(base.pathname.length);
    if (relative === '' && ['#calendar-title','#redeem-codes'].includes(url.hash)) return { game:'home', page:'home' };
    if (relative === 'tools/') return { game: 'tools', page: 'tools' };
    if (relative === 'search/') return { game: 'search', page: 'search' };
    if (relative === 'tools/materials/') return { game: 'all', page: 'materials' };
    if (relative === 'tools/gacha/') return { game: 'all', page: 'draws' };
    if (relative === 'tools/aha/' || relative === 'tools/hsr-teams/') return { game: 'hsr', page: 'calculator' };
    const finder = /^tools\/([a-z0-9]+)-parties\/$/.exec(relative);
    if (finder) return { game: finder[1], page: 'finder' };
    const equipment = /^tools\/([a-z0-9]+)-equipment\/$/.exec(relative);
    if (equipment) return { game: equipment[1], page: 'equipment' };
    const hub = /^games\/([a-z0-9-]+)\/$/.exec(relative);
    if (hub) return { game: hub[1], page: 'catalog' };
    const endgame = /^games\/([a-z0-9-]+)\/endgame\/$/.exec(relative);
    if (endgame) return { game: endgame[1], page: 'endgame' };
    if (relative === 'games/zzz/bosses/') return { game: 'zzz', page: 'boss-list' };
    if (/^games\/zzz\/bosses\/[a-z0-9-]+\/$/.test(relative)) return { game: 'zzz', page: 'boss' };
    if (relative === 'games/zzz/bangboo/') return { game: 'zzz', page: 'bangboo-list' };
    if (/^games\/zzz\/bangboo\/\d+\/$/.test(relative)) return { game: 'zzz', page: 'bangboo' };
    const profile = /^games\/([a-z0-9-]+)\/(?:agents|characters)\/[a-z0-9-]+\/$/.exec(relative);
    if (profile) return { game: profile[1], page: 'agent' };
    const guide = /^guides\/([a-z0-9]+)-[a-z0-9-]+\/$/.exec(relative);
    return guide && { game: guide[1], page: 'guide' };
  }
  const section = url => route(url)?.page || '';
  const current = section(here);
  if (!current) return;

  function parseURL(value) {
    try { return new URL(value); } catch { return null; }
  }

  function writeState(values) {
    try { history.replaceState({ ...history.state, ...values }, ''); }
    catch { /* Static files can restrict history APIs. */ }
  }

  const returnKey = game + 'Return';
  const fromKey = game + 'From';
  const transferKey = 'fluffy-archive:' + game + ':next-page';
  const navigationType = performance.getEntriesByType('navigation')[0]?.type;
  let savedOnLoad = navigationType === 'reload' ? null : history.state?.[returnKey];
  if (savedOnLoad && 'scrollRestoration' in history) history.scrollRestoration = 'manual';

  function previousDocument() {
    const navigation = window.navigation;
    if (!navigation?.currentEntry) return null;
    const entries = navigation.entries();
    for (let i = navigation.currentEntry.index - 1; i >= 0; i--) {
      const url = parseURL(entries[i]?.url);
      if (!url) return null;
      if (path(url) === path(here) && url.origin === here.origin) continue;
      return { url, key: entries[i].key };
    }
    return null;
  }

  // Only an unmodified internal click can hand off a source. New tabs and copied
  // profile URLs retain the static catalog link, even when a referrer is present.
  let source = history.state?.[fromKey];
  try {
    const transfer = JSON.parse(sessionStorage.getItem(transferKey) || 'null');
    sessionStorage.removeItem(transferKey);
    const previous = previousDocument();
    if (transfer?.to === address(here) && section(parseURL(transfer.href))
        && (!transfer.key || previous?.key === transfer.key)) {
      const { href, key, kind, atlasHref, hubLabel } = transfer;
      source = { href, key, kind, atlasHref, hubLabel };
      // A fresh party-list click should land below the lineup choices. At pageshow
      // the deferred selectors have replaced any static default team.
      if (!transfer.profile && (kind === 'finder' || kind === 'squad') && (current === 'agent' || current === 'guide')) {
        // The initial #section scroll may still be animating when images
        // finish loading. A queued frame can move the new heading offscreen.
        const style = document.documentElement.style;
        const previousScroll = style.scrollBehavior;
        if (here.hash) style.scrollBehavior = 'auto';
        window.addEventListener('pageshow', () => {
          if (here.hash) style.scrollBehavior = previousScroll;
          if (document.activeElement !== document.body && !document.activeElement?.matches(':target')) return;
          const team = [...document.querySelectorAll(teamScopeSelector)].find(visible);
          const title = team?.querySelector('h1, h2, h3, h4');
          if (!title) return;
          // On short screens the Star Rail lead and summary can push the
          // second row out of view. Keep the roster heading with the faces.
          const last = team.querySelector('.roster-slot:last-child [data-member-preview]:not([hidden]) strong');
          const fits = !last || last.getBoundingClientRect().bottom - title.getBoundingClientRect().top < innerHeight - 32;
          const heading = fits ? title : team.querySelector('.section-heading h2') || title;
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
          heading.scrollIntoView({ block: 'start', behavior: 'instant' });
        }, { once: true });
      }
    }
  } catch { /* Private and offline browsing can disable storage. */ }
  const from = parseURL(source?.href);
  const fromSection = section(from);
  if (fromSection) {
    const label = fromSection === 'tools' ? (source.kind === 'saved' ? '← 저장한 스탯' : '← 도구 모음')
      : fromSection === 'search' ? '← 검색 결과'
      : source.kind === 'member' || source.kind === 'team-bangboo' ? '← 편성으로 돌아가기'
      : source.kind === 'party' ? '← 캐릭터 육성'
      : fromSection === 'catalog' && from.searchParams.get('view') === 'party' ? '← 파티 목록'
      : fromSection === 'catalog' && from.searchParams.get('view') === 'guide' ? '← 입문 가이드'
      : fromSection === 'catalog' && (source.hubLabel || from.searchParams.get('view') === 'tool') ? '← ' + (source.hubLabel || '게임') + ' 도구'
      : fromSection === 'catalog' && (current === 'agent' || current === 'guide') ? '← 캐릭터 목록'
      : { agent: game === 'zzz' ? '← 에이전트 상세' : '← 캐릭터 상세', guide: '← 이전 가이드',
        endgame: '← 엔드 콘텐츠', 'boss-list': '← 보스 도감', boss: '← 보스 상세',
        'bangboo-list': '← 방부 도감', bangboo: '← 방부 상세', equipment: '← 장비 역검색으로', finder: '← 내 파티 찾기' }[fromSection];
    const setReturnLink = () => {
      const back = document.querySelector(returnSelector);
      if (!back) return;
      writeState({ [fromKey]: source });
      if (fromSection === 'search' && !back.hasAttribute('data-internal-return') &&
          (current === 'guide' || current === 'agent' || current === 'boss' || current === 'bangboo')) {
        const original = document.createElement('a');
        original.className = 'back-link alternate-back';
        original.textContent = back.textContent;
        original.href = back.href;
        back.after(original);
      }
      if (current === 'calculator' || fromSection === 'search' || fromSection === 'tools') back.setAttribute('data-internal-return', '');
      back.href = from.href;
      if (label) back.textContent = label;
      if (current.startsWith('boss') || current.startsWith('bangboo')) {
        const atlas = parseURL(source.atlasHref);
        if (route(atlas)?.game === game && section(atlas) === 'catalog') {
          const view = atlas.searchParams.get('view');
          const key = ['party', 'guide', 'tool'].includes(view) ? view : 'agents';
          const tab = document.querySelector('a[data-zzz-catalog-tab="' + key + '"]');
          if (tab) tab.href = atlas.href;
        }
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('readystatechange', setReturnLink, { once: true });
    } else setReturnLink();
  }

  const scopeKey = element => element.dataset.partyPreview || element.dataset.zzzTeam || element.dataset.registeredTeam || element.dataset.guideCard;
  const encounterId = element => element.closest('.zzz-encounter[id], .zzz-boss[id]')?.id || '';

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey
        || event.shiftKey || event.altKey || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const dest = parseURL(link.href);
    const next = section(dest);
    if (!next) return;
    if (fromSection && address(dest) === address(from) && (link.matches(returnSelector)
        || link.matches('[data-zzz-catalog-tab]'))) {
      const entry = previousDocument();
      if (entry && entry.key === source.key && address(entry.url) === address(from)) {
        event.preventDefault();
        window.navigation.traverseTo(entry.key).finished.catch(() => location.assign(from.href));
      } else if (!window.navigation?.currentEntry && history.length > 1) {
        // Forward entries remain after returning from a nested visit, so
        // history.length can grow without changing this entry's predecessor.
        event.preventDefault();
        history.back();
      }
      return;
    }
    if (path(dest) === path(here)) {
      if (link.hash && dest.search === location.search && fromSection && !window.navigation?.currentEntry) {
        // Avoid adding a separate Back entry for in-page navigation on older browsers.
        event.preventDefault();
        location.replace(dest.href);
      }
      return;
    }

    const member = link.dataset.partyMember;
    const fromTeamBoo = next === 'bangboo' && link.closest('[data-zzz-bangboo-team]');
    const kind = current === 'tools' && link.closest('[data-saved-guides]') ? 'saved'
      : current === 'catalog' && (link.hasAttribute('data-squad-link') || link.hasAttribute('data-squad-flow')) && dest.searchParams.has('formation') ? 'squad'
      : fromTeamBoo ? 'team-bangboo' : member ? 'member' : link.hasAttribute('data-party-open') && current === 'guide' ? 'party' : current;
    if (current === 'search' && !link.matches('[data-entry], [data-search-link]')) return;
    if (next === 'home' && current !== 'search') return;
    if (current === 'tools' && kind !== 'saved' && !['equipment', 'finder', 'draws', 'materials', 'calculator', 'boss-list'].includes(next)) return;
    const sharedTool = (current === 'catalog' && next === 'draws' ||
      ['catalog','guide','agent'].includes(current) && next === 'materials') && dest.searchParams.get('game') === game;
    if (!sharedTool && !['search', 'tools'].includes(current) && route(dest).game !== game) return;
    if (next === 'calculator' && !['catalog', 'search', 'tools'].includes(current)) return;
    if (current === 'catalog' && !link.matches('[data-character], [data-recent-link], [data-party], [data-squad-link], [data-squad-flow], [data-hub-tool], [data-finder-link], [data-endgame-link], [data-game-live], [data-zzz-catalog-tab], .doc-card')) return;
    if (current === 'equipment' && !link.hasAttribute('data-equipment-link')) return;
    const scope = (member || fromTeamBoo) && link.closest(teamScopeSelector);
    // A click before the first pageshow is a departure, not a return to restore.
    savedOnLoad = null;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    writeState({ ...(fromSection && { [fromKey]: source }), [returnKey]: {
      href: link.href, index: [...document.links].indexOf(link), scroll: window.scrollY,
      linkTop: link.getBoundingClientRect().top,
      open: [...staticDisclosures()].map(detail => detail.open),
      panels: addedPanels.map(name => [...document.querySelectorAll('details.' + name)].map(detail => detail.open)),
      containerScroll: [...document.querySelectorAll(scrollSelector)].map(row => [row.scrollLeft, row.scrollTop]),
      member, bossId: link.dataset.zzzBossLink, equipmentLink: link.dataset.equipmentLink,
      scope: scope ? { id: scopeKey(scope), encounter: encounterId(scope) } : null,
    } });
    // Home has its own calendar history and no guide return link. Browser
    // Back still needs the clicked result, including its original page size.
    if (next === 'home') return;
    try {
      sessionStorage.setItem('fluffy-archive:' + route(dest).game + ':next-page', JSON.stringify({
        to: address(dest), href: location.href, key: window.navigation?.currentEntry?.key, kind,
        profile: link.hasAttribute('data-found-member'),
        hubLabel: current === 'catalog' ? link.dataset.hubLabel : '',
        atlasHref: current === 'catalog' ? location.href : source?.atlasHref,
      }));
    } catch { /* The browser's own Back action remains available. */ }
  });

  const visible = element => element?.getClientRects().length;
  window.addEventListener('pageshow', event => {
    const saved = event.persisted ? history.state?.[returnKey] : savedOnLoad;
    savedOnLoad = null;
    if (!saved) return;
    // The same list entry can be revisited after Back → Forward → Back.
    // Its departure target stays valid until the next link replaces it.
    staticDisclosures().forEach((detail, i) => {
      if (typeof saved.open?.[i] === 'boolean') detail.open = saved.open[i];
    });
    addedPanels.forEach((name, group) => {
      const states = saved.panels?.[group];
      if (states?.length) document.querySelectorAll('details.' + name).forEach((detail, i) => {
        if (typeof states[i] === 'boolean') detail.open = states[i];
      });
    });
    document.querySelectorAll(scrollSelector).forEach((row, i) => {
      const [x, y] = saved.containerScroll?.[i] || [];
      if (Number.isFinite(x)) row.scrollLeft = x;
      if (Number.isFinite(y)) row.scrollTop = y;
    });

    const links = [...document.links];
    const exact = links[saved.index]?.href === saved.href ? links[saved.index] : null;
    const scope = saved.scope && [...document.querySelectorAll(teamScopeSelector)]
      .find(item => scopeKey(item) === saved.scope.id && encounterId(item) === saved.scope.encounter);
    const match = anchor => anchor.href === saved.href && (!saved.member || anchor.dataset.partyMember === saved.member) &&
      (!saved.equipmentLink || anchor.dataset.equipmentLink === saved.equipmentLink) && visible(anchor);
    const link = exact && match(exact) && (!scope || scope.contains(exact)) ? exact
      : saved.member ? [...(scope?.querySelectorAll('a[href][data-party-member]') || [])].find(match) : links.find(match);
    const archivedBoss = !link && saved.bossId && links.find(anchor =>
      anchor.dataset.zzzBossLink === saved.bossId && visible(anchor));
    const target = link || archivedBoss || (saved.member && [
      scope?.querySelector('header h1, header h2, h4'),
      document.getElementById(saved.scope?.encounter)?.querySelector('h3'),
      document.querySelector('#recommended-teams h2, main h1'),
    ].find(visible)) || (current === 'tools' && (
      document.querySelector('[data-stat-library]:not([hidden]) summary') || document.querySelector('main h1')
    ));
    if (target) {
      if (target !== link && target !== archivedBoss && target.tagName !== 'SUMMARY') target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    // Late layout changes can move the link even when the old scroll offset is restored.
    const top = link && Number.isFinite(saved.linkTop)
      ? window.scrollY + link.getBoundingClientRect().top - saved.linkTop
      : target ? window.scrollY + target.getBoundingClientRect().top - 20 : saved.scroll;
    window.scrollTo({ top, behavior: 'instant' });
    if ('scrollRestoration' in history) requestAnimationFrame(() => { history.scrollRestoration = 'auto'; });
  });
})();
