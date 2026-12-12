const rules = require('./silver-palace.json');

function limitedDrawsPage({ prefix, escape }) {
  function numberField(id, label, unit, max) {
    const hint = 'draw-error-' + id;
    return `<label class="draw-entry" for="draw-${id}"><span>${escape(label)}</span>
      <span class="draw-input"><input id="draw-${id}" name="${id}" value="0" autocomplete="off" inputmode="numeric" type="text"
        aria-describedby="${hint}"${max == null ? '' : ` data-limit="${max}"`}><span>${unit}</span></span>
      <small id="${hint}" hidden></small></label>`;
  }
  const panels = rules.banners.map(item => `
    <section class="draw-lane" data-banner="${item.id}" data-guarantee="${item.limit}" aria-labelledby="draw-title-${item.id}">
      <header><img width="48" height="48" alt="" src="${prefix + escape(item.image)}"><div>
        <h2 id="draw-title-${item.id}">${item.target} · 한정 ${item.name}</h2>
        <p>최대 ${item.limit}회에 한정 5성 확정</p></div></header>
      ${numberField(item.id + '-count', '누적 개막', '회', item.limit - 1)}
      ${numberField(item.id + '-tickets', '보유 ' + item.ticket, '개')}
      <div class="lane-result"><span>확정까지</span><strong data-remaining></strong></div>
    </section>`).join('');
  return `<div class="draw-tool">
    <a class="back-link" href="${prefix}games/silverpalace/index.html">← 실버 팰리스</a>
    <h1>한정 개막 계산기</h1>
    <p>각 유형에서 마지막 한정 5성을 얻은 뒤의 누적 횟수를 입력하세요. 처음이면 0회입니다.</p>
    <form data-draw-planner data-price="${rules.crystalsPerPull}">
      <div class="draw-controls">
        <div role="group" aria-label="목표">
          ${[['character', '캐릭터'], ['motive', '동기'], ['both', '둘 다']].map(([id, name]) =>
            `<button type="button" aria-pressed="${id === 'both'}" data-draw-goal="${id}">${name}</button>`).join('')}
        </div>
        <button type="reset">초기화</button>
      </div>
      <div class="draw-lanes">${panels}</div>
      <section class="draw-totals" aria-label="보유량과 결과">
        <div class="draw-wallet">
          <img src="${prefix + escape(rules.image)}" alt="" width="38" height="38">
          ${numberField('crystals', '보유 ' + rules.currency, '개')}
        </div>
        <div class="draw-needed" role="status" aria-atomic="true">
          <span data-total-label>추가로 필요한 결정</span>
          <strong data-shortfall>—</strong><small data-conversion></small>
        </div>
      </section>
      <noscript><p>계산하려면 자바스크립트를 켜 주세요.</p></noscript>
    </form>
    <details class="draw-basis"><summary>계산 기준</summary>
      <ul><li>한정 5성을 유형별로 한 번씩 확정 획득하는 데 필요한 수량입니다.</li>
      <li>누적 횟수는 같은 유형에만 이월됩니다. 판별 탄환은 공연에, 추리 탄환은 독백에만 씁니다.</li>
      <li>각 유형에서 보유 탄환을 먼저 빼고 남은 횟수에 결정 ${rules.crystalsPerPull}개를 곱합니다. 보유 결정은 합계에서 한 번만 뺍니다.</li></ul>
    </details>
  </div>`;
}

module.exports = { limitedDrawsPage };
