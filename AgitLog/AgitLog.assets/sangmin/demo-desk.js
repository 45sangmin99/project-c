// Local presentation fixtures. No connected accounts, remote writes or live metrics.
window.demoDesk = (() => {
  const trips = [
    ['여행 회의','33:44','Ryan','나 제주에 오후 두 시 도착이야.'],
    ['여행 회의','33:50','Chris','그럼 우도는 둘째 날 아침에 가자.'],
    ['여행 회의','34:24','Ben','그럼 일곱 명 타는 걸로 알아볼게.']
  ];
  const metrics = [
    [111,'주문 완료율','결제 시작 → 주문 완료','+8%p','결제를 시작한 사용자',['지난주',720,1000],['이번 주',880,1100]],
    [120,'당일 가입률','첫 방문 → 회원가입','변동 없음','랜딩 페이지 신규 방문자',['지난주',540,9000],['이번 주',600,10000]],
    [130,'배송비 조회 여부별 가입률','첫 방문 → 배송비 조회 여부 → 당일 가입','3배','이번 주 신규 방문자 10,000명',['조회함',300,2500],['조회 안 함',300,7500]],
    [143,'가입 전 배송비 조회 비율','가입 전 배송비 조회 비중','2배','이번 주 · 신규 방문자와 가입자',['신규 방문자',2500,10000],['가입자',300,600]]
  ];
  const replies = [
    [209,'Ryan','항공편','14:00 도착 · 짐 찾는 데 30분',870],
    [211,'Ben','렌터카','13:00 도착 · 14:10 차량 인수 가능',850],
    [213,'Lily','숙소','14:00 합류 · 15:00 체크인 가능',840],
    [214,'Chris','일정','오후 합류 가능 · 우도는 다 같이',840],
    [217,'Alex','내 일정','13:30부터 합류 가능',810]
  ];
  const hotels = [['바다집',200000,30000],['돌담집',220000,0]];
  const votes = [[282,'Alex',1],[283,'Ben',1],[284,'Chris',0],[286,'Ryan',1],[288,'Lily',1]];
  const num=n=>n.toLocaleString('ko-KR');
  return function desk(React){
    const t=window.projectMeeting.time;
    // The meeting stays mounted while RAON answers privately.
    if(t<114 || t>=178 && t<189)return null;
    const h=React.createElement;
    const box=(cls,...kids)=>h('div',{className:cls},...kids);
    const label=text=>h('small',null,text);
    const strong=text=>h('strong',null,text);
    const pill=text=>box('dd-pill',text);
    const note=(title,text)=>box('dd-note',strong(title),text);
    const line=(a,b,c)=>box('dd-line',label(a),strong(b),c);
    const quote=([room,at,name,text],active=false)=>box('dd-quote'+(active?' selected':''),
      box('dd-source',strong(name),label(room+'  ·  '+at)),h('p',null,'“'+text+'”'));
    const task=(name,job,done)=>box('dd-task',box('dd-check'+(done?' done':''),done?'✓':''),strong(job),label(name));
    function view(kind,tool,title,body,compact=false){
      return h('section',{className:'demo-desk'+(compact?' compact':''),'data-mode':kind,'aria-label':title},
        box('dd-top',strong(tool)),
        box('dd-page',h('h2',null,title),body));
    }
    if(t<156){
      const [,title,path,change,group,...rows]=metrics.filter(([at])=>at+3<=t).at(-1);
      const max=Math.max(...rows.map(([,n,d])=>n/d));
      return view('MCP','이벤트 로그  /  전환 분석',title,box('dd-stack',
        box('dd-query',path),box('dd-chart',box('dd-source',strong(group),pill(change)),
        ...rows.map(([name,n,d],i)=>box('dd-bar',box('dd-source',strong(name),label(num(n)+' / '+num(d)+'명'),strong(Math.round(100*n/d)+'%')),
          box('dd-track',h('div',{className:i?'purple':'teal',style:{width:100*n/d/(max>.5?1:max*1.12)+'%'}}))))),
        note('집계 기준',t<120?'주별 결제 시작자 중 주문을 완료한 고유 사용자':t<130?'각 주에 처음 방문한 뒤 같은 날 가입한 사람':t<143?'첫날 가입 전까지 배송비를 조회했는지로 구분했어요. 미가입자는 첫날 전체를 봤어요.':'가입자 600명 중 300명이 배송비를 먼저 확인했어요.')));
    }
    if(t<165)return view('MCP','이벤트 로그  /  가입 전 행동','배송비 조회 후 가입 경로',
      box('dd-stack',box('dd-query','배송비를 먼저 확인한 가입자 300명'),
        line('62%','배송비 조회 → 장바구니 → 가입','186명'),line('26%','배송비 조회 → 바로 가입','78명'),line('12%','기타 경로','36명'),
        note('가설','구매 의향이 높은 사람이 먼저 조회했을 수도 있어요. 버튼 위치를 바꿔 확인해 보세요.')));
    if(t<168)return view('AGENT','실험 제안  /  프론트엔드','노출 위치만 바꿔 비교해요',box('dd-stack',note('가설','배송비 확인 버튼을 더 쉽게 찾으면 당일 가입률이 오를 수 있어요.'),line('대상','신규 방문자','무작위로 두 그룹에 배정'),line('지표','당일 가입률','가입자 수 ÷ 신규 방문자 수')));
    if(t<178)return view('AGENT','프론트엔드  /  실험 계획','버튼 위치를 바꿔 가입률을 비교해요',
      box('dd-stack',box('dd-options',box('dd-choice',label('A  ·  50%'),strong('배송지 입력 화면')),box('dd-choice selected',label('B  ·  50%'),strong('상품 가격 아래'))),
        note('신규 방문자 무작위 배정','두 그룹의 당일 가입률을 비교해요.'),t>=172 && task('Ben','버튼 노출 이벤트 추가',false),t>=173 && task('RAON','다음 주 전환율 비교 예약',true)));
    if(t<205)return view('RAG','여행 회의 기록',t<201?'우도가 둘째 날로 바뀐 이유':'다섯 명인데 왜 7인승일까요?',
      box('dd-stack',...(t<201?trips.slice(0,2):[['여행 회의','34:23','Ryan','맞아. 나 캐리어 큰 거 가져가.'],trips[2]]).map((r,i)=>quote(r,i===1)),
        note('화면 공유 · Lily','첫날 목적지는 함덕 해변이에요.')),true);
    if(t<208)return null;
    if(t<230){
      const ready=replies.filter(([at])=>at<=t);
      const start=Math.max(0,...ready.map(r=>r[4]));
      return view('AGENT','제주 여행  /  개인 에이전트 → 서버 에이전트','다섯 명이 모두 모일 수 있는 시간은?',
        box('dd-stack',box('dd-agent',box('dd-symbol','✦'),box('',strong('서버 에이전트'),label(ready.length===5?'5명의 합류 가능 시간을 비교했어요':'개인 에이전트가 공유한 조건을 모으고 있어요')),pill(ready.length+' / 5')),
          box('dd-list',...replies.map(([at,name,src,info])=>line(src,name,t>=at?info:'확인 중…'))),
          ready.length===5 && note('✓ 전원 합류 가능  ·  '+Math.floor(start/60)+'시 '+start%60+'분','Ben이 차를 먼저 받고 Ryan이 짐을 찾으면 공항에서 만나요.')));
    }
    if(t<259)return view('AGENT','회의록 자동 반영','둘째 날 아침 동선',
      box('dd-stack',t>=247 && line('08:00','숙소 출발','함덕'),line('50분','차량 이동','성산항'),line('10분','주차','선착장'),
        note(t>=247?'✓ 출발 시간 반영':'오전 9시 항구 도착',t>=247?'Alex의 발언을 회의록에 반영했어요.':'이동과 주차에 한 시간이 필요해요.')),true);
    if(t<262)return view('MCP','숙소 후보  /  회의 기록','Lily가 공유한 두 곳을 찾았어요',box('dd-stack',quote(['여행 회의','35:16','Lily','숙소 후보 두 개 찾았어. 바다집은 1박에 20만 원이야.']),quote(['여행 회의','35:21','Lily','돌담집은 22만 원이래. 둘 다 다섯 명 잘 수 있어.'])));
    if(t<281){
      const parking=t>=273;
      return view('MCP','숙소 후보  /  비용 계산',parking?'주차비를 합치면 돌담집이 더 저렴해요':'함덕 숙소 두 곳을 비교해요',
        box('dd-stack',box('dd-query','첫날 1박　·　성인 5명　·　7인승 차량 1대'),
          box('dd-options',...hotels.map(([name,price,fee],i)=>{
            const total=price+(parking?fee:0);
            return box('dd-choice'+(i===Number(parking)?' selected':''),strong(name),label('숙박비　'+num(price)+'원'),
              label(parking?'주차비　'+(fee?num(fee)+'원':'무료'):'주차비 확인 중'),strong('1인 '+num(total/5)+'원'),label('총 '+num(total)+'원'));
          })),note(parking?'돌담집 선택 시 총 10,000원 절약':'Lily가 공유한 숙박비 기준',parking?'현관 앞에 주차할 수 있어 아침에 짐 싣기도 편해요.':'주차 요금을 확인한 뒤 최종 금액을 비교하세요.')));
    }
    if(t<291){
      const cast=votes.filter(([at])=>at<=t);
      return view('AGENT','제주 여행  /  숙소 투표','첫날 어디에서 잘까요?',
        box('dd-stack',box('dd-query',cast.length+' / 5명 참여　·　1인 1표'),
          ...hotels.map(([name],i)=>{
            const voters=cast.filter(v=>v[2]===i);
            return box('dd-vote'+(i===1 && t>=282?' selected':''),box('dd-bar',box('dd-source',strong(name),label(voters.map(v=>v[1]).join(' · ')),strong(voters.length+'표')),
              box('dd-track',h('div',{className:'purple',style:{width:voters.length*20+'%'}}))));
          }),cast.length===5 && note('투표 종료','돌담집으로 결정했어요. Lily가 예약을 맡아요.')));
    }
    return view('AGENT','서버 에이전트 → 개인별 할 일','제주 여행 일정 확정',
      box('dd-stack',note('첫날 오후 2시 30분','제주공항 집합 → 함덕 돌담집'),note('둘째 날 오전 8시','숙소 출발 → 성산항 → 우도'),
        task('Lily','돌담집 예약',false),task('Ben','렌터카 견적 확인',false),task('Alex','이동 시간 확인',true)),true);
  };
})();
