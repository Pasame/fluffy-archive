// Use the same ordered tools in the archive and in each game's own tab.
function directoryModel(games, tools, roomTool) {
  const shared = (id, game) => {
    const tool = tools.find(row => row.id === id);
    return { ...tool, href: tool.href + '?game=' + game.id };
  };
  return games.map(game => {
    const own = [...tools, roomTool].filter(tool => tool.game === game.id);
    const equipment = own.find(tool => tool.module === 'equipment');
    const finder = own.find(tool => tool.module === 'my-parties');
    const slots = [shared('gacha', game), equipment, finder, shared('materials', game)];
    return { game, common: slots.filter(Boolean), slots, extras: own.filter(tool => tool !== equipment && tool !== finder) };
  });
}

const label = tool => ({ equipment: '장비 역검색', 'my-parties': '내 파티 찾기' })[tool.module] || tool.title;
const short = { equipment: '장비', 'my-parties': '파티', materials: '재료', 'limited-draws': '가챠' };
const hint = (game, tool) => {
  if (tool.module === 'limited-draws') return '확정까지 남은 뽑기';
  if (tool.module === 'materials') return '육성 목표별 부족량';
  if (tool.module === 'my-parties') return '보유 캐릭터로 찾기';
  return tool.hubHint || tool.summary;
};

function gamePicker(model, prefix, escape, equipmentGame = '') {
  const games = equipmentGame ? model.filter(row => row.common.some(tool => tool.module === 'equipment')) : model;
  const buttons = games.map(({ game, common }) => {
    const content = `<img src="${escape(prefix + game.image)}" width="32" height="32" alt="">${escape(game.compact || game.name)}`;
    if (equipmentGame) {
      const href = common.find(tool => tool.module === 'equipment').href;
      return `<a href="${escape(prefix + href)}" data-equipment-game="${game.id}" aria-label="${escape(game.name)}"${game.id === equipmentGame ? ' aria-current="page"' : ''}>${content}</a>`;
    }
    return `<button type="button" data-directory-game="${game.id}" aria-label="${escape(game.name)}" aria-controls="tools-${game.id}" aria-pressed="false">${content}</button>`;
  });
  return `<div class="draw-switch game-picker" style="--games:${games.length}" role="group" aria-label="게임 선택"${equipmentGame ? '' : ' data-directory-switch hidden'}>${buttons.join('')}</div>`;
}

function directoryContent(model, prefix, escape) {
  const panels = model.map(({ game, common, slots = common, extras }) => {
    const card = (tool, extra = false) =>
      `<a href="${escape(prefix + tool.href)}" data-directory-tool="${tool.id}" aria-label="${escape(game.name + ' ' + label(tool))}">
        <span class="tool-label">${escape(label(tool))}</span>${extra ? '' : `<span class="tool-short">${short[tool.module]}</span>`}
        <span class="tool-arrow" aria-hidden="true">↗</span>
        <small>${escape(hint(game, tool))}</small></a>`;
    return `<section id="tools-${game.id}" class="tool-panel" data-directory-panel="${game.id}" aria-label="${escape(game.name)} 도구">
      <h2><img src="${escape(prefix + game.image)}" alt="" width="28" height="28"><span>${escape(game.compact || game.name)}</span></h2>
      ${slots.map((tool,i) => tool ? card(tool) :
        `<span class="tool-unavailable"><span class="sr-only">${['가챠','장비','파티','재료'][i]} 미지원</span>—</span>`).join('')}
      ${extras.length ? `<div class="game-exclusives">${extras.map(tool => card(tool, true)).join('')}</div>` : ''}
    </section>`;
  });
  return `<div class="tool-browser" data-tool-browser>
    <div class="tool-heading"><h1>게임 도구</h1>
      <button type="button" data-tool-table aria-pressed="false" hidden>표로 보기</button>
    </div>
    ${gamePicker(model, prefix, escape)}
    <div class="directory-panels">${panels.join('')}</div>
  </div>`;
}

module.exports = { directoryModel, directoryContent, gamePicker, toolLabel: label };
