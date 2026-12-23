// The presentation iframe owns one clock. Both calls continue during previews.
window.projectMeeting = (() => {
  const guided = new URLSearchParams(location.search).has('guided');
  const auto = guided || new URLSearchParams(location.search).has('autoplay');
  const channels = [{id:'frontend',name:'프론트엔드'}, {id:'backend',name:'백엔드'}];
  const chat = {
    frontend: [
      [5,'주문 누르고 한참 화면이 안 바뀐다는 피드백이 왔어요.'],
      [10,'저는 와이파이에서 데이터로 넘어갈 때 그랬어요.'],
      [0,'제가 화면 공유할게요. 같이 한번 보죠.']
    ],
    backend: [
      [8,'주문 API에서 안 쓰는 필드 정리 중입니다.'],
      [2,'프론트에서 주문 버튼 두 번 누르는 거 막았죠?'],
      [8,'네. 요청 보내자마자 버튼이 잠겨요.'],
      [2,'그럼 requestId로 중복 검사하는 부분도 뺄 수 있는지 같이 보죠.','server']
    ]
  };
  const calls = [
    [
      [-12,'Lily','주문 버튼 누르고 나서 어떤 화면이 보이는지 볼까요?'],
      [3,'Ben','Alex님, 결제할 때 와이파이 한 번 꺼 보실래요?'],
      [6,'Alex','지금 주문 한 번 눌렀어요. 와이파이 끌게요.'],
      [10,'Lily','버튼만 회색으로 바뀌고 아무것도 안 뜨네요.'],
      [13,'Alex','잠깐만요. 데이터로 다시 연결됐어요.'],
      [16,'Ben','어? 주문 요청이 하나 더 나갔어요. 버튼 다시 누르셨어요?'],
      [19,'Alex','아뇨. 한 번만 눌렀어요. 로그 볼게요.'],
      [24,'Alex','앱이 다시 보낸 거예요. 주문은 한 건만 잡혔어요.'],
      [28,'Lily','그럼 기다리는 동안 주문 처리 중이라고 표시해 주죠.'],
      [36,'Ben','네. 버튼 안에 넣을게요.'],
      [44,'Lily','다시 보낸 요청도 응답이 없으면 어떻게 해요?'],
      [52,'Alex','재시도 처리 때문에 백엔드 잠깐 다녀올게요.'],
      [56,'Lily','그럼 우린 두 번째 요청도 실패한 경우 볼까요?'],
      [61,'Ben','원래는 실패했다고 띄우고 주문 버튼을 다시 켰어요.'],
      [67,'Lily','근데 이미 주문이 됐을 수도 있잖아요.'],
      [72,'Ben','그럼 새 주문 대신 기존 주문 상태를 먼저 조회하죠.'],
      [77,'Lily','좋아요. 버튼은 ‘주문 확인하기’로 바꿀게요.'],
      [83,'Ben','확인 눌렀는데 이미 주문이 있으면 어디로 보내죠?'],
      [89,'Lily','주문 내역 전체보다 방금 주문한 건만 보여 주면 어때요?'],
      [93,'Alex','네. 같은 요청이면 기존 주문 번호를 돌려준대요. 그 번호로 상세 화면 열면 돼요.'],
      [97,'Ben','그럼 제가 주문 번호 받아서 상세 화면 연결할게요.'],
      [101,'Alex','전 응답이 끊겨도 주문이 한 건만 생기는지 테스트할게요.'],
      [105,'Lily','지난주 주문 화면 바꾸고 나서 완료율은 좀 올랐어요?'],
      [111,'Alex','이번 주랑 지난주 로그를 비교해 볼게요.'],
      [116,'Ben','주문은 늘었는데 신규 가입은 비슷해 보였어요.'],
      [122,'Lily','가입 전에 배송비를 보여 주는 기능도 같이 넣었잖아요.'],
      [128,'Alex','그걸 실제로 써 본 사람은 얼마나 되죠?'],
      [134,'Ben','상품 페이지에서 배송지 입력을 눌러야 보여요.'],
      [140,'Alex','미리 본 쪽은 12%가 가입했어요. 안 본 쪽은 4%고요.'],
      [146,'Lily','어차피 살 생각 있는 사람만 눌러 본 거 아닐까요?'],
      [151,'Ben','그럴 수도 있겠네요. 가입 직전엔 뭘 했는지 볼까요?'],
      [157,'Alex','배송비를 본 다음에 장바구니에 담는 흐름이 제일 많아요.'],
      [162,'Lily','그러면 가격 바로 밑에 배송비 확인 버튼을 보여 볼까요?'],
      [168,'Alex','좋아요. 처음 온 사람 절반에게만 보여 주고 가입률을 비교하죠.'],
      [174,'Ben','제가 노출 로그까지 넣을게요. 다음 주에 결과 같이 봐요.']
    ],
    [
      [7,'Chris','주문 요청에 requestId가 아직 필수네요.'],
      [13,'Ryan','그거 중복 주문 막으려고 넣은 거죠?'],
      [19,'Chris','네. 근데 이제 버튼을 두 번 누를 수가 없잖아요.'],
      [24,'Ryan','그럼 이번에 requestId 검사 빼도 되겠네요.'],
      [30,'Chris','클라이언트에서도 안 보내도록 얘기해야겠네요.'],
      [34,'Ryan','일단 서버에서 필수 조건부터 풀죠.'],
      [38,'Chris','그럼 같은 상품을 두 번 주문하면 각각 새 주문으로 잡혀요.'],
      [45,'Ryan','네. 버튼을 다시 눌렀으면 의도한 거니까요.'],
      [52,'Chris','잠깐만요. 지난주에 추가된 테스트 하나가 깨지는데요.'],
      [57,'Alex','그거 지난주에 주문이 두 건 생겨서 넣은 테스트 아닌가요?'],
      [62,'Alex','서버는 저장했는데 응답만 끊기면 앱이 자동으로 다시 보내요. requestId 없이도 그걸 구분할 수 있어요?'],
      [68,'Ryan','아, 버튼 두 번 누르는 경우만 생각했어요. 그건 구분 못 해요.'],
      [73,'Chris','테스트도 응답이 끊기는 경우네요. 그럼 검사는 유지할게요.'],
      [78,'Alex','같은 ID로 다시 보내면 원래 주문 번호가 오죠?'],
      [81,'Chris','네. 새로 만들지 않고 첫 번째 주문 번호를 그대로 줘요.'],
      [88,'Ryan','API 문서에 재시도 예시도 넣어 둘게요.']
    ]
  ];
  // Times are in seconds within each room. An empty question is a proactive alert.
  const project = [
    [20,'방금 주문 두 건 들어갔어?','주문은 한 건이에요. 10초 뒤 앱이 자동으로 다시 보냈지만 같은 requestId라서 서버가 기존 주문을 돌려줬어요.','trace'],
    [27,'','백엔드에서 방금 이 검사를 빼자는 얘기가 나왔어요. 그러면 지금처럼 재시도할 때 주문이 두 건 생길 수 있어요.'],
    [34,'왜 빼려고 해?','버튼을 잠그면 중복 주문이 안 생긴다고 봤어요. 자동 재시도 얘기는 아직 안 나왔어요.'],
    [39,'지난주에도 같은 문제였지?','네. 그땐 재시도할 때마다 새 ID가 붙어서 서버가 다른 주문으로 처리했어요.','issue'],
    [46,'그때 내가 바꾼 코드 보여줘.','PR #147에서 ID를 한 번만 만들도록 바꿨어요. 서버에서도 이 값을 확인해야 중복을 막을 수 있어요.','diff'],
    [77,'','백엔드에서 검사를 유지하기로 했어요. 프론트의 재시도 코드는 그대로 써도 돼요.',undefined,'server'],
    [85,'','프론트는 재시도까지 실패하면 ‘주문 확인하기’를 보여주기로 했어요. 지금은 주문을 찾은 뒤 어느 화면을 열지 논의 중이에요.'],
    [103,'','Ben은 주문 상세 연결을 맡았어요. Alex님은 중복 주문 테스트를 맡았어요.',undefined,'test'],
    [111,'이번 주 주문 완료율은 지난주보다 어때?','결제를 시작한 사람 중 주문을 마친 비율이 72%에서 80%로 올랐어요.','orders'],
    [120,'신규 방문자의 가입 전환율도 올랐어?','두 주 모두 6%예요. 이번 주 랜딩에 처음 들어온 1만 명 중 600명이 당일 가입했어요.','signup'],
    [130,'가입 전에 배송비를 미리 봤는지로 나눠 줘.','미리 본 그룹의 가입률이 3배예요. 하지만 방문자 4명 중 3명은 이 기능을 쓰지 않았어요.','cohort'],
    [143,'실제 가입자 중엔 몇 명이 봤어?','600명 중 300명이 가입 전에 배송비를 확인했어요. 전체 방문자의 25%가 가입자의 절반을 차지해요.','paths'],
    [153,'그럼 우리 서비스의 아하 모먼트가 뭘까?','살 물건을 담기 전에 배송비까지 알고 총액을 확인하는 순간이 후보예요. 원래 구매 의향이 높았을 수도 있어요.','journey'],
    [165,'버튼을 더 잘 보이게 하면 가입이 늘까?','신규 방문자를 무작위로 나눠서 절반에게만 가격 옆에 버튼을 보여 주세요. 두 그룹의 당일 가입률을 비교하면 돼요.','experiment'],
    [173,'','다음 주에 두 그룹의 가입률을 비교할게요. Ben이 버튼 노출 로그를 맡았어요.']
  ];
  const travel = [
    [0,'','제주 여행 회의에 합류했어요. 첫날은 함덕으로 정했고 지금은 차와 숙소를 고르고 있어요.'],
    [9,'우리 첫날에 우도 가기로 하지 않았어?','Ryan이 오후 2시에 도착한대요. 다 같이 가려고 우도를 둘째 날 아침으로 옮겼어요.'],
    [21,'차는 왜 7인승이야?','다섯 명이 타고 Ryan의 큰 캐리어도 실어야 해요. Ben이 7인승으로 다시 알아보고 있어요.'],
    [28,'각자 일정 보고 만날 시간 맞춰 줘.','서버 에이전트가 각자의 개인 에이전트에 합류 가능한 시간을 요청했어요.'],
    [38,'','오후 2시 반이면 모두 만날 수 있어요. Ben이 먼저 차를 받고 Ryan이 짐을 찾으면 공항에서 모여요.'],
    [46,'내가 챙길 건 뭐야?','Chris가 함덕에서 성산항까지 걸리는 시간을 물었어요. 배 시간을 정하려면 출발 시각부터 확인해야 해요.'],
    [57,'지금까지 누가 뭘 맡았어?','Ben은 렌터카를 알아보고 Lily는 숙소 두 곳을 비교해요. Alex님은 성산항까지 가는 길을 맡았어요.'],
    [68,'출발 시간도 기록됐어?','네. 둘째 날 오전 8시 숙소 출발로 회의록에 반영했어요.'],
    [79,'숙소 두 곳을 다섯 명 기준으로 비교해 줘.','바다집은 1인당 4만 원이고 돌담집은 4만 4천 원이에요. 주차비는 아직 빠져 있어요.','stay'],
    [90,'주차비까지 합치면?','바다집은 외부 주차비 3만 원을 더하면 23만 원이에요. 무료 주차인 돌담집이 총 1만 원 저렴해요.','parking'],
    [98,'아침 일정까지 생각하면 어디가 나아?','돌담집은 바로 앞에 주차할 수 있어요. 아침 8시 출발에 맞춰 짐 싣기도 편해요.'],
    [110,'','돌담집이 4표로 결정됐어요. 숙소 예약은 Lily에게 배정했어요.'],
    [114,'못 온 친구한테 보낼 내용만 정리해 줘.','첫날 오후 2시 반 공항에서 만나 함덕 돌담집으로 가요. 숙박비는 1인 4만 4천 원. 다음 날 오전 8시에 우도로 출발해요.']
  ];
  // Illustrative snapshots only. Each conversion count uses unique visitors.
  const sources={
    trace:['주문 #381 · 요청 기록','POST /orders  ·  requestId 7F2',['00:12:06　주문 #381 저장 · 응답 유실','00:12:16　재시도 → 기존 주문 #381 반환']],
    issue:['지난주 주문 회의 · Chris 09:41','Chris  ·  09:41',['“저장은 끝났는데 응답이 끊겼어요. 앱이 자동으로 다시 보낸 거예요.”']],
    diff:['PR #147 · 변경 내역','checkout.ts  /  Alex',['− retry(() => order(newId()))','+ const id = newId()','+ retry(() => order(id))']],
    orders:['결제 시작 → 주문 완료','사용자 로그 · 예시',['지난주   720 / 1,000    72%','이번 주   880 / 1,100    80%','전주 대비   +8%p']],
    signup:['첫 방문 → 당일 가입','사용자 로그 · 예시',['지난주   540 / 9,000    6%','이번 주   600 / 10,000   6%']],
    cohort:['배송비 미리 보기 · 가입률','이번 주 첫 방문자 10,000명 · 예시',['경험      300 / 2,500    12%','미경험   300 / 7,500     4%']],
    paths:['가입자 600명 · 행동 로그','가입 전 배송비 조회 · 예시',['조회 후 가입   300명   50%','조회 없이 가입   300명   50%']],
    journey:['가입 전 경로 보기','배송비를 본 가입자 300명 · 예시',['배송비 → 장바구니 → 가입   186명','배송비 → 바로 가입   78명','기타 경로   36명']],
    experiment:['실험 초안 · 버튼 위치','측정 지표  /  당일 가입률',['A   50%   기존 배송지 입력 화면','B   50%   상품 가격 바로 아래']],
    stay:['함덕 숙소 · 1박','숙박비  /  5명',['바다집   200,000원','돌담집   220,000원']],
    parking:['주차비 포함 · 1박','숙박비 + 주차비',['바다집   200,000 + 30,000원','돌담집   220,000 + 0원']]
  };
  function evidence(React,answer){
    const el=React.createElement;
    if(answer.source==='diff')return window.projectCommit(React,'retry',answer.expanded,'diff');
    const [title,subtitle,lines]=sources[answer.source];
    return el('details',{className:'demo-source',open:answer.expanded},
      el('summary',{'data-source':answer.source},title),
      answer.source!=='issue' && el('small',null,subtitle),
      ...lines.map(line=>el('div',{key:line},line)));
  }
  const start = Date.now();
  let time = 0;
  const listeners = new Set();
  const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const snapshot = () => time;
  const feeds = channels.map(({name},i) => ({
    title:name, questions:['지금까지 회의 요약해 줘','내 얘기 나왔어?'],
    read(){
      const t = auto ? Math.min(time,180) : (Date.now()-start)/1000;
      return {time:elapsedLabel(720+Math.floor(t)), rows:calls[i].filter(([at])=>at<=t).map(([at,who,line])=>{
        const caption=guided?line:line.slice(0,1+Math.floor((t-at)*15));
        return [who,caption,elapsedLabel(720+at),caption.length<line.length];
      })};
    }
  }));
  window.roomFeeds['room-12']=feeds[0];
  function dialogue(script,t){
    let draft='';
    const turns=[];
    for(const item of script){
      const [at,question,text,source,ref]=item;
      const commit=ref;
      if(t>=at) turns.push({question,answer:{text,source,expanded:t>=at+3 && ((source==='diff' && t<55) || (source==='trace' && t<30) || (source==='issue' && t<44)),commit}});
      else if(question && t>=at-2) draft=guided?question:question.slice(0,Math.ceil(question.length*(t-at+2)/2));
    }
    return {turns,draft};
  }
  function useRoom(React,id,tabs,voice){
    const t=React.useSyncExternalStore(subscribe,snapshot);
    const projectRoom=id==='room-12';
    const connected=t>=55 && t<92 ? 1 : 0;
    const preview=t>=30 && t<84 ? 1 : 0;
    const call=projectRoom?(t<4.6?null:'voice-'+connected):'meeting';
    React.useLayoutEffect(()=>{
      if(!auto)return;
      voice.join(call);
      if(projectRoom)tabs.setChannel(channels[preview]);
    },[id,call,preview]);
    if(!auto)return null;
    const feed=projectRoom?feeds[preview]:window.roomFeeds['room-6'];
    const status=projectRoom && !call ? '프론트엔드 미리보기' : projectRoom ? channels[connected].name+' 음성 연결 중'+
      (connected!==preview?' · '+channels[preview].name+' 미리보기':'') : '';
    return {feed,status,...(projectRoom?dialogue(project,t):dialogue(travel,t-180))};
  }
  // Anchor the pointer to the same controls used by the interactive room.
  // Do not dispatch DOM clicks: scripted messages must stay inside the demo.
  function showActions(){
    const pointer=document.createElement('div');
    pointer.className='demo-pointer visible';
    pointer.style.transform='translate('+innerWidth*.52+'px,'+innerHeight*.6+'px)';
    pointer.setAttribute('aria-hidden','true');
    pointer.innerHTML='<svg width="28" height="34" viewBox="0 0 28 34"><path d="M2 2 L24 19 L14 20 L20 30 L14 32 L9 22 L2 29 Z" stroke="white" stroke-width="2" stroke-linejoin="round" fill="#171726"/></svg>';
    document.body.append(pointer);
    const actions=[
      [2.4,'.room-link[title="프로젝트 회의 서버 입장"]'],
      [4.6,'.voice-channel','프론트엔드'],
      [178,'a.server-home'],
      [180,'.room-link[title="제주 여행 서버 입장"]'],
      [30,'.server-row:not(.voice-channel)','백엔드'],
      [55,'.voice-channel','백엔드'],
      [84,'.server-row:not(.voice-channel)','프론트엔드'],
      [92,'.voice-channel','프론트엔드'],
      [185,'button.open-screen'],
      [205,'.stream-close'],
      [230,'[data-tab="doc-0"]'],
      [282,'.dd-vote','돌담집'],
      [52,'.ai-log .commit-content pre',null,true],
      [138,'.dd-chart',null,true],
      [215,'.dd-list',null,true],
      [275,'.dd-choice.selected',null,true]
    ];
    for(const [script,base] of [[project,0],[travel,180]]){
      for(const [at,question,,source] of script){
        if(source)actions.push([base+at+3,'[data-source="'+source+'"]']);
        if(question)actions.push([base+at-2,'.ai-bottom textarea'],[base+at,'.ai-bottom .composer-send']);
      }
    }
    // Follow the discussion during longer listening intervals without clicking.
    for(const at of [6,10,16,24,59,68,74,95,101,140,218,246,283,298]){
      actions.push([at,'.room-transcript',null,true]);
    }
    for(const at of [27,80,88,118,159,193,223,276]){
      actions.push([at,'.ai-log',null,true]);
    }
    actions.sort((a,b)=>a[0]-b[0]);
    function find(selector,label){
      return Array.from(document.querySelectorAll(selector)).find(el=>
        el.offsetWidth && (!label || el.innerText.trim().startsWith(label)));
    }
    function move(node,reading,at){
      const rect=node.getBoundingClientRect();
      const x=rect.left+rect.width*(reading ? .79 : .5);
      const y=Math.min(innerHeight-38,rect.top+rect.height*(reading ? .54+(at%4)*.06 : .55));
      pointer.style.transform='translate('+x+'px,'+y+'px)';
    }
    if(guided){
      // Resolve against the current screen, before a route or panel can change.
      const focus={
        27:'.room-identity',62:'.room-transcript',
        68:'.room-transcript',74:'.room-transcript',727:'.room-identity',81:'.room-transcript',
        85:'.room-identity',93:'.room-transcript',97:'.room-transcript',103:'.room-identity',
        105:'.room-transcript',146:'.dd-chart',157:'.dd-line',173:'.dd-note',
        174:'.room-transcript',211:'.dd-agent',218:'.dd-list',244:'.dd-note',
        281:'.dd-choice.selected',288:'.dd-vote.selected',290:'.dd-note',
        291:'[data-tab="doc-0"]',300:'.ai-turn:last-child'
      };
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      return async at=>{
        const action=actions.find(([stamp])=>stamp===at);
        let node=action && find(action[1],action[2]);
        const reading=!node || action[3];
        node ||= find(focus[at] || '.room-transcript') || find('.ai-log');
        if(!node)return;
        pointer.classList.remove('pressed');
        move(node,reading,at);
        const motion=pointer.getAnimations().find(a=>a.transitionProperty==='transform');
        if(motion)await motion.finished.catch(()=>{});
        if(!reading)node.classList.add('demo-target');
        pointer.classList.add('pressed');
        await wait(150);
        node.classList.remove('demo-target');
      };
    }
    let current,highlight;
    subscribe(()=>{
      const action=actions.find(([at])=>time>=at-.8 && time<at+.8);
      if(current!==action){
        highlight?.classList.remove('demo-target');
        highlight=null;
        current=action;
        pointer.classList.remove('pressed');

      }
      if(!action)return;
      const [at,selector,label,reading]=action;
      if(!highlight){
        highlight=find(selector,label);
        if(!highlight)return;
        move(highlight,reading,at);
      }
      if(reading)return;
      if(time>=at-.4)highlight.classList.add('demo-target');
      if(time>=at)pointer.classList.add('pressed');
    });
  }
  if(auto){
    const clickBeforeStep=showActions();
    if(location.hash)location.replace('#/');
    // In the deck, timestamps identify snapshots only. One key moves one action.
    const cues=new Set([
      0,2.4,4.6,6,10,16,24,30,52,55,62,68,74,81,84,92,93,97,105,
      140,146,157,174,178,180,185,205,211,215,230,244,281,282,288,291,300
    ]);
    for(const [script,base] of [[project,0],[travel,180]]){
      for(const [at,question,,source] of script){
        if(question)cues.add(base+at-2);
        cues.add(base+at);
        if(source)cues.add(base+at+3);
      }
    }
    const stops=Array.from(cues).sort((a,b)=>a-b);
    let scene=0;
    function render(next){
      if(next===time)return;
      const route=t=>t>=180?'#/server/room-6':t>=178 || t<2.4?'#/':'#/server/room-12';
      if(route(next)!==route(time))location.replace(route(next));
      time=next;
      listeners.forEach(fn=>fn());
    }
    let moving=false;
    async function step(direction){
      if(moving)return;
      const target=scene+direction;
      if(target<0 || target>=stops.length){
        if(parent!==window)parent.postMessage({type:'nook-boundary',direction},'*');
        return;
      }
      moving=true;
      try{
        if(direction>0)await clickBeforeStep(stops[target]);
        scene=target;
        render(stops[scene]);
      }finally{
        moving=false;
      }
    }
    if(guided){
      addEventListener('message',event=>{
        if(event.source===parent && event.data?.type==='nook-step' && [1,-1].includes(event.data.direction))step(event.data.direction);
      });
      if(parent===window)addEventListener('keydown',event=>{
        if(event.repeat)return;
        if(['ArrowRight','ArrowDown','PageDown',' '].includes(event.key))step(1);
        if(['ArrowLeft','ArrowUp','PageUp'].includes(event.key))step(-1);
      });
    }
    if(!guided){
      const timer=setInterval(()=>{
        render(Math.min(300,Math.floor((Date.now()-start)/200)/5));
        if(time===300)clearInterval(timer);
      },100);
    }
  }
  return {auto,guided,evidence,useRoom,channels,feeds,get time(){return time},
    get travelView(){return time>=230?'documents':time>=185 && time<205?'screen':'messages'},
    messages(id){return chat[id].map(([author,text,commit],i)=>({author,text,commit,at:start-(chat[id].length-i)*60000}))}
  };
})();
