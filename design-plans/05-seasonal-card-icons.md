# Replace the home screen's emoji and rendered icons with the drawn icon set

Written against: 64d828b

## Evidence chain

- Surface: Home screen seasonal and event cards.
- Problem: The quick-link row uses the drawn icon set (`src/assets/icons/*.png`: navy outline, gold accents, cream fill). The cards below use three other things: emoji (Hanukkah 🕎, Selichot 🌙, Omer 🌾, Yom Tov ✨), a rendered, realistic photo-style image (`assets/images/candles.png`, Shabbat), and the logo mark (fast day). Emoji change appearance between devices and Android versions.
- Design evidence: `MODULE_ICONS` in `src/utils/moduleIcons.ts` is the set the home screen already uses; sampled palette of the set: navy #0D2E47, gold #9C814A, cream #F9F8F3 (the Zmanim icon drifts slightly: #152142 / #BE882C / #FEFDF9 — the brief below asks for the first palette).
- Owner: `src/assets/icons/` (assets) and `src/utils/moduleIcons.ts` (registry).
- Scope and affected surfaces: `HanukkahCard.tsx:22`, `OmerCard.tsx:66`, `HomeScreen.tsx` (Selichot card line 775, Yom Tov card line 714, Shabbat card line 661).
- Uncertainty: this plan cannot be executed until the icons exist. It is a commission brief plus a short integration plan.

## Design decision

Draw one icon per card in the existing set's style and use them in the cards' left panel, in place of the emoji and the rendered candles. This makes every home card use one icon family.

## Icons to order (5)

All: PNG with transparent background, about 350 px on the long side (the set is 263-376 px), plus the SVG source (the set ships SVGs), navy #0D2E47 outline, gold #9C814A accents, cream #F9F8F3 fill, same stroke weight as `Eruv.png` / `Synagogues.png`, no gradients or shading, centred with the same padding as the existing icons.

| # | File name | Used on | Subject | Replaces |
| --- | --- | --- | --- | --- |
| 1 | `Hanukkah.png` | Hanukkah card | Hanukkiya (nine branches, shamash raised) | 🕎 emoji |
| 2 | `Selichot.png` | Selichot card | Crescent moon with a star (a shofar is an alternative; ask the owner) | 🌙 emoji |
| 3 | `Omer.png` | Omer card | Wheat sheaf | 🌾 emoji |
| 4 | `YomTov.png` | Yom Tov card | Festive kiddush cup with a challah, or two candles with a small star (owner chooses) | ✨ emoji |
| 5 | `Shabbat.png` | Shabbat card | Two candlesticks with flames | the rendered `candles.png` |

Optional sixth: a `FastDay.png` (shofar or hourglass) to replace the logo mark on the fast-day card, if the owner wants every card on the same family.

## Reuse

- Register the new files in `src/utils/moduleIcons.ts` (or a sibling `seasonalIcons` object in the same file) following the existing import pattern.
- Exemplar: how `HomeScreen.tsx` renders `customIcon` with `<Image ... resizeMode="contain" />`.

## Changes (after the files are delivered)

1. `src/assets/icons/`: add the five PNGs (and SVGs).
2. `src/utils/moduleIcons.ts`: export them.
3. `HanukkahCard.tsx`, `OmerCard.tsx`, `HomeScreen.tsx` (Selichot, Yom Tov, Shabbat): replace the emoji `Text` or `candles.png` `Image` with an `Image` of the new icon, sized like the Shabbat card's current image (40 px) inside the same 68 px panel.
   - Preserve: panel width, tinted backgrounds, card borders, press targets.
   - Verify: each card renders the icon crisply at 2x/3x density.

## Scope

- Inherit: the five cards.
- Verify: Omer card (only visible in season; force the date to check), Yom Tov card (only before a festival).
- Exclude: quick-link row, tab bar (Ionicons), the admin screens.

## Validation

- Product: seasonal cards look like part of the same app on any device.
- Interface: each card in he and en, on a small and a large phone.
- System: no emoji left on the home screen cards; all icons come from one folder and one registry.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if the delivered icons do not match the palette/stroke of the existing set; return them for revision rather than integrating.

## Design documentation

- After acceptance and validation: none.
