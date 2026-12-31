// Use prototype A's mounted workspace, splitters, focus mode and tab navigation.
(() => {
  const {
    embedded,
    timeline,
    verdicts,
    maximum = 120,
    attemptId,
    exit,
    icon,
    scores,
    partial,
    technical,
    steps,
    trees,
    blobs,
    score,
    problem: task,
  } = JSON.parse($('#sample').textContent);
  let at = 0;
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
      (partial ? '일부 대화 누락　' : '') +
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
      (verdict ? ' <span>' + esc(verdict.label) + '</span>' : '') +
      '</div><h2>' +
      esc(s.title) +
      '</h2><p>' +
      esc(s.review) +
      '</p>' +
      better +
      (technical && s.question
        ? '<h3>기술</h3><p>' + esc(technical) + '</p>'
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
  function annotate(i) {
    const msg = messages[i];
    const step = steps[i];
    const verdict = verdicts.find((v) => v.mark === step.mark);
    msg.dataset.verdict = verdict?.mark ?? String(i + 1);
    msg.style.setProperty('--verdict', verdict?.color ?? '#59697d');
    msg.classList.toggle('caution', step.mark === '?!' || step.mark === '??');
    msg.setAttribute(
      'aria-label',
      i +
        1 +
        '번째 요청 · ' +
        (verdict?.label ?? step.title) +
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
  function activate(i) {
    if (messages[i].hasAttribute('aria-current')) return;
    messages[at].removeAttribute('aria-current');
    at = i;
    messages[at].setAttribute('aria-current', 'step');
    if (!at) renderLeft('desc');
    else if (!attemptId || steps[at].question)
      renderLeft('files', steps[at].evidence.path);
    explain(steps[at]);
    if (embedded && timeline && window.parent !== window)
      window.parent.postMessage({ activeTurn: at + 1 }, location.origin);
  }

  // 화면 위쪽 1/3을 지나는 요청을 기준으로 삼는다. 긴 답변도 다음 요청까지 같은 해설을 유지한다.
  const readingLine = () =>
    Math.min(thread.clientHeight * 0.33, turns[0].offsetHeight);
  let readingOffset = 0;
  function followReading() {
    if (!thread.clientHeight) return;
    const line = thread.getBoundingClientRect().top + readingLine() + 1;
    let low = 0,
      high = turns.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (turns[mid].getBoundingClientRect().top <= line) low = mid;
      else high = mid;
    }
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
    const focus = messages[i].querySelector('mark') ?? turns[i];
    const viewport = thread.getBoundingClientRect().top;
    const top = turns[i].getBoundingClientRect().top;
    const target = Math.max(
      top - 18,
      focus.getBoundingClientRect().top - readingLine(),
    );
    // 짧은 대화에서도 바로 다음 요청이 기준선을 넘어가지 않도록 한다.
    const next = turns[i + 1]?.getBoundingClientRect().top ?? Infinity;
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
    turns.at(-1).style.minHeight = Math.ceil(height - readingLine()) + 'px';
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
    if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
    else return;
    $('#work').classList.add('stepping');
    e.preventDefault();
  });
  async function loadNotes() {
    if (!attemptId) return;
    const key = 'review:' + attemptId;
    if (sessionStorage.getItem(key) !== 'open') return;
    sessionStorage.removeItem(key);
    if (steps.length < 2) return;
    $('#work').setAttribute('aria-busy', 'true');
    const response = await fetch(
      '/api/v1/attempts/' + attemptId + '/analysis/replay',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: AbortSignal.timeout(45000),
      },
    );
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
      document.addEventListener(event, () => notify('review:pause'), {
        passive: true,
      });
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
        if (i === pos) show(i);
        else if (thread.clientHeight) {
          const from = targetScroll(i);
          thread.scrollTop = from + (targetScroll(i + 1) - from) * (pos - i);
        } else activate(Math.round(pos));
        return;
      }
      const index = steps.findIndex((step) => step.id === event.data?.turn);
      if (index >= 0) show(index);
    });
    if ($('[data-pane="slack"]').offsetWidth) $('[data-pane="slack"]').click();
    notify('review:ready');
  }
  const start = Number(new URLSearchParams(location.search).get('step'));
  show(
    Number.isInteger(start) && start >= 1 && start <= steps.length
      ? start - 1
      : 0,
  );
})();
