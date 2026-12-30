// Use prototype A's mounted workspace, splitters, focus mode and tab navigation.
(() => {
  const {
    caseId,
    author,
    owner,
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
  $('#prompt').setAttribute('aria-label', '내 요청');
  $('#prompt').placeholder = '';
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
      (author
        ? esc(owner) + ' · 완료 · ' + esc(author)
        : '무신사 ' + esc(caseId)) +
      ' · 공개 풀이 재구성　<b>자체 채점 ' +
      score +
      ' / ' +
      maximum +
      '</b></div>';
  $('[data-submit]').remove();
  $$('[data-exit]').forEach((el) => {
    el.removeAttribute('data-exit');
    el.setAttribute('aria-label', '리뷰 나가기');
    el.onclick = () =>
      location.assign(exit || '/prototype/practice?step=result');
  });
  $('.prompter').innerHTML =
    '<nav class="transport" aria-label="장면 이동"><button id="prev">뒤로</button><button id="next">앞으로</button></nav>';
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
  const tone = (m) =>
    ({ '!!': '#008673', '!': '#398151', '?!': '#b86612', '??': '#c33e42' })[
      m
    ] || '#61728c';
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
    if (step.question) return message;
    const text = step.prompt;
    const [start, end] = step.promptHighlight ?? [0, text.length];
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
    thread.classList.toggle('caution', s.mark === '?!' || s.mark === '??');
    const gain = s.gain
      ? '<div class="gain"><strong>구현 시 최대 +' +
        s.gain +
        '점</strong><span>' +
        esc(s.criterion) +
        '</span></div>'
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
        '</p></div>'
      : '';
    $('#comment').innerHTML =
      '<div class="verdict" style="background:' +
      tone(s.mark) +
      '">' +
      esc(s.mark) +
      '</div><h2>' +
      esc(s.title) +
      '</h2>' +
      gain +
      '<p>' +
      esc(s.review) +
      '</p>' +
      better +
      (technical && s.question
        ? '<h3>기술</h3><p>' + esc(technical) + '</p>'
        : '');
    $('#comment').scrollTop = 0;
  }
  function show(i) {
    at = Math.min(steps.length - 1, Math.max(0, i));
    $('#prev').disabled = at === 0;
    $('#next').disabled = at === steps.length - 1;
    thread.innerHTML = steps
      .slice(0, at + 1)
      .map(conversation)
      .join('');
    if (!at) renderLeft('desc');
    else if (!attemptId || steps[at].question)
      renderLeft('files', steps[at].evidence.path);
    explain(steps[at]);
    const msg = $$('.userMsg', thread).at(-1);
    msg.setAttribute('aria-current', 'step');
    const highlight = highlightPrompt(msg, steps[at]);
    const top = msg.getBoundingClientRect().top;
    const offset = highlight.getBoundingClientRect().top - top;
    // 긴 요청도 강조한 문구 위에 앞뒤 맥락을 읽을 공간을 남긴다.
    thread.scrollTop +=
      top -
      thread.getBoundingClientRect().top -
      18 +
      Math.max(0, offset - thread.clientHeight * 0.35);
  }
  $('#prev').onclick = () => show(at - 1);
  $('#next').onclick = () => show(at + 1);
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
        item.mark = n.mark;
        item.title = n.title;
        item.review = n.review;
        item.retry = n.retry;
      }
    }
    explain(steps[at]);
  }
  void loadNotes()
    .catch(() => {})
    .finally(() => {
      if (attemptId) $('#work').removeAttribute('aria-busy');
    });
  const start = Number(new URLSearchParams(location.search).get('step'));
  show(
    Number.isInteger(start) && start >= 1 && start <= steps.length
      ? start - 1
      : 0,
  );
})();
