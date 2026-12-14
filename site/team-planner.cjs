const { categories } = require('./visual.cjs');

const { plannerPanel, plannerIndex } = require('./multi-planner.cjs');

function teamPlannerPage({ finder, calendar, profiles, assets, docs, escape, prefix, partyGroups = [] }) {
  const profilesByCharacter = new Map(profiles.map(profile => [profile.characterId, profile]));
  const releasedGuideIds = new Set(docs.filter(doc => doc.game === 'hsr' && doc.kind === 'character' && !doc.upcoming).map(doc => doc.id));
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
  const characters = profiles.filter(profile => releasedGuideIds.has(profile.id))
    .map(profile => ({ ...portrait({ id: profile.characterId, name: profile.name, guideId: profile.id }), search: profile.id.slice(4) }))
    .sort((left, right) => left.name.localeCompare(right.name, 'ko'));
  const data = value => JSON.stringify(value).replace(/</g, '\\u003c');
  const labels = ['전반 파티', '후반 파티', '3파티'];
  return `<div class="team-planner" data-team-planner>
    <script type="application/json" data-team-data>${data(parties)}</script>
    <script type="application/json" data-team-characters>${data(characters)}</script>
    <a class="back-link" data-catalog-return href="${escape(prefix)}games/hsr/index.html?view=party">← 스타레일 파티</a>
    <header class="planner-header">
      <div><h1>엔드게임 파티 편성</h1><p>2·3파티를 직접 짜거나 추천 편성에서 시작하세요.</p></div>
    </header>
    <noscript><p>파티 편성 도구를 사용하려면 자바스크립트를 켜 주세요.</p></noscript>
    <div class="planner-toolbar" data-team-toolbar hidden>
      <div class="planner-counts" role="group" aria-label="파티 수">
        <button class="planner-button" type="button" data-team-count="2" aria-pressed="true">2파티</button>
        <button class="planner-button" type="button" data-team-count="3" aria-pressed="false">3파티</button>
      </div>
      <button class="planner-button" type="button" data-team-example hidden>경원·음월 예시 불러오기</button>
    </div>
    ${finder ? plannerPanel('manual', prefix, 'hsr') + plannerIndex('hsr', finder, [{ id:'manual' }], calendar, profiles, prefix) : ''}
    <section class="planner-board" aria-label="출전 중복 확인" data-team-board hidden>
      <p class="planner-status" tabindex="-1" role="status" data-team-status>0 / 8명 편성</p>
      <p class="sr-only" role="status" data-team-compare-status></p>
      <ul class="planner-conflicts" data-team-conflicts hidden></ul>
    </section>
    <div class="planner-halves" data-team-halves="2" hidden>
      ${labels.map((label, half) => `<section class="planner-half" data-team-half="${half}" aria-labelledby="planner-heading-${half}"${half === 2 ? ' hidden' : ''}>
        <div class="planner-half-heading"><h2 id="planner-heading-${half}" data-team-heading>${label}</h2><span class="planner-draft" data-team-draft hidden>수정 편성</span></div>
        <label class="planner-select-label" for="planner-select-${half}"><span class="sr-only" data-team-select-context>${label} </span>시작 편성</label>
        <select id="planner-select-${half}" data-team-select="${half}"><option value="free">자유 편성</option><option value="">선택 없음</option><optgroup label="추천 편성">${options}</optgroup></select>
        <p class="planner-empty" data-team-empty>추천 파티를 고르거나 자유 편성을 시작하세요.</p>
        <div class="planner-selected" data-team-selected hidden>
          <div class="planner-actions">
            <a class="text-link" data-team-guide hidden>원본 파티 가이드 보기 →</a>
            <button class="planner-button" type="button" data-team-reset disabled>기본 편성 복원</button>
          </div>
          <ul class="planner-slots" data-team-slots></ul>
        </div>
      </section>`).join('')}
    </div>
    <dialog class="planner-dialog" aria-labelledby="planner-picker-title" data-team-picker>
      <div class="planner-picker-body">
        <header class="planner-picker-header">
          <h2 id="planner-picker-title" tabindex="-1" data-team-picker-title>캐릭터 선택</h2>
          <button class="planner-button" type="button" data-team-close>닫기</button>
        </header>
        <form class="planner-picker-search" role="search" data-team-search>
          <label class="sr-only" for="planner-character-query">캐릭터 이름 또는 초성 검색</label>
          <input type="search" id="planner-character-query" placeholder="이름·초성 검색" maxlength="80" autocomplete="off" data-team-query>
          <button class="planner-button" type="submit">검색</button>
        </form>
        <div class="planner-picker-actions" data-team-picker-actions hidden><button class="planner-button" type="button" data-team-remove>이 슬롯 비우기</button></div>
        <div class="planner-picker-results" data-team-picker-results>
          <p class="planner-note planner-picker-status" role="status" data-team-picker-status></p>
          <ul class="planner-choices" data-team-choices></ul>
          <button class="planner-button planner-more" type="button" data-team-more hidden>캐릭터 더 보기</button>
        </div>
      </div>
    </dialog>
  </div>`;
}

module.exports = { teamPlannerPage };
