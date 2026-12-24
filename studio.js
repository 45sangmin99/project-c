'use strict';

let studio=null;
const isStudioProblem=p=>['practice','probe','top'].includes(p?.type);
const studioKinds={
  practice:{name:'prompt.md',limit:1000,label:'프롬프트',placeholder:'모델에 전달할 프롬프트를 작성하세요.'},
  probe:{name:'solution.md',limit:3000,label:'최종 답안',placeholder:'수집한 단서를 바탕으로 원인 가설과 검증 계획을 작성하세요.'},
  top:{name:'answer.txt',limit:200,label:'정답',placeholder:'문제의 답안 형식에 맞춰 정답을 입력하세요.'}
};
function toolButton(action,title,glyph,attrs='',size=16) {
  return `<button type="button" class="st-icon" data-studio="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${icon(glyph,size)}</button>`;
}
function studioStatement(p){
  const probe=p.type==='probe',practice=p.type==='practice';
  const format=p.format||(probe?'원인에 대한 가설, 근거와 대응 방안, 효과를 확인할 방법을 3,000자 이내로 작성하세요.':'');
  return `<section class="st-problem" aria-label="문제 설명">
    <div class="st-heading">${icon('BookOpenText',18)}<h2>문제 설명</h2></div>
    <div class="st-reading" tabindex="0">
      <p class="multiline">${esc(p.question)}</p>
      ${p.conditions?`<h3>제약 조건</h3><ul>${p.conditions.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}
      ${p.goal?`<h3>목표</h3><p>${esc(p.goal)}</p>`:''}
      ${p.input?`<h3>${p.docs?'참고 자료':practice?'입력 예시':'입력'}</h3>
        ${p.docs?`<p>${esc(p.input)}</p>`:`<pre>${esc(p.input)}</pre>`}`:''}
      ${p.target?`<h3>목표 출력</h3><pre>${esc(p.target)}</pre>`:''}
      ${practice?`<h3>제한 사항</h3><ul>
        <li>입력은 최대 1,000자입니다.</li>
        <li>컨텍스트는 최대 5,000자이며 최근 ${p.docs?'자료 두 장':'실행 결과 두 개'}를 기억합니다.</li>
        <li>실습 모델은 ${esc(p.model)}입니다. 실행 결과는 모의 출력입니다.</li>
      </ul>`:''}
      ${probe?`<h3>조사 방법</h3><p>라온 채팅에서 ${esc(p.contact)}에 질문해 ${p.conditions?'세부 규칙과 예시 데이터를 확인하세요.':'단서를 모으세요. 확인된 사실과 추론을 구분해 주세요.'}</p>`:''}
      ${format?`<h3>답안 형식</h3><p>${esc(format)}</p>`:''}
      ${p.type==='top'?'<h3>제출 조건</h3><p>정답은 한 가지입니다. 앞뒤 공백을 제외하고 대소문자와 띄어쓰기까지 일치해야 합니다.</p>':''}
    </div>
  </section>`;
}
function studioPage(p,s) {
  const practice=p.type==='practice';
  return `<div id="studio" data-pane="ide">
    <div class="st-toolbar">
      <a href="#/problems" class="st-icon st-back" title="문제 목록" aria-label="문제 목록">${icon('ArrowLeft',20)}</a>
      <div class="st-title">
        <div class="meta-line">${level(p.lv)}<i></i>${p.id}번<i></i>${channelName(p)}</div>
        <div><h1 title="${esc(p.title)}">${esc(p.title)}</h1>${bookmark(p)}</div>
      </div>
      <div class="st-actions">
        <span class="st-clock">${icon('Timer',17)}<span id="timer">${clockText(seconds(s))}</span></span>
        <button class="btn small" data-studio="criteria" title="평가 기준" aria-label="평가 기준">${icon('ListChecks',17)}<span>평가 기준</span></button>
        <button class="btn small" data-action="save" title="저장 후 나가기" aria-label="저장 후 나가기">${icon('Save',16)}<span>저장 후 나가기</span></button>
        <button class="btn small primary" data-action="submit">제출<span> 및 채점</span> ${icon('ArrowRight',16)}</button>
      </div>
    </div>
    <div class="st-compact-nav" aria-label="작업 영역">
      ${[['problem','BookOpenText','문제 설명'],['ide','CodeXml','IDE'],['raon','MessagesSquare','라온 채팅']].map(([key,g,label])=>
        `<button data-studio="pane" data-key="${key}" aria-pressed="${key==='ide'}">${icon(g,16)}${label}</button>`).join('')}
    </div>
    <div class="st-layout">
      ${studioStatement(p)}
      <div class="st-handle" role="separator" tabindex="0" aria-orientation="vertical" aria-label="문제 설명 너비" data-size="left"></div>
      <section class="st-ide" aria-label="IDE">
        <div class="st-tabbar">
          <div id="st-files" aria-label="열린 파일"></div>
          <div class="st-tab-tools">
            ${toolButton('new','새 파일','Plus','',18)}
            ${toolButton('find','파일에서 찾기 (Ctrl+F)','Search')}
            ${toolButton('settings','작업 환경 설정','Settings')}
            ${toolButton('expand','IDE 확대','Maximize2','aria-pressed="false"')}
          </div>
        </div>
        <div class="st-pathbar">
          <div id="st-path"></div>
          <div class="st-file-actions">
            ${p.example?`<button data-studio="example">${icon('Lightbulb',15)}${practice?'예시 불러오기':'답안 예시'}</button>`:''}
            ${practice?`<button class="st-run" data-studio="run" title="프롬프트 모의 실행 (Ctrl+Enter)">${icon('Play',13)}실행</button>`:''}
          </div>
        </div>
        <div id="st-doc-controls" hidden></div>
        <div id="st-editor"></div>
        <div class="st-status"><span id="st-save"></span><span id="st-cursor"></span><span id="st-length"></span><span id="st-lang"></span></div>
        <div class="st-handle" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="터미널 높이" data-size="bottom"></div>
        <section class="st-bottom" aria-label="터미널">
          <div class="st-console-tabs">
            <button data-studio="console" data-key="cli" aria-pressed="true">${icon('SquareTerminal',16)}터미널</button>
            ${practice?`<button data-studio="console" data-key="result" aria-pressed="false">실행 결과</button>`:''}
            <div class="st-console-tools">
              ${toolButton('clear','CLI 대화 지우기','Trash2','data-channel="cli"',15)}
              ${toolButton('collapse','터미널 접기','ChevronDown','aria-expanded="true"',17)}
            </div>
          </div>
          ${terminalShell()}
          <div id="st-result" hidden tabindex="0"></div>
        </section>
        <div class="st-footer">
          <span>${icon('Braces',15)}${esc(studioKinds[p.type].name)} <span class="st-file-caption">제출 파일</span></span>
          <span id="st-context"></span>
        </div>
      </section>
      <div class="st-handle" role="separator" tabindex="0" aria-orientation="vertical" aria-label="라온 채팅 너비" data-size="right"></div>
      ${chatShell(p)}
    </div>
  </div>`;
}

function mountStudio(p,s) {
  s.files??=[{id:'notes',name:'notes.md',text:''}];
  s.terminal??=[];
  s.draftsAI??={};
  me.editorSettings??={size:15,wrap:true,style:'brief'};
  const lifetime=new AbortController(),signal=lifetime.signal;
  const root=$('#studio');
  const workspace=studio={p,s,root,lifetime,active:'answer',sheet:s.sheet||0,settings:me.editorSettings,
    pending:{},errors:{},attach:{},status:'checking',palette:[],highlight:0,sequence:0,console:'cli'};
  root.style.setProperty('--st-font',workspace.settings.size+'px');
  workspace.editor=window.AIBEditor.mount($('#st-editor'),{
    wrap:()=>workspace.settings.wrap,save:saveStudio,run:studioRun,terminal:focusCLI,
    write(id,value){
      if(id==='answer')s.answer=value;
      else {const f=s.files.find(item=>item.id===id);if(f)f.text=value;}
      persistWork(s);
      updateStudioSaved();
    },
    cursor({line,col,length}){
      $('#st-cursor').textContent=`Ln ${line}, Col ${col}`;
      const f=currentStudioFile();
      $('#st-length').textContent=fmt(length)+(f.readonly?'자':' / '+fmt(f.limit)+'자');
    },
    overflow:limit=>toast(`이 파일은 ${fmt(limit)}자까지 입력할 수 있어요.`,false)
  });
  selectStudioFile(s.activeFile||'answer');
  updateStudioSaved();
  updateStudioResult();
  document.addEventListener('click',studioClick,{signal});
  document.addEventListener('submit',studioForm,{signal});
  document.addEventListener('keydown',studioKeys,{signal});
  const tabs=$('#st-files');
  tabs.addEventListener('wheel',event=>{
    if(tabs.scrollWidth<=tabs.clientWidth||!event.deltaY||event.ctrlKey||event.shiftKey)return;
    event.preventDefault();tabs.scrollLeft+=event.deltaY;
  },{signal,passive:false});
  matchMedia('(max-width:940px)').addEventListener('change',()=>{
    if(root.classList.contains('st-expanded'))expandStudio();
    resizeAIInput('raon');resizeAIInput('cli');
  },{signal});
  for (const handle of $$('.st-handle',root)) initStudioResize(handle,signal);
  mountStudioChat(workspace,signal);
  const resize=new ResizeObserver(()=>workspace.editor.layout());
  resize.observe($('#st-editor'));
  signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
}
function unmountStudio() {
  if(!studio)return;
  studio.lifetime.abort();
  for(const req of Object.values(studio.pending))req?.controller.abort();
  studio.editor.destroy();
  studio=null;
}
function updateStudioSaved(){
  $('#st-save').innerHTML=icon(volatile?'TriangleAlert':'CheckCheck',14)+(volatile?'임시 저장':'자동 저장됨');
}
function saveStudio(){
  persistWork(studio.s);
  updateStudioSaved();
  toast(volatile?'저장 공간이 부족해 창을 닫으면 풀이가 사라져요.':'풀이와 작업 파일을 저장했어요.',!volatile);
}
function studioFiles(){
  const {s,p,sheet}=studio;
  const answer=studioKinds[p.type];
  const files=[{...answer,id:'answer',text:s.answer,placeholder:p.placeholder??answer.placeholder}];
  if(p.docs)files.push({id:'docs',stateKey:'chapter-'+sheet,readonly:true,name:'규정집.md',text:regulations(sheet)});
  else if(p.input)files.push({id:'input',readonly:true,name:'input.txt',text:p.input});
  for(const f of s.files)files.push({...f,limit:20000,placeholder:f.id==='notes'?'풀이 과정이나 아이디어를 메모하세요. 이 파일은 채점에 포함되지 않습니다.':''});
  return files;
}
function currentStudioFile(){
  const files=studioFiles();
  return files.find(f=>f.id===studio.active)||files[0];
}
function fileGlyph(f){
  const ext=f.name.split('.').pop().toLowerCase();
  if(ext==='md')return `<span class="st-md" aria-hidden="true">M↓</span>`;
  if(['js','ts','py','json'].includes(ext))return icon('FileCode2',15,'st-code-icon');
  return icon('FileText',15,'st-text-icon');
}
function selectStudioFile(id,focus=false){
  const {root,p,s,editor}=studio;
  const files=studioFiles();
  const file=files.find(f=>f.id===id)||files[0];
  studio.active=s.activeFile=file.id;
  if(focus)showStudioPane('ide');
  $('#st-files').innerHTML=files.map(f=>`<div class="st-file" data-selected="${f.id===file.id}">
    <button data-studio="file" data-key="${esc(f.id)}" aria-pressed="${f.id===file.id}" title="${esc(f.name)}">${fileGlyph(f)}<span class="st-filename">${esc(f.name)}</span>${f.readonly?icon('Lock',12):''}</button>
    ${f.id.startsWith('user-')?toolButton('delete','파일 삭제','X',`data-key="${esc(f.id)}"`,13):''}
  </div>`).join('');
  const current=$('.st-file[data-selected=true]',root);
  const list=$('#st-files');
  if(current.offsetLeft+current.clientWidth>list.scrollLeft+list.clientWidth||current.offsetLeft<list.scrollLeft)
    list.scrollLeft=current.offsetLeft-10;
  const kind=file.id==='answer'?studioKinds[p.type].label:file.readonly?'읽기 전용':'작업 파일';
  $('#st-path').innerHTML=`${icon('FolderOpen',15)}${p.id} ${icon('ChevronRight',13)}<span>${esc(file.name)}</span>${icon('ChevronRight',13)}${kind}`;
  const ext=file.name.split('.').pop().toLowerCase();
  $('#st-lang').textContent=({md:'Markdown',py:'Python',js:'JavaScript',ts:'TypeScript',json:'JSON'})[ext]||'Plain Text';
  updateStudioDocs();
  editor.open(file.stateKey?{...file,id:file.stateKey}:file,focus);
  persistWork(s);
}
function updateStudioDocs(){
  const {active,s,sheet}=studio;
  const controls=$('#st-doc-controls');
  controls.hidden=active!=='docs';
  if(controls.hidden)return;
  const used=s.memory.includes(sheet);
  controls.innerHTML=`<div>${docInfo.map(([title],i)=>`<button data-studio="sheet" data-key="${i}" title="${title}" aria-pressed="${i===sheet}">제${i+1}장${s.memory.includes(i)?icon('Check',13):''}</button>`).join('')}</div>
    <button data-studio="memory" aria-pressed="${used}">${icon(used?'Minus':'Plus',14)}기억${used?'에서 빼기':'에 추가'}</button>`;
}
function studioMemory(){
  const {s,sheet}=studio;
  if(s.memory.includes(sheet))s.memory=s.memory.filter(i=>i!==sheet);
  else {
    s.memory.push(sheet);
    if(s.memory.length>2)toast(`먼저 기억한 제${s.memory.shift()+1}장을 제외했어요.`,false);
  }
  persistWork(s);updateStudioDocs();updateStudioResult();
}

function showStudioPane(key){
  studio.root.dataset.pane=key;
  $$('[data-studio=pane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===key)));
  if(key==='ide') {
    studio.editor.layout();
    if(studio.active) {
      const sel=$('.st-file[data-selected=true]');
      if(sel)$('#st-files').scrollLeft=sel.offsetLeft;
    }
  }
  if(key==='raon'){resizeAIInput('raon');scrollConversation('raon',true);}
  if(key==='ide')resizeAIInput('cli');
}
function resizeStudioPanel(key,requested) {
  const root=studio.root,rect=$('.st-layout').getBoundingClientRect();
  const horizontal=key!=='bottom';
  const max=horizontal ? Math.min(rect.width*.29,rect.width-(key==='left'?$('.st-raon'):$('.st-problem')).clientWidth-435)
    : Math.max(110,$('.st-ide').clientHeight-245);
  const min=horizontal?(key==='left'?205:230):115;
  const value=Math.round(Math.max(min,Math.min(max,requested)));
  root.style.setProperty('--st-'+key,value+'px');
  const h=$('[data-size='+key+']');
  h.setAttribute('aria-valuemin',min);
  h.setAttribute('aria-valuemax',Math.max(max,min));
  h.setAttribute('aria-valuenow',value);
  if(!horizontal)collapseTerminal(false);
}
function initStudioResize(handle,signal){
  const key=handle.dataset.size;
  const startSize=()=>key==='bottom'?$('.st-bottom').offsetHeight:$(key==='left'?'.st-problem':'.st-raon').offsetWidth;
  handle.addEventListener('keydown',e=>{
    const by=key==='bottom'?{ArrowUp:22,ArrowDown:-22}:{ArrowLeft:-20,ArrowRight:20};
    if(!by[e.key])return;
    e.preventDefault();
    resizeStudioPanel(key,startSize()+by[e.key]*(key==='right'?-1:1));
  },{signal});
  handle.addEventListener('dblclick',()=>studio.root.style.removeProperty('--st-'+key),{signal});
  handle.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();
    const old=startSize();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    handle.onpointermove=move=>{
      const by=key==='bottom'?e.clientY-move.clientY:key==='left'?move.clientX-e.clientX:e.clientX-move.clientX;
      resizeStudioPanel(key,old+by);
    };
    handle.onlostpointercapture=()=>{
      handle.onpointermove=null;handle.classList.remove('dragging');
    };
  },{signal});
}
function expandStudio(){
  const on=studio.root.classList.toggle('st-expanded');
  const b=$('[data-studio=expand]');
  b.setAttribute('aria-pressed',String(on));
  b.title=on?'3열 화면으로 복귀':'IDE 확대';
  b.setAttribute('aria-label',b.title);
  b.innerHTML=icon(on?'Minimize2':'Maximize2',16);
  showStudioPane('ide');
}
function collapseTerminal(collapse=true){
  $('.st-ide').classList.toggle('st-collapsed',collapse);
  const b=$('[data-studio=collapse]');
  b.setAttribute('aria-expanded',String(!collapse));
  b.title=collapse?'터미널 펼치기':'터미널 접기';
  b.setAttribute('aria-label',b.title);
  b.innerHTML=icon(collapse?'ChevronUp':'ChevronDown',17);
  if(collapse)hidePalette();
}
function showConsole(key){
  studio.console=key;
  collapseTerminal(false);
  $$('[data-studio=console]').forEach(b=>b.setAttribute('aria-pressed',String(key===b.dataset.key)));
  $('#st-cli').hidden=key!=='cli';
  $('#st-result').hidden=key!=='result';
  $('[data-studio=clear][data-channel=cli]').hidden=key!=='cli';
  hidePalette();
  if(key==='cli')scrollConversation('cli',true);
}
function focusCLI(){
  showStudioPane('ide');showConsole('cli');
  $('#cli-input').focus();
}
function updateStudioResult() {
  const {p,s}=studio;
  const run=s.runs.at(-1);
  if(p.type!=='practice'){
    $('#st-context').innerHTML=p.type==='probe'?`${icon('ListChecks',14)}단서 ${s.opened.length} / ${p.clues.length}개`:'정답 일치';
    return;
  }
  const units=p.docs?s.memory:s.runs.slice(-2);
  const count=p.docs?units.length*2500:units.reduce((n,r)=>n+r.chars,0);
  $('#st-context').innerHTML=`${icon('Layers3',14)}<span>컨텍스트 ${fmt(count)} / 5,000자</span><span>기억 ${units.length} / 2</span>`;
  $('#st-result').innerHTML=`<div class="st-model-line">${icon('Cpu',15)}${esc(p.model)} · 모의 실행 <span>약 ${fmt(s.used)} 토큰 사용</span></div>${run?
    `<pre>${esc(run.output)}</pre><p class="${run.good?'st-good':''}">${icon(run.good?'CircleCheck':'Info',16)}${esc(run.feedback)}</p>`:
    `<p>prompt.md에 프롬프트를 작성한 뒤 실행을 누르세요.</p>`}`;
}
function studioRun(){
  const {p,s}=studio;
  if(p.type!=='practice')return focusCLI();
  if(!s.answer.trim()){
    selectStudioFile('answer',true);
    return toast('prompt.md에 프롬프트를 먼저 작성하세요.',false);
  }
  runPrompt(p,s);updateStudioResult();showConsole('result');
  $('#st-result').scrollTop=0;
}
function studioExample(force=false){
  const {p,s}=studio;
  if(!p.example)return;
  if(p.type==='probe'&&s.opened.length<Math.min(2,p.clues.length))return toast('라온 채팅에서 단서를 더 모아 보세요.',false);
  if(s.answer.trim()&&s.answer!==p.example&&!force)
    return openModal('예시 불러오기',`<p>답안 파일의 현재 내용이 예시로 바뀝니다. 편집기에서 Ctrl+Z로 되돌릴 수 있어요.</p><div class="actions"><button class="btn" data-action="close">취소</button><button class="btn primary" data-studio="replace">불러오기</button></div>`);
  closeModal();selectStudioFile('answer',true);studio.editor.insert(p.example,true);
}
function studioSettings(){
  const {size,wrap,style}=studio.settings;
  openModal('작업 환경 설정',`<form class="stack-form" id="st-settings-form">
    <label>편집기 글자 크기<select name="size">${[12,13,14,15,16,17,18,20,22,24].map(n=>`<option value="${n}" ${size===n?'selected':''}>${n}px</option>`).join('')}</select></label>
    <label>긴 줄 표시<select name="wrap"><option value="on" ${wrap?'selected':''}>자동 줄 바꿈</option><option value="off" ${wrap?'':'selected'}>가로 스크롤</option></select></label>
    <label>CLI 답변 길이<select name="style"><option value="brief" ${style==='brief'?'selected':''}>간결하게</option><option value="detailed" ${style==='detailed'?'selected':''}>예시와 함께 자세하게</option></select></label>
    <div class="st-shortcuts"><span>저장 <kbd>Ctrl + S</kbd></span><span>찾기 <kbd>Ctrl + F</kbd></span><span>터미널 <kbd>Ctrl + &#96;</kbd></span><span>명령어 <kbd>/</kbd></span></div>
    <div class="actions"><button type="button" class="btn" data-action="close">취소</button><button class="btn primary">적용</button></div>
  </form>`,'st-dialog');
}
function studioNewFile(){
  if(studio.s.files.length>=9)return toast('작업 파일은 메모를 포함해 9개까지 열 수 있어요.',false);
  openModal('새 작업 파일',`<form id="st-new-form" class="stack-form">
    <label>파일 이름<input name="filename" maxlength="50" required autofocus placeholder="예시) main.py" autocomplete="off"></label>
    <p>이 문제에만 저장되는 편집용 파일입니다. Python, JavaScript, TypeScript, JSON, Markdown 구문 강조를 지원합니다.</p>
    <div class="actions"><button type="button" class="btn" data-action="close">취소</button><button class="btn primary">파일 만들기</button></div>
  </form>`);
}
function studioForm(event){
  const form=event.target;
  if(!studio||!['st-settings-form','st-new-form'].includes(form.id))return;
  event.preventDefault();
  const data=new FormData(form);
  const {settings,root,s,editor}=studio;
  if(form.id==='st-settings-form'){
    Object.assign(settings,{size:Number(data.get('size')),wrap:data.get('wrap')==='on',style:data.get('style')});
    root.style.setProperty('--st-font',settings.size+'px');
    closeModal();editor.layout();persistWork(s);toast('설정을 적용했어요.');
  }else{
    const name=data.get('filename').trim();
    const invalid=!name||/[\\/:*?"<>|]/.test(name)||/^\.+$/.test(name);
    const duplicate=studioFiles().some(f=>f.name.toLowerCase()===name.toLowerCase());
    if(invalid||duplicate){
      form.elements.filename.setCustomValidity(invalid?'올바른 파일 이름을 입력하세요.':'같은 이름의 파일이 이미 있어요.');
      form.elements.filename.reportValidity();return;
    }
    // randomUUID is unavailable on the HTTP test server.
    const id='user-'+(crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'));
    s.files.push({id,name,text:''});
    previousTarget=null;closeModal();selectStudioFile(id,true);
  }
}
function deleteStudioFile(key,confirm){
  const {s,editor}=studio;
  const file=s.files.find(f=>f.id===key&&f.id.startsWith('user-'));
  if(!file)return;
  if(!confirm&&file.text)return openModal('작업 파일 삭제',`<p><b>${esc(file.name)}</b>의 내용이 모두 사라집니다. 삭제하시겠어요?</p><div class="actions"><button class="btn" data-action="close">취소</button><button class="btn danger" data-studio="delete-confirm" data-key="${esc(key)}">삭제</button></div>`);
  closeModal();
  s.files=s.files.filter(f=>f!==file);
  selectStudioFile(studio.active===key?'answer':studio.active);
  editor.forget(key);
}


function studioClick(event) {
  if(!studio)return;
  const el=event.target.closest('[data-studio]');
  if(!event.target.closest('#cli-composer'))hidePalette();
  if(!el)return;
  const {key,studio:action}=el.dataset;
  const {p,editor}=studio;
  switch(action) {
    case 'criteria':openModal('평가 기준',`<div class="st-criteria">${evaluation(p)}</div><div class="actions"><button class="btn primary" data-action="close">확인</button></div>`);break;
    case 'pane':showStudioPane(key);break;
    case 'file':selectStudioFile(key,true);break;
    case 'new':studioNewFile();break;
    case 'delete':case 'delete-confirm':deleteStudioFile(key,action==='delete-confirm');break;
    case 'find':editor.find();break;
    case 'settings':studioSettings();break;
    case 'example':case 'replace':studioExample(action==='replace');break;
    case 'expand':expandStudio();break;
    case 'memory':studioMemory();break;
    case 'sheet':studio.s.sheet=studio.sheet=Number(key);selectStudioFile('docs');break;
    case 'console':showConsole(key);if(key==='cli')$('#cli-input').focus();break;
    case 'collapse':collapseTerminal(!$('.st-ide').classList.contains('st-collapsed'));break;
    case 'run':studioRun();break;
    default:studioChatClick(el);
  }
}
function studioKeys(e){
  if(!studio||e.isComposing||modal.open||e.defaultPrevented)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveStudio();return;}
  if((e.ctrlKey||e.metaKey)&&e.code==='Backquote'){
    e.preventDefault();
    if(e.target.id==='cli-input')studio.editor.focus();
    else focusCLI();
    return;
  }
  if(e.key==='Escape'&&studio.root.classList.contains('st-expanded')&&$('#cli-palette').hidden&&!e.target.closest('.cm-search')){
    e.preventDefault();expandStudio();return;
  }
  if(e.target.id==='cli-input'||e.target.id==='raon-input')chatKeys(e,e.target.dataset.channel);
  else if(e.key==='/'&&!e.target.closest('textarea,input,select,[contenteditable],.cm-editor')&&!e.metaKey&&!e.ctrlKey){
    e.preventDefault();openPalette();
  }
}
