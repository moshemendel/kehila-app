# Keep synagogue names readable in the "My synagogues" home card

Written against: a0cdca0

## Evidence chain

- Surface: Home screen, "בתי הכנסת שלי" card (`FavoriteSynagoguesCard`) with at least one starred synagogue.
- Problem: Each row puts the next prayer ("שחרית · מחר") beside the name. The name yields (`flexShrink: 1`) and the detail does not, so a long name is cut to a few letters ("אור ה…", "אבני …") and the row no longer says which synagogue it is. Seen on the user's real device.
- Design evidence: `HomeCardRow`'s own comment: `inline` "Puts a short detail beside the title instead of under it." The detail here is not short once the prayer label and "· מחר" are joined. The default (stacked) variant is the one `ShiurimCard` uses on the same screen.
- Owner: `src/components/home/HomeCardShell.tsx` (`HomeCardRow`, `inline` prop, styles `rowInline`, `rowTitleInline`). The call site is `src/components/home/FavoriteSynagoguesCard.tsx` line 74 (`inline`).
- Scope and affected surfaces: `FavoriteSynagoguesCard` is the only consumer of `inline` (grep on this commit).
- Uncertainty: not rendered after the change. Rows grow taller; `MAX_ROWS = 3` keeps the card bounded.

## Design decision

Stop passing `inline` from `FavoriteSynagoguesCard`. The title keeps the full line and the detail sits below it, as in the shiurim rows. Because that card is the sole user of `inline`, remove the prop and its two styles so a parallel pattern is not left behind.

## Reuse

- `HomeCardRow` default (stacked) layout and `styles.rowTitle`, `styles.rowDetail`.
- Exemplar: `src/components/home/ShiurimCard.tsx` rows.

## Changes

1. `src/components/home/FavoriteSynagoguesCard.tsx`
   - Change: delete the `inline` prop on `HomeCardRow` (line 74).
   - Preserve: row content, ordering, `MAX_ROWS`, "ועוד N" footer, empty and pending states.
   - Verify: a long synagogue name shows fully or ends with an ellipsis at the end of a full line, with the prayer detail beneath it.
2. `src/components/home/HomeCardShell.tsx`
   - Change: remove the `inline` parameter and its type, the `inline && s.rowInline` and `inline && s.rowTitleInline` usages, and the `rowInline` and `rowTitleInline` styles with their comment.
   - Preserve: `time`, `color`, `title`, `detail`, handlers; `HomeCardRow` as used by `ShiurimCard`.
   - Verify: `ShiurimCard` rows unchanged.

## Scope

- Inherit: "My synagogues" card in all languages.
- Verify: the shiurim card (must not change), pinned/unpinned card states.
- Exclude: truncation of the detail line in the shiurim card (`numberOfLines={1}` is deliberate), card copy.

## Validation

- Product: a resident with starred synagogues can tell which one each time belongs to.
- Interface: home screen with 1, 2, 3 and 4+ favourites, a synagogue with a very long name, a favourite with no upcoming prayer ("אין זמני תפילה קרובים"), a pending state, he and en, the user's real device width.
- System: `inline` and its styles no longer exist; no new style values.
- Repository: `npx tsc --noEmit` → no new errors.

## Stop conditions

- Stop if another consumer of `HomeCardRow` with `inline` exists outside `src/components/home/`, or if the stacked rows make the card visibly taller than the shiurim card with the same row count and that is judged unacceptable.

## Design documentation

- After acceptance and validation: none (no design document exists).
