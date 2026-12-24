function skillGuide(book, entry, prefix, escape, { skills = entry?.skills, flows = entry?.flows, priorityNote = '' } = {}) {
  if (!entry || (!skills?.length && !flows?.length && !priorityNote)) return '';
  const icon = item => {
    const asset = book.icons[item.icon || item.key];
    if (!asset) throw new Error(`스킬 아이콘 없음: ${item.icon || item.key}`);
    return `<span class="skill-icon"><img src="${escape(prefix + asset.path)}" alt="" width="40" height="40" loading="lazy" decoding="async"></span>`;
  };
  const condition = item => item.condition ? `<small>${escape(item.condition)}</small>` : '';
  const operations = (flows || []).map(flow => {
    const details = flow.steps.filter(step => step.detail);
    const required = flow.requirement;
    const anchor = required ? 'flow-' + escape(flow.formation) + '-step-' + (required.stepIndex + 1) : '';
    const jump = required ? ` <small><a class="text-link" href="#${anchor}">${required.optional ? '추가 효과' : '이 순서 기준'} · ${escape(required.label)}<span class="sr-only"> · ${required.stepIndex + 1}번째 동작으로 이동</span></a></small>` : '';
    const steps = flow.steps.map((step, index) => {
      const target = index === required?.stepIndex ? ` id="${anchor}" tabindex="-1"` : '';
      return `<li${target}>${icon(step)}<span><strong>${escape(step.label)}</strong>${condition(step)}</span></li>`;
    });
    return `<div class="guide-flow"${flow.formation ? ` data-verified-flows="${escape(flow.formation)}"` : ''}><h3>${escape(flow.name || '운용 순서')}${jump}</h3><ol class="skill-flow">${steps.join('')}</ol>
      ${details.length ? `<details class="equipment-reason"><summary>입력 조건 자세히</summary><dl>${details.map(step =>
        `<dt>${escape(step.label)}</dt><dd>${escape(step.detail)}</dd>`).join('')}</dl></details>` : ''}</div>`;
  }).join('');
  const tiers = new Map();
  for (const skill of skills || []) {
    if (!tiers.has(skill.tier)) tiers.set(skill.tier, []);
    tiers.get(skill.tier).push(skill);
  }
  const skillItem = skill => {
    const target = skill.max ? '만렙 추천' : skill.target ? `${skill.target} 단계` : '';
    return `<li${skill.max ? ' class="skill-max"' : ''}>${icon(skill)}<span class="skill-caption">${escape(skill.label)}
      ${target ? `<strong class="skill-goal">${escape(target)}</strong>` : ''}${condition(skill)}</span></li>`;
  };
  const groups = [...tiers].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity)).map(([tier, items]) =>
    `<li><span class="skill-tier">${tier == null ? '순위 미지정' : `${tier}순위`}</span><ul>${items.map(skillItem).join('')}</ul></li>`);
  const priority = groups.length ? `<div class="guide-priority"><h3>스킬 육성 순서</h3><ol class="skill-priority">${groups.join('')}</ol></div>` : '';
  return `<div class="skill-guide">${operations}${priority}${priorityNote ? `<p class="profile-stat-condition">${escape(priorityNote)}</p>` : ''}</div>`;
}

function skillSources(entry, escape) {
  if (!entry?.sources?.length) return '';
  return `<details class="equipment-reason"><summary>스킬·운용 근거</summary><ul>${entry.sources.map(source =>
    `<li><a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.label)} ↗</a></li>`).join('')}</ul></details>`;
}

function zzzPotentialSwitch(id, data, escape, references) {
  const base = 'https://github.com/EnkaNetwork/API-docs/blob/20f2a252183db70a06bcd4efe80e3ec1e4a45492/tooltip-data/zzz/KR/Avatars/';
  const sources = [{ label: '공식 안내', url: data.source }, { label: '기본 스킬', url: `${base}${id}.json` }, { label: '잠재력 6단계 스킬', url: `${base}${id}-6.json` }];
  references?.add(sources, '잠재력 전후');
  return `<section class="upgrade-comparison visual-section" aria-label="잠재력 전후 비교">
    <div class="section-heading"><h2>잠재력 활성화 (AS)</h2>
      <label class="upgrade-switch"><input type="checkbox" role="switch" checked aria-controls="upgrade-effects zzz-profile-operations"> 잠재력 적용</label></div>
    <div id="upgrade-effects"><p class="eyebrow">${escape(data.version)} 버전 · <span class="upgrade-before">적용 전</span><span class="upgrade-after">적용 후 · 잠재력 6단계</span></p>
      <p><span class="upgrade-before">${escape(data.before)}</span><span class="upgrade-after">${escape(data.after)}</span></p>
      ${references ? '' : skillSources({ sources }, escape)}
      <p class="upgrade-before eyebrow">장비·목표 스탯·편성은 현재 공략 기준이며 잠재력 보너스를 포함할 수 있습니다.</p>
    </div></section>`;
}

module.exports = { skillGuide, skillSources, zzzPotentialSwitch };
