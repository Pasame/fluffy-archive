# 일정·리딤·신규 캐릭터 갱신 지침

처음 맡는 작업이라면 **변경할 게임과 항목을 정한 뒤 해당 행만** 따라가세요. 같은 버전의 픽업·방송·리딤도 개방 시각과 마감이 각각 다릅니다.

| 요청 | 먼저 수정할 원본 | 함께 확인할 곳 |
| --- | --- | --- |
| [일정·픽업](#일정과-픽업) | [일정](../site/calendar.json) | [픽업](../site/calendar-pickups.json) · [회차](../site/endgame.json) · [세부 규칙](../site/calendar.README.md) |
| [리딤](#리딤코드) | [리딤코드](../site/redeem-codes.json) | 방송 코드라면 일정의 `redemptionEnd`와 보상 합계 |
| [플레이어블 예고·출시](#신규-캐릭터) | [스타레일](../site/content.json) · [젠레스](../site/zzz-agents.json) · [나머지 네 게임](../site/game-catalogs) | [도감 작성 기준](character-guides.md) · [출시 후 확인](#출시-전환) |

게임 ID는 붕괴: 스타레일 `hsr`, 젠레스 존 제로 `zzz`, 원신 `genshin`, 이환 `nte`, 명조 `wuwa`, 실버 팰리스 `silverpalace`입니다. 화면의 약칭과 파일 이름을 구분하세요.

## 작업 시작

1. 저장소 루트에서 `git status --short --branch`, `git fetch origin`, `gh pr list --repo Pasame/fluffy-archive --state open`을 실행합니다. 최신 `origin/main`에서 `codex/<주제>` 브랜치를 만드세요. 기존 변경이 있으면 [별도 작업 폴더](../DEVELOPMENT.md#작업-시작)를 사용합니다.
2. 다른 PR과 **같은 항목이나 공통 형식**이 겹치면 조율합니다. 파일이 같아도 다른 항목은 편집할 수 있습니다. 사용자가 맡긴 범위 밖의 데이터는 그대로 둡니다.
3. [자료 출처](sources.md)에서 기존 기록을 찾고 한국 서버 공식 공지·방송·인게임 안내를 다시 확인합니다. 게시일, 서버, 적용 버전, 실제 개방 시각, 마감을 구별하세요. 검색 결과 요약·유출·과거 주기만으로 확정하지 않습니다.
4. 같은 게임·버전의 유사 항목 하나를 열어 형식을 확인합니다. ID와 별칭으로 중복을 찾고 정정·연장은 기존 ID를 유지합니다. 새 회차는 새 ID를 씁니다. 원문 URL과 필요한 조건은 해당 원본에 남기고, 확인한 범위의 기준일만 실제 확인일로 바꿉니다. 일부 게임만 확인했으면 보고에 구분하세요.

출처 형식도 원본에 맞춥니다. 일정은 `sourceLabel`·`sourceUrl`, 리딤의 `sources`와 젠레스 획득 공지의 `releaseSources`는 URL 배열, 캐릭터 가이드의 `sources`는 `{ "label": "…", "url": "…" }` 배열입니다.

<details>
<summary>큰 JSON에서 참고할 항목 하나만 읽기</summary>

루트에서 실행하는 읽기 전용 예시입니다. 아래 ID는 과거 사례입니다. 새 항목의 날짜·등급·출처는 다시 확인하세요.

```sh
node -p "require('./site/calendar.json').events.find(e => e.id === 'hsr-48-preview')"
node -p "require('./site/calendar-pickups.json')['zzz-34-kafka']"
node -p "require('./site/redeem-codes.json').codes.find(c => c.game === 'hsr' && c.code === 'HT4DV8SBYFTB')"
node -p "require('./site/content.json').find(d => d.id === 'hsr-firefly-afterflare')"
node -p "require('./site/zzz-agents.json').announced.find(a => a.id === 'cecilia')"
node -p "require('./site/game-catalogs/wuwa.json').characters.find(c => c.id === 'anna')"
```

</details>

## 일정과 픽업

- `calendar.json`의 `events`에 `id`, `game`, `type`, `title`, `start`, 종료 방식, `sourceLabel`, `sourceUrl`, `rewards`를 넣습니다. 보상이 없으면 `[]`, 수량 미확인은 `quantity: null`입니다. 버전이 확인되면 `version`도 넣습니다. [분류와 시간 규칙](../site/calendar.README.md)을 먼저 확인하세요.
- 종료는 `end`, `instant: true`, `endUnknown: true` 중 하나를 사용합니다. **확정된 마지막 유효 시각과 다음 순간**을 구분하세요. 참여·구매·웹 구매·수령 마감을 합치지 않습니다.
- `type: "gacha"`에서 **5성은 숫자 `5`, S급은 문자열 `"S"`**로 기록합니다. 등급을 확인한 대상이 있을 때만 `calendar-pickups.json`에 일정 ID를 키로 추가합니다. 대상이 없는 경품형 뽑기는 `rewards`만 두세요. [게임별 초상 연결](../site/calendar.README.md#픽업과-회차-연결)을 확인합니다. 4성·A급 확률업은 제목과 픽업 목록에서 제외하되 도감·가챠 환급 풀·일반 보상에는 유지합니다.
- 버전이 바뀌면 같은 파일의 `versionTimeline[게임ID]`도 시작순으로 확인합니다. 엔드 콘텐츠는 [회차 원본](../site/endgame.json)과 동일한 일정 ID를 사용합니다. 젠레스는 [보스 회차와 지점](../site/zzz-boss-teams.README.md)도 확인합니다.
- 스타레일 공략이 추천하는 속성은 `rooms[].recommendedTypes`, 실제 적 약점은 `rooms[].weaknesses`입니다. 개방 전 편성은 회차 설명에 명시하고, 개방 후 실전 자료와 대조합니다. [회차 화면 검사](../qa/endgame-journeys.cjs)에서 달력 → 회차 → 보스·편성 연결과 교체 시각 양쪽을 확인합니다.
- 같은 기한의 여러 공지는 ID별로 남깁니다. 묶기와 마감순 정렬은 화면이 담당합니다. 기한이 지났다는 이유로 원본을 일괄 삭제하지 마세요. 과거 기간 검증·공유 링크·달력 UID·백업에서 참조합니다.

### 같은 공지의 마감 입력 예시

| 공지 해석 | 일정 `end` 또는 수령 `redemptionEnd` | 리딤 `validThrough` |
| --- | --- | --- |
| 12월 14일 01:00 정각부터 교환 불가 | `2026-12-14T01:00:00+09:00` | `2026-12-14T00:59:59+09:00` |
| 한국 달력 12월 14일 하루까지 유효 | `2026-12-15` | `2026-12-14` |

첫 행의 실제 대조 사례는 `hsr-48-preview`와 `HT4DV8SBYFTB`입니다. 방송 자체는 시작만 있는 `instant`이고 쿠폰 마감은 `redemptionEnd`에 둡니다. 날짜만 나온 공지에 임의 시각을 붙이지 마세요. UTC+8은 한국 시간보다 1시간 느립니다. 자정을 넘으면 날짜도 바뀝니다.

## 리딤코드

`codes`에서 게임과 원문 코드로 먼저 검색합니다. 대소문자는 원문 그대로 유지하고 앞뒤 공백은 제거합니다. 공개 배포 코드만 등록하고 개인 쿠폰·로그인 정보·개인용 링크는 기록하지 않습니다.

| 확인한 내용 | `availability` | `validThrough` |
| --- | --- | --- |
| 마지막 교환 일자 또는 초 | `date-limited` | 한국 날짜 또는 시간대가 있는 마지막 유효 초 |
| 마감 미공개 | `no-published-deadline` | 생략 · 화면에 `~??/??` |
| 초기부터 현재까지 상시 배포 확인 | `permanent` | 생략 · 화면에 `~영구` |

- `game`, `code`, `availability`, `sources`에 직접 근거를 넣습니다. 이전의 `validThrough: null`은 빈 값으로 읽습니다. 영구 코드를 추가하려면 [영구 목록 검증](../tests/site.test.cjs)의 `permanentCodes`도 근거와 함께 재검토합니다.
- 공식 개시가 있으면 `validFrom`에 초와 시간대를 넣습니다. 서버·계정·수량 제한은 `region`, `condition`, `deadlineNote`로 구분합니다. `redeemUrl`은 공식 웹 교환 주소와 `code` 매개변수가 일치할 때만 둡니다. 보상 수량과 그림은 확인한 것만 넣습니다.
- 방송 코드 여러 개의 기한이 같으면 각각 기록하고 합계를 방송 보상과 대조합니다. 같은 재화를 가챠 계산기에 중복 반영하지 않습니다. 자료 간 유효성이 충돌하면 근거를 보고하고 재배포 확인 전에는 재활성화하지 마세요. 직접 교환하지 않았다면 성공으로 보고하지 않습니다.

## 신규 캐릭터

**플레이어블 공식 발표 → 획득 예정 → 한국 서버 개방**을 구분하세요. 스토리 등장이나 방송에 모습만 나온 인물은 보류합니다. 확인할 수 없는 필수 정보가 있으면 해당 등록을 보류하고 이유를 남깁니다.

| 자료실 | 예고 등록 | 실제 출시 |
| --- | --- | --- |
| 스타레일 | [본문](../site/content.json)의 `kind: "character"`와 `upcoming`에 이름·버전·속성·운명의 길·성급·`characterId`를 넣습니다. [초상](../site/assets-manifest.json)은 캐릭터 ID, [스킬](../site/skill-guides/hsr.json)은 가이드 ID로 연결합니다. 예고의 `skills`와 `flows`는 빈 배열입니다. | 기존 가이드 ID를 유지하며 `upcoming`을 제거합니다. [프로필](../site/profiles.json), [명단](../site/hsr-roster.json), [출시일](../site/hsr-release-order.json), 스킬·편성·그림을 실제 ID로 맞춥니다. |
| 젠레스 | 공개만 됐으면 [명단](../site/zzz-agents.json)의 `announced`와 [그림](../site/zzz-catalog-assets.json)의 `announcedAgents`를 사용합니다. 첫 획득 시각과 실제 ID가 확정되면 `agents`와 [출시 공지](../site/zzz-agent-releases.json)의 `upcoming`으로 옮깁니다. | 공지의 `releases`로 옮기고 미출시 표기를 해제합니다. [세 단계별 갱신 대상](../DEVELOPMENT.md#젠레스-에이전트-추가)에 따라 스킬·능력·육성·편성을 맞춥니다. |
| 원신·이환·명조·실팰 | `site/game-catalogs/<게임ID>.json`의 `characters`에 `releaseStatus: "upcoming"`을 넣고 발표된 값만 채웁니다. [게임별 그림](../site/catalog-assets)과 [도감 규칙](character-guides.md)을 대조합니다. | 미출시 표시를 제거하고 `released`와 분류·실제 세팅·운용을 확인합니다. 실팰은 미출시가 먼저이며 같은 날 출시한 캐릭터 사이에서만 한정을 앞에 둡니다. |

### 출시 전환

픽업의 캐릭터와 전용 장비를 각각 눌러 동일한 육성 페이지와 해당 장비로 연결되는지 확인합니다. 같은 동료가 여러 편성에 있으면 전체 편성 링크에서 네 자리가 모두 복원되는지도 확인합니다. 기존 예고 캐릭터를 대상으로 하던 검색 검사는 실제 출시 후 경로와 다음 예고 경로를 나눠 검증합니다.

- 이름이 같아도 다른 게임·다른 전투 형태는 별도 ID입니다. 새 항목을 중복 생성하지 마세요. 예고용 ID가 바뀌면 기존 상세 URL, 검색, 즐겨찾기, [백업 허용 경로](../site/archive-backup.cjs)와 구 링크의 복귀도 검증합니다.
- [육성 재료](../site/materials.json)의 `characters`는 출시 명단과 일치해야 합니다. [환급 규칙](../site/draw-rules.json), 픽업 초상, 추천 편성, 장비 역검색, [파티 분류](../site/party-categories.json)에서 해당 캐릭터를 참조하는지 확인합니다. 미출시를 실전 편성이나 보유 명단에 먼저 넣지 않습니다.
- 스탯은 세팅별 **권장 / 종결**만 사용합니다. 임의 보간하지 말고 미확인 값은 비워 둡니다. [스탯 조건과 확인표](../DEVELOPMENT.md#스탯과-출처)를 확인합니다. 장비·수치·편성이 실제 바뀌었다면 [공략 변경점](../DEVELOPMENT.md#공개-자료실-검수)도 점검합니다.

### 새 캐릭터가 기존 검사에서 막힐 때

먼저 공식 명단과 기존 데이터를 대조합니다. 아래처럼 특정 버전의 표본을 고정한 검사는 기존 캐릭터의 확인값을 보존하고 새 캐릭터를 별도로 검증하세요.

- 스타레일의 [예고 목록](../tests/site.test.cjs)은 `preview50`과 4.8의 출시일·광추를 따로 검사합니다. 새 예고에 이전 출시일이나 광추를 복사하지 않습니다.
- 젠레스의 [발표일·인원](../tests/site.zzz-agents.test.cjs), [프리뷰 세팅](../tests/site.zzz-library.test.cjs), [스킬](../tests/site.skill-guides.test.cjs), [추가 능력](../tests/site.zzz-abilities.test.cjs)에는 고정 사례가 있습니다. 예를 들어 카프카의 개방 시각과 디스크 두 세트는 카프카 전용입니다. 새 예고에 공통 적용되면 해당 조건을 캐릭터 ID별로 분리합니다.

## 완료 전 검증

픽업 장비는 일러스트와 같은 게임의 역검색 ID·이름, 계산기의 목표와 마감 시각을 확인합니다. 신규 별칭은 [공통 별칭](../site/character-aliases.cjs)에 등록하고 초성 충돌과 재료 검색을 같이 확인합니다. 엔드 콘텐츠 일정은 [회차](../site/endgame.json)와 ID·기간을 맞춰 홈 일정에서 같은 회차·모드로 열리는지 검사합니다.

저장소 루트에서 아래 순서로 실행합니다. 한 단계가 실패하면 원인을 고치고 다시 실행합니다. Node.js 22가 CI 기준입니다.

```sh
npm run check:content
node qa/time-boundaries.cjs
npm run build
npm test
```

- 첫 명령은 원본만 읽습니다. 두 번째 명령의 6주 공백은 추가 조사 후보입니다. 공백을 채우려고 지난 회차를 연장하지 마세요. 그림을 추가·교체했다면 [미리보기 재생성](../DEVELOPMENT.md#작은-이미지와-원본-관리) 절차를 따릅니다.
- `index.html`, `games/`, `guides/`, `search/`, `tools/` 아래 생성 HTML, `sitemap.xml`, `site/*.generated.js`는 직접 고치지 않습니다. 빌드 뒤 원본·생성물·새 이미지가 함께 변경됐는지 확인하세요. 과거 경계 검사를 삭제하거나 실패한 기대값만 바꾸지 않습니다.

| 변경 | 확인할 경로 | 브라우저 검사 |
| --- | --- | --- |
| 일정 | 홈 목록·막대 → 개별 공유 → 검색. 시작 직전과 직후, 마감 직전과 정각, 필터·보상·픽업 얼굴 확인 | `node qa/findability.cjs` |
| 리딤 | 게임별 한 줄·기한·보상·코드만 복사. 기준일 정오 밖에서 열리는 코드는 실제 시작·종료 시각도 따로 확인 | `node qa/redeem-games.cjs` |
| 캐릭터 | 이름·초성·별칭 → 필터 → 상세 → 세팅·파티 → 목록 복귀. 미출시 포함 전후와 출시 후 재료·장비 연결 확인 | 스타레일·젠레스 `node qa/game-catalog-atlas.cjs`, 나머지 `node qa/registered-catalog.cjs` |

[브라우저 검증 환경](../DEVELOPMENT.md#빌드검증머지)에서 320·390·1280px을 확인합니다. `git status --short`로 새 파일 누락을, `git diff --stat`으로 불필요한 전체 재정렬을 점검합니다. PR 직전에 다시 fetch·열린 PR 확인 후 최신 main을 반영하고 빌드·전체 테스트를 반복합니다. 결과에는 게임별 변경 ID, 출처, 확인 시각, 보류 사유, 실행한 검사와 미실행 검사를 구분합니다.

## 다른 모델에 전달할 문구

> 저장소의 AGENTS.md와 docs/content-updates.md를 먼저 읽고 **[게임]의 [일정·리딤·신규 캐릭터]**를 한국 서버 **[기준일]** 기준으로 갱신해 주세요. 공식 자료와 기존 ID를 대조하고 불명확한 항목은 추정하지 마세요. 관련 원본과 생성물을 함께 검증하고, 변경·보류·확인한 출처와 테스트 결과를 알려 주세요. **[로컬 작업 / PR 생성 / 승인된 머지·배포]** 범위를 지켜 주세요.
