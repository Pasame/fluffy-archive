'use strict';
const index = require('./preview-index.json');
const previews = Object.fromEntries(Object.entries(index).map(([path, [id]]) => [path, id]));

// Keep paths relative for both file:// and GitHub Pages subdirectories.
// This function also runs in the browser for search and schedule results.
function previewFor(path) {
  if (typeof path !== 'string' || !/^(?:\.\.\/)*site\//.test(path)) return '';
  const offset = path.indexOf('site/');
  const id = previews[path.slice(offset)];
  return id ? path.slice(0, offset) + 'site/previews/' + id + '.webp' : '';
}

function withPreviews(html) {
  return html.replace(/<img\b[^>]*>/g, tag => {
    if (/\ssrcset=/.test(tag)) return tag;
    const small = previewFor(tag.match(/\ssrc="((?:\.\.\/)*site\/[^"]+)"/)?.[1]);
    // A single 1x candidate keeps src as the original for older browsers,
    // previews shared on other sites and callers reading the original path.
    return small ? tag.replace(/\/?>$/, ' srcset="' + small + '"$&') : tag;
  });
}

function previewScript() {
  return '// Generated from preview-index.json by build.js.\n' +
    'window.ArchivePreview = (() => {\n  const previews = ' + JSON.stringify(previews) +
    ';\n  return ' + previewFor.toString() + ';\n})();\n';
}
module.exports = { withPreviews, previewScript, previewFor };
