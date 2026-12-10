# 21 — Gemach header subtitle and add button contrast

**Found on:** Gemach screen (empty state), rendered on the emulator 2026-12-10.

- Header subtitle: white at 75% on `gemachDeep` measured 3.35:1.
- "הוסף גמ"ח" button: white on `#B06B3A` measured 4.19:1.

**Applied (uncommitted):**
- `GemachScreen.tsx`: `GEMACH_COLOR` = `Colors.gemachDeep` (4.65:1 with white).
- `ScreenHeader.tsx`: subtitle alpha 0.75 → 0.92, shared by every module header.
  Estimated 4.1–4.2:1 on gemach, 4.6+:1 on primary, 5+:1 on mourning/kashrut. Not re-rendered.

**Also:** GemachSubmitScreen, GemachEditModal, Profile gemach label moved to gemachDeep.

**Open:** gemach header still just under 4.5:1 for the subtitle; pure white would clear it. Owner decision.
