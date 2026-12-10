# 18 — Mikveh card "ניווט" button uses off-palette Google blue (3.93:1)

**Screen:** Mikveh list (rendered 2026-12-10). **Severity:** medium, small bold 13px text.

**Evidence:** `MikvehCard.tsx` 91/140/141 hard-codes `#1A73E8` text/border on `#E8F0FE` = 3.93:1, below the 4.5:1 text bar in theme.ts, and it is the only place in the app not using theme tokens.
**Fix (applied):** `Colors.primary` text/border on `Colors.primary + '14'` fill = 4.62:1 and on-palette.
**Not touched:** BusinessCard's equivalent button uses `Colors.kosher` (already tokenised).
