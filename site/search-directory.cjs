'use strict';

// Read only links actually offered on this edition of the guide. Previews
// can have a weapon and no team, or no build sections at all.
function guideLinks(html) {
  const nav = html.match(/<nav class="profile-nav\b[^"]*"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
  const sections = [...nav.matchAll(/<a href="#([a-z0-9-]+)"[^>]*>([^<]+)<\/a>/g)]
    .map(([, anchor, label]) => [anchor, label]);
  const member = html.match(/\bdata-material-link href="[^"]*\bmember=([^"&]+)"/)?.[1] || '';
  const options = {};
  const upgrades = sections.find(([id]) => ['eidolons', 'mindscape', 'upgrades'].includes(id));
  if (upgrades) {
    const steps = [...html.matchAll(/<span class="eidolon-number">([^<]+)<\/span>/g)].map(m => m[1]);
    if (steps.length) options.steps = steps;
  }
  if (sections.some(([id]) => id === 'recommended-teams') && html.includes('data-zzz-bangboo-team-id=')) {
    options.bangboo = true;
  }
  if (html.includes('data-echo-pattern=')) {
    const panels = html.split('id="build-equipment-').slice(1);
    options.echoes = panels.flatMap(panel => {
      const id = panel.match(/^([a-z0-9-]+)"/)?.[1];
      const pattern = panel.match(/data-echo-pattern="(\d+)"/)?.[1];
      return id && pattern ? [[pattern, id]] : [];
    });
  }
  return { sections, member, options };
}

// Repeated Korean equipment names and URL suffixes account for most of the
// per-character search metadata. Keep a single dictionary for this page.
function gearDictionary() {
  const ids = new Map();
  const values = [];
  function intern(value) {
    if (!ids.has(value)) {
      ids.set(value, values.length);
      values.push(value);
    }
    return ids.get(value);
  }
  return { values, pack: pairs => pairs.map(([name, suffix]) => [intern(name), intern(suffix)]) };
}

function searchDirectory({ games, kinds, entries, hrefFor, imageFor, nameFor, guides, gear, modes,
  partySearch = {}, materials = [], codes = [] }) {
  const layouts = [];
  const keys = new Map();
  const pages = entries.map(doc => {
    const path = hrefFor(doc);
    const { sections = [], member = '', options } = guides.get(path) || {};
    const key = JSON.stringify(sections);
    if (!keys.has(key)) {
      keys.set(key, layouts.length);
      layouts.push(sections);
    }
    const row = [doc.game, doc.kind, nameFor(doc), path, imageFor(doc), doc.searchAliases || [], keys.get(key), member];
    if (options && Object.keys(options).length) row.push(options);
    return row;
  });
  const endgames = entries.filter(doc => doc.kind === 'endgame').flatMap(doc =>
    modes[doc.game].map(({ id, title, short }) => [doc.game, title, short, hrefFor(doc) + '#' + id]));
  return {
    games: games.map(({ id, name, compact, image, searchNames }) => ({ id, name, image, searchNames, label: compact || name })),
    kinds, layouts, pages, gear, endgames, codes, materials,
    parties: Object.entries(partySearch).map(([id, value]) => [id, value.aliases || []]),
  };
}

// Exclude archived rows already closed at the data review date. Do not use
// the build machine's clock: open/close decisions still happen on the client.
function searchEvents(events, checkedAt) {
  const { stamp, deadlineTime } = require('./calendar-window.js');
  const reviewed = stamp(checkedAt);
  return events.filter(event => !event.cancelled && (deadlineTime(event) >= reviewed ||
    event.redemptionEnd && stamp(event.redemptionEnd) > reviewed)).map(event => {
    const { id, game, type, title, version, start, end, endDisplay, endPrecision, endUnknown, endVersion,
      checkedAt, ongoingAsOf, instant, redemptionEnd, cancelledParts, startEstimated, endEstimated } = event;
    return { id, game, type, title, version, start, end, endDisplay, endPrecision, endUnknown, endVersion,
      checkedAt, ongoingAsOf, instant, redemptionEnd, cancelledParts, startEstimated, endEstimated,
      pickups: event.pickups?.map(({ name, image }) => ({ name, image })) };
  });
}

module.exports = { guideLinks, gearDictionary, searchDirectory, searchEvents };
