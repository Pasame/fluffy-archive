# 젠레스 존 제로 자료 등록

한국 서버 3.4 기준 보스 도감과 편성·방부를 관리한다. 육성 자료 65명 중 64명은 획득이 열렸고 카프카의 첫 획득은 2027년 1월 1일 13시 KST 예정이다. 공식 예고만 공개된 세실리아 로레이와 휴기 허먼드는 도감에 별도로 표시한다. 에이전트 획득·편성 근거·보스 회차는 각각의 확인 시각을 사용한다. [3.4 공식 업데이트](https://zenless.hoyoverse.com/m/ko-kr/news/167559) · [한국 첫 획득 이력](zzz-agent-releases.json)

## 보스 한 종 추가하기

1. 정식 한국어 적 카드와 실제 출현 기록을 게임 ID로 대조한다. 3.4의 도감 분류 3·4에는 숨김·내부 8종과 공개 카드 106종이 있다. 보스 목록과 통합 검색에는 시유·강습 출현이 확인된 76종을 싣는다. 같은 얼굴의 기본형·스토리 변형마다 별도 전투 근거를 확인한다. [3.4 적 카드](../qa/zzz-boss-portraits-3.4.json) · [과거 출현 기록](../qa/zzz-boss-encounter-evidence.json)
2. `zzz-boss-teams.json`의 `bosses[]`에 게임 도감 카드 번호를 문자열 `gameId`로 기록한다. 사이트 `id`는 보스 주소와 회차 참조에 쓰인다. 예를 들어 쿠사리쿠는 `gameId: "40010"`, `id: "kusarikku"`이며 기존 회차와 새 회차가 같은 ID를 가리킨다. 제목과 짧은 도감 이름이 다르면 `aliases`에 함께 둔다. [보스·회차·편성](zzz-boss-teams.json)
3. `variantOf`는 공개 원본의 사이트 ID다. 원본이 엘리트·일반 적이면 `baseEnemy`에 게임 카드 ID, 한국어 이름, 출처를 남긴다. 같은 이름·초상이어도 패턴이나 고정 상성이 다른 카드에는 별도 ID를 부여한다.
4. `weaknesses`와 `resistances`는 해당 카드의 대표 전투 개체 기준이다. 빈 배열은 확인된 중립, `null`은 미확인이다. `contents`에는 조우가 확인된 콘텐츠만 넣는다. 알려진 조우가 없으면 빈 배열과 `contentNote`를 함께 쓴다. `counter`에는 그 변형 고유의 대응을, `intelSource`에는 개별 카드 주소를 적는다. 2.8 이후 메인 스토리의 공통 상성 보정은 `bossCodex.storyRule`에 있다. 회차 한정 상성과 버프, 전투별 추천 이유는 `rotations[].battles[]`에 둔다. [스토리 전투 상성 공지](https://zenless.hoyoverse.com/ko-kr/news/163836) · [회차·편성 등록 규칙](zzz-boss-teams.README.md)
5. 초상 경로는 보스 자료와 이미지 목록에서 일치시킨다. 개별 주소는 `games/zzz/bosses/<id>/index.html`이며, 이전 `#보스ID` 및 `#전투ID` 주소도 유지한다. 주요 보스가 없는 지점은 지점 공략으로 연다. 현재 회차 필터는 시유 마지막 지점과 강습 시련·절망을 KST 시작 포함·종료 제외로 판정한다. 출현 이력·현행 전투의 실제 상성과 출처는 [3.4 회차 자료](zzz-boss-atlas-rotations.json)에 기록한다. 방·지점의 권장 속성은 별도 필드로 유지한다.

[회차 자료](zzz-boss-atlas-rotations.json)에는 3.4 제1기 시유 방어전의 11개 전투를 등록했다. 최근 회차를 먼저 표시하고 이전 회차의 전투 ID도 유지한다. 4·5지점의 보스 상성은 실제 조우 기준이다. 1~3지점의 권장 속성으로 보스의 약점을 추정하지 않는다.

## 에이전트 한 명 추가하기

획득 일정이 확인되지 않은 공식 공개 에이전트는 `zzz-agents.json`의 `announced[]`에 별도로 둔다. 한국어 공식 명칭·확인된 속성과 특성·진영·영어 별칭, 공개일, 로컬 초상과 원출처를 기록한다. 확인되지 않은 등급·출시 버전·일자는 비워 둔다. 예고 상세의 슬러그는 도감·검색 전용이며, 게임 ID가 확인되기 전에는 3.4 전투 데이터나 편성·장비 목록에 들어가지 않는다. [세실리아 공식 공개](https://zenless.hoyoverse.com/ko-kr/news/167471) · [휴기 공식 공개](https://zenless.hoyoverse.com/ko-kr/news/167472)

`zzz-agent-profiles.json`의 `profiles[]`에는 각 에이전트 ID를 한 번 등록한다. 미출시 행에는 공개된 자료와 공식 한국 획득 예정일을 연결한다. 엔비 데마라는 `agentId: "1011"`, 0호·엔비는 `"1381"`이다. `role`과 `skills`는 운용 역할과 육성 우선순위이며, 화면의 `summary`에도 그 순서를 넣는다. 행마다 한국어 게임 효과와 추천 근거를 함께 확인한다. [육성 원본](zzz-agent-profiles.json) · [에이전트 ID](zzz-agents.json)

목록 카드는 이름 아래에 고유 `rank` 아이콘을, 다음 줄에는 고유 `element`와 `specialty`의 아이콘과 이름을 둔다. 출시 예정이면 마지막 줄에 `releaseVersion`과 미출시를 표시한다. 출시 버전이 미정이면 출시 예정만 표시하며, 상세 날짜는 출시일 미정으로 표시한다. 필터 순서는 속성·특성·등급이다. `baseElement`나 `internalRank`가 있으면 이 값으로도 찾을 수 있다. 피로이스는 카드와 상세에 ∞를 표시하고 S 필터에도 포함한다. 서리는 카드와 상세에 그대로 표시하고 얼음 필터에서도 찾을 수 있다. [도감 원본](zzz-agents.json) · [공통 목록 렌더러](character-catalog.cjs)

| 자료 | 등록 방법 |
| --- | --- |
| W-엔진 | `engines[]`에 게임 ID, 등급(`rank`), 특성, 한국어 이름, 이미지 ID와 효과 출처를 등록한다. `ownerAgentId`는 게임 자료의 에이전트별 `WeaponId`로 확인한 도감 ID이고 공용 장비는 `null`이다. `weaponOptions[].kind`는 해당 에이전트에게 전용·대체인지 또는 이벤트 배포인지 표시한다. `reason`에는 활용 이유, `refinement`에는 비교한 개조 단계를 적는다. 장비·획득과 소유자 판정의 출처는 원본에 보관한다. [3.4 WeaponId](https://github.com/EnkaNetwork/API-docs/blob/20f2a252183db70a06bcd4efe80e3ec1e4a45492/store/zzz/avatars.json) |
| 디스크 | `discSets[]`의 `twoPiece`와 `fourPiece`는 각각의 효과다. `discBuilds[]`의 `fourPiece`·`twoPiece`는 세트 게임 ID다. 기본 세팅은 `default`, 파티나 역할이 달라질 때만 다른 ID를 추가한다. `slots[]`에 1~6번의 주옵션, 우선순위가 높은 순서의 부옵션, 세트 ID와 그림을 기록한다. 슬롯별 세트 배치는 4+2를 완성하는 한 예다. 같은 세트 수와 옵션을 유지하면 부위를 서로 바꿔도 된다. |
| 목표 스탯 | `stats[].profileId`로 세팅을 가리킨다. `condition`에 레벨·장비·동료·전투 버프의 포함 여부를 적는다. 권장·종결은 `recommended`와 `final`만 쓴다. 단계별 전제는 `basis`에, 설명은 `annotations`에 같은 키로 둔다. 공략의 단위와 범위를 보존하고, 근거가 없는 값은 비워 둔다. 발동점은 `breakpoint`에 분리한다. |
| 형상 시네마 | 한국어 이름과 핵심 효과를 M1~M6에 각각 등록한다. 운용이나 투자가 바뀌는 단계에만 `recommended`와 `reason`을 넣는다. 미공개 단계는 `verified: false`, `effect: null`과 프로필의 `cinemaNote`에 사유를 남긴다. |
| 편성 | `teamIds`는 범용 대표 3인에 해당 에이전트가 포함된 기존 팀 ID다. 대체 후보의 채택 조건·묶음 및 회차 한정 편성은 공용 팀 원본에서 조회한다. |

각 추천 행의 `sources[]`는 표시할 한국어 이름과 HTTPS 주소를 갖는다. 엔비의 전용 W-엔진은 `13101`, 대체는 `13005`다. 디스크는 `33200` 4세트와 `31200` 2세트이며, 범용 편성 중 하나는 `hares`다. 두 화면의 공용 참조는 에이전트 `1611`과 쿠사리쿠 양쪽에 연결된 `claret-sharp`에서 확인할 수 있다. [엔비 한국어 게임 데이터](https://github.com/EnkaNetwork/API-docs/blob/26b4ddcd045a1264d0a8ef3ef5a3a3e33cbe16ce/tooltip-data/zzz/KR/Avatars/1011.json) · [엔비 육성 공략](https://www.prydwen.gg/zenless/characters/anby-demara)

## 자료 출처

캐릭터의 현재·예정·지난 회차는 보스 도감과 같은 기간으로 구분합니다. 한 자리 및 묶음 교체는 기록된 3인 편성 ID로 연결하며, 일반 편성을 특정 회차 실적으로 올리지 않습니다. 세 방 배정은 같은 회차 안에서만 조합하고 방부 도감과 같은 추천 조건을 확인합니다.

- **방부** — [스킬 원문·한국 서버 패치](zzz-bangboo.json), [에이전트별 실전 공략·활용 예시](zzz-bangboo-partners.json), [초상 원본](zzz-bangboo-assets.json), [진영 엠블럼](zzz-catalog-assets.json). 편성 조건과 실전 추천을 구분합니다. 여진은 방위군 인원 판정과 별도로 확인합니다.
- **편성** — [3인 편성과 회차 기록](zzz-boss-teams.json), [빠른 지원과 자리 조건](zzz-formation-seat-notes.cjs). 팀과 교체 후보의 검증 자료는 원본의 `sources`에 유지합니다.
- **보스** — [첫 출시 버전과 개방일 근거](zzz-boss-releases.json), [실제 출현·전투별 상성](zzz-boss-atlas-rotations.json). 개체 ID를 대조하고 실제 개방일을 확인할 수 있을 때만 한국 날짜를 기록합니다.

## 이미지 등록과 검증

`zzz-catalog-assets.json`에서 등급·속성·특성은 도감 표시 값, 보스는 사이트 ID, 에이전트·W-엔진·디스크·방부는 게임 ID로 조회한다. 각 자산의 `gameId`, `path`, `source`, `sha256`를 기록한다. 게임 ID가 확인되지 않은 발표 에이전트의 정식 초상은 `announcedAgents`에서 도감 슬러그인 `agentId`로 연결하고, 게임 ID를 대신 만들지 않는다. 원본 그림 주소와 별도로 공식 한국어 프로필을 `identitySource`로 연결한다. 보스는 공식 스프라이트 이름, 특수 속성과 ∞ 등급은 소유 에이전트와의 대응도 보관한다. S와 ∞의 내부 등급 4가 겹치고 서리·현묵·서슬은 기본 속성과 게임 ID가 겹치므로, 아이콘을 고를 때는 표시 값까지 확인한다. 에이전트 초상과 일정의 장비 그림이 맞으면 기존 경로를 재사용한다. 예를 들어 쿠사리쿠의 초상은 `site/assets/zzz/bosses/40010.webp`에 있다. 그림이 없는 항목은 `pending[]`에 근거와 사유를 적고 검증된 로컬 파일을 받은 뒤 옮긴다. [이미지·출처 목록](zzz-catalog-assets.json)

3.4에서 공개 카드 106종의 이름·ID·스프라이트를 대조했다. 로컬 초상은 104개이고 목록에 노출되는 76종은 모두 실제 이미지를 사용한다. 모의전 전용 40016·40017은 전용 초상 파일을 확인할 때까지 보류한다. [보스 초상 대조](../qa/zzz-boss-portraits.README.md)

방부는 [효과·조건·근거](zzz-bangboo.json)와 [그림·해시](zzz-bangboo-assets.json)에 등록한다. 실제 3인과 개조 등급으로 판정하고, 같은 세 명을 유지한 채 대표·대체 효과와 3★ 조건을 비교한다. 플러그부의 전기 두 명 조건은 방부 자신의 콤보에만 적용하며, 딜러의 피해나 전기 에이전트의 축적 증가로 표시하지 않는다. [판정과 렌더링](zzz-bangboo.cjs) · [방부 회귀 검사](../tests/site.zzz-bangboo.test.cjs)

에이전트 추가 능력은 [개별 발동 조건](zzz-additional-abilities.json)에서 조회한다. 초상의 표정은 편성 조건 충족 여부만 나타낸다. 전투 중 스킬·타이밍·강화 조건은 상세에 별도로 둔다. 직접 고른 팀은 추천과 회차 기록에는 추가하지 않는다.

```sh
npm run build && npm test
npm run test:zzz-library
node ui.qa.test.cjs
```

전용 테스트는 도감과 육성의 ID·한국어 이름, 변형의 순환 참조, 슬롯·세트·편성의 양방향 연결, 이미지 경로와 해시를 검사한다. 브라우저 QA는 로컬 이미지 전체를 디코딩하고 320·390·1280px에서 보스와 시유 지점, 키보드·터치 이동을 확인한다. 도감에 등록한 에이전트의 개별 페이지에서 장비 전환, 슬롯별 옵션, 형상 시네마와 팀 ID도 검사한다. 로컬 파일 이동이 차단된 환경에서는 개발 서버를 실행하고 `QA_HTTP_ORIGIN`을 설정한다. [전용 테스트](../tests/site.zzz-library.test.cjs) · [브라우저 검증](../qa/zzz-library.cjs) · [실행 환경](../DEVELOPMENT.md#빌드검증머지)
