# 20 — Home: Selichot card leads with the other seasonal cards

**Request (from the owner, 2026-12-10):** holidays should take priority and sit at the top of Home; Hanukkah did, Selichot sat at the bottom under Shabbat and the resident's cards.
**Change (applied):** `HomeScreen.tsx` — the Selichot card moved from after "my events" to directly after `OmerCard` / `HanukkahCard`. Verified on the emulator (18.8.2026): it is now the first card under the quick-link strip.
**Already true:** Omer and Hanukkah were already at the top (`OmerCard`, `HanukkahCard` render first).
**Open question:** the Yom Tov and fast-day widgets and the Shabbat card are still below the resident's cards. Move Yom Tov and fasts up too? Shabbat is weekly, not a holiday, so left as is.
