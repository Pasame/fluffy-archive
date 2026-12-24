# 개발 안내

**[일정·리딤·신규 캐릭터 갱신 지침](docs/content-updates.md)** · [기능별 원본과 검증](#기능별-원본과-검증) · [이미지 갱신](#작은-이미지와-원본-관리) · [빌드와 배포](#빌드검증머지)

## 작업 시작

1. `git fetch origin`과 `gh pr list --repo Pasame/fluffy-archive --state open`을 실행합니다. 관련 PR은 `gh pr diff <번호> --name-only`와 실제 변경 내용을 확인합니다.
2. `git status --short --branch`로 기존 작업을 확인하고 최신 `origin/main`에서 `codex/<주제>` 브랜치를 만듭니다. 다른 변경이 있는 체크아웃에서는 별도 워크트리를 사용합니다.
3. 로컬과 Cloud가 같은 화면 항목이나 공통 데이터 형식을 바꾸면 조율합니다. 같은 파일의 별도 기능은 병행할 수 있습니다. 현재 작업 범위는 열린 PR에서 확인합니다.

```sh
# 별도 작업 폴더 예시
git worktree add -b codex/my-topic ../fluffy-my-topic origin/main
cd ../fluffy-my-topic
npm run build
npm test
npm start
```

Node.js 22가 CI 기준이며 일반 빌드와 테스트는 Node 내장 모듈로 실행합니다. 서버 기본 주소는 `http://127.0.0.1:8767/`이고 GitHub Pages 경로를 재현하려면 `/fluffy-archive/`로 엽니다. 포트가 사용 중이면 `AHA_PORT`를 지정합니다.

### 저장소 구조

| 경로 | 용도 |
| --- | --- |
| [site/](site) | 자료실의 JSON 원본, 화면, 이미지, 빌드 모듈. `*.generated.js`는 빌드 결과입니다. |
| [docs/](docs) | [콘텐츠 갱신](docs/content-updates.md), [도감](docs/character-guides.md), [출처](docs/sources.md), [스탯 확인표](docs/stat-gaps.md), [화면 검수](docs/public-archive.md) |
| [tests/](tests) | Node 자동 테스트와 계산기 회귀 자료. 루트에서 `npm test`를 실행합니다. |
| [qa/](qa) | 브라우저 검수와 자료 점검·미리보기 도구. 계산기 통합 검수는 기존 `node ui.qa.test.cjs`를 사용합니다. |
| [build.js](build.js) · [server.js](server.js) | 전체 빌드와 미리보기 서버. 계산기 원본은 루트의 `engine.js`, `state.js`, `app.html`, `app.js`, `art.json`입니다. |
| `work/` | 로컬 조사 자료·작업 메모. 공유할 근거와 검사 코드는 추적되는 원본·문서·테스트에 넣습니다. |

`npm run check:content`는 생성 HTML 없이 일정·픽업, 리딤, 도감과 재료 연결을 검사합니다. 실제 게시 내용은 빌드 후 확인하세요. 전체 테스트는 계산기와 생성 검증을 순서대로 실행한 뒤 `tests/site.*.test.cjs`와 미리보기 검사를 실행합니다. 새 사이트 테스트는 이 패턴으로 추가하고, 생성물을 쓰는 검사는 병렬 테스트와 분리하세요.

## 기능별 원본과 검증

| 작업 | 먼저 볼 원본 | 대표 검증 |
| --- | --- | --- |
| 젠레스 존 제로 에이전트 도감 | [프로필·초상 원본](site/zzz-agents.json), [첫 획득 공지별 명단](site/zzz-agent-releases.json), [화면 생성](site/zzz-agents.cjs) | [출시 명단 검증](tests/site.zzz-agents.test.cjs) · [전체 카드 브라우저 검증](qa/zzz-agents.cjs) |
| 공통 도감 구성요소 | [카드·필터](site/character-catalog.cjs), [상세 머리글·섹션·장비 슬롯](site/character-guide.cjs), [목록·검색 복귀](site/catalog-navigation.js) | `node qa/game-catalog-atlas.cjs`로 [카드 정렬·목록 복귀·고정 편성 검사](qa/character-guides.cjs)를 실행합니다. |
| 내 스탯 비교 | [수치 판독](site/stat-difference.js), [표 UI](site/stat-compare.js) | `node --test tests/site.stat-difference.test.cjs`, `node qa/guide-tools.cjs` |
| 내 파티 · 개인 설정 | [편성 색인](site/my-parties.cjs), [보유 목록](site/party-collection.js), [파티 화면](site/my-parties.js), [저장한 스탯](site/stat-saves.js) | `node --test tests/site.personal.test.cjs`, `node qa/personal-tools.cjs`, `node qa/personal-tools.cjs https://pasame.github.io/fluffy-archive/` |
| 도구 모음 · 통합 가챠 | [게임별 규칙](site/draw-rules.json), [실팰 개막](site/silver-palace.json), [입력](site/limited-draws.cjs), [계산](site/limited-draws.js) | `node --test tests/site.draw-plan.test.cjs tests/site.silver-palace.test.cjs`, `node qa/guide-tools.cjs` |
| 엔드 콘텐츠 | [모드·회차](site/endgame.json), [전투 이미지](site/endgame-images.json), [화면](site/endgame.cjs), [회차·점수](site/endgame.js) | `node --test tests/site.game-extras.test.cjs tests/site.calendar.test.cjs` |
| 젠레스·등록형 파티와 등록형 장비 | [편성 유형](site/party-categories.json), [파티 묶음](site/party-browser.cjs), [필터·주소](site/party-browser.js), [장비 역검색](site/registered-equipment.cjs) | `node --test tests/site.game-extras.test.cjs tests/site.registered-catalog.test.cjs`, `node qa/game-extras.cjs` |
| 원신·이환·명조·실버 팰리스 도감 | [게임별 원본](site/game-catalogs), [이미지 목록](site/catalog-assets), [등록 스키마](site/registered-catalog.cjs) | `node --test tests/site.registered-catalog.test.cjs`로 운영 도감과 임시 예제를 모두 확인합니다. |
| 젠레스 개별 육성 페이지 | [자료 연결](site/zzz-agent-profile-data.cjs), [정적 페이지와 섹션](site/zzz-agent-profile.cjs), [장비 선택](site/zzz-agent-profile.js) | [육성·선택 테스트](tests/site.zzz-agent-profile.test.cjs) · [여섯 화면 조합에서 실사용 경로 확인](qa/game-catalog-atlas.cjs) |
| 젠레스 편성과 보스 | [자료 읽기](site/zzz-recommendation-data.cjs), [공용 편성 카드](site/zzz-recommendation-views.cjs), [개인 추천 분류](site/zzz-formation-catalog.cjs) | [편성 분류 검증](tests/site.zzz-formation-catalog.test.cjs) · `node qa/formation-journeys.cjs [홈 URL]` |
| 홈 리딤코드 | [코드·기한·출처](site/redeem-codes.json), [게임 선택·복사](site/redeem-codes.js), [스타일](site/redeem-codes.css) | [홈 생성 검증](tests/site.test.cjs), `node qa/redeem-games.cjs`로 기본 한 게임·한 줄 배치·마감 시각·만료·복사 확인 |
| 홈·게임 목록·검색·공통 화면 | [site/build.cjs](site/build.cjs), [site/visual.cjs](site/visual.cjs), [site/app.js](site/app.js), [site/styles.css](site/styles.css) | [tests/site.test.cjs](tests/site.test.cjs), [tests/site.interaction.test.cjs](tests/site.interaction.test.cjs) |
| 캐릭터·파티·육성 기준 | [본문과 파티](site/content.json), [세팅별 장비와 스탯](site/profiles.json), [파티 그룹](site/party-groups.json), [출시 캐릭터](site/hsr-roster.json), [출시 순서](site/hsr-release-order.json) | 관련 가이드 ID, 대체 가능 슬롯, 세팅·조건·각주를 확인합니다. 자체 산정한 스탯은 [tests/site.stat-calculations.test.cjs](tests/site.stat-calculations.test.cjs)로 검산합니다. |
| 정련된 새 빛(AS)·기연 성혼 | [캐릭터 ID별 강화 전후 자료와 출처](site/character-upgrades.json), [기연 성혼 본문](site/content.json), [성혼 목록](site/profiles.json) | [가이드 검증](tests/site.test.cjs). 대상 캐릭터의 적용 스위치를 전환해 효과와 일반 성혼 설명을 확인합니다. |
| 파티 코스트 | [상점·픽뚫 목록과 파티별 투자 순서](site/party-costs.json), [사본과 누적 합계](site/party-costs.cjs), [전광 소유자](site/cone-labels.json) | [가격·추천 단계 검증](tests/site.test.cjs), [교체 동작](tests/site.interaction.test.cjs). 두 비용 합계는 현재 네 명을 기준으로 계산합니다. 추천 단계와 근거는 선택한 슬롯이 등록된 편성과 모두 일치할 때 표시합니다. |
| 게임 일정·픽업·보상 | [일정 데이터 규칙](site/calendar.README.md), [일정](site/calendar.json), [픽업](site/calendar-pickups.json), [빌드](site/calendar.cjs), [표시·필터](site/calendar.js) | [tests/site.calendar.test.cjs](tests/site.calendar.test.cjs)에서 한국 날짜 경계, 그룹과 필터, 에셋을 확인합니다. |
| 젠레스 보스·회차별 추천 편성 | [보스·전투·3인 편성](site/zzz-boss-teams.json), [조회 함수](site/zzz-boss-teams.cjs), [추가·검증 방법](site/zzz-boss-teams.README.md) | `npm run test:zzz-boss-teams`로 실제 도감 ID, 대체 묶음, 양쪽 상세의 편성 연결과 KST 종료 경계를 확인합니다. |
| 장비 역검색 | [장비 색인·화면](site/equipment.cjs), [검색·선택](site/equipment.js), [스타일](site/equipment.css) | [tests/site.equipment.test.cjs](tests/site.equipment.test.cjs). 장비 ID·세트 수와 링크된 가이드의 실제 선택을 대조합니다. |
| 엔드게임 파티 편성 | [추천 편성과 출시 캐릭터 목록](site/team-planner.cjs), [검색·교체·중복 판정](site/team-planner.js), [스타일](site/team-planner.css) | [단위 검증](tests/site.team-planner.test.cjs)은 슬롯 저장 재시도, 두 탭의 변경 보존, 파티 초기화, 이전 저장 형식과 중복 출전을 다룹니다. [브라우저 검증](ui.qa.test.cjs)은 두 탭을 열어 실패한 슬롯의 복원과 미저장 안내를 확인하고 이름·초성으로 캐릭터를 선택합니다. |
| 아하 속도 계산기·파티 미리보기 | [공식·역산·행동 순서](engine.js), [설정 검증·저장·공유](state.js), [화면](app.html), [동작](app.js), [이미지](art.json) | [tests/engine.test.js](tests/engine.test.js), [tests/state.test.cjs](tests/state.test.cjs), [ui.qa.test.cjs](ui.qa.test.cjs). 가이드에서 네 슬롯과 순서, 적용·닫기 후 저장 상태를 확인합니다. |

캐릭터 속성·운명의 길은 [character-filters.json](site/character-filters.json), 세팅 조건은 [build-conditions.json](site/build-conditions.json), 전광 소유자와 성급은 [cone-labels.json](site/cone-labels.json), 실제 이미지 경로와 출처는 [assets-manifest.json](site/assets-manifest.json)에서 대조할 수 있습니다.

## 공용 도구와 개인 자료

게임 등록·도구·저장 범위·회차 검수는 [화면별 유지 기준](docs/archive-workflows.md)을 따릅니다. 게임을 추가하면 `site/game-images.json`, `site/build.cjs`의 도구 등록과 게임별 도구 경로를 함께 확인합니다. 원본 변경 후 `npm run build`로 생성물을 갱신합니다.

- [도구 순서와 게임 선택](site/tool-directory.cjs) · [주소 복원](site/tool-directory.js) · [검색](site/archive-search.js) · [진입 경로 복귀](site/catalog-navigation.js)
- [추천 편성](site/guide-parties.js) · [보유·재료 미리보기](site/party-collection.js) · [목록 개인화](site/catalog-personal.js) · [내 세팅](site/guide-loadouts.js)
- [브라우저 백업 검증](site/archive-backup.js) · [허용 ID](site/archive-backup.cjs) · [가챠 검증](site/draw-backup.js) · [재료 검증](site/material-backup.js)
- [회차 경계 점검](qa/time-boundaries.cjs) · [달력 파일과 마감 보상](site/calendar-tools.js) · [검증된 장비와 운용](site/verified-guides.cjs)

## 공개 자료실 검수

- [구현·검증표](docs/public-archive.md)에서 104개 요구 사항의 범위와 개별 확인 경로를 찾습니다. 빌드와 테스트에 필요한 자료는 모두 로컬에 둡니다.
- 공략의 무기·세트·스탯·일반 추천 멤버가 달라지면 `git rev-parse origin/main`의 결과를 사용해 `node qa/guide-changes.cjs <기준-SHA> <YYYY-MM-DD> --game=hsr`로 확인합니다. 게임과 한국 날짜를 맞추고, 이전 판을 재현하려면 `--to=<비교-SHA>`를 붙입니다. 실제 변경이 있을 때만 `--write`로 [공략 변경점](site/guide-updates.json)을 갱신합니다. 같은 날짜의 묶음을 교체하므로 다른 게임과 같은 게임의 앞선 항목이 보존됐는지 diff에서 확인하세요. 문구 교정은 제외합니다.
- [브라우저 검증](qa/public-archive.cjs)은 `node qa/public-archive.cjs`로 실행합니다. 첫 카드와 리딤 한 줄 배치, 일정 전환, 검색 20건 이후의 복귀, 변경점, 펄 내 수치 비교, 궤도 너머와 명조 에코를 320·390·1280px 라이트·다크에서 검사합니다. 로컬 서버를 실행하면 인수로 `http://127.0.0.1:8767/fluffy-archive/`를 넘겨 배포 경로도 확인합니다.
- [게임별 선택 검증](qa/public-decisions.cjs)은 `node qa/public-decisions.cjs`로 실행합니다. 비교 대상을 바꿔 속도 진단, 두 명 영입, 겹친 동료 교체와 자유 편성 취소, 딜러별 강습전, 원충·아크·촉매제, 마감 전 가챠 예산을 확인합니다. 같은 방식으로 로컬 서버의 하위 경로를 인수로 전달할 수 있습니다.
- [검색 측정](qa/search-performance.cjs)은 `node qa/search-performance.cjs 805053e5`로 실행합니다. Git 이력과 설치된 Playwright를 사용하며 첫 회는 제외합니다. CI에서는 환경에 따라 변동하는 시간으로 통과 여부를 결정하지 않습니다.
- 일정·리딤의 완료 기록은 공개 페이지에서 읽거나 쓰지 않습니다. 백업에서만 이전 키를 허용합니다. 회차 공백은 빌드와 로컬 서버, `node qa/time-boundaries.cjs --alerts`에서 확인합니다.

## 작은 이미지와 원본 관리

- [이미지 연결](site/preview-images.cjs)은 원본 `src`를 유지하고 작은 이미지가 있는 카드에 `srcset`을 추가합니다. 검색·일정처럼 동적으로 만든 이미지도 같은 경로표를 씁니다. 선택에 따라 그림이 바뀌면 `src`를 대입하기 전에 `srcset`도 갱신하세요. 미리보기가 없는 항목에는 빈 문자열을 대입합니다.
- 보통의 빌드와 검증에는 Node만 필요합니다. 이미지 원본을 바꿨다면 아래 순서로 갱신하세요. 두 번째 단계에서만 Playwright와 Chromium을 씁니다. 설치 경로는 브라우저 검수와 같은 `NODE_PATH`, `PLAYWRIGHT_CHROME_PATH`를 사용합니다.

```sh
npm run build
node qa/preview-assets.cjs --write
npm run build
npm test
```

- [미리보기 생성기](qa/preview-assets.cjs)는 빌드된 페이지가 참조하는 32KiB 이상 원본 중 용량 절감 효과가 큰 파일만 뽑습니다. 긴 변은 최대 192px, WebP 품질은 90입니다. 원본은 손대지 않습니다. `site/preview-index.json`, `site/previews/`, `site/preview-images.generated.js`와 다시 빌드한 페이지를 함께 반영하세요. 미사용 파일 경고가 있으면 목록을 대조한 뒤 정리하세요. `npm test`에서 원본과 미리보기의 해시를 비교합니다.

## 검색·편성·장비 연결

- [홈 검색](site/home-search.js)과 [통합 검색](site/archive-search.js)은 [이름·목적지 판정](site/archive-finder.js)을 공유합니다. [빌드](site/build.cjs)는 실제 도감 목차, 육성 재료 대상, 도구와 장비 ID에서 [검색 목록](site/search-directory.cjs)을 만듭니다. 생성된 `site/search-directory.generated.js`도 커밋에 포함하세요. 홈은 검색창에 초점이 들어올 때 목록을 읽습니다.
- [검색 별칭](site/character-aliases.cjs), [검색 카드](site/search-card.js), [픽업 장비 연결](site/calendar-gear.cjs), [장비별 추천 인물](site/gear-recipients.cjs)은 원본 도감과 장비 ID를 공유합니다. [검색 성능 검사](qa/search-performance.cjs)는 초기 렌더링과 결과 복귀를 검사합니다.
- 검색어로 만든 링크는 등록된 경로와 목차만 사용합니다. `?kind=schedule`에서 [일정 기간 판정](site/calendar-window.js)을 사용해 진행 중이거나 6주 안에 열리는 개별 일정을 정렬합니다. 일정 원본의 확인일을 기준으로 이미 끝난 항목만 빌드에서 제외하고, 화면은 한국 시간으로 종료 시각과 수령 기한을 다시 확인합니다.
- `node --test tests/site.findability.test.cjs`에서 캐릭터별 목차·재료와 장비 경로를 대조합니다. `node qa/findability.cjs`는 로컬 파일, `node qa/findability.cjs http://127.0.0.1:8767/fluffy-archive/`는 로컬 서버의 배포 하위 경로를 확인합니다. 검색 결과의 시간 전환과 브라우저 뒤로 가기도 포함합니다.
- `node ui.qa.test.cjs`에서 도감 첫 초상의 자연 로딩을 먼저 확인합니다. 화면 밖 이미지 전수 검사에서는 해당 테스트 안에서만 `loading="eager"`로 바꾼 다음 디코딩하세요. 개별 공략 머리글의 초상과 분류 아이콘은 처음부터 로드합니다. 보스 이미지는 원본 경로와 브라우저가 선택한 미리보기를 각각 비교합니다.
- 전역 검색에서 `data-search-name`은 원래 이름이나 도구 제목, `data-search-aliases`는 그 대상의 다른 이름입니다. 방부 추천 동료는 `data-search-related`에서 따로 대조합니다. 짧은 초성으로 찾으면 이름 일치가 먼저 나오고, 관련 방부도 종류별로 찾을 수 있습니다. `ㅌㄹㄱ` 검색에서 트리거와 머큐리를 확인하세요.
- [세 방 편성](site/zzz-room-planner.cjs)은 회차에 기록된 직접 추천과 검증된 3인 교체를 사용합니다. 시련은 세 방의 에이전트와 방부 중복을 확인하고 절망은 독립 편성으로 계산합니다. 고정한 방, 시련과 절망 간 재사용, 회차 만료는 `node --test tests/site.zzz-room-planner.test.cjs`로 검증합니다. 캐릭터에서 보스로 연결할 때는 전투 ID와 실제 팀·교체 ID를 넘깁니다.
- [에이전트 추가 능력](site/zzz-additional-abilities.json)은 편성 조건과 전투 발동 조건을 구분합니다. 빌드는 이 원본으로 `site/zzz-squad-data.generated.js`를 만들며 편성을 보여 주는 젠레스 페이지에서만 표시 스크립트를 읽습니다. 구조·예외는 `node --test tests/site.zzz-abilities.test.cjs`로 검증합니다.
- [젠레스 장비 인덱스](site/zzz-equipment.cjs)는 에이전트 도감과 같은 W-엔진·디스크 원본을 읽습니다. `?w-engine=<ID>#w-engines`, `?disc=<세팅 ID>#drive-discs`에서 실제 선택과 복귀를 확인합니다. `node qa/field-guide.cjs [홈 URL]`로 모바일·PC에서 두 게임 도구와 일정→전투 경로를 검증합니다.

캐릭터 목록·상세·스킬·편성을 추가할 때는 [캐릭터 도감 작성 기준](docs/character-guides.md)을 먼저 확인합니다. 공통 스킬 표시는 `site/skill-guide.cjs`, 데이터·이미지 검사는 `node --test tests/site.skill-guides.test.cjs`에 있습니다. `qa/guide-skills.cjs`와 `qa/character-guides.cjs`의 상호작용 검사는 `node qa/game-catalog-atlas.cjs`에서 실행합니다.

Fluffy Archive는 Node.js로 로컬 JSON과 이미지를 읽어 GitHub Pages용 정적 HTML을 생성합니다. 브라우저에서는 순수 JavaScript를 실행합니다. 프로젝트 경로 아래의 상대 링크와 오프라인 실행을 모두 지원합니다.

## 자료실 메뉴

- [공통 메뉴](site/game-catalog.cjs)에서 `character`, `party`, `tool` 순서와 보조 메뉴를 렌더링합니다. 스타레일은 `site/visual.cjs`, 젠레스는 `site/zzz-agents.cjs`, 그 외에는 `site/registered-catalog.cjs`가 목록과 편성을 공급합니다. 젠레스의 기존 `?view=agents`와 `#catalog-agents`, 각 입문 가이드의 `?view=guide`를 유지합니다.
- [빌드](site/build.cjs)의 도구 목록에서 게임별 카드와 공통 도구 모음을 만듭니다. 게임별 짧은 설명은 `hubHint`를 사용합니다. 신규 도구는 [목록 복귀](site/catalog-navigation.js)의 경로와 `data-catalog-return`을 확인합니다. 아하 단일 파일에는 빌드 시 같은 이동 코드를 포함합니다.
- 젠레스는 [guideLineups](site/zzz-formation-catalog.cjs)를 파티와 내 파티 찾기에서 공유합니다. 같은 세 명이라도 자리 순서가 다르면 다른 편성입니다. 첫 자리 에이전트의 운용 분류를 사용하고 실제 세 명의 상세에서 같은 `formation`을 열 수 있는지 검사합니다. 파티 탭은 로컬 편성 색인에서 현재 표시할 묶음만 그립니다.
- `node --test tests/site.game-extras.test.cjs tests/site.personal.test.cjs`로 여섯 게임의 탭 구성과 편성별 멤버·순서를 대조합니다. `node qa/game-extras.cjs`로 키보드·터치, 게임별 도구 진입·복귀, 편성 선택과 검색 조건 복원을 검사합니다.

## 도구·편성·회차 갱신

- 도구 모음은 `tools/index.html`, 가챠는 `tools/gacha/index.html?game=<게임 ID>` 한 곳입니다. `#tools`와 예전 `tools/silverpalace-draws/`는 호환 경로입니다. `실팰`은 짧은 게임 이름에만 씁니다. [게임 목록](site/build.cjs)의 `englishName`은 자료실의 영문 정식명, `compact`는 짧은 한국어 이름입니다. `searchNames`에 `HSR`·`ZZZ` 등 기존 약칭도 남겨 게임명과 파티 검색을 유지합니다.
- `tools/<게임 ID>-parties/index.html?member=<캐릭터 ID>`는 출시된 캐릭터와 공략에서 확인한 편성만 색인합니다. 스타레일은 기본·단일 대체·등록한 다중 대체, 젠레스는 상세에서 선택 가능한 일반 편성, 등록형 게임은 `general` 편성을 사용합니다. 실제 슬롯 순서와 원문 링크를 보존하고 대체 후보를 임의로 조합하지 마세요.
- `fluffy-party-owned-v1:<게임 ID>`는 보유로 표시한 캐릭터 ID만 저장합니다. 필수 멤버는 검색 조건이며 보유 판단에 사용하지 않습니다. 다중 탭에서 최신 보유 목록에 변경분만 적용하고, 저장이 차단된 경우 현재 화면에만 유지합니다.
- `site/draw-rules.json`에서 한정 종류·천장·재화·교환 상한·중복 획득량과 출처를 함께 갱신합니다. 실팰의 가격·탄환·상한은 `site/silver-palace.json`에 있습니다. 미확인 유료 교환 비율과 환급은 추정하지 않습니다. 게임별 입력은 브라우저의 `fluffy.draws.v1.<게임 ID>`로 분리합니다.
- 확정 예산에서는 보유분만 사용합니다. 예상 환급은 캐릭터 → 장비 순서로, 마지막 결제에 필요한 1회 또는 10연을 제외합니다. 낮은 등급은 대상 전체 수와 풀돌·미보유 수의 비율을 고정합니다. 지정 픽뚫 후보는 같은 캐릭터를 다시 얻을 때 돌파가 오릅니다. 픽업 표기 필터로 환급 후보를 줄이지 않습니다.
- [일정 보상](site/calendar.README.md)의 `rewards[].drawPreview`는 무료·수량·기한을 확인하고 중복 지급이 없는 경우에만 `true`로 둡니다. 홈과 계산기는 `rewardChoices`를 공유합니다. 미리 보기는 선택한 보상 중 수령 시점과 호환 티켓을 확인합니다. 수령 여부는 계정에서 가져오지 않습니다. 일정에서 연 티켓이 현재 목표와 다를 때는 사용자 선택으로만 목표를 바꿉니다. 선택과 수량은 보유량이나 저장값에 쓰지 않습니다.
- `?view=party`에서 `structure`는 구성, `strategy`는 전투 방식, `exclude`는 일시 제외 한 명, `with`는 고정할 멤버, `pq`는 검색어, `squad`는 선택한 편성입니다. [분류 기준](site/party-facets.json)과 [분류 함수](site/party-facets.cjs)를 목록과 내 파티 찾기에서 공유합니다. [편성 등록 기준](docs/character-guides.md#편성-이동과-검수)을 확인하고 `node --test tests/site.party-facets.test.cjs tests/site.registered-teams.test.cjs tests/site.hsr-party-lineups.test.cjs`와 `node qa/formation-journeys.cjs`로 확인합니다. 새 에코는 이미지 목록의 코스트·화음과 모든 세팅을 대조합니다.
- `games/<게임 ID>/endgame/index.html#<모드 ID>`에서 회차가 연결된 경우 일정의 ID를 그대로 씁니다. 진행 여부는 한국 시간 시작 포함·종료 제외로 판정합니다. 젠레스는 기존 보스 도감의 회차별 전투로 연결합니다. 예고·예상 회차에 미공개 정보나 확정 상태를 보충하지 않습니다.
- 일정과 자료실에서 `?round=<일정 ID>#<모드 ID>`로 같은 회차에 진입합니다. [환상극](site/endgame-theater.js)과 [회차 편성](site/multi-planner.js)의 선택·이동·복귀는 [회차 검증](qa/endgame-journeys.cjs)에서 확인합니다. `node --test tests/site.endgame-journeys.test.cjs` 후 `node ui.qa.test.cjs`를 실행합니다.
- 엔드 탭은 스크립트 실행 전에는 주소의 해시, 실행 후에는 선택한 탭을 따릅니다. `qa/game-extras.cjs`에서 스크립트를 지연시켜 첫 화면·키보드 전환·뒤로 가기를 검증합니다. 점수 계산은 `[data-eg-ready]`가 표시된 뒤 확인합니다.
- 캐릭터 도감·통합 검색·장비 역검색은 처음 로드하는 동안 입력한 값이 있으면 먼저 적용하고, 뒤로 가기와 앞으로 가기에서는 주소의 검색 조건을 복원합니다. `qa/game-extras.cjs`는 응답이 오기 전 검색어 입력과 새로 고침도 검사합니다.
- 일정 픽업은 [일정 규칙](site/calendar.README.md)에 따라 5성·S급만 등록합니다. 스타레일 예고는 `site/content.json`과 `site/skill-guides/hsr.json`, `site/assets-manifest.json`을 함께 확인합니다. 새 운명의 길은 `site/character-filters.json`에도 등록하세요.
- `node qa/registered-catalog.cjs`가 통합 도구·내 파티·스탯 저장·일정 보상·엔드 콘텐츠·에코·장비 검색 왕복 검사까지 호출합니다. 공개본은 `node qa/game-extras.cjs https://pasame.github.io/fluffy-archive/`로 확인합니다. 고정 회차와 예고 캐릭터가 교체되면 경계일·공개명·링크 검사도 갱신합니다.

### 편성·재료·저장값 변경 시

- `site/my-parties.cjs`가 만든 게임별 멤버 ID와 슬롯 순서를 파티 검색·한 자리·영입 비교·엔드 편성이 공유합니다. `?compare=1`은 영입 비교, `?try=<ID>`는 후보 지정입니다. 개인 보유값을 바꾸지 않습니다.
- `site/multi-planner.cjs`는 회차 예시와 일반 공략에 서로 다른 출처 표시를 붙입니다. `site/multi-planner.js`는 고정한 조합을 지키며 미보유 인원·회차 예시·공략 순서로 선택합니다. 동일 인물의 다른 형태, 명조 층별 피로도, 이환 시간 입력을 함께 확인하세요. 젠레스는 `site/zzz-room-planner.js`에서 에이전트와 방부 중복을 검사합니다.
- `site/materials.json`의 `characters` 키는 출시 명단과 일치해야 합니다. 각 행은 `[재료명, 첫 돌파량, 다음 돌파량, ...]`입니다. 열 수는 `caps` 원소 수와 같고, 누계 자료는 구간별 차로 바꿉니다. 한 게임에서 재료명이 같은 항목은 합산합니다. `shared`는 레벨을 공유하는 형태에만 씁니다. 근거는 [출처 문서](docs/sources.md)에 추가하세요.
- `tools/materials/index.html?game=<ID>&member=<ID>`는 해당 인물을 검색한 상태로 엽니다. 목표와 보유량은 선택 후에만 `fluffy-materials-v1:<게임 ID>`에 저장합니다. 원신 특성·무기의 요일 검색은 아시아 05시(KST) 기준이며 저장한 목표를 걸러내지 않습니다.
- `site/stat-library.cjs`로 육성표에서 비교 조건을 추출합니다. 기준·각주·선택지가 달라진 항목은 새로 입력하기 전까지 부족분을 추정하지 않습니다. 에바네시아의 아하 타임 +0.1은 `site/stat-party-speed.js`에서 기존 엔진으로 재계산합니다.
- 가챠 입력은 저장 직전 다른 탭의 최신 값에 수정한 필드만 반영합니다. 리딤 복사는 사용 기록을 만들지 않습니다. `fluffy-redeem-used-v1:`는 이전 기기의 백업·복원 호환용으로만 유지합니다.
- `node --test tests/site.planner-upgrades.test.cjs`와 `node qa/archive-upgrades.cjs`로 저장 동시성·연결 경로·회차·재료 비용을 검사합니다. 공개본은 마지막 인수로 `https://pasame.github.io/fluffy-archive/`를 지정합니다. 다음 출시 때는 미출시 명단, 회차와 확인 시각 고정 예시를 함께 갱신하세요.

## 젠레스 편성과 회차 자료

젠레스 편성은 [전투 원본](site/zzz-boss-teams.json), 새 보스와 회차·출현 이력은 [보스 도감 자료](site/zzz-boss-atlas-rotations.json), 방부는 [조건·효과](site/zzz-bangboo.json), [함께 쓰는 에이전트·근거](site/zzz-bangboo-partners.json), [초상 목록](site/zzz-bangboo-assets.json)에서 편집합니다. 보스 출시순은 [개체 ID별 첫 출시 이력](site/zzz-boss-releases.json)을 사용합니다. 신규 회차에는 시유 방 번호와 강습 시련 순번을 기록합니다. 도감 검색·초성, 추천 방부→에이전트 왕복, 현재 방 필터·종료 경계는 `node qa/field-guide.cjs [홈 URL]`로 확인합니다. 전투 인스턴스의 약점·저항과 지점 권장 속성을 구분하고, 시유·강습 출현은 개체별 전투 기록으로 검증합니다. [등록과 검증](site/zzz-library.README.md)

두 게임의 추천 무기 버튼과 선택 상세는 [공통 무기 카드](site/weapon-card.cjs)를 사용합니다. 한국어 장비명, 성급·등급, 현재 캐릭터의 추천 구분, 원래 주인을 각각 전달하세요. 젠레스는 `engines[].ownerAgentId`를 도감 ID로 조회합니다. 공용은 `null`이며 스토리 보상도 전용일 수 있습니다. 장비 근거는 원본에 보관합니다. 스타레일 캐릭터 자료의 개별 장비 전용 출처는 `topic: "equipment"`로 표시합니다. [전수 렌더링 테스트](tests/site.weapon-cards.test.cjs)

젠레스의 [형상 시네마](site/zzz-mindscape.cjs)는 추천 조건과 M1~M6 단계별 효과를 표시합니다. 미공개 효과, 미출시 프리뷰와 추천 미확인은 원본 구분을 유지합니다.

빌드가 범용 편성을 에이전트 상세에 연결하고, 각 회차의 전투가 가리키는 팀 ID로 보스 화면을 만듭니다. 보스가 없는 시유 지점도 전투 목록에 남깁니다. 고정 상성을 확인하지 못한 보스는 해당 회차의 상성을 별도로 표시합니다. 데이터 파일을 빼고 빌드하면 도감은 기존 입문 편성을, 강습전·시유 방어전 페이지는 일정표의 공식 공지를 사용합니다.

`npm run build && npm test`로 실제 자료의 ID·기간·대체 슬롯과 빌드 결과를 검사합니다. `node ui.qa.test.cjs`는 320·390·1280px에서 실제 3인 편성과 보스, 브라우저의 뒤로 가기와 자료실 링크, 추천 자료와 일정이 각각 없는 경우를 확인합니다.

## 젠레스 에이전트 추가

1. 공식 한국어 소개에서 이름·소속을, 업데이트와 상·하반기 채널 또는 무료 지급 공지에서 등급·속성·특성과 한국 첫 획득일을 대조합니다. 업데이트 당일에는 점검 종료와 실제 개방을 확인한 뒤 기준 시각을 KST로 기록합니다. 같은 인물의 별도 편성 버전에는 각각의 게임 ID를 사용합니다. [공식 에이전트 소개](https://zenless.hoyoverse.com/ko-kr/main?page=character)
2. **공식 소개만 공개**된 경우 `site/zzz-agents.json`의 `announced`와 [그림 목록](site/zzz-catalog-assets.json)의 `announcedAgents`에 같은 문자열 ID를 씁니다. 공개일 `announcementDate`, 이름·공개된 분류·초상·출처를 넣습니다. 미확인 등급, 획득일, 육성 수치, 일반 편성은 채우지 않습니다.
3. **개방 시각과 실제 게임 ID 확인** 후 `agents`로 옮깁니다. 숫자 ID는 문자열로 보존하고 `released`, `releaseStatus: "upcoming"`, `releaseVersion`, `releaseAt`을 기록합니다. [출시 공지](site/zzz-agent-releases.json)의 `upcoming`에는 같은 날짜와 `at`, `S`·`A`·`special`별 이름, 출처를 기록합니다. [육성](site/zzz-agent-profiles.json), [스킬](site/skill-guides/zzz.json), [추가 능력](site/zzz-additional-abilities.json), 그림 목록의 `agents`에 같은 ID가 필요합니다. 예고용 페이지가 있었다면 예전 주소와 저장값의 호환을 확인합니다.
4. **한국 서버에서 획득 가능**해지면 공지 명단을 `releases`로 옮깁니다. `agents`의 미출시 상태와 추가 능력의 `status`, 스킬 우선순위·재료·편성을 함께 확인하세요. 명단 `verifiedAt`과 공지 `checkedAt`은 같은 한국 확인 시각입니다. 일반 편성의 `generalVerifiedAt`은 [실제 검증한 편성](site/zzz-boss-teams.README.md) 기준입니다. 과거 회차에 새 캐릭터를 소급하지 않습니다.
5. `site/zzz-agents.json`의 `agents`에 게임 ID, 한국어 프로필, 첫 획득일, 로컬 초상과 출처 URL을 추가합니다. `aliases`에는 인게임 약칭이나 공식 풀네임을, `guide`에는 해당 버전을 실제로 다루는 가이드 ID를 적습니다. 목록과 상세는 `site/assets/zzz/agents/<ID>.webp`의 같은 초상을 사용합니다. 피로이스는 공식 전용 기호(∞ 형태)를 등급으로 표시하고, 게임 데이터의 내부 S 분류는 `internalRank`와 상세 설명에 기록합니다. 기본 속성이나 특성이 새로 생기면 `site/zzz-agents.cjs`의 필터 목록도 갱신합니다. [피로이스 공식 소개 카드](https://zenless.hoyoverse.com/en-us/news/164674)
6. `npm run build && npm test`로 공지 명단·등급별 인원·ID·생성 카드·초상·가이드 경로를 대조합니다. 아래 브라우저 검증으로 세 너비에서 카드 전체를 열어 상세·이미지 디코딩·초점 복귀를 검사합니다. 320×568에서는 상단이 두 줄로 배치되는 조건의 첫 카드와 스크립트 없이 열리는 기존 입문 가이드 링크도 확인합니다. 별도 편성 버전은 게임의 편성 초상과 도감 얼굴을 나란히 놓고 대조합니다.

개별 페이지 주소는 `games/zzz/agents/<게임 ID>/index.html`입니다. `?w-engine=`와 `?disc=`에 선택한 장비 ID를 담을 수 있습니다. 도감 링크는 프로젝트 하위 경로와 로컬 파일에서 열리는 상대 경로를 씁니다. [도감 이동 코드](site/catalog-navigation.js)는 각 게임의 목록·상세 머리글에 인라인으로 포함됩니다. 내 파티 찾기 결과나 파티 목록의 멤버 링크에서 같은 탭으로 처음 이동할 때만 공략의 선택된 편성에 초점을 둡니다. 지연 스크립트가 기본 팀을 교체한 뒤와 첫 스크롤이 끝난 뒤의 제목 위치를 검사하고, 공유 주소·새 탭·방문 기록 복귀의 위치를 유지하세요. 링크를 누른 방문 기록에 카드의 화면 위치, 필터 줄의 스크롤과 초점을 기록합니다. [복귀 검사](qa/zzz-recommendations.cjs)는 외부 스크립트를 잠시 보류한 상태에서도 에이전트와 보스 사이를 왕복합니다.

스타레일 4인 파티의 기본·대체 멤버는 파티 목록 색인과 개인 상세의 가능한 편성에 모두 연결합니다. 링크의 `member`는 현재 캐릭터 ID, 대체의 `slot`은 원래 멤버 ID이며, 환락 통합은 `party` 선택도 유지합니다. 초기화와 투자 순서 선택은 고정 슬롯을 보존합니다. 젠레스는 확인된 3인 전체를 운용별로 분류하고 `?formation=<편성ID>#recommended-teams`로 복원합니다. 로빈의 주력 선택과 레미엘의 풍화·혼돈·하이퍼캐리는 [편성 자료 계약](site/zzz-boss-teams.README.md)에 있습니다.

스타레일·젠레스 캐릭터 필터는 작은 화면에서도 세 분류를 모두 표시합니다. 각 줄이 독립적으로 가로 스크롤되며, 공유 주소의 선택 항목과 상세에서 돌아온 필터 위치를 검사합니다. 320×568에서 Tab 키로 각 줄의 마지막 버튼까지 이동할 수 있고 첫 캐릭터의 얼굴과 이름이 보여야 합니다.

젠레스 목록·상세의 표기와 이미지는 도감 행의 `rank`·`element`로 결정합니다. 필터에서 기본 분류가 다르면 `internalRank`·`baseElement`를 기록하세요. 예전 고유 속성·등급이 들어간 공유 주소도 이 값으로 복원됩니다. 검색 별칭으로 선브링어를 입력하면 태양을 가져온 자의 페이지가 열립니다.

에이전트의 스킬·W-엔진·디스크·형상은 [육성 원본](site/zzz-agent-profiles.json), 보스·에이전트·장비의 그림과 원본 주소는 [이미지 목록](site/zzz-catalog-assets.json)에 있습니다. [등록 문서](site/zzz-library.README.md)에 고유 상성, 회차 효과, 개체별 초상을 구분하는 방법이 있습니다. `npm run test:zzz-library`는 도감 ID, 장비 연결, 로컬 파일의 해시와 이미지 보류 내역을 검사합니다.

홈·자료실의 대표 아이콘은 [게임별 이미지](site/game-images.json)의 `local`로 정합니다. 검색은 캐릭터 초상, 편성의 대표 멤버, 공통 가이드의 게임 아이콘을 사용합니다. `node qa/game-catalog-atlas.cjs`는 로컬 파일에서, `node qa/game-catalog-atlas.cjs https://pasame.github.io/fluffy-archive/`는 공개 사이트에서 미출시 캐릭터 검색, 클라렛→쿠사리쿠 왕복, 시유 회차별 11개 전투를 검사합니다. 두 명령 모두 전체 브라우저 QA와 같은 Playwright 환경을 사용합니다.

### 스탯과 출처

[공통 표](site/character-guide.cjs)는 권장·종결 두 열을 사용합니다. 스타레일은 `targetBuilds[].targetStats[]`의 `value`와 `final`, 젠레스와 등록형 도감은 `recommended`와 `final`을 씁니다. 발동점의 값과 조건은 `breakpoint`에, 전용 광추·돌파처럼 종결 열 전체에 적용되는 조건은 스타레일 `finalCondition`에 둡니다. [스타레일 계산 검증](tests/site.stat-calculations.test.cjs)은 해당 전제에서 행동 횟수와 효과 상한을 다시 계산합니다.

[세팅별 확인표](docs/stat-gaps.md)와 대조할 때는 캐릭터 ID, 세팅 ID, 스탯 이름, 권장 또는 종결 칸을 함께 봅니다. 새 수치를 넣으면 해당 사유와 개수를 갱신합니다. 젠레스의 전용 엔진·6번 디스크·세트 고정 수치는 `tests/site.stat-calculations.test.cjs`에서 별도로 계산합니다.

목표 칸의 `data-stat-value`는 각주나 부가 조건을 제외한 원문입니다. 수치·경계·범위는 그대로 비교합니다. 공백으로 구분한 `/` 또는 `또는` 양쪽이 같은 단위의 목표일 때는 직접 고른 값만 비교합니다. 조건만 있는 행과 빈칸은 그대로 둡니다. **저장**을 누른 수치와 목표 선택만 `fluffy-stat-v1:` 아래에 페이지·세팅·권장/종결별로 저장합니다. 표의 항목·조건·목표가 달라지면 이전 값을 적용하지 않습니다. 입력값은 URL이나 서버로 보내지 않습니다. 다른 탭에서 저장하면 미편집 값만 갱신하고 입력 중인 값은 유지합니다. **입력 지우기**는 현재 세팅의 선택한 기준만 지웁니다. `node qa/registered-catalog.cjs`는 [도구와 비교 표](qa/guide-tools.cjs)도 검사합니다.

상세의 `profileReferences`는 URL별로 한 번만 출력하고 근거 범위를 함께 표시합니다. 장비 전용 원문은 원본에 보존하고, 공통 하단 링크는 [자료 출처](docs/sources.md)로 연결합니다. 출시 예고 광추의 그림과 버전은 [차기 광추](site/hsr-upcoming-assets.json)에 두고 출시 명단·장비 역검색과 구분합니다.

### 새 게임 도감 등록

원신(`genshin`)·이환(`nte`)·명조(`wuwa`)·실버 팰리스(`silverpalace`)의 캐릭터 도감은 `site/game-catalogs/<게임ID>.json`, 입문 가이드는 `site/content.json`에서 관리합니다. [등록 스키마](site/registered-catalog.cjs)와 [캐릭터 도감 작성 기준](docs/character-guides.md)에 따라 공식 플레이어블 예고부터 등록하고 날짜·분류·육성 자료는 확인되는 시점에 채웁니다. 분류 아이콘은 [원본 및 해시](site/catalog-facet-assets.json)에 등록합니다.

초상·장비·스킬 등 새 그림은 `site/assets/<게임ID>/`에 보관합니다. 원신·명조·이환은 예고 초상의 근거를 캐릭터 원본에 남기고 출시 때 [게임별 이미지 기록](site/catalog-assets)에 등록합니다. 실팰은 예고부터 등록합니다. [초상과 장비 이미지 기준](docs/character-guides.md#초상과-장비-이미지)을 확인하세요.

`?weapon=<ID>#weapons`와 `?build=<ID>#equipment`는 장비 검색 결과, `?formation=<ID>`는 같은 편성의 동료 페이지에 사용합니다. 실제 섹션이 없는 예고 캐릭터에는 연결하지 않습니다.

실팰의 [장비 역검색](site/registered-equipment.cjs)은 동기·4세트와 세팅에 독립적인 `#epiphany-<ID>`, `#catalyst-<ID>`를 색인합니다. [등록 규칙](docs/character-guides.md#실버-팰리스-동기장비)에 따라 도감과 이미지 원본을 바꾸고 빌드 후 `node --test tests/site.silver-palace.test.cjs tests/site.game-extras.test.cjs tests/site.registered-catalog.test.cjs`를 실행합니다. `node qa/guide-tools.cjs`는 최신순 복원, 신데렐라 동기·장비 선택, 동명의 깨달음 이동을 확인합니다.

[fixture](qa/fixtures/catalog/fixture.cjs)는 명조 ID로 가상 데이터와 로컬 그림을 임시 루트에만 등록합니다. `node --test tests/site.registered-catalog.test.cjs`는 검색·목록·상세·편성의 정적 출력과 잘못된 등록 거부를 검사합니다. 공개 자료나 운영 도감 데이터에 fixture를 넣지 않습니다.

`node qa/registered-catalog.cjs`는 임시 도감 왕복과 함께 운영 도감의 검색·모바일 장비 선택·편성 동료 이동 및 복귀를 확인합니다. 실제 명단만 검사할 때는 `node qa/catalog-rosters.cjs`를 실행합니다. 공개본 검사는 `node qa/catalog-rosters.cjs https://pasame.github.io/fluffy-archive/`로 실행합니다. 320·390·1280px에서 밝은 테마와 어두운 테마를 나누어 확인합니다.

## 기능을 연결하는 기준

- 대체 편성의 추천 순서는 `site/party-costs.json`의 `parties[가이드 ID].variants`에 추가합니다. `replacements`는 기본 슬롯 ID와 대체 캐릭터 ID의 대응입니다. 여러 자리를 동시에 바꾸는 조합은 한 항목에 함께 적습니다. `steps`의 `1505:E1`·`1505:S1`은 이 가이드의 기본 단계와 설명을, `@8010:E1`은 최상위 `sharedSteps`의 공통 효과를 참조합니다. 조건이나 설명이 바뀌면 `member`, `eidolon` 또는 `cone`, `reason`, `source`를 직접 적습니다. `note`에는 해당 조합의 판단 조건을, `sources`에는 편성 근거를 남깁니다.
- 장비 추천은 캐릭터 가이드와 역검색이 같은 원본을 사용합니다. 유물은 각 `targetBuilds`의 `relicBuild` 또는 `relicBuildId`가 가리키는 세팅을 읽습니다. 결과의 `?build=<세팅 ID>#relics` 또는 `?cone=<광추 ID>#cones` 링크는 가이드에서 해당 항목을 엽니다. 구형 가이드는 `relicBuilds`에서 `?relic=<세팅 ID>#relics`로 연결합니다. 광추 소유자·재련 표기는 [공통 표시 함수](site/cone-labels.cjs)를 사용합니다.
- 파티 도구는 출시 캐릭터의 프로필로 공용 선택 목록을 만듭니다. 추천 편성의 시작 멤버는 `party.members`, 자리별 대체 추천은 `alternatives[].replaces`를 사용합니다. 도구에서는 메인 딜러를 포함해 네 자리를 모두 바꿀 수 있습니다. 파티 가이드의 `coreMemberIds`는 기존 고정 딜러를 지정합니다.
- 엔드게임 편성의 저장 키 `fluffy-team-planner-draft-v1`과 기존 데이터는 계속 사용합니다. 슬롯 재시도는 같은 편성에서 마지막으로 읽은 슬롯 값과 토큰이 일치할 때 적용합니다. `선택 없음`은 파티 키에 `null`을 저장합니다. 해제 시점을 구분하는 `emptyRevision`은 이전 버전도 편성 교체 시 삭제하는 `:original:0:discard` 키에 보관합니다. 첫 슬롯은 중복으로 탈락할 수 없으며, 객체형 표식은 빈 파티에서만 사용합니다.
- 중복 판정은 화면에 표시한 파티의 캐릭터 ID를 사용하며, 개척자와 Mar. 7th의 운명의 길 전환은 캐릭터별로 묶습니다. 2파티로 바꾸면 세 번째 편성은 페이지 안에서 유지하고, 3파티로 돌아올 때 다시 판정합니다.
- 환락 가이드의 계산기 연결은 [site/visual.cjs](site/visual.cjs)의 `CALCULATOR_SLOTS`에서 가이드 ID를 계산기 캐릭터 ID와 예시 마을 속도에 대응시킵니다. 현재 네 명을 `?preview=guide#guide-party=…`로 전달하고 수신 측에서 검증합니다. 지원하지 않는 멤버가 있으면 해당 이름을 보여 줍니다.
- 일반 계산기 공유 링크는 `#aha=`, 저장 키는 `aha-calculator-v3`입니다. 가이드 미리보기의 편집·예시·초기화는 사용자 적용 전까지 별도 상태로 다룹니다. 종료할 때 브라우저에 저장된 최신 설정을 다시 읽습니다.
- 홈 리딤의 `validThrough`와 일정의 `end`는 마감 포함 여부가 다릅니다. [입력 예시와 배포 유형](docs/content-updates.md#같은-공지의-마감-입력-예시)을 확인하세요.
- 출시 예고가 실제 출시로 바뀌면 캐릭터·장비·추천 편성·육성 재료와 검색을 함께 확인하세요. 예고 인원이 0명이면 미출시 필터도 사라집니다. `node qa/registered-catalog.cjs`가 필터 표시와 목록 복귀를 검사합니다.
- 홈, 게임별 자료실, 통합 검색, 사이트맵은 [site/build.cjs](site/build.cjs)의 도구 목록을 사용합니다. 도구 전용 스크립트와 스타일은 해당 페이지에서만 읽습니다.

## 빌드·검증·머지

[build.js](build.js)가 계산기 원본을 `tools/aha/index.html` 하나에 묶고 Canvas 사본을 만듭니다. [site/build.cjs](site/build.cjs)는 루트 `index.html`, `games/`, `guides/`, `search/`, 도구 모음 `tools/index.html`과 `tools/*/index.html`, `sitemap.xml`을 생성합니다. 추적 중인 생성물과 새 도구 페이지는 원본 변경과 같은 PR에 포함합니다. Canvas 사본은 로컬 생성물로 Git에서 제외합니다.

- PR 직전에 다시 원격을 fetch하고 열린 PR을 조회합니다. 최신 `origin/main`을 작업 브랜치에 반영한 뒤 `npm run build && npm test`를 실행합니다. 생성 HTML에서 충돌이 생기면 양쪽 원본 변경을 보존하고 재빌드합니다.
- 화면 변경은 320·390·1280px에서 직접 조작합니다. 키보드, 좁은 화면 넘침, 선택 복원, 실제 이미지와 링크를 확인합니다. 자료실 도구는 프로젝트 접두 경로와 로컬 파일에서도 열어 봅니다.
- 설치된 Playwright로 `node ui.qa.test.cjs`를 실행하면 계산기·가이드 미리보기, 장비 세팅 링크, 2·3파티 전환, 별 필터, 일정 자동 갱신과 팝오버의 포인터 이동을 실제 브라우저에서 검증합니다. 필요에 따라 `NODE_PATH`, `PLAYWRIGHT_CHROME_PATH`를 지정합니다. 브라우저에서 파일 주소를 열 수 없는 환경에서는 프로젝트 서버를 실행하고 `QA_HTTP_ORIGIN=http://127.0.0.1:8767`을 지정합니다. 그 밖의 HTTP 주소는 차단합니다. 기존 디렉터리를 `QA_SCREENSHOTS_DIR`에 지정하면 화면을 저장합니다.
- `node qa/formation-journeys.cjs [홈 URL]`은 320·390·1280px에서 두 게임의 검색 복귀, 스타레일 대체 자리 링크, 젠레스 보스 검색과 편성 변경을 검증합니다. 세베리안의 한 자리·두 자리 교체, 남궁우의 딜러 특성과 후보 수, 레미엘의 직접 선택과 방부 왕복을 확인합니다. 홈 URL을 생략하면 빌드된 로컬 `index.html`을 엽니다. 서버와 공개 사이트의 홈 주소 끝에는 `/`를 둡니다.
- `node qa/zzz-squad-conditions.cjs [홈 URL]`은 같은 세 너비와 밝은·어두운 모드에서 추가 능력 표정과 키보드·터치 도움말, 딜러·방부 비교, 소속 로고와 시련·절망의 편성 재사용을 검증합니다. 홈 URL을 생략하면 인터넷을 끊은 로컬 파일로 실행하며, 테스트 브라우저의 시각은 검증할 회차 안에 고정합니다. 이 검사는 CI에서도 실행합니다.
- `node qa/field-guide.cjs`는 보스의 출현 이력, 현재 회차·종료 경계, 고정·회차 상성과 구형 공유 주소, 방부와 추천 편성의 왕복을 검사합니다. 아이콘·초상을 교체하면 `node tests/site.zzz-boss-portraits.test.cjs`로 게임 원본과 대조합니다.
- [CI](.github/workflows/ci.yml)는 빌드·테스트 후 추적 파일 변경과 미추적 산출물까지 검사합니다. PR에 검증 결과와 공유 파일·형식의 변경 사항을 적고 최신 커밋의 CI를 확인합니다.
- 머지를 요청받으면 한 건씩 진행합니다. 다음 PR에 새 `origin/main`을 반영한 뒤 앞선 기능과 다음 기능을 함께 검증하고 CI를 다시 확인합니다. GitHub Pages는 `main`의 루트에서 배포됩니다.

## 문서 유지

기능의 변경 경위와 PR별 유지 사항은 [변경 이력](versions.md)에 기록합니다. 새 화면을 작성할 때는 [에이전트 작업 지침의 화면 표기](AGENTS.md#화면-표기)를 확인합니다.

사용법과 진입 경로는 [README](README.md), 원본 위치·데이터 계약·테스트·배포는 이 문서, 화면 원칙과 에셋 출처는 [DESIGN](DESIGN.md), 일정 의미와 시간 규칙은 [일정 문서](site/calendar.README.md)에서 관리합니다. 변경한 항목의 설명·명령·링크를 같은 PR에서 갱신하고 실제로 확인합니다. [AGENTS.md](AGENTS.md)는 새 에이전트의 시작점입니다.

[계산 근거](docs/history/REFERENCE.md)와 [10월 14일](docs/history/VERIFICATION-2026-10-14.md)·[10월 17일](docs/history/VERIFICATION-2026-10-17.md) 기록은 당시 계산기 버전의 자료입니다. 현재 동작은 위의 기능별 원본과 테스트에서 확인합니다.
