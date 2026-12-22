// Presentation-only fixtures for the native room, transcript, minutes and private conversation.
if (new URLSearchParams(location.search).has('product')) {
  window.productDemo = (() => {
    const steps = [
      '출근 브리핑','프론트엔드 음성 참여','다른 채널의 알림','변경 근거 확인','백엔드 참여','회의록 열기',
      '과거 기록 질문','이슈와 PR 확인','재현 로그 공유','회의록 갱신','결과 추적 위임','프론트엔드 복귀',
      '부재중 회의록','가입률 비교 질문','가입률 확인','기기별 비교','모바일 이탈 확인','채널에 분석 공유',
      '백엔드 결정 알림','실험 결과 공유 예약','할 일 확인'
    ];
    const front=[
      [0,'Lily','포스터 체험을 가입 앞에 둘지 오늘 결정해야 해요.'],
      [0,'Ben','지금은 사진을 올리고 나서 결과를 저장할 때 가입하잖아요.'],
      [0,'Lily','데스크톱은 체험 버튼이랑 가입 버튼이 둘 다 보여요.'],
      [1,'Ben','모바일은 가입 버튼이 아래로 밀려요. 체험을 아예 빼는 건 어때요?'],
      [1,'Lily','근데 결과를 봐야 저장하고 싶지 않을까요?'],
      [2,'Ben','그럼 일단 작은 화면부터 볼게요.'],
      [3,'Lily','새 시안은 가입 버튼을 화면 아래에 고정했어요.'],
      [11,'Ben','고정하면 사진 편집할 공간이 너무 줄어들어요.'],
      [11,'Lily','그럼 데스크톱은 일단 그대로 두죠.'],
      [11,'Ben','모바일은 실제로 체험한 사람들이 더 많이 가입하는지 보고 정할까요?'],
      [12,'Lily','지난주에 처음 들어온 사람만 보면 좋겠어요.'],
      [13,'Alex','제가 체험을 끝낸 사람하고 아닌 사람으로 나눠 볼게요.'],
      [15,'Ben','모바일이랑 데스크톱이 비슷하게 나와요?'],
      [16,'Lily','모바일은 체험하다가 어디서 나가는지 궁금하네요.'],
      [17,'Alex','체험 끝낸 120명 중 24명만 가입했어요. 결과 화면에서 가입 버튼 보여요?'],
      [17,'Lily','아래로 내려야 보여요. 저장 버튼 옆에 붙여 볼까요?'],
      [18,'Ben','좋아요. 첫 화면은 두고 결과 화면에서만 비교하죠.'],
      [19,'Lily','새 시안은 제가 올릴게요. Alex가 구현해 줄 수 있어요?'],
      [20,'Alex','네. 배포 후 비교는 RAON한테 맡겼어요.']
    ];
    const back=[
      [0,'Chris','주문 API에서 안 쓰는 필드를 좀 정리하려고 해요.'],
      [0,'Ryan','금액이랑 상품 번호는 그대로 받아야 해요.'],
      [0,'Chris','requestId는 프론트에서 만들어서 넘겨주고 있죠?'],
      [0,'Ryan','네. 재시도할 때 같은 ID를 보내고 있어요.'],
      [2,'Chris','결제 버튼은 이미 한 번 누르면 비활성화되는데 requestId는 빼도 되지 않을까요?'],
      [4,'Ryan','버튼으로 막을 수 있는 건 연속 클릭 아닌가요?'],
      [5,'Chris','맞아요. 지난번에 어떤 경우가 문제였죠?'],
      [7,'Ryan','그때 네트워크 지연이 있었던 것 같아요.'],
      [8,'Alex','지난주 기록 공유했어요. 버튼은 한 번만 눌렀는데 앱이 다시 보낸 거예요. 이 경우도 고려하셨나요?'],
      [9,'Chris','서버가 처리하고 응답만 못 받은 거네요. 일단 제거는 보류할게요.'],
      [9,'Ryan','같은 요청이 들어오면 기존 주문을 돌려주는지 확인해 볼게요.'],
      [10,'Alex','고마워요. 전 화면 작업으로 돌아갈게요.'],
      [18,'Chris','요청 ID는 유지하기로 했어요. 프론트 쪽은 그대로 두셔도 됩니다.']
    ];
    const clock=(n)=>'00:'+String(12+Math.floor(n*17/60)).padStart(2,'0')+':'+String(n*17%60).padStart(2,'0');
    const transcript=(list,i)=>list.filter(r=>r[0]<=i).map(([,name,text],n)=>[name,text,clock(n)]);
    const history=[
      [0,5,'오늘은 모바일 랜딩페이지부터 같이 볼게요.'],
      [0,10,'지난주에 올린 주문 재시도 PR 승인됐어요.'],
      [0,5,'@Alex 포스터 체험 버튼 위치 한번 봐 주세요.'],
      [1,0,'네, 모바일 화면 보고 있어요.'],
      [2,10,'가입 버튼이 첫 화면에서 안 보이네요.'],
      [11,5,'데스크톱은 유지하고 모바일만 비교하기로 했어요.'],
      [12,10,'@Alex 체험 여부에 따라 가입률이 달라요?'],
      [17,0,'지난주 첫 방문자 1,000명 · 체험 완료 40%, 미체험 15%. 모바일만 보면 20%와 15%예요.'],
      [17,0,'모바일은 240명이 체험을 시작했고 120명이 완료했어요. 그중 24명이 가입했어요.'],
      [18,5,'결과 화면에 가입 버튼을 하나 더 두는 안으로 실험해 봐요.'],
      [20,0,'시안 올라오면 제가 구현할게요.']
    ];
    const team=[
      [0,8,'주문 API 리팩토링 범위 정리할게요.'],
      [0,2,'POST /orders 요청 필드부터 확인 중이에요.'],
      [2,8,'requestId 제거 가능 여부 검토 중입니다.'],
      [4,0,'잠깐만요. 지난주 기록 확인해 볼게요.'],
      [8,0,'Issue #142 · 중복 주문 재현 로그\n14:32:01　주문 #1024 생성\n14:32:04　응답 시간 초과\n14:32:05　자동 재시도 → #1025 생성'],
      [8,0,'PR #147에서 재시도 시 같은 ID를 보내도록 바꿨어요.'],
      [9,2,'서버 쪽 처리 확인해 볼게요.']
    ];
    const brief='주문 재시도 PR #147이 승인됐어요. 프론트엔드 팀은 가입 전에 포스터 체험을 제공할지 논의 중이에요.';
    const alert='백엔드에서 requestId 제거를 논의하고 있어요. Alex님이 작성한 주문 재시도 코드에 영향을 줄 수 있어요.';
    const reason='버튼은 연속 클릭만 막아요. 지난주에는 서버가 주문을 만들고 응답이 유실돼서 앱이 자동으로 재시도했어요. 같은 주문을 식별하려고 요청 ID를 추가했어요.';
    const task='주문 API 결정이 나면 PR #147과 대조해서 프론트 수정이 필요한지 알려드릴게요.';
    const comparison='지난주 첫 방문자 1,000명 중 230명이 24시간 안에 가입했어요. 가입 전 체험을 완료한 집단의 가입률이 25%p 높아요. 인과관계는 확인되지 않았어요.';
    const follow='모바일 체험 완료자를 두 시안에 무작위로 배정해요. 배포 후 7일간의 첫 노출을 모으고 24시간 뒤 가입률을 프론트엔드 채널에 공유할게요.';
    const turns=[
      [0,'',brief],[2,'',alert],[3,'어느 코드에 영향이 있어?','PR #147 · checkout.ts에서 재시도할 때 같은 requestId를 보내요. 서버에서 이 필드를 제거하면 중복 주문을 구분하지 못할 수 있어요.'],
      [7,'지난주에 버튼 비활성화만으로 안 됐던 이유가 뭐였지?',reason+'\n\nIssue #142 · 중복 주문\nPR #147 · 요청 ID 유지'],
      [8,'그때 재현 로그를 찾아 줘.','지난주 목요일 14:32:01에 첫 주문이 생성됐고 4초 뒤 재시도하면서 두 번째 주문이 생겼어요.'],
      [10,'결정되면 내가 수정할 부분만 알려줘.',task],
      [14,'지난주 첫 방문자의 가입률을 포스터 체험 여부로 비교해 줘.',comparison,[['체험 완료',128,320],['미체험',102,680]]],
      [15,'모바일이랑 데스크톱으로 나눠 봐.','모바일은 5%p, 데스크톱은 37%p 차이예요.',[['모바일 · 체험',24,120],['모바일 · 미체험',72,480],['PC · 체험',104,200],['PC · 미체험',30,200]]],
      [16,'모바일에서 어디까지 갔어?','첫 방문자 600명 중 240명이 체험을 시작했어요. 완료한 120명 중 24명이 가입했어요.',[['체험 시작',240,600],['체험 완료',120,600],['체험 후 가입',24,600]]],
      [18,'','백엔드에서 요청 ID 유지를 결정했어요. 서버 내부만 정리하므로 PR #147은 수정할 필요가 없어요.'],
      [19,'결과 화면 실험 배포되면 일주일치 가입률 비교해서 채널에 올려줘.',follow],
      [20,'그럼 내 할 일은?','Lily가 시안을 공유하면 모바일 결과 화면의 저장 버튼 옆에 가입 버튼을 구현해 주세요. 주문 API는 수정할 필요 없어요.']
    ];
    const api={step:-1,steps,turns:[],draft:''};
    api.chart=(el,rows)=>el('div',{className:'analysis-bars'},rows.map(([label,n,d])=>
      el('div',{key:label},el('b',null,label),el('span',null,n+' / '+d+' · '+(100*n/d).toFixed(0)+'%'),el('meter',{min:0,max:d,value:n,'aria-label':label}))));
    function minutes(i,isBack){
      const title=(isBack?'주문 API':'랜딩페이지')+' 회의록';
      window.jejuMinutes={entry:{version:0,createdAt:Date.now(),values:{title}},mount(container){
        if(!container)return;
        const paper=document.createElement('div');
        paper.className='raon-minutes';
        const doc=document.createElement('article');doc.className='minutes-document';
        const add=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;doc.append(node)};
        add('h3',title);
        const entries=isBack?[
          ['현재 안건','주문 요청 ID를 제거해도 될까?'],
          ['제안','결제 버튼을 비활성화해 중복 클릭 방지'],
          ['확인할 점','서버가 처리한 뒤 응답만 유실되면 앱이 자동으로 재시도함'],
          ...(i>=9?[['결정 · 제거 보류','Ryan이 중복 처리 로직 확인 후 공유'],['근거','Issue #142 · PR #147']]:[])
        ]:[
          ['자리를 비운 동안','데스크톱은 현재 배치를 유지하기로 결정'],
          ['모바일 시안','버튼을 고정하면 사진 편집 공간이 줄어듦'],
          ['지금 논의 중','체험을 마친 사용자가 실제로 더 많이 가입할까?']
        ];
        for(const [key,value] of entries){add('h4',key);add('p',value)}
        const tools=document.createElement('div');tools.className='minutes-tools';
        const live=document.createElement('span');live.textContent='자동 갱신';tools.append(live);
        paper.append(tools,doc);container.replaceChildren(paper)
      }};
    }
    api.channelOrder=items=>api.backend?[items[1],items[0],...items.slice(2)]:items;
    api.switchChannel=name=>{
      if(name!=='백엔드'&&name!=='프론트엔드')return false;
      if((name==='백엔드')===api.backend)return false;
      const index=api.backend?11:4;
      if(parent===window)api.show(index);
      else parent.postMessage({type:'product-channel',index},'*');
      return true;
    };
    const listeners=new Set();
    api.subscribe=notify=>{listeners.add(notify);return ()=>listeners.delete(notify)};
    api.snapshot=()=>api.step;
    const started=Date.now();
    const messages=source=>source.map(([at,author,text])=>({at:started+(at-21)*30000,author,text}));
    const chats=[messages(history),messages(team)];
    api.connect=({room,meeting,channels,voice})=>{
      document.addEventListener('keydown',e=>{
        if(e.isComposing||e.target.closest('input,textarea,[contenteditable=true]'))return;
        if([' ','ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault();e.stopImmediatePropagation();
          parent.postMessage({type:'nook-slide',key:e.key==='ArrowUp'?'PageUp':'PageDown'},'*');
        }
      },true);
      const set=i=>{
        if(i===api.step||!steps[i])return;
        api.step=i;
        const backend=i>=4&&i<=10;
        room.name='스튜디오';
        meeting.name=backend?'백엔드':'프론트엔드';
        const other=backend?'프론트엔드':'백엔드';
        channels[1].name=other;channels[2].name='배포 공지';
        voice[room.id]=[other,'디자인','전체 회의'];
        room.voice=backend?[8,2]:[5,10];
        api.otherIds=backend?[5,10]:[8,2];
        api.joined=i>0;
        api.notes=[5,9,12].includes(i);
        const rows=transcript(backend?back:front,i);
        const previous=window.roomFeeds[room.id];
        if(previous?.title!==meeting.name || previous.read().rows.length!==rows.length){
          window.roomFeeds[room.id]={title:meeting.name,questions:[],read:()=>({time:clock(rows.length),rows})};
        }
        const chat=chats[Number(backend)].filter(m=>m.at<=started+(i-21)*30000);
        if(api.chat?.at(-1)!==chat.at(-1))api.chat=chat;
        const visible=turns.filter(([n])=>n<=i);
        if(api.turns.length!==visible.length||api.backend!==backend){
          api.turns=visible.map(([n,question,text,chart])=>({question,answer:{text,chart,
            ...(n===7&&backend?{sources:[[rows[4][2],rows[4][0],rows[4][1]]]}:{})}}));
        }
        api.backend=backend;
        api.draft=[6,13].includes(i)?turns.find(([n])=>n===i+1)[1]:'';
        minutes(i,backend);
        listeners.forEach(notify=>notify());
      };
      window.raonRoomContext=q=>({personal:true,answer:turns.find(t=>t[1]===q)?.[2]||'시연에 준비된 질문을 사용해 주세요.'});
      addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='flow-show')set(e.data.index)});
      api.show=set;
      set(0);
      parent.postMessage({type:'flow-ready',count:steps.length},'*');
    };
    return api;
  })();
}
