// Allow this checkout's index.html to authenticate to its loopback server.
// Neither this per-installation ID nor the generated script contains a RAON key.
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';

export function prepareFileAccess(root=new URL('./.local/',import.meta.url)){
  const idFile=new URL('file-id',root);
  const clientFile=new URL('file-access.js',root);
  mkdirSync(root,{recursive:true});
  try {writeFileSync(idFile,randomUUID(),{flag:'wx',mode:0o600});}
  catch(err){if(err.code!=='EEXIST')throw err;}
  const id=readFileSync(idFile,'utf8').trim();
  if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('Invalid local pairing ID');
  const script=`(() => {
    const script = document.currentScript;
    if (!script || location.protocol !== 'file:') return;
    const entry = new URL('../index.html',script.src);
    if (entry.protocol === 'file:' && entry.host === location.host &&
        entry.pathname.toLowerCase() === location.pathname.toLowerCase()) {
      script.dataset.id = '${id}';
    }
  })();\n`;
  writeFileSync(clientFile,script,{mode:0o600});
  return id;
}
