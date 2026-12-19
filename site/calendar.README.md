# Home game calendar

좁은 일정 행은 날짜를 먼저 확보하고 남는 폭에 맞춰 보상을 표시합니다. `× 300`은 수량, `+7종`은 접힌 보상 종류 수입니다. 합계의 `확인분`·`상시` 및 추첨 조건은 수량과 함께 읽혀야 합니다. 특전이 있는 픽업은 작은 화면에서 특전 종류 수와 초상을 보여 주고 상세에서 획득 조건을 확인합니다.

[공통 시간 판정](calendar-window.js)을 홈, 검색, 캐릭터 상세에 함께 적용합니다. 일정표는 한국 시간 자정, 시작·종료, 구매·웹 구매·수령 마감과 각 마감 72시간 전에 갱신합니다. 창을 숨기면 갱신을 멈추고 다시 보일 때 지난 시각을 확인합니다. `cancelledParts`로 취소한 개별 기한은 내일 변경, 72시간 목록, 상세, 달력 내보내기에서 제외합니다. 출처가 없는 후속 회차는 추가하지 않습니다.

[달력 도구](calendar-tools.js)는 한 화면에서 마감 목록과 6주 막대를 전환합니다. 첫 화면은 680px 이하에서 목록, 넓은 화면에서 막대입니다. `?calendarEvent=<id>#calendar-title`은 지정한 한 건만 임시로 추가하거나 묶음 안의 해당 행으로 이동합니다. 기존 게임·분류 선택과 이전 완료 기록은 그대로 둡니다.

검색에서 `?schedule=genshin&category=pickup#calendar-title`로 이동하면 원신 픽업만, `?category=pickup#calendar-title`은 모든 게임의 픽업만 표시합니다. `category`는 `pickup`(내부 `gacha`도 허용), `event`, `endgame`, `pass`, `web`, `login`, `claim`, `broadcast`, `update`, `offline`을 받습니다. 국내 공식행사는 게임 선택과 독립입니다. 잘못된 값은 무시하고 `calendarEvent`가 있으면 해당 일정이 우선합니다. 게임만 지정하면 기존 분류를 유지합니다. 링크로 진입해도 저장된 선택은 바뀌지 않으며, 사용자가 필터를 직접 바꾸면 검색 조건을 주소에서 지웁니다.

좁은 목록에서도 예정 일정의 시작일을 보여 줍니다. 종료 미공개 픽업은 지난 공지 확인일과 시작일을 구분합니다. 참여 종료 뒤 수령 기한만 남은 링크는 해당 기한에 점 하나를 표시하며, 상세에는 원래 참여 기간과 별도 수령 기한을 함께 둡니다. 참여 기간이나 합산 보상을 연장하지 않습니다.

`require('./calendar.js').rewardSummary(events, {now, games, types, until})`은 일정별로 `limited`, `permanent`, `extras`, `unknown` 배열을 돌려줍니다. 시각은 밀리초, 필터는 Set입니다. 진행 중이고 종료 시각이 검증된 일정만 합산하며 `weekEnd(now)`는 한국 시간 다음 일요일 0시입니다. 그 시각이 배타 종료인 보상은 토요일까지 받을 수 있습니다. ‘진행 중 전체’는 기간 상한만 없애며, 두 범위 모두 필터를 지킵니다. 계정의 수령 여부는 판정하지 않습니다.

달력은 기한이 남은 참여·구매·웹 구매·수령을 각각 고유 UID로 내보냅니다. 날짜만 알려진 일정에는 종일 일정을 쓰고, 혼합 정밀도는 시작일과 기한을 분리합니다. 추정 일정은 선택했을 때만 포함합니다. 필터로 가린 선택은 개수를 따로 표시합니다. 이 사이트에서 받은 이전 .ics를 ‘기존 달력 변경분’에 넣으면 로컬에서 UID별 시각·상태를 비교하고 바뀐 항목만 SEQUENCE를 올려 내보냅니다. 공지로 취소가 확인된 원본에는 `cancelled: true` 또는 `cancelledParts: ['purchaseEnd']`를 남기세요. 단순 누락은 취소로 판정하지 않습니다. [Google](https://support.google.com/calendar/answer/37118)과 [Outlook](https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web)에서 파일 가져오기는 구독과 동작이 다릅니다. 앱별로 기존 항목을 대체하는지 확인하세요.

출석 계산은 `attendance: { days: 7, resetHourKST: 5, makeup: false }`처럼 누적 로그인 일수·일일 갱신·보충 규칙이 확인된 경우에만 표시합니다. [젠레스 3.4 공지](https://zenless.hoyoverse.com/ko-kr/news/167559), [신규 프로그램](https://zenless.hoyoverse.com/ko-kr/news/167533), [일일 갱신](https://zenless.hoyoverse.com/ko-kr/news/162430), [누적 로그인 방식](https://www.icy-veins.com/zenless-zone-zero/all-new-program-event)을 함께 확인했습니다. 1/12 04:59까지 7일 로그인이라면 첫 로그인은 1/6 04:59까지입니다. 실제 계정의 누적 일수는 묻거나 저장하지 않습니다.

Run `node qa/time-boundaries.cjs` for six weeks of version, redeem and endgame boundaries or add `--at=2026-12-18T05:00:00+09:00 --json` for repeatable samples. Gaps prompt a source check. Never fill a gap by extending a previous date. Test the live interactions with `node qa/archive-personal.cjs`.

`calendar.json` contains checked schedules and their direct official sources. Run `npm run build` after editing it; do not edit the embedded JSON in `index.html`. The browser loads only local assets, without fetching external calendar data.

- `checkedAt`: the actual verification date, not the build date. Dates do not refresh automatically.
- `start` / `end`: Korean dates (`YYYY-MM-DD`) or offset timestamps. End is exclusive. An announcement ending at 15:59 has an end of 16:00. Use `endDisplay` when the original deadline has special wording.
- For a server-clock deadline with no published UTC offset, set `endPrecision` to `server` and add `endDisplay` with the source clock. For a date-only rotation, use `rotation` with its display text. Use the exclusive day boundary for chart layout. Both markers suppress D-day and 72-hour alarms. Use `purchaseDisplay` when no verified purchase timestamp exists.
- `instant`: a confirmed broadcast/update start without an invented duration. Date-only starts stay on their calendar day; timed starts disappear after their time.
- `endVersion`은 종료 기준이 버전 점검으로만 공지된 엔드 콘텐츠에 사용합니다. `endUnknown: true`, `endDisplay`와 함께 지정하고 `end`는 비워 둡니다. 4.1 점검 전처럼 버전만 보일 때는 시작 시각 하나만 내보냅니다. 점검 시각이 공지되면 세 필드를 제거하고 확정 `end`와 `drawPreview` 적용 여부를 검토하세요. `endgame.json`의 `breaks`는 이전 회차 종료와 다음 회차 개방의 근거가 모두 있을 때만 작성합니다. 해당 구간은 회차 누락 집계에서 제외합니다.
- `endUnknown`: show a start marker for confirmed starts. Keep past pickups in a distinct recheck section with their last verified date. Do not fabricate an ongoing duration or a deadline.
- `ongoingAsOf`: for an event with an unknown deadline, show its observed duration through this verified Korean date.
- `endEstimated`: a projected end boundary. Include “예상” in the deadline label and keep the event on its own bar.
- Saved filters record whether all games were selected. A new game joins that selection. Legacy selections of the five original games migrate as all games. Preserve custom subsets and empty selections.
- Window: today in Korea plus 41 following days, with yesterday at the left edge for context. The vertical line marks today. Each week runs Sunday through Saturday. Rows sort by exclusive end, category priority and original start. Instant notices sort by their start. Unconfirmed endpoints have no deadline. The details show the original dates of clipped intervals.
- Hover, focus or tap a week to see its dates and the versions of the selected games. A version change within a week displays both versions. After the transition week, only an estimated start carries an `예상` label. An estimated end is labeled at the end boundary.
- Group 72-hour deadlines by KST display day (today, tomorrow, later). Distinct purchase, web purchase and redemption cutoffs can outlive the main event. Keep individual IDs for links. Exclude uncertain server or rotation markers from automatic alarms. The tomorrow summary separates estimates and uses the same selected games and types.
- The public schedule never reads, overwrites or removes older completion keys. Game and type filters remain editable.
- After filtering, entries share a bar when their game, known version, category and exclusive end time match and either both started before today in Korea or their start times match exactly. Compare timestamps before clipping to the chart. When starts differ, show the shared deadline on the bar and each original period in the details.
- Keep official source URLs and research notes in the dataset so maintainers can verify dates and rewards. Put eligibility details needed to understand a listed reward in the reward's `note`.
- `calendar-pickups.json` maps event IDs to featured 5-star or S-rank characters and equipment. Set `rarity` to the number `5` or the string `"S"` using confirmed banner evidence. Omit all lower or unknown grades from the pickup data, titles and popup even if the banner advertises them. Do not infer a grade from the order of items. Keep ordinary event rewards and the full character and duplicate-refund pools separate.
- Keep verified images with the item names. Desktop hover, keyboard focus and tapping a bar reveal the same details. Ungraded box rewards belong in `rewards` only.
- For an endgame round, reuse the event ID in [endgame.json](endgame.json) and keep the KST start and exclusive end synchronized. Link to the matching mode or to the ZZZ room data. A provisional window must retain its status on both pages.
- For ZZZ agents, set `agentId` to the verified local roster ID. HSR resolves the portrait to a released character or to an announced character by `upcoming.characterId`. Keep preview equipment outside the live roster. For a registered game, use the character's exact Korean name and local catalog portrait to link its pickup to its profile. Gear has no character link. Only the popover contains links.
- For a character in a registered roster, set `characterId` on the pickup item. The game ID and the displayed name (or an exact alias) must match that registration. Omit it on equipment and unverified entries. Registered characters and verified ZZZ agents reuse the catalog portrait in the built calendar. Keep the original image and its source on the pickup as the fallback. Gear keeps its own picture.
- The build combines normalized ZZZ rotations with endgame events by rotation ID. The atlas supplies start, exclusive end and encounter anchors. Keep official rewards and notice sources on the matching calendar event. A rotation with no separate reward record still appears with its known battles.
- A mouse route between an event bar and its popup keeps the detail open while the pointer travels toward the popup or back to the bar. Click or tap a bar to pin the detail. Another explicit selection, an outside click, or Escape dismisses it. Keyboard activation moves focus into the detail, and Escape returns focus to its bar.
- `type` uses one of ten categories.
  - `gacha` (픽업·뽑기) covers character and equipment banners.
  - `event` (인게임 이벤트) covers quests, challenges and other activities played in the game.
  - `endgame` (엔드 콘텐츠) covers rotating endgame challenge periods. It has its own opt-in filter.
  - `pass` (패스) covers season passes and their free and paid reward tracks. Store the tier or purchase condition with each reward.
  - `web` (웹 이벤트) covers activities completed on an official website. Use this type when the site hosts the activity and the game delivers its rewards.
  - `login` (출석) covers check-in campaigns that grant rewards for multiple days of attendance.
  - `claim` (접속 보상) covers one-time login rewards, including gifts sent to the in-game mailbox. Record any claim window and eligibility in the event notes or reward notes.
  - `broadcast` (공식 방송) and `update` (버전 업데이트) cover confirmed broadcast and version release schedules.
  - `offline` (국내 공식행사) covers confirmed official events in South Korea.
- The calendar initially selects 픽업·뽑기, 인게임 이벤트, 공식 방송 and 버전 업데이트. The remaining six categories are opt-in.
- `offline`: only game-company events or confirmed official collaborations in South Korea. Exclude fan gatherings, ordinary merchandise-store promotions and expired collaborations. Retain location and approval/source evidence. This filter is independent of all six game filters.
- `rewards`: record the per-player amount for the stated period. Use `maximum: true` for a verified cap and `quantity: null` for an unknown count. Keep the source with the reward when it differs from the schedule source. Keep purchase, draw, and clear conditions in `note`.
- Grouped bars total only reviewed quantities of the same reward. Count each event once. Preserve each event's remaining prizes in the popup. Distinguish permanent portions from expiring amounts. Keep a game’s ticket names in sync with its draw rules. Silver Palace uses `site/silver-palace.json` for both banner types.
- Set `rewards[].drawPreview` to `true` only for reviewed free, non-overlapping limited tickets or pull currency with a known cap and exact deadline. Omit passes, codes, spending campaigns, lotteries, uncertain deadlines and repeated announcements. The home popover and gacha tool share `rewardChoices()`. The calculator offers active rewards only. The user chooses the remaining amount, which never changes stored balances or the payback estimate.
- `image`: a verified local game-item image in `site/assets/calendar/`. Keep its remote `imageUrl`/provenance. If no image is verified, preserve the reward name without an invented replacement picture.
- `coverage` records verification gaps and upcoming announcement status for the next data refresh. Add future broadcasts once an official date is available.

`calendar.js` shares date/filter logic with `site.calendar.test.cjs`. Regression checks include KST midnight/year rollover, ended-today events, unknown deadlines, broadcast milestones, independent offline filtering, disclosure-preserving refresh and local reward asset existence.
`node site.calendar.test.cjs` checks date and time precision, per-event sharing, limited rewards, calendar file changes and confirmed cancellations. `node --test site.personal.test.cjs` checks wallet isolation. Update the dated test references when their source events are archived.
