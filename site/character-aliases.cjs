'use strict';

// Short character names only. Tags such as ‘환락’ also describe many
// unrelated party members and must not count as a match on a name.
const aliases = {
  1001: ['삼칠이', '보존 삼칠이'],
  1224: ['삼칠이', '수렵 삼칠이', '검칠이'],
  1511: ['아하'],
  8002: ['파척자'],
  8004: ['보척자'],
  8006: ['화척자'],
  8008: ['기척자'],
  8010: ['환척자'],
};

const hsrAliases = id => Object.hasOwn(aliases,id) ? aliases[id] : [];
module.exports = { hsrAliases };
