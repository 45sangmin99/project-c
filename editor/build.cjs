const fs=require('node:fs');
const path=require('node:path');
function build(esbuild,dependencyRoot=__dirname){
  const asset=name=>path.resolve(__dirname,'../assets',name);
  const source=fs.readFileSync(path.join(__dirname,'entry.js'),'utf8');
  const {metafile}=esbuild.buildSync({
    stdin:{contents:source,resolveDir:dependencyRoot,sourcefile:'entry.js'},absWorkingDir:dependencyRoot,
    outfile:asset('editor.js'),bundle:true,format:'iife',target:'es2022',minify:true,legalComments:'eof',metafile:true,
    // Escape newlines inside snippets so checkout line endings cannot affect their indentation.
    supported:{'template-literal':false}
  });
  const licenses=new Map();
  for(const input of Object.keys(metafile.inputs)){
    if(input==='entry.js')continue;
    let dir=path.dirname(path.resolve(dependencyRoot,input));
    while(!fs.existsSync(path.join(dir,'LICENSE'))){
      const up=path.dirname(dir);
      if(up===dir)throw new Error('No license for '+input);
      dir=up;
    }
    const {name,version}=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
    licenses.set(name+' '+version,fs.readFileSync(path.join(dir,'LICENSE'),'utf8').trim());
  }
  fs.writeFileSync(asset('LICENSE-Editor.txt'),Array.from(licenses.keys()).sort().map(k=>k+'\n'+licenses.get(k)).join('\n\n')+'\n');
  console.log('CodeMirror bundle',fs.statSync(asset('editor.js')).size,'bytes with',licenses.size,'license notices');
}
if(require.main===module)build(require('esbuild'));
module.exports={build};
