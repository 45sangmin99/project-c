import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const cwd=fileURLToPath(new URL('.',import.meta.url));
const url='http://127.0.0.1:5190/';
async function ready(){
  try {
    const r=await fetch(url+'api/ai/status',{redirect:'error',signal:AbortSignal.timeout(900)});
    return r.ok && (await r.json()).app==='ai-baekjoon';
  }catch{return false;}
}
const hidden={cwd,windowsHide:true,detached:true,stdio:'ignore'};
if(!await ready()){
  const server=spawn(process.execPath,['server.mjs'],hidden);
  server.unref();
  for(let i=0;i<32&&!await ready();i++)await wait(150);
}
if(!await ready()){
  console.error('Cannot start AI Baekjoon. Check Node.js 22+ and port 5190.');
  process.exitCode=1;
}else{
  console.log('AI Baekjoon '+url);
  if(!process.argv.includes('--no-browser')&&process.platform==='win32'){
    // Use the same entry as a double-click so drafts keep the same file origin.
    const explorer=spawn('explorer.exe',[fileURLToPath(new URL('./index.html',import.meta.url))],hidden);
    explorer.on('error',()=>console.error('Open this URL in your browser: '+url));
    explorer.unref();
  }
}
