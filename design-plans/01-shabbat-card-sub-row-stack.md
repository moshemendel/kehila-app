# Stack label above time in the Shabbat card's sub-row

Written against: a0cdca0

## Evidence chain

- Surface: Home screen, Shabbat widget (`HomeScreen`), shown Sun–Fri when `shabbat` has a `subRight` and/or `subLeft`.
- Problem: In the bottom row, "label: time" is one inline `Text` in a half-width column. A long label wraps and splits the time from its label. Seen in three renders: English emulator ("Early custom (40 min):" / "15:55"), Hebrew emulator ("לנוהגים להקדים (40" / "דק'): 15:55", breaking inside the parenthetical) and the user's real device (label wraps, time lands on line two). The neighbouring "Rabbeinu Tam: 17:37" stays on one line, so the two columns of one row read differently.
- Design evidence: The row directly above in the same card already stacks label over value (`shabbatTimeLabel` over `shabbatBigTime`); the code comment on the bottom row says it is "aligned under the times above".
- Owner: `src/screens/main/HomeScreen.tsx` — JSX at lines 683-697, styles `shabbatEndRow`, `shabbatEndCol`, `shabbatEndItem`, `shabbatEndTime` at lines 1011-1014.
- Scope and affected surfaces: Shabbat widget only. `shabbatEnd*` styles have no other consumer in the repo (checked with grep on this commit).
- Uncertainty: French and Spanish not rendered. `home.earlyMinhag` is the longest label (`en.ts:131`, `he.ts:129`); stacking removes the dependence on label length.

## Design decision

Render each bottom-row item as two lines: the label (`shabbatEndItem`) with the time (`shabbatEndTime`) beneath it, both centred in the existing `shabbatEndCol`. A label may still wrap on its own lines, but it can no longer separate from its time. This mirrors the row above and needs no new values.

## Reuse

- `styles.shabbatEndItem` (label) and `styles.shabbatEndTime` (time), unchanged.
- Exemplar: the `shabbatTimeCol` blocks at `HomeScreen.tsx:671-678` (label `Text` above time `Text` inside one column).

## Changes

1. `src/screens/main/HomeScreen.tsx` lines 683-697
   - Change: for `subRight` and `subLeft`, replace the single `Text` containing `{label}: <Text>{time}</Text>` with two sibling `Text` nodes: the label (with trailing colon kept, as today) in `shabbatEndItem`, then the time in `shabbatEndTime`. Add `textAlign: 'center'` to `shabbatEndItem` so a wrapped label stays centred.
   - Preserve: the two-column layout, the conditional rendering of `subRight`/`subLeft`, the Saturday (`dow === 6`) case where both are null, the values and fonts.
   - Verify: both columns show label above time; a wrapped label keeps its time on its own line below.

## Scope

- Inherit: Shabbat widget in all four languages.
- Verify: card height with and without `subRight` (cities without the early custom), the `dow === 5` countdown layout.
- Exclude: Yom Tov and fast-day widgets, which have their own structures. Copy changes to `earlyMinhag`.

## Validation

- Product: a resident reads candle lighting, early custom, Shabbat end and Rabbeinu Tam without any time separated from its label.
- Interface: Home screen on a Sun–Thu in he and en (and fr, es if available); a city with and without `candleLightingAltMin`; narrow device width (the user's real device); font scale 1.0 and larger.
- System: no new style values; `shabbatEnd*` styles still used only here.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if `shabbatEnd*` styles turn out to be shared with another surface, or if the stacked layout makes the card taller than the neighbouring cards by more than one text line.

## Design documentation

- After acceptance and validation: none (no design document exists).
