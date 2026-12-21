# Netivot pitch video build

`index.html` holds all seven scenes; `seek(t)` draws the frame at second `t` (no CSS timers), so frames are deterministic.

1. Frames: `node render.mjs <worker> <workers> <outDir>` per worker (e.g. 0..5 of 6), headless Chrome over CDP, 3017 JPEG frames at 30fps.
2. Audio: each `../eleven/N_*.mp3` padded to clip length + 0.5s, concatenated, over `../../music-track.mp3` at 0.16 with sidechain ducking, loudnorm -16 LUFS.
3. Encode: `ffmpeg -framerate 30 -i frames/f%05d.jpg -i audio.wav -c:v libx264 -crf 17 -pix_fmt yuv420p -c:a aac ../netivot-pitch.mp4`.

Content: `data.js` is a read-only export of Netivot listings (synagogue/business/mikveh names, addresses, map points). `assets/wall.png` is a live capture of the Mishkan Shlomo wall screen taken inside an iframe (no screenStatus write). Phone, console and emergency-alert visuals are drawn in HTML, not screenshots.
