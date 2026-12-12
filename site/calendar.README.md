# Home game calendar

`calendar.json` contains checked schedules and their direct official sources. Run `npm run build` after editing it; do not edit the embedded JSON in `index.html`. The browser loads only local assets, without fetching external calendar data.

- `checkedAt`: the actual verification date, not the build date. Dates do not refresh automatically.
- `start` / `end`: Korean dates (`YYYY-MM-DD`) or offset timestamps. End is exclusive. An announcement ending at 15:59 has an end of 16:00. Use `endDisplay` when the original deadline has special wording.
- For a server-clock deadline with no published UTC offset, set `endPrecision` to `server` and add `endDisplay` with the source clock. For a date-only rotation, use `rotation` with its display text. Use the exclusive day boundary for chart layout. Both markers suppress D-day and 72-hour alarms. Use `purchaseDisplay` when no verified purchase timestamp exists.
- `instant`: a confirmed broadcast/update start without an invented duration. Date-only starts stay on their calendar day; timed starts disappear after their time.
- `endUnknown`: render only a start marker in the visible date window. Never imply that an unknown end means an indefinitely ongoing event.
- `ongoingAsOf`: for an event with an unknown deadline, show its observed duration through this verified Korean date.
- `endEstimated`: a projected end boundary. Include “예상” in the deadline label and keep the event on its own bar.
- Saved filters record whether all games were selected. A new game joins that selection. Legacy selections of the five original games migrate as all games. Preserve custom subsets and empty selections.
- Window: today in Korea plus 41 following days, with yesterday at the left edge for context. The vertical line marks today. Each week runs Sunday through Saturday. Rows sort by their visible start, then end, then category. The details show the original dates of clipped intervals.
- Hover, focus or tap a week to see its dates and the versions of the selected games. A version change within a week displays both versions. After the transition week, only an estimated start carries an `예상` label. An estimated end is labeled at the end boundary.
- The collapsed 72-hour list uses individual event IDs and the same filters as the chart. It includes exclusive cutoffs after now through exactly 72 hours ahead. Date-only ends show the last eligible KST date. Version updates show “버전 종료” without a completion checkbox, including when the update lists event rewards. Each published `purchaseEnd` and `webPurchaseEnd` has its own purchase deadline in the list. A separate `redemptionEnd` keeps code redemption visible after participation ends. A timestamp is the redemption cutoff; a date-only value follows the exclusive `end` convention.
- The deadline disclosure shows the item count. Rows share a heading when both the cutoff instant and its KST display match. Each row shows the game icon, title and deadline type, with its own completion control where applicable. The list can scroll by keyboard when focused.
- Participation and claim checkboxes are saved locally by event ID and action, independently of grouped bars and filter preferences.
- `완료 숨기기` stores a separate preference in `fluffy-calendar-hide-done-v1`. Filter each event before grouping. Activities with rewards need both participation and collection. A claim-only item needs only collection. The 72-hour list hides each checked deadline independently.
- After filtering, entries share a bar when their game, known version, category and exclusive end time match and either both started before today in Korea or their start times match exactly. Compare timestamps before clipping to the chart. When starts differ, show the shared deadline on the bar and each original period in the details.
- Keep official source URLs and research notes in the dataset so maintainers can verify dates and rewards. Put eligibility details needed to understand a listed reward in the reward's `note`.
- `calendar-pickups.json` maps event IDs to featured 5-star or S-rank characters and equipment. Set `rarity` to the number `5` or the string `"S"` using confirmed banner evidence. Omit all lower or unknown grades from the pickup data, titles and popup even if the banner advertises them. Do not infer a grade from the order of items. Keep ordinary event rewards and the full character and duplicate-refund pools separate.
- Keep verified images with the item names. Desktop hover, keyboard focus and tapping a bar reveal the same details. Ungraded box rewards belong in `rewards` only.
- For an endgame round, reuse the event ID in [endgame.json](endgame.json) and keep the KST start and exclusive end synchronized. Link to the matching mode or to the ZZZ room data. A provisional window must retain its status on both pages.
- For ZZZ agents, set `agentId` to the verified local roster ID. HSR resolves the portrait to a released character or to an announced character by `upcoming.characterId`. Keep preview equipment outside the live roster. For a registered game, use the character's exact Korean name and local catalog portrait to link its pickup to its profile. Gear has no character link. Only the popover contains links.
- For a character in a registered roster, set `characterId` on the pickup item. The game ID and the displayed name (or an exact alias) must match that registration. Omit it on equipment and unverified entries.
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
- `offline`: only game-company events or confirmed official collaborations in South Korea. Exclude fan gatherings, ordinary merchandise-store promotions and expired collaborations. Retain location and approval/source evidence. This filter is independent of all five game filters.
- `rewards`: record the per-player amount for the stated period. Use `maximum: true` for a verified cap and `quantity: null` for an unknown count. Keep the source with the reward when it differs from the schedule source. Keep purchase, draw, and clear conditions in `note`.
- Set `rewards[].drawPreview` to `true` only for reviewed free, non-overlapping limited tickets or pull currency with a known cap and exact deadline. Omit passes, codes, spending campaigns, lotteries, uncertain deadlines and repeated announcements. The home popover and gacha tool share `rewardChoices()`. The calculator offers active, unclaimed rewards only. The user chooses the remaining amount, which never changes stored balances or the payback estimate.
- `image`: a verified local game-item image in `site/assets/calendar/`. Keep its remote `imageUrl`/provenance. If no image is verified, preserve the reward name without an invented replacement picture.
- `coverage` records verification gaps and upcoming announcement status for the next data refresh. Add future broadcasts once an official date is available.

`calendar.js` shares date/filter logic with `site.calendar.test.cjs`. Regression checks include KST midnight/year rollover, ended-today events, unknown deadlines, broadcast milestones, independent offline filtering, disclosure-preserving refresh and local reward asset existence.
`node --test site.personal.test.cjs` checks the eligible reward set and wallet isolation. `node qa/personal-tools.cjs` exercises grouped completion, the individual reward link, keyboard and touch. Update the dated test references when their source events are archived.
