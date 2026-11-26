import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
const name = process.argv[2];
const R = import.meta.dirname + '/../..';
const dir = `${R}/assets/guides/${name}`;
const guide = JSON.parse(readFileSync(`${import.meta.dirname}/guides/${name}.json`, 'utf8'));
const man = JSON.parse(readFileSync(`${dir}/narration/manifest.json`, 'utf8'));
const { marks, total } = JSON.parse(readFileSync(`${dir}/marks.json`, 'utf8'));
const vid = `${dir}/raw/${readdirSync(`${dir}/raw`)[0]}`;
const LEAD = 0.35;
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${x}`; };
let ass = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 800\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV\nStyle: D,Segoe UI,30,&H00FFFFFF,&H00000000,&H80000000,1,3,2,0,2,60,60,28\n\n[Events]\nFormat: Layer,Start,End,Style,Text\n`;
const sc = Object.fromEntries(guide.scenes.map((s) => [s.id, s.text]));
const inputs = []; const delays = [];
for (const m of marks) {
  const at = m.start + LEAD, end = at + man[m.id];
  ass += `Dialogue: 0,${ts(at)},${ts(end)},D,‏${sc[m.id]}‏\n`;
  inputs.push('-i', `${dir}/narration/${m.id}.wav`);
  delays.push(Math.round(at * 1000));
}
writeFileSync(`${dir}/subs.ass`, '﻿' + ass);
const fc = delays.map((d, i) => `[${i + 1}:a]adelay=${d}|${d}[a${i}]`).join(';') + ';' +
  delays.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${delays.length}:normalize=0[a]`;
mkdirSync(`${R}/assets/guides/out`, { recursive: true });
const out = `${R}/assets/guides/out/${name}.mp4`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', vid, ...inputs, '-filter_complex',
  `${fc};[0:v]pad=1280:800:0:0:black,subtitles=subs.ass[v]`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-t', String(total + 0.5), out], { cwd: dir, stdio: 'inherit' });
console.log(out);
