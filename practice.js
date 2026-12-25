'use strict';

let tab = 'question', started = 0, pendingSubmission = false;
const passMark = p => ['practice','probe'].includes(p.type) ? 70 : 100;
const channelName = p => p.type==='coding'?`코테 · ${p.algorithm}`:
  [topic(p),subtopic(p)].filter(Boolean).join(' · ');
const seconds = s => s.elapsed+(started?Math.max(0,Math.floor((Date.now()-started)/1000)):0);
const clockText = n => [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
const answerReady = s => s.choice!=null || !!s.answer.trim();
function stopClock() {
  if(!started) return;
  const s=me.sessions[routeId];
  if(s) { s.elapsed=seconds(s); save(); }
  started=0;
}
setInterval(()=>{
  const el=$('#timer'),s=me.sessions[routeId];
  if(el&&s&&started) el.textContent=clockText(seconds(s));
},1000);
function rubricList(p) {
  return `<ul class="rubric">${p.rubric.map(([item,n])=>`<li><span>${esc(item)}</span><b>${n}점</b></li>`).join('')}</ul>`;
}
function openProblem(id) {
  const p=getProblem(id);
  if(!p) return;
  const ongoing=!!me.sessions[p.id], enough=balance()>=p.fee;
  const cta=ongoing?'이어서 풀기':!enough?'토큰 얻는 법':getState(p.id)==='todo'?'응시 시작':'다시 응시';
  openModal('응시 안내',`<div class="problem-intro">
      <div class="meta-line">${level(p.lv)}<i></i>${channelName(p)}<i></i>${p.id}번</div>
      <h3>${esc(p.title)}</h3>
      <p>${p.type==='coding'?'언어를 선택하고 solution 함수를 완성하세요. 코드 실행과 채점은 시연용입니다.':(programmerModes[p.type]||TYPES[p.type]).info}</p>
      <div class="intro-facts">
        <div>${icon('Clock3',17)}예상 시간<b>${p.time}분</b></div>
        ${p.type==='coding'?`<div>${icon('CodeXml',17)}지원 언어<b>Python 3, JavaScript</b></div>`:`<div>${icon('Cpu',17)}${p.type==='practice'?'실습 모델 (모의)':'AI 도우미'}<b>${p.type==='practice'?esc(p.model):isStudioProblem(p)?'라온':'사용 안 함'}</b></div>`}
        <div>${icon('Target',17)}통과 기준<b>${passMark(p)}점 이상</b></div>
      </div>
      <details><summary>평가 기준 ${icon('ChevronDown',16)}</summary>${rubricList(p)}</details>
      <div class="intro-cost"><div>${coin(21)}<b>${ongoing?'추가 비용 없음':fmt(p.fee)+' 토큰'}</b></div><span>보유 ${fmt(balance())} 토큰</span></div>
      <small>${ongoing?'작성하던 답안과 진행 상황을 불러옵니다.':enough?'응시를 시작하면 토큰이 차감됩니다. 이어 풀 때는 무료입니다.':'보유 토큰이 부족합니다. 문제를 출제하면 100토큰을 받을 수 있어요.'}</small>
    </div>
    <div class="actions"><button class="btn" data-action="close">취소</button>
      <button class="btn primary" data-action="start" data-id="${p.id}">${cta} ${icon('ArrowRight',17)}</button></div>`);
}
function startProblem(id) {
  const p=getProblem(id);
  if(!p) return;
  if(!me.sessions[id]) {
    if(balance()<p.fee) return go('wallet');
    me.sessions[id]={answer:'',chats:[],memory:[],runs:[],opened:[],elapsed:0,fee:p.fee,used:0};
    if(p.type==='coding') Object.assign(me.sessions[id],{language:'py',answer:languages.py.stub,drafts:{}});
    transact(`${p.id}번 문제 응시`,-p.fee);
    save();
  }
  tab='question';
  go('solve/'+id);
}
function topToolbar(p,s) {
  return `<div class="workbar">
    <a href="#/${bankOf(p)}" aria-label="문제 목록" class="back iconbtn">${icon('ArrowLeft',21)}</a>
    <div class="work-name"><div class="meta-line">${level(p.lv)}<i></i>${p.id}번<i></i>${channelName(p)}</div>
      <h1>${esc(p.title)}${bookmark(p)}</h1></div>
    <div class="work-actions">
      <span class="time" title="풀이 시간">${icon('Timer',18)}<span id="timer">${clockText(seconds(s))}</span></span>
      <button class="btn" data-action="save">저장 후 나가기</button>
      <button class="btn primary" data-action="submit">제출 및 채점 ${icon('ArrowRight',16)}</button>
    </div>
  </div>`;
}
function tabStrip(items,selected,action) {
  return `<div class="tabs">${items.map(([key,text])=>`<button data-action="${action}" data-key="${key}" aria-pressed="${key===selected}">${text}</button>`).join('')}</div>`;
}
function statementTabs(p,s) {
  const items=[['question','문제 설명'],['rubric','평가 기준']];
  return tabStrip(items,tab,'statement')+`<div class="statement-content">${tab==='rubric'?evaluation(p):question(p)}</div>`;
}
function evaluation(p) {
  const open=passMark(p)<100;
  return `<div class="part"><h2>평가 기준 <span class="secondary">100점 만점</span></h2>
    ${rubricList(p)}
    <p class="note">${open?`${passMark(p)}점 이상이면 통과합니다. Qwen 평가와 풀이 행동 분석을 가정한 모의 채점입니다.`:p.type==='coding'?'모든 테스트를 통과하면 해결됩니다. 실제 코드를 실행하지 않는 모의 채점입니다.':'정답과 일치하는 경우에만 통과합니다.'}</p>
    <p class="helper">처음 해결하면 레이팅이 ${p.lv*5}점 오르고 10토큰을 받습니다.</p></div>`;
}
function question(p) {
  if(p.type==='coding') return codeQuestion(p);
  return `<div class="part"><h2>문제 설명</h2>
    <p class="multiline">${esc(p.question)}</p>
    <div class="byline">${icon('UserRound',15)}출제자 ${esc(p.author)}<i></i>예상 ${p.time}분</div></div>`;
}
function answerArea(p,s) {
  if(p.type==='coding') return codeEditor(p,s);
  if(p.type==='concept') return `<section class="answer-block"><h2>정답 선택</h2>
    <p class="helper">알맞은 답을 하나 선택하세요.</p>
    <fieldset class="choices"><legend class="sr-only">선택지</legend>
    ${p.options.map((text,i)=>`<label><input type="radio" name="choice" value="${i}" ${s.choice===i?'checked':''}><span>${esc(text)}</span></label>`).join('')}
    </fieldset></section>`;
}

function persistWork(s) {
  if(started) {
    const delta=Math.max(0,Math.floor((Date.now()-started)/1000));
    s.elapsed+=delta; started+=delta*1000;
  }
  save();
}
function workspacePage(p,s) {
  started=Date.now();
  if(isStudioProblem(p)) return studioPage(p,s);
  return `<div class="container workspace">
    ${topToolbar(p,s)}
    <div class="panes">
      <section class="pane task-pane"><div id="statement">${statementTabs(p,s)}</div></section>
      <div class="pane entry-pane">${answerArea(p,s)}</div>
    </div>
    <p class="work-note">${icon('Info',16)}${volatile?'이 브라우저에서는 창을 닫으면 풀이가 사라집니다.':'답안은 이 브라우저에 자동 저장됩니다.'} ${p.type==='coding'?'코드 실행과 채점은 시연용입니다.':''}</p>
  </div>`;
}
function updateStatement(p,s,next) {
  tab=next;
  $('#statement').innerHTML=statementTabs(p,s);
}
// 문항당 20점. 목표 출력만 복사했거나 비워 둔 답은 조건 점수를 주지 않는다.
function analyzePlacement(questions,answers) {
  const normalize = text=>text.normalize('NFKC').replace(/\s+/g,' ').trim();
  const rows = questions.map(({skill,checks,target},index)=>{
    const prompt = normalize(answers[index]);
    const copied = prompt && prompt.toLowerCase()===normalize(target).toLowerCase();
    const met = [], missing = [];
    for(const [label,pattern] of checks) {
      (prompt && !copied && pattern.test(prompt) ? met : missing).push(label);
    }
    const points = 20*met.length/checks.length;
    const tip = !prompt ? '건너뛴 문항이에요.' : copied ? '목표 답 대신 AI에게 할 일을 설명해 보세요.' : '';
    return {skill,points,met,missing,tip};
  });
  const score = rows.reduce((sum,row)=>sum+row.points,0);
  // 상위 레벨은 총점과 함께 해당 난이도에서 확인한 조건 수를 반영한다.
  let lv = 1;
  for(const [index,threshold] of [30,50,70,90].entries()) {
    if(score>=threshold && rows[index+1].points>=10) lv = index+2;
  }
  return {score,lv,rows};
}

function mockRun(p,s) {
  const text=s.answer.trim();
  const keys=p.keys || [/.{8,}/s,/출력|반환|설명|요약|결과|변환/,/.{18,}/s];
  const count=keys.filter(k=>k.test(text)).length;
  const enough=!p.docs || (s.memory.includes(1)&&s.memory.includes(3));
  const ratio=count/keys.length;
  const good=ratio>=.75 && enough;
  const output= !enough?'담당 부서와 마감 기한을 확인할 수 없습니다.':
    good?p.target:ratio>0?(p.partial || '입력한 지시에서 출력 형식을 확인할 수 없습니다.'):'어떤 작업을 수행할지 구체적으로 알려 주세요.';
  const feedback= good ? '예시의 목표 출력과 일치합니다.' : p.hint || '입력의 조건과 출력 형식을 구체적으로 지정해 보세요.';
  const chars=Math.min(2500,text.length+output.length);
  return {output, good, feedback, ratio:enough?ratio:Math.min(.4,ratio), chars, cost:Math.ceil(chars*1.35), text, memory:s.memory.join(',')};
}
function runPrompt(p,s) {
  const run=mockRun(p,s);
  s.runs.push(run);
  s.used+=run.cost;
  persistWork(s);
  return run;
}
function grade(p,s) {
  if(p.type==='coding') return gradeCode(p,s);
  let ratios,feedback;
  if(p.type==='concept'||p.type==='top') {
    const right=p.type==='concept'?s.choice===p.answer:s.answer.trim()===p.answer;
    ratios=[right?1:0];
    feedback=right?(p.explain || '제출한 답안이 출제자의 정답과 일치합니다.'):'문제의 조건과 답안 형식을 다시 확인해 보세요.';
  } else if(p.type==='practice') {
    const old=s.runs.at(-1);
    const run=old?.text===s.answer.trim()&&old?.memory===s.memory.join(',')?old:runPrompt(p,s);
    ratios=[run.good?1:run.ratio*.7,run.ratio,Math.max(.2,1-(s.used-120)/900)];
    feedback=run.good?'목표 출력이 일치합니다. 다음에는 같은 지시를 더 짧게 전달해 보세요.':run.feedback;
  } else if(p.checks) {
    // Preview scoring checks coverage of the rubric, without running the submitted algorithm.
    const text=s.answer.replace(/\s/g,'');
    const coverage=p.checks.map(patterns=>patterns.filter(pattern=>pattern.test(text)).length/patterns.length);
    const clues=s.opened.length/p.clues.length;
    const depth=Math.min(1,text.length/80,.5+clues);
    ratios=[clues,...coverage.map(value=>value*depth)];
    const missing=coverage.findIndex(value=>value<1);
    feedback=clues<.5?'라온 채팅에서 세부 규칙과 예시 데이터를 더 확인해 보세요.':
      missing>=0?`‘${p.rubric[missing+1][0]}’ 항목을 어떻게 처리할지 구체적으로 설명해 보세요.`:
      depth<1?'확인한 조건을 알고리즘에 어떻게 적용했는지 구체적으로 작성해 보세요.':
      '주요 평가 항목을 다뤘어요. 다른 입력에서도 제약을 만족하는지 확인해 보세요.';
  } else {
    const text=s.answer.trim(), clues=s.opened.length/p.clues.length;
    const evidence=Math.min(1,text.length/70)*Math.min(1,clues*1.8);
    const plan=Math.min(1,text.length/80)*(/검증|확인|대조|분석|비교|측정|실험|점검/.test(text)?1:.45);
    ratios=[clues,evidence,plan];
    feedback=clues<.5?'담당자에게 구체적인 질문을 더 하고, 확인한 사실을 답안에 인용해 보세요.':
      plan<.7?'가설을 어떻게 검증하고 어떤 수치로 효과를 비교할지 추가해 보세요.':'질문으로 얻은 단서와 검증 계획을 잘 연결했어요. 다른 원인도 설명할 수 있는지 검토해 보세요.';
  }
  const parts=p.rubric.map(([item,max],i)=>{
    const ratio=ratios[i]??ratios.reduce((a,b)=>a+b)/ratios.length;
    return {item,max,points:Math.round(max*Math.min(1,Math.max(0,ratio)))};
  });
  const score=parts.reduce((sum,a)=>sum+a.points,0);
  return {score,parts,feedback,passed:score>=passMark(p)};
}
function submitAnswer(p,s) {
  if(!s || pendingSubmission) return;
  if(studio && studioBusy())return toast('라온의 답변을 기다리거나 생성을 중지한 뒤 제출하세요.',false);
  if(p.type==='coding' && s.answer.trim()===languages[s.language].stub) {
    $('#answer').focus();
    return toast('기본 코드에 풀이를 작성해 주세요.',false);
  }
  if(!answerReady(s)) {
    if(studio)selectStudioFile('answer',true);
    else ($('#answer')||$('[name=choice]'))?.focus();
    return toast(p.type==='concept'?'답을 하나 선택하세요.':'제출할 답안을 입력하세요.',false);
  }
  pendingSubmission=true;
  const gradeInfo=grade(p,s);
  const points=gradeInfo.passed&&!solved().has(p.id)?p.lv*5:0, reward=points?10:0;
  const id=p.id;
  const result={
    id,...gradeInfo,points,reward,when:'방금 전',elapsed:seconds(s),fee:s.fee,used:s.used,
    answer:p.type==='concept'?p.options[s.choice]:s.answer,queries:s.chats.length,clues:s.opened.length,
    output:s.runs.at(-1)?.output,runs:s.runs.length,transcript:s.chats,terminal:s.terminal,memory:s.memory,files:s.files
  };
  started=0;
  me.history.unshift(result);
  delete me.sessions[id];
  if(points) {
    me.rating+=points; me.gain+=points;
    transact(`${id}번 레이팅 상승 보상`,reward);
    alertUser('레이팅 상승 보상',`${id}번 문제를 해결해 ${points}점과 ${reward}토큰을 받았어요.`,'wallet');
  }
  save();
  pendingSubmission=false;
  go('result/'+id);
}



function resultPage(p,r) {
  const simulated=passMark(p)<100;
  const historyItems=turns=>(turns||[]).map(a=>`<dt>${esc(a.text)}</dt><dd>${esc(a.reply)}</dd>`).join('');
  return `<div class="container result-page">
    <a class="back-link" href="#/${bankOf(p)}">${icon('ArrowLeft',17)} ${banks[bankOf(p)].heading}</a>
    <div class="result-heading"><div><div class="meta-line">${level(p.lv)}<i></i>${p.id}번<i></i>${channelName(p)}</div>
    <h1>${esc(p.title)}</h1></div><span class="secondary">채점 결과</span></div>
    <section class="panel verdict ${r.passed?'pass':'retry'}">
      <div class="verdict-main">${icon(r.passed?'CircleCheck':'RotateCcw',32)}
        <div><h2>${r.passed?'통과했습니다!':'다시 도전해 보세요'}</h2><p>${r.score}점 / 100점 · 통과 기준 ${passMark(p)}점</p></div></div>
      <div class="verdict-meta"><span>레이팅<b>${signed(r.points)}</b></span><span>토큰 보상<b>${coin()}${signed(r.reward)}</b></span></div>
    </section>
    <div class="result-grid">
      <div class="panel results">
        <div class="inline-heading"><h2>항목별 점수</h2><small>${p.type==='coding'?'코테 모의 채점':simulated?'Qwen 모의 평가':'정답 대조'}</small></div>
        ${(r.parts||[{item:'종합 점수',max:100,points:r.score}]).map(part=>`<div class="metric"><div class="inline-heading"><b>${esc(part.item)}</b><span>${part.points} / ${part.max}</span></div><progress value="${part.points}" max="${part.max}"></progress></div>`).join('')}
        <h3>피드백</h3><p>${esc(r.feedback || (r.passed?'통과 기준을 충족했습니다.':'단서를 더 모으고 해결 방안을 구체적으로 작성해 보세요.'))}</p>
        ${simulated?'<p class="helper">AI 평가를 가정한 시연용 점수입니다. 채점에는 외부 모델을 사용하지 않습니다.</p>':''}
        ${p.type==='coding'?'<p class="helper">작성한 코드를 실제로 실행하지 않고 시연용 결과를 표시합니다.</p>':''}
      </div>
      <div class="panel results">
        <h2>풀이 분석</h2>
        <div class="analysis-list">
          <div>풀이 시간<b>${r.elapsed==null?'—':clockText(r.elapsed)}</b></div>
          <div>응시료<b>${r.fee??p.fee} 토큰</b></div>
          ${p.type==='coding'?`<div>제출 언어<b>${esc(r.language)}</b></div><div>모의 실행<b>${r.runs}회</b></div>`:''}
          ${p.type==='practice'?`<div>모의 실행 사용량<b>약 ${fmt(r.used||0)} 토큰</b></div>`:''}
          ${isStudioProblem(p)?`<div>라온 대화<b>채팅 ${r.transcript?.length||0}회 · CLI ${r.terminal?.length||0}회</b></div>`:''}
          ${p.type==='probe'?`<div>확인한 단서<b>${r.clues||0} / ${p.clues.length}개</b></div>`:''}
          ${p.type==='practice'?`<div>프롬프트 실행<b>${r.runs||0}회</b></div>`:''}
          <div>남은 토큰<b>${fmt(balance())} 토큰</b></div>
        </div>
        <small>풀이 통계는 브라우저에 저장됩니다.</small>
      </div>
    </div>
    ${r.answer?`<details class="panel review"><summary>제출한 ${p.type==='coding'?'코드':'답안'} 보기 ${icon('ChevronDown',17)}</summary><pre>${esc(r.answer)}</pre>
      ${r.output?`<h3>모델 출력</h3><pre>${esc(r.output)}</pre>`:''}
      ${r.transcript?.length?`<h3>라온 채팅</h3><dl>${historyItems(r.transcript)}</dl>`:''}
      ${r.terminal?.length?`<h3>CLI 대화</h3><dl>${historyItems(r.terminal)}</dl>`:''}
      ${(r.files||[]).filter(f=>f.text).map(f=>`<h3>${esc(f.name)}</h3><pre>${esc(f.text)}</pre>`).join('')}</details>`:''}
    <div class="actions">
      <a class="btn" href="#/activity/history">풀이 기록</a>
      <button class="btn" data-action="problem" data-id="${p.id}">다시 응시</button>
      <a class="btn primary" href="#/${bankOf(p)}">문제 목록으로 ${icon('ArrowRight',16)}</a>
    </div>
  </div>`;
}
