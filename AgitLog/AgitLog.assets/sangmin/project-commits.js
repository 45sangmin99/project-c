// Local, illustrative commits for the project meeting. No external repository required.
window.projectCommit = (() => {
  const commits = {
    test: {
      id: 'd34a8c2', author: 'Chris', ref: '이슈 #142',
      title: '응답이 끊긴 뒤 주문이 중복되는 상황 재현',
      body: '버튼은 한 번만 눌렀습니다. 서버가 주문을 저장한 뒤 응답이 끊겨 앱이 같은 주문을 다시 보냈습니다.',
      file: 'tests/orders.test.ts',
      diff: [
        '+it("응답 유실 후 재시도해도 주문은 한 건이다", async () => {',
        '+  await network.dropNextResponseAfterSave();',
        '+  await checkout.submit(cart);',
        '+  expect(await orders.count()).toBe(1);',
        '+});'
      ]
    },
    retry: {
      id: 'a71ec94', author: 'Alex', ref: 'PR #147',
      title: '주문을 재시도할 때 최초 요청 ID 유지',
      body: '요청 ID를 재시도 함수 밖에서 한 번만 만듭니다. 연결이 끊겨도 서버가 같은 주문임을 식별할 수 있습니다.',
      file: 'src/checkout/submit.ts',
      diff: [
        ' export function submit(cart: Cart) {',
        '+  const requestId = crypto.randomUUID();',
        '   return retryOnTimeout(() =>',
        '-    api.order({ cart, requestId: crypto.randomUUID() })',
        '+    api.order({ cart, requestId })',
        '   );',
        ' }'
      ]
    },
    server: {
      id: 'c2b19f8', author: 'Ryan', ref: '이슈 #142',
      title: '같은 요청 ID에는 기존 주문 번호 반환',
      body: '계정과 요청 ID 조합에 고유 제약을 두고, 같은 요청이 다시 도착하면 첫 주문 번호를 반환합니다.',
      file: 'src/orders/create.ts',
      diff: [
        '-const order = await db.order.create({ data });',
        '+const order = await db.order.upsert({',
        '+  where: { accountId_requestId: { accountId, requestId } },',
        '+  create: { ...data, accountId, requestId },',
        '+  update: {}',
        '+});',
        ' return order.id;'
      ]
    }
  };
  window.demoCommits = commits;
  const labels={test:'재현 테스트',retry:'앱 재시도',server:'서버 중복 검사'};
  function Commit({React,initial,expanded,source}){
    const h=React.createElement;
    const [key,select]=React.useState(initial);
    const [open,setOpen]=React.useState(expanded);
    const root=React.useRef(null);
    React.useLayoutEffect(()=>{
      setOpen(expanded);
      select(initial);
    },[initial,expanded]);
    React.useLayoutEffect(()=>{
      if(!open)return;
      const node=root.current;
      const log=node.closest('.ai-log') || node.parentElement;
      const id=requestAnimationFrame(()=>{
        if(log.classList.contains('ai-log')){
          const r=node.getBoundingClientRect(), b=log.getBoundingClientRect();
          if(r.bottom>b.bottom || r.top<b.top)log.scrollTop+=r.top-b.top-Math.max(4,b.height-r.height-10);
        }else node.scrollIntoView({block:'nearest'});
      });
      return ()=>cancelAnimationFrame(id);
    },[open,key]);
    const c=commits[key];
    return h('div',{ref:root,className:'commit-inline'},
      h('button',{type:'button',className:'commit-ref',title:c.title,
        'data-source':source,'aria-expanded':open,'aria-label':c.ref+' · '+c.id+' 커밋 상세 '+(open?'접기':'보기'),
        onClick:e=>{e.stopPropagation();if(open)select(initial);setOpen(!open)}},
        h('img',{src:'./github.svg',alt:'GitHub'}),h('code',null,c.id),h('span',null,c.ref),h('i',{'aria-hidden':true},open?'⌃':'⌄')),
      open && h('div',{className:'commit-content'},
        h('strong',null,c.title),
        h('small',null,c.file+' · '+c.author),
        h('pre',null,c.diff.map((line,i)=>h('span',{key:i,className:line.startsWith('+')?'added':line.startsWith('-')?'removed':''},line))),
        h('div',{className:'commit-reason'},c.body),
        h('footer',null,'시연용',...Object.keys(commits).filter(id=>id!==key).map(id=>h('button',{key:id,type:'button',onClick:()=>select(id)},labels[id])))));
  }
  return (React,key,expanded=false,source)=>{
    if(key==='issue')key='test';
    if(key==='diff')key='retry';
    return commits[key]?React.createElement(Commit,{React,initial:key,expanded,source}):null;
  };
})();
