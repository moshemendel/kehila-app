// node render.mjs <worker> <workers> <outDir>   -> outDir/fNNNNN.jpg
import {launch} from './cdp.mjs'; import path from 'path'; import os from 'os'; import {fileURLToPath, pathToFileURL} from 'url';
const here=path.dirname(fileURLToPath(import.meta.url));
const [w,n]=process.argv.slice(2,4).map(Number); const out=path.resolve(process.argv[4]||'frames'); const FPS=30, N=3398;
const c=await launch(9450+w,path.join(os.tmpdir(),`netivot-chr${w}`));
await c.send('Page.navigate',{url:pathToFileURL(path.join(here,'index.html')).href}); await c.sleep(1500); await c.eval('window.ready');
const F0=Number(process.argv[5]||0); for(let f=F0+((w-F0%n)+n)%n; f<N; f+=n){ await c.eval(`seek(${f/FPS})`); await c.shot(path.join(out,`f${String(f).padStart(5,'0')}.jpg`),'jpeg',96); }
c.close(); process.exit(0);
