// These rows and team search share IDs, aliases and portraits. Only the game
// data is embedded, never the research notes or a user's saved stock.
function materialBackupRules(table) {
  const types = [table.characters, table.talents || {}];
  const weapons = Object.entries(table.weapons || {});
  const costs = [...types.flatMap(type => Object.values(type)), ...weapons.map(([,weapon]) => weapon.cost)];
  return {
    levels: table.caps.length,
    characters: Object.keys(table.characters),
    talents: Object.keys(table.talents || {}),
    weapons: Object.fromEntries(weapons.map(([id,weapon]) => [id, weapon.cost[0].length])),
    shared: table.shared || [],
    stock: [...new Set(costs.flatMap(rows => rows.map(row => row[0])))],
  };
}

function materialsPage({ games, finders, prefix, escape, materialCosts: costs }) {
  const payload = {};
  for (const game of games) {
    const index = finders.get(game.id);
    const table = costs[game.id];
    if (!index || !table) throw new Error('육성 자료 없음 · ' + game.id);
    const people = {};
    for (const { id, name, portrait, aliases } of index.roster) {
      if (!Object.hasOwn(table.characters, id)) throw new Error('돌파 재료 확인 필요 · ' + game.id + '/' + id);
      people[id] = { name, portrait: prefix + portrait, aliases };
    }
    for (const id of Object.keys(table.characters)) {
      if (!Object.hasOwn(people, id)) throw new Error('출시 명단과 불일치 · ' + game.id + '/' + id);
    }
    payload[game.id] = { ...table, people };
    if (game.id === 'genshin') {
      const schedule = require('./materials.genshin.json');
      payload[game.id].allOpen = schedule.allOpen.map(({firstDay,lastDay}) => [firstDay,lastDay]);
    }
  }
  return `<div class="materials" data-materials>
    <a class="back-link" data-catalog-return href="${prefix}tools/index.html">← 게임 도구</a>
    <h1>육성 재료</h1>
    <div class="materials-games" role="group" aria-label="게임 선택">${games.map(game =>
      `<button type="button" data-material-game="${game.id}" aria-label="${escape(game.name)}" aria-pressed="false"><img src="${prefix + escape(game.image)}" width="28" height="28" alt="">${escape(game.compact || game.name)}</button>`
    ).join('')}</div>
    <div class="material-import" data-material-import hidden>
      <div class="material-title"><h2>편성 가져오기</h2><small data-import-summary role="status"></small></div>
      <p>현재 → 목표 레벨 상한 · 육성을 마친 동료는 선택 해제</p>
      <div class="material-members" data-import-members></div>
      <details data-import-total>
        <summary data-import-total-caption></summary>
        <div data-import-party role="region" aria-label="선택한 파티의 필요량과 부족량" tabindex="0"></div>
      </details>
      <details data-import-preview>
        <summary data-import-caption></summary>
        <div data-import-delta role="region" aria-label="필요량과 부족량 변화" tabindex="0"></div>
      </details>
      <p data-import-note role="status"></p>
      <div class="material-confirm">
        <button type="button" data-import-apply>목표에 추가</button>
        <button type="button" data-import-cancel>취소</button>
      </div>
    </div>
    <div class="materials-layout">
      <section class="materials-select">
        <h2>육성 대상</h2>
        <div data-material-types class="materials-switch" role="group" aria-label="육성 종류" hidden>
          <button type="button" data-mat-type="character" aria-pressed="true">캐릭터</button>
          <button type="button" data-mat-type="talent" aria-pressed="false">특성</button>
          <button type="button" data-mat-type="weapon" aria-pressed="false">무기</button>
        </div>
        <div data-material-days class="materials-switch" role="group" aria-label="비경 요일" hidden>
          ${['전체','월','화','수','목','금','토','일'].map((name,i)=>`<button type="button" data-weekday="${i ? i%7 : ''}" aria-pressed="${i===0}">${name}</button>`).join('')}
        </div>
        <input type="search" data-material-query placeholder="캐릭터 · 초성 · 돌파 재료" aria-label="육성 대상 또는 돌파 재료 검색" maxlength="80" autocomplete="off">
        <div data-material-suggestions role="group" aria-label="돌파 재료" hidden></div>
        <p data-material-quantity-note role="status" hidden></p>
        <div data-material-options class="materials-options" role="group" aria-label="육성 대상 선택"></div>
        <button data-material-add-selected type="button" disabled hidden>추가할 캐릭터 선택</button>
        <p data-material-no-match hidden>검색 결과가 없습니다.</p>
        <p class="material-note" data-material-note></p>
        <div class="material-title" data-material-goal-title><h2>목표 <small data-goal-count></small></h2>
          <span data-material-status role="status"></span></div>
        <div data-material-goals></div>
      </section>
      <section class="materials-budget">
        <div class="material-title"><h2>필요 재료</h2>
          <label><input type="checkbox" data-material-short> 부족만</label>
        </div>
        <p data-material-summary role="status"></p>
        <details class="material-farms" data-material-farms hidden>
          <summary>주간 파밍 <span data-farm-summary></span></summary>
          <label class="farm-deadline">목표일 <input type="date" data-farm-deadline aria-describedby="farm-period" max="9999-12-31"></label>
          <p id="farm-period" data-farm-period role="status"></p>
          <div data-farm-groups></div>
          <p>아시아 서버 · 한국 05시 초기화 · 공지된 기원 첫 주 외에는 정규 요일 기준</p>
        </details>
        <div class="material-grid material-labels" data-material-labels hidden>
          <span>재료 · 대상</span><span>필요</span><span>보유</span><span>부족</span>
        </div>
        <div data-material-results></div>
        <p class="material-note" id="material-error" data-material-error role="status"></p>
      </section>
    </div>
    <script type="application/json" data-material-data>${JSON.stringify(payload).replace(/</g, '\\u003c')}</script>
    <noscript>재료를 합산하려면 자바스크립트를 켜 주세요.</noscript>
  </div>`;
}
module.exports = { materialsPage, materialBackupRules };
