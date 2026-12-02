(() => {
  const search = document.querySelector('[data-zzz-boss-search]');
  if (!search) return;
  const count = document.querySelector('[data-zzz-boss-count]');
  const empty = document.querySelector('[data-zzz-boss-empty]');
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
  const initials = value => value.replace(/[가-힣]/g, char =>
    String.fromCharCode(0x1100 + Math.floor((char.charCodeAt(0) - 0xac00) / 588)));
  const cards = [...document.querySelectorAll('[data-zzz-boss-card]')].map(card => {
    const names = (card.dataset.search || '').split('|').map(normalize);
    return { card, names, initials: names.map(initials) };
  });

  function filter() {
    const query = normalize(search.value);
    const choseong = /[\u1100-\u1112]/.test(query);
    let shown = 0;
    for (const { card, names, initials: namesByInitial } of cards) {
      card.hidden = !names.some(name => name.includes(query))
        && !(choseong && namesByInitial.some(name => name.includes(query)));
      if (!card.hidden) shown++;
    }
    count.textContent = `${shown}종`;
    empty.hidden = shown > 0;
  }

  function restore() {
    search.value = (new URLSearchParams(location.search).get('q') || '').slice(0, 80);
    filter();
  }

  search.addEventListener('input', () => {
    filter();
    const url = new URL(location.href);
    if (search.value.trim()) url.searchParams.set('q', search.value.trim());
    else url.searchParams.delete('q');
    try { history.replaceState(history.state, '', url); } catch { /* Filtering also works on restricted local files. */ }
  });
  window.addEventListener('popstate', restore);
  restore();
})();
