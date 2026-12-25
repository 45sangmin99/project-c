'use strict';

function icon(name, size = 18, cls = '') {
  return `<svg aria-hidden="true" class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
}

function mark(size = 34) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 40 40">
    <circle cx="20" cy="20" r="20" fill="#101315"/>
    <path d="M30.5 10H16.7a6.7 6.7 0 0 0 0 13.4h5.7a1 1 0 0 1 0 2h-8a5 5 0 0 0-5 5h13.9a6.7 6.7 0 0 0 0-13.4h-5.7a1 1 0 0 1 0-2h7.9a5 5 0 0 0 5-5Z" fill="#5ff4ad"/>
  </svg>`;
}

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const fmt = n => Number(n).toLocaleString('ko-KR');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = s => s.trim().replace(/\s+/g,' ').toLowerCase();
const clockText = n => [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');

function home() {
  return `<div class="home">
    <h1>${mark(50)} Sphinx</h1>
    <nav aria-label="화면 선택">
      <a href="#/report/example">${icon('ChartLine',23)}평가 리포트${icon('ArrowUpRight',18)}</a>
      <a href="#/interviewer">${icon('Users',23)}면접관 화면${icon('ArrowUpRight',18)}</a>
    </nav>
  </div>`;
}

function render() {
  const hash=location.hash;
  const page=hash==='#/report/example'||hash==='#/report' ? 'report'
    : hash==='#/interviewer' ? 'interviewer' : 'home';
  document.body.dataset.page=page;
  document.title=page==='home' ? 'Sphinx' : (page==='report'?'평가 리포트':'면접관 화면')+' · Sphinx';
  const header=$('#site-header');
  header.hidden=page==='home';
  header.innerHTML=header.hidden?'':Reports.header(page);
  const content=$('#content');
  content.innerHTML=page==='home'?home():page==='report'?Reports.result():Reports.interviewer();
  content.focus({preventScroll:true});
  window.scrollTo(0,0);
}

window.addEventListener('hashchange',render);
render();
