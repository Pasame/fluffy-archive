const { TYPES } = require('./calendar.js');

function backupPanel({ games, tools, docs, announcements, bangbooEntries, codes, escape, draw,
  materials, materialBackupRules, events, ahaVersion, plannerVersion }) {
  const entries = games.map(({ id, name }) => {
    const roster = tools.find(t => t.game === id && t.partyData)?.partyData.roster;
    return [id, {
      people: (roster || []).map(person => person.id),
      materials: materialBackupRules(materials[id]), draw: draw[id],
      codes: codes.filter(code => code.game === id).map(code => code.code),
      name,
    }];
  });
  const rules = {
    announcements, games: Object.fromEntries(entries), bangboos: bangbooEntries.map(v => v.id),
    types: Object.keys(TYPES),
    events: Object.fromEntries(events.map(e => [e.id, [e.game, e.type, Boolean(e.redemptionEnd || e.rewards?.length)]])),
    parties: Object.fromEntries(docs.filter(d => d.game === 'hsr' && d.party).map(d => [d.id,d.party.members.map(m => m.id)])),
    modules: ['../engine.js?v='+ahaVersion[0], '../state.js?v='+ahaVersion[1], '../site/team-planner.js?v='+plannerVersion],
  };
  return '<details class="archive-backup" data-archive-backup><summary>내 자료 백업·복원</summary>' +
    '<div class="backup-controls"><label>게임<select data-backup-game><option value="">전체 게임</option>' +
    games.map(g => '<option value="'+escape(g.id)+'">'+escape(g.name)+'</option>').join('')+'</select></label>' +
    '<div data-backup-choices></div></div>' +
    '<div class="backup-actions"><button type="button" data-backup-export>선택한 자료 저장</button>' +
    '<button type="button" data-backup-open>파일 불러오기</button><input data-backup-file type="file" accept=".json,application/json" hidden></div>' +
    '<small>이 기기에 저장한 자료만 포함됩니다. 탭에서만 쓰는 임시 편성은 제외됩니다.</small>' +
    '<div data-backup-preview hidden></div><output role="status" aria-live="polite"></output>' +
    '<script type="application/json" data-backup-rules>'+JSON.stringify(rules).replace(/</g,'\\u003c')+'</script></details>';
}
module.exports = { backupPanel };
