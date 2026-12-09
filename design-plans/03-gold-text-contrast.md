# Use the deep gold for gold text on the home cards' white faces

Written against: 273ace2

## Evidence chain

- Surface: Home screen cards with gold text on `Colors.cardBackground` (white): Shabbat widget, Hanukkah card, Omer card, and the Zmanim quick-access card.
- Problem: These texts use `Colors.gold` (#B8922A) on white, a contrast of 2.93:1 (computed from the hex values; `theme.ts` states the same 2.92:1 for the inverse, white on gold). That is under the 3:1 `theme.ts` itself cites as the large-text floor, and well under the 4.5:1 it cites as the body-text bar. Seen in the home screenshots: the 13px "17:37" and "15:55" (hard to read), the 28px "16:15"/"16:48", the "הערב מדליקים נר שישי" headline and "חצות הלילה".
- Design evidence: `src/utils/theme.ts` lines 18-25. `goldDeep` (#907221, 4.55:1 on white) is "the same hue taken down in lightness until it clears 4.5:1". Precedent for gold text on white using it: `BusinessCard.tsx:202` (`hoursLater`), `MikvehCard.tsx:131`, `BusinessDetailScreen.tsx:675` (`statusTxtLater`).
- Owner: `Colors.goldDeep` in `theme.ts`. Consumers to change, all text colours:
  - `src/screens/main/HomeScreen.tsx` styles `shabbatBigTime` (line ~1012), `shabbatEndTime` (~1016), `shabbatCountdown` (~1017)
  - `src/components/HanukkahCard.tsx` style `headline` (line 50)
  - `src/components/OmerCard.tsx` style `count` (line 158, card face only)
  - `src/components/home/ZmanimCard.tsx` the label `Text` (`{ color }` from `HOME_CARDS.Zmanim`)
- Scope and affected surfaces: the four cards above.
- Uncertainty: (1) The `theme.ts` rule is written about surfaces carrying white text; applying it to gold text on white is by identical ratio and by the `*Later` precedent, not by an explicit rule. (2) The deep gold is darker and browner; the Shabbat numbers will look less bright. Needs a visual check on a real device. (3) `maariv`/other section colours below 4.5:1 (for example `shacharit` ~4.2:1) are out of this plan.

## Design decision

Gold text that sits on a white card face takes `Colors.goldDeep`; `Colors.gold` stays for accents (bars, tinted panels, borders, icons). This follows the split `theme.ts` already describes: bright hue as accent, deeper pair where legibility is needed.

## Reuse

- `Colors.goldDeep`.
- Exemplar: `BusinessCard.tsx` `hoursLater: { color: Colors.goldDeep }`.

## Changes

1. `src/screens/main/HomeScreen.tsx`
   - Change: `shabbatBigTime`, `shabbatEndTime`, `shabbatCountdown` use `Colors.goldDeep` instead of `Colors.gold`.
   - Preserve: sizes, weights, the card's gold border (`Colors.gold + '50'`), the cream panel, the Shabbat icon; the Yom Tov and fast widgets.
   - Verify: Shabbat card numbers and sub-row remain clearly gold, not olive-green.
2. `src/components/HanukkahCard.tsx`
   - Change: `headline` colour `Colors.goldDeep`.
   - Preserve: chevron, border, panel.
3. `src/components/OmerCard.tsx`
   - Change: `count` colour `Colors.goldDeep` (card face only).
   - Preserve: the sheet styles (`sheetCount`, `nusachTxtOn`, `remTxt`), icons, border.
4. `src/components/home/ZmanimCard.tsx`
   - Change: the label `Text` uses `Colors.goldDeep` in place of `color`.
   - Preserve: the card's bar and `HOME_CARDS.Zmanim.color` (still `Colors.gold`), which also tints the quick-link icon.
   - Verify: label is still visibly related to the bar colour.

## Scope

- Inherit: the four cards in all languages.
- Verify: Shabbat card on a Friday (countdown), Hanukkah card during the festival, Omer card during the Omer (the card appears only then; check with a forced date if available), a city where the Zmanim card is pinned.
- Exclude: icons and chevrons (non-text), `Colors.gold` backgrounds and borders, `HanukkahScreen`/`OmerCard` sheet content, `Colors.textMuted` captions (about 2.8:1 on white, a separate change), Yom Tov (`#E07B2A`), and changing `Colors.gold` itself.

## Validation

- Product: a resident can read candle-lighting, Shabbat-end, Rabbeinu Tam and the next zman at a glance, outdoors.
- Interface: home screen with all four cards present, Hebrew and English, on a real device at normal brightness and with a dimmed screen.
- System: only `goldDeep` introduced as a text colour; no new colour values; the gold accents unchanged.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if the deep gold reads as brown/olive and the owner wants the brighter look kept; the decision is then a design call, not a contrast fix.
- Stop if more gold-on-white text is found outside these four cards; list it rather than widening the change.

## Design documentation

- After acceptance and validation: add to `theme.ts` next to `goldDeep` that it is also the colour for gold text on white (the comment currently covers only surfaces carrying white text).
