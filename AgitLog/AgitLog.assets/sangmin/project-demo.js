// The presentation iframe owns one clock. One key moves one beat of the meeting.
window.projectMeeting = (() => {
  const guided = new URLSearchParams(location.search).has('guided');
  const auto = guided || new URLSearchParams(location.search).has('autoplay');
  const channels = [{id:'frontend',name:'이번 주 회의'}, {id:'backend',name:'디자인'}];
  const chat = {
    frontend: [
      [5,'사용자 조사 보고서.pdf 올려 뒀어. 예약 놓쳤다는 얘기가 많아.'],
      [2,'개발 일정.xlsx에 걸리는 시간 적어 놨어. 결제 4일, 알림 하루.'],
      [10,'투표는 예약 알림 4표, 간편결제 2표야.'],
      [0,'좋아. 음성으로 얘기하자.']
    ],
    backend: [
      [8,'시안 최종_v4.pdf 올렸어.'],
      [2,'알림 서버는 수요일 오후에 연결할게.']
    ]
  };
  // [second, speaker, words, how Odin used them, room when it is another one, typed instead of said]
  // Lily mutes her microphone at 35 and types until 47.
  const talk = [
    [6,'Lily','결제부터 붙이자.','제안'],
    [8,'Ben','잠깐 물 뜨러 갔다 올게.','잡담'],
    [10,'Alex','알림이 먼저 아냐? 예약 놓쳤다는 얘기 많았잖아.','반대 의견'],
    [11,'Lily','나 소리 잘 들려?','잡담'],
    [13,'Ben','그래서 뭐부터 해?','질문'],
    [16,'Lily','하루면 되네. 그럼 알림부터 하자.','동의'],
    [18,'Ben','알림은 언제 보낼까?','질문'],
    [20,'Lily','하루 전이랑 한 시간 전, 둘 다.','동의'],
    [22,'Ben','문자로 다 보내면 한 달에 얼마나 들어?','도구 요청'],
    [26,'Alex','예산 넘네. 앱 있는 사람은 푸시로 보내자.','제안'],
    [30,'Ben','그럼 금요일에 배포하자.','제안'],
    [33,'Lily','좋아. 검수 끝나면.','조건'],
    [35,'Lily','나 잠깐 마이크 껐어. 주변이 시끄러워서 채팅으로 할게.','잡담',,true],
    [37,'Alex','시안은 언제 나와?','질문'],
    [39,'Lily','Chris가 수요일에 준대.','일정',,true],
    [41,'Lily','검수는 하루면 될 것 같아.','일정',,true],
    [43,'Ben','일정 한눈에 보자.','도구 요청'],
    [47,'Lily','다시 마이크 켰어.','잡담'],
    [48,'Alex','화장실 다녀올게.','잡담'],
    [50,'Lily','공지는 뭐라고 쓰지?','도구 요청'],
    [54,'Ben','서비스 소개서에도 넣자.','도구 요청'],
    [58,'Chris','시안이 금요일에나 나올 것 같아.','변경','디자인 방'],
    [70,'Lily','그럼 배포도 미뤄야 해?','질문'],
    [73,'Alex','기본 화면으로 먼저 내면 어때?','제안'],
    [79,'Ben','시안이 목요일에 나오면?','질문'],
    [81,'Lily','검수를 반나절로 줄이면?','질문'],
    [84,'Lily','검수는 하루 두고, 기본 화면으로 먼저 내자.','동의'],
    [102,'Ben','아까 그 링크 뭐였지?','질문'],
    [108,'Lily','좋아. 이대로 가자.','확정']
  ];
  // Said in the design room. Only the last line leaves it, and only after Chris sends it.
  const design = [
    [56,'Ryan','시안은 어디까지 됐어?'],
    [57,'Chris','사용자 인터뷰가 하나 더 잡혔어.'],
    [57.5,'Chris','시안이 금요일에나 나올 것 같아.']
  ];
  // Edits to a file another team manages: asked, then answered.
  const reviews = [
    [55,'Odin이 디자인 팀에 소개서 장표를 제안했어요'],
    [56.8,'Chris가 제목을 고쳐서 승인했어요. 소개서에 넣었어요']
  ];
  // Files and the poll were posted before the call. Odin reads them for the comparison.
  const posts = [
    [1,'Lily','예약 놓쳤다는 얘기가 많아.',{file:'사용자 조사 보고서.pdf',note:'요청이 가장 많은 기능은 예약 알림'}],
    [2,'Ryan','걸리는 시간 적어 놨어.',{file:'개발 일정.xlsx',note:'결제 4일 · 알림 하루'}],
    [3,'Ben','투표 끝났어.',{poll:[['예약 알림',4],['간편결제',2]]}]
  ];
  // Alex asks Thor one private question. Everything else happens on the board.
  const thor = [
    [96,'왜 기본 화면으로 먼저 배포해?','Chris의 시안이 금요일로 늦어져서 목요일에 화면 개발을 시작할 수 없었어요. 금요일 배포를 지키려고 기본 화면으로 먼저 내기로 했어요.']
  ];
  const END = 118;
  const start = Date.now();
  let time = 0;
  const listeners = new Set();
  const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const snapshot = () => time;
  const feeds = channels.map(({name},i) => ({
    title:name, questions:['지금까지 회의 요약해 줘','내 얘기 나왔어?'],
    read(){
      const t = auto ? time : (Date.now()-start)/1000;
      return {time:elapsedLabel(720+Math.floor(t)), rows:talk.filter(([at,,,,room])=>at<=t && !!room===!!i)
        .map(([at,who,line])=>[who,line,elapsedLabel(720+at),false])};
    }
  }));
  window.roomFeeds['room-12']=feeds[0];
  function useRoom(React,id,tabs,voice){
    const t=React.useSyncExternalStore(subscribe,snapshot);
    const projectRoom=id==='room-12';
    const call=projectRoom?(t<4.6?null:'voice-0'):'meeting';
    React.useLayoutEffect(()=>{
      if(!auto)return;
      voice.join(call);
      if(projectRoom)tabs.setChannel(channels[0]);
    },[id,call]);
    if(!auto)return null;
    if(!projectRoom)return {feed:window.roomFeeds[id],status:'',turns:[],draft:''};
    return {feed:feeds[0],status:channels[0].name+(call?' 음성 연결 중':' 미리보기'),turns:[],draft:''};
  }
  // Each stop shows the pointer on the control the presenter would use.
  // The pointer never clicks, so a presenter can still use every control.
  const targets = {
    2.4:['.room-link[title="프로젝트 회의 서버 입장"]'],
    4.6:['.voice-channel','이번 주 회의'],
    17:['.gu-first .bd-confirm'],
    27:['.bd-method button','푸시'],
    23:['[data-part=when] button','한 시간 전'],
    56.4:['.rl-quiet'],
    56.8:['.rl-approve'],
    59:['.rl-send'],
    114:['.bd-end'],
    118:['.mn-save'],
    80:['.bd-range'],
    86:['.bd-pick[data-plan=basic]'],
    94:['.bd-nav button','Thor에게만'],
    96:['.bd-box .sd'],
    104:['.bd-nav button','대화']
  };
  const reading = {56:'.bd-tabs',57:'.rl-window .bd-line:last-child',58:'.rl-window .bd-line:last-child',11:'.bd-report mark',14:'.gu-first',19:'[data-part=when]',82:'[data-part=test]',60:'.bd-pane.doc',66:'.bd-bar.screen',110:'[data-decision=ship]'};
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  function createPointer(){
    const pointer=document.createElement('div');
    pointer.className='demo-pointer visible';
    pointer.style.transform='translate('+innerWidth*.52+'px,'+innerHeight*.6+'px)';
    pointer.setAttribute('aria-hidden','true');
    pointer.innerHTML='<svg width="28" height="34" viewBox="0 0 28 34"><path d="M2 2 L24 19 L14 20 L20 30 L14 32 L9 22 L2 29 Z" stroke="white" stroke-width="2" stroke-linejoin="round" fill="#171726"/></svg>';
    document.body.append(pointer);
    function find([selector,label]){
      return Array.from(document.querySelectorAll(selector)).find(el=>
        el.offsetWidth && (!label || el.innerText.trim().startsWith(label)));
    }
    return async at=>{
      const press=targets[at] && find(targets[at]);
      const node=press || find([reading[at] || '.bd-line:last-child']) || find(['.room-transcript']);
      if(!node)return;
      pointer.classList.remove('pressed');
      const box=node.getBoundingClientRect();
      pointer.style.transform='translate('+(box.left+box.width*(press?.5:.8))+'px,'+Math.min(innerHeight-38,box.top+box.height*.6)+'px)';
      const motion=pointer.getAnimations().find(a=>a.transitionProperty==='transform');
      if(motion)await motion.finished.catch(()=>{});
      if(!press)return;
      node.classList.add('demo-target');
      pointer.classList.add('pressed');
      await wait(150);
      node.classList.remove('demo-target');
    };
  }
  // These stops lead into the next one by themselves: a typed question, an approval, and a message on its way.
  const drafts = new Set([56.8,59,...thor.map(([at])=>at-2)]);
  const stops = [0,2.4,4.6,11,14,17,19,23,27,30,33,35,41,44,51,55,56,56.4,56.8,57,58,59,60,66,75,80,82,86,94,96,104,110,114,118];
  if(auto){
    const point=createPointer();
    if(location.hash)location.replace('#/');
    let scene=0;
    function render(next){
      if(next===time)return;
      const route=t=>t<2.4?'#/':'#/server/room-12';
      if(route(next)!==route(time))location.replace(route(next));
      time=next;
      // Before joining the call the room shows its chat only. The live talk belongs to the call's side panel.
      document.body.classList.toggle('room-preview',time>=2.4 && time<4.6);
      listeners.forEach(fn=>fn());
    }
    let moving=false;
    async function step(direction){
      if(moving)return;
      let target=scene+direction;
      if(direction<0 && drafts.has(stops[target]))target--;
      if(target<0 || target>=stops.length){
        if(parent!==window)parent.postMessage({type:'nook-boundary',direction},'*');
        return;
      }
      moving=true;
      try{
        if(direction>0)await point(stops[target]);
        scene=target;
        render(stops[scene]);
        if(direction>0 && drafts.has(stops[scene])){
          await wait([56.8,59].includes(stops[scene]) ? 2000 : 700);
          await point(stops[scene+1]);
          render(stops[++scene]);
        }
      }finally{
        moving=false;
      }
    }
    if(guided){
      addEventListener('message',event=>{
        if(event.source===parent && event.data?.type==='nook-step' && [1,-1].includes(event.data.direction))step(event.data.direction);
      });
      if(parent===window)addEventListener('keydown',event=>{
        if(event.repeat || event.target.closest('.bd-type'))return;
        if(['ArrowRight','ArrowDown','PageDown',' '].includes(event.key))step(1);
        if(['ArrowLeft','ArrowUp','PageUp'].includes(event.key))step(-1);
      });
    }else{
      const timer=setInterval(()=>{
        render(Math.min(END,Math.floor((Date.now()-start)/200)/5));
        if(time===END)clearInterval(timer);
      },100);
    }
  }
  return {auto,guided,talk,design,reviews,posts,thor,useRoom,channels,feeds,evidence:()=>null,travelView:'messages',
    get time(){return time},
    get beat(){return stops.filter(at=>at<=time).at(-1)},
    messages(id){return chat[id].map(([author,text],i)=>({author,text,at:start-(chat[id].length-i)*60000}))}
  };
})();
