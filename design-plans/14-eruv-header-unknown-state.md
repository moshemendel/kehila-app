# Eruv header in the unknown state: use the deep gold the theme names for it

Written against: a37b7ac

## Evidence chain

- Surface: `src/screens/main/EruvScreen.tsx`, header and map polygon when the eruv status is neither valid nor invalid ("מצב לא ידוע").
- Problem: `statusColor` falls back to `Colors.gold` (#B8922A), and the header's title is white on it: 2.92:1, under the 3:1 large-text floor.
- Design evidence: `src/utils/theme.ts` lines 18-24: `goldDeep: '#907221', // eruv header — 4.55:1 on white` and the comment that white on `gold` measures 2.92:1. `HanukkahScreen.tsx:22` and `SelichotScreen.tsx:161` already use `Colors.goldDeep` for their headers.
- Owner: `Colors.goldDeep`; consumer: `statusColor` (line 283), used for the header colour (293) and the polygon stroke and fill (342-343).
- Scope and affected surfaces: the Eruv screen, unknown state only; valid (green) and invalid (red) are unchanged.
- Uncertainty: none for the header. The polygon stroke gets the same deeper gold; it is a map overlay at a tint.

## Design decision

The unknown-state colour is `Colors.goldDeep`, which the theme already names as the eruv header colour.

## Reuse

- `Colors.goldDeep`; exemplar `HanukkahScreen.tsx` `ACCENT`.

## Changes

1. `src/screens/main/EruvScreen.tsx` line 283: `: Colors.goldDeep`. (DONE, tsc clean; not rendered, the unknown state is not reachable on demand.)

## Scope

- Inherit: header and polygon in the unknown state.
- Exclude: valid and invalid colours.

## Validation

- Product: the screen title is readable when the status is unknown.
- Interface: Eruv screen with no status document.
- System: no new colour values.
- Repository: `npx tsc --noEmit` → clean (verified).

## Stop conditions

- Stop if the owner wants the map polygon to keep the brighter gold; then split the header from the stroke.

## Design documentation

- None.
