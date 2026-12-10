# Finish the gold-text contrast change: the remaining gold text on white

Written against: a37b7ac

## Evidence chain

- Surface: text in `Colors.gold` (#B8922A) on white or near-white. Plan 03 fixed the Home cards and listed the rest as out of scope. `gold` on white is 2.92:1 (computed); `goldDeep` (#907221) is 4.55:1.
- Problem, by importance:
  - `SelichotScreen.tsx` `time` (324, 18px bold): the time of each selichot minyan, on a white card. Also `sortTxt` (298), `dayTabHeb` (309, on a white tab).
  - `SynagogueDetailScreen.tsx` `selichotCountdown` (1011, 12px bold) and `favNoticeTxt` (984, 11px, on a pale gold tint).
  - `components/OmerCard.tsx` sheet: `sheetCount` (165), `nusachTxtOn` (172), `remTxt` (180). Plan 03 left the sheet out.
  - `components/EventReminderModal.tsx` `warn` (197), `components/AddressField.tsx` `warnTxt` (149), `components/FavoritePrayerModal.tsx` `modeTitleActive` (465).
  - `ProfileScreen.tsx` `expoGoNoticeText` (703) and `exactAlarmTitle` (749), on a pale yellow face (#FDF8EC).
  - Admin: `admin/ManageEruvScreen.tsx` `tabTextActive` (870), `settlementAddChipText` (910), `polyTabTextActive` (990), `admin/ManageSynagogueScreen.tsx` `selichotStartResult` (2726), `demoBannerTxt` (2756); not rendered, face colours not confirmed.
- Design evidence: `theme.ts` lines 18-25 (`goldDeep`, "same hue taken down in lightness until it clears 4.5:1"); precedent `MikvehCard.tsx` `hoursLater: Colors.goldDeep`.
- Owner: `Colors.goldDeep`.
- Scope and affected surfaces: the lines above. Selichot is only available in its season, so I could not render it today.
- Uncertainty: (1) pale-tint backgrounds (`favNotice`, Profile notice) give slightly lower ratios than white; `goldDeep` still gains more than 1.5x. (2) `EventsScreen.tsx` `favToggleTextActive` (242) is also gold, but I did not confirm its face colour, so it is excluded.

## Design decision

Gold text on a light face takes `Colors.goldDeep`; `Colors.gold` stays for fills, borders and icons.

## Reuse

- `Colors.goldDeep`; exemplar `MikvehCard.tsx` `hoursLater`.

## Changes

1. Each line above: swap `Colors.gold` for `Colors.goldDeep` in the text style only.
   - Preserve: tab fill `dayTabOn` (gold, white text), borders, icons.
   - Verify: Selichot screen in season (or with a forced date), the Omer sheet, the reminder modal warning.

## Scope

- Inherit: the listed text styles.
- Exclude: `gold` backgrounds and borders.

## Validation

- Product: selichot times are readable.
- Interface: Selichot, synagogue detail with a selichot countdown, Omer sheet.
- System: no new colour values.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if the deep gold reads brown on the Selichot time; then it is a design call.

## Design documentation

- None.

## Status update (rendered)

- DONE, seen in the emulator: `ProfileScreen.tsx` lines 288 and 302, the "ניהול עירוב" and "ניהול זמני העיר" menu rows (label and icon in `Colors.gold` on white, ~16px) now `Colors.goldDeep`.
- DONE in code, `admin/ManageEruvScreen.tsx`: `tabTextActive` (870), `settlementAddChipText` (910), `polyTabTextActive` (990). The "מצב" tab is rendered in gold on white in the emulator.
- Everything else in this plan is still pending.

## Status update (2026-12-10)
Done: OmerCard sheet 165/172/180 (count, nusach label, reminder text) -> `Colors.goldDeep`; sheet rendered at 28.4.2027, fix not re-rendered.
Pending: SelichotScreen (not renderable: Firebase fails on a shifted device clock), the rest as listed above.

## Status update 2 (2026-12-10)
Done and rendered (device date 18.8.2026): SelichotScreen time 324, `sortTxt` 298, `dayTabHeb` 309 -> `Colors.goldDeep`.
