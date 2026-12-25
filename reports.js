'use strict';

const Reports=(()=>{
  const {company,applicants,sample,problem}=reportSamples;
  const separator='<i class="rr-dot" aria-hidden="true"></i>';
  const percent=(n,d)=>d?Math.round(n*100/d):0;
  const prettyDate=r=>{
    if(!r.submittedAt)return esc(r.when||'—');
    const d=new Date(r.submittedAt);
    const pad=n=>String(n).padStart(2,'0');
    return `${d.getFullYear()}.${pad(d.getMonth()+1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const panel=inner=>`<div class="rr-track"><i aria-hidden="true"></i><section class="rr-paper rr-main">${inner}</section><i aria-hidden="true"></i></div>`;
  const title=(label,name,caption='')=>`<div class="rr-intro"><div class="rr-label">${label}</div><h1>${esc(name)}</h1>${caption?`<div class="rr-caption">${caption}</div>`:''}</div>`;
  const note=text=>`<p class="rr-note">${icon('Info',15)}<span>${text}</span></p>`;
  function header(activePage){
    const hr=activePage==='interviewer';
    return `<div class="rr-top">
      <div class="rr-nav" role="navigation" aria-label="리포트 메뉴">
        <a href="#/" class="rr-logo" title="Sphinx 홈" aria-label="Sphinx 홈">${mark(40)}<span>Sphinx</span></a>
        <a href="#/report/example" ${hr?'':'aria-current="page"'}>평가 리포트</a>
        <a href="#/interviewer" ${hr?'aria-current="page"':''}>면접관 화면</a>
      </div>
      <a class="rr-jump" href="#/" aria-label="홈으로"><span>홈으로</span><i>${icon('ArrowLeft',18)}</i></a>
    </div>`;
  }

  const axes=['설계','검증','구현','토큰량','이해도','오버엔지니어링'];
  const strengths=[
    '복잡한 조건을 작은 작업으로 나누고 처리 순서를 명확히 정해요.',
    '경계 조건과 실패 사례를 먼저 정리하고 결과를 비교해요.',
    '계획한 풀이를 실제로 동작하는 단계로 구체화해요.',
    '필요한 맥락만 전달해 반복 질문과 토큰 사용을 줄여요.',
    '문제의 목표와 꼭 지켜야 할 조건을 구분해요.',
    '요구사항에 필요한 구조만 남겨 풀이를 간결하게 유지해요.'
  ];
  const gaps=[
    '작업 사이의 의존 관계와 실행 순서가 모호해요.',
    '일반적인 예시 외에 예외 상황을 확인하는 과정이 부족해요.',
    '핵심 아이디어를 실행할 때 필요한 세부 단계가 빠져 있어요.',
    '이미 전달한 배경을 반복해 질문당 토큰 사용량이 많아요.',
    '문제의 핵심 조건과 부가 정보를 구분하는 과정이 부족해요.',
    '요구사항에 없는 기능과 추상화가 풀이를 복잡하게 만들어요.'
  ];
  const rank=v=>v.map((_,i)=>i).sort((a,b)=>v[b]-v[a]);
  const label=(i,high)=>i===3?(high?'토큰 절약':'토큰 과다 사용'):i===5?(high?'간결한 구조':'오버엔지니어링'):axes[i];
  const guide='데모 기준은 설계·검증·구현·이해도 60 이상, 토큰량 2,000 이하, 오버엔지니어링 40 이하예요. 모든 축은 바깥쪽일수록 강점이에요.';


  // Axes are normalized for comparison. Lower token use and less overengineering extend outward.
  const reference=60;
  const amount=(k,value)=>k===3?fmt((100-value)*50):k===5?100-value:value;
  const unit=k=>k===3?'토큰':'/ 100';
  function radar(v,id='personal'){
    const order=[0,1,2,5,3,4];
    const points=order.map((_,i)=>[Math.sin(i*Math.PI/3),-Math.cos(i*Math.PI/3)]);
    const pos=(i,len)=>[150+points[i][0]*len,120+points[i][1]*len].map(n=>n.toFixed(1));
    const polygon=length=>order.map((k,i)=>pos(i,length(k)).join(',')).join(' ');
    const baseline=polygon(()=>reference*.91);
    const actual=polygon(k=>v[k]*.91);
    const clip=`rr-limit-${id}`;
    const details=axes.map((axis,k)=>`${axis} ${amount(k,v[k])}${k===3?' 토큰':''}${v[k]<reference?' 기준 미만':''}`).join(', ');
    // The two contours cancel where they overlap. Clipping to the reference removes all excess.
    return `<svg class="rr-radar" viewBox="0 0 300 240" role="img" aria-label="${esc(details)}">
      <defs><clipPath id="${clip}"><polygon points="${baseline}"/></clipPath></defs>
      ${[1,.8,.4,.2].map(r=>`<polygon points="${polygon(()=>r*91)}" class="rr-ring"/>`).join('')}
      ${order.map((_,i)=>`<path d="M150 120 L${pos(i,91).join(' ')}" stroke="#d9e3e2" stroke-dasharray="3 3"/>`).join('')}
      <path class="rr-deficit" clip-path="url(#${clip})" fill-rule="evenodd" d="M${baseline}Z M${actual}Z"/>
      <polygon points="${actual}" class="rr-shape"/>
      <polygon points="${baseline}" class="rr-baseline"/>
      ${order.map((k,i)=>{
        const [x,y]=pos(i,v[k]*.91),[tx,ty]=pos(i,91);
        return `<circle cx="${x}" cy="${y}" r="4"/><text x="${+tx+Math.sign(points[i][0].toFixed(1))*10}" y="${+ty+(i===0?-16:i===3?17:0)+4}" text-anchor="${i===0||i===3?'middle':i<3?'start':'end'}">${axes[k]}</text>`;
      }).join('')}
    </svg>
    <div class="rr-key"><span>기준선 ${reference}</span><span>기준 미만</span></div>`;
  }
  function highlights(v,compact=false){
    const order=rank(v);
    return [true,false].map(high=>{
      const k=high?order[0]:order.at(-1),second=high?order[1]:order.at(-2);
      return `<div class="rr-trait ${high?'is-strong':'is-weak'}">
        <div><span>${high?'강점':'약점'}</span><b>${label(k,high)}</b>${compact?'':`<i class="rr-dot"></i><b>${label(second,high)}</b>`}</div>
        ${compact?'':`<p>${high?strengths[k]:gaps[k]}</p>`}
      </div>`;
    }).join('');
  }
  function analysisPanel(v,heading,feedback){
    return panel(`<div class="rr-grade"><div class="rr-chart">${radar(v)}</div>
      <div class="rr-insight"><div class="rr-row"><h2>${heading}</h2><small>데모 데이터</small></div>
      ${highlights(v)}</div></div>
      <div class="rr-feedback"><b>${icon('Sparkles',18)} 평가 피드백</b><p>${esc(feedback)}</p></div>`);
  }
  const metric=(label,glyph,num,caption,chart='')=>`<div class="rr-stat"><div class="rr-stat-label">${icon(glyph,18)}${label}</div><strong>${num}</strong><small>${caption}</small>${chart}</div>`;
  const strip=(n,max,num=24)=>`<div class="rr-strip" aria-hidden="true">${Array.from({length:num},(_,i)=>`<i${i<Math.round(n*num/max)?' class="filled"':''}></i>`).join('')}</div>`;
  function stats() {
    const {elapsed,clues,transcript,terminal}=sample;
    const {time,clueCount}=problem;
    return `<section class="rr-stats" aria-label="풀이 통계">
      ${metric('풀이 시간','Clock3',clockText(elapsed),`예상 시간 ${time}분`,strip(elapsed,time*60,38))}
      ${metric('AI 대화','MessagesSquare',`${transcript.length+terminal.length}<em>회</em>`,`라온 채팅 ${transcript.length}회 · CLI ${terminal.length}회`)}
      ${metric('확인한 단서','Lightbulb',`${clues}<em> / ${clueCount}개</em>`,`전체 단서의 ${percent(clues,clueCount)}%`,strip(clues,clueCount,clueCount))}
    </section>`;
  }
  function problemStatement(){
    const block=(heading,value)=>`<h3>${heading}</h3><pre>${esc(value)}</pre>`;
    return `<pre>${esc(problem.question)}</pre>`+
      block('제약 조건',problem.conditions.join('\n'))+block('목표',problem.goal)+block('답안 형식',problem.format);
  }
  function review(){
    const turns=items=>items.map((v,i)=>`<div class="rr-turn"><h3>질문 ${i+1}</h3><pre>${esc(v.text)}</pre><h3>응답</h3><pre>${esc(v.reply)}</pre></div>`).join('');
    const tabs=[
      ['제출 답안',`<pre>${esc(sample.answer)}</pre>`],
      ['문제 설명',problemStatement()],
      [`라온 채팅 (${sample.transcript.length})`,turns(sample.transcript)],
      [`CLI 기록 (${sample.terminal.length})`,turns(sample.terminal)]
    ];
    return `<section class="rr-paper rr-review">
      <div class="rr-tabs" role="group" aria-label="풀이 상세 기록">${tabs.map(([name],i)=>`<button data-rr-tab="${i}" aria-controls="rr-pane-${i}" aria-pressed="${!i}">${name}</button>`).join('')}</div>
      ${tabs.map(([,body],i)=>`<div class="rr-pane" id="rr-pane-${i}" ${i?'hidden':''}>${body}</div>`).join('')}
    </section>`;
  }
  function result(){
    return `<div class="rr-page rr-report">
      ${title([esc(problem.channel),`Lv. ${problem.lv}`,`#${problem.id}`].join(separator),problem.title,`예시 제출 ${separator} ${prettyDate(sample)}`)}
      ${analysisPanel(sample.skills,'나의 역량',sample.feedback)}
      ${note(guide)}
      ${stats()}
      ${review()}
      ${note('역량 차트와 피드백은 미리 준비한 예시입니다. 제출한 답안은 채점하지 않습니다.')}
    </div>`;
  }

  const roster=()=>applicants.filter(a=>a.companyId===company.id);
  const select=(name,id,options)=>`<label class="rr-choice"><select aria-label="${name}" id="${id}">${options.map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('')}</select>${icon('ChevronDown',15)}</label>`;
  // The employer demo contains one shared exercise, with prewritten observations.
  const observations=[
    [
      '눈앞의 화물부터 배정해 두 크레인이 같은 통로를 노릴 때의 우선순위가 빠졌습니다.',
      '화물 배정과 이동을 분리했지만, 길이 막혔을 때 누가 양보할지 정하지 않았습니다.',
      '출구별 순서와 이동 경로를 분리하고, 통로가 겹치면 한 대를 대기시키도록 했습니다.',
      '화물 선택, 경로 예약, 이동 확정을 분리해 한 대가 멈춰도 다른 경로를 유지했습니다.'
    ],[
      '기본 배치만 실행해 두 크레인이 한 턴에 자리를 맞바꾸는 충돌을 놓쳤습니다.',
      '같은 칸에 도착하는 경우는 확인했지만, 서로 길을 막고 계속 기다리는 상황은 빠졌습니다.',
      '동시 진입과 자리 교환을 따로 재현했습니다. 화물 순서가 바뀌는 경우는 확인하지 않았습니다.',
      '동시 진입, 자리 교환, 교착을 각각 재현하고 수정 전후의 출고 순서와 총 턴 수를 비교했습니다.'
    ],[
      '크레인 한 대의 이동만 구현해 다섯 대가 동시에 움직인 뒤의 위치를 갱신하지 못했습니다.',
      '화물 운반과 대기는 구현했지만, 이동이 취소된 크레인의 예약이 다음 턴에도 남았습니다.',
      '다섯 대의 이동 명령을 모아 한 번에 반영했습니다. 대기 후에는 경로 전체를 다시 계산했습니다.',
      '이동 전후의 상태를 분리하고, 충돌한 크레인의 명령만 취소해 나머지 작업을 이어 갔습니다.'
    ],[
      '질문할 때마다 전체 코드와 터미널 배치를 다시 첨부해 같은 입력을 여러 번 전송했습니다.',
      '질문을 경로와 충돌 처리로 나눴지만, 수정할 때마다 이전 실행 로그를 전부 첨부했습니다.',
      '첫 질문에서 공통 조건을 전달한 뒤 문제가 생긴 턴의 좌표와 이동 명령만 추가했습니다.',
      '충돌을 재현하는 두 대의 좌표와 직전 명령만 보내 짧은 대화로 원인을 좁혔습니다.'
    ],[
      '이동 거리를 줄이는 데 집중해 화물마다 지정된 출구와 출고 순서가 있다는 조건을 놓쳤습니다.',
      '출구 순서는 반영했지만 화물을 든 소형 크레인이 다른 화물 위를 지나는 경로를 허용했습니다.',
      '대형과 소형의 이동 제약을 구분했습니다. 출고 순서와 작업 시간이 충돌할 때의 기준은 모호했습니다.',
      '소형 크레인의 적재 상태에 따라 통행 가능 여부를 구분하고, 시간 단축보다 지정 출고 순서를 우선했습니다.'
    ],[
      '고정된 5×5 격자에 범용 지도 변환기와 여러 경로 탐색 전략을 추가해 수정 범위가 커졌습니다.',
      '두 종류의 크레인마다 별도 경로 탐색기를 만들어 같은 충돌 규칙을 두 곳에 작성했습니다.',
      '이동 계산은 공유했지만 이번 문제에서 쓰지 않는 격자 크기 변경 옵션을 남겼습니다.',
      '격자와 이동 명령만으로 상태를 표현하고 크레인별 차이는 통행 조건 한 곳에서 처리했습니다.'
    ]
  ];

  function candidate(a){
    const v=a.profile;
    const indicators=axes.map((name,i)=>{
      const text=observations[i][v[i]>=80?3:v[i]>=55?2:v[i]>=30?1:0];
      return `<section class="rr-evidence${v[i]<reference?' below':''}">
        <div><h3>${name}</h3><b>${amount(i,v[i])} <small>${unit(i)}</small></b></div>
        <p>${text}</p>
      </section>`;
    }).join('');
    return `<article class="rr-person rr-paper" aria-labelledby="name-${a.id}">
      <div class="rr-overview">
        <div class="rr-identity"><span class="rr-initial" aria-hidden="true">${esc(Array.from(a.name)[0])}</span>
          <h2 id="name-${a.id}">${esc(a.name)}</h2><small>#${a.id}</small>
        </div>
        ${radar(v,a.id)}
        <div class="rr-tags">${highlights(v,true)}</div>
      </div>
      <div class="rr-findings">
        <div class="rr-approach"><h3>${icon('Sparkles',16)} 풀이 방식</h3><p>${esc(a.approach)}</p></div>
        <div class="rr-evidence-list">${indicators}</div>
      </div>
    </article>`;
  }
  function records(query='',filter='',order='time'){
    const q=clean(query).replace(/^#/,'');
    const list=roster().filter(c=>(!filter||filter===String(rank(c.profile)[0]))&&clean(`${c.name} ${c.id}`).includes(q));
    if(order==='name')list.sort((a,b)=>a.name.localeCompare(b.name,'ko'));
    if(!list.length)return `<div class="rr-empty rr-paper" data-count="0">${icon('Search',26)}<b>조건에 맞는 지원자가 없어요.</b><button class="rr-btn" data-rr-reset>필터 초기화</button></div>`;
    return `<div class="rr-grid" data-count="${list.length}">${list.map(candidate).join('')}</div>`;
  }
  function interviewer(){
    const task=esc(problem.title);
    const head=`${icon('ShieldCheck',16)} ${company.name} ${separator} 면접관 전용`;
    const options=[['','전체 강점'],...axes.map((_,i)=>[String(i),label(i,true)])];
    const sort=[['time','기본 순서'],['name','이름순']];
    const text='지원자 이름 또는 번호 검색';
    return `<div class="rr-page rr-office rr-list">
      <div class="rr-office-heading"><div><div class="rr-label">${head}</div><h1>지원자 역량 비교</h1></div>
        <div class="rr-context"><div class="rr-task">${icon('FileText',16)} ${task}</div>
          <small>데모 기준 · 일반 항목 ${reference} 이상 · 토큰량 ${amount(3,reference)} 이하 · 오버엔지니어링 ${amount(5,reference)} 이하</small>
        </div>
      </div>
      <section class="rr-directory">
        <div class="rr-tools"><h2>지원자 <span id="rr-total" aria-live="polite">${roster().length}</span></h2>
          <label class="rr-search">${icon('Search',17)}<input type="search" autocomplete="off" id="rr-query" placeholder="${text}" aria-label="${text}" maxlength="80"></label>
          ${select('대표 강점','rr-filter',options)}${select('정렬 순서','rr-order',sort)}
        </div>
        <div id="rr-rows">${records()}</div>
      </section>
      ${note(guide)}
    </div>`;
  }
  function refresh(){
    if(!$('.rr-office'))return;
    $('#rr-rows').innerHTML=records($('#rr-query').value,$('#rr-filter').value,$('#rr-order').value);
    $('#rr-total').textContent=$('#rr-rows [data-count]').dataset.count;
  }
  document.addEventListener('input',e=>{if(e.target.id==='rr-query')refresh();});
  document.addEventListener('change',e=>{if(['rr-filter','rr-order'].includes(e.target.id))refresh();});
  document.addEventListener('click',e=>{
    const tab=e.target.closest('[data-rr-tab]');
    if(tab){
      $$('[data-rr-tab]').forEach(t=>t.setAttribute('aria-pressed',String(t===tab)));
      $$('.rr-pane').forEach(pane=>pane.hidden=pane.id!==tab.getAttribute('aria-controls'));
    }
    if(e.target.closest('[data-rr-reset]')){
      $('#rr-query').value='';
      $('#rr-filter').selectedIndex=0;
      $('#rr-order').selectedIndex=0;
      refresh();
    }
  });
  return {header,result,interviewer};
})();
