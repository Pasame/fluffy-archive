function mindscape(levels, note, { escape, sourceLinks }) {
  if (!levels?.length) return '<p class="zzz-profile-empty">확인된 자료가 없습니다.</p>';

  const byLevel = new Map(levels.map(item => [item.level, item]));
  const recommended = levels.filter(item => item.recommended && item.effect);
  const advice = recommended.length ? `<div class="investment-note zzz-mindscape-advice">
    <h3>추천 형상</h3>
    <dl>${recommended.map(item => `<div><dt>M${item.level}</dt><dd>${escape(item.reason)}</dd></div>`).join('')}</dl>
  </div>` : '';

  const steps = Array.from({ length: 6 }, (_, index) => {
    const level = index + 1;
    const item = byLevel.get(level);
    const number = `<span class="eidolon-number">M${level}</span>`;
    if (!item) return `<div class="zzz-mindscape-missing" data-mindscape="${level}">${number}<span>형상 자료 미확인</span></div>`;
    return `<details class="zzz-mindscape-step" data-mindscape="${level}">
      <summary>
        ${number}<span>${escape(item.effect ? (item.short || item.effect.split(/(?<=다\.)\s/)[0]) : item.name)}</span>
        ${item.effect && item.recommended ? '<span class="recommend-tag">추천</span>' : ''}
        ${item.effect ? '' : '<span class="zzz-mindscape-status">효과 미공개</span>'}
        <span class="zzz-mindscape-toggle" aria-hidden="true"></span>
      </summary>
      ${item.effect ? `<p><strong>${escape(item.name)}</strong> · ${escape(item.effect)}</p>` : ''}
      ${sourceLinks(item.sources, escape, item)}
    </details>`;
  });
  return `${advice}
    ${note ? `<p class="zzz-profile-condition">${escape(note)}</p>` : ''}
    <div class="zzz-mindscape-steps">${steps.join('')}</div>`;
}

module.exports = { mindscape };
