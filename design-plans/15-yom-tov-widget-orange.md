# Yom Tov widget on Home: orange text on its pale face

Written against: a37b7ac

## Evidence chain

- Surface: Home, the Yom Tov widget (`HomeScreen.tsx` lines 1086-1096): countdown (13px bold) and the big candle/exit times (28px) in `#E07B2A` on a white card with an `#E07B2A18` tint.
- Problem: `#E07B2A` on white measures 2.98:1 (computed), a little under the 3:1 large-text floor for the 28px times and well under 4.5:1 for the 13px countdown. On the tint it is slightly lower.
- Design evidence: `theme.ts` lines 17-22 (the 4.5:1 bar). Plan 03 left this widget out explicitly. The theme's orange is `Colors.warning` / `Colors.shacharit` (#C2600A, 4.22:1 on white), already used for amber text elsewhere.
- Owner: the literal `#E07B2A` in `HomeScreen.tsx` (lines 1087, 1092, 1096); `Colors.warning` would replace it.
- Scope and affected surfaces: Yom Tov widget only; `#E07B2A` also tints the card face, which stays.
- Uncertainty: 4.22:1 still misses 4.5:1 for the 13px countdown; the theme has no deeper orange. Decision for you: accept 4.22:1, or add a `warningDeep` token (not planned here). The hue also shifts slightly from `#E07B2A` to `#C2600A`.

## Design decision

Text on the Yom Tov widget takes the theme's existing orange, `Colors.warning`, in place of the literal.

## Reuse

- `Colors.warning`; exemplar `PrayerTimesScreen.tsx` `startedTxt`.

## Changes

1. `src/screens/main/HomeScreen.tsx`: `yomTovCountdown` and `yomTovBigTime` colour → `Colors.warning`.
   - Preserve: the tint, sizes, the icon.
   - Verify: Home on a day before Yom Tov (forced date).

## Scope

- Inherit: the widget.
- Exclude: fast-day widget, `warning` text elsewhere (4.22:1, separate decision).

## Validation

- Product: Yom Tov candle-lighting and exit times readable at a glance.
- Interface: Home in the Yom Tov window.
- System: removes a literal colour in favour of a token.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if the owner wants a new deeper-orange token; that is a theme change, not this plan.

## Design documentation

- None.
