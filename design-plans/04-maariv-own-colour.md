# Give Maariv its own colour, and make the home card use the token

Written against: 64d828b

## Evidence chain

- Surface: Home screen. The "next prayer" card (`NextPrayerCard`) when the next service is Maariv, beside the Shiurim card.
- Problem: Maariv, Shiurim and Events all render in the same purple (#5B3594). On the home screen two stacked cards, "התפילה הבאה" (Maariv) and "שיעורים היום", share that purple bar and accent, so the colour no longer tells them apart. Seen in the home screenshots.
- Design evidence: `src/utils/theme.ts` defines a token `maariv` ("= events — maariv / night") and the prayer screens read it. `NextPrayerCard.tsx:16` bypasses it and returns `Colors.events` for Maariv, while Shacharit and Mincha come from their own tokens/primary. The comment on `events` ("events / community / shiurim") shows purple is already shared by design for those two; Maariv is the third user.
- Owner: `Colors.maariv` in `src/utils/theme.ts`.
- Scope and affected surfaces: consumers of `Colors.maariv` — `PrayerTimesScreen.tsx:50`, `SynagogueDetailScreen.tsx:80`, `ManageSynagogueScreen.tsx:68,93` — plus `NextPrayerCard.tsx:16`.
- Uncertainty: the new colour value is a design decision, not derivable from the code. #3A3F8C is a proposal (blue-violet indigo, 9.1:1 on white). It must be seen next to `events` (#5B3594) and `primary` (#2E6DB4), which Mincha uses, to confirm it is distinct from both.

## Design decision

Maariv ("night") gets its own hue, a deep indigo, instead of aliasing `events`. The home card then reads it from the token like every other prayer surface, so the home screen and the prayer screens always agree.

## Reuse

- `Colors.maariv` (existing token, new value).
- Exemplar: `PRAYER_COLOR` in `PrayerTimesScreen.tsx:47-51`.

## Changes

1. `src/utils/theme.ts`
   - Change: set `maariv` to `'#3A3F8C'` and update its comment to say it is the night colour, distinct from `events`.
   - Preserve: `events`, `mincha`, every other token.
   - Verify: no other token aliases `maariv`.
2. `src/components/home/NextPrayerCard.tsx` line 16
   - Change: return `Colors.maariv` for `maariv`.
   - Preserve: Shacharit and the default (primary) branches.
   - Verify: the card's bar and prayer name are indigo in the evening.

## Scope

- Inherit: prayer times screen, synagogue detail schedule, manage-synagogue screen (all read the token).
- Verify: any place that draws a Maariv chip or dot with a hard-coded purple (grep `'#5B3594'` and `Colors.events` near "maariv"/"ערבית" before starting; none found at this commit).
- Exclude: Events and Shiurim colours; Mincha (stays primary blue).

## Validation

- Product: a resident glancing at the home screen in the evening can tell the next-service card from the Shiurim card.
- Interface: home screen with both cards at evening; prayer times screen (Maariv rows); a synagogue detail page; manage-synagogue; light device and dim brightness.
- System: only `maariv` changes value; the home card no longer bypasses the token.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop and ask the owner if the proposed indigo looks too close to the primary blue or to the purple on a real device; choose another value before merging.
- Stop if a hard-coded Maariv colour is found elsewhere; list it rather than widening.

## Design documentation

- After acceptance and validation: update the comment on `maariv` in `theme.ts` (already part of change 1).
