'use strict';

// Chat and CLI have independent drafts, requests and histories.
const aiLocal='http://127.0.0.1:5190';
const aiFromFile=location.protocol==='file:';
const aiErrors={
  offline:'라온 서버가 꺼져 있어요. project-c의 start.cmd를 실행하면 이 화면에서 자동으로 다시 연결됩니다.',
  file:'이 파일의 연결 정보를 찾지 못했어요. project-c의 start.cmd를 실행해 주세요.',
  unconfigured:'라온 API 키가 없습니다. 로컬 서버의 RAON_API_KEY 설정을 확인해 주세요.',
  credentials:'라온에서 API 키를 승인하지 않았어요. 서버 설정을 확인해 주세요.',
  timeout:'라온 응답 시간이 초과됐어요. 잠시 후 다시 시도하세요.',
  busy:'현재 요청이 많아요. 잠시 후 다시 보내 주세요.',
  network:'라온 API에 접속할 수 없어요. 인터넷 연결을 확인하고 다시 시도하세요.',
  messages:'질문 또는 문제 정보를 확인해 주세요.',
  version:'서버가 이전 버전입니다. project-c의 start.cmd로 새 서버를 실행해 주세요.',
  size:'내용이 너무 길어요. 질문이나 첨부 분량을 줄여 주세요.',
  upstream:'라온의 답변을 끝까지 받지 못했어요. 질문을 다시 보내 주세요.',
  cancelled:'응답 생성을 중지했어요. 입력한 질문을 복원했습니다.'
};
const aiInput=channel=>$('#'+channel+'-input');
const aiTurns=channel=>channel==='cli'?studio.s.terminal:studio.s.chats;
const studioBusy=()=>!!(studio?.pending.cli||studio?.pending.raon);
const raonMark=(size=28)=>`<span class="raon-mark" style="width:${size}px;height:${size}px">${icon('Sparkles',Math.round(size*.59))}</span>`;
function chatComposer(channel){
  const cli=channel==='cli';
  const label=cli?'CLI에 질문 또는 명령어 입력':'라온에게 질문';
  const hint=cli?'라온에게 질문하거나 /로 명령어 보기':'이 문제의 조건을 질문해 보세요';
  return `<div class="ai-compose" id="${channel}-composer">
    ${cli?'<div id="cli-palette" role="listbox" aria-label="CLI 명령어" hidden></div>':''}
    <div class="ai-attached" id="${channel}-attached" hidden></div>
    <div class="ai-input-row">
      ${cli?`<span class="cli-chevron">${icon('ChevronRight',19)}</span>`:''}
      <textarea id="${channel}-input" data-channel="${channel}" rows="1" maxlength="2000" spellcheck="false" autocomplete="off" placeholder="${hint}" aria-label="${label}" ${cli?'aria-controls="cli-palette" aria-autocomplete="list"':''}></textarea>
      <div class="ai-input-tools">
        ${cli?'<button class="st-slash" data-studio="slash" aria-label="명령어 열기" title="명령어 열기">/</button>':''}
        ${cli?toolButton('attach','현재 파일 또는 선택 영역 첨부','Paperclip','data-channel="cli" aria-pressed="false"',17):''}
        ${!cli?'<span class="ai-hint">Shift + Enter 줄바꿈</span>':''}
        <button class="ai-send" data-studio="send" data-channel="${channel}" aria-label="${cli?'CLI':'라온 채팅'} 전송" title="전송 (Enter)">${icon(cli?'CornerDownLeft':'ArrowUp',18)}</button>
      </div>
    </div>
  </div>`;
}
function terminalShell(){
  return `<div id="st-cli">
    <div id="cli-log" class="ai-history" role="log" aria-label="CLI 기록"></div>
    ${chatComposer('cli')}
  </div>`;
}
function chatShell(p) {
  return `<aside class="st-raon" aria-label="라온 채팅">
    <div class="st-heading">${icon('MessagesSquare',19)}<h2>라온 채팅</h2>
      <div class="st-chat-tools">${toolButton('privacy','라온 연결 정보','Info','',17)}${toolButton('clear','라온 대화 지우기','Trash2','data-channel="raon"',16)}</div>
    </div>
    <div class="raon-status-row">
      <button id="raon-status" data-studio="reconnect" title="서버 상태 새로고침"><i></i><span>확인 중</span></button>
      ${p.type==='probe'?'<button id="raon-clues" data-studio="clues" title="확인한 단서 모아보기"></button>':`<span>${p.id}번 문제 전용</span>`}
    </div>
    <div id="raon-warning" hidden></div>
    <div id="raon-log" class="ai-history" role="log" aria-label="라온 대화 기록"></div>
    <div id="raon-suggestions"></div>
    <div class="st-chat-bottom">${chatComposer('raon')}
      <button class="raon-disclosure" data-studio="privacy">${icon('Info',13)}현재 문제에 관한 정보만 안내합니다.</button>
    </div>
  </aside>`;
}
function mountStudioChat(workspace,signal){
  const {s,p}=workspace;
  // Preserve previously unlocked evidence. New turns unlock only the specific
  // fact requested, even if a source contains several details.
  s.evidence??=Object.fromEntries(s.opened.map(i=>[i,[p.clues[i][1]]]));
  for(const channel of ['raon','cli']){
    const box=aiInput(channel);
    box.value=workspace.s.draftsAI[channel]||'';
    box.addEventListener('input',()=>{
      workspace.s.draftsAI[channel]=box.value;
      save();resizeAIInput(channel);
      if(channel==='cli')updatePalette();
    },{signal});
    box.addEventListener('focus',()=>{
      resizeAIInput(channel);
      if(channel==='cli')updatePalette();
    },{signal});
    resizeAIInput(channel);drawConversation(channel);
  }
  $('#cli-palette').addEventListener('pointerdown',e=>e.preventDefault(),{signal});
  $('#cli-palette').addEventListener('pointermove',e=>{
    const item=e.target.closest('[role=option]');
    if(item)highlightCommand(Number(item.dataset.index),false);
  },{signal});
  window.addEventListener('focus',()=>{
    if(['offline','file','unconfigured'].includes(workspace.status))checkRAON(workspace,true);
  },{signal});
  signal.addEventListener('abort',()=>clearTimeout(workspace.reconnectTimer),{once:true});
  checkRAON(workspace);
}
function resizeAIInput(channel) {
  const box=aiInput(channel);
  box.style.height='auto';
  if(box.clientWidth)box.style.height=Math.min(channel==='cli'?90:138,Math.max(22,box.scrollHeight))+'px';
  const button=$('.ai-send[data-channel='+channel+']');
  button.disabled=!studio.pending[channel]&&!box.value.trim();
}
let localAccess=null;
function pairedFileId(){
  const embedded=$('meta[name=aib-file]')?.content;
  if(embedded)return Promise.resolve(embedded);
  if(localAccess)return localAccess;
  localAccess=new Promise(resolve=>{
    const script=document.createElement('script');
    script.src=new URL('.local/file-access.js',location.href).href;
    const finish=()=>{
      const id=script.dataset.id||'';
      if(!id)localAccess=null;
      script.remove();
      resolve(id);
    };
    script.onload=script.onerror=finish;
    document.head.append(script);
  });
  return localAccess;
}
async function aiRequest(path,signal,data){
  const headers={};
  if(aiFromFile)headers['X-AIB-File']=await pairedFileId();
  if(data)headers['Content-Type']='application/json';
  return fetch((aiFromFile?aiLocal:'')+'/api/ai/'+path,{
    headers,signal,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
    credentials:'omit',cache:'no-store',redirect:'error'
  });
}
function aiStatus(status){
  const workspace=studio;
  clearTimeout(workspace.reconnectTimer);
  if(status==='file')localAccess=null;
  if(['offline','file','unconfigured'].includes(status)){
    workspace.reconnectTimer=setTimeout(()=>{
      if(studio===workspace)checkRAON(workspace,true);
    },5000);
  }
  studio.status=status;
  const labels={ready:'요청 가능',connected:'연결됨',checking:'확인 중',cancelled:'요청 가능'};
  const btn=$('#raon-status');
  btn.dataset.status=status;
  btn.innerHTML=`<i></i>${labels[status]||'연결 확인 필요'}${labels[status]?'':icon('RefreshCcw',12)}`;
  const warning=$('#raon-warning');
  warning.hidden=!!labels[status];
  warning.innerHTML=warning.hidden?'':`${esc(aiErrors[status]||aiErrors.offline)}
    <div><button data-studio="reconnect">다시 연결</button>${aiFromFile?`<a href="${aiLocal}/#/solve/${studio.p.id}" target="_blank" rel="noopener">로컬 사이트 열기</a>`:''}</div>`;
}
async function checkRAON(workspace,silent=false) {
  const seq=++workspace.sequence;
  if(!silent)aiStatus('checking');
  let status='offline';
  try{
    const signal=AbortSignal.any([workspace.lifetime.signal,AbortSignal.timeout(4000)]);
    const res=await aiRequest('status',signal);
    const info=await res.json();
    if(res.ok&&info.app==='ai-baekjoon')status=info.model?'ready':'unconfigured';
    else if(info.error==='file')status='file';
  }catch{}
  if(studio===workspace&&workspace.sequence===seq)aiStatus(status);
}
function introMessage(channel){
  const {p}=studio;
  if(channel==='cli')return `<div class="cli-intro"><div>${icon('Terminal',16)}<b>라온 CLI</b><span>raon-1-mini</span></div>
    <p>질문을 입력하세요. <button data-studio="slash">/</button> 명령어 목록 <button data-studio="settings">/settings</button> 환경 설정</p></div>`;
  const text=p.type==='probe'?`${esc(p.contact)}에 확인하고 싶은 내용을 물어보세요. 질문에 해당하는 사실만 알려드려요.`:
    '이 문제에서 궁금한 조건이나 용어를 물어보세요. 정답과 풀이, 답이 맞는지는 알려드리지 않아요.';
  return `<div class="raon-intro"><div>${raonMark(30)}<b>라온</b></div><p>${text}</p></div>`;
}
function aiSuggestions(){
  const {p,s}=studio;
  if(p.type==='probe')return p.clues.filter((_,i)=>!s.opened.includes(i)).map(c=>c[0]).slice(0,2);
  if(s.chats.length)return [];
  const prompts={
    1002:['기호도 바뀌나요?','어떤 키 배열을 쓰나요?'],
    1004:['쿠폰은 몇 번 적용하나요?','금액에 쉼표를 넣나요?'],
    1006:['몇 장까지 기억할 수 있나요?','한 장은 몇 자인가요?'],
    1008:['회의는 몇 분인가요?','일정의 시작과 끝이 겹쳐도 되나요?'],
    1009:['분류 단위는 무엇인가요?','감정 분류가 뭔가요?'],
    1011:['공통 설정은 몇 번 쓰나요?','토큰이 뭔가요?'],
    1013:['수량의 자료형은 뭔가요?','필수 키는 무엇인가요?'],
    1015:['ISO 형식이 뭔가요?','날짜는 어떤 기준으로 비교하나요?'],
    1017:['어떤 정보를 가려야 하나요?','몇 줄로 요약하나요?'],
    1019:['중복의 기준은 뭔가요?','어떤 형식으로 제출하나요?'],
    1020:['시간 단위는 무엇인가요?','구분자는 뭘 쓰나요?']
  };
  return prompts[p.id]||(p.type==='top'?['답안 형식은 무엇인가요?']:['최대 몇 자까지 입력할 수 있나요?']);
}
function updateSuggestions(){
  const {s,p}=studio;
  const clues=$('#raon-clues');
  if(clues)clues.innerHTML=`단서 ${s.opened.length} / ${p.clues.length}개 ${icon('ChevronRight',13)}`;
  $('#raon-suggestions').innerHTML=(studio.pending.raon?[]:aiSuggestions()).map((label,i)=>`<button data-studio="suggest" data-index="${i}">${esc(label)}${icon('ArrowUpRight',14)}</button>`).join('');
}
function scrollConversation(channel,force=false){
  const log=$('#'+channel+'-log');
  if(force||log.scrollHeight-log.scrollTop-log.clientHeight<85)log.scrollTop=log.scrollHeight;
}
// Always escape user and model content before applying the limited formatting.
function formatReply(text){
  return text.split(/```/g).map((piece,i)=>{
    if(i%2){
      const cleaned=piece.replace(/^[\w.+#-]*[ \t]*\r?\n/,'').replace(/\n$/,'');
      return `<div class="ai-snippet"><div>${toolButton('copy-code','코드 복사','Copy','',13)}${toolButton('insert-code','코드 삽입','FileInput','',14)}</div><pre>${esc(cleaned)}</pre></div>`;
    }
    return esc(piece).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/^#{1,5} +(.+)$/gm,'<strong>$1</strong>');
  }).join('');
}
function drawTurn(channel,turn,i){
  const cli=channel==='cli';
  const clue=channel==='raon'&&studio.p.clues?.[turn.clue];
  return `<article class="ai-turn" data-channel="${channel}" data-index="${i}">
    <div class="ai-user">${cli?icon('ChevronRight',16):''}<div>${turn.fileName?`<small>${icon('Paperclip',12)}${esc(turn.fileName)}</small>`:''}${esc(turn.text)}</div></div>
    <div class="ai-assistant">
      <div class="ai-by">${cli?icon('Sparkles',14):raonMark(25)}라온</div>
      ${clue?`<div class="ai-source"><b>${icon('FileCheck2',15)}${esc(studio.p.contact)} · 단서 ${turn.clue+1}</b><div class="ai-reply">${esc(turn.reply)}</div></div>`:
        `<div class="ai-reply">${i<0?'<span class="ai-writing">답변을 작성하고 있어요…</span>':cli?formatReply(turn.reply):esc(turn.reply)}</div>`}
      ${turn.truncated?'<small>응답 길이 한도에 도달했어요. 이어서 설명해 달라고 요청하세요.</small>':''}
      ${i<0||turn.kind==='notice'?'':`<div class="ai-turn-actions">${toolButton('copy','답변 복사','Copy','',14)}${cli?`<button data-studio="insert">${icon('FileInput',14)}편집기에 삽입</button>`:''}</div>`}
    </div></article>`;
}
function drawConversation(channel,justFinished=false){
  const {pending,errors}=studio;
  const turns=aiTurns(channel),req=pending[channel],err=errors[channel];
  const log=$('#'+channel+'-log');
  const oldTop=log.scrollTop;
  const reviewing=justFinished && log.scrollHeight-log.scrollTop-log.clientHeight>85;
  log.innerHTML=(!turns.length&&!req?introMessage(channel):'')+
    turns.map((t,i)=>drawTurn(channel,t,i)).join('')+(req?drawTurn(channel,req,-1):'')+
    (err?`<div class="ai-error" role="status">${esc(aiErrors[err]||aiErrors.upstream)}${err==='cancelled'?'':` <button data-studio="send" data-channel="${channel}">다시 시도</button>`}</div>`:'');
  const btn=$('.ai-send[data-channel='+channel+']');
  btn.title=req?'응답 중지':'전송 (Enter)';
  btn.setAttribute('aria-label',(channel==='cli'?'CLI':'라온 채팅')+(req?' 응답 중지':' 전송'));
  btn.innerHTML=icon(req?'Square':channel==='cli'?'CornerDownLeft':'ArrowUp',req?15:18);
  btn.classList.toggle('st-stop',!!req);
  aiInput(channel).readOnly=!!req;
  $('[data-studio=clear][data-channel='+channel+']').disabled=!!req||(!turns.length&&!err);
  if(channel==='cli')$('[data-studio=attach][data-channel=cli]').disabled=!!req;
  if(channel==='raon')updateSuggestions();
  resizeAIInput(channel);
  const last=log.lastElementChild;
  if(reviewing)log.scrollTop=oldTop;
  else if(justFinished&&last?.classList.contains('ai-turn')&&last.offsetHeight>log.clientHeight){
    log.scrollTop+=last.getBoundingClientRect().top-log.getBoundingClientRect().top-12;
  }else scrollConversation(channel,true);
}

function attachFile(channel,remove=false){
  if(channel!=='cli'||studio.pending[channel])return;
  const file=currentStudioFile();
  if(!remove&&!studio.attach[channel]){
    const selection=studio.editor.selection();
    const text=selection||studio.editor.value();
    if(!text.trim())return toast('현재 파일이 비어 있어요. 먼저 내용을 작성하세요.',false);
    if(text.length>5800)return toast('첨부할 부분을 5,800자 이내로 선택하세요.',false);
    studio.attach[channel]={text,name:file.name+(selection?' (선택 영역)':'')};
  }else delete studio.attach[channel];
  displayAttached(channel);
}
function displayAttached(channel){
  if(channel!=='cli')return;
  const attach=studio.attach[channel],chip=$('#'+channel+'-attached');
  chip.hidden=!attach||!!studio.pending[channel];
  chip.innerHTML=attach?`<button data-studio="attach" data-channel="${channel}" title="첨부 해제">${icon('Paperclip',12)}<span>${esc(attach.name)} · ${fmt(attach.text.length)}자</span>${icon('X',13)}</button>`:'';
  $('[data-studio=attach][data-channel='+channel+']').setAttribute('aria-pressed',String(!!attach));
}
function requestData(channel,question){
  const {p,s,settings,attach}=studio;
  if(channel==='raon'){
    const previous=s.chats.filter(t=>Number.isInteger(t.topic)).slice(-2).map(t=>t.topic);
    const data={channel,question,problemId:p.id,previous};
    if(me.authored.some(item=>item.id===p.id)){
      data.custom={type:p.type,title:p.title,topics:p.clues?.map(([label])=>label)};
      if(p.type==='top'&&p.format&&!p.format.includes(p.answer))data.custom.format=p.format;
    }
    return data;
  }
  const attachment=attach.cli;
  const context=[p.title,p.question,...(p.conditions||[]),p.goal,p.input&&'입력 자료\n'+p.input,p.target&&'목표 출력\n'+p.target,p.format,
    p.type==='probe'?'미확인 정보는 사실로 단정하지 마세요.':''
  ].filter(Boolean).join('\n').slice(0,12000);
  const history=s.terminal.slice(-5).map(t=>({text:t.text.slice(0,2000),reply:t.reply.slice(0,6000)}));
  return {channel,style:settings.style,question,context,history,
    currentFile:attachment?attachment.name+'\n'+attachment.text:''};
}
// A question about the problem only accepts an approved, non-streamed reply.
// An older server streaming unrestricted text must never be used as a fallback.
async function readProblemReply(res,p){
  if(!res.headers.get('content-type')?.includes('application/json'))throw raonFailure('version');
  const info=await res.json();
  if(!res.ok)throw raonFailure(info.error||'upstream');
  if(info.problemId!==p.id||!['notice','fact','author'].includes(info.kind))throw raonFailure('version');
  const clue=Number.isInteger(info.clue)&&p.clues?.[info.clue]?info.clue:-1;
  const reply=info.kind==='author'&&clue>=0?p.clues[clue][1]:info.reply;
  if(typeof reply!=='string'||!reply.trim())throw raonFailure('upstream');
  return {reply,kind:info.kind,topic:info.topic,clue,usedModel:info.usedModel};
}
function raonFailure(code){return Object.assign(new Error('RAON request failed'),{raonCode:code});}
async function streamRAON(res,onDelta){
  if(!res.ok){
    const data=await res.json().catch(()=>({}));
    throw raonFailure(data.error||'upstream');
  }
  if(!res.body||!res.headers.get('content-type')?.includes('ndjson'))throw raonFailure('offline');
  let buffer='',reply='',done=false,truncated=false;
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  try{
    while(true){
      const part=await reader.read();
      if(part.done)break;
      buffer+=part.value;
      const lines=buffer.split('\n');buffer=lines.pop();
      for(const line of lines){
        if(!line.trim())continue;
        const msg=JSON.parse(line);
        if(msg.error)throw raonFailure(msg.error);
        if(msg.text){reply+=msg.text;onDelta(reply);}
        if(msg.done){done=true;truncated=!!msg.truncated;}
      }
    }
  }finally{reader.releaseLock();}
  if(!done||!reply.trim())throw raonFailure('upstream');
  return {reply:reply.trim(),truncated};
}
async function sendAI(channel,suggestion){
  const workspace=studio,{s,p,pending,errors}=workspace;
  if(pending[channel])return;
  const box=aiInput(channel);
  const question=(suggestion??box.value).trim();
  const oldDraft=suggestion?box.value:'';
  if(!question)return box.focus();
  if(channel==='cli'&&question.startsWith('/'))return runTypedCommand(question);
  const controller=new AbortController();
  const request={text:question,fileName:workspace.attach[channel]?.name,controller};
  const data=requestData(channel,question);
  pending[channel]=request;
  errors[channel]='';box.value='';
  s.draftsAI[channel]=oldDraft||question;save();
  hidePalette();displayAttached(channel);drawConversation(channel);
  const output=$('#'+channel+'-log .ai-turn:last-child .ai-reply');
  const timer=setTimeout(()=>controller.abort('timeout'),62000);
  let responded=false;
  try {
    const res=await aiRequest('chat',controller.signal,data);
    responded=true;
    const answer=channel==='raon'?await readProblemReply(res,p):await streamRAON(res,part=>{
      if(studio!==workspace||controller.signal.aborted)return;
      const log=$('#'+channel+'-log');
      const nearEnd=log.scrollHeight-log.scrollTop-log.clientHeight<85;
      output.textContent=part;
      if(nearEnd)log.scrollTop=log.scrollHeight;
    });
    if(studio!==workspace||controller.signal.aborted)return;
    aiTurns(channel).push({text:question,...answer,fileName:request.fileName});
    if(answer.clue>=0){
      const {clue,reply}=answer;
      if(!s.opened.includes(clue))s.opened.push(clue);
      const known=s.evidence[clue]??=[];
      if(!known.includes(reply))known.push(reply);
    }
    box.value=s.draftsAI[channel]=oldDraft;
    delete workspace.attach[channel];
    if(answer.usedModel!==false){workspace.sequence++;aiStatus('connected');}
    updateStudioResult();
  } catch(err){
    if(studio!==workspace)return;
    const reason=controller.signal.reason;
    const code=controller.signal.aborted?(reason==='timeout'?'timeout':'cancelled'):
      err.raonCode||(responded?'upstream':'offline');
    errors[channel]=Object.hasOwn(aiErrors,code)?code:'upstream';
    if(['offline','file','unconfigured','credentials','network','version'].includes(code)){
      workspace.sequence++;aiStatus(code);
    }
    box.value=oldDraft||question;
  } finally {
    clearTimeout(timer);
    if(studio===workspace){
      delete pending[channel];
      persistWork(s);displayAttached(channel);drawConversation(channel,true);updateStudioSaved();
    }
  }
}
function clearAIDialog(channel,confirmed=false){
  if(studio.pending[channel])return;
  if(!confirmed&&aiTurns(channel).length)
    return openModal(channel==='cli'?'CLI 대화 지우기':'라온 대화 지우기',`<p>이 문제에서 해당 대화 기록을 모두 지웁니다. 작성한 파일과 이미 수집한 단서는 유지됩니다.</p>
      <div class="actions"><button class="btn" data-action="close">취소</button><button class="btn danger" data-studio="clear-confirm" data-channel="${channel}">지우기</button></div>`);
  closeModal();
  aiTurns(channel).length=0;
  delete studio.errors[channel];
  persistWork(studio.s);
  drawConversation(channel);
}
function showCollectedClues(){
  const {p,s}=studio;
  openModal('확인한 단서',`<div class="guide"><p>${esc(p.contact)} · ${s.opened.length} / ${p.clues.length}개</p>
    ${s.opened.length?s.opened.map(i=>`<h3>단서 ${i+1}</h3>${s.evidence[i].map(f=>`<p class="multiline">${esc(f)}</p>`).join('')}`).join(''):'<p>라온 채팅에서 담당자에게 질문하면 확인한 단서가 여기에 모입니다.</p>'}</div>
    <div class="actions"><button class="btn primary" data-action="close">확인</button></div>`);
}
function chatPrivacy(){
  openModal('라온 연결 정보',`<div class="guide">
    <h3>실제 라온 API · raon-1-mini</h3>
    <p>채팅과 CLI는 이 PC의 로컬 서버를 통해 라온에 연결됩니다. 두 창은 대화 기록을 공유하지 않습니다.</p>
    <h3>전송하는 내용</h3>
    <p>오른쪽 채팅에서는 라온이 현재 문제의 정보 항목 중 질문에 맞는 항목을 고릅니다. 현재 질문과 문제명, 항목 제목과 최근 주제만 전달합니다. 정답이나 풀이를 요청하면 안내하지 않습니다.</p>
    <p>하단 CLI는 질문과 문제 설명, 공개된 입출력 자료, CLI 대화 최대 5회를 전송합니다. 편집기 내용은 클립 버튼이나 /file로 첨부할 때만 전송합니다. 민감한 내용은 보내지 마세요.</p>
    <h3>기록과 채점</h3><p>대화와 작업 파일은 이 브라우저에 저장됩니다. 실습의 실행 버튼과 채점은 시연용이며 라온 요청과 구분됩니다.</p>
  </div><div class="actions"><button class="btn primary" data-action="close">확인</button></div>`);
}


const cliActions=[
  ['settings','설정','글자 크기, 줄 바꿈, CLI 답변 길이','Settings',studioSettings],
  ['file','첨부','현재 파일이나 선택한 부분 첨부 · 해제','Paperclip',()=>attachFile('cli')],
  ['new','새파일','새 작업 파일 만들기','FilePlus2',studioNewFile],
  ['wrap','줄바꿈','편집기 자동 줄 바꿈 전환','WrapText',()=>{
    studio.settings.wrap=!studio.settings.wrap;studio.editor.layout();save();
    toast(studio.settings.wrap?'자동 줄 바꿈을 켰어요.':'자동 줄 바꿈을 껐어요.');
  }],
  ['run','실행','프롬프트 모의 실행','Play',studioRun],
  ['save','저장','현재 풀이와 모든 파일 저장','Save',saveStudio],
  ['clear','지우기','CLI 대화 지우기','Trash2',()=>clearAIDialog('cli')],
  ['help','도움말','단축키와 명령어 안내','CircleHelp',()=>showCLIHelp()]
];
function possibleCommands(){
  return cliActions.filter(([name])=>name!=='run'||studio.p.type==='practice');
}
function showCLIHelp() {
  openModal('라온 CLI 사용법',`<div class="guide"><p>질문을 입력하고 Enter를 누르세요. Shift+Enter로 줄을 바꾸고, ↑로 직전 질문을 다시 불러올 수 있어요. 명령어는 한글로도 사용할 수 있습니다.</p>
    <dl class="st-command-help">${possibleCommands().map(([name,label,info])=>`<div><dt>/${name} · /${label}</dt><dd>${info}</dd></div>`).join('')}</dl>
    <p>터미널은 라온과 대화하는 전용 CLI입니다. 운영체제 명령이나 작성한 코드를 실행하지 않습니다.</p></div><div class="actions"><button class="btn primary" data-action="close">확인</button></div>`);
}
function hidePalette(){
  $('#cli-palette').hidden=true;
  $('#cli-input').removeAttribute('aria-activedescendant');
  studio.palette=[];
}
function openPalette(){
  focusCLI();
  if(studio.pending.cli)return;
  const box=$('#cli-input');
  if(!box.value.startsWith('/')){
    studio.beforeCommand=box.value;
    box.value='/';
  }
  updatePalette();
  resizeAIInput('cli');
}
function updatePalette(){
  const v=$('#cli-input').value;
  if(!v.startsWith('/')||v.includes('\n'))return hidePalette();
  const prefix=v.slice(1).trim().toLowerCase();
  studio.palette=possibleCommands().filter(([name,label])=>name.startsWith(prefix)||label.startsWith(prefix));
  const palette=$('#cli-palette');
  palette.innerHTML=studio.palette.length?studio.palette.map(([name,label,info,glyph],i)=>`<button id="cli-option-${i}" type="button" role="option" tabindex="-1" data-studio="command" data-index="${i}">
    ${icon(glyph,16)}<b>/${name}</b><span>${info}</span>${icon('CornerDownLeft',14)}</button>`).join(''):'<p>일치하는 명령어가 없어요. /help로 목록을 확인하세요.</p>';
  palette.hidden=false;
  highlightCommand(0);
}
function highlightCommand(index,scroll=true){
  const palette=$('#cli-palette');
  const options=$$('[role=option]',palette);
  if(!options.length)return;
  studio.highlight=(index+options.length)%options.length;
  const choice=options[studio.highlight];
  $('#cli-input').setAttribute('aria-activedescendant',choice.id);
  options.forEach(b=>b.setAttribute('aria-selected',String(choice===b)));
  if(scroll)choice.scrollIntoView({block:'nearest'});
}
function restoreCLIText(){
  const box=$('#cli-input');
  hidePalette();
  box.value=studio.beforeCommand||'';
  studio.s.draftsAI.cli=box.value;
  studio.beforeCommand='';save();
  resizeAIInput('cli');
}
function runTypedCommand(text){
  const name=text.slice(1).toLowerCase();
  const command=possibleCommands().find(([n,label])=>n===name||label===name) || studio.palette[studio.highlight];
  if(!command)return toast('알 수 없는 명령어입니다. /help로 명령어를 확인하세요.',false);
  restoreCLIText();
  command[4]();
}
function chatKeys(event,channel){
  const box=aiInput(channel);
  const {key}=event;
  if(event.keyCode===229)return;
  if(studio.pending[channel]){
    if(key==='Escape')studio.pending[channel].controller.abort('cancelled');
    return;
  }
  if(channel==='cli'){
    if(!$('#cli-palette').hidden){
      if(key==='Escape'){event.preventDefault();restoreCLIText();return;}
      if(key==='ArrowDown'||key==='ArrowUp'){
        event.preventDefault();highlightCommand(studio.highlight+(key==='ArrowDown'?1:-1));return;
      }
      if(key==='Tab'&&studio.palette.length){
        event.preventDefault();
        box.value='/'+studio.palette[studio.highlight][0];
        updatePalette();return;
      }
    }else if(key==='ArrowUp'&&!box.value&&aiTurns('cli').length){
      event.preventDefault();box.value=aiTurns('cli').at(-1).text;resizeAIInput('cli');return;
    }
  }
  if(key==='Enter'&&!event.shiftKey){
    event.preventDefault();sendAI(channel);
  }
}
async function useReply(el,action){
  const turn=el.closest('.ai-turn');
  const item=aiTurns(turn.dataset.channel)[Number(turn.dataset.index)];
  const text=action.endsWith('-code')?$('pre',el.closest('.ai-snippet')).textContent:item.reply;
  if(action.startsWith('copy')){
    try {await navigator.clipboard.writeText(text);toast('복사했어요.');}
    catch {toast('복사 권한이 없어요. 내용을 선택해 복사해 주세요.',false);}
    return;
  }
  if(currentStudioFile().readonly)return toast('읽기 전용 파일입니다. 답안 또는 메모 탭을 열어 주세요.',false);
  showStudioPane('ide');
  if(studio.editor.insert(text))toast(`${currentStudioFile().name}에 삽입했어요.`);
}
function studioChatClick(el){
  const {studio:action,channel,index}=el.dataset;
  switch(action){
    case 'send':
      if(studio.pending[channel])studio.pending[channel].controller.abort('cancelled');
      else sendAI(channel);
      break;
    case 'attach':attachFile(channel);aiInput(channel).focus();break;
    case 'privacy':chatPrivacy();break;
    case 'clues':showCollectedClues();break;
    case 'suggest':sendAI('raon',aiSuggestions()[Number(index)]);break;
    case 'clear':case 'clear-confirm':clearAIDialog(channel,action==='clear-confirm');break;
    case 'slash':openPalette();break;
    case 'command':{
      const command=studio.palette[Number(index)];
      if(command)runTypedCommand('/'+command[0]);
      break;
    }
    case 'copy':case 'insert':case 'copy-code':case 'insert-code':useReply(el,action);break;
    case 'reconnect':checkRAON(studio);break;
  }
}
