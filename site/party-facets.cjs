// Apply two independent filters to a published lineup. A role describes what
// a member does here, while a Zenless specialty is an attribute of the agent.
const reviewed = require('./party-facets.json');
const specialties = new Map(require('./zzz-agents.json').agents.map(a => [a.id, a.specialty]));
const unique = items => [...new Set(items.filter(Boolean))];

const byTactic = {
  '격파 + 지원':['그로기 연계'], '단조 · 예리·절상 지원':['예리·절상'], '이중 격파':['그로기 집중'],
  '무격파 2지원':['격파 없이 강화'], '3이상':['혼돈·변이'], '명파 · 관입 지원':['관입 피해'],
  '레미엘 하이퍼캐리':['레미엘 휘광 집중'], '결산 · 이중 격파':['결산','그로기 집중'],
};
const byTeam = {
  'guide-1091-1511-1581':['혼돈·변이','그로기 연계'],
  'guide-1411-1511-1561':['이상 축적','풍화·난류'],
  'guide-1121-1301-1481':['패링','여진 연계'],
  'guide-1121-1301-1391':['패링','여진 연계'],
  'guide-1311-1431-1571':['그로기 연계'],
  'guide-1071-1391-1431':['그로기 연계'],
  'aria-yuzuha':['응원 에너지','유즈하 교체'],
  angels:['응원 에너지','AOD 3인'],
};
function zenless(id, members, tag) {
  const traits = members.map(id => specialties.get(id));
  const kinds = unique(traits);
  const count = key => traits.filter(t => t === key).length;
  const shared = kinds.filter(t => count(t) > 1).map(t => t + ' ' + count(t) + '명');
  const pairs = [['격파','지원'],['격파','방어'],['지원','방어'],['단조','강공'],['강공','이상'],['명파','강공']];
  const pair = pairs.find(row => row.every(key => kinds.includes(key)));
  const structures = unique([...shared, pair?.join(' + '), ...kinds.map(t => t + ' 포함')]);
  const methods = byTeam[id] || byTactic[tag] || [tag];
  return { structures, methods, aliases:methods.includes('레미엘 휘광 집중') ? ['레미엘 하이퍼캐리'] : [] };
}
function facets(game, id, members, tag, roles = [], guide = '') {
  if (game === 'zzz') return zenless(id, members, tag);
  const record = game === 'hsr' ? reviewed.hsr.lineups[id] || reviewed.hsr.guides[guide] : reviewed[game]?.[id];
  const structure = game === 'silverpalace' ? (roles.includes('제압') ? '제압 후 교대' : '제압 전담 없음') : record?.structure;
  const methods = record?.methods || [tag];
  return {
    structures:unique([structure]), methods,
    ...(record?.aliases?.length && { aliases:record.aliases }),
    ...(record?.legacy && { legacy:record.legacy }),
    ...(record?.caution && { caution:record.caution }),
    ...(record?.note && { note:record.note }),
  };
}
function familyInfo(game, team, tag) {
  const row = reviewed[game]?.[team.id];
  const members = team.members.map(m => m.character.id);
  const roles = team.members.map(m => m.role);
  const fields = facets(game, team.id, members, tag, roles);
  // A condition (e.g. a specific investment) always remains scoped to its
  // source team. Identical leaders alone do not merge different mechanics.
  const mode = row?.family || (game === 'silverpalace' ? fields.structures[0] : '');
  const key = [tag, members[0], team.condition || '', mode].join('/');
  const priority = row?.priority ?? 10;
  return { ...fields, key, priority, title:row?.family };
}
function visibleMethods(methods) {
  return methods.filter(name => !methods.some(other => name !== other && other.includes(name)));
}
function displayTitle(game, name, lead, fields) {
  if (game === 'zzz') {
    if (fields.methods.includes('레미엘 휘광 집중')) return '레미엘 휘광 집중';
    if (fields.methods.includes('유즈하 교체')) return '아리아 · 유즈하 교체';
  }
  return name;
}
function filterValues(teams) {
  const uniqueValues = key => unique(teams.flatMap(t => t[key] || []));
  const structures = uniqueValues('structures');
  const methods = uniqueValues('methods');
  const main = ['하이퍼캐리','주력 + 보조 딜','복수 딜러','반응 중심','연계 중심'];
  const rank = s => main.includes(s) ? main.indexOf(s) : s.endsWith(' 포함') ? 10 : 5;
  structures.sort((a,b) => rank(a) - rank(b));
  methods.sort((a,b) => a.localeCompare(b, 'ko'));
  return { structures, methods };
}
function filterFields(teams, roster, escape, prefix) {
  const { structures, methods } = filterValues(teams);
  const options = labels => labels.map(text => '<option>' + escape(text) + '</option>').join('');
  const persons = [...roster].sort((a,b) => a.name.localeCompare(b.name,'ko')).map(({ id, name }) =>
    '<option value="' + escape(id) + '">' + escape(name) + '</option>').join('');
  const select = (key,title,placeholder,children) => '<label>' + title + '<select data-' + prefix + '-' + key + '><option value="">' + placeholder + '</option>' + children + '</select></label>';
  return select('structure','구성','전체',options(structures)) +
    select('strategy','전투 방식','전체',options(methods)) +
    select('exclude','임시 제외','없음',persons);
}
module.exports = { facets, familyInfo, filterFields, filterValues, displayTitle, visibleMethods };
