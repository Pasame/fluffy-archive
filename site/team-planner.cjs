const { categories } = require('./visual.cjs');

function teamPlannerPage({ profiles, assets, docs, escape, prefix, partyGroups = [] }) {
  const profilesByCharacter = new Map(profiles.map(profile => [profile.characterId, profile]));
  const groupByVariant = new Map(partyGroups.flatMap(group => group.variants.map(id => [id, group.id])));
  const guideUrl = id => `${prefix}guides/${id}/index.html`;
  const portrait = member => ({
    id: member.id,
    name: member.name,
    image: `${prefix}${assets.characters[member.id].path}`,
    guide: guideUrl(member.guideId || profilesByCharacter.get(member.id).id),
  });
  const parties = docs.filter(doc => doc.game === 'hsr' && doc.party).map(doc => {
    const party = doc.party;
    const group = groupByVariant.get(doc.id);
    return {
      id: doc.id,
      label: `${party.lead} · ${party.variant || categories[party.category]}`,
      guide: group ? `${guideUrl(group)}?party=${doc.id}` : guideUrl(doc.id),
      slots: party.members.map(member => {
        const core = party.coreMemberIds.includes(member.id);
        return {
          member: { ...portrait(member), role: member.role },
          core,
          alternatives: core ? [] : (party.alternatives || []).filter(item => item.replaces === member.id).map(item => ({
            ...portrait(item), reason: item.reason,
          })),
        };
      }),
    };
  }).sort((left, right) => left.label.localeCompare(right.label, 'ko'));

  const options = parties.map(party => `<option value="${escape(party.id)}">${escape(party.label)}</option>`).join('');
  const data = JSON.stringify(parties).replace(/</g, '\\u003c');
  const halves = ['전반', '후반'];
  return `<div class="team-planner" data-team-planner>
    <script type="application/json" data-team-data>${data}</script>
    <a class="back-link" href="${escape(prefix)}games/hsr/index.html?view=party">← 스타레일 파티</a>
    <header class="planner-header">
      <div><h1>스타레일 두 파티 편성</h1><p>전반·후반 파티를 고르고, 겹치는 캐릭터를 대체 후보로 교체해 보세요.</p></div>
      <button class="planner-button" type="button" data-team-example hidden>경원·음월 예시 불러오기</button>
    </header>
    <noscript><p>파티 편성 도구를 사용하려면 자바스크립트를 켜 주세요.</p></noscript>
    <section class="planner-board" aria-label="출전 중복 확인" data-team-board hidden>
      <p class="planner-status" role="status" data-team-status>전반과 후반 파티를 선택해 주세요.</p>
      <ul class="planner-conflicts" data-team-conflicts hidden></ul>
    </section>
    <div class="planner-halves" data-team-halves hidden>
      ${halves.map((label, half) => `<section class="planner-half" data-team-half="${half}" aria-labelledby="planner-heading-${half}">
        <h2 id="planner-heading-${half}">${label} 파티</h2>
        <label class="sr-only" for="planner-select-${half}">${label} 파티 선택</label>
        <select id="planner-select-${half}" data-team-select="${half}"><option value="">파티 선택</option>${options}</select>
        <p class="planner-empty" data-team-empty>아카이브의 파티를 선택해 주세요.</p>
        <div class="planner-selected" data-team-selected hidden>
          <div class="planner-actions">
            <a class="text-link" data-team-guide>파티 가이드 보기 →</a>
            <button class="planner-button" type="button" data-team-reset disabled>기본 편성 복원</button>
          </div>
          <ul class="planner-slots" data-team-slots></ul>
          <p class="planner-note" data-team-note hidden>교체 조건은 각 슬롯을 하나씩 바꿀 때의 기준입니다.</p>
        </div>
      </section>`).join('')}
    </div>
  </div>`;
}

module.exports = { teamPlannerPage };
