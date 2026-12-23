// The call: a kanban on top, and the tool the talk needs in the middle.
// Every tool reads its dates from plan(), so one change reaches the schedule, the notice and the slides.
window.demoDesk = (() => {
  const DAYS = ['월','화','수','목','금','월','화'];
  const UNITS = DAYS.length*2;               // one unit is half a working day
  const AGREED = 6;                          // the mockup was due by Wednesday evening
  const when = unit => (unit>=10?'다음 주 ':'')+DAYS[unit>>1]+'요일 '+(unit%2?'오후':'오전');
  const brief = unit => unit>=10 ? '다음 주 '+DAYS[unit>>1] : DAYS[unit>>1]+(unit%2?' 오후':' 오전');
  const clock = at => { const s=720+at; return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'); };

  // mock: the unit when the mockup is ready. basic: ship the default screen first. days: half-days of testing.
  function plan(mock,basic,days=2){
    const server=[5,6];
    const from=basic ? 6 : Math.max(6,mock);
    const screen=[from,from+1], test=[screen[1],screen[1]+days];
    const go=Math.max(test[1],server[1]), ship=[go,go+1];
    const apply=Math.max(mock,ship[1]);
    return {mock:[0,mock],server,screen,test,ship,...(basic?{apply:[apply,apply+1]}:{})};
  }
  const TASKS = {
    mock:['화면 시안','Chris','시안'], server:['서버 연결','Ryan','서버'], screen:['화면 개발','Alex','화면'],
    test:['검수','Lily','검수'], ship:['배포','Alex','배포'], apply:['시안 적용','Alex','적용']
  };
  const agreed = plan(AGREED,false);
  const moved = (now,id) => agreed[id] && now[id][0]!==agreed[id][0];

  function scene(t){
    const slipped=t>=60, settled=t>=86;
    return {
      tool:t<11?null:t<23?'report':t<44?'sheet':t<51?'schedule':t<55?'doc':t<60?'slides':t<75?'sync':t<86?'options':t<104?'sync':t<110?'links':null,
      mock:t>=80 && t<86?8:slipped?10:AGREED, test:t>=82 && t<86?1:2, basic:settled, first:t>=17, settled
    };
  }
  // Every item the team raised, with the state its words and the current dates give it.
  function decisions(t,s,now){
    const late=!s.basic && !s.waiting && moved(now,'screen'), cards=[];
    const add=(id,title,state,date,note)=>cards.push({id,title,state,date,note});
    const alarm=['alarm','예약 알림부터 개발'], pay=['pay','간편결제부터 개발'];
    const [won,lost]=s.pick?[pay,alarm]:[alarm,pay];
    if(t>=6)add(...pay,s.first && won===pay?'확정':'제안','',s.first && lost===pay?'이번 주에는 안 해요':'투표 2표  ·  개발 4일');
    if(t>=10)add(...alarm,s.first && won===alarm?'확정':'제안','',s.first && lost===alarm?'이번 주에는 안 해요':t>=27?'앱은 푸시, 없으면 문자  ·  월 '+s.cost.toLocaleString('ko-KR')+'원':'투표 4표  ·  개발 하루');
    if(t>=39)add('mock','화면 시안',s.mock!==AGREED && !s.basic && !s.waiting?'변경':'확정',brief(s.mock-1),'Chris  ·  '+when(s.mock-1));
    if(t>=44){
      add('screen',s.basic?'기본 화면 개발':'화면 개발',late?'막힘':'확정',brief(now.screen[0]),late?'시안을 기다려야 해요':'Alex  ·  '+when(now.screen[0]));
      add('server','알림 서버 연결','확정',brief(now.server[0]),'Ryan  ·  '+when(now.server[0]));
    }
    if(t>=30)add('ship',s.basic?'기본 화면으로 배포':'배포',t<33?'제안':late?'다시 정하기':'보류',brief(now.ship[0]),
      late?'빨라야 '+when(now.ship[0]):when(now.ship[0])+(t>=33?'  ·  검수가 끝나면':''));
    if(s.basic)add('apply','시안 적용','확정',brief(now.apply[0]),'Alex  ·  '+when(now.apply[0]));
    return cards;
  }
  const COLUMNS=[['제안','new'],['보류','hold'],['확정','ok'],['다시 정하기','warn']];
  const columnOf=state=>state==='변경' || state==='막힘' ? '다시 정하기' : state;
  // Shown when the board opens up at the end of the meeting.
  const SOURCE={
    pay:['Lily',6,'결제부터 붙이자.'], alarm:['Lily',16,'하루면 되네. 그럼 알림부터 하자.'], ship:['Lily',33,'좋아. 검수 끝나면.'],
    mock:['Chris',58,'시안이 금요일에나 나올 것 같아.'], screen:['Alex',73,'기본 화면으로 먼저 내면 어때?'],
    server:['Ryan',0,'알림 서버는 수요일 오후에 연결할게.'], apply:['Lily',84,'검수는 하루 두고, 기본 화면으로 먼저 내자.']
  };
  // The built-in tools, when each was first opened, and the words that opened it.
  const TOOLS={
    report:['조사 보고서.pdf',11,'“예약 놓쳤다는 얘기 많았잖아.”'], sheet:['알림 비용 계산',23,'“문자로 다 보내면 한 달에 얼마나 들어?”'], schedule:['스케줄',44,'“일정 한눈에 보자.”'],
    doc:['배포 공지',51,'“공지는 뭐라고 쓰지?”'], slides:['서비스 소개서.pptx',55,'“서비스 소개서에도 넣자.”']
  };
  // Views that belong to one moment. Odin builds the simulator because no built-in tool fits.
  const MOMENTS={
    sync:['영향받는 파일','Chris가 디자인 방에서 보낸 메시지'], options:['배포 시뮬레이터','“기본 화면으로 먼저 내면 어때?”'],
    chain:['결정 이유','Alex가 팀에 공유'], links:['자료 찾기','“아까 그 링크 뭐였지?”']
  };
  // Kept material becomes a file of the room. Temporary material only helps a decision:
  // it goes away with the call and leaves its result on the decision card.
  const KEEP={report:true,sheet:false,schedule:true,doc:true,slides:true,options:false};
  // Files another team manages. Odin may only propose changes to them.
  const OWNER={slides:'디자인 팀'};
  const SAVED_AS={sheet:'알림 비용.xlsx',options:'배포 비교.pdf'};
  const FILES={alarm:['report'],pay:[],ship:['doc','slides'],mock:['schedule'],screen:['schedule'],server:['schedule'],apply:['schedule','doc']};
  // What the agent sends when no built-in tool fits. gen-ui.js draws these messages.
  const {BASIC,OWN}=window.genUI;
  const V='1.0', at=path=>({'@path':path});
  // Too small for a file: a choice between two votes, and a question with a preview, beside the talk.
  const FIRST=[{version:V,createSurface:{surfaceId:'first',catalogId:BASIC,dataModel:{first:'alarm'},components:[
    {id:'root',component:'Column',children:['ask','alarm','pay','confirm']},
    {id:'ask',component:'Text',text:'### 무엇부터 만들까요?'},
    {id:'alarm',component:'VoteOption','@catalogId':OWN,title:'예약 알림',votes:4,of:6,note:'개발 하루',option:'alarm',value:at('/first')},
    {id:'pay',component:'VoteOption','@catalogId':OWN,title:'간편결제',votes:2,of:6,note:'개발 4일',option:'pay',value:at('/first')},
    {id:'confirm',component:'Button',child:'confirm_text',action:{event:{name:'confirm_first',context:{first:at('/first')}}}},
    {id:'confirm_text',component:'Text',text:'이걸로 확정'}
  ]}}];
  const REMIND=[{version:V,createSurface:{surfaceId:'remind',catalogId:BASIC,dataModel:{remind:[]},components:[
    {id:'root',component:'Column',children:['ask','when','preview']},
    {id:'ask',component:'Text',text:'### 알림은 언제 보낼까요?'},
    {id:'when',component:'ChoicePicker',variant:'multipleSelection',displayStyle:'chips',options:[{label:'하루 전',value:'day'},{label:'한 시간 전',value:'hour'}],value:at('/remind')},
    {id:'preview',component:'PushPreview','@catalogId':OWN,when:at('/remind')}
  ]}}];
  // No tool can show this: two ways to ship, over values that came up in this call.
  const option=(id,title,note)=>({id,component:'PlanOption','@catalogId':OWN,title,note,plan:id,mock:at('/mock'),test:at('/test'),value:at('/choice')});
  const SIMULATE=[[75,{version:V,createSurface:{surfaceId:'ship',catalogId:BASIC,dataModel:{mock:10,test:2,choice:'wait'},components:[
    {id:'root',component:'Column',children:['mock','plans','confirm']},
    {id:'mock',component:'Slider',label:'시안이 나오는 때',min:6,max:10,steps:4,value:at('/mock')},
    {id:'plans',component:'Row',children:['wait','basic']},
    option('wait','시안을 기다리기','처음부터 새 디자인으로 배포해요.'),
    option('basic','기본 화면으로 먼저','알림을 먼저 열고 시안은 나중에 입혀요.'),
    {id:'confirm',component:'Button',child:'confirm_text',action:{event:{name:'confirm_plan',context:{choice:at('/choice')}}}},
    {id:'confirm_text',component:'Text',text:'이 안으로 확정'}
  ]}}],
  [80,{version:V,updateDataModel:{surfaceId:'ship',path:'/mock',value:8}}],
  [80,{version:V,updateDataModel:{surfaceId:'ship',path:'/choice',value:'basic'}}],
  // “검수를 반나절로 줄이면?” adds one control. Everything already set stays.
  [82,{version:V,updateComponents:{surfaceId:'ship',components:[
    {id:'root',component:'Column',children:['mock','test','plans','confirm']},
    {id:'test',component:'Slider',label:'검수 기간',min:1,max:4,steps:3,value:at('/test')}
  ]}}],
  [82,{version:V,updateDataModel:{surfaceId:'ship',path:'/test',value:1}}]];
  const LINKS=[
    ['사용자 조사 보고서.pdf','Lily','예약 알림을 정할 때 근거로 쓴 자료예요.','“예약 시간을 놓쳤어요. 미리 알려 주면 좋겠어요.”'],
    ['시안 최종_v4.pdf','Chris','지난주에 올린 예약 화면 시안이에요.','예약 목록과 상세 화면'],
    ['개발 일정.xlsx','Ryan','개발 시간을 비교할 때 읽은 표예요.','결제 4일  ·  알림 하루  ·  지도 미정']
  ];

  const ICON={
    voice:'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19.5 6a8 8 0 0 1 0 12', pause:'M8 5v14M16 5v14',
    mic:'M9 5.500a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3.500', up:'M12 20V4M5 11l7-7 7 7',
    pin:'M9 3h6l-1 6 4 4H6l4-4zM12 13v8', sheet:'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16', schedule:'M4 6h16v14H4zM4 10.500h16M8 3v4M16 3v4',
    doc:'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', slides:'M3 5h18v12H3zM12 17v4M8 21h8', made:'M12 3l2.200 6.300L21 12l-6.800 2.700L12 21l-2.200-6.300L3 12l6.800-2.700z',
    lock:'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4',
    chat:'M21 12a8.500 8.500 0 0 1-12.400 7.600L3 21l1.400-5.400A8.500 8.500 0 1 1 21 12z', panel:'M4 4h16v16H4zM15 4v16',
    report:'M6 2.500h8l5 5V21.500H6zM14 2.500V8h5M9 13h6M9 17h6',
    clock:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7.500V12l3 2', keep:'M6 3h12v18l-6-4.500L6 21z',
    file:'M6 2.500h8l5 5V21a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 21zM14 2.500V8h5'
  };
  const ALERT=['목요일에 화면 개발을 시작할 수 없어요.','Chris의 시안이 금요일 오후로 늦어졌어요. 서버 연결은 그대로예요.'];

  // Beats where Odin edits a file: the view, what it is doing, what it did, and how long it takes.
  const EDITS={
    11:['report','근거를 찾는 중','관련 문장을 찾았어요',1.7], 23:['sheet','비용을 계산하는 중','한 달 비용을 계산했어요',3.2],
    27:['sheet','보내는 방법을 바꾸는 중','비용을 다시 계산했어요',2], 44:['schedule','일정을 놓는 중','할 일 5개를 놓았어요',1.9],
    51:['doc','공지를 쓰는 중','공지 초안을 썼어요',3.9], 55:['slides','장표를 제안하는 중','디자인 팀에 제안했어요',2.7],
    60:['sync','날짜를 맞추는 중','스케줄과 공지를 고쳤어요',3.1], 86:['sync','새 일정에 맞추는 중','스케줄과 공지를 맞췄어요',3.6]
  };
  const PER_CHAR=.032;
  // Text a person can edit. When Odin writes it, the letters appear one by one behind Odin's cursor.
  // The full text is in the page from the start, so only its look is animated.
  function Words({React,words,from,label=true}){
    const h=React.createElement;
    const [live]=React.useState(from!==undefined);
    return h('span',{className:'bd-type'+(live?' ai-typing'+(label?'':' quiet'):''),style:live?{'--from':from+'s','--for':words.length*PER_CHAR+'s'}:undefined,
      contentEditable:'plaintext-only',suppressContentEditableWarning:true,spellCheck:false,
      onKeyDown:e=>{if(['Escape','Enter'].includes(e.key)){e.preventDefault();e.currentTarget.blur()}}},
      live?[...words].map((c,i)=>h('span',{key:i,className:'ai-char',style:{'--at':from+i*PER_CHAR+'s'}},c)):words);
  }

  function Board({React,t,beat}){
    const h=React.createElement;
    const [edit,setEdit]=React.useState({beat});
    // A presenter's change lasts until the next scripted beat.
    const mine=edit.beat===beat?edit:{};
    const set=patch=>setEdit({...mine,...patch,beat});
    const base=scene(t);
    const s={...base,mock:mine.mock??base.mock,people:!!mine.people,test:mine.test??base.test,first:base.first||!!mine.first,pick:mine.first?mine.pick??0:0,
      basic:base.basic||!!mine.settled&&!!(mine.basic??(t>=80)),waiting:!!mine.settled&&!(mine.basic??(t>=80))};
    const [cost,setCost]=React.useState({app:4800,none:1200,price:20,budget:100000});
    const [remind,setRemind]=React.useState(null);
    const [kept,setKept]=React.useState(KEEP);
    // The slide the design team was asked to add. Its title can be changed before approval.
    const [headline,setHeadline]=React.useState(null);
    // After the call: the summary, then the minutes to check, then the saved file.
    const phase=t>=118?'saved':t>=114?mine.phase??'minutes':mine.phase??'summary', over=t>=110 && phase!=='summary';
    const [shared,setShared]=React.useState(true);
    const minutesRef=React.useRef(null);
    const waiting=t>=55 && t<56.8 && mine.review!=='ok';
    const deckTitle=headline??(t>=56.8?'예약, 잊지 않게 알려 드려요':'예약 알림이 생겼어요');
    const method=mine.method??(t>=27?'push':'sms'), times=(remind??(t>=23?['day','hour']:[])).length||1, won=n=>n.toLocaleString('ko-KR');
    const price={app:method==='push'?0:cost.price,none:cost.price}, sum=id=>cost[id]*price[id]*times;
    const total=sum('app')+sum('none');
    s.cost=total;
    const now=plan(s.mock,s.basic,s.test);
    const cards=decisions(t,s,now).map(card=>({...card,column:mine.moves?.[card.id]??columnOf(card.state),byHand:!!mine.moves?.[card.id]}));
    // Slide a card from its old column to the new one instead of redrawing it.
    const kanban=React.useRef(null), places=React.useRef(new Map());
    React.useLayoutEffect(()=>{
      const next=new Map();
      for(const el of kanban.current.querySelectorAll('[data-decision]')){
        const id=el.dataset.decision, box=el.getBoundingClientRect(), old=places.current.get(id);
        next.set(id,{x:box.left,y:box.top,column:el.dataset.column});
        if(old && old.column!==el.dataset.column && !matchMedia('(prefers-reduced-motion:reduce)').matches)
          el.animate([{transform:`translate(${old.x-box.left}px,${old.y-box.top}px) rotate(2deg)`,zIndex:3},{transform:'none',zIndex:3}],
            {duration:650,delay:{screen:250,ship:500}[id]||0,fill:'backwards',easing:'cubic-bezier(.3,.8,.3,1)'});
      }
      places.current=next;
    });
    const {talk:script,design,reviews,posts,thor}=window.projectMeeting;
    const talk=script.filter(([at])=>at<=t);
    const [sent,setSent]=React.useState([]);
    const [text,setText]=React.useState('');
    const [listening,setListening]=React.useState(true);
    const [side,setSide]=React.useState(true);
    // These beats need the panel: the small question and Thor's answer.
    React.useLayoutEffect(()=>{if([14,19,94].includes(beat))setSide(true)},[beat]);
    // A pinned tool stays in place. Odin then offers the next tool instead of switching to it.
    const [pinned,setPinned]=React.useState(null);
    const [page,setPage]=React.useState(1);
    // The JSON behind a generated view. Edits stay until the next beat.
    const [showJson,setShowJson]=React.useState(false);
    const sentTimes=remind??(t>=23?['day','hour']:[]);
    const timing=['day','hour'].filter(v=>sentTimes.includes(v)).map(v=>({day:'하루 전',hour:'한 시간 전'})[v]).join('과 ')||'하루 전';
    const mineSent=sent.filter(([at])=>at<=t);
    const feed=[...posts.map(([at,who,words,card])=>({at,who,words,card,chat:true,used:t>=(who==='Lily'?11:14)})),
      ...talk.map(([at,who,words,tag,room,typed])=>({at,who,words,tag,room,chat:!!room||typed,used:tag!=='잡담'})),
      ...reviews.filter(([at])=>at<=t).map(([at,words])=>({at:at+.05,sys:true,words})),
      ...(t>=110 && phase==='saved'?[{at:117,sys:true,ok:true,words:'Alex가 회의록을 저장했어요'}]:[]),
      ...mineSent.map(([at,words],i)=>({at:at+.1+i/1000,who:'Alex',words,chat:true}))].sort((a,b)=>a.at-b.at);
    const tab=mine.tab??(t>=94 && t<104?'thor':'talk');
    const log=React.useRef(null);
    React.useLayoutEffect(()=>{log.current.scrollTop=log.current.scrollHeight},[feed.length,tab,t]);
    const box=(cls,...kids)=>h('div',{className:cls},...kids);
    const wanted=mine.tool??s.tool, kind=pinned??wanted, ended=t>=110 && !kind;
    // Play Odin's edit when the talk opens the view, not when a person returns to it.
    const aiEdit=EDITS[beat], editing=!!aiEdit && aiEdit[0]===kind && !mine.tool;
    const icon=name=>h('svg',{className:'bd-i',viewBox:'0 0 24 24','aria-hidden':true},h('path',{d:ICON[name]}));
    const button=(cls,label,onClick,props)=>h('button',{type:'button',className:cls,onClick,...props},label);

    function schedule(compact){
      const ids=Object.keys(TASKS).filter(id=>now[id]);
      const rows=s.people && !compact
        ? ['Chris','Ryan','Alex','Lily'].map(who=>[who,ids.filter(id=>TASKS[id][1]===who)])
        : ids.map(id=>[TASKS[id][0],[id]]);
      const drag=e=>{
        const el=e.currentTarget, track=el.parentElement.getBoundingClientRect();
        el.setPointerCapture(e.pointerId);
        el.onpointermove=ev=>set({mock:Math.min(10,Math.max(2,Math.round((ev.clientX-track.left)/track.width*UNITS)))});
        el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null};
      };
      const changed=ids.filter(id=>moved(now,id));
      return h(React.Fragment,null,
        box('bd-days',h('span'),box('bd-track',...DAYS.map((d,i)=>h('b',{key:i,className:i===5?'next':''},i===5?'다음 주 '+d:d)))),
        box('bd-rows',...rows.map(([name,list],r)=>h('div',{className:'bd-row',key:name,style:{'--i':r}},h('span',null,name),
          box('bd-track',...list.map(id=>{
            const [a,b]=now[id], was=agreed[id], shift=moved(now,id);
            return h(React.Fragment,{key:id},
              shift && h('i',{className:'bd-ghost',style:{left:was[0]/UNITS*100+'%',width:(was[1]-was[0])/UNITS*100+'%'}}),
              h('div',{className:'bd-bar '+id+(shift?' moved':'')+(editing && !compact?' ai-grow':''),'data-task':id,title:TASKS[id][0]+' · '+when(a),
                style:{left:a/UNITS*100+'%',width:(b-a)/UNITS*100+'%','--d':['screen','test','ship','apply'].indexOf(id)*.28+.25+'s','--from':.2+Object.keys(TASKS).indexOf(id)*.26+'s'},
                ...(id==='mock'?{onPointerDown:drag}:{})},
                !compact && h('em',null,TASKS[id][2]),id==='mock' && h('u',{'aria-hidden':true},'⋮⋮')));
          }))))),
        !compact && box('bd-foot',h('p',null,changed.length
          ? h(React.Fragment,null,h('b',null,'바뀜  '),changed.map(id=>TASKS[id][0]).join(', '),h('b',null,'　그대로  '),ids.filter(id=>id!=='mock' && !changed.includes(id)).map(id=>TASKS[id][0]).join(', '))
          : s.basic?'배포는 금요일 오후 그대로예요. 시안은 도착한 뒤에 입혀요.':'‘화면 시안’ 막대를 끌면 뒤따르는 일정이 다시 계산돼요.'),
          box('bd-seg',button(s.people?'':'on','할 일별',()=>set({people:false})),button(s.people?'on':'','사람별',()=>set({people:true})))));
    }
    const late=id=>!s.basic && !s.waiting && (id==='mock'?s.mock!==AGREED:moved(now,id));
    const dateOf=(p,id)=>when(id==='mock'?p.mock[1]-1:p[id][0]);
    // One date, shared by every document that mentions it.
    // `from` is when Odin's cursor reaches it, in seconds.
    const date=(id,from,added,tag='확인 필요')=>h('span',{className:'bd-date'+(late(id)?' late':'')+(editing && from!==undefined?' ai-date'+(added?' added':''):''),'data-date':id,style:{'--from':from+'s'},contentEditable:false,suppressContentEditableWarning:true},
      late(id) && h('s',null,dateOf(agreed,id)),h('b',{key:dateOf(now,id)},dateOf(now,id)),late(id) && h('i',null,tag));
    const type=(key,words,from,label)=>h(Words,{key,React,words,label,from:editing?from:undefined});

    // The report opens at the passage Alex mentioned.
    function report(){
      const asked=[['예약 알림',31],['간편결제',12],['지도 검색',8]];
      return h('article',{className:'bd-page bd-report'},
        h('small',null,'사용자 조사 보고서  ·  4쪽'),h('h3',null,'예약을 놓친 이유'),
        h('p',null,'참여자 다수가 예약한 사실을 잊거나 시간을 잘못 기억했어요. ',h('mark',{className:editing?'ai-highlight':''},'“예약 시간을 놓쳤어요. 미리 알려 주면 좋겠어요.”'),' 라는 말이 가장 많이 나왔어요.'),
        h('h4',null,'가장 필요한 기능'),
        ...asked.map(([name,n],i)=>h('div',{key:name,className:'bd-asked'+(i?'':' top'),style:{'--v':n/31}},h('span',null,name),h('i'),h('b',null,n+'명'))));
    }
    // A monthly cost with two groups, a price and a budget. The number of sends comes from the card beside the talk.
    function sheet(){
      const left=cost.budget-total;
      // Beat 23 fills the sheet by column. Beat 27 touches only what the new method changes.
      const fill=(from,changed)=>editing && (beat===23 || changed)?{className:'filled ai-cell',style:{'--from':(beat===23?from:changed)+'s'}}:{className:'filled'};
      const field=(key,name)=>h('input',{className:'bd-type',value:won(cost[key]),inputMode:'numeric','aria-label':name,
        onChange:e=>setCost({...cost,[key]:+e.target.value.replace(/\D/g,'')}),onKeyDown:e=>['Enter','Escape'].includes(e.key) && e.currentTarget.blur()});
      const cell=(value,attrs,key)=>h('td',{key,...attrs},h('span',null,value));
      const row=(n,id,name)=>h('tr',{key:id,'data-row':id},h('th',null,n),h('td',null,h('b',null,name)),
        cell(field(id,name+' 예약 건수'),fill(.2+n*.12),'b'),
        cell(id==='app' && method==='push'?'앱 푸시':'문자',fill(.7+n*.12,id==='app' && .2),'c'),
        cell(id==='none'?field('price','문자 한 건 비용'):won(price.app),fill(1.1+n*.12,id==='app' && .5),'d'),
        cell(times,fill(1.5+n*.12),'e'),cell(h('b',null,won(sum(id))),fill(1.9+n*.12,id==='app' && .8),'f'));
      const line=(n,id,name,value,from,changed)=>h('tr',{key:id,'data-row':id,className:'total'+(id==='left'?left<0?' over':' within':'')},h('th',null,n),h('td',{colSpan:5},h('b',null,name)),
        cell(h('b',null,value),fill(from,changed),'f'));
      return h(React.Fragment,null,
        box('bd-formula',h('b',null,'F4'),h('i',null,'fx'),h('code',null,'=SUM(F2:F3)')),
        h('table',{className:'bd-sheet'},
          h('thead',null,h('tr',null,h('th'),...'ABCDEF'.split('').map(c=>h('th',{key:c},c)))),
          h('tbody',null,h('tr',{className:'names'},h('th',null,1),...[['받는 사람'],['한 달 예약(건)','지난달 예약에서'],['보내는 방법'],['한 건 비용(원)','문자 요금표에서'],['횟수(번)','방금 고른 시각에서'],['한 달 비용(원)']].map(([name,from])=>h('td',{key:name},name,from && h('small',null,from)))),
            row(2,'app','앱 있는 사람'),row(3,'none','앱 없는 사람'),
            line(4,'sum','합계',won(total),2.45,1.15),line(5,'budget','한 달 예산',field('budget','한 달 예산'),2.6),line(6,'left',left<0?'초과':'남는 돈',won(Math.abs(left)),2.75,1.45))),
        box('bd-foot',h('p',{className:'bd-verdict '+(left<0?'over':'within')},left<0?'예산보다 '+won(-left)+'원 많아요.':'예산 안에 들어와요. '+won(left)+'원 남아요.'),
          box('bd-method',h('span',null,'앱 있는 사람에게'),box('bd-seg',button(method==='sms'?'on':'','문자',()=>set({method:'sms'})),button(method==='push'?'on':'','푸시',()=>set({method:'push'}))))));
    }
    function doc(compact){
      // The full page is written from the top. In the side-by-side view only the changed parts move.
      const all=from=>compact?undefined:from, part=from=>compact?from:undefined;
      return h('article',{className:'bd-page'+(compact?' compact':'')},
        h('small',null,'배포 공지  ·  초안'),
        h('h3',null,type('t','예약 알림이 생겼어요',all(.2))),
        h('p',null,date('ship',compact?1.3:.7,!compact),type('a','부터 예약 ',all(1.1),false),
          h('span',{className:'bd-date'+(editing && !compact?' ai-date quiet added':''),'data-date':'remind',style:{'--from':'1.35s'},contentEditable:false,suppressContentEditableWarning:true},h('b',{key:timing},timing)),
          type('a2','에 앱 푸시나 문자로 알려 드려요.',all(1.65))),
        !compact && h('p',null,type('b','많은 분이 “예약 시간을 놓쳤어요.”라고 알려 주셔서 가장 먼저 만들었어요.',2.35)),
        s.basic && h('p',{key:'apply'},type('c','새 디자인은 ',part(1.8)),date('apply',2.05,true),type('d','에 적용할게요.',part(2.3),false)));
    }
    // The brochure keeps its approved date. Odin proposes a new one only after the team has decided.
    const startDate=h('span',{className:'bd-date'+(late('ship')?' held':''),'data-date':'ship'},h('b',null,when(s.basic||!late('ship')?now.ship[0]:agreed.ship[0])),late('ship') && h('i',null,'다시 정하는 중'));
    const PAGES=[
      ()=>h(React.Fragment,null,h('h3',null,'서비스 소개서'),h('p',null,'고객에게 드리는 안내')),
      where=>{
        const making=editing && where==='main';
        return h(React.Fragment,null,h('h3',null,making?h(Words,{key:deckTitle,React,words:deckTitle,from:.3}):deckTitle),
          box('bd-steps',...[['알림 받는 때',h('b',null,timing)],['받는 방법',h('b',null,'앱 푸시나 문자')],['시작하는 날',startDate]].map(([name,value],i)=>
            h('div',{key:name,className:making?'ai-box':'',style:{'--from':1+i*.45+'s'}},h('small',null,name),value))));
      },
      ()=>h(React.Fragment,null,h('h3',null,'고객의 목소리'),h('blockquote',null,'“예약 시간을 놓쳤어요. 미리 알려 주면 좋겠어요.”'))
    ];
    const slide=(n,where)=>h('article',{className:'bd-slide16'},PAGES[n](where),h('footer',null,'서비스 소개서',h('span',null,n+1)));
    function slides(){
      return h(React.Fragment,null,box('bd-deck'+(waiting?' waiting':''),h('nav',{'aria-label':'장표 목록'},...PAGES.map((_,n)=>h('button',{type:'button',key:n,className:page===n?'on':'','aria-label':n+1+'장',onClick:()=>setPage(n)},h('small',null,n+1),slide(n)))),
        box('bd-frame'+(waiting && page===1?' proposal':''),slide(page,'main'),waiting && page===1 && h('em',null,'제안'))),
        box('bd-foot',h('p',null,waiting?'디자인 팀이 관리하는 파일이라 바로 고치지 않고 제안으로 보냈어요.':'디자인 팀이 승인한 장표예요.'),h('span',{className:'bd-review '+(waiting?'wait':'ok')},waiting?'디자인 팀 확인 기다리는 중':'✓ Chris가 승인함')));
    }
    function sync(){
      const open=tool=>set({tool}), n=['ship'].some(late);
      const turn={schedule:[.1,1.1],doc:[1.2,s.basic?1.4:.9],slides:[s.basic?2.1:2.1,s.basic?1.4:.9]};
      const pane=(tool,view)=>h('section',{key:tool,className:'bd-pane '+tool+(editing && !OWNER[tool]?' ai-pane':''),style:{'--from':turn[tool][0]+'s','--for':turn[tool][1]+'s'}},h('header',null,icon(tool),h('b',null,TOOLS[tool][0]),
        OWNER[tool]?h('i',{className:n?'ask':'ok'},n?'정해지면 제안':'그대로'):h('i',{className:n?'warn':'ok'},n?'확인 필요':'맞춤'),button('','열기',()=>open(tool))),view);
      return h(React.Fragment,null,box('bd-sync',pane('schedule',h('div',null,schedule(true))),pane('doc',doc(true)),pane('slides',slide(1))),
        box('bd-foot',h('p',null,n?'스케줄과 공지는 고쳤어요. 소개서는 일정이 정해진 뒤, 바꿀 것이 있을 때만 디자인 팀에 제안해요.':'스케줄과 공지를 맞췄어요. 소개서는 날짜가 그대로라 디자인 팀에 다시 묻지 않았어요.')));
    }
    const own={
      VoteOption:(p,{get,put})=>h('button',{type:'button',className:'gu-vote'+(get(p.value)===p.option?' on':''),'data-option':p.option,disabled:s.first,onClick:()=>put(p.value,p.option)},
        h('b',null,p.title),h('span',null,p.votes+'표'),h('i',{style:{'--v':p.votes/p.of}}),h('small',null,p.note)),
      PlanOption:(p,{get,put})=>{
        const isBasic=p.plan==='basic', week=plan(get(p.mock),isBasic,get(p.test)), on=get(p.value)===p.plan;
        const ids=['mock','screen','test','ship',...(isBasic?['apply']:[])];
        return h('div',{role:'button',tabIndex:0,'data-plan':p.plan,className:'bd-pick'+(on?' on':''),onClick:()=>put(p.value,p.plan)},
          h('h3',null,p.title),h('strong',{className:week.ship[0]>9?'late':'good'},'배포  '+when(week.ship[0])),
          box('bd-mini',...ids.map(id=>h('div',{key:id,className:'bd-bar '+id,style:{left:week[id][0]/UNITS*100+'%',width:(week[id][1]-week[id][0])/UNITS*100+'%'}}))),
          h('p',null,p.note));
      },
      PushPreview:(p,{get})=>box('gu-push',...(get(p.when)?.length?['day','hour'].filter(v=>get(p.when).includes(v)):['none']).map(v=>h('p',{key:v},
        v==='none'?'시각을 고르면 알림이 이렇게 보여요.':h(React.Fragment,null,h('small',null,'예약 알림'),v==='day'?'내일 오후 3시에 예약이 있어요.':'한 시간 뒤에 예약이 있어요.'))))
    };
    // One component per line, so the message can be read on a projector.
    const pretty=list=>'['+list.map(m=>{
      const kind=Object.keys(m)[1], {components,...rest}=m[kind], head=JSON.stringify(rest).slice(0,-1);
      return '{"version":"1.0","'+kind+'":'+head+(components?',"components":[\n  '+components.map(c=>JSON.stringify(c)).join(',\n  ')+'\n]}}':'}}');
    }).join(',\n\n')+']';
    // Typed JSON may also carry new values. Take them only when they are in range.
    function editJson(text){
      const patch={json:text};
      try{
        const {data,errors}=window.genUI.build(JSON.parse(text)), inside=(v,a,b)=>Number.isInteger(v) && v>=a && v<=b;
        if(!errors.length){
          if(inside(data.mock,6,10))patch.mock=data.mock;
          if(inside(data.test,1,4))patch.test=data.test;
          if(['wait','basic'].includes(data.choice))patch.choice=data.choice;
        }
      }catch{}
      set(patch);
    }
    const format=(path,value)=>path==='/test'?['','반나절','하루','하루 반','이틀'][value]:when(value-1);
    function options(){
      const choice=mine.choice??(t>=80?'basic':'wait');
      const sentMessages=SIMULATE.filter(([at])=>at<=t).map(([,m])=>m);
      let messages=sentMessages, broken='';
      if(mine.json!==undefined)try{messages=JSON.parse(mine.json)}catch{broken='JSON 문법이 맞지 않아요'}
      const made=broken?{errors:[broken]}:window.genUI.build(messages), ok=!made.errors.length;
      // A message that fails the check never reaches the screen. The last good one stays.
      const shown=ok?made:window.genUI.build(sentMessages);
      const data={mock:s.mock,test:s.test,choice,done:!!mine.settled};
      const view=box('gu-surface',window.genUI.render(React,shown,{data,own,format,
        write:(path,value)=>set({[path.slice(1)]:value}),
        act:event=>event.name==='confirm_plan' && set({settled:true,basic:choice==='basic'})}));
      return h(React.Fragment,null,
        box('gu-body'+(showJson?' split':''),view,showJson && h('textarea',{className:'gu-json bd-type',spellCheck:false,'aria-label':'Odin이 보낸 JSON',value:mine.json??pretty(sentMessages),onChange:e=>editJson(e.target.value),onKeyDown:e=>e.key==='Escape' && e.currentTarget.blur()})),
        box('gu-status'+(ok?'':' bad'),h('b',null,ok?'✓ 형식 검사 통과':'화면에 반영하지 않음'),h('span',null,ok?'메시지 '+messages.length+'개 · 부품 '+made.parts.size+'개':made.errors[0]),
          button('',showJson?'JSON 닫기':'JSON 보기',()=>setShowJson(!showJson))));
    }
    // Small questions stay beside the talk instead of opening a file.
    const firstCard=h('div',{key:'first',className:'gu-card gu-first'},h('small',null,icon('made'),'채팅 투표와 개발 일정을 모았어요'),
      window.genUI.render(React,window.genUI.build(FIRST),{data:{first:s.first?s.pick?'pay':'alarm':mine.pick?'pay':'alarm',done:s.first},own,format,
        write:(path,value)=>set({pick:value==='pay'?1:0}),act:()=>set({first:true,pick:mine.pick??0})}));
    const remindCard=h('div',{key:'remind',className:'gu-card'},h('small',null,icon('made'),'파일을 열 일이 아니라 작은 화면으로 물었어요'),
      window.genUI.render(React,window.genUI.build(REMIND),{data:{remind:sentTimes},own,format,act:()=>{},write:(path,value)=>setRemind(value)}));
    // The end of the call: what stays in the room, and what goes away with its result kept.
    function materials(){
      const all=['report','schedule','doc','slides','sheet','options'];
      const result={sheet:'앱은 푸시, 없으면 문자  ·  월 '+won(total)+'원',options:'기본 화면으로 '+when(now.ship[0])+' 배포'};
      const item=id=>h('li',{key:id,'data-material':id},icon(TOOLS[id]?id:'made'),h('span',null,h('b',null,nameOf(id)),kept[id]?OWNER[id] && h('small',null,OWNER[id]+' 관리'):h('small',null,'남는 결론: '+result[id])),
        KEEP[id]===false && button('',kept[id]?'임시로':'보관하기',()=>setKept({...kept,[id]:!kept[id]})));
      const group=(cls,title,list)=>h('section',{className:cls},h('h3',null,icon(cls==='stay'?'keep':'clock'),title,h('span',null,list.length)),h('ul',null,...list.map(item)));
      return h('div',{className:'bd-materials'},group('stay','방에 보관',all.filter(id=>kept[id])),
        group('gone','회의가 끝나면 지워요',all.filter(id=>!kept[id])),
        button('bd-confirm bd-end','회의 끝내기',()=>set({phase:'minutes'})));
    }
    // Written from the decisions on the board. Every line can be corrected before saving, and each time leads back to the words.
    function minutes(){
      const saved=phase==='saved', files=['report','schedule','doc','slides','sheet','options'], gone=files.filter(id=>!kept[id]);
      const back=at=>{
        setSide(true);set({tab:'talk',phase});
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          const line=log.current?.querySelector('[data-at="'+at+'"]');
          line?.scrollIntoView({block:'center'});
          line?.animate([{boxShadow:'0 0 0 3px #7b5cf0'},{boxShadow:'0 0 0 3px #7b5cf000'}],{duration:2200});
        }));
      };
      const edit=words=>h('span',{key:words,className:'bd-type',contentEditable:saved?false:'plaintext-only',suppressContentEditableWarning:true,spellCheck:false,onKeyDown:e=>{if(['Enter','Escape'].includes(e.key)){e.preventDefault();e.currentTarget.blur()}}},words);
      const point=(words,who,at)=>h('li',{key:words,'data-md':'- '},edit(words),who && h('button',{type:'button',className:'mn-time',title:'이 말이 나온 곳 보기',onClick:()=>back(at)},who+' '+clock(at)));
      const task=(who,what,due)=>h('li',{key:what,className:'mn-task','data-md':'- [ ] '},h('b',null,who),edit(what),h('span',{className:'mn-due'},due));
      const part=(n,title,list)=>h('section',{key:title,style:{'--i':n}},h('h4',{'data-md':'## '},title),h('ul',null,...list));
      const small=script.filter(r=>r[3]==='잡담').length;
      const save=()=>set({phase:'saved'});
      function download(){
        const text=[...minutesRef.current.querySelectorAll('[data-md]')].map(el=>(el.dataset.md.startsWith('#')?'\n':'')+el.dataset.md+[...el.childNodes].map(n=>n.className==='mn-time'?'('+n.textContent+')':n.textContent.trim()).join(' ')).join('\n').trim()+'\n';
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([text],{type:'text/markdown'}));link.download='이번 주 회의 회의록.md';link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      }
      return h('div',{className:'mn'+(saved?' saved':'')},
        h('article',{className:'mn-page',ref:minutesRef},
          h('h3',{'data-md':'# '},'이번 주 회의 회의록'),
          h('p',{className:'mn-meta','data-md':''},'참가자  Alex, Lily, Ben  ·  디자인 방에서  Chris'),
          part(0,'정한 것',[
            point('예약 알림을 간편결제보다 먼저 개발한다.','Lily',16),
            point('알림은 예약 '+timing+'에 앱 푸시로 보내고, 앱이 없으면 문자로 보낸다. 비용은 한 달 '+won(total)+'원이다.','Alex',26),
            point('기본 화면으로 '+when(now.ship[0])+'에 먼저 배포하고, 새 시안은 '+(now.apply?when(now.apply[0]):'나온 뒤')+'에 적용한다.','Lily',84)]),
          part(1,'바뀐 것과 이유',[point('화면 시안이 '+when(AGREED-1)+'에서 '+when(s.mock-1)+'로 늦어져, 기본 화면으로 먼저 배포하기로 했다.','Chris',58)]),
          part(2,'아직 확정하지 않은 것',[point('배포는 검수가 끝나야 확정한다.','Lily',33)]),
          part(3,'할 일',[task('Ryan','알림 서버 연결',when(now.server[0])),task('Alex','기본 화면 개발',when(now.screen[0])),task('Lily','검수',when(now.test[0])+'부터'),task('Alex','배포',when(now.ship[0])),
            task('Chris','화면 시안 전달',when(s.mock-1)),...(now.apply?[task('Alex','시안 적용',when(now.apply[0]))]:[])]),
          part(4,'함께 저장하는 자료',[h('li',{key:'files','data-md':'- '},files.filter(id=>kept[id]).map(nameOf).join(', '))])),
        h('aside',{className:'mn-side'},
          saved?h('div',{className:'mn-done'},icon('keep'),h('h3',null,'회의록을 저장했어요'),h('p',null,'이번 주 회의 파일에서 볼 수 있어요.'))
            :h('div',null,h('h3',null,'저장하기 전에 확인해 주세요'),h('p',null,'글을 눌러 고칠 수 있어요. 시각을 누르면 그 말로 이동해요.')),
          h('dl',null,h('dt',null,'저장할 곳'),h('dd',null,icon('file'),'이번 주 회의 파일'),
            h('dt',null,'볼 수 있는 사람'),h('dd',null,box('bd-seg',button(shared?'':'on','이 방만',()=>setShared(false),{disabled:saved}),button(shared?'on':'','디자인 방도',()=>setShared(true),{disabled:saved}))),
            shared && h('dd',{className:'mn-why'},'Chris와 Ryan도 할 일이 있어요.')),
          h('p',{className:'mn-left'},icon('lock'),'잡담 '+small+'개와 Thor에게 한 질문은 넣지 않았어요.'),
          gone.length>0 && h('p',{className:'mn-left'},icon('clock'),'임시 자료 '+gone.length+'개는 '+(saved?'지웠어요':'저장하면 지워요')+'. 결론은 회의록에 있어요.'),
          h('footer',null,button('mn-file','↓ 파일로 받기',download),button('bd-confirm mn-save'+(saved?' done':''),saved?'✓ 저장함':'저장',save,{disabled:saved})),
          !saved && t<114 && button('mn-back','정리 화면으로 돌아가기',()=>set({phase:'summary'}))));
    }
    // Asked in private, so it stays in Thor's tab until the person who asked shares it.
    function chain(){
      const steps=[['디자인 방  ·  Chris  ·  '+clock(58),'“시안이 금요일에나 나올 것 같아.”'],['영향','목요일에 화면 개발을 시작할 수 없음'],
        ['이번 주 회의  ·  Alex  ·  '+clock(73),'“기본 화면으로 먼저 내면 어때?”'],['확정  ·  '+clock(86),'기본 화면으로 금요일 배포, 시안은 다음 주 월요일에 적용']];
      return h('ol',{className:'bd-chain'},...steps.map(([a,b],i)=>h('li',{key:i,style:{'--i':i}},h('small',null,a),h('b',null,b))));
    }
    function links(){
      const pick=mine.link??0;
      return box('bd-links',h('div',null,...LINKS.map(([name,who],i)=>button(pick===i?'on':'',h(React.Fragment,null,h('small',null,i+1),h('b',null,name),h('span',null,who)),()=>set({link:i}),{key:name}))),
        h('article',null,h('small',null,pick?'다른 후보':'가장 가까운 자료'),h('h3',null,LINKS[pick][0]),h('p',null,LINKS[pick][2]),h('blockquote',null,LINKS[pick][3])));
    }
    const views={report,sheet,schedule:()=>schedule(false),doc:()=>doc(false),slides,sync,options,chain,links};
    const nameOf=id=>kept[id] && SAVED_AS[id] || (TOOLS[id]||MOMENTS[id])[0];
    // Files first, temporary material after them.
    const opened=Object.keys(TOOLS).filter(id=>t>=TOOLS[id][1]).sort((a,b)=>kept[b]-kept[a]);
    const keepSwitch=id=>h('div',{className:'bd-keep',role:'group','aria-label':'자료 보관'},
      button(kept[id]?'':'on temp',h(React.Fragment,null,icon('clock'),'임시'),()=>setKept({...kept,[id]:false}),{title:'회의가 끝나면 지워요. 결론은 카드에 남아요.','aria-pressed':!kept[id]}),
      button(kept[id]?'on':'',h(React.Fragment,null,icon('keep'),'보관'),()=>setKept({...kept,[id]:true}),{title:'방의 파일로 남겨요.','aria-pressed':!!kept[id]}));
    const why=!kind?'':kind==='sheet' && t>=27?'“앱 있는 사람은 푸시로 보내자.”':TOOLS[kind]?TOOLS[kind][2]:kind==='sync' && t>=86?'“기본 화면으로 먼저 내자.”':MOMENTS[kind][1];
    const used=talk.filter(r=>r[3]!=='잡담').length;
    function send(e){
      e.preventDefault();
      const words=text.trim();
      if(words)setSent([...sent,[t,words]]);
      setText('');
      e.currentTarget.querySelector('input').blur();
    }
    // Voice is written down as plain lines. A sent message is a bubble, on the right when it is mine.
    function message(m){
      if(m.sys)return h('p',{key:m.at,className:'bd-sys'+(m.ok||m.words.startsWith('Chris')?' ok':'')},icon(m.ok||m.words.startsWith('Chris')?'keep':'lock'),h('span',null,m.words));
      const kind=m.chat?'sent':'voice', mineToo=m.chat && m.who==='Alex';
      return h('div',{key:m.at,className:'bd-line '+kind+(mineToo?' mine':'')+(m.tag==='잡담'?' off':'')+(m.used?' used':'')+(m.room?' away':''),'data-who':m.who,'data-at':m.at},
        h('header',null,h('span',{className:'bd-kind',title:m.chat?'보낸 메시지':'음성을 받아 적음'},icon(m.chat?'chat':'mic'),m.room?'디자인 방에서':m.chat?'메시지':'음성'),
          h('b',null,m.who),h('i',null,m.tag||(m.used?'판에 반영':'')),h('time',null,clock(Math.floor(m.at)))),
        box('bd-words',h('p',null,m.words),
          m.card?.file && h('div',{className:'bd-file'},icon('file'),h('span',null,h('b',null,m.card.file),h('small',null,m.card.note))),
          m.card?.poll && h('div',{className:'bd-poll'},...m.card.poll.map(([name,n])=>h('span',{key:name,style:{'--v':n/6}},name,h('b',null,n+'표'))))));
    }
    function thorTab(){
      const [asked]=thor, notes=[h('p',{key:'private',className:'bd-private'},icon('lock'),'Alex에게만 보이는 대화예요')];
      if(t>=66)notes.push(h('div',{key:'alert',className:'bd-bubble'},h('b',null,ALERT[0]),h('p',null,ALERT[1])));
      if(t>=asked[0])notes.push(h('div',{key:'q',className:'bd-bubble me'},asked[1]),h('div',{key:'a',className:'bd-bubble answer'},asked[2],chain(),
        h('footer',null,h('small',null,kind==='chain'?'팀 화면에 띄웠어요':'팀에는 보이지 않아요'),button('bd-share',kind==='chain'?'✓ 팀에 공유함':'팀에 공유',()=>set({tool:'chain',tab:'thor'}),{disabled:kind==='chain'}))));
      return notes.length>1?notes:h('p',{className:'bd-empty'},'내 작업에 영향이 있는 변화가 생기면 여기에 알려 줘요.');
    }
    const draft=t>=94 && t<96?thor[0][1]:'';
    // Both rooms at the same moment. Odin asks the speaker before anything leaves the room.
    function relay(){
      const sentNow=t>=59 || mine.relay==='sent', skipped=!sentNow && mine.relay==='skip', words='시안이 금요일에나 나올 것 같아.';
      const line=([at,who,said])=>message({at,who,words:said});
      const room=(name,viewer,people,cls,body)=>h('section',{className:'rl-window '+cls},
        h('header',null,icon('voice'),h('b',null,name),h('span',{className:'bd-live'},'● '+clock(Math.floor(t))),h('small',null,people),cls==='from' && t<56.4 && mine.review!=='open' && h('span',{className:'rl-dot'},'확인할 것 1'),h('em',null,viewer+'의 화면')),
        h('div',{className:'rl-feed'},...body),h('div',{className:'bd-box'},h('span',null,'메시지 보내기'),h('span',{className:'sd'},icon('up'))));
      const isOpen=t>=56.4 && t<56.8 || mine.review==='open', approved=t>=56.8 || mine.review==='ok', back=mine.review==='back';
      // Quiet on purpose: no sound and no window over the talk. Chris opens it when there is time.
      const quiet=!approved && !isOpen && !back && h('button',{key:'quiet',type:'button',className:'rl-quiet',onClick:()=>set({review:'open'})},icon('slides'),
        h('span',null,h('b',null,'서비스 소개서에 장표 추가 요청'),h('small',null,'이번 주 회의에서  ·  하던 이야기 끝나고 봐도 돼요')),h('em',null,'보기'));
      const review=!approved && isOpen && !back && h('div',{key:'review',className:'rl-ask rl-review'},
        h('small',null,icon('lock'),'서비스 소개서.pptx  ·  디자인 팀 관리'),h('h3',null,'이 장표를 넣을까요?'),
        box('rl-slide',slide(1)),
        h('label',null,h('span',null,'제목'),h('input',{className:'bd-type',value:deckTitle,onChange:e=>setHeadline(e.target.value),onKeyDown:e=>['Enter','Escape'].includes(e.key) && e.currentTarget.blur()})),
        h('footer',null,h('small',null,'승인해야 소개서가 바뀌어요'),button('rl-skip','돌려보내기',()=>set({review:'back'})),
          button('bd-confirm rl-approve',headline?'고쳐서 승인':'승인',()=>set({review:'ok'}))));
      const done=(approved || back) && message({at:56.8,sys:true,words:back?'소개서는 바꾸지 않고 돌려보냈어요':'Chris가 '+(headline===null && t<56.8?'':'제목을 고쳐서 ')+'승인했어요'});
      const ask=t>=58 && h('div',{key:'ask',className:'rl-ask'+(sentNow?' sent':'')},
        h('small',null,icon('made'),'Odin  ·  Chris에게만 보여요'),
        h('h3',null,sentNow?'이번 주 회의에 보냈어요':skipped?'보내지 않았어요':'이번 주 회의에도 알릴까요?'),
        h('p',null,skipped?'이 말은 디자인 방에만 남아요.':'그 방에서는 시안이 수요일에 나온다고 알고 있어요.'),
        !skipped && box('rl-message',h('small',null,sentNow?'보낸 메시지':'보낼 메시지'),h('b',null,words),
          box('rl-tags',...['화면 개발  ·  Alex','검수  ·  Lily','배포  ·  Alex'].map(x=>h('span',{key:x},x)))),
        !skipped && h('footer',null,h('small',null,sentNow?'다른 대화는 보내지 않았어요':'이 말만 보내요. 다른 대화는 이 방에 남아요.'),
          !sentNow && button('rl-skip','보내지 않기',()=>set({relay:'skip'})),
          !sentNow && button('bd-confirm rl-send','보내기',()=>set({relay:'sent'}))));
      return h('div',{className:'rl-stage'+(sentNow?' sent':''),role:'dialog','aria-label':'디자인 방에서 이번 주 회의로 메시지 보내기'},
        h('h2',null,t<57?'소개서는 디자인 팀이 확인해요':'같은 시각, 디자인 방'),
        room('디자인','Chris','Chris, Ryan','from',[line(design[0]),quiet,review,done,...design.slice(1).filter(()=>t>=57).map(line),ask]),
        h('div',{className:'rl-way','aria-hidden':true},h('i'),icon('chat'),h('i')),
        room('이번 주 회의','Alex','Alex, Lily, Ben','to',[...talk.filter(([at])=>at<58).slice(-4).map(([at,who,said,tag,,typed])=>message({at,who,words:said,tag,chat:typed,used:tag!=='잡담'})),
          ...reviews.filter(([at])=>at===55 || at===56.8 && approved).map(([at,words])=>message({at,sys:true,words})),
          sentNow && message({at:58,who:'Chris',words,tag:'변경',room:'디자인 방',chat:true,used:true})]));
    }
    return h('section',{className:'demo-desk board'+(side?'':' side-closed'),'data-tool':kind||'','aria-label':'통화와 결정판'},
      t>=56 && t<60 && relay(),
      box('bd-stage',
        h('header',{className:'bd-top'},icon('voice'),h('b',null,'이번 주 회의'),h('span',{className:'bd-live'+(over?' off':'')},(over?'끝남  ':'● ')+clock(over?110:Math.floor(t))),
          h('small',null,over?'회의가 끝났어요':listening?'Odin이 듣고 있어요  ·  오간 말 '+talk.length+'  ·  판에 올린 말 '+used:'듣기를 멈췄어요. 누구나 다시 켤 수 있어요.'),
          !over && button('bd-listen'+(listening?'':' off'),h(React.Fragment,null,icon(listening?'pause':'mic'),listening?'듣기 멈추기':'다시 듣게 하기'),()=>setListening(!listening)),
          button('bd-toggle',icon('panel'),()=>setSide(!side),{'aria-label':side?'대화 패널 닫기':'대화 패널 열기',title:side?'대화 패널 닫기':'대화 패널 열기','aria-expanded':side})),
        box('bd-main'+(ended?' ended':''),
          ended && h('header',{className:'bd-summary'},h('div',null,h('h2',null,'오늘 회의 정리'),h('small',null,'Odin이 만듦  ·  “좋아. 이대로 가자.”')),null),
          h('div',{ref:kanban,className:'bd-kanban'+(ended?' open':''),'aria-label':'결정 칸반보드'},...COLUMNS.map(([name,tone])=>{
            const list=cards.filter(card=>card.column===name);
            // The summary has no reason to show an empty column of open problems.
            if(ended && tone==='warn' && !list.length)return null;
            return h('section',{key:name,className:tone,'data-column':name,
              onDragOver:e=>{e.preventDefault();e.currentTarget.classList.add('over')},
              onDragLeave:e=>e.currentTarget.classList.remove('over'),
              onDrop:e=>{e.preventDefault();e.currentTarget.classList.remove('over');const id=e.dataTransfer.getData('text/plain');if(id)set({moves:{...mine.moves,[id]:name}})}},
              h('header',null,h('b',null,name),h('span',null,list.length)),
              ...list.map(card=>{
                const [who,at,words]=SOURCE[card.id];
                return h('article',{key:card.id,draggable:true,'data-decision':card.id,'data-column':name,'data-state':card.byHand?name:card.state,
                  onDragStart:e=>e.dataTransfer.setData('text/plain',card.id)},
                  h('div',null,h('b',null,card.title),name==='확정' && !ended && h('em',null,card.date),['변경','막힘'].includes(card.state) && !card.byHand && h('i',null,card.state),ended && box('bd-files',...[...FILES[card.id],...(card.id==='alarm' && kept.sheet?['sheet']:[])].map(id=>button('',icon(id),()=>set({tool:id}),{key:id,title:nameOf(id),'aria-label':nameOf(id)+' 열기'})))),
                  (name!=='확정' || ended) && h('p',null,card.note),
                  card.byHand && h('small',null,'Alex가 옮김'),
                  ended && h('blockquote',null,'“'+words+'”',h('small',null,who+'  ·  '+(at?clock(at):'메시지'))));
              }));
          })),
          ended && materials(),
          ended && over && minutes(),
          kind?h('div',{className:'bd-widget'},
            h('nav',{className:'bd-tabs','aria-label':'열린 도구'},
              ...opened.map(id=>h('button',{type:'button',key:id,className:id+(kind===id?' on':'')+(kept[id]?'':' temp')+(editing && (kind===id || kind==='sync' && ['schedule','doc'].includes(id))?' ai-tab':''),style:{'--for':aiEdit?.[3]+'s'},onClick:()=>{setPinned(null);set({tool:id})}},icon(id),h('span',null,kind===id?nameOf(id):nameOf(id).replace(/\.\w+$/,'')),!kept[id] && h('small',null,'임시'),
                ['schedule','doc'].includes(id) && late('ship') && h('i',{'aria-label':'확인 필요'}))),
              MOMENTS[kind] && h('button',{type:'button',key:kind,className:'on moment'+(kind==='options' && !kept.options?' temp':'')},icon('made'),nameOf(kind),kind==='options' && !kept.options && h('small',null,'임시')),
              pinned && wanted && wanted!==pinned && h('button',{type:'button',key:'offer',className:'offer',onClick:()=>setPinned(null)},'‘'+(TOOLS[wanted]||MOMENTS[wanted])[0]+'’ 열기'),
              h('button',{type:'button',key:'pin',className:'pin'+(pinned?' on':''),'aria-pressed':!!pinned,title:'이 도구를 계속 보기',onClick:()=>setPinned(pinned?null:kind)},icon('pin'),pinned?'고정됨':'고정')),
            box('bd-why',h('span',null,kind==='options'?'우리 도구로 보여 줄 수 없어 Odin이 화면을 만들었어요':kind==='chain'?'결정 이유':'Odin이 열었어요'),h('b',null,why),editing && h('span',{key:beat,className:'ai-status',role:'status',style:{'--for':aiEdit[3]+'s'}},h('span',{className:'doing'},h('i'),'Odin이 '+aiEdit[1]),h('span',{className:'done'},'✓ Odin이 '+aiEdit[2])),OWNER[kind]?h('span',{className:'bd-owner'},icon('lock'),OWNER[kind]+' 관리'):kind in KEEP && kind!=='report' && keepSwitch(kind)),
            h('div',{key:kind,className:'bd-view '+kind},views[kind]()))
            :!ended && box('bd-wait',h('span',null,'필요한 도구가 여기에 열려요')))),
      side && h('aside',{className:'bd-side'},
        t>=66 && t<75 && tab==='talk' && h('div',{className:'bd-thor',role:'status'},h('small',null,'Thor  ·  Alex에게만 보여요'),h('b',null,ALERT[0]),h('p',null,ALERT[1])),
        h('nav',{className:'bd-nav'},button(tab==='talk'?'on':'','대화',()=>set({tab:'talk'})),
          button(tab==='thor'?'on':'',h(React.Fragment,null,icon('lock'),'Thor에게만',t>=66 && t<94 && h('i',{'aria-label':'새 알림'})),()=>set({tab:'thor'}))),
        h('div',{ref:log,key:tab,className:'bd-log '+tab},tab==='talk'?feed.flatMap(m=>m.at===13 && t>=14?[message(m),firstCard]:m.at===18 && t>=19?[message(m),remindCard]:[message(m)]):thorTab()),
        tab==='talk' && h('div',{className:'bd-dictation'+(listening && !over?'':' off')},icon('mic'),over?'받아 적기를 마쳤어요':listening?'음성을 받아 적는 중':'받아 적기를 멈췄어요',listening && !over && h('span',{'aria-hidden':true},h('i'),h('i'),h('i')),t>=35 && t<47 && h('em',null,'Lily 마이크 꺼짐')),
        tab==='talk'
          ? h('form',{className:'bd-box bd-type',onSubmit:send},h('input',{value:text,placeholder:'메시지 보내기','aria-label':'메시지',onChange:e=>setText(e.target.value),onKeyDown:e=>e.key==='Escape' && e.currentTarget.blur()}),h('button',{className:'sd','aria-label':'보내기'},icon('up')))
          : h('div',{className:'bd-box'+(draft?' w':'')},h('span',null,draft||'Thor에게 말하기'),h('span',{className:'sd'},icon('up')))));
  }
  const desk=React=>{
    const {time:t,beat,auto}=window.projectMeeting;
    return auto && t>=4.6 ? React.createElement(Board,{React,t,beat}) : null;
  };
  desk.plan=plan;
  return desk;
})();
