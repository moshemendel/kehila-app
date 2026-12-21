import { createRequire } from 'module'; import { spawn } from 'child_process'; import fs from 'fs'; import http from 'http';
const require = createRequire('C:/Users/MosheMendelovich/kehila-app/package.json'); const WebSocket = require('ws');
export async function launch(port, dir){
  const p = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${dir}`,'--window-size=1920,1080','--hide-scrollbars','--force-device-scale-factor=1','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required','--disable-gpu-vsync','about:blank'],{stdio:'ignore'});
  const get = (u)=>new Promise((res,rej)=>http.get(u,r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>res(JSON.parse(b)))}).on('error',rej));
  let tabs; for(let i=0;i<50;i++){ try{ tabs=await get(`http://127.0.0.1:${port}/json`); if(tabs.find(t=>t.type==='page')) break;}catch{} await new Promise(r=>setTimeout(r,200)); }
  const ws = new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:1<<28});
  await new Promise(r=>ws.on('open',r));
  let id=0; const pend=new Map(); ws.on('message',m=>{const d=JSON.parse(m); if(d.id&&pend.has(d.id)){const [res,rej]=pend.get(d.id);pend.delete(d.id); d.error?rej(new Error(JSON.stringify(d.error))):res(d.result);}});
  const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,[res,rej]);ws.send(JSON.stringify({id:i,method,params}));});
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  return {send, close:()=>{try{ws.close()}catch{}; p.kill();}, sleep:(ms)=>new Promise(r=>setTimeout(r,ms)),
    shot: async(file,fmt='png',q)=>{const r=await send('Page.captureScreenshot',{format:fmt,...(q?{quality:q}:{})}); fs.writeFileSync(file,Buffer.from(r.data,'base64'));},
    eval: async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0,800)); return r.result.value;}};
}
