# 젠레스 존 제로 자료 등록

에이전트 도감은 한국 서버 3.4에서 태양을 가져온 자와 로빈이 합류한 시점을 기준으로 한다. 65명 중 64명은 획득이 열렸고 카프카는 2027년 1월 1일 13시 KST 예정이다. 보스 도감과 기존 회차 공략의 조사 기준은 3.3이다. [3.4 공식 업데이트](https://zenless.hoyoverse.com/m/ko-kr/news/167559) · [한국 첫 획득 이력](zzz-agent-releases.json)

## 보스 한 종 추가하기

1. 한국어 적 도감과 공개 버전의 적 카드, 업데이트 또는 전투 공지를 대조한다. 3.3의 보스·악명 보스 분류에 해당하는 카드 108개 중 101개가 공개 등록 대상이다. 숨김 카드 7개의 ID와 제외 사유, 공개 이름의 단축 표기는 검증 기록에 있다. 새 버전에서 이 기록을 갱신할 때는 공개 여부도 확인한다. [3.3 적 카드 원본](https://github.com/Genshin-Optimizer/zzz-hakushin-data/blob/497b67493ea746b76c2c370394cd170c4cfa72c9/monster.json) · [공식 한국어 업데이트](https://zenless.hoyoverse.com/ko-kr/news/166963) · [대조 명단](../qa/zzz-boss-index-3.3.json)
2. `zzz-boss-teams.json`의 `bosses[]`에 게임 도감 카드 번호를 문자열 `gameId`로 기록한다. 사이트 `id`는 보스 주소와 회차 참조에 쓰인다. 예를 들어 쿠사리쿠는 `gameId: "40010"`, `id: "kusarikku"`이며 기존 회차와 새 회차가 같은 ID를 가리킨다. 제목과 짧은 도감 이름이 다르면 `aliases`에 함께 둔다. [보스·회차·편성](zzz-boss-teams.json)
3. `variantOf`는 공개 원본의 사이트 ID다. 원본이 엘리트·일반 적이면 `baseEnemy`에 게임 카드 ID, 한국어 이름, 출처를 남긴다. 같은 이름·초상이어도 패턴이나 고정 상성이 다른 카드에는 별도 ID를 부여한다.
4. `weaknesses`와 `resistances`는 해당 카드의 대표 전투 개체 기준이다. 빈 배열은 확인된 중립, `null`은 미확인이다. `contents`에는 조우가 확인된 콘텐츠만 넣는다. 알려진 조우가 없으면 빈 배열과 `contentNote`를 함께 쓴다. `counter`에는 그 변형 고유의 대응을, `intelSource`에는 개별 카드 주소를 적는다. 2.8 이후 메인 스토리의 공통 상성 보정은 `bossCodex.storyRule`에 있다. 회차 한정 상성과 버프, 전투별 추천 이유는 `rotations[].battles[]`에 둔다. [스토리 전투 상성 공지](https://zenless.hoyoverse.com/ko-kr/news/163836) · [회차·편성 등록 규칙](zzz-boss-teams.README.md)
5. 초상을 확보하면 `boss.image`와 이미지 목록 `bosses[boss.id].path`가 같은 파일을 가리키게 한다. 시유 지점의 `bossId: null`은 지점 공략으로 유지한다.

## 에이전트 한 명 추가하기

`zzz-agent-profiles.json`의 `profiles[]`에는 각 에이전트 ID를 한 번 등록한다. 미출시 행에는 공개된 자료와 공식 한국 획득 예정일을 연결한다. 엔비 데마라는 `agentId: "1011"`, 0호·엔비는 `"1381"`이다. `role`과 `skills`는 운용 역할과 육성 우선순위이며, 화면의 `summary`에도 그 순서를 넣는다. 행마다 한국어 게임 효과와 추천 근거를 함께 확인한다. [육성 원본](zzz-agent-profiles.json) · [에이전트 ID](zzz-agents.json)

목록 카드는 이름 아래에 고유 `rank` 아이콘을, 다음 줄에는 고유 `element`와 `specialty`의 아이콘과 이름을 둔다. 출시 예정이면 마지막 줄에 `releaseVersion`과 미출시를 표시한다. 필터 순서는 속성·특성·등급이다. `baseElement`나 `internalRank`가 있으면 이 값으로도 찾을 수 있다. 피로이스는 카드와 상세에 ∞를 표시하고 S 필터에도 포함한다. 서리는 카드와 상세에 그대로 표시하고 얼음 필터에서도 찾을 수 있다. [도감 원본](zzz-agents.json) · [공통 목록 렌더러](character-catalog.cjs)

| 자료 | 등록 방법 |
| --- | --- |
| W-엔진 | `engines[]`에 게임 ID, 등급(`rank`), 특성, 한국어 이름, 이미지 ID와 효과 출처를 등록한다. `ownerAgentId`는 게임 자료의 에이전트별 `WeaponId`로 확인한 도감 ID이고 공용 장비는 `null`이다. `weaponOptions[].kind`는 해당 에이전트에게 전용·대체인지 또는 이벤트 배포인지 표시한다. `reason`에는 활용 이유, `refinement`에는 비교한 개조 단계를 적는다. 장비·획득과 소유자 판정의 출처는 원본에 보관한다. [3.4 WeaponId](https://github.com/EnkaNetwork/API-docs/blob/20f2a252183db70a06bcd4efe80e3ec1e4a45492/store/zzz/avatars.json) |
| 디스크 | `discSets[]`의 `twoPiece`와 `fourPiece`는 각각의 효과다. `discBuilds[]`의 `fourPiece`·`twoPiece`는 세트 게임 ID다. 기본 세팅은 `default`, 파티나 역할이 달라질 때만 다른 ID를 추가한다. `slots[]`에 1~6번의 주옵션, 우선순위가 높은 순서의 부옵션, 세트 ID와 그림을 기록한다. 슬롯별 세트 배치는 4+2를 완성하는 한 예다. 같은 세트 수와 옵션을 유지하면 부위를 서로 바꿔도 된다. |
| 목표 스탯 | `stats[].profileId`로 세팅을 가리킨다. `condition`에 레벨·장비·동료·전투 버프의 포함 여부를 적는다. 종결 공략이 범위를 제시하면 단위와 범위를 그대로 보존한다. 준종결에는 독립된 공략 목표나 검증한 스킬·장비 효과의 발동점이 필요하다. 단계별 설명은 `annotations.recommended`, `.nearFinal`, `.final`에 기록하고 근거가 없는 값은 비워 둔다. |
| 형상 시네마 | 한국어 이름과 핵심 효과를 M1~M6에 각각 등록한다. 운용이나 투자가 바뀌는 단계에만 `recommended`와 `reason`을 넣는다. 미공개 단계는 `verified: false`, `effect: null`과 프로필의 `cinemaNote`에 사유를 남긴다. |
| 편성 | `teamIds`는 범용 대표 3인에 해당 에이전트가 포함된 기존 팀 ID다. 대체 후보의 채택 조건·묶음 및 회차 한정 편성은 공용 팀 원본에서 조회한다. |

각 추천 행의 `sources[]`는 표시할 한국어 이름과 HTTPS 주소를 갖는다. 엔비의 전용 W-엔진은 `13101`, 대체는 `13005`다. 디스크는 `33200` 4세트와 `31200` 2세트이며, 범용 편성 중 하나는 `hares`다. 두 화면의 공용 참조는 에이전트 `1611`과 쿠사리쿠 양쪽에 연결된 `claret-sharp`에서 확인할 수 있다. [엔비 한국어 게임 데이터](https://github.com/EnkaNetwork/API-docs/blob/26b4ddcd045a1264d0a8ef3ef5a3a3e33cbe16ce/tooltip-data/zzz/KR/Avatars/1011.json) · [엔비 육성 공략](https://www.prydwen.gg/zenless/characters/anby-demara)

## 이미지 등록과 검증

`zzz-catalog-assets.json`에서 등급·속성·특성은 도감 표시 값, 보스는 사이트 ID, 에이전트·W-엔진·디스크·방부는 게임 ID로 조회한다. 각 자산의 `gameId`, `path`, `source`, `sha256`를 기록한다. 보스는 공식 스프라이트 이름, 특수 속성과 ∞ 등급은 소유 에이전트와의 대응도 보관한다. S와 ∞의 내부 등급 4가 겹치고 서리·현묵·서슬은 기본 속성과 게임 ID가 겹치므로, 아이콘을 고를 때는 표시 값까지 확인한다. 에이전트 초상과 일정의 장비 그림이 맞으면 기존 경로를 재사용한다. 예를 들어 쿠사리쿠의 초상은 `site/assets/zzz/bosses/40010.webp`에 있다. 그림이 없는 항목은 `pending[]`에 근거와 사유를 적고 검증된 로컬 파일을 받은 뒤 옮긴다. [이미지·출처 목록](zzz-catalog-assets.json)

3.3 보스 초상은 99개다. 우리딤(30053)과 자율 전술 유닛·「아레스」(30054)는 공식 도감 CDN의 그림을 사용한다. 융합·새크리파이스·사악한 어릿광대(40016)와 융합·헤이토(40017)는 각각의 스프라이트 경로를 확인했으며, 아래 전투 공략의 그림은 기본형 초상의 일부여서 보류 목록에 기록했다. [우리딤 도감 그림](https://act-webstatic.hoyoverse.com/event-static-hoyowiki-admin/2026/08/11/2ed36408d21774d6c9171262fc062278_3450268005353624458.png) · [아레스 도감 그림](https://act-webstatic.hoyoverse.com/event-static-hoyowiki-admin/2026/10/26/588e29241668bac71a5020e82fbe1ec7_8632261755051475957.png) · [공략의 어릿광대 그림](https://img.game8.co/4218612/32161adb0520a8e34274715a02c87fc9.png/show) · [공략의 헤이토 그림](https://img.game8.co/4305101/b544fdf9095f5f03f4f104a2d2d6691e.png/show)

```sh
npm run build && npm test
npm run test:zzz-library
node ui.qa.test.cjs
```

전용 테스트는 도감과 육성의 ID·한국어 이름, 변형의 순환 참조, 슬롯·세트·편성의 양방향 연결, 이미지 경로와 해시를 검사한다. 브라우저 QA는 로컬 이미지 전체를 디코딩하고 320·390·1280px에서 보스와 시유 지점, 키보드·터치 이동을 확인한다. 도감에 등록한 에이전트의 개별 페이지에서 장비 전환, 슬롯별 옵션, 형상 시네마와 팀 ID도 검사한다. 로컬 파일 이동이 차단된 환경에서는 개발 서버를 실행하고 `QA_HTTP_ORIGIN`을 설정한다. [전용 테스트](../site.zzz-library.test.cjs) · [브라우저 검증](../qa/zzz-library.cjs) · [실행 환경](../DEVELOPMENT.md#빌드검증머지)
