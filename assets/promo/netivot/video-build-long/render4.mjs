// node render4.mjs <outDir> <slot> <slots> : renders only missing frames
import {launch} from './cdp.mjs'; import path from 'path'; import os from 'os'; import fs from 'fs'; import {fileURLToPath, pathToFileURL} from 'url';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=path.resolve(process.argv[2]); const k=Number(process.argv[3]), n=Number(process.argv[4]); const FPS=30, N=3852;
const miss=[]; for(let f=0;f<N;f++) if(!fs.existsSync(path.join(out,`f${String(f).padStart(5,'0')}.jpg`))) miss.push(f);
const c=await launch(9470+k,path.join(os.tmpdir(),`netivot-chr-m${k}`));
await c.send('Page.navigate',{url:pathToFileURL(path.join(here,'index.html')).href}); await c.sleep(1500); await c.eval('window.ready');
for(let i=k;i<miss.length;i+=n){ const f=miss[i]; await c.eval(`seek(${f/FPS})`); await c.shot(path.join(out,`f${String(f).padStart(5,'0')}.jpg`),'jpeg',96); }
c.close(); process.exit(0);
