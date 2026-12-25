'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const content = $('#content');
const modal = $('#modal');
const storageKey = 'ai-baekjoon:preview:v1';
const fmt = n => Number(n).toLocaleString('ko-KR');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const signed = n => (n > 0 ? '+' : '') + fmt(n);
const clean = s => s.trim().replace(/\s+/g,' ').toLowerCase();
const sections = {coding:'코테풀기', problems:'AI문제 풀기', ranking:'랭킹', community:'커뮤니티', activity:'내 활동'};
const pageSize = 10;

function createProfile(name = 'ljm', sample = true) {
  const history = sample ? [1005,1001,1007,1008,1014,1010,1015,1018].map((id,i) => ({
    id, passed:id!==1007, score:id===1007 ? 52 : 100,
    when:['2시간 전','어제','어제','2일 전','3일 전','4일 전','5일 전','6일 전'][i],
    points:id===1007 ? 0 : 10, reward:id===1007 ? 0 : 10
  })) : [];
  return {
    name, avatar:0, rating:sample?1482:1000, gain:sample?32:0,
    history, sessions:sample?{'1006':{answer:'',chats:[],memory:[],runs:[],opened:[],elapsed:124,fee:40,used:0}}:{},
    bookmarks:sample?[1003,1008,1015]:[], authored:[], liked:[], posts:structuredClone(initialPosts),
    ledger: [
      ...(sample?[
        {reason:'레이팅 상승 보상',delta:10,when:'2시간 전'},
        {reason:'규정집 문제 응시',delta:-40,when:'3시간 전'},
        {reason:'이전 활동 보상 및 응시료 합계',delta:270,when:'어제'}
      ]:[]),
      {reason:'회원가입 기본 토큰',delta:1000,when:sample?'가입일':'방금 전'}
    ],
    alerts:sample?[
      {title:'레이팅이 상승했어요',text:'레이팅 상승 보상으로 10토큰을 받았어요.',link:'wallet',when:'2시간 전'},
      {title:'이어서 풀 수 있는 문제가 있어요',text:'5,000자 안에 1만 자 규정집 읽기',link:'solve/1006',when:'3시간 전'}
    ]:[{title:'가입을 환영합니다!',text:'첫 응시를 위한 1,000토큰을 지급했어요.',link:'wallet',when:'방금 전'}],
    unread:true
  };
}

function readProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey));
    if (p?.ledger && p.sessions && Array.isArray(p.posts)) return p;
  } catch {}
  return createProfile();
}
let me = readProfile();
let volatile = false;
function save() {
  try {localStorage.setItem(storageKey,JSON.stringify(me));}
  catch {volatile = true;}
}
function alertUser(title,text,link) {
  me.alerts.unshift({title,text,link,when:'방금 전'});
  me.unread = true;
}
function transact(reason,delta) {
  me.ledger.unshift({reason,delta,when:'방금 전'});
}
const balance = () => me.ledger.reduce((n,entry)=>n+entry.delta,0);
const solved = () => new Set(me.history.filter(h=>h.passed).map(h=>h.id));
const rankOfMe = () => {
  const n = users.filter(u=>u[2]>me.rating).length;
  return n < users.length ? n+1 : 13 + Math.max(0,Math.floor((1578-me.rating)*1.2));
};
const tier = () => me.rating<1100?0:me.rating<1400?1:me.rating<1600?2:me.rating<2000?3:4;
const tierName = () => ['브론즈','실버','골드','플래티넘','다이아'][tier()];
const allProblems = () => [...me.authored,...problems,...codingProblems];
const getProblem = id => allProblems().find(p=>p.id===Number(id));
const bankOf = p => p?.type==='coding' ? 'coding' : 'problems';
const topic = p => p.type==='coding' ? p.algorithm : TYPES[familyOf(p)].name;
const subtopic = p => programmerModes[p.type]?.name;
function getState(id) {
  if(solved().has(id)) return 'solved';
  if(me.sessions[id]) return 'ongoing';
  return me.history.some(h=>h.id===id) ? 'failed' : 'todo';
}
const defaults = () => ({type:'',mode:'',lv:'',state:'',bookmarks:false,query:'',sort:'',dir:1,page:1,slide:0});
const banks = {
  problems:{heading:'AI 문제 목록',recommendations:RECOMMENDED,filters:defaults()},
  coding:{heading:'코테 문제 목록',recommendations:[2002,2006,2009],filters:defaults()}
};
let bank='problems', filters=banks.problems.filters;
function selectBank(key) {
  bank=key;
  filters=banks[key].filters;
}
const authorRoute = () => bank==='coding'?'create/coding':'create';
let activePage = '', routeId = '', openedMenu = '', previousTarget, toastTimer;
const typeOptions = [['','전체'],...Object.entries(TYPES).map(([k,t])=>[k,t.name])];
const modeOptions = [['','전체 세부 유형'],...Object.entries(programmerModes).map(([k,t])=>[k,t.name])];
const algorithmOptions = [['','전체 알고리즘'],...algorithms.map(topic=>[topic,topic])];
const levelOptions = [['','전체 난이도'],...LEVELS.map(v=>[String(v),'Lv. '+v])];
const stateOptions = [['','전체 상태'],...Object.entries(STATES)];

function toast(message, success = true) {
  const el = $('#toast');
  el.innerHTML = icon(success?'CircleCheck':'Info',19)+esc(message);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('show'),2700);
}

function openModal(title,contents,extra = '') {
  if(!modal.open) previousTarget = document.activeElement;
  modal.className = extra;
  modal.innerHTML = `<div class="modal-header"><h2 id="dialog-title">${esc(title)}</h2><button class="iconbtn" aria-label="닫기" data-action="close">${icon('X',22)}</button></div>${contents}`;
  if(!modal.open) modal.showModal();
  document.body.classList.add('no-scroll');
  modal.scrollTop=0;
  $('[autofocus]',modal)?.focus();
}
function closeModal() {
  if(modal.open) modal.close();
  document.body.classList.remove('no-scroll');
}
function go(path) {
  closeModal();
  const hash = '#/'+path;
  if(location.hash===hash) render();
  else location.hash = hash;
}
function menuButton(label,name,html,cls='') {
  return `<button class="${cls}" title="${label}" aria-label="${label}" aria-expanded="false" data-action="menu" data-key="${name}">${html}</button>`;
}
function header() {
  const tab = ({solve:bank,result:bank,create:bank,post:'community',write:'community',wallet:'activity'})[activePage] || activePage;
  $('#site-header').innerHTML = `<div class="container top">
    <a href="#/problems" class="brand" data-home>${mark()}<span>AI 백준</span></a>
    <nav aria-label="주 메뉴">${Object.entries(sections).map(([key,title])=>`<a href="#/${key}" ${key===tab?'aria-current="page"':''}>${title}</a>`).join('')}</nav>
    <div class="account">
      <a class="token-link" href="#/wallet" aria-label="${fmt(balance())} 토큰, 내역 보기">${coin(21)}<strong>${fmt(balance())}</strong><span>토큰</span></a>
      <span class="split"></span>
      <div class="anchor">${menuButton('알림','alerts',icon('Bell',22)+(me.unread?'<i class="dot"></i>':''),'iconbtn alerts-btn')}</div>
      <div class="anchor">${menuButton('내 계정','user',face(me.avatar,34)+`<b>${esc(me.name)}</b>`+icon('ChevronDown',16),'user-btn')}</div>
    </div>
  </div>`;
}
function footer() {
  $('#site-footer').innerHTML = `<div class="container foot">
    <span>AI 백준 <span class="secondary">· ${volatile?'임시 세션으로 이용 중':'연습용 데모'}</span></span>
    <button data-action="guide">이용 가이드</button><a href="#/wallet">토큰 안내</a>
    <button data-action="reset">데모 초기화</button>
  </div>`;
}
function userMenu() {
  return `<div class="menu profile-menu"><div class="user-label">${face(me.avatar,38)}<div><b>${esc(me.name)}</b><small>${tierName()} · ${fmt(me.rating)}점</small></div></div>
    <a href="#/activity">${icon('UserRound')} 내 활동</a><a href="#/wallet">${icon('Wallet')} 토큰 내역</a>
    <a href="#/${authorRoute()}">${icon('SquarePen')} 문제 출제</a>
    <button data-action="guide">${icon('CircleHelp')} 이용 가이드</button>
    <button data-action="join">${icon('Users')} ${me.previous?'기존 계정으로 돌아가기':'새 회원 체험'}</button></div>`;
}
function alertMenu() {
  return `<div class="menu alerts-menu"><div class="menu-heading">알림 <button class="blue-link" data-action="read">모두 읽음</button></div>
    ${me.alerts.map(a=>`<a href="#/${esc(a.link)}" data-alert><strong>${esc(a.title)}</strong><span>${esc(a.text)}</span><small>${a.when}</small></a>`).join('')}</div>`;
}
function closeMenus() {
  $$('.anchor>.menu').forEach(el=>el.remove());
  $$('[data-action="menu"][aria-expanded="true"]').forEach(el=>el.setAttribute('aria-expanded','false'));
  openedMenu='';
}

function level(lv) {return `<span class="level lv${lv}">Lv. ${lv}</span>`;}
function price(n) {return `<span class="price">${coin(16)}${fmt(n)}</span>`;}
function bookmark(p, withText=false) {
  const on = me.bookmarks.includes(p.id);
  return `<button data-action="bookmark" data-id="${p.id}" aria-pressed="${on}" aria-label="${esc(p.title)} 북마크" title="북마크 ${on?'해제':'추가'}" class="book ${withText?'btn':''}">${icon('Bookmark',19)}${withText?'북마크':''}</button>`;
}
function statusIcon(id) {
  const state=getState(id);
  const name={solved:'CircleCheck',failed:'CircleX',ongoing:'Clock3',todo:''}[state];
  return `<span class="state ${state}" title="${STATES[state]}" aria-label="${STATES[state]}">${name?icon(name,19):''}</span>`;
}
function searchBox(id, value, placeholder) {
  return `<div class="search-box">${icon('Search',18)}<input type="search" id="${id}" value="${esc(value)}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" maxlength="100"><kbd>/</kbd></div>`;
}
function filterButton(key,label,options) {
  const value = filters[key];
  const selected = options.find(o=>o[0]===value);
  return `<div class="anchor">${menuButton(label,key,esc(value?selected[1]:label)+icon('ChevronDown',16),'btn filter'+(value?' active':''))}</div>`;
}
function filterMenu(key) {
  const options = {type:algorithmOptions,mode:modeOptions,lv:levelOptions,state:stateOptions}[key];
  return `<div class="menu select-menu">${options.map(([v,label])=>`<button data-action="filter" data-key="${key}" data-value="${v}" class="${v===filters[key]?'selected':''}">${label}${v===filters[key]?icon('Check',16):''}</button>`).join('')}</div>`;
}
function typeTabs() {
  return typeOptions.map(([value,label])=>`<button data-action="filter" data-key="type" data-value="${value}" aria-pressed="${filters.type===value}">${label}</button>`).join('');
}
function hasFilters() {return filters.query.trim() || filters.type || filters.lv || filters.state || filters.bookmarks;}
function getFiltered() {
  const q=clean(filters.query).replace(/^#/,'').replace(/\s/g,'');
  let rows=allProblems().filter(p=>{
    if(bankOf(p)!==bank) return false;
    if(filters.type && (bank==='coding'?p.algorithm:familyOf(p))!==filters.type) return false;
    if(filters.mode && p.type!==filters.mode) return false;
    if(filters.lv && p.lv!==Number(filters.lv)) return false;
    if(filters.state && getState(p.id)!==filters.state) return false;
    if(filters.bookmarks && !me.bookmarks.includes(p.id)) return false;
    return !q || clean([p.id,p.title,topic(p),subtopic(p),p.author].join(' ')).replace(/\s/g,'').includes(q);
  });
  if(filters.sort) rows.sort((a,b)=>filters.dir*((a[filters.sort]??-1)-(b[filters.sort]??-1)));
  return rows;
}
function banner() {
  const ids=banks[bank].recommendations;
  const p=getProblem(ids[filters.slide]);
  return `<section class="featured" aria-label="오늘의 추천 문제">
    <button class="feature-open" data-action="problem" data-id="${p.id}">
      <span class="kicker">${bank==='coding'?'오늘의 코테 문제':(window.skillRadar?.reason(p) || '오늘의 추천 문제')}</span>
      <strong>${esc(p.title)} ${icon('ArrowRight',23)}</strong>
      <span class="feature-meta">${level(p.lv)}<i></i><span>${topic(p)}${subtopic(p)?`<span class="feature-mode"> · ${subtopic(p)}</span>`:''}</span><i></i>${icon('Clock3',15)}<span>${p.time}분</span><i></i>${coin(16)}<span>${p.fee} 토큰</span></span>
    </button>
    <div class="carousel-ctrl"><button data-action="slide" data-by="-1" aria-label="이전 추천 문제">${icon('ChevronLeft',15)}</button>
      <span><b>${filters.slide+1}</b> / ${ids.length}</span>
      <button data-action="slide" data-by="1" aria-label="다음 추천 문제">${icon('ChevronRight',15)}</button></div>
    </section>`;
}


function statsCard() {
  return `<section class="panel stats">
    <a class="side-title" href="#/activity"><h2>내 학습 현황</h2>${icon('ChevronRight',18)}</a>
    <a class="rating-main" href="#/activity">${badge(54,tier())}
      <div><span>${tierName()} <small>· 레이팅</small></span><b>${fmt(me.rating)}${me.gain?`<em>${icon('TrendingUp',15)}${signed(me.gain)}</em>`:''}</b></div>
    </a>
    <div class="pair"><a href="#/activity"><span>해결한 문제</span><b>${solved().size}문제</b></a><a href="#/ranking"><span>전체 순위</span><b>${fmt(rankOfMe())}위</b></a></div>
  </section>`;
}
function standingList(weekly=false) {
  const rows=users.map(([avatar,name,rating,count,gain])=>({avatar,name,rating,count,gain}));
  const user={avatar:me.avatar,name:me.name,rating:me.rating,count:solved().size,gain:me.gain,mine:true};
  rows.push(user);
  rows.sort((a,b)=>weekly?b.gain-a.gain:b.rating-a.rating);
  rows.forEach((row,i)=>row.position=row.mine&&!weekly?rankOfMe():i+1);
  return rows;
}
function rankingCard() {
  return `<section class="panel leaders">
    <a href="#/ranking" class="side-title"><h2>실시간 랭킹</h2><span>전체보기 ${icon('ChevronRight',14)}</span></a>
    <ol>${standingList().slice(0,5).map(u=>`<li>${place(u.position)}${face(u.avatar,29)}<span>${esc(u.name)}</span><b>${fmt(u.rating)}</b></li>`).join('')}</ol>
  </section>`;
}
function communityCard() {
  return `<section class="panel popular">
    <a href="#/community" class="side-title"><h2>커뮤니티 인기글</h2>${icon('ChevronRight',18)}</a>
    ${[...me.posts].sort((a,b)=>(b.likes+b.count)-(a.likes+a.count)).slice(0,3).map(p=>`<a href="#/post/${p.id}"><span>${esc(p.title)}</span><small>${icon('MessageCircle',14)}${p.count}</small></a>`).join('')}
    </section>`;
}
function sortButton(key,label) {
  const active=filters.sort===key;
  return `<button class="sort ${active?'selected':''}" data-action="sort" data-key="${key}" title="${label} 정렬">${label}${icon(active?(filters.dir===1?'ArrowUp':'ArrowDown'):'ArrowUpDown',13)}</button>`;
}
function pageControl(pages) {
  if(pages<2) return '';
  const page = filters.page;
  return `<div class="pages" aria-label="문제 페이지">
    <button ${page===1?'disabled':''} data-action="page" data-page="${page-1}" aria-label="이전 페이지">${icon('ChevronLeft',18)}</button>
    ${Array.from({length:pages},(_,i)=>`<button ${page===i+1?'aria-current="page"':''} data-action="page" data-page="${i+1}">${i+1}</button>`).join('')}
    <button ${page===pages?'disabled':''} data-action="page" data-page="${page+1}" aria-label="다음 페이지">${icon('ChevronRight',18)}</button>
  </div>`;
}
function emptyState(text,description,action='') {
  return `<div class="empty">${icon('Search',30)}<b>${text}</b><p>${description}</p>${action}</div>`;
}
function problemRows(rows) {
  const showMode=filters.type==='programmers';
  const column=bank==='coding'?'알고리즘':showMode?'세부 유형':'유형';
  const label=p=>showMode?subtopic(p):topic(p);
  const pages=Math.ceil(rows.length/pageSize);
  filters.page=Math.max(1,Math.min(pages,filters.page));
  const start=(filters.page-1)*pageSize;
  return `<table class="problems">
    <caption class="sr-only">${banks[bank].heading}</caption>
    <colgroup><col class="p-state"><col class="p-id"><col class="p-title"><col class="p-type"><col class="p-lv"><col class="p-rate"><col class="p-fee"><col class="p-save"></colgroup>
    <thead><tr><th>상태</th><th>${sortButton('id','번호')}</th><th>제목</th><th>${column}</th><th>${sortButton('lv','난이도')}</th><th>${sortButton('rate',bank==='coding'?'정답률':'통과율')}</th><th>${sortButton('fee','토큰')}</th><th aria-label="북마크"></th></tr></thead>
    <tbody>${rows.slice(start,start+pageSize).map(p=>`<tr data-row="${p.id}">
      <td>${statusIcon(p.id)}</td><td>${p.id}</td>
      <td><button data-action="problem" data-id="${p.id}">${esc(p.title)}</button><small>${p.id} · ${label(p)}<span> · ${p.rate==null?'신규':p.rate.toFixed(1)+'%'}</span></small></td>
      <td>${label(p)}</td><td>${level(p.lv)}</td>
      <td>${p.rate==null?'—':p.rate.toFixed(1)+'%'}</td><td>${price(p.fee)}</td><td>${bookmark(p)}</td>
      </tr>`).join('')}</tbody></table>
    ${rows.length?pageControl(pages):emptyState('조건에 맞는 문제가 없어요','다른 검색어를 쓰거나 선택한 필터를 초기화해 보세요.','<button class="btn" data-action="clear">전체 문제 보기</button>')}`;
}
function filterControls() {
  const kind=bank==='coding'?filterButton('type','알고리즘',algorithmOptions):
    filters.type==='programmers'?filterButton('mode','세부 유형',modeOptions):'';
  return `${kind}${filterButton('lv','난이도',levelOptions)}${filterButton('state','풀이 상태',stateOptions)}
    <button class="btn filter save-filter ${filters.bookmarks?'active':''}" aria-label="북마크한 문제만 보기" aria-pressed="${filters.bookmarks}" data-action="bookmarks">${icon('Bookmark',16)}<span>북마크</span></button>`;
}
function refreshTable() {
  const rows=getFiltered();
  $('#problem-count').textContent=fmt(rows.length);
  $$('#type-tabs button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===filters.type)));
  $('#filters').innerHTML=filterControls();
  $('#problem-results').innerHTML=problemRows(rows);
  $('#clear-filters').hidden=!hasFilters();
  if(bank==='problems') window.skillRadar?.reset();
  $('#feature').hidden=!!hasFilters() || filters.page>1;
}
function listPage() {
  const skills=bank==='problems' && window.skillRadar;
  if(skills) {
    banks.problems.recommendations=skills.recommend();
    filters.slide%=banks.problems.recommendations.length;
  }
  const rows=getFiltered();
  return `<div class="container main-grid">
    <div class="bank">
      <div id="feature" ${hasFilters()||filters.page>1?'hidden':''}>${banner()}</div>
      <section class="problem-list" id="problem-list">
        <div class="section-title"><h1>${banks[bank].heading} <span id="problem-count">${rows.length}</span></h1>
          ${bank==='problems'?`<div id="type-tabs" role="group" aria-label="AI 문제 유형">${typeTabs()}</div>`:''}
          <button id="clear-filters" aria-label="필터 초기화" class="reset-filter" data-action="clear" ${hasFilters()?'':'hidden'}>${icon('RotateCcw',14)}<span>초기화</span></button>
          <a class="primary btn new-problem" href="#/${authorRoute()}">${icon('Plus',17)}문제 출제</a></div>
        <div class="tools"><div id="filters">${filterControls()}</div>${searchBox('search',filters.query,'문제 번호 또는 제목 검색')}</div>
        <div id="problem-results">${problemRows(rows)}</div>
      </section>
    </div>
    <aside class="sidebar">${skills?skills.card():''}${statsCard()}${rankingCard()}${communityCard()}</aside>
  </div>`;
}
