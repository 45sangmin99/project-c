const problem = {
  team: '무신사',
  title: '대학교 수강신청 시스템',
  mins: 180,
  desc: '한 자리 남은 강좌에 100명이 동시에 신청해도 한 명만 등록되는 수강신청 서버를 만드세요.',
  sections: [
    {
      title: '수강신청 API',
      items: [
        '대학 IT팀에 합류했습니다. 프런트엔드 팀이 연동할 REST API를 구현하세요. 기획자에게 추가로 질문할 수 없습니다. 명세에 없는 정책은 직접 정하고 근거를 문서화하세요.',
        '학생 목록, 교수 목록, 전체 강좌와 학과별 강좌 목록에서 유효한 ID를 찾을 수 있어야 합니다. 강좌마다 ID, 강좌명, 학점, 정원, 현재 신청 인원과 수업 시간을 제공하세요. 필드명은 자유입니다.',
        '학생이 강좌를 신청하거나 취소하고, 이번 학기 본인의 시간표를 조회할 수 있게 하세요.',
      ],
    },
    {
      title: '동시 요청과 학사 규칙',
      items: [
        '강좌별 정원을 절대 초과할 수 없습니다. 잔여석이 하나일 때 신청 자격이 있는 학생 100명이 동시에 요청하면 정확히 한 명만 성공해야 합니다.',
        '학생 한 명이 신청할 수 있는 학점은 학기당 최대 18학점입니다. 강의 시간이 겹치는 과목은 함께 신청할 수 없습니다.',
        '같은 학생의 중복·동시 요청, 시간표 단위, 인증, 재수강 등 미정인 조건을 어떻게 처리할지 판단하세요. 동시성 제어 방법과 선택 이유를 docs/REQUIREMENTS.md에 적으세요.',
      ],
    },
    {
      title: '구동과 초기 데이터',
      items: [
        'Java, Kotlin, Python, JavaScript 중 하나와 해당 언어의 표준 빌드 도구를 사용하세요. 프레임워크와 DB는 자유롭게 선택할 수 있습니다.',
        '실행 후 1분 안에 데이터를 준비하고 GET /health에 HTTP 200을 반환하세요. 이때 다른 API도 바로 호출할 수 있어야 합니다.',
        '학과 10개, 강좌 500개, 학생 10,000명, 교수 100명 이상을 실행 시 코드로 생성하세요. 현실적인 명칭과 일관된 학사 규칙을 적용하세요. 짧은 이름 목록은 쓸 수 있지만 완성된 레코드를 SQL, CSV, 코드에 미리 저장할 수 없습니다.',
      ],
    },
    {
      title: '제출물 구조',
      items: [
        'src/의 소스 코드와 빌드 설정, 빌드·실행·접속 방법을 적은 README.md를 제출하세요.',
        'docs/REQUIREMENTS.md에 요구사항 해석과 설계 근거를 정리하고, docs/에 각 API의 요청과 응답, 오류별 상태 코드와 메시지를 포함한 명세를 작성하세요.',
        'AGENTS.md 또는 CLAUDE.md에 에이전트 지침을 남기고 prompts/에 사용한 프롬프트 이력을 보관하세요. AI 도구는 자유롭게 선택합니다. 미완성 상태도 제출할 수 있습니다.',
      ],
    },
    {
      title: '평가 안내',
      items: [
        '가장 큰 비중은 빌드와 서버 구동, 헬스 체크, 기본 API의 동작 여부입니다.',
        '다음으로 수강 정원, 학점 제한, 시간 충돌 규칙과 동시 요청 상황에서의 동작을 확인합니다.',
        'AI 활용 과정과 지침, 설계 판단의 근거, 코드 품질, 테스트 범위와 Git 커밋 이력을 평가합니다. AI 활용의 비중이 코드 품질보다 큽니다. 공개한 내용 외에도 추가 평가 요소가 있습니다.',
      ],
    },
  ],
  file: 'PROBLEM.md',
  chat: '시험을 시작합니다. PROBLEM.md를 먼저 읽어 주세요.',
  follow:
    '명세나 제출 절차는 GitHub Discussions에서 질문할 수 있습니다. 응시자 간 협업은 금지됩니다.',
};
const $ = (s, root = document) => root.querySelector(s),
  $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );
const dialog = $('#dialog');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const makeSession = (fresh) => ({
  prompts: [],
  msgs: [],
  output: false,
  done: false,
  draft: '',
  chatDraft: '',
  tab: 'desc',
  file: 'csv',
  active: 'ai',
  focus: false,
  remaining: problem.mins * 60,
  started: Date.now(),
  fresh,
});
let attempt = null;
const profile =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGFyaWEtaGlkZGVuPSJ0cnVlIiB2aWV3Qm94PSIwIDAgNjQgNjQiPjxyZWN0IHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgZmlsbD0iI2IzYzlkYiIvPjxwYXRoIGQ9Ik0wIDMxUTI3IDE5IDY0IDMyVjY0SDAiIGZpbGw9IiNmZmYiIG9wYWNpdHk9Ii4yMiIvPjxjaXJjbGUgY3g9IjQ5IiBjeT0iMTAiIHI9IjEzIiBmaWxsPSJ3aGl0ZSIgb3BhY2l0eT0iLjIzIi8+PHBhdGggZD0iTTE2IDI3UTE2IDcgMzIgOFE0OCA4IDQ4IDI1TDQ3IDM0SDE3WiIgZmlsbD0iIzM1MmYzMyIvPjxwYXRoIGQ9Ik02IDY2UTEwIDQ1IDMyIDQ0UTU0IDQ0IDU4IDY2IiBmaWxsPSIjZjdmNGVjIi8+PHBhdGggZD0iTTI3IDM3djlxNSA2IDEwIDB2LTkiIGZpbGw9IiNlNmEyN2UiLz48ZWxsaXBzZSBjeD0iMzIiIGN5PSIyOSIgcng9IjEzLjMiIHJ5PSIxNS43IiBmaWxsPSIjZmZkMGE3Ii8+PHBhdGggZD0iTTE4IDI5UTE0IDEwIDMyIDEwUTQ5IDkgNDYgMjdRMzQgMjUgMjkgMThRMjYgMjUgMTggMjlaIiBmaWxsPSIjMzUyZjMzIi8+PHBhdGggZD0iTTI2IDI5djJtMTItMnYyIiBzdHJva2U9IiMzOTI3MjgiIHN0cm9rZS13aWR0aD0iMi4yIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjkgMzZxMyAzIDYgMCIgc3Ryb2tlPSIjYWQ1YzU0IiBzdHJva2Utd2lkdGg9IjEuNyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBmaWxsPSJub25lIi8+PC9zdmc+Cg==',
  agentLogo =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgLTQ0LjQ1MiAzNzkuNDg4IDM3OS40ODgiPjxkZWZzPjxsaW5lYXJHcmFkaWVudCBpZD0iZyIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiIHgxPSIyNDMuOTUiIHkxPSIxOTIuMTkiIHgyPSIxMTAuMjMiIHkyPSI3Ni41Ij48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNFMzJFNUUiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwMEM3Q0MiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cGF0aCBmaWxsPSJ1cmwoI2cpIiBkPSJNMTg0Ljk2NyAwLjAwMEwxNzQuNDIxIDgwLjI0NEwxNjkuOTM3IDgwLjI0NEw4OS4yNjcgMjAuMzk1TDYwLjgwMyAyMC4zOTVMNjAuNDgwIDI2LjA4M0wxNzIuNjIwIDEyMC41NzRMMTcyLjY3NCAxMjUuMjcwTDExNy41NTUgMTI1LjQ1M0wwLjUxMSAyMjEuOTM0TDAuMDAwIDIyOC42MjhMMjcuMDk4IDIyOC42MjhMMTY4LjcyNCAxMzIuMDQ0TDE3My4yNTggMTMyLjA0NEwxODIuOTcxIDI5MC41ODNMMTg4LjcwMCAyOTAuNTgzTDE5MS4wMTUgMjkwLjU4M0wxOTYuNzUxIDI5MC41ODNMMjA2LjQ1MSAxMzIuMDQ0TDIxMC45NzcgMTMyLjA0NEwzNTIuNjE5IDIyOC42MjhMMzc5LjQ4OCAyMjguNjI4TDM3OC45NzkgMjIxLjkzNEwyNjEuNzA3IDEyNS4yNzBMMjA2LjQ5NCAxMjUuMDg5TDIwNi41NDkgMTIwLjU3NEwzMTguNzk4IDI2LjAwM0wzMTguNDgzIDIwLjM5NUwyODkuOTE2IDIwLjM5NUwyMDkuMjQzIDgwLjI0NEwyMDUuMjc1IDgwLjI0NEwxOTQuNzMxIDAuMDAwTDE4NC45NjcgMC4wMDBaIi8+PC9zdmc+Cg==',
  colleague =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGFyaWEtaGlkZGVuPSJ0cnVlIiB2aWV3Qm94PSIwIDAgNjQgNjQiPjxyZWN0IHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgZmlsbD0iI2ZmY2ViMiIvPjxwYXRoIGQ9Ik0wIDMxUTI3IDE5IDY0IDMyVjY0SDAiIGZpbGw9IiNmZmYiIG9wYWNpdHk9Ii4yMiIvPjxjaXJjbGUgY3g9IjQ5IiBjeT0iMTAiIHI9IjEzIiBmaWxsPSJ3aGl0ZSIgb3BhY2l0eT0iLjIzIi8+PHBhdGggZD0iTTE2IDI3UTE2IDcgMzIgOFE0OCA4IDQ4IDI1TDUzIDU0SDEwWiIgZmlsbD0iIzM1MmYzMyIvPjxwYXRoIGQ9Ik02IDY2UTEwIDQ1IDMyIDQ0UTU0IDQ0IDU4IDY2IiBmaWxsPSIjODY3N2NhIi8+PHBhdGggZD0iTTI3IDM3djlxNSA2IDEwIDB2LTkiIGZpbGw9IiNlNmEyN2UiLz48ZWxsaXBzZSBjeD0iMzIiIGN5PSIyOSIgcng9IjEzLjMiIHJ5PSIxNS43IiBmaWxsPSIjZmZkMGE3Ii8+PHBhdGggZD0iTTE4IDI5UTE0IDEwIDMyIDEwUTQ5IDkgNDYgMjdRMzQgMjUgMjkgMThRMjYgMjUgMTggMjlaIiBmaWxsPSIjMzUyZjMzIi8+PHBhdGggZD0iTTI2IDI5djJtMTItMnYyIiBzdHJva2U9IiMzOTI3MjgiIHN0cm9rZS13aWR0aD0iMi4yIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjkgMzZxMyAzIDYgMCIgc3Ryb2tlPSIjYWQ1YzU0IiBzdHJva2Utd2lkdGg9IjEuNyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBmaWxsPSJub25lIi8+PC9zdmc+Cg==',
  slackLogo =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PGRlZnM+PC9kZWZzPjxyZWN0IHg9IjEiIHk9IjEiIHdpZHRoPSI2MiIgaGVpZ2h0PSI2MiIgcng9IjE0LjYiIGZpbGw9IndoaXRlIi8+CjxnIGZpbGw9IiMzNmM1ZjAiIHRyYW5zZm9ybT0icm90YXRlKDAgMzIgMzIpIj48cmVjdCB4PSI5IiB5PSIyMC43IiB3aWR0aD0iMjEuNyIgaGVpZ2h0PSI5LjkiIHJ4PSI0Ljk1Ii8+PHBhdGggZD0iTTMwLjcgMTguOGgtNWE1IDUgMCAxIDEgNS01WiIvPjwvZz48ZyBmaWxsPSIjMmViNjdkIiB0cmFuc2Zvcm09InJvdGF0ZSg5MCAzMiAzMikiPjxyZWN0IHg9IjkiIHk9IjIwLjciIHdpZHRoPSIyMS43IiBoZWlnaHQ9IjkuOSIgcng9IjQuOTUiLz48cGF0aCBkPSJNMzAuNyAxOC44aC01YTUgNSAwIDEgMSA1LTVaIi8+PC9nPjxnIGZpbGw9IiNlY2IyMmUiIHRyYW5zZm9ybT0icm90YXRlKDE4MCAzMiAzMikiPjxyZWN0IHg9IjkiIHk9IjIwLjciIHdpZHRoPSIyMS43IiBoZWlnaHQ9IjkuOSIgcng9IjQuOTUiLz48cGF0aCBkPSJNMzAuNyAxOC44aC01YTUgNSAwIDEgMSA1LTVaIi8+PC9nPjxnIGZpbGw9IiNlMDFlNWEiIHRyYW5zZm9ybT0icm90YXRlKDI3MCAzMiAzMikiPjxyZWN0IHg9IjkiIHk9IjIwLjciIHdpZHRoPSIyMS43IiBoZWlnaHQ9IjkuOSIgcng9IjQuOTUiLz48cGF0aCBkPSJNMzAuNyAxOC44aC01YTUgNSAwIDEgMSA1LTVaIi8+PC9nPgo8L3N2Zz4K';
const ease = 'cubic-bezier(.22,1,.36,1)';
const activeAnimations = new WeakMap();
function material(el, delta = 0) {
  if (!el || !el.animate || reduce.matches) return;
  const prev = activeAnimations.get(el);
  const start =
    prev && prev.playState === 'running'
      ? {
          opacity: getComputedStyle(el).opacity,
          transform: getComputedStyle(el).transform,
        }
      : { opacity: 0.57, transform: 'translateY(' + delta + 'px)' };
  prev?.cancel();
  activeAnimations.set(
    el,
    el.animate([start, { opacity: 1, transform: 'translateY(0)' }], {
      duration: 195,
      easing: ease,
    }),
  );
}
// The indicator follows its live presentation value, even when a tab changes mid-flight.
const springs = new WeakMap();
function position(group, animated = true) {
  if (!group?.offsetWidth) return;
  const selected = $(
    'button[aria-pressed="true"],button[aria-selected="true"]',
    group,
  );
  if (!selected) return;
  let state = springs.get(group);
  if (!state) {
    const indicator = document.createElement('span');
    indicator.className = 'indicator';
    indicator.setAttribute('aria-hidden', 'true');
    group.prepend(indicator);
    state = { el: indicator, x: 0, v: 0, w: 0, dw: 0, task: 0 };
    springs.set(group, state);
    animated = false;
  }
  const x = selected.offsetLeft,
    w = selected.offsetWidth;
  if (animated && state.target === x && state.width === w) return;
  state.target = x;
  state.width = w;
  cancelAnimationFrame(state.task);
  function draw() {
    state.el.style.width = w + 'px';
    state.el.style.transform =
      'translate3d(' + state.x + 'px,0,0) scaleX(' + state.w / w + ')';
  }
  function settle() {
    state.x = x;
    state.w = w;
    state.v = state.dw = 0;
    draw();
  }
  if (!animated || reduce.matches) return settle();
  let last = performance.now();
  const tick = (now) => {
    if (!group.isConnected || !group.offsetWidth) return;
    const t = Math.max(0, Math.min(0.04, (now - last) * 0.001));
    last = now;
    const omega = 29,
      k = Math.exp(-omega * t);
    for (const [p, v, z] of [
      ['x', 'v', x],
      ['w', 'dw', w],
    ]) {
      const gap = state[p] - z,
        q = state[v] + omega * gap;
      state[p] = z + (gap + q * t) * k;
      state[v] = (state[v] - omega * q * t) * k;
    }
    if (
      reduce.matches ||
      Math.abs(state.x - x) +
        Math.abs(state.w - w) +
        0.02 * (Math.abs(state.v) + Math.abs(state.dw)) <
        0.16
    )
      return settle();
    draw();
    state.task = requestAnimationFrame(tick);
  };
  state.task = requestAnimationFrame(tick);
}
function renderLeft(tab = attempt.tab, file = attempt.file, animate = false) {
  const d = problem,
    s = attempt;
  s.tab = tab;
  s.file = file;
  $$('#left [data-tab]').forEach((b) => {
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    b.tabIndex = b.dataset.tab === tab ? 0 : -1;
  });
  const panel = $('#left .instructions');
  panel.setAttribute('aria-labelledby', 'tab-' + tab);
  panel.innerHTML = tab === 'files' ? fileTree(d, s) : instructions(d);
  panel.scrollTop = 0;
  position($('.leftTabs .seg'), animate);
  if (animate) material(panel, 4);
}
function slackMessage(text, me, time, file = false) {
  return `<div class="slackMsg"><img class="person" src="${me ? profile : colleague}" alt=""><div><strong>${me ? '나' : '시험 운영팀'}</strong><small>${time}</small><p>${esc(text)}</p>${file ? attach(problem) : ''}</div></div>`;
}
const byAgent = (d, tool = false) =>
  `<div class="row actor"><img src="${agentLogo}" alt=""><strong>RAON</strong>${tool ? `<button class="tool" data-file="csv"><svg class="ic" aria-hidden="true"><use href="#i-circle-check"/></svg> ${d.file} 읽기 완료</button>` : ''}</div>`;
const splitter = (side) =>
  `<div class="grip" data-resize="${side}" role="separator" aria-label="${side === 'left' ? '문제' : 'Slack'} 패널 너비" title="드래그로 너비 조절 · 두 번 클릭하여 복원" aria-orientation="vertical" tabindex="0"></div>`;
function workspaceBody(d, s) {
  return `<div class="worktop">
 <button class="brand" data-exit aria-label="응시 종료"><img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4MCA2NCI+CiAgPHBhdGggZD0iTTEyIDM5QzEyIDI0IDE4IDEgMjQgMUMyOCAxIDM1IDEzIDM0IDE1UTQwIDEzIDQ2IDE1QzQ1IDEzIDUyIDEgNTYgMUM2MiAxIDY4IDI0IDY4IDM5QzY4IDU1IDU3IDYzIDQwIDYzQzIzIDYzIDEyIDU1IDEyIDM5WiIgZmlsbD0iIzA2MDYwNiIvPgogIDxnIGZpbGw9IiNmZmYiPgogICAgPGVsbGlwc2UgY3g9IjI4LjgiIGN5PSI0NCIgcng9IjkuMSIgcnk9IjEwIi8+CiAgICA8ZWxsaXBzZSBjeD0iNTEuMiIgY3k9IjQ0IiByeD0iOS4xIiByeT0iMTAiLz4KICA8L2c+CiAgPGcgZmlsbD0iIzA2MDYwNiI+CiAgICA8ZWxsaXBzZSBjeD0iMzIuMiIgY3k9IjQ4IiByeD0iNC41IiByeT0iNS43Ii8+CiAgICA8ZWxsaXBzZSBjeD0iNDcuOCIgY3k9IjQ4IiByeD0iNC41IiByeT0iNS43Ii8+CiAgPC9nPgo8L3N2Zz4K" alt=""></button>
 <span class="rule"></span><h1>${d.title}</h1>
 <div class="push time row" aria-label="남은 시간"><svg class="ic" aria-hidden="true"><use href="#i-clock"/></svg> <span id="timer"></span></div>
 <button class="agentButton" data-agent aria-expanded="false" aria-controls="agentPanel"><svg class="ic" aria-hidden="true"><use href="#flow-sparkles"/></svg> Agent <svg class="ic" aria-hidden="true"><use href="#flow-chevron-down"/></svg></button><span class="rule"></span><button class="exit" aria-label="나가기" data-exit>나가기</button>
 <button class="primary" data-submit>${s.done ? '제출 내역' : '제출하기'}</button></div>
 <div class="workspace ${s.focus ? 'focusOnly' : ''}" data-active="${s.active}">
 <nav class="mobileWork" aria-label="작업 창 선택"><button data-pane="left">문제·파일</button><button data-pane="ai">RAON</button><button data-pane="slack">Slack</button></nav>
 <section id="left" aria-label="문제와 자료">
 <div class="bar leftTabs"><div class="seg" role="tablist" aria-label="문제와 파일 전환">
 <button id="tab-desc" data-tab="desc" aria-controls="leftContent" role="tab"><svg class="ic" aria-hidden="true"><use href="#i-file-description"/></svg> 문제 설명</button>
 <button id="tab-files" data-tab="files" aria-controls="leftContent" role="tab"><svg class="ic" aria-hidden="true"><use href="#i-folder"/></svg> 디렉터리</button></div></div>
 <div class="instructions" role="tabpanel" tabindex="0" id="leftContent"></div></section>
 ${splitter('left')}
 <section class="ai" aria-label="RAON">
 <div class="bar"><img src="${agentLogo}" alt="">RAON 프롬프트<button class="icon focus-btn push" aria-pressed="${s.focus}" data-focus></button></div>
 <div class="thread" id="aiThread" role="log" aria-label="RAON 대화" aria-live="polite" tabindex="0">
 ${conversationStart(d, s)}${s.prompts.join('')}</div>
 ${
   s.done
     ? `<div class="submitted"><svg class="ic" aria-hidden="true"><use href="#i-circle-check"/></svg> ${d.out} 제출 완료<button class="link push" style="color:var(--st-blue)" data-full-file>파일 보기 <svg class="ic" aria-hidden="true"><use href="#i-chevron-right"/></svg></button></div>`
     : `
 <div class="prompter">
 <div class="shortcuts" ${s.fresh && !s.prompts.length ? 'hidden' : ''}>${suggestions(d)}</div>
 <form class="composer" data-form="ai"><textarea id="prompt" aria-label="RAON 프롬프트" placeholder="RAON에게 작업을 요청하세요" rows="2">${esc(s.draft)}</textarea>
 <div class="row"><button class="icon" type="button" aria-label="자료 첨부" title="자료 첨부" data-ask="file"><svg class="ic" aria-hidden="true"><use href="#i-paperclip"/></svg></button><small>Shift + Enter로 줄바꿈</small>
 <button class="icon send push" aria-label="프롬프트 보내기" ${s.draft.trim() ? '' : 'disabled'}><svg class="ic" aria-hidden="true"><use href="#i-arrow-up"/></svg></button></div></form></div>`
 }
 </section>${splitter('right')}
 <section class="slack" aria-label="Slack"><div class="bar"><img src="${slackLogo}" alt="">Slack</div>
 <div class="channel"><div class="online"><img src="${colleague}" alt=""></div><div class="who"><strong>시험 운영팀</strong><small>${d.team} · AI 코딩 테스트</small></div></div>
 <div class="thread" id="slackThread" role="log" aria-label="담당자 대화" aria-live="polite" tabindex="0">
 <div class="dayline">오늘</div>${slackMessage(d.chat, false, '오전 10:00', true)}${slackMessage(d.follow, false, '오전 10:02')}${s.msgs.join('')}</div>
 ${
   s.done
     ? '<div class="lock">제출이 끝나 대화가 종료됐습니다.</div>'
     : `<form class="composer" data-form="slack">
 <textarea id="chat" rows="2" aria-label="운영팀에 보낼 메시지" placeholder="시험 운영팀 님에게 메시지 보내기">${esc(s.chatDraft)}</textarea>
 <div class="row"><button class="icon" type="button" data-file="csv" title="받은 파일 열기" aria-label="받은 파일 열기"><svg class="ic" aria-hidden="true"><use href="#i-file-spreadsheet"/></svg></button>
 <button class="icon" type="button" data-emoji title="이모지" aria-label="이모지"><svg class="ic" aria-hidden="true"><use href="#i-mood-smile"/></svg></button>
 <button class="icon send push" aria-label="메시지 보내기" ${s.chatDraft.trim() ? '' : 'disabled'}><svg class="ic" aria-hidden="true"><use href="#i-send"/></svg></button></div></form>`
 }</section></div>`;
}
function narrow() {
  return $('#work').clientWidth < 970;
}
function choosePane(pane, move = true) {
  const work = $('.workspace'),
    s = attempt;
  s.active = pane;
  work.dataset.active = pane;
  if (pane !== 'ai' && s.focus) {
    s.focus = false;
    updateFocus();
  }
  $$('[data-pane]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.pane === pane)),
  );
  if (pane === 'left') position($('.leftTabs .seg'), false);
  if (narrow() && move) {
    const field =
      pane === 'left' ? null : $(pane === 'ai' ? '#prompt' : '#chat');
    if (field) syncDraft(field);
    if (pane === 'ai' && s.prompts.length) bottom('#aiThread');
    if (pane === 'slack' && s.msgs.length) bottom('#slackThread');
    material($(pane === 'left' ? '#left' : '.' + pane), 5);
  }
}
function updateFocus() {
  const s = attempt,
    btn = $('[data-focus]'),
    w = $('.workspace');
  w.classList.toggle('focusOnly', s.focus);
  btn.innerHTML = s.focus
    ? '<svg class="ic" aria-hidden="true"><use href="#i-arrows-minimize"/></svg>'
    : '<svg class="ic" aria-hidden="true"><use href="#i-arrows-maximize"/></svg>';
  btn.setAttribute('aria-pressed', String(s.focus));
  btn.title = s.focus ? '세 패널로 돌아가기' : '프롬프트 넓게 보기';
  btn.setAttribute('aria-label', btn.title);
  if (!s.focus) {
    sizePanels();
    position($('.leftTabs .seg'), false);
  }
}
function bottom(selector) {
  const el = $(selector);
  if (el) el.scrollTop = el.scrollHeight;
}
function renderWork() {
  const d = problem,
    s = attempt;
  $('#work').innerHTML = workspaceBody(d, s);
  choosePane(s.active, false);
  renderLeft();
  updateFocus();
  wireGrips();
  $$('textarea').forEach(syncDraft);
  if (s.prompts.length) bottom('#aiThread');
  if (s.msgs.length) bottom('#slackThread');
  updateClock();
}
function seconds(s) {
  return Math.max(
    0,
    s.remaining - (s.started ? Math.floor((Date.now() - s.started) / 1000) : 0),
  );
}
function pause() {
  const s = attempt;
  if (s.started) {
    s.remaining = seconds(s);
    s.started = 0;
  }
}
function syncDraft(field) {
  const s = attempt;
  if (field.id === 'prompt') s.draft = field.value;
  if (field.id === 'chat') s.chatDraft = field.value;
  field.form.querySelector('.send').disabled = !field.value.trim();
  field.style.height = '44px';
  field.style.height = Math.min(120, Math.max(44, field.scrollHeight)) + 'px';
}
const proportions = { left: 0.27, right: 0.26 };
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
let drag = null;
function sizePanels(changing = '', desired) {
  const w = $('.workspace');
  if (!w || !w.clientWidth || narrow() || w.classList.contains('focusOnly'))
    return;
  const width = w.clientWidth,
    minLeft = 268,
    minRight = 260,
    centerMin = 414;
  const min = { left: minLeft, right: minRight },
    free = width - centerMin;
  const first = changing === 'left' ? 'right' : 'left',
    last = first === 'left' ? 'right' : 'left';
  const dim = {};
  dim[first] = clamp(
    Math.round(proportions[first] * width),
    min[first],
    free - min[last],
  );
  dim[last] = clamp(
    changing ? desired : Math.round(proportions[last] * width),
    min[last],
    free - dim[first],
  );
  if (changing) proportions[changing] = dim[changing] / width;
  for (const side of ['left', 'right']) {
    w.style.setProperty('--' + side, dim[side] + 'px');
    const el = $('[data-resize="' + side + '"]');
    el.setAttribute('aria-valuemin', min[side]);
    el.setAttribute(
      'aria-valuemax',
      free - dim[side === 'left' ? 'right' : 'left'],
    );
    el.setAttribute('aria-valuenow', Math.round(dim[side]));
    el.setAttribute(
      'aria-valuetext',
      Math.round((dim[side] / width) * 100) + '%',
    );
  }
  position($('.leftTabs .seg'), false);
}
function resetPanel(side) {
  const root = $('.workspace');
  if (!root) return;
  proportions[side] = side === 'left' ? 0.27 : 0.26;
  sizePanels(side, Math.round(root.clientWidth * proportions[side]));
}
function wireGrips() {
  for (const grip of $$('.grip')) {
    const side = grip.dataset.resize,
      isLeft = side === 'left',
      dir = isLeft ? 1 : -1,
      rail = $(isLeft ? '#left' : '.slack');
    const stop = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      grip.classList.remove('dragging');
      document.body.classList.remove('dragging');
      if (grip.hasPointerCapture(e.pointerId))
        grip.releasePointerCapture(e.pointerId);
    };
    grip.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || drag) return;
      drag = {
        id: e.pointerId,
        x: e.clientX,
        original: rail.clientWidth,
        scale:
          $('.workspace').clientWidth /
          $('.workspace').getBoundingClientRect().width,
      };
      grip.setPointerCapture(e.pointerId);
      grip.focus({ preventScroll: true });
      grip.classList.add('dragging');
      document.body.classList.add('dragging');
      e.preventDefault();
    });
    grip.addEventListener('pointermove', (e) => {
      if (drag?.id === e.pointerId)
        sizePanels(
          side,
          Math.round(drag.original + dir * (e.clientX - drag.x) * drag.scale),
        );
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      grip.addEventListener(event, stop);
    grip.addEventListener('dblclick', () => resetPanel(side));
    grip.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') resetPanel(side);
      else if (e.key === 'Home' || e.key === 'End')
        sizePanels(
          side,
          +grip.getAttribute(
            e.key === 'Home' ? 'aria-valuemin' : 'aria-valuemax',
          ),
        );
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        sizePanels(
          side,
          rail.clientWidth +
            (e.key === 'ArrowLeft' ? -1 : 1) * dir * (e.shiftKey ? 48 : 16),
        );
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
}
function modal(title, contents, actions = '') {
  const lastFocus = document.activeElement?.closest('button');
  const opened = dialog.open;
  dialog.innerHTML = `<header class="between"><h2 id="modalTitle">${esc(title)}</h2><button class="icon close" aria-label="닫기" data-close><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg></button></header>${contents}${actions ? '<div class="row actions">' + actions + '</div>' : ''}`;
  if (!opened) {
    dialog.showModal();
    const rect = lastFocus?.getBoundingClientRect();
    const x = rect?.width
      ? clamp(
          rect.left + rect.width / 2 - (innerWidth - dialog.offsetWidth) / 2,
          0,
          dialog.offsetWidth,
        )
      : dialog.offsetWidth / 2;
    const y = rect?.height
      ? clamp(
          rect.top + rect.height / 2 - (innerHeight - dialog.offsetHeight) / 2,
          0,
          dialog.offsetHeight,
        )
      : dialog.offsetHeight / 2;
    dialog.style.transformOrigin = x + 'px ' + y + 'px';
  } else material($('header', dialog), 3);
  $('.close', dialog).focus({ preventScroll: true });
}
function dismiss() {
  if (dialog.open) dialog.close();
}
dialog.addEventListener('click', (e) => {
  if (e.target !== dialog) return;
  const b = dialog.getBoundingClientRect();
  if (
    e.clientX < b.left ||
    e.clientX > b.right ||
    e.clientY < b.top ||
    e.clientY > b.bottom
  )
    dismiss();
});
function swapTab(tab, focus = false) {
  if (tab === attempt.tab) return;
  renderLeft(tab, attempt.file, true);
  if (focus) $('#tab-' + tab).focus({ preventScroll: true });
}
const root = $('#flow'),
  desk = $('#work');
function notify(event) {
  if (window.parent !== window) {
    window.parent.postMessage(event, location.origin);
    return;
  }
  location.assign(
    event === 'report' ? '/problems/musinsa/result?case=M12' : '/problems',
  );
}
let step = 1,
  mode = 'practice',
  ready = false,
  timerId;
const roles = ['과제 소개', '응시 안내', '평가 기준'];
const modeName = () => (mode === 'exam' ? '시험보기' : '연습모드');
const assessment = [
  [
    '서버 구동과 기본 API',
    '1분 안에 초기 데이터를 만들고 GET /health에 HTTP 200을 반환해야 합니다. 학생·교수·강좌 조회와 수강신청·취소·시간표 조회가 동작해야 합니다.',
  ],
  [
    '학사 규칙과 동시성',
    '정원과 학기당 18학점 제한, 수업 시간 충돌을 검증합니다. 한 자리 남은 강좌에 100명이 동시에 신청하면 한 명만 성공해야 합니다.',
  ],
  [
    'AI 활용과 설계 근거',
    '프롬프트와 에이전트 지침, 설계 결정의 이유, 테스트 범위와 Git 커밋 이력을 확인합니다.',
  ],
];
const submission =
  '소스와 빌드 설정, README.md, AGENTS.md 또는 CLAUDE.md, 요구사항 분석과 API 문서, prompts/의 프롬프트 이력';
const company = `<div class="employer"><img alt="" src="/companies/musinsa.png"><h1>무신사</h1></div>`;
const detail = `<div class="job"><b>AI Native Engineer</b><span><svg class="ic" aria-hidden="true"><use href="#flow-clock"/></svg> 180분</span></div>`;
const back = `<button class="plain" data-page="1"><svg class="ic" aria-hidden="true"><use href="#flow-arrow-left"/></svg> 문제 목록</button>`;
const promptTexts = [
  '동시 신청 100건 중 정확히 한 건만 성공하려면 어떻게 설계해야 할까?',
  'GET /health와 초기화 조건을 정리해 줘.',
  '제출할 파일 목록을 점검해 줘.',
];
function openSettings() {
  if (attempt && !attempt.done) return page(6);
  ready = false;
  step = 2;
  document.body.dataset.step = 2;
  modal(
    '응시 설정',
    `<div class="setup">${company}${detail}
 <p class="project">루키 1기 · 2차 AI 코딩 테스트<br><b>대학교 수강신청 시스템</b></p>
 <small>체험용 화면입니다. 실제 답안은 제출되지 않습니다.</small>
 <fieldset><legend>응시 방식</legend><div class="modes">
 <label><input type="radio" name="mode" value="exam" ${mode === 'exam' ? 'checked' : ''}><span><strong>시험보기</strong><small>감독 환경에서 실전처럼 응시합니다.</small></span></label>
 <label><input type="radio" name="mode" value="practice" ${mode === 'practice' ? 'checked' : ''}><span><strong>연습모드</strong><small>감독 없이 같은 과제를 연습합니다.</small></span></label></div></fieldset>
 <div id="modeHelp"></div><a class="detailLink" href="/problems/musinsa" target="_top">문제 상세 및 풀이 기록</a></div>`,
    '<button class="secondary" data-close>취소</button><button class="primary" data-next>다음 <svg class="ic" aria-hidden="true"><use href="#flow-arrow-right"/></svg></button>',
  );
  syncMode();
  const title = $('#modalTitle');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
function syncMode() {
  $('#modeHelp').innerHTML =
    mode === 'exam'
      ? ready
        ? '<svg class="ic" aria-hidden="true"><use href="#flow-circle-check"/></svg> 감독 환경 준비를 마쳤습니다. (데모)'
        : '<svg class="ic" aria-hidden="true"><use href="#flow-device-desktop"/></svg> 화면 공유와 휴대폰 연결을 시뮬레이션합니다.'
      : '<svg class="ic" aria-hidden="true"><use href="#flow-clock"/></svg> 안내를 읽는 동안에는 시간이 흐르지 않습니다.';
  $('[data-next]').innerHTML =
    mode === 'exam' && !ready
      ? '감독 환경 준비 <svg class="ic" aria-hidden="true"><use href="#flow-arrow-right"/></svg>'
      : '다음 <svg class="ic" aria-hidden="true"><use href="#flow-arrow-right"/></svg>';
}
function guide(n) {
  const screens = [
    `<div class="cover">${company}${detail}<div class="brief"><h2>대학교 수강신청 시스템</h2>
 <p>대학 IT팀의 백엔드 개발자로 수강신청 API를 구현합니다. 남은 자리가 하나인 강좌에 100명이 동시에 신청해도 한 명만 등록돼야 합니다.</p>
 <p class="quiet">전체 명세는 응시를 시작하면 <b>PROBLEM.md</b>에서 확인할 수 있습니다.</p></div></div>`,
    `<div><h1>응시 안내</h1><p class="subtitle">무신사 루키 1기 기출 전형을 기준으로 안내합니다.</p>
 <div class="briefRule"><span><svg class="ic" aria-hidden="true"><use href="#flow-brand-github"/></svg></span><div><h2>시험 전</h2><p>빈 비공개 GitHub 저장소를 만들고 <b>musinsa-rookie</b>를 초대합니다. 저장소 주소를 Google Forms로 제출합니다.</p></div></div>
 <div class="briefRule"><span><svg class="ic" aria-hidden="true"><use href="#flow-clock"/></svg></span><div><h2>시험 중</h2><p>시작과 함께 <b>PROBLEM.md</b>가 공개됩니다. 명세와 제출 절차는 GitHub Discussions에서 질문할 수 있습니다.</p><p>응시자 간 협업은 금지되며 종료 후 커밋은 평가에서 제외됩니다.</p></div></div>
 <small class="disclaimer">이 기출 연습에서는 저장소 생성이나 외부 제출이 필요하지 않습니다.</small></div>`,
    `<div><h1>평가 기준</h1><p class="subtitle">다음 순서로 평가합니다.</p>
 <ol class="weights">${assessment.map(([name, text], i) => `<li><span>${i + 1}</span><div><h2>${name}</h2><p>${text}</p></div></li>`).join('')}</ol>
 <div class="deliver"><b>제출 기록</b><p>${submission}을 함께 제출합니다.</p></div></div>`,
  ];
  return `<section class="guide"><header>${back}<span class="modeHint">${modeName()} · 180분</span></header>
 <div class="guideBody">${screens[n - 3]}</div>
 <footer><button class="plain" data-page="${n - 1}"><svg class="ic" aria-hidden="true"><use href="#flow-chevron-left"/></svg> 이전</button>
 <nav aria-label="응시 안내 단계">${roles.map((name, i) => `<button aria-label="${i + 1}단계 ${name}" data-page="${i + 3}" aria-current="${n === i + 3 ? 'step' : 'false'}"></button>`).join('')}</nav>
 <button class="primary" data-page="${n + 1}">${n === 5 ? '응시 시작' : '다음'} <svg class="ic" aria-hidden="true"><use href="#flow-arrow-right"/></svg></button></footer></section>`;
}
function feedback() {
  return `<div class="feedback"><div class="survey">
 <h1 id="reportTitle" role="status">제출을 마무리하고 있어요</h1><div class="progress"><i></i></div>
 <fieldset><legend>이번 응시는 어땠나요?</legend><div class="stars">${[1, 2, 3, 4, 5].map((v) => `<button data-rate="${v}" aria-label="${v}점"><svg class="ic" aria-hidden="true"><use href="#flow-star"/></svg></button>`).join('')}</div></fieldset>
 <fieldset><legend>체감 난이도</legend><div class="levels">${['쉬웠어요', '적당했어요', '어려웠어요'].map((t) => `<button data-level="${t}">${t}</button>`).join('')}</div></fieldset>
 <label>개선 의견 <small>선택</small><textarea id="memo" placeholder="자유롭게 남겨 주세요" maxlength="400"></textarea></label>
 <button id="viewReport" class="primary" data-report disabled>잠시만 기다려 주세요…</button>
 <small id="feedbackHelp">피드백은 선택 사항이며 외부에 전송되지 않습니다.</small></div></div>`;
}
function page(n) {
  if (n === 2) {
    root.replaceChildren();
    openSettings();
    return;
  }
  if (n === 1) {
    dismiss();
    notify(step === 6 ? 'pause' : 'close');
    return;
  }
  if (![3, 4, 5, 6, 10].includes(n)) return;
  step = n;
  closeAgent();
  dismiss();
  if (n !== 6) desk.replaceChildren();
  root.hidden = n === 6;
  desk.hidden = n !== 6;
  $('#workFrame').hidden = n !== 6;
  document.body.dataset.step = n;
  root.innerHTML = n < 6 ? guide(n) : n === 10 ? feedback() : '';
  if (n === 6) {
    if (!attempt || attempt.done) {
      attempt = makeSession(true);
      attempt.file = 'spec';
    }
    renderWork();
    installAgent();
    resize();
    requestAnimationFrame(fitWorkspace);
  }
  if (n !== 6) {
    const title = $('h1', root);
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }
  if (n === 10) {
    const help = $('#feedbackHelp');
    const hint = help.textContent;
    let editing = false;
    function stopRedirect(event) {
      if (!event.target.closest('button, textarea')) return;
      editing = true;
      clearTimeout(redirectId);
      help.textContent = hint;
    }
    let redirectId;
    const survey = $('.survey');
    for (const event of ['pointerdown', 'focusin', 'input', 'click']) {
      survey.addEventListener(event, stopRedirect);
    }
    clearTimeout(timerId);
    timerId = setTimeout(() => {
      if (step !== 10) return;
      $('#reportTitle').textContent = '제출이 완료됐어요';
      $('.progress').classList.add('complete');
      if (!editing) {
        help.textContent =
          '5초 후 리포트로 이동합니다. 피드백은 작성해도 전송되지 않습니다.';
        redirectId = setTimeout(() => notify('report'), 5000);
      }
      $('#viewReport').disabled = false;
      $('#viewReport').innerHTML =
        '결과 리포트 보기' +
        ' <svg class="ic" aria-hidden="true"><use href="#flow-arrow-right"/></svg>';
    }, 1550);
  }
  window.scrollTo(0, 0);
}

function attach(d) {
  return `<button class="file" data-file="spec"><svg class="ic" aria-hidden="true"><use href="#flow-file-text"/></svg> ${d.file} <svg class="ic" aria-hidden="true"><use href="#flow-eye"/></svg></button>`;
}
function instructions(d) {
  return `<h2>${d.title}</h2><p>${d.desc}</p>${d.sections.map((v, i) => `<details ${i === 0 ? 'open' : ''}><summary>${v.title}</summary>${v.items.map((t) => '<p>' + esc(t) + '</p>').join('')}</details>`).join('')}${attach(d)}`;
}
function fileTree(d, s) {
  const paths = {
    spec: d.file,
    readme: 'README.md',
    prompts: 'prompts/history.md',
  };
  return `<div class="fileTree">${Object.entries(paths)
    .map(
      ([id, k]) =>
        `<button class="fileLine ${s.file === id ? 'picked' : ''}" data-file="${id}"><svg class="ic" aria-hidden="true"><use href="#flow-file-text"/></svg> ${k}</button>`,
    )
    .join('')}</div>
 <div class="previewData">${s.file === 'readme' ? '<h3>README.md</h3><p>서버 빌드와 실행 방법, 접속 주소를 기록하세요.</p>' : s.file === 'prompts' ? '<h3>프롬프트 이력</h3><pre>' + esc((s.log || []).join('\n\n') || '아직 요청이 없습니다.') + '</pre>' : instructions(d).split('<button')[0]}</div>`;
}
function conversationStart(d, s) {
  if (s.prompts.length) return '';
  return `<div class="startPrompt"><img src="${agentLogo}" alt=""><h2>어떤 작업부터 시작할까요?</h2>
 <p>PROBLEM.md를 불러왔어요.</p><button data-ask="0"><svg class="ic" aria-hidden="true"><use href="#flow-list-check"/></svg> 동시 신청 처리 방법 검토하기 <svg class="ic" aria-hidden="true"><use href="#flow-arrow-up-right"/></svg></button>
 <button data-ask="1"><svg class="ic" aria-hidden="true"><use href="#flow-file-text"/></svg> 초기화와 헬스 체크 확인하기 <svg class="ic" aria-hidden="true"><use href="#flow-arrow-up-right"/></svg></button></div>`;
}
function suggestions() {
  return '<button data-ask="1">실행 검증</button><button data-ask="2">제출 기록 점검</button>';
}
function prefill(id) {
  closeAgent();
  choosePane('ai');
  const t = $('#prompt'),
    message = id === 'file' ? '@PROBLEM.md ' : promptTexts[+id];
  if (!t.value.includes(message)) t.value += (t.value ? '\n' : '') + message;
  syncDraft(t);
  t.focus();
}
function send(kind) {
  const ai = kind === 'ai',
    t = ai ? $('#prompt') : $('#chat'),
    message = t.value.trim();
  if (!message || attempt.done) return;
  const reply = /제출|기록|파일/.test(message)
    ? submission + '을 확인하세요.'
    : /초기|health|구동/.test(message)
      ? assessment[0][1]
      : '강좌 행을 먼저 잠근 다음 잔여석 확인과 등록을 같은 트랜잭션으로 처리해 보세요. 남은 자리가 하나일 때 동시에 요청 100건을 보내 등록 건수가 정확히 한 건인지 확인하세요.';
  const pair = ai
    ? `<div class="userMsg">${esc(message)}</div><div class="response">${byAgent(problem)}<p>${reply}</p></div>`
    : slackMessage(message, true, '지금') +
      slackMessage(
        '명세와 제출 절차는 GitHub Discussions에서 문의할 수 있어요. 명세에 없는 정책은 직접 정하고 근거를 기록하세요.',
        false,
        '지금',
      );
  if (ai) {
    $('.startPrompt')?.remove();
    $('.shortcuts').hidden = false;
    attempt.log ??= [];
    attempt.log.push(message);
  }
  const selector = ai ? '#aiThread' : '#slackThread';
  (ai ? attempt.prompts : attempt.msgs).push(pair);
  $(selector).insertAdjacentHTML('beforeend', pair);
  if (ai && attempt.tab === 'files' && attempt.file === 'prompts')
    renderLeft('files', 'prompts');
  t.value = '';
  syncDraft(t);
  bottom(selector);
  material($(selector).lastElementChild, 5);
  t.focus();
}
function installAgent() {
  const panel = document.createElement('aside');
  panel.id = 'agentPanel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Agent');
  panel.innerHTML = `<div class="panelHead"><img src="${agentLogo}" alt="">Agent <button class="icon push" data-agent-close aria-label="닫기"><svg class="ic" aria-hidden="true"><use href="#flow-x"/></svg></button></div>
 <p>아래 항목을 고르면 RAON에 보낼 질문이 작성됩니다.</p>
 ${['동시성 설계 검토', '서버 실행 조건 확인', '제출 기록 점검'].map((t, i) => `<button class="quick" data-ask="${i}">${t}<svg class="ic" aria-hidden="true"><use href="#flow-arrow-up-right"/></svg></button>`).join('')}`;
  panel.insertAdjacentHTML(
    'beforeend',
    '<form class="agentAsk"><input type="text" placeholder="RAON에게 직접 요청" aria-label="Agent 요청" required maxlength="500"><button aria-label="요청 보내기"><svg class="ic" aria-hidden="true"><use href="#flow-arrow-up"/></svg></button></form>',
  );
  desk.append(panel);
  $('.worktop h1').insertAdjacentHTML(
    'afterend',
    `<small class="workMode">${modeName()}</small>`,
  );
}
function positionAgent() {
  const btn = $('[data-agent]'),
    panel = $('#agentPanel');
  if (!btn || !panel) return;
  panel.style.right =
    Math.max(
      12,
      Math.min(
        desk.clientWidth - panel.offsetWidth - 12,
        desk.clientWidth - btn.offsetLeft - btn.offsetWidth,
      ),
    ) + 'px';
}
function closeAgent() {
  const panel = $('#agentPanel');
  if (panel && !panel.hidden) {
    panel.hidden = true;
    $('[data-agent]').setAttribute('aria-expanded', 'false');
  }
}
function toggleAgent() {
  const panel = $('#agentPanel');
  if (!panel.hidden) return closeAgent();
  panel.hidden = false;
  positionAgent();
  $('[data-agent]').setAttribute('aria-expanded', 'true');
  if (!reduce.matches)
    panel.animate(
      [
        { transform: 'translateY(-9px)', opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 },
      ],
      { duration: 165, easing: ease },
    );
}
function finish() {
  pause();
  attempt.done = true;
  page(10);
}
function updateClock() {
  if (!attempt?.started || attempt.done) return;
  const t = seconds(attempt);
  if (!t) return finish();
  if (step === 6)
    $('#timer').textContent = [Math.floor(t / 60), t % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':');
}
setInterval(updateClock, 1000);
function fitWorkspace() {
  if (step === 6) {
    sizePanels();
    position($('.leftTabs .seg'), false);
    positionAgent();
  }
}
function exit() {
  modal(
    '응시를 끝낼까요?',
    '<p>임시로 나가면 작업은 유지되지만 남은 시간은 계속 흐릅니다. 종료하면 예시 리포트를 볼 수 있습니다.</p>',
    '<button class="secondary" data-close>계속 작업</button><button class="secondary" data-page="1">임시로 나가기</button><button class="primary" data-end>응시 종료</button>',
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!e.target.closest('#agentPanel,[data-agent]')) closeAgent();
  if (!b || b.disabled) return;
  const a = b.dataset;
  if ('agent' in a) return toggleAgent();
  if ('agentClose' in a) {
    closeAgent();
    $('[data-agent]').focus();
    return;
  }
  if ('page' in a) return page(+a.page);
  if ('report' in a) return notify('report');
  if ('next' in a) {
    if (mode === 'exam' && !ready) {
      ready = true;
      syncMode();
      return;
    }
    return page(3);
  }
  if ('close' in a) return dismiss();
  if ('rate' in a) {
    const rating = +a.rate;
    $$('[data-rate]').forEach((n) =>
      n.setAttribute('aria-pressed', String(+n.dataset.rate <= rating)),
    );
    return;
  }
  if ('level' in a) {
    $$('[data-level]').forEach((n) =>
      n.setAttribute('aria-pressed', String(n === b)),
    );
    return;
  }
  if (step !== 6) return;
  if ('exit' in a) return exit();
  if ('end' in a) return finish();
  if ('submit' in a) return finish();
  if ('tab' in a) return swapTab(a.tab);
  if ('file' in a) {
    choosePane('left');
    return renderLeft('files', a.file === 'csv' ? 'spec' : a.file, true);
  }
  if ('pane' in a) return choosePane(a.pane);
  if ('focus' in a) {
    attempt.focus = !attempt.focus;
    updateFocus();
    return;
  }
  if ('ask' in a) return prefill(a.ask);
  if ('emoji' in a) {
    const t = $('#chat');
    t.value += '😊';
    syncDraft(t);
    t.focus();
  }
});
dialog.addEventListener('close', () => {
  if (step === 2 && !dialog.open) {
    step = 1;
    document.body.dataset.step = 1;
    notify('close');
  }
});
document.addEventListener('change', (e) => {
  if (e.target.name === 'mode') {
    mode = e.target.value;
    ready = false;
    syncMode();
  }
});
document.addEventListener('input', (e) => {
  if (step === 6 && e.target.matches('textarea')) syncDraft(e.target);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.matches('.agentAsk')) {
    const f = $('.agentAsk input');
    if (!f.value.trim()) return;
    closeAgent();
    choosePane('ai');
    const main = $('#prompt'),
      draft = main.value;
    main.value = f.value;
    send('ai');
    main.value = draft;
    syncDraft(main);
    f.value = '';
    return;
  }
  send(e.target.dataset.form);
});
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented || dialog.open) return;
  if (e.key === 'Escape' && [3, 4, 5].includes(step)) return page(1);
  if (e.key === 'Escape' && $('#agentPanel') && !$('#agentPanel').hidden) {
    closeAgent();
    $('[data-agent]').focus();
    return;
  }
  if (e.target.matches('textarea')) {
    if (e.key === 'Enter' && !e.shiftKey && step === 6) {
      e.preventDefault();
      send(e.target.form.dataset.form);
    }
    return;
  }
  if ([3, 4, 5].includes(step) && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    if (e.key === 'ArrowLeft') page(step - 1);
    else if (step < 5) page(step + 1);
  }
  if (
    step === 6 &&
    e.target.matches('[data-tab]') &&
    ['ArrowLeft', 'ArrowRight'].includes(e.key)
  )
    swapTab(attempt.tab === 'desc' ? 'files' : 'desc', true);
});
function resize() {
  document.body.style.setProperty('--screen', innerHeight + 'px');
  fitWorkspace();
}
window.addEventListener('resize', resize);
resize();
if (location.hash === '#practice') page(6);
else openSettings();
