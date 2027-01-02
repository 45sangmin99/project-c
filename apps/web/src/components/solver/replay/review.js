// Use prototype A's mounted workspace, splitters, focus mode and tab navigation.
(() => {
  const {
    embedded,
    timeline,
    landingScores,
    verdicts,
    essayLabels,
    maximum = 120,
    attemptId,
    turnReview,
    isTrial,
    exit,
    icon,
    scores,
    partial,
    steps,
    trees,
    blobs,
    score,
    problem: task,
  } = JSON.parse($('#sample').textContent);
  let at = 0;
  const attemptApi =
    '/api/v1/attempts/' + (isTrial ? 'trial/' : '') + attemptId;
  if (isTrial) {
    const hide = () => {
      document.documentElement.hidden = true;
    };
    const leave = () => {
      hide();
      location.replace('/problems/' + task.id);
    };
    const check = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(attemptApi, {
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        if ([401, 403, 404, 410].includes(response.status)) leave();
      } catch {
        // 일시적으로 연결이 끊기면 다음 확인 때 다시 시도한다.
      }
    };
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('sphinx-trial');
    channel?.addEventListener('message', ({ data }) => {
      if (data === attemptId) leave();
    });
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    setInterval(check, 15000);
  }
  document.title = task.title + ' · 풀이 리뷰';
  attempt.done = true;
  $('.worktop h1').textContent = task.title;
  const tool =
    {
      'claude.svg': 'Claude Code',
      'raon.svg': 'RAON',
      'codex.png': 'Codex',
      'antigravity.png': 'Antigravity',
    }[icon] || 'AI';
  const bar = $('.ai .bar');
  const focus = $('[data-focus]');
  bar.replaceChildren(
    Object.assign(document.createElement('img'), {
      src: '/solver/' + icon,
      alt: '',
    }),
    document.createTextNode(tool),
    focus,
  );
  $('.ai').setAttribute('aria-label', tool);
  $('#aiThread').setAttribute('aria-label', '풀이 대화');
  $('[data-pane="ai"]').textContent = tool;
  if (attemptId) $('#tab-files').lastChild.textContent = ' 최종 제출본';
  $('.worktop .time').outerHTML = scores
    ? '<div class="push result">' +
      (partial ? '일부 기록 미확인　' : '') +
      Object.entries(scores)
        .map(([k, v]) => esc(k) + ' ' + esc(v))
        .join('　') +
      '</div>'
    : '<div class="push result">' +
      '풀이 리뷰　<b>' +
      score +
      ' / ' +
      maximum +
      '</b></div>';
  $('[data-submit]').remove();
  $$('[data-exit]').forEach((el) => {
    el.removeAttribute('data-exit');
    el.setAttribute('aria-label', '리뷰 나가기');
    el.onclick = () => {
      if (embedded && window.parent !== window)
        window.parent.postMessage('review:exit', location.origin);
      else location.assign(exit || '/prototype/practice?step=result');
    };
  });
  $('.prompter').remove();
  $('.slack').innerHTML =
    '<div class="bar">풀이 리뷰</div><div class="thread" id="comment" aria-live="polite"></div>';
  $('.slack').setAttribute('aria-label', '풀이 리뷰');
  $('[data-pane="slack"]').textContent = '리뷰';
  const topic =
    '<h2>' +
    esc(task.title) +
    '</h2><p>' +
    esc(task.request) +
    '</p>' +
    task.sections
      .map(
        (s) =>
          '<h3>' +
          esc(s.title) +
          '</h3><ol>' +
          s.items.map((t) => '<li>' + esc(t) + '</li>').join('') +
          '</ol>',
      )
      .join('');
  const name = (p) => p.split('/').at(-1);
  function file(path) {
    const s = steps[at],
      tree = trees[s.evidence.sha];
    const paths = Object.keys(tree);
    const lines = blobs[tree[path]].split('\n');
    const line = path === s.evidence.path ? s.line : 1;
    const box = $('#leftContent');
    box.innerHTML =
      '<div class="fileTree">' +
      paths
        .map(
          (p, i) =>
            '<button class="fileLine ' +
            (p === path ? 'picked' : '') +
            '" data-open="' +
            i +
            '" title="' +
            esc(p) +
            '"><svg class="ic"><use href="#i-file-code"/></svg>' +
            esc(name(p)) +
            '</button>',
        )
        .join('') +
      '</div><div class="path">' +
      esc(path) +
      '</div><pre class="source">' +
      lines
        .map(
          (t, i) =>
            '<span class="' +
            (line === i + 1 ? 'lit' : '') +
            '"><i>' +
            (i + 1) +
            '</i>' +
            esc(t) +
            '</span>',
        )
        .join('') +
      '</pre>';
    $$('[data-open]').forEach((b, i) => (b.onclick = () => file(paths[i])));
    const list = $('.fileTree'),
      pre = $('.source');
    list.scrollTop = $('.picked', list).offsetTop - 45;
    pre.scrollTop = ($('.lit', pre)?.offsetTop ?? 0) - 60;
  }
  renderLeft = function (
    tab = attempt.tab,
    path = steps[at].evidence.path,
    animate = false,
  ) {
    attempt.tab = tab;
    const panel = $('#leftContent');
    $$('[data-tab]').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
      b.tabIndex = b.dataset.tab === tab ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', 'tab-' + tab);
    panel.classList.toggle('files', tab === 'files');
    if (tab === 'files')
      file(
        Object.hasOwn(trees[steps[at].evidence.sha], path)
          ? path
          : steps[at].evidence.path,
      );
    else panel.innerHTML = topic;
    panel.scrollTop = 0;
    position($('.leftTabs .seg'), animate);
  };
  const thread = $('#aiThread');
  // 랜딩의 예시 점수만 표시한다. 일반 풀이 복기에는 점수판을 만들지 않는다.
  function createCounter() {
    const pane = $('.ai');
    pane.classList.add('scoredReplay');
    const counter = document.createElement('div');
    counter.className = 'promptScore';
    counter.setAttribute('role', 'img');
    counter.innerHTML = '<b></b><span></span>';
    const number = $('b', counter);
    const delta = $('span', counter);
    pane.append(counter);
    let frame;
    return (i) => {
      cancelAnimationFrame(frame);
      const { total, change } = landingScores[i];
      counter.setAttribute(
        'aria-label',
        `예시 점수 ${total}점, ${Math.abs(change)}점 ${change > 0 ? '상승' : '하락'}`,
      );
      const mark = steps[i].mark;
      const big = mark === '!!' || mark === '??';
      for (const animation of counter.getAnimations({ subtree: true }))
        animation.cancel();
      counter.dataset.tone = big ? mark : '';
      counter.dataset.direction = change > 0 ? 'up' : 'down';
      delta.textContent = (change > 0 ? '+' : '−') + Math.abs(change);
      number.textContent = total;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      delta.animate(
        [
          { opacity: 0, transform: 'translateY(9px) scale(.6)' },
          {
            opacity: 1,
            transform: 'translateY(-2px) scale(1.2)',
            offset: 0.65,
          },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, delay: big ? 180 : 0, fill: 'backwards' },
      );
      if (!big) {
        number.animate(
          [
            { transform: 'scale(.86)' },
            { transform: 'scale(1.18)' },
            { transform: 'none' },
          ],
          { duration: 230, easing: 'ease-out' },
        );
        return;
      }
      // 미리 계산한 합계를 기준으로 재생하므로 되감거나 노드를 건너뛰어도 중복 가산되지 않는다.
      const start = performance.now() + 230;
      number.textContent = total - change;
      function count(now) {
        const t = Math.min(1, Math.max(0, (now - start) / 1320));
        const points = Math.round(change * t * (2 - t));
        number.textContent = total - change + points;
        if (t < 1) frame = requestAnimationFrame(count);
      }
      frame = requestAnimationFrame(count);
    };
  }
  const updateScore = landingScores && createCounter();
  function highlightPrompt(message, step) {
    if (step.question || !step.promptHighlight) {
      if (message.querySelector('mark')) message.textContent = step.prompt;
      return message;
    }
    const text = step.prompt;
    const [start, end] = step.promptHighlight;
    if (start < 0 || end > text.length || start >= end) return message;
    const mark = document.createElement('mark');
    mark.textContent = text.slice(start, end);
    message.replaceChildren(text.slice(0, start), mark, text.slice(end));
    return mark;
  }
  function conversation(m) {
    return (
      (m.question
        ? '<div class="written-question">' + esc(m.question) + '</div>'
        : '') +
      '<div class="userMsg">' +
      esc(m.prompt) +
      '</div>' +
      (m.replies
        ? '<div class="response">' +
          m.replies.map((t) => '<p class="reply">' + esc(t) + '</p>').join('') +
          '</div>'
        : '')
    );
  }
  function explain(s) {
    // 개인 복기에서는 장면이 열린 뒤 판정이 도착할 수 있다.

    const gain = s.gain
      ? '<div class="gain"><span>' +
        esc(s.criterion) +
        '</span><strong>최대 +' +
        s.gain +
        '점</strong></div>'
      : '';
    const better = s.retry
      ? '<div class="better"><h3>' +
        (s.question
          ? '다음 답안에서는'
          : s.mark === '!?'
            ? '확인해 볼 실험'
            : s.gain
              ? '여기서 한 번 더 물었다면'
              : '이렇게 요청해 보세요') +
        '</h3><p>' +
        esc(s.retry) +
        '</p>' +
        gain +
        '</div>'
      : gain;
    const verdict = verdicts.find(({ mark }) => mark === s.mark);
    $('#comment').innerHTML =
      '<div class="verdict" style="background:' +
      (verdict?.color ?? '#59697d') +
      '">' +
      '<span>' +
      esc(s.mark) +
      '</span>' +
      (verdict
        ? ' <span>' +
          esc(s.question ? essayLabels[s.mark] : verdict.label) +
          '</span>'
        : '') +
      '</div><h2>' +
      esc(s.title) +
      '</h2><p>' +
      esc(s.review) +
      '</p>' +
      (s.gradeEvidence && s.gradeEvidence !== s.review
        ? '<h3>과제 평가에 반영된 근거</h3><p>' + esc(s.gradeEvidence) + '</p>'
        : '') +
      better +
      (s.trace
        ? '<h3>출제와 채점 기록</h3>' +
          s.trace
            .map(
              (line) =>
                '<p style="white-space:pre-line;overflow-wrap:anywhere">' +
                esc(line) +
                '</p>',
            )
            .join('')
        : '');
    $('#comment').scrollTop = 0;
  }
  // 요청과 답변은 한 번만 그린다. 현재 장면이 바뀌어도 스크롤과 텍스트 선택을 유지한다.
  thread.setAttribute('aria-live', 'off');
  thread.innerHTML = steps
    .map((step) => '<div class="reviewTurn">' + conversation(step) + '</div>')
    .join('');
  const turns = Array.from(thread.children);
  const messages = $$('.userMsg', thread);
  const sessionNumbers = [
    ...new Set(steps.map((s) => s.session).filter(Boolean)),
  ];
  let visible = steps.map((_, i) => i);
  let filter = 0;
  const sessionButtons = new Map();
  const boundaries = [];
  function updateSessions() {
    for (const [id, button] of sessionButtons) {
      button.setAttribute('aria-pressed', String(id === filter));
      const current = id && steps[at].session === id;
      if (current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      if (
        current &&
        (button.offsetLeft < button.parentElement.scrollLeft ||
          button.offsetLeft + button.offsetWidth >
            button.parentElement.scrollLeft + button.parentElement.clientWidth)
      )
        button.parentElement.scrollLeft = button.offsetLeft - 12;
    }
  }
  function selectSession(id) {
    filter = id;
    visible = steps.flatMap((s, i) =>
      !filter || s.session === filter ? [i] : [],
    );
    turns.forEach((turn, i) => {
      turn.hidden = !!filter && steps[i].session !== filter;
      turn.style.minHeight = '';
    });
    boundaries.forEach((b) => (b.hidden = !!filter));
    turns[visible.at(-1)].style.minHeight =
      Math.ceil(thread.clientHeight - readingLine()) + 'px';
    updateSessions();
    show(visible.includes(at) ? at : visible[0]);
  }
  if (sessionNumbers.length > 1) {
    const nav = document.createElement('nav');
    nav.className = 'sessionNav';
    nav.setAttribute('aria-label', '복기할 대화 세션');
    for (const id of [0, ...sessionNumbers]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = id ? '세션 ' + id : '전체 흐름';
      button.onclick = () => selectSession(id);
      sessionButtons.set(id, button);
      nav.append(button);
    }
    thread.before(nav);
    const seen = new Set();
    steps.forEach(({ session }, i) => {
      if (i && session === steps[i - 1].session) return;
      const line = document.createElement('div');
      line.className = 'sessionBoundary';
      line.textContent = session
        ? '세션 ' + session + (seen.has(session) ? ' · 복귀' : ' · 시작')
        : '서술형 답안';
      turns[i].prepend(line);
      boundaries.push(line);
      seen.add(session);
    });
  }
  function annotate(i) {
    const msg = messages[i];
    const step = steps[i];
    const verdict = verdicts.find((v) => v.mark === step.mark);
    msg.dataset.verdict = verdict?.mark ?? step.mark;
    msg.style.setProperty('--verdict', verdict?.color ?? '#59697d');
    msg.classList.toggle('caution', step.mark === '?!' || step.mark === '??');
    if (timeline && (step.mark === '!!' || step.mark === '??'))
      msg.classList.add('spotlight');
    msg.setAttribute(
      'aria-label',
      i +
        1 +
        '번째 요청 · ' +
        ((step.question ? essayLabels[step.mark] : verdict?.label) ??
          step.title) +
        ' · ' +
        step.prompt,
    );
    highlightPrompt(msg, step);
  }
  messages.forEach((msg, i) => {
    annotate(i);
    msg.setAttribute('role', 'button');
    msg.tabIndex = 0;
    msg.onclick = () => {
      if (window.getSelection()?.isCollapsed !== false) show(i);
    };
    msg.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        show(i);
      }
    };
  });
  async function loadVerdicts() {
    if (!turnReview || !attemptId || isTrial) return;
    const last = steps.at(-1);
    if (last?.question && last.answerIndex === undefined && last.mark === '…')
      last.pendingVerdict = true;
    let failures = 0;
    const deadline = Date.now() + 195000;
    while (Date.now() < deadline && steps.some((step) => step.pendingVerdict)) {
      try {
        const response = await fetch(attemptApi + '/analysis/replay/turns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          cache: 'no-store',
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw Error();
        const { notes, done, essay, answers } = await response.json();
        steps.forEach((s, i) => {
          const note = answers?.[s.answerIndex];
          if (note) notes.push({ ...note, turn: i + 1 });
        });
        if (essay && last?.question)
          notes.push({ ...essay, turn: steps.length });
        for (const { turn, mark, title, review, retry } of notes) {
          const step = steps[turn - 1];
          if (!step?.pendingVerdict || !verdicts.some((v) => v.mark === mark))
            continue;
          Object.assign(step, {
            mark,
            title,
            review,
            retry,
            pendingVerdict: false,
          });
          annotate(turn - 1);
          if (steps[at] === step) explain(step);
        }
        if (done) break;
        failures = 0;
      } catch {
        if (++failures >= 3) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    steps.forEach((step, i) => {
      if (!step.pendingVerdict) return;
      step.mark = '보류';
      step.title = '이 요청의 판정을 완료하지 못했어요';
      annotate(i);
      if (i === at) explain(step);
    });
  }
  function activate(i) {
    if (messages[i].hasAttribute('aria-current')) return;
    messages[at].removeAttribute('aria-current');
    const changed = steps[at].session !== steps[i].session;
    at = i;
    updateSessions();
    if (
      changed &&
      sessionButtons.size &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      turns[i].animate([{ opacity: 0.55 }, { opacity: 1 }], {
        duration: 200,
        easing: 'ease-out',
      });
    }
    messages[at].setAttribute('aria-current', 'step');
    updateScore?.(i);
    if (!at) renderLeft('desc');
    else if (!attemptId || steps[at].question)
      renderLeft('files', steps[at].evidence.path);
    explain(steps[at]);

    if (embedded && timeline && window.parent !== window)
      window.parent.postMessage({ activeTurn: at + 1 }, location.origin);
  }

  // 화면 위쪽 1/3을 지나는 요청을 기준으로 삼는다. 긴 답변도 다음 요청까지 같은 해설을 유지한다.
  const readingLine = () =>
    Math.min(
      thread.clientHeight * (timeline ? 0.37 : 0.33),
      turns[visible[0]].offsetHeight,
    );
  let driven = false;
  function promptCenter(i) {
    const msg = messages[i];
    const mark = $('mark', msg);
    return mark
      ? mark.offsetTop + mark.offsetHeight / 2
      : Math.min(45, msg.offsetHeight / 2);
  }
  function focusLine(i) {
    return messages[i].offsetTop + promptCenter(i) - thread.scrollTop;
  }
  let readingOffset = 0;
  function followReading() {
    if (!thread.clientHeight || driven) return;
    const line = thread.getBoundingClientRect().top + readingLine() + 1;
    let low = 0,
      high = visible.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      const reached = timeline
        ? focusLine(mid) <= readingLine() + 1
        : turns[visible[mid]].getBoundingClientRect().top <= line;
      if (reached) low = mid;
      else high = mid;
    }
    low = visible[low];
    activate(low);
    const rect = turns[low].getBoundingClientRect();
    readingOffset =
      rect.top >= thread.getBoundingClientRect().top - 1
        ? 0
        : Math.min(1, (line - 1 - rect.top) / rect.height);
  }
  let frame;
  thread.addEventListener(
    'scroll',
    () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        followReading();
      });
    },
    { passive: true },
  );

  function targetScroll(i) {
    if (timeline)
      return Math.max(0, thread.scrollTop + focusLine(i) - readingLine());
    const focus = messages[i].querySelector('mark') ?? turns[i];
    const viewport = thread.getBoundingClientRect().top;
    const top = turns[i].getBoundingClientRect().top;
    const target = Math.max(
      top - 18,
      focus.getBoundingClientRect().top - readingLine(),
    );
    // 짧은 대화에서도 바로 다음 요청이 기준선을 넘어가지 않도록 한다.
    const next =
      turns[visible[visible.indexOf(i) + 1]]?.getBoundingClientRect().top ??
      Infinity;
    return Math.max(
      0,
      thread.scrollTop + Math.min(target, next - readingLine() - 4) - viewport,
    );
  }
  function show(i) {
    if (!steps[i]) return;
    activate(i);
    if (!thread.clientHeight) {
      readingOffset = 0;
      return;
    }
    thread.scrollTop = targetScroll(i);
    if (measured) followReading();
  }
  let measured = false;
  new ResizeObserver(() => {
    // 분할창·모바일 탭 전환으로 줄바꿈이 바뀌면 같은 대화의 읽던 지점을 복원한다.
    const height = thread.clientHeight;
    if (!height) return;
    if (timeline) {
      thread.parentElement.style.setProperty(
        '--score-y',
        thread.offsetTop + readingLine() + 'px',
      );
      for (const [i, msg] of messages.entries()) {
        msg.style.setProperty('--prompt-center', promptCenter(i) + 'px');
      }
      thread.style.setProperty(
        '--lead',
        Math.max(0, readingLine() - promptCenter(0)) + 'px',
      );
      readingOffset = 0;
    }
    turns[visible.at(-1)].style.minHeight =
      Math.ceil(height - readingLine()) + 'px';
    if (!measured || !readingOffset) {
      measured = true;
      show(at);
    } else {
      const rect = turns[at].getBoundingClientRect();
      thread.scrollTop +=
        rect.top +
        readingOffset * rect.height -
        thread.getBoundingClientRect().top -
        readingLine();
    }
    followReading();
  }).observe(thread);
  $('#work').addEventListener('click', (event) => {
    if (event.target.closest('[data-pane="left"]') && attempt.tab === 'files')
      renderLeft('files');
  });
  const restoreFocusRing = () => $('#work').classList.remove('stepping');
  document.addEventListener('focusin', restoreFocusRing);
  document.addEventListener('pointerdown', restoreFocusRing);
  document.addEventListener('keydown', (e) => {
    restoreFocusRing();
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') show(visible[visible.indexOf(at) - 1]);
    else if (e.key === 'ArrowRight') show(visible[visible.indexOf(at) + 1]);
    else return;
    $('#work').classList.add('stepping');
    e.preventDefault();
  });
  async function loadNotes() {
    if (!attemptId) return;
    const key = 'review:' + attemptId;
    if (sessionStorage.getItem(key) !== 'open') return;
    sessionStorage.removeItem(key);
    if (turnReview || steps.length < 2) return;
    $('#work').setAttribute('aria-busy', 'true');
    const response = await fetch(attemptApi + '/analysis/replay', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(isTrial ? { 'X-Sphinx-Trial': '1' } : {}),
      },
      body: '{}',
      cache: 'no-store',
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) return;
    const { notes } = await response.json();
    for (const n of notes) {
      if (Number.isInteger(n.turn) && n.turn >= 1 && n.turn < steps.length) {
        const item = steps[n.turn - 1];
        item.promptHighlight = n.promptHighlight;
        item.mark = n.mark;
        item.title = n.title;
        item.review = n.review;
        item.retry = n.retry;
        annotate(n.turn - 1);
      }
    }
    explain(steps[at]);
  }
  void loadNotes()
    .catch(() => {})
    .finally(() => {
      if (attemptId) $('#work').removeAttribute('aria-busy');
    });
  if (embedded && window.parent !== window) {
    const notify = (event) => window.parent.postMessage(event, location.origin);
    for (const event of ['pointerdown', 'wheel', 'keydown'])
      document.addEventListener(
        event,
        () => {
          driven = false;
          notify('review:pause');
        },
        {
          passive: true,
        },
      );
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent || event.origin !== location.origin)
        return;
      if (timeline && Number.isFinite(event.data?.position)) {
        // 각 대화 길이에 맞춰 연속으로 스크롤하고, 정지 지점은 기존 복기와 같은 위치로 맞춘다.
        const pos = Math.max(
          0,
          Math.min(steps.length - 1, event.data.position - 1),
        );
        const i = Math.floor(pos);
        const selected = event.data.selected;
        driven =
          Number.isInteger(selected) &&
          selected >= 1 &&
          selected <= steps.length;
        if (driven) activate(selected - 1);
        if (i === pos) show(i);
        else if (thread.clientHeight) {
          const from = targetScroll(i);
          thread.scrollTop = from + (targetScroll(i + 1) - from) * (pos - i);
        } else if (!driven) activate(Math.round(pos));
        return;
      }
      const index = steps.findIndex((step) => step.id === event.data?.turn);
      if (index >= 0) show(index);
    });
    const initialPane = $(
      timeline ? '[data-pane="ai"]' : '[data-pane="slack"]',
    );
    if (initialPane.offsetWidth) initialPane.click();
    notify('review:ready');
  }
  const start = Number(new URLSearchParams(location.search).get('step'));
  show(
    Number.isInteger(start) && start >= 1 && start <= steps.length
      ? start - 1
      : 0,
  );
  void loadVerdicts();
})();
