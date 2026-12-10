# Make "next prayer" and "tomorrow" readable on the synagogue detail card

Written against: 6892ac5 (plus uncommitted work in unrelated files)

## Evidence chain

- Surface: Synagogue detail screen, the "תפילה הבאה" card under the synagogue name.
- Problem: the small label ("תפילה הבאה") and the line that says when ("מחר", or "בעוד 45 דקות") are the nusach colour at 67% and 73% opacity on a tinted background. Measured on the rendered screenshot: label 2.65:1, "מחר" 2.99:1, against 4.83:1 for the prayer name above them. "מחר" is not decoration: it tells the resident that 06:00 is tomorrow morning, not in a few minutes, and it is the faintest text in the card.
- Design evidence: same family as plans 03 and 08 (text below 4.5:1). The prayer name and time in the same card use the full nusach colour and are fine.
- Owner: `SynagogueDetailScreen.tsx:596,598` (`color: nusachColor + 'AA'` / `'BB'`).
- Scope and affected surfaces: this card only; nusach colours differ per synagogue (`NUSACH_COLORS`), so the fix must not depend on one colour.
- Uncertainty: I measured one nusach (Moroccan, blue). Other nusach colours (for example the lighter ones) may need an individual check.

## Design decision

Drop the alpha suffix: the label and the "when" line use the full `nusachColor`, and the hierarchy comes from size and weight (11px caps label, 12px line, 18px name), which it already has.

## Reuse

- The existing `nusachColor` already used by name and time in the same card.

## Changes

1. `src/screens/main/SynagogueDetailScreen.tsx`
   - Change: `nextLabel` colour `nusachColor + 'AA'` → `nusachColor`; `nextDiff` colour `nusachColor + 'BB'` → `nusachColor`.
   - Preserve: card background tint, sizes, weights.
   - Verify: the next card for each nusach colour in `NUSACH_COLORS`.

## Scope

- Inherit: all synagogues' next-prayer cards.
- Verify: nusach colours that are light (contrast of the full colour on its own 12% tint); if one is below 4.5:1, use the dark variant for text only.
- Exclude: the card's background and border alphas.

## Validation

- Product: "מחר" is readable at a glance.
- Interface: detail screen of synagogues with two or three different nusachim, he and en.
- System: no text in the card below 4.5:1.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if a nusach colour is below 4.5:1 even at full strength; then the colour map, not this card, needs the fix.

## Design documentation

- After acceptance and validation: none.
