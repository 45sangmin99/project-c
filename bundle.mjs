// node bundle.mjs [output.html] — creates a portable HTML file without a server.
import {readFileSync,writeFileSync} from 'node:fs';
import {prepareFileAccess} from './file-access.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const local = name => new URL(name, import.meta.url);
const read = name => readFileSync(local(name), 'utf8');
const font = readFileSync(local('assets/PretendardVariable.woff2')).toString('base64');
const css = read('style.css').replace('./assets/PretendardVariable.woff2','data:font/woff2;base64,'+font);
const copyright = ['Lucide','Pretendard','Editor'].map(name=>read('assets/LICENSE-'+name+'.txt')).join('\n\n').replaceAll('-->','-- >');
// Pair only the locally built file with the loopback service. The RAON API key stays on the server.
const fileId=prepareFileAccess();
const html = read('index.html')
  .replace('</head>',()=>`  <meta name="aib-file" content="${fileId}">\n</head>`)
  .replace('<link rel="stylesheet" href="style.css">',()=>`<style>\n${css}\n</style>`)
  .replace('<link rel="stylesheet" href="studio.css">',()=>`<style>\n${read('studio.css')}\n</style>`)
  .replace('<link rel="stylesheet" href="welcome.css">',()=>`<style>\n${read('welcome.css')}\n</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>{
    const js = read(name).replace(/<\/script/gi,'<\\/script');
    return `<script>\n// ${name}\n${js}\n</script>`;
  })
  .replace('</html>',()=>`<!--\n${copyright}\n-->\n</html>`);

const out = process.argv[2]?resolve(process.argv[2]):fileURLToPath(local('AI-백준.html'));
if (out.toLowerCase() === fileURLToPath(local('index.html')).toLowerCase()) throw new Error('Choose a separate output file.');
writeFileSync(out,html);
console.log(out+' ('+Buffer.byteLength(html)+' bytes)');
