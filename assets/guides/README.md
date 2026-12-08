# Staff how-to videos

Record + build (demo city `demo-maale-adumim`, console dev server on :5173):

    python scripts/make_guide_narration.py tools/guides/guides/<name>.json
    node tools/guides/<name>.mjs          # records the screen (Playwright + system Chrome)
    node tools/guides/compose.mjs <name>  # narration + Hebrew subtitles -> assets/guides/out/<name>.mp4
    node scripts/reset-guide-demo.mjs     # undo the demo edits before re-recording

Accounts: `node scripts/make-demo-staff.mjs --apply`; passwords live in the gitignored credentials.local.json.

App segment (phone over USB, signed-out login screen): `python tools/guides/app-login.py` -> assets/guides/common-login/app-login.mp4

Manager guides: `events-manager-1` needs `node scripts/reset-guide-demo.mjs --seed-pending` before recording;
`city-admin-1-users` needs the demo city_admin (`node scripts/make-demo-staff.mjs --apply`).
Final voice: record the blocks in elevenlabs-scripts.md, then `python scripts/import_guide_narration.py <name>`.
