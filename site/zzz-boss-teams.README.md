# 젠레스 존 제로 보스와 추천 편성

보스의 게임 카드 ID와 변형, 고정 상성·메인 스토리 보정, 육성 자료의 팀 참조 및 실제 이미지는 [보스·육성·이미지 등록](zzz-library.README.md)에 정리했습니다.

게임 버전, 한국 서버 판정 시각, 근거 자료는 [전용 데이터](zzz-boss-teams.json)에 있습니다. [조회 함수](zzz-boss-teams.cjs)는 캐릭터 상세와 보스 공략에서 같은 3인 편성을 반환합니다.

## 두 화면에서 조회하기

```js
const data = require('./site/zzz-boss-teams.json')
const { activeRotations, teamsForAgent, battleGuide, alternativesForTeam } = require('./site/zzz-boss-teams.cjs')

const active = activeRotations(data, '2026-12-02T01:19:56+09:00')
const assault = active.find(r => r.kind === 'deadly-assault')
const kusarikku = assault.battles.find(b => b.bossId === 'kusarikku')
const encounter = battleGuide(data, assault.id, kusarikku.id)

const fromBoss = encounter.recommendations.find(r => r.team.id === 'claret-sharp')
const fromAgent = teamsForAgent(data, '1611').find(t => t.id === 'claret-sharp')
// fromBoss.team === fromAgent. fromBoss.reason은 이 쿠사리쿠 전투의 추천 이유다.
const options = alternativesForTeam(data, fromAgent.id)
```

- 캐릭터 상세는 현재 에이전트를 포함하는 범용 3인 편성만 보여 줍니다. 회차 한정 편성도 조회하려면 `teamsForAgent(data, agentId, rotation.id)`를 사용합니다. 진행 중인 회차는 `activeRotations`로 확인합니다.
- 전투 상세의 `bossAffinity`는 해당 회차의 실제 보스 상성입니다. 시유의 `recommendedAttributes`와 `resistances`는 전투 전체의 표기입니다. 1~3지점에는 정예와 일반 적만 있는 전투도 있어 `bossId`가 `null`일 수 있습니다. `otherEnemies`는 동반 적 명단이며 소환 순서는 담지 않습니다.
- `effectMode`가 `choose-one`이면 이용자가 고르는 강습전 효과, `fixed`이면 해당 지점에 자동 적용되는 효과입니다. 시련·절망별 특수 규칙과 조작 점수는 전투의 `modifier`, `score`에 있습니다.
- 대체안의 `option.team.members`는 실제 등록된 세 자리와 순서를 그대로 반환합니다. 원본의 `slots`는 그 교체를 기록한 편성에서 달라지는 자리 번호(1~3)입니다. 예를 들어 세베리안·록시·수나는 2번만 노르마로 바꾸거나 2·3번을 다이아린·리나로 한꺼번에 바꿀 수 있습니다. 별개 선택지의 슬롯을 조합하지 않습니다.

## 새 회차와 파티 추가

개인 공략에서 같은 운용의 완성 편성은 `teamFamilies`에 대표 `primaryTeamId`와 `variantTeamIds`로 묶습니다. 각 후보는 원본 대표의 `alternatives`에서 실제로 바뀌는 한두 자리, 운용 조건과 근거를 연결합니다. 캐릭터 상세에서는 현재 에이전트가 포함된 편성만 남기고, 원본 대표가 빠지면 남은 후보 중 첫 번째를 대표로 삼습니다. 나머지 후보는 그 대표와 실제 기록의 자리 순서를 비교해 표시합니다. 두 명이 바뀌면 한 묶음으로, 한 명의 교체로 기존 멤버의 자리도 움직이면 변경 후 순서와 함께 보여 줍니다. 두 자리 이내에서 비교할 수 없는 편성은 별도 카드에 둡니다.

같은 지원 구성을 유지하고 주력만 고르는 화면은 `agentTeamChoices`에 `agentId`, `id`, `label`, 두 `branches`의 `teamId`와 `label`을 지정합니다. `nextTeamIds`는 선택기 바로 뒤에 둘 별도 편성입니다. 로빈은 선브링어 또는 클라렛에 록시·로빈을 붙인 격파 편성을 고릅니다. 선택을 바꾸면 해당 3인의 운용, 격파 대체, 근거가 함께 바뀝니다. 선브링어·클라렛·로빈 더블 단조는 고르는 두 팀에 섞지 않고 다음 카드에 둡니다.

빠른 지원 방향과 우측 에이전트의 속성 참조는 자리 순서에 따라 달라질 수 있습니다. 격파·지원, 더블 단조, 무격파 2지원처럼 운용이 달라지면 별도 대표로 둡니다. 사용률과 장비 계산에만 등장한 조합은 실전 추천과 대조합니다.

이전 회차에도 쓰던 팀의 최신 개인 공략 출처·순서 설명은 `guideSources`와 `guideFormationNote`에 둡니다. 회차 한정으로 먼저 등록한 3인을 일반 공략에서도 추천하면 그 행에 `generalGuide`로 별도 이름·운용·출처를 지정합니다. 회차 공략은 당시에 확인한 세 명, 근거, 교체만 유지합니다. 같은 날 새로 확인한 출처에는 KST 시각까지 기록하세요. [개인 공략과 회차 분리 검증](../site.zzz-recommendation-views.test.cjs)

1. 한국 공식 업데이트·채널 공지로 개방 여부를 확인하고 당기 전투 화면이나 플레이 기록에서 상대와 효과를 대조합니다. 출처를 `sources`에 등록하고 URL, 적용 버전 또는 회차, KST 확인일을 적습니다. `verifiedAt`에는 실제 판정 시각과 `+09:00`을 씁니다.
2. `bosses`에서 같은 변형을 먼저 찾습니다. 고유 대응, 약점, 내성은 보스에 둡니다. 확인된 내성 없음은 빈 배열, 고정 상성을 확인할 수 없으면 `null`과 `affinityNote`를 사용합니다. 기수별 상성 변경은 전투의 `affinity`로 기록합니다.
3. `rotations`에 회차를, 그 안의 `battles`에 난이도·순번 또는 지점·전후반·방을 추가합니다. 일정표에 같은 회차가 있으면 해당 ID와 시각을 사용합니다. 시작 시각은 포함하고 종료 시각은 제외합니다. 효과 ID는 해당 회차 안에서만 참조합니다.
4. `teams`에 세 게임 ID 조합이 이미 있으면 기존 ID를 재사용합니다. 신규 조합에는 슬롯 순서와 역할, 운용 근거, 출처를 적습니다. `general`은 범용, `rotation`은 `rotationId`에 지정된 회차 한정입니다. 이격은 각각의 게임 ID로 조회합니다. 방부가 중요한 경우 `bangboo`에 이름과 구체적인 발동 조건, 출처를 추가합니다.
5. 대체안도 완성된 3인 편성으로 한 번만 등록하고 `alternatives`에서 해당 ID, 바뀌는 자리와 채택 조건을 연결합니다. 전투에서는 `recommendations`에 파티 ID와 이유 한 줄을 적습니다. 실전 기록은 `clear`, 해당 전투 공략은 `guide`로 표시하고 직접 근거를 연결합니다. `interaction`은 전투 효과와 파티 원문 스킬을 대조한 추천이며 양쪽 출처를 함께 읽습니다.

## 검증

```sh
npm run test:zzz-boss-teams
npm run build && npm test
```

검사는 병합된 [한국 서버 도감](zzz-agents.json)의 실제 ID를 읽습니다. 범용 편성의 `generalVerifiedAt`과 보스·회차 자료의 `verifiedAt`을 구분합니다. 예고 에이전트는 획득 전까지 범용·회차 편성에 들어갈 수 없습니다. 당일 출시가 있다면 공식 채널이 실제로 열린 KST 시각을 확인하고, 데이터의 `openingsOnCutoffDate`에 `agentId`, `at`, `sources`를 적습니다.

[원본 검사](../site.zzz-boss-teams.test.cjs)는 참조와 출처, 출시 명단 전체의 범용 연결, 순서를 바꾼 중복 편성, 대체 묶음, 회차 전환 경계를 검사합니다. 당일 점검 뒤 확인한 도감에 날짜만 적힌 신규 ID는 더 이른 시각의 출시 근거로 쓰지 않습니다. 회차를 추가할 때는 실제 지점 배치, 전후반·세 방에 서로 겹치지 않는 출전 예시, 종료 직전과 직후도 회귀 사례로 남깁니다.

[개인 상세 검사](../site.zzz-recommendation-views.test.cjs)는 전체 출시 에이전트에서 기본·대체 편성의 현재 에이전트, 실제 자리 순서와 근거를 확인합니다. 로빈의 주력 선택과 더블 단조 분리, 과거 보스 회차의 기존 편성과 근거도 확인합니다.
