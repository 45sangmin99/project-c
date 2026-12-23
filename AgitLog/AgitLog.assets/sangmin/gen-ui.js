// A small renderer for A2UI 1.0 messages: createSurface, updateComponents and updateDataModel.
// The agent sends JSON only. Components outside CATALOG are refused, and no code from a message runs.
// Format: https://a2ui.org/specification/v1.0-a2ui/
window.genUI = (() => {
  const BASIC='https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
  const OWN='https://agitlog.example/catalogs/meeting/v1/catalog.json';
  // Required properties per component. The first group follows the A2UI basic catalog.
  const CATALOG={
    Column:{catalog:BASIC,needs:['children']}, Row:{catalog:BASIC,needs:['children']},
    Text:{catalog:BASIC,needs:['text']}, Button:{catalog:BASIC,needs:['child','action']},
    Slider:{catalog:BASIC,needs:['value','max']}, ChoicePicker:{catalog:BASIC,needs:['options','value']},
    PlanOption:{catalog:OWN,needs:['title','plan','mock','test','value']}, PushPreview:{catalog:OWN,needs:['when']},
    VoteOption:{catalog:OWN,needs:['title','votes','of','option','value']}
  };
  const read=(data,path)=>path.split('/').slice(1).reduce((at,key)=>at?.[key],data);

  // Fold the messages into one surface. Later messages replace only what they name.
  function build(messages){
    const errors=[], parts=new Map(), data={};
    let surface=null;
    if(!Array.isArray(messages))return {errors:['메시지 목록이 아니에요'],parts,data};
    function add(list=[]){
      for(const part of list){
        const known=CATALOG[part.component];
        if(!part.id || !known){errors.push('등록하지 않은 부품: '+(part.component||'이름 없음'));continue}
        if((part['@catalogId']||surface.catalogId)!==known.catalog)errors.push(part.component+': 부품 목록이 달라요');
        for(const key of known.needs)if(part[key]===undefined)errors.push(part.id+': '+key+' 값이 없어요');
        parts.set(part.id,part);
      }
    }
    for(const message of messages){
      if(message.version!=='1.0'){errors.push('버전이 1.0이 아니에요');continue}
      const {createSurface:made,updateComponents:changed,updateDataModel:value}=message;
      if(made){surface=made;Object.assign(data,made.dataModel);add(made.components)}
      else if(!surface)errors.push('createSurface가 먼저 와야 해요');
      else if(changed)add(changed.components);
      else if(value)data[value.path.slice(1)]=value.value;
      else errors.push('모르는 메시지예요');
    }
    if(!parts.has('root'))errors.push('root 부품이 없어요');
    for(const part of parts.values())for(const id of [...(part.children||[]),...(part.child?[part.child]:[])])
      if(!parts.has(id))errors.push(part.id+': '+id+' 부품을 찾을 수 없어요');
    return {surface,parts,data,errors};
  }

  // data holds the live values. write(path,value) and act(event) go back to the board.
  function render(React,{parts},{data,write,act,own,format}){
    const h=React.createElement;
    const get=value=>value && typeof value==='object' && '@path' in value ? read(data,value['@path']) : value;
    const put=(value,next)=>value?.['@path'] && write(value['@path'],next);
    const DRAW={
      Column:p=>h('div',{className:'gu-column'},...p.children.map(draw)),
      Row:p=>h('div',{className:'gu-row'},...p.children.map(draw)),
      Text:p=>{
        const words=String(get(p.text)??''), title=words.match(/^#+\s+(.*)/);
        return title?h('h3',null,title[1]):h('p',{className:p.variant==='caption'?'gu-caption':''},words);
      },
      Button:p=>h('button',{type:'button',className:'bd-confirm',disabled:!!data.done,onClick:()=>act(p.action.event)},data.done?'✓ 팀에서 확정함':draw(p.child)),
      Slider:p=>{
        const value=get(p.value), min=p.min??0;
        return h('label',{className:'bd-slide'},h('span',null,get(p.label)),
          h('input',{type:'range',className:'bd-range','data-part':p.id,min,max:p.max,step:p.steps?(p.max-min)/p.steps:'any',value,'aria-valuetext':format(p.value['@path'],value),onChange:e=>put(p.value,+e.target.value)}),
          h('b',null,format(p.value['@path'],value)));
      },
      ChoicePicker:p=>{
        const picked=get(p.value)||[], many=p.variant==='multipleSelection';
        return h('div',{className:'gu-choice',role:'group','aria-label':get(p.label)||'선택','data-part':p.id},p.label && h('span',null,get(p.label)),
          ...p.options.map(({label,value})=>h('button',{type:'button',key:value,'aria-pressed':picked.includes(value),
            onClick:()=>put(p.value,!many?[value]:picked.includes(value)?picked.filter(v=>v!==value):[...picked,value])},label)));
      },
      ...own
    };
    function draw(id){
      const part=parts.get(id);
      return h(React.Fragment,{key:id},DRAW[part.component](part,{get,put}));
    }
    return draw('root');
  }
  return {build,render,BASIC,OWN};
})();
