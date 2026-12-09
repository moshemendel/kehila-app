# Make the muted grey-blue text readable

Written against: 63a953d

## Evidence chain

- Surface: Shiurim screen (synagogue name and location line, description), and every other list card that uses `Colors.textMuted` for text.
- Problem: `Colors.textMuted` (`#8A9BBF`) is 2.79:1 on a white card and 2.58:1 on the screen background. On the Shiurim card it carries real information at 12px: the synagogue and neighbourhood ("אבני החושן · מרכז העיר"). It is the faintest line on the card although a resident needs it to decide whether to go. Seen in the emulator. The same colour is used for the address line on the prayer times cards.
- Design evidence: `theme.ts` already documents a text hierarchy (`text` / `textSecondary` / `textMuted`); the rabbi line directly above uses `textSecondary` (6.9:1) and reads well, so the gap between the two levels is too wide, not the hierarchy itself. Plan 03 fixed the same class of problem for gold text.
- Owner: `Colors.textMuted` in `src/utils/theme.ts`.
- Scope and affected surfaces: the token is referenced about 300 times across ~90 files, as text colour, icon colour and placeholder colour.
- Uncertainty: I only rendered Shiurim and Prayer times. A global darkening also changes icons and placeholders (acceptable, they get slightly stronger), but each screen should be spot-checked.

## Design decision

Darken the token itself to `#627196` (4.86:1 on white, 4.53:1 on the screen background). It stays a lighter, bluer step below `textSecondary` (`#4A5A7A`), so the three levels remain distinct. No new token.

## Reuse

- Existing token and existing hierarchy; no component changes.

## Changes

1. `src/utils/theme.ts`
   - Change: `textMuted: '#8A9BBF'` → `'#627196'`; update the comment.
   - Preserve: all other tokens.
2. Spot-check, no code change expected: Shiurim, Prayer times, Synagogues list, Home cards, any screen with placeholder text.

## Scope

- Inherit: all uses of `Colors.textMuted`.
- Verify: places where `textMuted` is used as a disabled or placeholder state next to `textSecondary` text (they may now look too similar); hard-coded copies of `#8A9BBF` (grep).
- Exclude: border colours, `primaryLight`, gold tokens.

## Validation

- Product: the synagogue/location line on a shiur card is readable at arm's length.
- Interface: Shiurim, Prayer times, Synagogues, a form with placeholders; Hebrew and English.
- System: three text levels still clearly distinct.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if a screen uses `textMuted` for a disabled control and it now looks enabled; give disabled states their own token instead.

## Design documentation

- After acceptance and validation: none.
