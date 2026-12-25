# 젠레스 추가 능력 자료

`zzz-additional-abilities.json`은 2026-12-09 KST에 확인한 한국어 출시 클라이언트 **3.4.0 Rev. 21131851**을 기준으로 작성했습니다. 명단 65개 ID의 페이지를 각각 확인했습니다. 한국에서 출시된 64명은 판정에 들어가며, 추출본에 있더라도 2027-01-01부터 배너에서 획득하는 카프카는 현재 미출시로 둡니다. [3.4 한국 공지](https://zenless.hoyoverse.com/ko-kr/news/167559) · [카프카 획득 시작일](https://zenless.hoyoverse.com/ko-kr/news/167400) · [한국어 추출본 명단](https://zzz.gachabase.net/agents/release/3.4.0/21131851?lang=ko) · [배포 리비전 이력](https://zzz.gachabase.net/changelog/release)

## 조건과 효과

- `sourceUrl`은 ID별 한국어 핵심 스킬에, `potentialSourceUrl`은 같은 리비전의 잠재력 설명에 연결합니다. 공개 팬 데이터베이스에 추출된 원문을 대조했고 편성 조건과 전투 효과는 읽기 쉬운 한국어로 요약했습니다. 실제 인게임 전투 재현 결과는 아닙니다.
- `alternatives` 바깥 배열은 OR입니다. 한 대안 안의 요구 사항은 모두 충족해야 합니다. 조건을 검사할 때는 항상 본인을 제외하며, 같은 동료가 여러 대안을 만족하더라도 한 번만 표시합니다. 두 명 이상을 요구하는 조건에는 `min`을 지정합니다.
- 같은 속성·진영은 도감 표시명으로 비교하지 않습니다. 서리·현묵·서슬·요원은 기본 속성 ID 202·205·200·201을 사용하고, 루멘은 별도 ID 300으로 판정합니다. 실버와 오볼로스는 진영 ID 5, 형사특수팀과 도시 관리부는 7, 외무전략국·공역순찰국·플린트 공방과 로스캘리퍼 본진은 16을 공유합니다. 카이사르의 또 다른 조건은 동료의 지원 스킬에 확인된 패링 지원입니다. [미야비](https://zzz.gachabase.net/agents/1091/miyabi/release/3.4.0/21131851?lang=ko#core-skill) · [레미엘](https://zzz.gachabase.net/agents/1581/remielle/release/3.4.0/21131851?lang=ko#core-skill) · [노르마](https://zzz.gachabase.net/agents/1571/norma/release/3.4.0/21131851?lang=ko#core-skill) · [카이사르](https://zzz.gachabase.net/agents/1071/caesar/release/3.4.0/21131851?lang=ko#core-skill)
- `effects`의 각 항목은 전투 발동 시점·대상·효과를 따로 보관합니다. 레미엘의 효과 수치는 본인을 포함한 파티 내 이상 인원 수를 참조하지만, 처음 편성 조건을 검사할 때는 본인을 세지 않습니다. 남궁우의 아리아 전용 추가 연계는 아리아가 파티에 있을 때만 표시합니다. 클라렛의 40초 절상 피해 보너스는 실제 전투에서 파상 발동 뒤 적용되므로, 편성 조건이 맞는 상태와는 별개입니다. [남궁우](https://zzz.gachabase.net/agents/1511/nangong-yu/release/3.4.0/21131851?lang=ko#core-skill) · [클라렛](https://zzz.gachabase.net/agents/1611/claret/release/3.4.0/21131851?lang=ko#core-skill)
- 현재 상세의 잠재력 ON은 **6단계**입니다. 네코마타·콜레다·리카온·그레이스·엘렌은 조건이 달라집니다. 11호·0호 엔비·귤복복은 조건은 같고 추가 능력 효과가 달라집니다. 잠재력 각성 섹션에서 11호의 치명타 피해, 엘렌의 폭풍 해일 스택 보너스, 0호 엔비의 여진 피해 수치 교체를 따로 합쳤습니다. 버니스·하루마사·리나·제인·비비안은 잠재력으로 다른 기술이 바뀌더라도 추가 능력 자체의 규칙과 효과는 같습니다. [11호](https://zzz.gachabase.net/agents/1041/soldier-11/release/3.4.0/21131851?lang=ko#potential) · [엘렌](https://zzz.gachabase.net/agents/1191/ellen/release/3.4.0/21131851?lang=ko#potential) · [0호 엔비](https://zzz.gachabase.net/agents/1381/soldier-0-anby/release/3.4.0/21131851?lang=ko#potential)

## 판정 모듈

`evaluateSquad(members, abilityData, { enhancedIds })`는 Node에서 `require('./zzz-additional-abilities.js')`, 브라우저에서 `window.zzzAdditionalAbilities`로 사용합니다. `members`에는 에이전트 ID 또는 `{ id, name }`을 실제 배치 순으로 넣습니다. 이름을 생략하면 자료의 이름을 씁니다. 포지션에 다른 분류를 임의로 주입하지 않고, 자료에 기록한 분류만 사용합니다.

결과는 `metCount`, `verifiedCount`, `occupiedCount`와 슬롯 순서의 `members`를 포함합니다. 상태값은 `met | unmet | unknown`이며, 유효한 동료가 조건을 충족하면 `matchedMembers`에 ID와 이름이 들어갑니다. `eligible`은 **편성 조건** 충족 여부이고 전투 상태는 반환하지 않습니다. 미출시나 출처 없는 멤버를 근거로 충족을 표시하지 않습니다.

화면에서는 `squadPotential(배치순ID, 자료, 잠재력OFF인ID들)`을 공유합니다. 프로필·파티 목록·내 파티·보스·세 방 편성 모두 세 멤버의 잠재력 6단계를 기본으로 사용합니다. `switches`는 해당 멤버의 잠재력을 바꾸면 편성 조건 충족 여부가 달라지는 경우만 담습니다. 전투 효과만 바뀌는 에이전트는 본인 프로필의 잠재력 스위치로 비교합니다. 추가 능력 충족 수로 편성을 정렬하거나 제외하지 않습니다.

프로필 주인의 OFF 상태는 기존 `as=off`를 유지합니다. 다른 에이전트는 `zzzBase=1101,1141`처럼 예외만 전달합니다. 예를 들어 클라렛·콜레다·로빈에서 콜레다를 끄면 클라렛 프로필은 `zzzBase=1101`, 콜레다 프로필은 `as=off`로 같은 2/3을 표시합니다. 목록에서 팀을 추가하거나 필터를 바꾸면 `zzz:squad-list-change`를 발생시켜 새로 보이는 행만 갱신하세요.

개별 검증은 `node --test tests/site.zzz-abilities.test.cjs`, 빌드 후 프로필 왕복·키보드·터치 검증은 `node qa/zzz-squad-conditions.cjs`로 실행합니다.
