'use strict';

let activityTab = 'ongoing';
let postCategory = '전체', postQuery = '', rankPeriod='all';
const postTags=['질문','풀이 공유','자유'];
const tabTitles={ongoing:'이어서 풀기',history:'제출 기록',bookmarks:'북마크',authored:'출제한 문제'};
function rankingPage() {
  const weekly=rankPeriod==='week';
  const list=standingList(weekly);
  return `<div class="container main-grid">
    <div class="ranking">
      <div class="section-title"><h1>랭킹</h1></div>
      ${tabStrip([['all','전체 랭킹'],['week','주간 상승량'] ],rankPeriod,'rank-period')}
      <div class="list-intro">${weekly?'이번 주 레이팅이 많이 오른 순서입니다.':'레이팅이 높은 순서입니다.'}<small>상위 12명과 내 기록</small></div>
      <table class="rank-table"><caption class="sr-only">${weekly?'주간':'전체'} 랭킹</caption>
       <colgroup><col style="width:13%"><col><col style="width:19%"><col style="width:18%"><col style="width:18%"></colgroup>
       <thead><tr><th>순위</th><th>사용자</th><th>해결한 문제</th><th>주간 상승</th><th>레이팅</th></tr></thead>
       <tbody>${list.map(u=>`<tr class="${u.mine?'my-rank':''}"><td>${place(u.position)}</td>
       <td><div class="inline-user">${face(u.avatar,32)}<b>${esc(u.name)}</b>${u.mine?'<em>나</em>':''}</div></td>
       <td>${fmt(u.count)}</td><td class="positive">${signed(u.gain)}</td><td><b>${fmt(u.rating)}</b></td></tr>`).join('')}</tbody>
      </table>
    </div>
    <aside class="sidebar">${statsCard()}<div class="panel explain"><h2>레이팅은 어떻게 오르나요?</h2><p>처음 해결한 문제의 난이도에 따라 한 번만 올라갑니다.</p>
      <ul class="rubric">${LEVELS.map(l=>`<li>${level(l)}<b>+${l*5}점</b></li>`).join('')}</ul><a href="#/${bank}" class="blue-link">${sections[bank]} →</a></div></aside>
  </div>`;
}
function smallProblem(p,meta) {
  return `<div class="row-copy"><b>${esc(p.title)}</b><small>${level(p.lv)} · ${p.id}번 · ${channelName(p)}${meta?' · '+meta:''}</small></div>`;
}
function activityRows() {
  let rows=[],action=`<a class="btn" href="#/${bank}">${sections[bank]}</a>`;
  if(activityTab==='history') rows=me.history.map((r,i)=>{
    const p=getProblem(r.id);
    if(!p) return '';
    return `<a class="activity-row" href="#/result/${p.id}/${i}"><div class="state ${r.passed?'solved':'failed'}">${icon(r.passed?'CircleCheck':'CircleX',20)}</div>
      ${smallProblem(p,r.when)}<b class="${r.passed?'positive':'negative'}">${r.score}점</b>${icon('ChevronRight',18)}</a>`;
  });
  else {
    const list=activityTab==='ongoing'?Object.keys(me.sessions).map(getProblem):activityTab==='bookmarks'?me.bookmarks.map(getProblem):me.authored;
    if(activityTab==='authored') action=`<a class="btn" href="#/${authorRoute()}">문제 출제하기</a>`;
    rows=list.filter(Boolean).map(p=>`<div class="activity-row">${statusIcon(p.id)}
        ${smallProblem(p,activityTab==='ongoing'?clockText(me.sessions[p.id].elapsed)+' 진행':null)}
        ${activityTab==='bookmarks'?bookmark(p):''}
        <button class="btn small" data-action="problem" data-id="${p.id}">${activityTab==='ongoing'?'이어 풀기':'문제 보기'}</button></div>`);
  }
  const description={ongoing:'진행 중인 문제를 저장하면 여기에서 이어 풀 수 있습니다.',history:'문제를 제출하면 채점 결과가 여기에 표시됩니다.',bookmarks:'문제 옆 북마크를 눌러 모아 보세요.',authored:'문제를 출제하면 100토큰을 받습니다.'};
  return rows.length?rows.join(''):emptyState('아직 기록이 없어요',description[activityTab],action);
}
function activityPage() {
  const counts=[Object.keys(me.sessions).length,me.history.length,me.bookmarks.length,me.authored.length];
  return `<div class="container main-grid"><div class="my-activity">
    <div class="section-title"><h1>내 활동</h1><a class="btn primary new-problem" href="#/${authorRoute()}">${icon('Plus',17)}문제 출제</a></div>
    <section class="profile-card panel">
      ${face(me.avatar,58)}<div><h2>${esc(me.name)}</h2>
      <div>${badge(22,tier())}${tierName()} · ${fmt(me.rating)}점</div></div>
      <a href="#/wallet">${coin(21)}${fmt(balance())} 토큰 ${icon('ChevronRight',17)}</a>
    </section>
    ${tabStrip(Object.entries(tabTitles).map(([k,v],i)=>[k,`${v}<span>${counts[i]}</span>`]),activityTab,'activity-tab')}
    <div id="my-rows">${activityRows()}</div></div>
    <aside class="sidebar">${statsCard()}${rankingCard()}</aside></div>`;
}
function walletPage() {
  let current=balance();
  return `<div class="container main-grid"><div>
    <div class="section-title"><h1>토큰 내역</h1></div>
    <div class="wallet-total"><div>보유 토큰<b>${coin(30)} ${fmt(balance())}</b></div><a class="btn primary" href="#/${authorRoute()}">${icon('Plus',17)}문제 출제</a></div>
    <div class="wallet-ledger"><h2>사용 및 적립 내역</h2>${me.ledger.map(tx=>{
      const after=current; current-=tx.delta;
      return `<div class="activity-row">
        <div class="ledger-icon ${tx.delta>=0?'in':'out'}">${icon(tx.delta>=0?'ArrowDownLeft':'ArrowUpRight',18)}</div>
        <div class="row-copy"><b>${esc(tx.reason)}</b><small>${tx.when}</small></div>
        <div class="amount"><b class="${tx.delta>=0?'positive':''}">${signed(tx.delta)} 토큰</b><small>잔액 ${fmt(after)}</small></div>
      </div>`;
    }).join('')}</div>
    </div><aside class="sidebar"><div class="panel explain">
       <h2>토큰은 어떻게 얻나요?</h2>
       <ul class="rubric"><li>회원가입<b>+1,000</b></li><li>문제 출제<b>+100</b></li><li>레이팅 상승<b>+10</b></li></ul>
       <p>문제를 시작할 때 응시료가 차감돼요. 진행 중인 문제를 이어 풀 때는 추가 비용이 없습니다.</p>
       <p>모델의 입력과 출력 사용량은 분석용 추정치입니다.</p>
       <button class="blue-link" data-action="join">${me.previous?'기존 계정으로 돌아가기':'새 회원 체험'} ${icon('ChevronRight',14)}</button>
    </div>${statsCard()}</aside></div>`;
}
function postList() {
  const q=clean(postQuery);
  const filtered=me.posts.filter(p=>(postCategory==='전체'||p.tag===postCategory)&&clean([p.title,p.body,p.author,p.pid].join(' ')).includes(q));
  return filtered.map(p=>`<a href="#/post/${p.id}" class="thread">
    <div class="thread-text"><div class="post-label">${p.tag}${p.pid?`<span>${p.pid}번</span>`:''}</div>
      <h3>${esc(p.title)}</h3><div class="meta-line">${face(p.avatar,23)}${esc(p.author)}<i></i>${p.when}</div>
    </div><div class="counts"><span>${icon('Heart',16)}${p.likes}</span><span>${icon('MessageCircle',16)}${p.count}</span></div></a>`).join('') ||
    emptyState('글을 찾지 못했어요','다른 검색어로 찾아보세요.','<button class="btn" data-action="clear-posts">전체 글 보기</button>');
}
function communityPage() {
  return `<div class="container main-grid">
    <div class="community"><div class="section-title"><h1>커뮤니티</h1>
      <a class="btn primary new-problem" href="#/write">${icon('SquarePen',17)}글쓰기</a></div>
      <div class="community-tools">${tabStrip(['전체',...postTags].map(v=>[v,v]),postCategory,'post-category')}
      ${searchBox('post-search',postQuery,'제목 또는 내용 검색')}</div>
      <div id="threads">${postList()}</div></div>
    <aside class="sidebar">${communityCard()}${rankingCard()}</aside>
  </div>`;
}
function postPage(post) {
  const liked=me.liked.includes(post.id);
  const problem=getProblem(post.pid);
  return `<div class="container main-grid">
    <article class="post-view">
      <a class="back-link" href="#/community">${icon('ArrowLeft',17)}커뮤니티</a>
      <div class="post-label">${post.tag}</div><h1>${esc(post.title)}</h1>
      <div class="meta-line">${face(post.avatar,28)}${esc(post.author)}<i></i>${post.when}</div>
      ${problem?`<button class="related" data-action="problem" data-id="${problem.id}">${icon('BookOpen',17)}${problem.id}번 · ${esc(problem.title)} ${icon('ChevronRight',16)}</button>`:''}
      <p class="multiline">${esc(post.body)}</p>
      <button class="btn like" data-action="like" data-id="${post.id}" aria-pressed="${liked}">${icon('Heart',17)}좋아요 ${post.likes}</button>
      <div class="replies"><div class="inline-heading"><h2>댓글 ${post.count}</h2>${post.count>post.replies.length?'<small>최근 댓글 미리보기</small>':''}</div>
        ${post.replies.map(r=>`<article><div class="meta-line">${face(r.avatar,25)}<b>${esc(r.author)}</b>${r.when}</div><p class="multiline">${esc(r.text)}</p></article>`).join('')}
        <form id="reply-form"><textarea name="text" rows="3" maxlength="1000" aria-label="댓글" required placeholder="댓글을 작성하세요"></textarea>
           <button type="submit" class="btn primary">댓글 등록</button></form>
      </div>
    </article>
    <aside class="sidebar">${communityCard()}</aside>
  </div>`;
}
function writePage() {
  return `<div class="container form-page">
    <a class="back-link" href="#/community">${icon('ArrowLeft',17)}커뮤니티</a>
    <h1>글쓰기</h1>
    <form id="post-form" class="stack-form">
      <div class="form-grid"><label>분류<select name="tag">${postTags.map(x=>`<option>${x}</option>`).join('')}</select></label>
      <label>관련 문제<select name="pid"><option value="0">선택 안 함</option>
        ${allProblems().map(p=>`<option value="${p.id}">${p.id} · ${esc(p.title)}</option>`).join('')}</select></label></div>
      <label>제목<input name="title" placeholder="제목을 입력하세요" required maxlength="80"></label>
      <label>내용<textarea name="body" rows="10" placeholder="이야기를 나누어 보세요" required maxlength="5000"></textarea></label>
      <div class="actions"><a class="btn" href="#/community">취소</a><button type="submit" class="btn primary">등록하기</button></div>
    </form>
  </div>`;
}


function rubricField(item='',points=10) {
  return `<div class="rubric-field"><input name="criterion" aria-label="평가 항목" required maxlength="60" placeholder="평가 항목" value="${esc(item)}">
    <input aria-label="배점" name="points" type="number" min="1" max="100" required value="${points}">점
    <button class="iconbtn" type="button" aria-label="평가 항목 삭제" data-action="remove-criterion">${icon('X',18)}</button></div>`;
}
function clueField() {
  return `<div class="clue-field"><input aria-label="예상 질문" name="ask" required maxlength="80" placeholder="예상 질문">
  <input aria-label="담당자의 답변" name="clue" required maxlength="500" placeholder="담당자의 답변">
  <button class="iconbtn" type="button" data-action="remove-clue" aria-label="단서 삭제">${icon('X',18)}</button></div>`;
}
function authorFields(type) {
  if(type==='coding') return `<div class="form-grid">
    <label>예시 입력<textarea required name="input" rows="4" maxlength="2000" placeholder="함수에 전달할 문자열"></textarea></label>
    <label>기대 결과<textarea required name="target" rows="4" maxlength="1000" placeholder="함수에서 반환할 값"></textarea></label>
    </div><div class="inline-heading"><b>평가 기준 · 테스트 케이스 통과</b><b id="point-total">100 / 100점</b></div>
    <input type="hidden" name="criterion" value="모든 테스트 케이스 통과"><input type="hidden" name="points" value="100">`;
  const open=['practice','probe'].includes(type);
  let body='';
  if(type==='concept') body=`<fieldset class="options-form"><legend>보기 및 정답</legend><small>정답인 보기의 왼쪽 버튼을 선택하세요.</small>${[0,1,2,3].map(i=>`<label><input type="radio" aria-label="${i+1}번을 정답으로" name="correct" value="${i}" ${i===0?'checked':''}><input name="option" aria-label="보기 ${i+1}" required maxlength="250" placeholder="보기 ${i+1}"></label>`).join('')}</fieldset>`;
  if(type==='practice') body=`<label>입력 예시<textarea name="input" rows="3" required maxlength="3000" placeholder="모델에 주어질 자료를 입력하세요"></textarea></label>
    <label>목표 출력<textarea name="target" rows="2" required maxlength="1000" placeholder="프롬프트를 실행했을 때 기대하는 결과"></textarea></label>
    <p class="note">한 번에 1,000자 입력 · 컨텍스트 5,000자 · 이전 실행 결과 2개 기억</p>`;
  if(type==='top') body=`<label>답안 형식<input name="format" required maxlength="150" placeholder="예시) 단위 없이 정수만 입력"></label>
    <label>정답<input name="answer" required maxlength="200" placeholder="공백과 대소문자를 구분합니다"></label>`;
  if(type==='probe') body=`<label>채팅 담당자 이름<input name="contact" required maxlength="24" placeholder="예시) 서비스 운영팀"></label>
    <fieldset><legend>채팅으로 공개할 단서</legend><small>문제 설명에는 짧은 의뢰만 적고, 자세한 정보는 질문과 답변으로 등록하세요.</small>
      <div id="clue-fields">${clueField()}${clueField()}</div>
      <button type="button" class="blue-link" data-action="add-clue">${icon('Plus',16)}단서 추가</button>
    </fieldset>`;
  const rubric=type==='probe'?defaultProbeRubric:problems.find(p=>p.type===type).rubric;
  return `${open?`<label>모델 제한<select name="model">${(type==='practice'?['Qwen2.5-0.5B',DEFAULT_MODEL,'Qwen2.5-3B']:[PROBE_MODEL,'Qwen2.5-3B',DEFAULT_MODEL]).map(m=>`<option>${m}</option>`).join('')}</select></label>`:''}
    ${body}
    <fieldset class="evaluation-form"><legend>평가 기준</legend>
      <div class="inline-heading"><small>${open?'항목별 배점의 합계를 100점으로 맞춰 주세요.':'정답과 일치하면 100점으로 채점합니다.'}</small><b id="point-total">100 / 100점</b></div>
      ${open?`<div id="rubric-fields">${rubric.map(r=>rubricField(...r)).join('')}</div><button type="button" class="blue-link" data-action="add-criterion">${icon('Plus',16)}평가 항목 추가</button>`:
        '<label class="fixed-criterion"><input aria-label="평가 기준" name="criterion" required maxlength="60" value="정답 일치"><input type="hidden" name="points" value="100"></label>'}
    </fieldset>`;
}
function createPage() {
  const coding=bank==='coding';
  return `<div class="container form-page"><a class="back-link" href="#/${bank}">${icon('ArrowLeft',17)}${banks[bank].heading}</a>
    <div class="inline-heading"><h1>${coding?'코테':'AI'} 문제 출제</h1><span class="reward-label">${coin(19)} 출제 보상 +100 토큰</span></div>
    <form id="create-form" class="stack-form">
      <label>문제 제목<input required maxlength="60" name="title" placeholder="문제 제목을 입력하세요"></label>
      <div class="form-grid">
        ${coding?`<label>알고리즘<select name="algorithm">${algorithms.map(a=>`<option>${a}</option>`).join('')}</select></label>
          <input type="hidden" name="type" value="coding">`:
          `<label>문제 유형<select name="type" id="author-type">${Object.entries(TYPES).map(([key,t])=>`<option value="${key}">${t.name}</option>`).join('')}</select></label>`}
        <label>난이도<select name="lv">${LEVELS.map(n=>`<option value="${n}" ${n===2?'selected':''}>Lv. ${n}</option>`).join('')}</select></label>
        <label>예상 시간 (분)<input type="number" min="1" max="600" name="time" value="20" required></label>
        <label>응시 토큰<input type="number" min="1" max="100" name="fee" value="20" required></label>
      </div>
      ${coding?'':`<label id="mode-field">프로그래머스 세부 유형<select id="author-mode" name="mode">
        ${Object.entries(programmerModes).map(([key,t])=>`<option value="${key}" ${key==='practice'?'selected':''}>${t.name}</option>`).join('')}</select></label>`}
      <label>문제 설명<textarea name="question" rows="5" required maxlength="5000" placeholder="응시자가 해결할 과제와 조건을 적어 주세요."></textarea></label>
      <div id="author-fields">${authorFields(coding?'coding':'practice')}</div>
      <p class="form-note">등록한 문제는 이 브라우저의 문제 목록에만 추가됩니다.</p>
      <div class="actions"><a class="btn" href="#/${bank}">취소</a><button type="submit" class="btn primary">문제 등록</button></div>
    </form>
  </div>`;
}
function showPoints() {
  const total=$$('#create-form [name=points]').reduce((n,el)=>n+Number(el.value),0);
  $('#point-total').textContent=`${total} / 100점`;
  $('#point-total').classList.toggle('negative',total!==100);
  return total;
}
function validStrings(form) {
  const missing=$$('input[required],textarea[required]',form).find(el=>!el.value.trim());
  if(!missing) return true;
  missing.focus();
  missing.setCustomValidity('공백을 제외하고 내용을 입력해 주세요.');
  missing.reportValidity();
  return false;
}
function publishProblem(form) {
  if(showPoints()!==100) {
    $('[name=points]',form).focus();
    return toast('평가 기준의 합계가 100점이어야 합니다.',false);
  }
  const data=new FormData(form);
  const get=key=>String(data.get(key)||'').trim();
  const values=key=>data.getAll(key).map(x=>x.trim());
  let id=Math.max(...allProblems().filter(p=>bankOf(p)===bank).map(p=>p.id))+1;
  while(getProblem(id)) id++;
  const type=get('type')==='programmers'?get('mode'):get('type');
  const p=problem(id,get('title'),type,+get('lv'),null,+get('fee'),+get('time'),{
    question:get('question'),model:get('model')||'사용 안 함',author:me.name,
    rubric:values('criterion').map((a,i)=>[a,+values('points')[i]])
  });
  if(type==='coding') Object.assign(p,{algorithm:get('algorithm'),examples:[[get('input'),get('target')]]});
  if(type==='practice') Object.assign(p,{input:get('input'),target:get('target')});
  if(type==='top') Object.assign(p,{answer:get('answer'),format:get('format')});
  if(type==='concept') {
    p.options=values('option');p.answer=Number(get('correct'));
    if(new Set(p.options).size!==p.options.length) return toast('중복된 보기를 수정해 주세요.',false);
  }
  if(type==='probe') {
    p.contact=get('contact');
    p.clues=values('ask').map((text,i)=>[text,values('clue')[i],text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')]);
  }
  me.authored.unshift(p);
  transact(`${id}번 문제 출제 보상`,100);
  alertUser('문제가 등록됐어요',`${p.title} · 출제 보상 100토큰을 지급했어요.`,'wallet');
  save(); Object.assign(filters,defaults());
  go(bank); toast(`${id}번 문제를 등록하고 100토큰을 받았어요.`);
}
