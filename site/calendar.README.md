# 게임 일정 데이터 규칙

[작업 순서와 마감 입력 예시](../docs/content-updates.md) · [일정 원본](calendar.json) · [픽업 대상](calendar-pickups.json) · [엔드 콘텐츠](endgame.json)

## 원본과 분류

`checkedAt`은 실제로 자료를 대조한 한국 날짜입니다. 빌드 날짜로 일괄 변경하지 않습니다. 항목마다 공지 제목 `sourceLabel`과 원문 `sourceUrl`을 남기고, 추가 대조 자료는 `verificationUrls`, 미확인 범위와 후속 공지는 `coverage`에 기록합니다. [빌드](calendar.cjs)가 화면에 필요한 정보만 추립니다. 실행 중에는 외부에서 일정을 읽지 않습니다.

| `type` | 구분 | 작성 기준 |
| --- | --- | --- |
| `gacha` | 픽업·뽑기 | 캐릭터와 장비 픽업. [대상 연결](#픽업과-회차-연결)도 확인 |
| `event` | 인게임 이벤트 | 플레이·도전·퀘스트 |
| `endgame` | 엔드 콘텐츠 | 반복 개방되는 도전의 개별 회차 |
| `pass` | 패스 | 무료·유료·구매 단계별 조건을 각 보상에 기록 |
| `web` | 웹 이벤트 | 공식 사이트에서 참여하고 게임으로 받는 보상 |
| `login` | 누적 출석 | 여러 날에 걸친 출석 보상 |
| `claim` | 접속 보상 | 한 번 받는 접속·우편·점검·오류 보상 |
| `broadcast` | 공식 방송 | 공식 일시 발표 후 등록. 방송과 리딤 종료를 구분 |
| `update` | 버전 업데이트 | 점검·실제 개방의 기준 구분. `versionTimeline`도 확인 |
| `offline` | 국내 공식행사 | 국내 공식 행사·공식 협업만 등록. `location`과 공식 근거 필요. 팬 모임·일반 판매 행사 제외 |

기본 선택은 픽업, 인게임 이벤트, 공식 방송, 버전 업데이트입니다. 공식행사는 게임 선택과 독립입니다. 전체 선택을 저장하면 새 게임도 포함합니다. 직접 고른 일부 게임과 빈 선택은 그대로 유지합니다.

## 기간과 기한

`start`는 포함, `end`는 제외합니다. 한국 날짜 `YYYY-MM-DD` 또는 시간대가 있는 초 단위 시각을 씁니다. 15:59분까지 유효하면 `end`는 16:00입니다. 마지막 유효 초를 쓰는 [리딤](../docs/content-updates.md#리딤코드)과 구분하세요.

| 공지 상태 | 입력 방법 |
| --- | --- |
| 기간 확정 | `start`와 `end`. 원문의 별도 표현은 `endDisplay`에 보존합니다. |
| 방송·업데이트 시작만 공지 | `instant: true`. 날짜만 있으면 그날, 시각이 있으면 그 시각까지 표시합니다. |
| 종료 미공개 | `endUnknown: true`. 진행을 실제 확인한 마지막 한국 날짜만 `ongoingAsOf`에 적습니다. 지난 픽업은 재확인 대상으로 구분합니다. |
| 서버 시계만 발표 | `endPrecision: "server"`와 원문 `endDisplay`. 날짜 기준 회차는 `"rotation"`을 씁니다. 일 단위 범위만 잡고 D-Day는 생략합니다. |
| 예상 경계 | 이미 근거가 있는 추정치에만 일정의 `startEstimated` 또는 `endEstimated`를 씁니다. 주간 버전의 예상 시작은 `versionTimeline`에서 `estimated`로 읽습니다. 예상 종료는 ‘예상’을 적고 별도 막대로 표시합니다. |
| 구매·수령 마감이 다름 | `purchaseEnd`, `webPurchaseEnd`, `redemptionEnd`를 별도로 둡니다. 구매 시각 미확인은 `purchaseDisplay`에 기록합니다. |

- `endVersion`은 종료 기준이 버전 점검으로만 공지된 엔드 콘텐츠에 사용합니다. `endUnknown: true`, `endDisplay`와 함께 지정하고 `end`는 비워 둡니다. 4.1 점검 전처럼 버전만 보일 때는 시작 시각 하나만 내보냅니다. 점검 시각이 공지되면 세 필드를 제거하고 확정 `end`와 `drawPreview` 적용 여부를 검토하세요. `endgame.json`의 `breaks`는 이전 회차 종료와 다음 회차 개방의 근거가 모두 있을 때만 작성합니다. 해당 구간은 회차 누락 집계에서 제외합니다.

출석 계산은 `attendance: { days: 7, resetHourKST: 5, makeup: false }`처럼 누적 로그인 일수·일일 갱신·보충 규칙이 확인된 경우에만 표시합니다. [젠레스 3.4 공지](https://zenless.hoyoverse.com/ko-kr/news/167559), [신규 프로그램](https://zenless.hoyoverse.com/ko-kr/news/167533), [일일 갱신](https://zenless.hoyoverse.com/ko-kr/news/162430), [누적 로그인 방식](https://www.icy-veins.com/zenless-zone-zero/all-new-program-event)을 함께 확인했습니다. 1/12 04:59까지 7일 로그인이라면 첫 로그인은 1/6 04:59까지입니다. 실제 계정의 누적 일수는 묻거나 저장하지 않습니다.

## 픽업과 회차 연결

`calendar-pickups.json`의 키는 `events[].id`입니다. 각 대상에 `name`, `rarity`, 실제 `image`와 원본 근거를 둡니다. 숫자 `5`와 문자열 `"S"`만 허용합니다. 줄 순서로 등급을 추정하거나 4성·A급을 제목·픽업 상세에 넣지 않습니다. 일반 지급품과 상자 보상은 `rewards`에서 구분합니다.

| 게임 | 캐릭터 링크 기준 |
| --- | --- |
| 스타레일 | 프로필의 `characterId` 또는 `upcoming.characterId`로 [그림 목록](assets-manifest.json)의 `characters[ID].path`를 찾습니다. 이 경로를 픽업의 `image`로 쓰고 픽업 행에는 `characterId`를 넣지 않습니다. |
| 젠레스 | [에이전트 명단](zzz-agents.json)의 `agents[].id`를 픽업의 `agentId`로 씁니다. 이름은 한국어 이름·등록 별칭과 대조합니다. |
| 원신·이환·명조·실팰 | 해당 게임의 `characterId`와 도감의 한국어 이름 또는 정확한 별칭을 사용합니다. |

젠레스와 등록형 게임은 연결이 확인되면 도감 초상을 재사용합니다. 원래 이미지와 근거도 보존합니다. 캐릭터·장비는 일정 상세에서만 링크로 엽니다. 막대 버튼 안에는 링크를 넣지 않습니다.

### 장비와 계산기

- 픽업 장비에는 캐릭터 ID 대신 **같은 게임의 역검색 ID**를 `equipmentId`로 씁니다. 예를 들어 아하 광추는 `cone-23065`, 세베리안 W-엔진은 `engine-14163`, 이환 아크는 `weapon-arc-47`입니다. [장비 대조](calendar-gear.cjs)는 ID·종류·정규화한 한국어 이름을 확인합니다. 유사 이름이나 같이 등장하는 캐릭터만으로 장비를 추정하지 않습니다.
- 공지로 이름·종류·이미지는 확인했으나 도감에 없는 장비는 `sourceUrl`, 고유 `equipmentId`, `pickupOnly: true`를 함께 둡니다. 픽업에서 열거나 이름으로 정확히 검색할 때만 ‘픽업 정보만’으로 노출합니다. 정식 추천을 추가할 때는 같은 ID를 유지하고 `pickupOnly`를 제거하세요. 이름·종류 자체가 불명확하면 ID를 비우고 재확인합니다.
- [일정](calendar.json)의 `gacha` 항목에는 [통합 계산기의 재화와 천장](draw-rules.json)이 맞을 때만 `drawBanner`를 씁니다. 캐릭터는 `character`, 무기는 `motive`, 양쪽을 포함한 일정은 `both`입니다. 의상·상자·별도 천장·전용 이벤트권은 제외합니다. 예를 들어 [명조 합작 튜닝](https://wutheringwaves.kurogames.com/en/main/news/detail/5878)과 [선택 복각](https://game.naver.com/lounge/WutheringWaves/board/detail/8443312)은 일반 계산기로 연결하지 않습니다.
- `이 기한으로 뽑기 계산`은 시작일과 한국 종료 시각이 확정된 일정만 엽니다. 종료 미공개·추정·서버 시각만 발표·회차 교체일·취소·기한이 지난 일정은 제외합니다. 링크는 `tools/gacha/index.html?game=nte&pickup=nte-16-endgame-arc#draw-rewards`처럼 개별 ID를 사용합니다. 기한만 선택하고 잔액·목표·보상 선택은 유지합니다. 다른 목표에 해당하는 티켓은 목표를 직접 바꿔야 반영됩니다.

- 일반 엔드 콘텐츠는 [엔드 콘텐츠 원본](endgame.json)의 `cycles[].event`와 일정 ID를 맞춥니다. 한국 시작·종료와 잠정 상태를 함께 대조하세요.
- 젠레스는 [회차 원본](zzz-boss-teams.README.md)의 ID로 합칩니다. 회차에서 개방·종료와 전투 링크를, 일정에서 보상과 공지 근거를 읽습니다. 보상이 미확인인 회차도 확인한 전투는 표시합니다.

## 보상

- 플레이어 1인 기준 `quantity`와 이름을 기록합니다. 상한 확인은 `maximum: true`, 미확인 수량은 `quantity: null`입니다. `permanent`에는 총수량에 포함된 **상시 수량**을 숫자로 기록합니다. 구매·추첨·클리어 조건은 `note`, 별도 근거는 보상별 `sourceUrl`에 넣습니다.
- 같은 재화는 같은 실제 그림을 재사용합니다. 새 파일은 `site/assets/calendar/` 아래에 두고 `image`와 원문 `imageUrl`을 남깁니다. 미확인 그림은 임의로 대체하지 않습니다. 같은 묶음의 동일 보상은 확인 수량만 일정별 한 번씩 합칩니다.
- `drawPreview: true`는 `event`·`endgame`·`login`·`claim` 중 기한과 수량이 확정된 무료 한정 티켓·재화만 허용합니다. [가챠 규칙](draw-rules.json) 또는 [실팰 탄환](silver-palace.json)의 이름과 일치해야 합니다. 패스·리딤·소비·추첨·중복 지급·불확실한 마감은 제외합니다. [공통 계산](limited-draws.cjs)은 진행 중인 보상의 남은 수량을 사용자가 직접 고르게 하며 저장 잔액과 환급량을 변경하지 않습니다.

`require('./calendar.js').rewardSummary(events, {now, games, types, until})`은 일정별로 `limited`, `permanent`, `extras`, `unknown` 배열을 돌려줍니다. 시각은 밀리초, 필터는 Set입니다. 진행 중이고 종료 시각이 검증된 일정만 합산하며 `weekEnd(now)`는 한국 시간 다음 일요일 0시입니다. 그 시각이 배타 종료인 보상은 토요일까지 받을 수 있습니다. ‘진행 중 전체’는 기간 상한만 없애며, 두 범위 모두 필터를 지킵니다. 계정의 수령 여부는 판정하지 않습니다.

## 정렬과 공유

- 한국 시간 오늘과 이후 41일을 표시합니다. 어제는 왼쪽 여백의 기준이며 세로선은 오늘입니다. 주간은 일요일부터 토요일까지입니다. 주에 마우스·초점·터치를 올리면 선택한 게임의 버전을 봅니다. 전환 주는 두 버전, 이후 주는 시작이 추정일 때만 ‘예상’을 표시합니다.
- [정렬](calendar-window.js)은 종료 → 분류 우선순위 → 원래 시작 → ID 순서입니다. `instant`는 시작 시각, 종료 미공개는 마지막입니다.
- 필터 적용 뒤 게임·확인된 버전·분류·종료가 같고, 둘 다 한국 시간 오늘 이전에 시작했거나 시작 시각도 같아야 묶습니다. 막대를 자르기 전 시각으로 비교합니다. 시작일이 다르면 공통 마감과 상세의 원래 기간을 함께 보여 줍니다.
- 좁은 화면에서 게임 아이콘과 분류 수가 있는 버튼으로 필터·보기·달력 내보내기를 여닫습니다. 분류 끝의 버튼은 다음에 볼 항목 이름과 선택 표시를 보여 줍니다. ‘지금부터 6주’를 누르면 일정표 머리로 이동합니다.

좁은 일정 행은 날짜를 먼저 확보하고 남는 폭에 맞춰 보상을 표시합니다. `× 300`은 수량, `+7종`은 접힌 보상 종류 수입니다. 합계의 `확인분`·`상시` 및 추첨 조건은 수량과 함께 읽혀야 합니다. 특전이 있는 픽업은 작은 화면에서 특전 종류 수와 초상을 보여 주고 상세에서 획득 조건을 확인합니다.

[공통 시간 판정](calendar-window.js)을 홈, 검색, 캐릭터 상세에 함께 적용합니다. 일정표는 한국 시간 자정, 시작·종료, 구매·웹 구매·수령 마감에 갱신합니다. 창을 숨기면 갱신을 멈추고 다시 보일 때 지난 시각을 확인합니다. `cancelledParts`로 취소한 개별 기한은 일정 상세와 달력 내보내기에서 제외합니다. 출처가 없는 후속 회차는 추가하지 않습니다.

[달력 도구](calendar-tools.js)는 한 화면에서 마감 목록과 6주 막대를 전환합니다. 첫 화면은 680px 이하에서 목록, 넓은 화면에서 막대입니다. `?calendarEvent=<id>#calendar-title`은 지정한 한 건만 임시로 추가하거나 묶음 안의 해당 행으로 이동합니다. 기존 게임·분류 선택과 이전 완료 기록은 그대로 둡니다.

검색에서 `?schedule=genshin&category=pickup#calendar-title`로 이동하면 원신 픽업만, `?category=pickup#calendar-title`은 모든 게임의 픽업만 표시합니다. `category`는 `pickup`(내부 `gacha`도 허용), `event`, `endgame`, `pass`, `web`, `login`, `claim`, `broadcast`, `update`, `offline`을 받습니다. 국내 공식행사는 게임 선택과 독립입니다. 잘못된 값은 무시하고 `calendarEvent`가 있으면 해당 일정이 우선합니다. 게임만 지정하면 기존 분류를 유지합니다. 링크로 진입해도 저장된 선택은 바뀌지 않으며, 사용자가 필터를 직접 바꾸면 검색 조건을 주소에서 지웁니다.

좁은 목록에서도 예정 일정의 시작일을 보여 줍니다. 종료 미공개 픽업은 지난 공지 확인일과 시작일을 구분합니다. 참여 종료 뒤 수령 기한만 남은 링크는 해당 기한에 점 하나를 표시하며, 상세에는 원래 참여 기간과 별도 수령 기한을 함께 둡니다. 참여 기간이나 합산 보상을 연장하지 않습니다.

달력은 기한이 남은 참여·구매·웹 구매·수령을 각각 고유 UID로 내보냅니다. 날짜만 알려진 일정에는 종일 일정을 쓰고, 혼합 정밀도는 시작일과 기한을 분리합니다. 추정 일정은 선택했을 때만 포함합니다. 필터로 가린 선택은 개수를 따로 표시합니다. 이 사이트에서 받은 이전 .ics를 ‘기존 달력 변경분’에 넣으면 로컬에서 UID별 시각·상태를 비교하고 바뀐 항목만 SEQUENCE를 올려 내보냅니다. 공지로 취소가 확인된 원본에는 `cancelled: true` 또는 `cancelledParts: ['purchaseEnd']`를 남기세요. 단순 누락은 취소로 판정하지 않습니다. [Google](https://support.google.com/calendar/answer/37118)과 [Outlook](https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web)에서 파일 가져오기는 구독과 동작이 다릅니다. 앱별로 기존 항목을 대체하는지 확인하세요.

막대와 팝오버 사이를 이동해도 상세를 유지합니다. 막대를 클릭하거나 터치하면 고정되며 다른 항목 선택·바깥 클릭·Esc로 닫습니다. 키보드로 열면 상세에, Esc로 닫으면 원래 막대에 초점을 돌려줍니다. 이전 완료 기록은 공개 일정표에서 읽거나 수정하지 않습니다.

## 검증

- `npm run check:content`로 원본을 검사합니다. `node qa/time-boundaries.cjs`는 앞으로 6주의 버전·리딤·회차 공백을 찾습니다. 재현 예시는 `node qa/time-boundaries.cjs --at=2026-12-18T05:00:00+09:00 --json`입니다. 공백은 조사 대상으로 남기세요.
- 장비 ID 불일치·계산기 대상 오류·기한 오연결은 검증 실패입니다. 픽업 정보만 등록된 장비와 미확정 기한은 검사 결과의 참고 항목으로 남깁니다. 빌드 후 `node qa/findability.cjs`는 장비 → 실제 세팅과 개별 픽업 → 계산기를, `node qa/public-archive.cjs`는 모바일 첫 일정과 PC 표 이동을 확인합니다.
- `npm run build` 후 `node tests/site.calendar.test.cjs`로 한국 날짜·시각 경계, 기간·공유·필터·취소·달력과 보상 이미지를 확인합니다. `node --test tests/site.personal.test.cjs`는 잔액 분리를, `node qa/archive-personal.cjs`는 실제 화면 전환을 확인합니다.
- 회차 자료를 보관용으로 옮길 때는 과거 시각에 의존하는 회귀 검사와 구 주소도 보존합니다. 마지막으로 [전체 검증](../docs/content-updates.md#완료-전-검증)을 실행합니다.
