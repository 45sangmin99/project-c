// CodeMirror is built into assets/editor.js. No CDN or package manager at runtime.
import {EditorState,Compartment} from '@codemirror/state';
import {EditorView,lineNumbers,drawSelection,highlightActiveLine,highlightActiveLineGutter,
  highlightSpecialChars,keymap,placeholder,dropCursor} from '@codemirror/view';
import {history,historyKeymap,defaultKeymap,indentWithTab,undo,redo} from '@codemirror/commands';
import {bracketMatching,syntaxHighlighting,HighlightStyle,indentOnInput} from '@codemirror/language';
import {highlightSelectionMatches,searchKeymap,openSearchPanel} from '@codemirror/search';
import {javascript} from '@codemirror/lang-javascript';
import {python} from '@codemirror/lang-python';
import {markdown} from '@codemirror/lang-markdown';
import {json} from '@codemirror/lang-json';
import {tags as t} from '@lezer/highlight';

const languages = {py:python,js:javascript,ts:()=>javascript({typescript:true}),md:markdown,json};
const colors=HighlightStyle.define([
  {tag:[t.keyword,t.modifier,t.controlKeyword],color:'#cf95ea'},
  {tag:[t.string,t.regexp,t.literal,t.url],color:'#b2db93'},
  {tag:[t.number,t.bool,t.null,t.atom],color:'#f6bd89'},
  {tag:[t.propertyName,t.variableName],color:'#9ed8fc'},
  {tag:[t.comment,t.quote,t.meta],color:'#92a7ba',fontStyle:'italic'},
  {tag:[t.typeName,t.className,t.labelName,t.special(t.variableName)],color:'#72dad3'},
  {tag:[t.function(t.variableName),t.function(t.propertyName)],color:'#ffdc98'},
  {tag:[t.separator,t.operator,t.punctuation,t.processingInstruction],color:'#c8d6e5'},
  {tag:t.heading,color:'#76b5ff',fontWeight:'700'},
  {tag:t.strong,color:'#ffd59f',fontWeight:'700'},
  {tag:t.emphasis,fontStyle:'italic'},
  {tag:t.monospace,color:'#a4dbb0'},
  {tag:t.link,textDecoration:'underline'}
]);
const korean={
  'Find':'찾기','Replace':'바꾸기','next':'다음','previous':'이전','all':'모두','match case':'대소문자',
  'by word':'단어 단위','regexp':'정규식','replace':'바꾸기','replace all':'모두 바꾸기',
  'close':'닫기','Go to line':'줄로 이동','go':'이동','No matches':'일치하는 결과가 없습니다.'
};

function mount(parent,callbacks){
  const wrap=new Compartment(),tabs=new Map();
  let file,view;
  const wrapping=()=>callbacks.wrap()?EditorView.lineWrapping:[];
  function position() {
    const {doc,selection}=view.state;
    const pos=selection.main.head,line=doc.lineAt(pos);
    return {line:line.number,col:pos-line.from+1,length:doc.length};
  }
  function stateFor(f){
    const lang=languages[f.name.split('.').pop().toLowerCase()];
    return EditorState.create({doc:f.text,extensions:[
      EditorState.phrases.of(korean),EditorState.tabSize.of(4),EditorView.theme({},{dark:true}),
      EditorState.readOnly.of(!!f.readonly),EditorView.editable.of(!f.readonly),
      EditorView.contentAttributes.of({'aria-label':f.name+(f.readonly?' 읽기 전용':' 편집기'),spellcheck:'false',autocapitalize:'off',...(f.readonly?{tabindex:'0'}:{})}),
      lineNumbers(),highlightActiveLine(),highlightActiveLineGutter(),highlightSpecialChars(),
      history(),drawSelection(),dropCursor(),indentOnInput(),bracketMatching(),highlightSelectionMatches(),
      syntaxHighlighting(colors),lang?lang():[],wrap.of(wrapping()),placeholder(f.placeholder||''),
      keymap.of([
        {key:'Mod-s',preventDefault:true,run:()=>{callbacks.save();return true;}},
        {key:'Mod-Enter',run:()=>{callbacks.run();return true;}},
        {key:'Mod-`',run:()=>{callbacks.terminal();return true;}},
        ...searchKeymap,...historyKeymap,...defaultKeymap,indentWithTab
      ]),
      EditorState.changeFilter.of(tr=>{
        if(!tr.docChanged)return true;
        if(f.readonly)return false;
        if(tr.newDoc.length>f.limit && tr.newDoc.length>tr.startState.doc.length){
          callbacks.overflow(f.limit);
          return false;
        }
        return true;
      }),
      EditorView.updateListener.of(update=>{
        if(update.docChanged)callbacks.write(f.id,update.state.doc.toString());
        if(update.docChanged||update.selectionSet)callbacks.cursor(position());
      })
    ]});
  }
  function layout(){
    view.dispatch({effects:wrap.reconfigure(wrapping())});
    view.requestMeasure();
  }
  function open(f,focus=false){
    if(view)tabs.set(file.id,{state:view.state,top:view.scrollDOM.scrollTop,left:view.scrollDOM.scrollLeft});
    const saved=tabs.get(f.id);
    file=f;
    const state=saved?.state||stateFor(f);
    if(!view) view=new EditorView({parent,state});
    else view.setState(state);
    layout();
    view.scrollDOM.scrollTop=saved?.top||0;
    view.scrollDOM.scrollLeft=saved?.left||0;
    callbacks.cursor(position());
    if(focus)view.focus();
  }
  function insert(text,replace=false){
    if(file.readonly)return false;
    const {from,to}=replace?{from:0,to:view.state.doc.length}:view.state.selection.main;
    const value=text.replace(/\r\n?/g,'\n');
    if(view.state.doc.length-(to-from)+value.length>file.limit){callbacks.overflow(file.limit);return false;}
    view.dispatch({changes:{from,to,insert:value},selection:{anchor:from+value.length},scrollIntoView:true,userEvent:'input.paste'});
    view.focus();
    return true;
  }
  return {open,insert,layout,focus:()=>view.focus(),find:()=>openSearchPanel(view),
    undo:()=>undo(view),redo:()=>redo(view),forget:id=>tabs.delete(id),
    value:()=>view.state.doc.toString(),selection:()=>view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to),
    destroy:()=>{view?.destroy();tabs.clear();}};
}
window.AIBEditor={mount};
