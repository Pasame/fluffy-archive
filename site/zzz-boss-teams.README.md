# 젠레스 존 제로 보스와 추천 편성

보스의 게임 카드 ID와 변형, 고정 상성·메인 스토리 보정, 육성 자료의 팀 참조 및 실제 이미지는 [보스·육성·이미지 등록](zzz-library.README.md)에 정리했습니다.

기본 편성과 과거 회차는 [전투 원본](zzz-boss-teams.json), 3.4의 새 보스·출현 이력·회차별 실제 상성은 [보스 도감 자료](zzz-boss-atlas-rotations.json)에 기록합니다. [통합 조회](zzz-recommendation-data.cjs)가 두 원본을 연결합니다. 방부는 [게임 효과·조건](zzz-bangboo.json)을 선택한 세 명에게 대조합니다.

## 두 화면에서 조회하기

현재 회차의 방만 첫 줄에 표시합니다. 종료된 방의 링크에서는 회차와 기한을 유지하며 과거 추천과 일반 편성의 출처를 구분합니다. 방이 없는 회차에 새 3파티 편성 버튼을 표시하지 않습니다. 지난 보유 방부는 현행 추천과 따로 관리합니다.

휴대폰에서는 시유 세 방과 시련 세 방·절망을 두 줄로 구분합니다. 지난 추천은 `?mode=trial&round=회차ID&battle=전투ID&owned=0#zzz-room-planner`처럼 연결합니다. `round`는 종료된 회차, `battle`은 그 회차의 방을 가리킵니다. `owned=0`은 보유 필터를 강제하지 않습니다. 이전 회차에서 잠근 자리와 현재 편성은 따로 유지합니다.

[회차 전환 검사](../qa/zzz-recommendations.cjs)에서 12월 18일 강습 전환과 12월 25일 시유 전환을 확인합니다. 시유 1~4지점 전·후반과 5지점 세 방을 기록하고, 현재 보스와 세 방 편성에는 5지점만 연결합니다. 실전 기록(`clear`)과 효과·스킬 대조(`interaction`)는 방별로 구분합니다.

`end`는 다음 회차가 시작될 수 있는 첫 시각입니다. 달력·보스 상세·편성의 기간 표시는 마지막 유효 분까지입니다. 예를 들어 2027년 1월 8일 05시 교체라면 원본은 05:00을 유지하고 화면에는 04:59까지로 표시합니다. 이전 회차의 링크는 보존합니다.

육성에서 편성을 바꾸면 `zzz:formation-change`로 재료 선택도 다시 채웁니다. 레미엘 직접 선택은 `zzz:formation-manual-change`의 세 명만 별도로 사용하며 두 동료 중 한 자리를 비우면 미리보기를 제거합니다. [편성 왕복 검사](../qa/formation-journeys.cjs)와 [회차 검사](../qa/endgame-upgrades.cjs)를 함께 확인합니다.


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

## 개인 추천 편성

[편성 분류](zzz-formation-catalog.cjs)는 권장 카드와 실제 등록된 대체 3인을 운용별로 묶습니다. 개인 상세에는 현재 에이전트가 고정된 선택 한 장을 표시합니다. 한 자리를 고른 뒤에는 그 선택과 함께 등록된 동료만 제공합니다. 여러 자리를 함께 바꾸는 후보는 한 묶음입니다. 소스가 서로 다른 후보를 섞어 편성을 만들지 않습니다.

같은 운용을 원본에서 잇는 경우 `teamFamilies`에 `primaryTeamId`와 `variantTeamIds`를 지정합니다. 원본 대표의 `alternatives`에는 정확한 교체 자리, 조건, 근거를 연결합니다. 현재 에이전트가 원본 대표에 없으면 그 에이전트가 실제로 들어가는 편성에서 시작하며, 후보 변경 시 그 3인의 배치 순서를 유지합니다. 다른 운용이나 한두 슬롯으로 비교할 수 없는 편성은 별개로 등록합니다.

운용 미리보기는 선택한 세 명의 실제 순서를 따릅니다. 한 자리 후보가 한 명이면 즉시 교체하고, 여러 명이면 해당 얼굴 아래에 역할과 [추가 능력](zzz-additional-abilities.README.md) 충족 수를 표시합니다. 다른 두 자리와 현재 에이전트는 고정합니다. 두 자리 이상이나 순서까지 바뀌는 후보는 편성 아래에서 변경 전후를 비교합니다. 프로필에서 동료 얼굴을 누르면 `formation`으로 같은 편성 ID를 넘깁니다. 보스 회차 기록은 일반 편성으로 자동 변환하지 않습니다.

[자리 안내](zzz-formation-seat-notes.cjs)는 스킬 원문에서 확인한 앞·뒤 방향을 실제 세 명의 순서에 적용합니다. 1번의 앞자리는 3번, 3번의 뒷자리는 1번입니다. 기본 카드에는 효과와 현재 대상을 짧게 표시하고 발동 조건과 원문은 접힌 운용 안내에 둡니다. 조건부 잠재력과 레미엘의 루멘처럼 기존에 별도 표시하는 효과를 확인하세요. [자리·조건 검증](../tests/site.zzz-formation-seat-notes.test.cjs)

| 운용 사례 | 추천에서 나누는 기준 |
| --- | --- |
| 레미엘 | **풍화·난류**는 벨리나를 고정합니다. **혼돈·변이**는 속성 이상을 잇는 실제 조합을 모으고, 다른 이상 둘을 쓰는 경우와 미야비·남궁우의 두 이상 편성은 조건을 따로 표시합니다. **레미엘 휘광 집중**은 남궁우·유즈하와의 고투자 실전 기록이며 레미엘의 추가 능력이 꺼집니다. 루멘 대상은 실제 배치의 다음 자리입니다. 다른 이상 두 명을 직접 고르면 추가 능력과 방부 조건만 확인합니다. |
| 서포터·격파 | 범용으로 여러 주력과 쓰는 에이전트는 실제 등록된 딜러와 그 조합의 동료를 선택합니다. 로빈의 주력 단조 선택은 **더블 단조**, **무격파 2지원**과 다릅니다. 엽빛나의 장막 공급·궁극기 연계와 세베리안의 여러 격파 운용은 개별 키트 조건을 밝혀 구분하고 특정 동료를 필수로 일반화하지 않습니다. |

[선택기](zzz-formation-selector.js)는 `?formation=<편성ID>#recommended-teams`를 읽습니다. `agentTeamChoices`의 로빈 주력 선택은 기존 경로를 보존하지만 새 개인 추천을 두 가지로 제한하지 않습니다. 추천 출처는 그 3인 또는 그 자리를 직접 확인할 수 있는 편성표·공략·실전 기록을 우선 사용합니다. 사용률, 장비 계산, 개별 키트로만 확인한 조합은 직접 근거와 구분합니다.

## 새 회차와 파티 추가

[보스 도감 자료](zzz-boss-atlas-rotations.json)는 전체 확인 시각과 각 `rotations[].verifiedAt`을 구분합니다. 새 회차를 넣을 때는 전체와 해당 회차의 시각만 갱신합니다. 예전 회차의 캐릭터와 교체 후보, 출처는 해당 회차의 확인 시각까지만 인정합니다. 회차별 값이 없는 기존 파일은 전체 확인 시각을 따릅니다.

3.4 제2기 위험한 강습전은 `zzz-34-deadly-assault-20261218`로 [일정](calendar.json)과 연결합니다. 시련 3의 기르타블리르(40006)와 절망의 융합·퇴행 변종(40014)은 서로 다른 카드입니다. 절망의 불·전기 약점은 해당 회차에만 둡니다.

이전 회차에도 쓰던 팀의 최신 개인 공략 출처·순서 설명은 `guideSources`와 `guideFormationNote`에 둡니다. 회차 한정으로 먼저 등록한 3인을 일반 공략에서도 추천하면 그 행에 `generalGuide`로 별도 이름·운용·출처를 지정합니다. 회차 공략은 당시에 확인한 세 명, 근거, 교체만 유지합니다. 같은 날 새로 확인한 출처에는 KST 시각까지 기록하세요. [개인 공략과 회차 분리 검증](../tests/site.zzz-recommendation-views.test.cjs)

1. 한국 공식 업데이트·채널 공지로 개방 여부를 확인하고 당기 전투 화면이나 플레이 기록에서 상대와 효과를 대조합니다. 출처를 `sources`에 등록하고 URL, 적용 버전 또는 회차, KST 확인일을 적습니다. `verifiedAt`에는 실제 판정 시각과 `+09:00`을 씁니다.
2. `bosses`에서 같은 변형을 먼저 찾습니다. 고유 대응, 약점, 내성은 보스에 둡니다. 확인된 내성 없음은 빈 배열, 고정 상성을 확인할 수 없으면 `null`과 `affinityNote`를 사용합니다. 기수별 상성 변경은 전투의 `affinity`로 기록합니다.
3. `rotations`에 회차를, 그 안의 `battles`에 난이도·순번 또는 지점·전후반·방을 추가합니다. 일정표에 같은 회차가 있으면 해당 ID와 시각을 사용합니다. 시작 시각은 포함하고 종료 시각은 제외합니다. 효과 ID는 해당 회차 안에서만 참조합니다.
4. `teams`에 세 게임 ID 조합이 이미 있으면 기존 ID를 재사용합니다. 신규 조합에는 슬롯 순서와 역할, 운용 근거, 출처를 적습니다. `general`은 범용, `rotation`은 `rotationId`에 지정된 회차 한정입니다. 이격은 각각의 게임 ID로 조회합니다. 방부가 중요한 경우 `bangboo`에 이름과 구체적인 발동 조건, 출처를 추가합니다.
5. 대체안도 완성된 3인 편성으로 한 번만 등록하고 `alternatives`에서 해당 ID, 바뀌는 자리와 채택 조건을 연결합니다. 전투에서는 `recommendations`에 파티 ID와 이유 한 줄을 적습니다. 실전 기록은 `clear`, 해당 전투 공략은 `guide`로 표시하고 직접 근거를 연결합니다. `interaction`은 전투 효과와 파티 원문 스킬을 대조한 추천이며 양쪽 출처를 함께 읽습니다.

## 검증

```sh
npm run test:zzz-boss-teams
npm run build && npm test
node qa/formation-journeys.cjs
node qa/field-guide.cjs
```

검사는 병합된 [한국 서버 도감](zzz-agents.json)의 실제 ID를 읽습니다. 범용 편성의 `generalVerifiedAt`과 보스·회차 자료의 `verifiedAt`을 구분합니다. 예고 에이전트는 획득 전까지 범용·회차 편성에 들어갈 수 없습니다. 당일 출시가 있다면 공식 채널이 실제로 열린 KST 시각을 확인하고, 데이터의 `openingsOnCutoffDate`에 `agentId`, `at`, `sources`를 적습니다.

[원본 검사](../tests/site.zzz-boss-teams.test.cjs)는 참조와 출처, 출시 명단 전체의 범용 연결, 순서를 바꾼 중복 편성, 대체 묶음, 회차 전환 경계를 검사합니다. 당일 점검 뒤 확인한 도감에 날짜만 적힌 신규 ID는 더 이른 시각의 출시 근거로 쓰지 않습니다. 회차를 추가할 때는 실제 지점 배치, 전후반·세 방에 서로 겹치지 않는 출전 예시, 종료 직전과 직후도 회귀 사례로 남깁니다.

[개인 상세 검사](../tests/site.zzz-recommendation-views.test.cjs)와 [편성 분류 검사](../tests/site.zzz-formation-catalog.test.cjs)는 현재 에이전트, 실제 자리 순서와 근거, 운용 분리, 과거 보스 회차 보존을 확인합니다. [브라우저 검증](../qa/formation-journeys.cjs)은 로컬 빌드를 기본으로 열며, 홈 URL을 추가하면 그 주소에서 검색 복귀, 보스 변형, 레미엘 추천 딥링크와 별도의 직접 선택을 확인합니다.
