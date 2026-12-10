# Holiday event header: white title on bright gold is unreadable

Written against: a37b7ac

## Evidence chain

- Surface: `src/screens/main/EventDetailScreen.tsx`, the header of an event whose category is `holiday` ("חג").
- Problem: the header fills with `cfg.color`, which for `holiday` is `Colors.goldBright` (#F0C84C), and the title and category label are white. White on #F0C84C measures 1.61:1 (computed). The same colour tints the date icon on the white info card (line 229) and the share/notify icon (188). The `announcement` category uses `Colors.primaryLight` with a white title: 3.37:1, passes only as large text.
- Design evidence: `theme.ts` lines 18-24, the "darker pair for surfaces carrying white text", naming `goldDeep` for headers; `HanukkahScreen.tsx:22` and `SelichotScreen.tsx:161` use `Colors.goldDeep` for gold headers.
- Owner: `CATEGORY_CFG.holiday.color` (line 35). `goldDeep` is 4.55:1 against white text.
- Scope and affected surfaces: the event detail screen for holiday events only (header, date icon, share icon).
- Uncertainty: `EventCard.tsx:15` and `:193` (list card badge, 11px `goldBright` text on white, 1.61:1) use the same config and are NOT changed; they are a separate, similar change. `announcement` (3.37:1) is left, since the only token that would fix it, `primary`, equals the `shiur` category colour.

## Design decision

The holiday category colour on the event detail screen is `Colors.goldDeep`.

## Reuse

- `Colors.goldDeep`; exemplar `HanukkahScreen.tsx` `ACCENT`.

## Changes

1. `src/screens/main/EventDetailScreen.tsx` line 35: `color: Colors.goldDeep`. (DONE, tsc clean; not rendered, no holiday event in the data today.)
   - Preserve: all other categories, the icon, the labels.
   - Verify: open a holiday event: title and category label readable on the header.

## Scope

- Inherit: holiday events only.
- Exclude: `EventCard.tsx` (see Uncertainty), `announcement`.

## Validation

- Product: a holiday event's title can be read.
- Interface: event detail for a holiday event.
- System: no new colour values.
- Repository: `npx tsc --noEmit` → clean (verified).

## Stop conditions

- Stop if the owner wants holiday events to keep the bright look; then the header needs dark text instead, a larger decision.

## Design documentation

- None.
