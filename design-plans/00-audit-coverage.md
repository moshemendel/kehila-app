# Audit coverage: which screens were looked at, and how

Written against: a37b7ac. 'rendered' = seen in the emulator; 'code' = source and token trace only (contrast computed from hex values, no rendering).

## Main screens

| Screen | How |
| --- | --- |
| About | code, no finding |
| AppointmentBooking | code, no finding |
| BusinessDetail | code, no finding |
| Businesses | rendered (category grid) + code, no finding |
| DeleteAccount | code, warning text 4.22 (rejected) |
| Eruv | code (header, toggles) - plans 14, 17 |
| EventDetail | code - plans 16, 17 |
| Events | rendered (empty state) + code, gold favourite toggle unverified |
| Gemach | rendered (empty state) + code |
| GemachSubmit | code, no finding |
| Hanukkah | code, no finding |
| Home | rendered + code |
| KashrutUpdates | code, no finding |
| Marriage | rendered + code |
| MikvehDetail | code, warning-orange text only (rejected) |
| Mikveh | code, no finding |
| More | code, no finding |
| Mourning | rendered (header, cemetery card) + code, no finding |
| MourningStudy | code, no finding |
| MyEvents | code, no finding |
| PrayerTimes | rendered + code |
| Profile | rendered (incl. admin menu) + code - plan 13 |
| Search | rendered earlier + code, no finding |
| Selichot | code - plans 13, 17 |
| Shiurim | rendered + code |
| SynagogueDetail | rendered + code |
| Synagogues | rendered + code |
| TaharaRabbis | code, no finding |
| Zmanim | rendered |
| ZmanimSettings | code, no finding |

## Admin and auth screens

Rendered in the emulator (as an admin user): ManageEruv (plans 13, 17), ManageEvents (empty), ManageCities, ManageCityTimes (zmanim methods), UserManagement, ManageReports (empty): no other finding. Not rendered, code scan only (needs other roles or a logged-out state, which I did not touch) for text and fill colour contrast (plans 12, 13, 17 list the lines). Not rendered and not traced beyond that: CompleteCityScreen, CreateInviteScreen, InviteScreen, LoginScreen, ManageAppointmentsScreen, ManageBusinessScreen, ManageCitiesScreen, ManageEruvScreen, ManageEventsScreen, ManageGemachScreen, ManageKosherScreen, ManageMikvehScreen, ManageReportsScreen, ManageSynagogueScreen, ManageTaharaRabbisScreen, ManageZmanimScreen, RegisterScreen, ShabbatClosedScreen, UserManagementScreen.

## Checked on every screen (code scan)

- Text colour tokens below 4.5:1 on white; fills with white text; hard-coded hex text colours; font sizes of 8-10px (no documented minimum, no finding); header colours versus module tokens.

## Update 2026-12-10
Rendered now: Omer sheet (device date 28.4.2027), Login, Register. Not renderable: Selichot (Firebase can't fetch auth token under a shifted clock; Home card never appears), Invite (needs an invite link), CompleteCity.
Device date restored to automatic. The app is currently signed out (user-approved) at the Login screen.

## Update 2026-12-10 (guest mode)
Rendered as guest, no findings: About, Search, guest Profile, MikvehDetail, BusinessDetail, Kashrut categories + event halls list, Minyanim (prayers) list.
Rendered, finding: Mikveh list (plan 18).
Still not rendered: Selichot (clock-shift breaks Firebase), Invite (needs invite link), CompleteCity, DeleteAccount, KashrutUpdates, TaharaRabbis, ZmanimSettings, MourningStudy, GemachSubmit, AppointmentBooking, MyEvents, most admin leaves (need signed-in admin).
Rendered as guest, no findings: Hanukkah screen (2026-12-10).

## Update 2026-12-10 (signed in, device date 18.8.2026)
Rendered: Selichot (findings in plans 13/17, fixed), Invite landing in its load-error state (plan 19). Home card order changed (plan 20).
Not rendered: Invite open-invitation card (needs a working network call), admin and signed-in-only sub-screens.

## Update 2026-12-10 (signed in as admin)
Rendered, no findings: ManageSynagogue list, ManageBusinesses list, ManageKashrut list, ManageMikveh list, ManageGemach (empty).
Not rendered: inner edit forms (ManageSynagogue detail, add/edit modals), DeleteAccount, ZmanimSettings, TaharaRabbis, KashrutUpdates, AppointmentBooking, MyEvents, MourningStudy, GemachSubmit, CompleteCity.

## Update 2026-12-10 (late)
Rendered: Mourning (clean), Mourning-study (clean), Gemach empty state (plan 21). Still not rendered: edit forms, DeleteAccount, ZmanimSettings, TaharaRabbis, KashrutUpdates, AppointmentBooking, MyEvents, GemachSubmit, CompleteCity, open invitation card.

Code-level pass (not rendered): DeleteAccount, ZmanimSettings, TaharaRabbis, KashrutUpdates, AppointmentBooking, MyEvents, GemachSubmit, CompleteCity grep-checked for light-blue/gold text. Findings: white-at-80% subtitles on primary in CompleteCity and AppointmentBooking (~4.0:1) raised to 0.92/0.95. DeleteAccount warnTitle uses Colors.warning (4.22:1), left for plan 15 decision.

## Update 2026-12-10 (rendered Profile + DeleteAccount)
- Profile admin menu: "ניהול בית כנסת" used primaryLight (3.37:1) → Colors.primary. Fixed, verified via hot reload. Rest of Profile (reminders, settings, sign-out) clean.
- DeleteAccount rendered (not submitted): layout fine. Two notes, not applied: (1) icons sit flush against the bullet text with no gap (add ~8px marginStart); (2) warning title is Colors.warning on cream, ~4:1 (plan 15 decision).

## Update 2026-12-10 (GemachSubmit rendered)
GemachSubmit rendered (form clean). Submit button and category chip used the raw gemach brown #B06B3A (white on it 4.19:1). Switched GemachSubmitScreen, GemachEditModal and the Profile "ניהול גמ"חים" label to Colors.gemachDeep (4.65:1). Search screen still uses #B06B3A for the gemach section label/icon — left as is. Extends plan 21.

## Update 2026-12-10 (ZmanimSettings rendered)
ZmanimSettings rendered (location + calculation-method radios): clean, no findings. Events tab rendered again in empty state: clean. Still only code-checked: TaharaRabbis, KashrutUpdates, AppointmentBooking, MyEvents, CompleteCity. Never rendered: admin edit forms, open invitation card.

## Update 2026-12-10 (TaharaRabbis rendered)
TaharaRabbis (mikveh attendants list) rendered: clean. Still only code-checked: KashrutUpdates, AppointmentBooking, MyEvents, CompleteCity. Never rendered: admin edit forms, open invitation card.

## Update 2026-12-10 (KashrutUpdates reachability)
KashrutUpdates is only reachable through a banner on the Kashrut hub/Businesses screens that shows when `kashrutTotal > 0`. This account has no kashrut updates, so the banner (and the screen) cannot be rendered without seeded data. Kashrut restaurants list re-rendered: clean.

## Update 2026-12-10 (AppointmentBooking rendered)
AppointmentBooking rendered in its "no slots configured" state (this mikveh has none): clean. The slot-picker state remains unseen (needs a mikveh with appointments). Note: Home has no bottom tab bar, so "עוד" taps from Home hit content; navigate from Home via the quick-link strip.

## Update 2026-12-10 (MyEvents reachability)
MyEvents is only linked from the Events banner when the user has reminded synagogue events, and from Home when they have starred events. The Events list is empty for this account, so the entry point does not appear. Cannot be rendered without seeded events. CompleteCity needs a new account without a city. Neither is reachable from this account; both are code-checked.

## Update 2026-12-10 (ManageSynagogue edit form rendered)
ManageSynagogue detail (first screen, "פרטים" tab + "what do you want to do" card) rendered. Text contrast fine (6.2:1+). Findings, not applied:
- "כדאי להשלים" warnings ("⚠ אין עדיין זמני שבת") use Colors.warning on white: 4.22:1 — same decision as plan 15.
- Screen background is neutral grey (242,242,242), unlike the app's blue-tinted background elsewhere (244,247,252). Cosmetic inconsistency.
Other tabs of this form (contacts, photos, times, prayers) and add/edit modals not opened. Still never rendered: open invitation card.

## Update 2026-12-10 (ManageSynagogue sections)
Rendered the contacts/photos/times sections of ManageSynagogue. The "סליחות" slot label was Colors.gold on white (2.92:1). Switched to goldDeep in ManageSynagogueScreen: slot colour (line 70), selichotStartResult, demoBannerTxt and customChipOn fill (plans 13/17 pattern). Not re-rendered. Prayers tab and add/edit modals still unopened.

## Update 2026-12-10 (ManageSynagogue prayers tab + add-time modal)
Rendered the weekday prayers tab and the "הוסף זמן תפילה" bottom sheet: clean. The goldDeep fixes (selichot label, start-selichot chip) verified on screen via hot reload. Still never rendered: open invitation card; the edit-existing-time modal (tap did not open it).

## Update 2026-12-10 (edit-time modal rendered)
"עריכת זמן" modal rendered: clean, same layout as the add modal plus delete. The earlier failure to open it was a missed tap, not a bug. Remaining never-rendered: open invitation card. Unreachable with this account (code-checked): MyEvents, CompleteCity, KashrutUpdates.

## Final: screens not rendered, with reasons (2026-12-10)
Checked in code only (no findings beyond what plans 11-21 cover):
- MyEvents — linked only from an Events banner (needs reminded synagogue events) or a Home card (needs starred events); this account has neither.
- CompleteCity — shown only to a new account with no city.
- KashrutUpdates — linked from a banner that appears only when `kashrutTotal > 0`; this account has no kashrut updates.
Not checked at all:
- Invite screen, open-invitation card — needs a live, unaccepted invitation for the signed-in user; accepting one would change a real account, so it was not done. The invite landing (error state) was rendered.
Everything else reachable with this account was rendered on the emulator; fixes are in commits 40241e8 and 99b93c7 (plans), nothing pushed.
