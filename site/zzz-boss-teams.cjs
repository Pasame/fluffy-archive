const { stamp, kstDate } = require('./calendar-window.js')

// 회차 전환은 원본 end에 일어난다. 기간에는 달력과 같은 마지막 유효 분을 쓴다.
function lastPlayableMinute(end) {
  const last = kstDate(stamp(end) - 1).toISOString()
  return end.length === 10 ? last.slice(0, 10) : last.slice(0, 16) + ':00+09:00'
}

// Both guides resolve IDs against the same published trios.
function activeRotations(data, at) {
  const time = new Date(at).getTime()
  return data.rotations.filter(({ start, end }) => Date.parse(start) <= time && time < Date.parse(end))
}

function generalTeam(team) {
  if (team.scope === 'general') return team
  if (!team.generalGuide) return undefined
  const { name, rationale, sources, formationNote, alternatives } = team.generalGuide
  return { id: team.id, scope: 'general', members: team.members, name, rationale, sources,
    ...(formationNote && { guideFormationNote: formationNote }), ...(alternatives && { alternatives }) }
}

function teamsForAgent(data, agentId, rotationId) {
  const pool = rotationId
    ? data.teams.filter(team => team.scope === 'general' || team.rotationId === rotationId)
    : data.teams.map(generalTeam).filter(Boolean)
  return pool.filter(team => team.members.some(member => member.agentId === agentId))
}

function alternativesForTeam(data, teamId) {
  const team = data.teams.find(item => item.id === teamId)
  return (team?.alternatives ?? []).map(({ teamId, ...option }) => ({
    ...option,
    team: data.teams.find(item => item.id === teamId)
  }))
}

function changedTeamSlots(from, to) {
  return from.flatMap(({ agentId }, index) => agentId === to[index]?.agentId ? [] : [index + 1])
}

function battleGuide(data, rotationId, battleId) {
  const rotation = data.rotations.find(item => item.id === rotationId)
  const battle = rotation?.battles.find(item => item.id === battleId)
  if (!battle) return null
  const boss = data.bosses.find(item => item.id === battle.bossId) ?? null
  const bossAffinity = battle.affinity ?? (boss && { weaknesses: boss.weaknesses, resistances: boss.resistances })
  return {
    battle, boss, bossAffinity,
    effects: battle.effectIds.map(id => rotation.effects.find(effect => effect.id === id)),
    recommendations: battle.recommendations.map(({ teamId, ...link }) => ({
      ...link,
      team: data.teams.find(team => team.id === teamId)
    }))
  }
}

module.exports = { activeRotations, generalTeam, teamsForAgent, alternativesForTeam, changedTeamSlots, battleGuide, lastPlayableMinute }
