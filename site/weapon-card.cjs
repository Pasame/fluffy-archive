// Character recommendations in both games use the same identity in the picker and detail pane.
function weaponIdentity({ imageHtml, name, rankHtml, kind, ownerLabel, refinement }, escape) {
  return `<span class="weapon-identity">${imageHtml}<span class="weapon-copy">
    <span class="weapon-name">${escape(name)}</span>
    <span class="weapon-meta">${rankHtml}${kind ? `<small>${escape(kind)}</small>` : ''}${refinement ? `<small>${escape(refinement)}</small>` : ''}</span>
    ${ownerLabel ? `<span class="weapon-owner">${escape(ownerLabel)}</span>` : ''}
  </span></span>`;
}

module.exports = { weaponIdentity };
