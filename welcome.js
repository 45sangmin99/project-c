'use strict';

const welcome = (() => {
  const dialog = $('#welcome');
  const seenKey = 'ai-baekjoon:welcome:v1';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let timer;

  function assistant() {
    return `<svg class="wc-bot" viewBox="0 0 174 110" aria-hidden="true">
      <defs>
        <linearGradient id="wc-shell" x2=".3" y2="1">
          <stop stop-color="#82caff"/><stop offset=".42" stop-color="#3996ff"/><stop offset="1" stop-color="#1261eb"/>
        </linearGradient>
        <linearGradient id="wc-glass" x2="0" y2="1"><stop stop-color="#102854"/><stop offset="1" stop-color="#204582"/></linearGradient>
      </defs>
      <g fill="#539fff">
        <path d="M25 14Q27 25 37 26Q27 28 25 39Q23 28 13 26Q23 25 25 14"/>
        <path d="M152 52Q154 65 166 67Q154 69 152 82Q150 69 138 67Q150 65 152 52"/>
        <circle cx="139" cy="23" r="3" fill="#95ceff"/><circle cx="31" cy="75" r="3" fill="#95ceff"/>
      </g>
      <g transform="rotate(-5 87 58)">
        <path d="M87 34V15" stroke="#2876f6" stroke-width="5"/>
        <circle cx="87" cy="13" r="7" fill="url(#wc-shell)"/>
        <rect x="37" y="49" width="100" height="26" rx="11" fill="url(#wc-shell)"/>
        <rect x="44" y="27" width="86" height="69" rx="28" fill="url(#wc-shell)"/>
        <path d="M54 40Q60 30 78 31" fill="none" stroke="#fff" opacity=".55" stroke-width="3" stroke-linecap="round"/>
        <rect x="52" y="39" width="70" height="47" rx="20" fill="url(#wc-glass)" stroke="#99d5ff" stroke-width="2"/>
        <path class="wc-eyes" d="M72 57v8m30-8v8" stroke="#b1f9ff" stroke-width="7" stroke-linecap="round"/>
        <path d="M82 68q5 6 10 0" fill="none" stroke="#b1f9ff" stroke-width="3" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  function card(n,title,detail,scene) {
    return `<section class="wc-card">
      <h2><b>0${n}</b>${title}</h2><p>${detail}</p>
      <div class="wc-scene">${scene}</div>
    </section>`;
  }

  function openScreen(body) {
    dialog.innerHTML = `<div class="wc-wrap">
      <div class="wc-bar">
        <div class="brand">${mark()}AI백준</div>
        <button class="wc-skip">건너뛰기 ${icon('ArrowRight',17)}</button>
      </div>
      ${body}
    </div>`;
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    $('.wc-skip',dialog).onclick = finish;
  }

  function show() {
    // 체험 전용 문제는 실제 문제 목록이나 풀이 기록에 추가하지 않는다.
    const problem = {
      type:'practice', lv:1, title:'사과를 영어로 바꾸기', target:'apple',
      example:'사과를 영어로 바꿔 줘.',
      keys:[/사과/,/영어|영문|잉글리시|english/i],
      rubric:[['영어 단어로 바꾸기',100]]
    };
    const greeting = ['환영합니다!', '함께 ', 'AI 활용 역량', '을 키워볼까요?'];
    openScreen(`
      <div class="wc-body">
        ${assistant()}
        <h1 id="welcome-title" tabindex="-1" autofocus aria-label="${greeting.join('')}"><span aria-hidden="true"></span><br><span aria-hidden="true"></span><em aria-hidden="true"></em><span aria-hidden="true"></span></h1>
        <div class="wc-cards" inert>
          ${card(1,'문제 고르기','아래 문제에서 ‘응시 시작’을 눌러 보세요. 체험에는 토큰이 들지 않아요.',`
            <button class="wc-pick">
              <span>AI 실습 <b>Lv. ${problem.lv}</b></span>
              <strong>${esc(problem.title)}</strong>
              <span>응시 시작 ${icon('ArrowRight',18)}</span>
            </button>`)}
          ${card(2,'프롬프트 작성하기','AI에게 보내는 부탁을 프롬프트라고 해요. 친구에게 말하듯 한 문장만 써 보세요.',`
            <div class="wc-editor" aria-hidden="true">
              <b>${icon('FileTerminal',16)} AI에게 보낼 말</b>
              <i></i><i></i><i></i>
              <span>${icon('Play',14)} 실행</span>
            </div>`)}
          ${card(3,'확인하고 제출하기','AI의 답이 목표와 같으면 제출하고 점수를 확인하세요.',`
            <div class="wc-result" aria-hidden="true">
              <span>목표 출력 <i></i></span><span>실행 결과 <i></i></span>
              <strong>${icon('Check',24)}</strong>
            </div>`)}
        </div>
        <div class="wc-bottom" aria-live="polite"></div>
      </div>`);
    const inside = selector=>$(selector,dialog);
    const cards = $$('.wc-card',dialog);
    const scenes = $$('.wc-scene',dialog);
    const heading = inside('h1');
    const parts = $$('[aria-hidden]',heading);
    const bottom = inside('.wc-bottom');

    // 한글 음절 단위로 입력하고, 문장이 완성된 뒤에만 체험을 연다.
    let count = reduced.matches ? Infinity : 0;
    function type() {
      let left = ++count;
      parts.forEach((part,i)=>{
        part.textContent = greeting[i].slice(0,Math.max(0,left));
        left -= greeting[i].length;
        part.classList.toggle('typing',left<0 && left>=-greeting[i].length);
      });
      if(left<0) timer = setTimeout(type,55);
      else {
        inside('.wc-cards').inert = false;
        inside('.wc-cards').classList.add('is-visible');
        cards[0].classList.add('current');
      }
    }
    type();

    function advance(index,title,subtitle) {
      heading.removeAttribute('aria-label');
      heading.innerHTML = `${title}<small>${subtitle}</small>`;
      cards.forEach((card,i)=>{
        card.classList.toggle('current',i===index);
        if(i<index) {
          card.classList.add('done');
          $('h2 b',card).innerHTML = icon('Check',17);
        }
      });
      const next = index<3 ? $('textarea,button',cards[index]) : inside('.wc-enter');
      next.focus({preventScroll:true});
      (index<3 ? cards[index] : next).scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'});
    }

    inside('.wc-pick').onclick = ()=>{
      scenes[0].innerHTML = `<div class="wc-review wc-word"><b>번역할 단어</b>🍎 사과</div>`;
      $('p',cards[0]).textContent = problem.title;
      $('p',cards[1]).innerHTML = `<strong>“${problem.example}”</strong><br>이렇게 쓰거나 ‘예시 넣기’를 누른 뒤 실행하세요.`;
      scenes[1].innerHTML = `<div class="wc-edit"><label for="wc-text">${icon('FileTerminal',16)} AI에게 보낼 말</label>
        <textarea id="wc-text" maxlength="120" placeholder="여기에 부탁할 말을 써 보세요." aria-describedby="wc-hint"></textarea>
        <div><button class="wc-load">${icon('Lightbulb',16)}예시 넣기</button>
        <button class="wc-run" disabled>${icon('Play',14)}실행</button></div></div>`;
      scenes[1].insertAdjacentHTML('afterend','<span id="wc-hint" role="status"></span>');
      const text = inside('textarea');
      const run = inside('.wc-run');
      text.oninput = ()=>{run.disabled = !text.value.trim();inside('#wc-hint').textContent = '';};
      text.onkeydown = event=>{
        if(event.key==='Enter' && !event.isComposing && !event.shiftKey) {
          event.preventDefault();
          run.click();
        }
      };
      inside('.wc-load').onclick = ()=>{
        text.value = problem.example;
        text.oninput();
        text.focus();
      };
      run.onclick = ()=>runExample(text);
      advance(1,'AI에게 <em>번역을 부탁해 볼까요?</em>','AI에게 보내는 요청을 ‘프롬프트’라고 해요. 아래 예문을 따라 써 보세요.');
    };

    function runExample(text) {
      // 실제 실습과 같은 모의 실행·채점 함수를 쓰되, 응시 기록과 토큰은 건드리지 않는다.
      const session = {answer:text.value,memory:[]};
      const result = mockRun(problem,session);
      if(!result.good) {
        inside('#wc-hint').textContent = /^apple[.!]?$/i.test(result.text)
          ? 'apple은 정답이에요! 이번에는 AI가 답하도록 “사과를 영어로 바꿔 줘”라고 부탁해 보세요.'
          : '무엇을 어떤 언어로 바꿀까요? ‘사과’와 ‘영어’를 넣어 부탁해 보세요.';
        text.focus();
        return;
      }
      scenes[1].innerHTML = `<div class="wc-review"><b>AI에게 보낸 말</b>${esc(result.text)}</div>`;
      $('p',cards[1]).textContent = '작성한 프롬프트로 모의 실행했어요.';
      scenes[2].innerHTML = `<div class="wc-output"><span>목표 출력 <b>${esc(problem.target)}</b></span>
        <span>실행 결과 <b>${esc(result.output)}</b></span>
        <button>제출 및 채점 ${icon('ArrowRight',17)}</button></div>`;
      advance(2,'사과는 영어로 <em>apple!</em>','AI의 답이 목표와 같아요. ‘제출 및 채점’을 눌러 점수를 확인해 보세요.');
      inside('.wc-output button').onclick = ()=>complete(session,result);
    }

    function complete(session,result) {
      const {score} = grade(problem,{...session,runs:[result],used:result.cost});
      scenes[2].innerHTML = `<div class="wc-score">${icon('CircleCheck',30)}${score}점</div>`;
      $('p',cards[2]).textContent = '체험 문제를 해결했어요.';
      bottom.innerHTML = `<button class="wc-enter">배치고사 시작하기 ${icon('ArrowRight',27)}</button>`;
      inside('.wc-enter').onclick = startPlacement;
      inside('.wc-body').classList.add('wc-complete');
      heading.after(bottom);
      advance(3,'이제 <em>테스트를 해볼까요?</em>','5개의 프롬프트를 작성하면 어디서부터 시작하면 좋을지 알려드려요.');
    }
  }

  function startPlacement() {
    openScreen(`<div class="wc-body placement-loading">
      ${assistant()}
      <h1 id="welcome-title" tabindex="-1">문제를 만들고 있어요</h1>
      <progress max="100" value="0" aria-label="배치고사 준비"></progress>
      <strong role="status">0%</strong>
    </div>`);
    $('#welcome-title').focus();
    const questions = [];
    const progress = $('progress',dialog);
    const percent = $('[role=status]',dialog);
    // 한 문항씩 예시를 확정하고, 앞뒤로 이동해도 같은 입력과 초안을 유지한다.
    function prepare() {
      if(questions.length===placementTasks.length) {
        placementExam(questions);
        return;
      }
      const task = placementTasks[questions.length];
      const [input,target] = task.samples[Math.floor(Math.random()*task.samples.length)];
      questions.push({...task,input,target});
      progress.value = Math.round(100*questions.length/placementTasks.length);
      percent.textContent = progress.value+'%';
      timer = setTimeout(prepare,reduced.matches?80:390);
    }
    timer = setTimeout(prepare,reduced.matches?0:250);
  }

  function placementExam(questions) {
    const answers = questions.map(()=>'');
    const size = questions.length;
    function question(index) {
      const q = questions[index];
      const last = index===size-1;
      openScreen(`<div class="placement">
        <div class="pl-top"><b>배치고사</b><span>${index+1} / ${size}</span></div>
        <div class="pl-steps">${questions.map((item,i)=>`<button aria-label="${i+1}번 ${item.title}"
          aria-current="${i===index?'step':'false'}" class="${answers[i].trim()?'filled':''}"></button>`).join('')}</div>
        <section class="pl-panel">
          <h1 id="welcome-title" tabindex="-1">${q.title}</h1>
          <p>${q.task}</p>
          <div class="pl-example">
            <div><b>입력 예시</b>${esc(q.input)}</div>
            ${icon('ArrowRight',22)}
            <div><b>목표 출력</b>${esc(q.target)}</div>
          </div>
          <label for="pl-prompt">${icon('FileTerminal',21)} AI에게 보낼 프롬프트</label>
          <p id="pl-instruction">입력은 자동으로 주어져요. 다른 예시에도 쓸 수 있도록 AI에게 할 일을 설명해 주세요.</p>
          <textarea id="pl-prompt" rows="4" maxlength="1000" aria-describedby="pl-instruction"
            placeholder="여기에 AI에게 할 부탁을 써 보세요."></textarea>
          <div class="pl-actions">
            <button class="pl-prev" ${index?'':'disabled'}>이전</button>
            <button class="pl-skip">${last?'이 문항 건너뛰고 제출':'잘 모르겠어요'}</button>
            <button class="pl-next">${last?'배치고사 제출':'다음 문제'} ${icon('ArrowRight',18)}</button>
          </div>
        </section>
        <p class="pl-note">토큰과 레이팅에 영향을 주지 않아요. 제출한 문장은 이 브라우저에서만 분석해요.</p>
      </div>`);
      $('.wc-skip',dialog).innerHTML = `배치고사 나가기 ${icon('ArrowRight',17)}`;
      const input = $('#pl-prompt');
      const next = $('.pl-next',dialog);
      const skip = $('.pl-skip',dialog);
      input.value = answers[index];
      input.oninput = ()=>{
        answers[index] = input.value;
        next.disabled = !input.value.trim();
        skip.hidden = !next.disabled;
      };
      input.oninput();
      const forward = ()=>last ? placementResult(questions,answers) : question(index+1);
      next.onclick = skip.onclick = forward;
      $('.pl-prev',dialog).onclick = ()=>question(index-1);
      $$('.pl-steps button',dialog).forEach((button,i)=>button.onclick=()=>question(i));
      $('#welcome-title').focus({preventScroll:true});
    }
    question(0);
  }

  function placementResult(questions,answers) {
    const {score,lv,rows} = analyzePlacement(questions,answers);
    const nextSkill = rows.find(row=>row.missing.length);
    const attempted = answers.some(text=>text.trim());
    let suggestion = '다섯 문항의 조건을 모두 충족했어요. 여러 조건을 함께 다루는 문제에 도전해 보세요.';
    if(!attempted) suggestion = '작성한 답이 없어 이번에는 가장 쉬운 레벨을 안내해요. 다시 도전하면 프롬프트를 분석할 수 있어요.';
    else if(nextSkill) suggestion = `먼저 ‘${nextSkill.missing[0]}’ 조건을 프롬프트에 넣는 연습을 해 보세요.`;
    openScreen(`<div class="placement pl-report">
      <div class="pl-top"><b>배치고사 결과</b><span>${attempted?score+' / 100점':'미응시'}</span></div>
      <h1 id="welcome-title" tabindex="-1"><em>Lv. ${lv}</em>부터 시작해 보세요</h1>
      <p>${suggestion}</p>
      <button class="wc-enter">문제 풀러 가기 ${icon('ArrowRight',27)}</button>
      <section class="pl-panel">
        <h2>내 프롬프트 분석</h2>
        <p>문항을 열어 내가 쓴 문장과 확인된 조건을 비교해 보세요.</p>
        ${rows.map((row,i)=>`<details>
          <summary><span>0${i+1}</span>${row.skill}<b>${row.points} / 20점</b>${icon('ChevronDown',17)}</summary>
          <blockquote>${esc(answers[i].trim())||'작성한 프롬프트가 없어요.'}</blockquote>
          ${row.tip?`<p>${row.tip}</p>`:''}
          ${row.met.length?`<p><b>충족</b> ${row.met.join(' · ')}</p>`:''}
          ${row.missing.length?`<p><b>보완</b> ${row.missing.join(' · ')}</p>`:''}
        </details>`).join('')}
        <p class="pl-note">문항별 핵심 표현을 기준으로 계산한 연습용 추천이에요. 같은 뜻의 다른 표현은 놓칠 수 있어요.</p>
      </section>
      <button class="pl-retry">${icon('RotateCcw',16)} 다시 도전하기</button>
    </div>`);
    $('.wc-skip',dialog).hidden = true;
    $('#welcome-title').focus({preventScroll:true});
    $('.pl-retry',dialog).onclick = startPlacement;
    $('.wc-enter',dialog).onclick = ()=>{
      Object.assign(banks.problems.filters,defaults(),{lv:String(lv)});
      finish();
      if(activePage==='problems') render();
    };
  }

  function finish() {
    clearTimeout(timer);
    try { sessionStorage.setItem(seenKey,'1'); } catch {}
    dialog.close();
    dialog.replaceChildren();
    if(location.hash && location.hash!=='#/problems') go('problems');
    else {window.scrollTo(0,0);content.focus({preventScroll:true});}
  }
  dialog.oncancel = event=>{event.preventDefault();finish();};
  function start() {
    // 문제나 커뮤니티로 직접 연결된 링크는 가로채지 않는다.
    if(location.hash && location.hash!=='#/problems') return;
    try { if(sessionStorage.getItem(seenKey)) return; } catch {}
    show();
  }
  return {show,start,startPlacement};
})();
