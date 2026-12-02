(() => {
  const script = document.currentScript;
  const base = new URL(script.dataset.archiveBase, document.baseURI);
  const game = script.dataset.catalogGame;
  const path = url => url.pathname.replace(/\/index\.html$/, '/');
  const address = url => path(url) + url.search + url.hash;
  const here = new URL(location.href);
  const returnSelector = '[data-catalog-return], [data-zzz-catalog-return], [data-party-return]';
  const teamScopeSelector = '[data-party-preview], [data-zzz-team]';
  const scrollSelector = '[data-character-filter-row], .many-alternatives, .zzz-team-many-choices';

  function section(url) {
    if (!url || url.protocol !== base.protocol || url.origin !== base.origin || !path(url).startsWith(base.pathname)) return '';
    const relative = path(url).slice(base.pathname.length);
    if (relative === 'games/' + game + '/') return 'catalog';
    if (game === 'hsr') return /^guides\/hsr-[a-z0-9-]+\/$/.test(relative) ? 'hsr-guide' : '';
    if (relative === 'games/zzz/bosses/') return 'boss';
    return /^games\/zzz\/agents\/\d+\/$/.test(relative) ? 'agent' : '';
  }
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
  let savedOnLoad = history.state?.[returnKey];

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
      const { href, key, kind } = transfer;
      source = { href, key, kind };
    }
  } catch { /* Private and offline browsing can disable storage. */ }
  const from = parseURL(source?.href);
  const fromSection = section(from);
  if (fromSection) {
    const label = source.kind === 'member' ? '← 편성으로 돌아가기'
      : source.kind === 'party' ? '← 캐릭터 육성'
      : { agent: '← 에이전트 육성', boss: '← 보스 도감' }[fromSection];
    const setReturnLink = () => {
      const back = document.querySelector(returnSelector);
      if (!back) return;
      writeState({ [fromKey]: source });
      back.href = from.href;
      if (label) back.textContent = label;
    };
    if (document.readyState === 'loading') {
      document.addEventListener('readystatechange', setReturnLink, { once: true });
    } else setReturnLink();
  }

  if (current === 'agent') {
    const teamSwitch = () => document.querySelector('[data-zzz-team-main-switch]');
    const teamOptions = fieldset => [...fieldset.querySelectorAll('[data-zzz-team-main-option]')];
    function readTeamLocation() {
      const fieldset = teamSwitch();
      if (!fieldset) return;
      const requested = new URLSearchParams(location.search).get('team');
      const options = teamOptions(fieldset);
      const selected = options.find(option => option.value === requested) || options[0];
      if (selected) selected.checked = true;
    }
    if (document.readyState === 'loading') document.addEventListener('readystatechange', readTeamLocation, { once: true });
    else readTeamLocation();
    window.addEventListener('popstate', readTeamLocation);
    document.addEventListener('change', event => {
      const input = event.target;
      if (!input.matches('[data-zzz-team-main-option]') || !input.checked) return;
      const fieldset = input.closest('[data-zzz-team-main-switch]');
      if (!fieldset) return;
      const url = new URL(location.href);
      if (input === teamOptions(fieldset)[0]) url.searchParams.delete('team');
      else url.searchParams.set('team', input.value);
      try { history.replaceState(history.state, '', url); }
      catch { /* The radio still switches the team on restricted local files. */ }
    });
  }

  const scopeKey = element => element.dataset.partyPreview || element.dataset.zzzTeam;
  const encounterId = element => element.closest('.zzz-encounter[id], .zzz-boss[id]')?.id || '';

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey
        || event.shiftKey || event.altKey || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const dest = parseURL(link.href);
    const next = section(dest);
    if (!next) return;
    if (fromSection && link.matches(returnSelector) && address(dest) === address(from)) {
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
    const kind = member ? 'member' : link.hasAttribute('data-party-open') && current === 'hsr-guide' ? 'party' : 'catalog';
    if (game === 'hsr' && !member && !link.hasAttribute('data-party-open')
        && (current !== 'catalog' || !link.matches('[data-character]'))) return;
    const scope = member && link.closest(teamScopeSelector);
    // A click before the first pageshow is a departure, not a return to restore.
    savedOnLoad = null;
    writeState({ [returnKey]: {
      href: link.href, index: [...document.links].indexOf(link), scroll: window.scrollY,
      linkTop: link.getBoundingClientRect().top,
      open: [...document.querySelectorAll('details')].map(detail => detail.open),
      teamChoices: [...document.querySelectorAll('[data-zzz-team-main-option]:checked')].map(input => input.id),
      containerScroll: [...document.querySelectorAll(scrollSelector)].map(row => [row.scrollLeft, row.scrollTop]),
      member, scope: scope ? { id: scopeKey(scope), encounter: encounterId(scope) } : null,
    } });
    try {
      sessionStorage.setItem(transferKey, JSON.stringify({
        to: address(dest), href: location.href, key: window.navigation?.currentEntry?.key, kind,
      }));
    } catch { /* The browser's own Back action remains available. */ }
  });

  const visible = element => element?.getClientRects().length;
  window.addEventListener('pageshow', event => {
    const saved = event.persisted ? history.state?.[returnKey] : savedOnLoad;
    savedOnLoad = null;
    if (!saved) return;
    writeState({ [returnKey]: null });
    for (const id of saved.teamChoices || []) {
      const choice = document.getElementById(id);
      if (choice?.matches('[data-zzz-team-main-option]')) choice.checked = true;
    }
    document.querySelectorAll('details').forEach((detail, i) => {
      if (typeof saved.open?.[i] === 'boolean') detail.open = saved.open[i];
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
    const match = anchor => anchor.href === saved.href && (!saved.member || anchor.dataset.partyMember === saved.member) && visible(anchor);
    const link = exact && match(exact) && (!scope || scope.contains(exact)) ? exact
      : saved.member ? [...(scope?.querySelectorAll('a[href][data-party-member]') || [])].find(match) : links.find(match);
    const target = link || (saved.member && [
      scope?.querySelector('header h1, header h2, h4'),
      document.getElementById(saved.scope?.encounter)?.querySelector('h3'),
      document.querySelector('#recommended-teams h2, main h1'),
    ].find(visible));
    if (target) {
      if (target !== link) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    // Late layout changes can move the link even when the old scroll offset is restored.
    const top = link && Number.isFinite(saved.linkTop)
      ? window.scrollY + link.getBoundingClientRect().top - saved.linkTop
      : target ? window.scrollY + target.getBoundingClientRect().top - 20 : saved.scroll;
    window.scrollTo({ top, behavior: 'instant' });
  });
})();
