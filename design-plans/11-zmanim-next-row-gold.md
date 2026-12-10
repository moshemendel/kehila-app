# Use the bright gold for the label and caption of the "next" row on the Zmanim screen

Written against: a37b7ac

## Evidence chain

- Surface: `src/screens/main/ZmanimScreen.tsx`, the highlighted "next" row (e.g. "מנחה גדולה 11:57"), a blue `Colors.primaryDark` face with a gold border.
- Problem: The row's label is `Colors.goldMuted` (#C9A84C) on #1B4E8A, measured 3.67:1 from the emulator screenshot. Its caption (`timeRowSubNext`, `rgba(201,168,76,0.7)`, which composites to #958D5F) measures 2.50:1. The time in the same row is white at 8.39:1. The caption shows only when the next row is `candleLighting` ("20 דק' לפני השקיעה") or `tzetShabbat` with a configured exit rule (`src/utils/zmanimRows.ts` lines 51 and 54).
- Design evidence: `src/utils/theme.ts` lines 17-22 states the 4.5:1 text bar and the 3:1 large-text floor, and plans 03, 08 and 09 applied it. `Colors.goldBright` (#F0C84C) is the bright gold already in the theme and measures 5.22:1 on `primaryDark`.
- Owner: `Colors.goldBright` in `theme.ts`; the styles `timeRowLabelNext` and `timeRowSubNext` in `ZmanimScreen.tsx` (lines 223 and 225).
- Scope and affected surfaces: the "next" row on the Zmanim screen only. `goldMuted` has two other uses (`HomeScreen.tsx:908` `omerBadge`, and the loading spinner and row border on this screen), none of which are in this plan.
- Uncertainty: (1) The 4.5:1 bar in `theme.ts` is written about white text on gold surfaces; applying it to gold text on blue is by identical ratio, as in plan 03. (2) The brighter gold is a little less "muted"; check that the label still reads as related to the gold border.

## Design decision

Text in gold on the blue "next" row uses `Colors.goldBright`, solid. The muted gold stays for the border, which is not text. The caption drops its 0.7 alpha, which is what pushed it to 2.5:1; its smaller size (11px) is kept as the only difference from the label.

## Reuse

- `Colors.goldBright`.
- Exemplar: `src/components/EventCard.tsx` `favText: { color: Colors.goldBright }`.

## Changes

1. `src/screens/main/ZmanimScreen.tsx`
   - Change: `timeRowLabelNext: { color: Colors.goldBright }` and `timeRowSubNext: { color: Colors.goldBright }`.
   - Preserve: the `timeRowNext` border (`Colors.goldMuted`), the white time, sizes, weights, the past-row dimming, the loading spinner colour.
   - Verify: with the next row at `candleLighting` or `tzetShabbat` (a Friday, or a forced date), both lines are readable and the caption is visibly smaller than the label.

## Scope

- Inherit: the "next" row on the Zmanim screen in all languages.
- Verify: a day on which the next row has a caption (Friday before candle lighting).
- Exclude: `timeRowPast` opacity (0.38, a deliberate dimming; changing the value is a separate design decision), `goldMuted` itself, `omerBadge`, the spinner, and the gold border.

## Validation

- Product: a resident glancing at the screen can read the name and caption of the next zman in daylight.
- Interface: Zmanim screen on a weekday and on a Friday, Hebrew and English.
- System: no new colour values; only `goldBright` used as gold text on blue.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if the brighter gold looks detached from the border and the owner prefers to keep the muted look; that is then a design call, not a contrast fix.
- Stop if the same muted gold on blue is found on other screens; list it rather than widening the change.

## Design documentation

- None.
