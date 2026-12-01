# Fluffy Archive 변경 이력

`main`에 반영된 변경을 최근 시기부터 정리했습니다. 날짜는 한국 시간(KST)의 머지일입니다. 2026년 12월 1일까지 별도의 사이트 릴리스 태그가 없어, 아래 제목에는 당시 게임 버전과 주요 기능을 사용했습니다. 같은 표 안에서는 적용된 순서로 읽으시면 됩니다.

## 2026년 12월 1일 · 스타레일 4.7 자료 확장과 4.8 출시 예고

| 변경 | 유지할 사항 | PR |
| --- | --- | --- |
| 엘렌 조·아스트라 야오 출시 예고와 성급 필터를 추가했습니다. | 당시 목록은 출시 94종과 예고 2종입니다. 기본값은 미출시 포함이며, 끄면 출시 캐릭터만 남습니다. 예고 카드에는 `4.8 미출시`를 표시합니다. | [#41](https://github.com/Pasame/fluffy-archive/pull/41) |
| 장비 역검색과 엔드게임 두 파티 편성을 열고, 환락 가이드에서 교체한 네 명을 계산기로 보냅니다. | 역검색은 실제 추천 세팅을 엽니다. 전반·후반 중복은 슬롯별로 표시합니다. 계산기의 예시 속도는 직접 적용할 때 저장합니다. | [#43](https://github.com/Pasame/fluffy-archive/pull/43) |
| 일정표에 72시간 내 마감과 참여·수령 체크를 추가하고 주차의 버전 예상을 바로잡았습니다. | 버전 기간이 끝날 때는 `버전 종료`만 표시합니다. 이벤트 참여와 코드 수령은 별도 기한이며, 체크는 원래 일정 ID와 행동별로 저장합니다. | [#42](https://github.com/Pasame/fluffy-archive/pull/42) |
| 정련된 새 빛(AS) 10명·기연 성혼 3명의 강화 전후 비교와 기존 파티 46개의 추천 코스트를 추가했습니다. | 교체하면 현재 네 명의 명함 비용을 다시 계산합니다. 추천 투자 근거에는 적용 대상과 중첩을 명시합니다. 마이데이 전광의 최대 HP 보너스는 1중첩 +18%, 5중첩 +30%이며, 에버나이트 1돌은 아군 기억 정령의 피해에 적용됩니다. | [#44](https://github.com/Pasame/fluffy-archive/pull/44) |
| 변경 이력과 한국어 화면 표기 기준을 정리했습니다. | 기능을 변경하는 PR에는 유지할 동작과 검증 위치를 함께 기록합니다. | [#45](https://github.com/Pasame/fluffy-archive/pull/45) |
| 엔드게임 도구에서 2·3파티를 자유 편성하거나 추천 조합의 모든 슬롯을 교체할 수 있습니다. 마감 목록은 같은 시각끼리 묶고, 일정 막대에서 상세 창으로 이동할 때 창을 유지합니다. 캐릭터 성급은 별로 표시합니다. | 2파티로 전환하면 세 번째 편성을 보관하고 중복 검사에서 제외합니다. 마감 체크는 일정별로 저장합니다. 별은 스크린 리더에서 ‘4성’·‘5성’으로 읽힙니다. | [#46](https://github.com/Pasame/fluffy-archive/pull/46) |
| 46개 파티의 투자 순서를 누적 코스트로 표시하고 슬롯별 대체 후보를 접었습니다. 현재 편성의 명함과 전원 2돌·전광 1재 합계를 함께 계산합니다. | 금빛 영혼·선택형 픽뚫 캐릭터의 모든 돌파와 교환 광추의 모든 재련은 0코입니다. 이격은 캐릭터 ID로 구분합니다. 4돌은 해당 파티의 효과가 뚜렷할 때만 추천합니다. | [#47](https://github.com/Pasame/fluffy-archive/pull/47) |
| 13개 파티 가이드에 대체 편성 24개의 투자 순서를 추가했습니다. 교체할 자리를 한 번에 선택하고 돌파·전광의 누적 코스트를 볼 수 있습니다. | 추천 단계와 근거는 네 슬롯이 일치할 때만 표시합니다. 다른 조합도 명함·전원 2돌 목표는 즉시 갱신합니다. | [#50](https://github.com/Pasame/fluffy-archive/pull/50) |

## 검토 중 · 홈 리딤코드

게임 자료실 아래에서 공용 코드를 펼쳐 복사할 수 있습니다. 공지된 기한이 지나면 자동으로 숨기고, 날짜만 알려진 코드에는 시간을 표시하지 않습니다. 만료된 코드의 복사 안내를 지우고 해당 행의 초점을 목록 제목으로 돌려줍니다. [#51](https://github.com/Pasame/fluffy-archive/pull/51)

## 2026년 11월 28일 · 다섯 게임 일정표와 사이트 공통 기능

| 변경 | 유지할 사항 | PR |
| --- | --- | --- |
| 홈에 픽업·이벤트·보상·국내 공식행사의 6주 일정표를 추가했습니다. 자료실을 일정표 위에 배치하고, 주차별 게임 버전과 같은 기간의 픽업을 표시했습니다. | 기본 선택은 픽업·인게임·공식 방송·버전 업데이트입니다. 국내 공식행사는 게임 선택과 독립적으로 켭니다. | [#29](https://github.com/Pasame/fluffy-archive/pull/29) · [#30](https://github.com/Pasame/fluffy-archive/pull/30) |
| 진행 중인 일정 묶음, 기간에 비례한 막대와 오른쪽 요약, 엔드 콘텐츠와 패스 분류를 추가했습니다. 다섯 게임의 일정·픽업·보상 근거를 재검증했습니다. | 같은 게임·버전·분류·종료 시각이어야 묶을 수 있습니다. 오늘 이후 시작하는 항목은 시작 시각도 일치해야 합니다. 요약은 두 줄 이내, 상세에는 각 원래 기간과 획득 조건을 표시합니다. | [#31](https://github.com/Pasame/fluffy-archive/pull/31) · [#32](https://github.com/Pasame/fluffy-archive/pull/32) · [#33](https://github.com/Pasame/fluffy-archive/pull/33) |
| CI에서 빌드·테스트·생성물 일치를 확인하고, 달력 이미지와 홈에 포함하는 일정 데이터 및 검색 색인을 경량화했습니다. | 에셋 경로와 검색 범위를 유지합니다. 조사용 출처는 일정 원본에 보관합니다. | [#34](https://github.com/Pasame/fluffy-archive/pull/34) · [#35](https://github.com/Pasame/fluffy-archive/pull/35) |
| 일정 필터 저장, 한국 시간 D-day, 확인된 스타레일 픽업의 육성 가이드 연결을 추가했습니다. | 전체 해제도 저장한 선택입니다. 연결할 육성 가이드가 확인된 픽업만 내부 링크를 제공합니다. | [#36](https://github.com/Pasame/fluffy-archive/pull/36) |
| 환락 기본 편성을 아하 계산기 미리보기로 열고, 한글 초성 검색과 공유용 메타데이터·사이트맵을 추가했습니다. | 미리보기와 저장된 내 편성을 분리합니다. 파티에서 여러 이름을 검색하면 한 편성 안에서 모두 일치해야 합니다. | [#37](https://github.com/Pasame/fluffy-archive/pull/37) · [#38](https://github.com/Pasame/fluffy-archive/pull/38) |
| 계산기 반응형 CSS를 정리하고 자료실·계산기에 시스템·라이트·다크 선택을 추가했습니다. | 모바일 터치 영역, 키보드 초점, 글자 확대를 유지합니다. Canvas 계산기는 호스트 테마를 따릅니다. | [#39](https://github.com/Pasame/fluffy-archive/pull/39) · [#40](https://github.com/Pasame/fluffy-archive/pull/40) |

## 2026년 11월 24~27일 · Fluffy Archive 공개와 스타레일 육성·파티

| 머지일 | 변경 | 유지할 사항 | PR |
| --- | --- | --- | --- |
| 11/24 | 이름 변경 후 Pages 링크를 갱신하고 다섯 게임 자료실을 공개했습니다. 기존 계산기는 `tools/aha/`로 옮겼습니다. | 기존 계산기 공유 주소와 오프라인 단일 HTML 사용을 지원합니다. | [#16](https://github.com/Pasame/fluffy-archive/pull/16) · [#17](https://github.com/Pasame/fluffy-archive/pull/17) |
| 11/25 | 캐릭터 얼굴·이름 검색, 파티 유형, 광추 이미지와 유물 6부위를 도입했습니다. 반디·카프카 육성과 슬롯별 대체 후보를 추가했습니다. | 대체 후보는 교체할 멤버에 붙입니다. 유물 세팅을 바꾸면 해당 부위의 이미지와 주옵션·부옵션도 바뀝니다. | [#18](https://github.com/Pasame/fluffy-archive/pull/18) · [#19](https://github.com/Pasame/fluffy-archive/pull/19) |
| 11/25 | 속성·운명의 길 아이콘 필터, 3단계 육성 스탯과 각주를 추가했습니다. 정적 자산 URL에 내용 해시를 붙이고 공략 설명을 조건·수치 중심으로 줄였습니다. | 이름·속성·운명의 길 필터는 함께 적용합니다. 간단한 설명에도 마을·전투 기준과 발동 조건은 남깁니다. | [#20](https://github.com/Pasame/fluffy-archive/pull/20) · [#21](https://github.com/Pasame/fluffy-archive/pull/21) · [#22](https://github.com/Pasame/fluffy-archive/pull/22) |
| 11/25 | 4.7 출시 캐릭터 육성 94종과 복수 대체 얼굴을 추가했습니다. 파티 54편을 46편으로 통합하고 환락 하이퍼캐리의 딜러 선택과 캐릭터 정렬을 도입했습니다. | 고정 딜러를 보호합니다. 환락 딜러를 바꾸면 그 편성의 운영·대체 후보로 전환합니다. 출시순·가나다순 모두 양방향입니다. | [#23](https://github.com/Pasame/fluffy-archive/pull/23) · [#24](https://github.com/Pasame/fluffy-archive/pull/24) |
| 11/27 | 스탯 출처를 재검증하고 94종을 242개 육성 세팅으로 구분했습니다. 특정 수치와 공통 조건의 각주 위치를 나눴습니다. | 확인된 값이 없는 단계는 `—`로 둡니다. 직접 산정한 준종결에는 행동 횟수 등 계산 근거를 붙입니다. | [#25](https://github.com/Pasame/fluffy-archive/pull/25) · [#26](https://github.com/Pasame/fluffy-archive/pull/26) |
| 11/27 | 파티를 메인 딜러 출시일순으로 정렬하고, 편성 검색·대체 미리보기·세팅 조건과 광추 성급 표시를 추가했습니다. | 지원 캐릭터 출시일이 파티 순서를 바꾸지 않습니다. 광추의 원래 소유자, 별 개수, 적용한 재련 단계를 구분합니다. | [#27](https://github.com/Pasame/fluffy-archive/pull/27) · [#28](https://github.com/Pasame/fluffy-archive/pull/28) |

## 2026년 11월 8~23일 · 아하 계산기 4.7 단일 화면

| 머지일 | 변경 | 유지할 사항 | PR |
| --- | --- | --- | --- |
| 11/8 | 4.7 계산을 기본 화면으로 통합했습니다. 새 설정에서 아하의 진입 행적을 기본 적용하고 직전 4.7 저장·공유 설정을 이관했습니다. | 4.6 화면 전환은 이때 종료됐습니다. 아하 미보유·미편성의 기초항 80은 4.7에도 쓰입니다. | [#10](https://github.com/Pasame/fluffy-archive/pull/10) |
| 11/9 | 캐릭터·속도 장비 이미지를 도입하고 선택창에도 초상·운명의 길·속성 아이콘을 표시했습니다. 아하를 목록 앞으로 옮기고 전광 우선 순서와 기타 광추를 마련했습니다. | 키보드와 터치로 선택할 수 있고 닫으면 초점이 돌아옵니다. 효과 없는 광추를 택해도 속도가 바뀌지 않습니다. | [#11](https://github.com/Pasame/fluffy-archive/pull/11) · [#12](https://github.com/Pasame/fluffy-archive/pull/12) · [#13](https://github.com/Pasame/fluffy-archive/pull/13) |
| 11/23 | 편성 입력의 두 줄 배치, 핵심 결과와 선택 상태 중심의 화면, 큰 글자 대응을 정리했습니다. | 작은 화면에서 캐릭터와 마을 속도를 먼저 입력할 수 있고, 선택은 색과 체크 표시로 확인합니다. | [#14](https://github.com/Pasame/fluffy-archive/pull/14) · [#15](https://github.com/Pasame/fluffy-archive/pull/15) |

## 2026년 10월 · 아하 계산기 4.6과 선택형 4.7 베타

| 머지일 | 당시 변경 | 참고할 사항 | PR |
| --- | --- | --- | --- |
| 10/1 | 마을 속도 입력 기반 계산기의 제목을 정리하고 게임 버전을 `스타레일 4.6`으로 표시했습니다. | 최초 파티 편성·속도 입력은 이 PR 이전의 초기 구현입니다. | [#1](https://github.com/Pasame/fluffy-archive/pull/1) |
| 10/5 | 4.6에서 복사해 여는 별도 4.7 베타 패널을 추가했습니다. 자동 이벤트 수치 오류를 고치고 모바일 입력을 앞에 배치했습니다. 행동 순서를 기본 공개하고 보유 선택을 편성과 연동했습니다. | 당시 두 모드의 설정은 독립적이었습니다. 자동 수치로 전환해도 잘못된 시간·수동 입력 검증은 유지했습니다. | [#2](https://github.com/Pasame/fluffy-archive/pull/2) · [#3](https://github.com/Pasame/fluffy-archive/pull/3) · [#4](https://github.com/Pasame/fluffy-archive/pull/4) |
| 10/7~13 | 베타 4.6.51의 속도 행적과 4.6.52의 한국어 스킬 설명을 대조했습니다. | 아하의 속도 조건을 충족해 얻는 환락도와 속도 증가 효과를 구분합니다. 이 번호는 당시 베타 데이터 버전입니다. | [#5](https://github.com/Pasame/fluffy-archive/pull/5) · [#6](https://github.com/Pasame/fluffy-archive/pull/6) |
| 10/14 | 장비·효과 설명을 접고 핵심 결과를 우선 표시했습니다. 지정 행동값(AV)·행동 순서 목표의 속도 역산, 장신구 효과, 설정 저장·공유를 추가했습니다. | 역산 후보는 실제 행동 시뮬레이션으로 확인합니다. | [#7](https://github.com/Pasame/fluffy-archive/pull/7) · [#8](https://github.com/Pasame/fluffy-archive/pull/8) |
| 10/17 | 베타 4.6.53의 필살기·6돌 첫 필살기 행동 게이지와 진입 행적 조건을 반영했습니다. | 게이지 증가와 추가 턴은 다른 효과입니다. 당시 진입 행적은 선택 항목이었고, 4.7 통합에서 기본값이 바뀌었습니다. | [#9](https://github.com/Pasame/fluffy-archive/pull/9) |
