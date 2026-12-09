# Make the "favourites" filter chip legible

Written against: 33438d2

## Evidence chain

- Surface: Synagogues screen, list mode, filter bar — `FavoriteFilterChip`.
- Problem: The chip's label is `Colors.goldBright` (#F0C84C) on white when off (about 1.6:1), and white on a `goldBright` background when on (about 1.6:1). Both states are hard to read; seen in the emulator in both states.
- Design evidence: `src/utils/theme.ts` lines 18-25: white on gold is 2.92:1, "under even the 3:1 allowed for large text"; the deeper pair `goldDeep` (#907221, 4.55:1) exists for surfaces carrying white text.
- Owner: `src/components/FavoriteFilterChip.tsx` (styles `txt`, `chipActive`).
- Scope and affected surfaces: the chip's only consumer is `SynagoguesScreen.tsx` (grep at this commit).
- Uncertainty: none beyond appearance; the deeper gold is darker than the chip's border.

## Design decision

The chip's text colour and its active background use `Colors.goldDeep`. The inactive border and the inactive star icon keep `Colors.goldBright`, which `theme.ts` reserves for "star favorites, highlights".

## Reuse

- `Colors.goldDeep`.
- Exemplar: `BusinessCard.tsx` `hoursLater: { color: Colors.goldDeep }`.

## Changes

1. `src/components/FavoriteFilterChip.tsx`
   - Change: `txt.color` → `Colors.goldDeep`; `chipActive` → `{ backgroundColor: Colors.goldDeep, borderColor: Colors.goldDeep }`.
   - Preserve: sizes, the inactive border and star colour, `txtActive` (white), behaviour.
   - Verify: both states legible; the star on the active chip is white on deep gold.

## Scope

- Inherit: the chip on the Synagogues screen.
- Verify: the filter bar's other chips are unaffected.
- Exclude: `Colors.goldBright` on the row stars and the map marker.

## Validation

- Product: a resident can read and find the favourites filter at a glance.
- Interface: filter bar with the chip off and on, he and en.
- System: only an existing token is used.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if another screen starts using the chip with a different background; list it rather than widening.

## Design documentation

- After acceptance and validation: none.
