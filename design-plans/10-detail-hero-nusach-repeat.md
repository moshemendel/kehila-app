# Stop saying the nusach three times above the fold

Written against: 6892ac5 (plus uncommitted work in unrelated files)

## Evidence chain

- Surface: Synagogue detail screen for a synagogue without a cover image.
- Problem: the first screen shows the nusach ("מרוקאי") three times before any prayer time: as the caption under a 🕍 emoji in a 490px tinted block (about a fifth of the screen height), as a badge above the synagogue name, and again in the "פרטים" card. The block carries no information the badge does not; it pushes the next prayer card from about y=500 to y=1100 of 2400 and the weekly schedule off the first screen. Seen in the emulator.
- Design evidence: the block exists to hold a cover image (`MoodImage`); without one, it is a placeholder (`SynagogueDetailScreen.tsx:545-550`). Plan 05 already moved the home cards from emoji to the drawn icon set; this is the last emoji hero.
- Owner: the `moodWrap` / `moodPlaceholder` branch, lines 542-552, and styles at 918-931.
- Scope and affected surfaces: only synagogues with no `moodImage`.
- Uncertainty: the placeholder is probably meant to invite admins to add a photo. If so, the call is the owner's: shrink it, or keep it only for the admin who can edit the synagogue.

## Design decision

When there is no cover image, do not render the placeholder block at all. The badge and the "פרטים" row already carry the nusach; the page starts with the synagogue name.

## Reuse

- The existing badge (`nusachBadge`) and info row; nothing new.

## Changes

1. `src/screens/main/SynagogueDetailScreen.tsx`
   - Change: render the `moodWrap` view only when `moodImage` exists; remove `moodPlaceholder`, `moodEmoji`, `moodLabel` and their styles; drop the `NUSACH_EMOJIS` map if nothing else uses it.
   - Preserve: the cover-image path, `circlesRow`, the card's rounded top corners (check that the card's first child still gets them).
   - Verify: layout of the top of the card without a cover image, with extra-image circles but no cover image.

## Scope

- Inherit: all synagogues without a cover image.
- Verify: `circlesRow` overlaps the bottom edge of the mood block ("overlapping mood bottom edge") — without the block it may need a different top margin.
- Exclude: the cover-image layout.

## Validation

- Product: a resident opening a synagogue sees the name and the next prayer without scrolling.
- Interface: detail screen with and without a cover image, he and en.
- System: no emoji hero left in the app.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop and ask if the placeholder is an intended prompt for admins to upload a photo.

## Design documentation

- After acceptance and validation: none.
