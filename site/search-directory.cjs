'use strict';

// Read only links actually offered on this edition of the guide. Previews
// can have a weapon and no team, or no build sections at all.
function guideLinks(html) {
  const nav = html.match(/<nav class="profile-nav\b[^"]*"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
  const sections = [...nav.matchAll(/<a href="#([a-z0-9-]+)"[^>]*>([^<]+)<\/a>/g)]
    .map(([, anchor, label]) => [anchor, label]);
  const member = html.match(/\bdata-material-link href="[^"]*\bmember=([^"&]+)"/)?.[1] || '';
  return { sections, member };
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

function searchDirectory({ games, kinds, entries, hrefFor, imageFor, nameFor, guides, gear, modes }) {
  const layouts = [];
  const keys = new Map();
  const pages = entries.map(doc => {
    const path = hrefFor(doc);
    const { sections = [], member = '' } = guides.get(path) || {};
    const key = JSON.stringify(sections);
    if (!keys.has(key)) {
      keys.set(key, layouts.length);
      layouts.push(sections);
    }
    return [doc.game, doc.kind, nameFor(doc), path, imageFor(doc), doc.searchAliases || [], keys.get(key), member];
  });
  const endgames = entries.filter(doc => doc.kind === 'endgame').flatMap(doc =>
    modes[doc.game].map(({ id, title, short }) => [doc.game, title, short, hrefFor(doc) + '#' + id]));
  return {
    games: games.map(({ id, name, compact, image, searchNames }) => ({ id, name, image, searchNames, label: compact || name })),
    kinds, layouts, pages, gear, endgames,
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
