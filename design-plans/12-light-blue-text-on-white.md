# Use the primary blue for blue text on white card faces

Written against: a37b7ac

## Evidence chain

- Surface: text set in `Colors.primaryLight` (#4A90D4) on white cards and on `Colors.background`.
- Problem: `primaryLight` on white measures 3.37:1 (computed from the hex values), under the 4.5:1 text bar `theme.ts` cites. It carries information the resident acts on: on every synagogue card the next-prayer line (`nextTxt`, 12px) and the distance (`distTxt`); the shiur link under it (`shiurPillTxt`); the distance on the prayer-times list; the time of each shiur in the synagogue detail (`shiurTime`, 14px bold); and the "see all" links on Home.
- Design evidence: `src/utils/theme.ts` lines 17-22 (4.5:1 bar). `Colors.primary` (#2E6DB4) is the same hue, 5.30:1 on white, and is already the text colour of neighbouring elements: `nusachBadgeTxt` (`SynagoguesScreen.tsx:598`), `loginBtnText` (`LoginScreen.tsx`).
- Owner: `Colors.primary` in `theme.ts`.
- Scope and affected surfaces:
  - DONE (verified white or near-white faces, tsc clean): `SynagoguesScreen.tsx` `nextTxt` (603), `distTxt` (609), `shiurPillTxt` (612); `PrayerTimesScreen.tsx` `distTxt` (714); `SynagogueDetailScreen.tsx` `shiurTime` (1086); `HomeScreen.tsx` `seeAll` (1102).
  - NOT DONE, needs your decision: `auth/LoginScreen.tsx` `forgotTxt` (446) and `registerLinkText` (459); `auth/RegisterScreen.tsx` (329, 339); `auth/InviteScreen.tsx` (142). These are text links on the auth screens; I did not open them to confirm their face colour. Admin screens (same swap, not rendered): `admin/ManageSynagogueScreen.tsx` 2860, 2865 (`relativePreview`, `slotCardTimeRelative`), `admin/UserManagementScreen.tsx` 348, `admin/ManageEventsScreen.tsx` 35. `components/PrayerTimesCard.tsx` (197) is not imported anywhere, so it is dead code, not UI.
- Uncertainty: `primary` is a darker blue, so these lines gain weight against the black titles; check the Synagogues list on a device. Not re-rendered after the change (emulator navigation was unreliable at the time).

## Design decision

Blue text on a white or near-white face takes `Colors.primary`; `Colors.primaryLight` stays for fills, icons and text on dark blue.

## Reuse

- `Colors.primary`.
- Exemplar: `SynagoguesScreen.tsx` `nusachBadgeTxt`.

## Changes

1. Done as listed above (one token swap per line).
2. Pending approval: the auth links, same swap.
   - Preserve: weights, sizes, button fills that use `primaryLight`.
   - Verify: Login and Register link text on the card face.

## Scope

- Inherit: all synagogue cards, prayer-times list, synagogue detail shiurim, Home section links.
- Exclude: `primaryLight` fills, borders, icons, and text on dark blue.

## Validation

- Product: the next prayer and distance on a synagogue card read at a glance outdoors.
- Interface: Synagogues list, prayer-times list, synagogue detail shiurim, Home.
- System: no new colour values.
- Repository: `npx tsc --noEmit` → clean (verified).

## Stop conditions

- Stop if the heavier blue makes the card compete with its title; then it is a hierarchy decision.

## Design documentation

- None.

## Status update (2026-12-10)
Done and rendered: LoginScreen 446/459 (forgot-password, register link) -> `Colors.primary`; verified on the emulator login screen.
Done, code-only (white card, Register seen rendered): RegisterScreen 329/339, InviteScreen 142.
Still pending: admin ManageSynagogue 2860/2865, UserManagement 348, ManageEvents 35.

## Status update 2 (2026-12-10)
Done (code, `tsc` clean): ManageSynagogue 2860 and 2865, UserManagement 353 -> `Colors.primary`. ManageEvents 35 left as is: it is the shared "announcement" type colour (also used by EventCard), a design call.
