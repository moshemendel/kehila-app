# Gold fills that carry white or gold text: use the deep gold

Written against: a37b7ac

## Evidence chain

- Surface: buttons and toggles filled with the gold family, with white text (or gold text on a white button).
- Problem (computed contrast):
  - `EventDetailScreen.tsx` favourite/reminder button: inactive state is `goldBright` text and border on the screen background (1.61:1); active state is white text on `goldBright` (1.61:1). It is the main action button on every event detail.
  - `EruvScreen.tsx` report-type toggle "question": active state is white text on `Colors.gold` (2.92:1).
  - Not changed: `SelichotScreen.tsx` `dayTabOn` (307), `OmerCard.tsx` `remBtnOn` (179), `admin/ManageEruvScreen.tsx` `saveBtn` (967), `polyBtn` (975), line 1013, `admin/ManageSynagogueScreen.tsx` `customChipOn` (2733): white text on `Colors.gold`, 2.92:1.
- Design evidence: `theme.ts` lines 18-24: gold fills carrying white text use the deeper pair, `goldDeep` (4.55:1), and white on `gold` is called out at 2.92:1.
- Owner: `Colors.goldDeep`.
- Scope and affected surfaces:
  - DONE: `EventDetailScreen.tsx` `favBtn` (border), `favBtnActive`, `favBtnText`; `EruvScreen.tsx` `typeBtnQ`, `typeBtnQActive`. tsc clean; not rendered.
  - PENDING approval: the rows listed as "Not changed".
- Uncertainty: the Selichot tab and the Omer button are seasonal; the admin screens were not rendered.

## Design decision

Gold fills (and gold borders paired with gold text) on controls carrying white or gold text take `Colors.goldDeep`.

## Reuse

- `Colors.goldDeep`.

## Changes

1. Done as above.
2. Pending: swap `Colors.gold` to `Colors.goldDeep` in the listed fills and their borders.
   - Preserve: marker dots and map overlays that use `gold` as an accent.
   - Verify: Selichot day tabs in season; the Omer sheet; admin Eruv save and polygon buttons.

## Scope

- Inherit: the listed controls.
- Exclude: `gold` accents with no text.

## Validation

- Product: the favourite button on an event is readable in both states.
- Interface: event detail (any category), Eruv report toggle.
- System: no new colour values.
- Repository: `npx tsc --noEmit` → clean (verified).

## Stop conditions

- Stop if the deep gold looks brown on the button and the owner prefers the bright gold with dark text; that is a design call.

## Design documentation

- None.

## Status update (rendered)

- DONE, `admin/ManageEruvScreen.tsx`: `saveBtn` (967, the "שמור מצב" button seen in the emulator, white on gold), `polyBtn` (975), `polyBtnSave` (1013) now `Colors.goldDeep`. tsc clean.
- Still pending: `SelichotScreen.tsx` `dayTabOn`, `OmerCard.tsx` `remBtnOn`, `ManageSynagogueScreen.tsx` `customChipOn`.

## Status update (2026-12-10)
Done: OmerCard `remBtnOn` 179 -> `goldDeep`. Pending: SelichotScreen `dayTabOn` 307, ManageSynagogue `customChipOn` 2733.

## Status update 2 (2026-12-10)
Done and rendered: SelichotScreen `dayTabOn` 307 -> `goldDeep` (selected day tab). Pending: OmerCard re-render, ManageSynagogue `customChipOn` 2733.
