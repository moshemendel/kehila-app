# 19 — Invite screen: "סגור" link is 80% white on the gradient (3.69:1)

**Screen:** Invite landing (rendered 2026-12-10 in its load-error state, via `kehila://invite/<token>`).
**Evidence:** `InviteScreen.tsx` `skip` = `rgba(255,255,255,0.8)` on the primary gradient; measured from the screenshot: text (215,228,242) on (52,117,187) = 3.69:1, below the 4.5:1 text bar.
**Fix (applied):** solid `#fff`, weight 700 (4.77:1 at that position).
**Not covered:** the open-invitation card (needs a working network call; clock was shifted). Its code uses `Colors.primary` on white, already fine.
