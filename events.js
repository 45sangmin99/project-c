'use strict';

function guide() {
  openModal('이용 가이드',`<div class="guide">
    <h3>코테풀기</h3><p>알고리즘을 선택한 뒤 Python 3 또는 JavaScript로 코드를 작성해 보세요. 코드 실행과 테스트 결과는 시연용입니다.</p>
    <h3>AI문제 풀기</h3>
    ${Object.entries(TYPES).map(([key,v])=>`<p><b>${v.name}</b> ${v.info}</p>`).join('')}
    <h3>응시와 보상</h3><p>두 메뉴의 토큰과 레이팅은 공유됩니다. 응시를 시작하면 표시된 토큰이 차감되고 내 활동에서 무료로 이어 풀 수 있습니다.</p><p>회원가입 시 1,000토큰, 문제를 등록할 때 100토큰, 처음 해결해 레이팅이 오를 때마다 10토큰을 받습니다.</p>
    <h3>IDE와 라온</h3><p>AI 실습, 코파 프로브, 카카오 탑백에서는 첫 번째 파일이 답안입니다. 하단 CLI에 /를 입력하면 글자 크기와 줄 바꿈, 답변 길이 등을 설정할 수 있습니다.</p>
    <p>오른쪽 라온 채팅은 현재 문제의 조건과 질문한 사실만 알려줍니다. 정답, 완성 풀이, 답이 맞는지는 안내하지 않습니다. 하단 CLI는 별도로 대화하며 파일을 첨부할 수 있습니다.</p>
    <p>라온은 채팅 질문과 해당 문제의 정보 항목을 대조합니다. CLI는 문제 자료, 최근 CLI 대화 최대 5회와 직접 첨부한 내용을 전송합니다. 민감한 정보를 입력하지 마세요.</p>
    <h3>데모 안내</h3><p>실습 실행과 채점, 행동 분석은 시연용입니다. 토큰과 레이팅은 실제 가치가 없습니다. 풀이와 대화 기록은 이 브라우저에 저장됩니다.</p>
    </div><div class="actions"><button class="btn primary" data-action="close">확인</button></div>`);
}
function joinOrReturn() {
  if(me.previous) {
    stopClock(); me=me.previous; save(); resetViews(); go('problems');
    return toast('기존 계정으로 돌아왔어요.');
  }
  openModal('새 회원 체험',`<form id="join-form" class="stack-form">
    <p>닉네임만으로 새 회원 화면을 체험할 수 있습니다. 내 계정 메뉴에서 언제든 기존 기록으로 돌아올 수 있어요.</p>
    <label>닉네임<input required name="name" placeholder="닉네임 입력" maxlength="12" autocomplete="off" autofocus></label>
    <div class="intro-cost"><div>${coin(20)}회원가입 보상</div><b class="positive">+1,000 토큰</b></div>
    <div class="actions"><button type="button" class="btn" data-action="close">취소</button><button type="submit" class="btn primary">가입 체험하기</button></div>
  </form>`);
}
function resetViews() {
  for(const item of Object.values(banks)) item.filters=defaults();
  selectBank('problems');activityTab='ongoing';postQuery='';postCategory='전체';rankPeriod='all';
  tab='question';
}
function render(keepScroll=false) {
  unmountStudio();closeModal();closeMenus();stopClock();
  const [page,id,position]=location.hash.replace(/^#\/?/,'').split('/');
  const titles={...sections,create:'문제 출제',wallet:'토큰 내역',solve:'문제 응시',result:'채점 결과',post:'게시글',write:'글쓰기'};
  activePage=Object.hasOwn(titles,page)?page:'problems';
  if(activePage==='activity' && !keepScroll) activityTab=Object.hasOwn(tabTitles,id)?id:'ongoing';
  const prevId=routeId;
  routeId=Number(id)||0;
  const p=getProblem(routeId);
  const s=me.sessions[routeId];
  const post=me.posts.find(post=>post.id===routeId);
  const record=me.history[Number(position)]?.id===routeId?me.history[Number(position)]:me.history.find(r=>r.id===routeId);
  if(activePage==='solve'&&(!s||!p)) activePage=record?'result':bankOf(p);
  if((activePage==='result'&&(!p||!record))||(activePage==='post'&&!post)) activePage='problems';
  if(Object.hasOwn(banks,activePage)) selectBank(activePage);
  if(activePage==='solve'||activePage==='result') selectBank(bankOf(p));
  if(activePage==='create') selectBank(id==='coding'?'coding':'problems');
  if(activePage!=='solve'||prevId!==routeId) tab='question';
  const studioMode=activePage==='solve'&&isStudioProblem(p);
  document.body.classList.toggle('in-studio',studioMode);
  document.body.dataset.page=activePage;
  document.title=(activePage==='solve'?p.title:titles[activePage])+' · AI 백준';
  header();footer();
  const pages={
    problems:listPage,coding:listPage,ranking:rankingPage,activity:activityPage,community:communityPage,
    create:createPage,wallet:walletPage,solve:()=>workspacePage(p,s),result:()=>resultPage(p,record),
    post:()=>postPage(post),write:writePage
  };
  content.innerHTML=pages[activePage]();
  if(studioMode)mountStudio(p,s);
  if(activePage==='solve' && p.type==='coding') updateCodeView(s);
  if(!keepScroll) window.scrollTo(0,0);
  if(page==='solve'&&!s&&!record&&p) openProblem(p.id);
}
function toggleMenu(el,key) {
  const wasOpen=openedMenu===key;
  closeMenus();
  if(wasOpen) return;
  openedMenu=key;
  el.setAttribute('aria-expanded','true');
  const menu=key==='user'?userMenu():key==='alerts'?alertMenu():filterMenu(key);
  el.parentElement.insertAdjacentHTML('beforeend',menu);
  const pop=el.nextElementSibling;
  const rect=pop.getBoundingClientRect();
  let shift=Math.max(0,12-rect.left)+Math.min(0,innerWidth-12-rect.right);
  if(shift) pop.style.transform=`translateX(${shift}px)`;
}
function filterUpdate() {
  filters.page=1;
  refreshTable();
}
function toggleBookmark(id) {
  const on=me.bookmarks.includes(id);
  me.bookmarks=on?me.bookmarks.filter(v=>v!==id):[id,...me.bookmarks];
  save();
  if(activePage==='activity') render(true);
  else if(Object.hasOwn(banks,activePage) && filters.bookmarks) refreshTable();
  else $$('[data-action=bookmark]').filter(el=>+el.dataset.id===id).forEach(el=>{
    el.setAttribute('aria-pressed',String(!on));el.title=on?'북마크 추가':'북마크 해제';
  });
  toast(on?'북마크를 해제했어요.':'북마크에 추가했어요.');
}
function markRead() {
  me.unread=false; save();$('.alerts-btn .dot')?.remove();
}
function postOf(id) {return me.posts.find(post=>post.id===id);}

document.addEventListener('click',event=>{
  const target=event.target;
  if(target===modal) {
    const r=modal.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) closeModal();
    return;
  }
  const el=target.closest('[data-action]');
  const link=target.closest('a');
  if(link?.hasAttribute('data-alert')) markRead();
  if(!target.closest('.anchor') || link) closeMenus();
  if(link) {
    if(link.classList.contains('skip')) {
      event.preventDefault();content.focus();return;
    }
    if(link.hasAttribute('data-home')) Object.assign(banks.problems.filters,defaults());
    if(link.hash===location.hash && !event.ctrlKey && !event.metaKey) { event.preventDefault(); render(); }
    return;
  }
  if(!el) {
    const row=target.closest('[data-row]');
    if(row && !window.getSelection()?.toString()) openProblem(+row.dataset.row);
    return;
  }
  const {action,key,value}=el.dataset, id=+el.dataset.id;
  const p=getProblem(routeId),s=me.sessions[routeId];
  if(action!=='menu') closeMenus();
  switch(action) {
    case 'menu':toggleMenu(el,key);break;
    case 'read':markRead();toast('모든 알림을 읽었어요.');break;
    case 'close':closeModal();break;
    case 'guide':guide();break;
    case 'welcome':welcome.show();break;
    case 'placement':welcome.startPlacement();break;
    case 'join':joinOrReturn();break;
    case 'reset':
      openModal('데모 초기화',`<p>이 브라우저에 저장한 풀이, 출제, 게시글과 토큰 내역을 지우고 처음의 예시 데이터로 돌아갑니다.</p>
        <div class="actions"><button class="btn" data-action="close">취소</button><button class="btn danger" data-action="confirm-reset">초기화</button></div>`);break;
    case 'confirm-reset':
      stopClock();me=createProfile();save();resetViews();go('problems');toast('예시 데이터로 돌아왔어요.');break;
    case 'slide':{
      const count=banks[bank].recommendations.length;
      filters.slide=(filters.slide+Number(el.dataset.by)+count)%count;
      $('#feature').innerHTML=banner();break;
    }
    case 'filter':
      if(key==='type') filters.mode='';
      filters[key]=value;filterUpdate();break;
    case 'clear':Object.assign(filters,defaults());$('#search').value='';refreshTable();break;
    case 'bookmarks':filters.bookmarks=!filters.bookmarks;filterUpdate();break;
    case 'bookmark':toggleBookmark(id);break;
    case 'sort':
      if(filters.sort!==key) {filters.sort=key;filters.dir=key==='rate'?-1:1;}
      else if(filters.dir===(key==='rate'?-1:1)) filters.dir*=-1;
      else {filters.sort='';filters.dir=1;}
      filterUpdate();break;
    case 'page':
      filters.page=+el.dataset.page;refreshTable();
      $('#problem-list').scrollIntoView({block:'start'});break;
    case 'problem':openProblem(id);break;
    case 'start':startProblem(id);break;
    case 'statement':updateStatement(p,s,key);break;
    case 'save':persistWork(s);activityTab='ongoing';go('activity');toast('풀이를 저장했어요.');break;
    case 'code-sample':loadSolution(p,s);break;
    case 'code-run':runCodePreview(p,s);break;
    case 'submit':submitAnswer(p,s);break;
    case 'rank-period':rankPeriod=key;render(true);break;
    case 'activity-tab':activityTab=key;history.replaceState(null,'','#/activity/'+key);render(true);break;
    case 'post-category':postCategory=key;render(true);break;
    case 'clear-posts':postQuery='';postCategory='전체';render(true);break;
    case 'like':{
      const liked=me.liked.includes(id);
      me.liked=liked?me.liked.filter(i=>i!==id):[...me.liked,id];
      postOf(id).likes+=liked?-1:1;save();render(true);break;
    }
    case 'add-criterion':$('#rubric-fields').insertAdjacentHTML('beforeend',rubricField());showPoints();break;
    case 'remove-criterion':
      if($$('.rubric-field').length===1) return toast('평가 항목은 한 개 이상 필요해요.',false);
      el.closest('.rubric-field').remove();showPoints();break;
    case 'add-clue':$('#clue-fields').insertAdjacentHTML('beforeend',clueField());break;
    case 'remove-clue':
      if($$('.clue-field').length===1) return toast('단서를 한 개 이상 등록해 주세요.',false);
      el.closest('.clue-field').remove();break;
  }
});

document.addEventListener('input',event=>{
  const el=event.target;
  if(el.setCustomValidity) el.setCustomValidity('');
  if(el.id==='search') {filters.query=el.value;filterUpdate();}
  if(el.id==='post-search') {postQuery=el.value;$('#threads').innerHTML=postList();}
  if(el.name==='points') showPoints();
  if(el.id==='answer') {
    const s=me.sessions[routeId];
    if(!s) return;
    s.answer=el.value;
    if(s.language) updateCodeView(s);
    if($('#characters')) $('#characters').textContent=fmt(s.answer.length);
    persistWork(s);
  }
});
document.addEventListener('change',event=>{
  const el=event.target;
  if(el.name==='choice') {
    const s=me.sessions[routeId];
    s.choice=+el.value;persistWork(s);
  }
  if(el.id==='author-type'||el.id==='author-mode') {
    const programmers=$('#author-type').value==='programmers';
    $('#mode-field').hidden=!programmers;
    $('#author-fields').innerHTML=authorFields(programmers?$('#author-mode').value:$('#author-type').value);
  }
  if(el.id==='language') switchLanguage(getProblem(routeId),me.sessions[routeId],el.value);
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target;
  if(!validStrings(form)) return;
  const data=new FormData(form);
  const get=k=>String(data.get(k)||'').trim();
  switch(form.id) {
    case 'join-form': {
      const name=get('name');
      if(clean(name)===clean(me.name)||users.some(u=>clean(u[1])===clean(name))) {
        const input=$('[name=name]',form);input.setCustomValidity('다른 닉네임을 입력해 주세요.');input.reportValidity();return;
      }
      stopClock();
      me={...createProfile(name,false),previous:me};
      save();resetViews();go('problems');toast('가입 보상 1,000토큰을 받았어요.');break;
    }
    case 'create-form':publishProblem(form);break;
    case 'post-form': {
      const id=Math.max(...me.posts.map(p=>p.id))+1;
      me.posts.unshift({id,tag:get('tag'),title:get('title'),body:get('body'),pid:Number(get('pid')),author:me.name,avatar:me.avatar,when:'방금 전',likes:0,count:0,replies:[]});
      save();postCategory='전체';postQuery='';go('post/'+id);toast('글을 등록했어요.');break;
    }
    case 'reply-form': {
      const post=postOf(routeId);
      post.replies.push({text:get('text'),author:me.name,avatar:me.avatar,when:'방금 전'});post.count++;
      save();render(true);$('.replies article:last-of-type')?.scrollIntoView({block:'nearest'});toast('댓글을 등록했어요.');break;
    }
  }
});
document.addEventListener('keydown',event=>{
  if(event.isComposing||modal.open||$('#welcome').open) return;
  if(event.key==='Escape'&&openedMenu) {
    const trigger=$('[data-action=menu][aria-expanded=true]');closeMenus();trigger?.focus();return;
  }
  if(event.target.closest('input,textarea,select,[contenteditable]')||event.ctrlKey||event.metaKey||event.altKey) return;
  if(event.key==='/' && $('.search-box input')) {event.preventDefault();$('.search-box input').focus();}
});
modal.addEventListener('close',()=>{
  if(!modal.open) {document.body.classList.remove('no-scroll');previousTarget?.focus({preventScroll:true});}
});
window.addEventListener('hashchange',()=>render());
window.addEventListener('pagehide',()=>{unmountStudio();stopClock();});
window.addEventListener('pageshow',e=>{if(e.persisted)render(true);});
render();
welcome.start();
