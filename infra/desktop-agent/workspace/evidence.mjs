// 같은 선별 규칙을 Sidecar의 첫 디스크 기록 전과 Nest의 압축 전 두 번 적용한다.
import { protectedPath, redactText } from './privacy.mjs';
export { hasMask, protectedPath, redactText, sensitive, unsafeInput } from './privacy.mjs';

const tools = new Set([
  'run_command',
  'command_status',
  'send_command_input',
  'view_file',
  'read_file',
  'list_dir',
  'list_directory',
  'find_by_name',
  'search_file',
  'grep_search',
  'write_to_file',
  'write_file',
  'replace_file_content',
  'multi_replace_file_content',
  'edit_file',
  'search_web',
  'read_url_content',
  'view_content_chunk',
  'view_code_item',
  'view_file_outline',
  'task_boundary',
  'generate_image',
  'browser_subagent',
  'other',
]);
const basicActions = ['fullscreen.exit','tab.hidden','focus.lost','focus.returned','preview','staff.open'];
const fileActions = ['edit.start','edit.end','edit.undo','edit.redo','edit.discard','paste','material.open','edit.compare','edit.accept','edit.reject','edit.partial'];
const counts = ['inputTokens','outputTokens','totalTokens','cachedReadTokens','cachedWriteTokens','thoughtTokens'];
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const hash = /^[a-f0-9]{64}$/;
const number = (value) => Number.isSafeInteger(value) && value >= 0;
const sources = {
  hook: ['prompt.submit','agent.stop','tool.call','tool.result'],
  gateway: ['connection.duplicate','connection.lost','connection.restored','session.start','session.restore','session.end','model.unlinked'],
  file: ['file.create','file.modify','file.delete','file.excluded'],
  terminal: ['terminal.command','terminal.exit','test.result','terminal.error'],
  acp: ['chat.send','chat.answer','chat.usage','tool.progress'],
  runner: ['chat.send','chat.answer','file.write','tool.call','tool.result','chat.cancel','model.request','model.response','model.retry','agent.start','agent.end','tool.decision'],
  web: ['staff.send','staff.message','web.action','file.read','web.file.write','web.file.delete','tool.decision','chat.send','chat.answer','chat.attempt','chat.failure','chat.cancel','session.start','session.end','session.create','session.update','session.remove','session.undo','git.commit','git.merge','git.branch','git.switch','git.tree','git.failed'],
};
// 우리 게이트웨이로 실행하는 Pi만 남기는 기록이다. 개인 계정의 CLI에는 쓰지 않는다.
const piOnly = ['model.unlinked','model.request','model.response','model.retry','agent.start','agent.end'];
const sessionChanges = ['session.create','session.update','session.remove','session.undo'];
const stops = ['stop','length','toolUse','error','aborted'];
const textLimit = 512000;
const changeLimit = 384*1024;
const reasons = ['sensitive','restricted','unsupported','missing','binary','oversize','changed','unlinked','interrupted'];

/**
 * 투영 결과에 입력의 알 수 없는 키나 객체가 남아선 안 된다. 새 형식은 새 고지에 동의한 응시에서만 사용한다.
 * @param {{type:string,source:string,content:Record<string,unknown>,omittedReason?:string}} event
 * @param {string} provider
 * @param {boolean} enhanced
 * @param {boolean} [cliDetails]
 * @returns {{type:string,content:Record<string,unknown>,observation:'observed'|'unobserved',omittedReason?:string}|null}
 */
export function filterEvidence(event, provider, enhanced, cliDetails=false) {
  const {type, source, content:c} = event;
  const out = {};
  let reason = reasons.includes(event.omittedReason) ? event.omittedReason : undefined;
  const omit = (why) => { reason ??= why; return undefined; };
  const unknown = () => enhanced ? {
    type:'observation.omitted', content:{}, observation:'unobserved', omittedReason:reason ?? 'unsupported',
  } : null;
  const copyNumbers = (...keys) => {
    for(const key of keys) if(number(c[key])) out[key]=c[key];
  };
  const pi = provider==='pi';
  // 도구 입력과 모델 호출마다의 글은 이를 알린 새 고지에 동의한 응시에서만 남긴다.
  const body = pi && cliDetails;
  // 가리고 남은 글을 돌려준다. 남길 수 없으면 까닭을 적고 undefined를 돌려준다.
  const masked = (value, limit) => {
    if(value.length>limit) return omit('oversize');
    const text=redactText(value.replace(/[^\P{Cc}\n\r\t]/gu,''));
    if(text===null) return omit('sensitive');
    return text;
  };
  const copyText = (key, limit) => {
    if(typeof c[key] !== 'string') return omit('missing');
    if(pi) {
      const text=masked(c[key],limit);
      if(text!==undefined) out[key]=text;
      return;
    }
    if(c[key].length>limit) return omit('oversize');
    const text=redactText(c[key]);
    if(text===null || text.length>limit) return omit('sensitive');
    out[key]=text;
  };
  if (!Object.hasOwn(sources,source) || !sources[source].includes(type)) return unknown();
  if (!enhanced && ['session.start','session.end','session.restore','connection.lost','connection.restored','file.excluded','test.result','terminal.error','chat.attempt','chat.failure','chat.cancel'].includes(type)) return null;
  // 제출하는 폴더가 아닌 워크트리의 이름
  const copyTree = () => {
    if(enhanced && typeof c.tree==='string' && /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,60}$/u.test(c.tree) && redactText(c.tree)===c.tree) out.tree=c.tree;
  };
  const copyUsage = () => {
    if(!c.usage || typeof c.usage!=='object') return;
    const usage=Object.fromEntries(counts.filter(k=>number(c.usage[k])).map(k=>[k,c.usage[k]]));
    if(Object.keys(usage).length) out.usage=usage;
  };
  const copyModel = (...keys) => {
    for(const key of keys)
      if(typeof c[key]==='string' && /^[\w.:/@-]{1,180}$/.test(c[key]) && redactText(c[key])===c[key]) out[key]=c[key];
  };
  if(piOnly.includes(type) || (source==='runner' && ['chat.cancel','tool.decision'].includes(type))) {
    if(!enhanced) return null;
    if(!pi) { omit('restricted'); return unknown(); }
    for(const key of ['requestId','callId']) if(uuid.test(c[key])) out[key]=c[key];
    if(c.purpose==='compaction') out.purpose=c.purpose;
    if(type==='model.unlinked') copyNumbers('status','durationMs');
    else if(type==='model.request') { copyModel('model'); copyNumbers('messages','attempt'); }
    else if(type==='model.response') {
      copyModel('model','responseModel');
      if(stops.includes(c.reason)) out.reason=c.reason;
      copyNumbers('status','durationMs','attempt');
      copyUsage();
      if(c.text && body) copyText('text',textLimit);
    } else if(type==='model.retry') {
      copyNumbers('attempt','maxAttempts','delayMs','status');
      if(['scheduled','success','failed'].includes(c.outcome)) out.outcome=c.outcome;
    } else if(type==='tool.decision') {
      if(typeof c.allow==='boolean') out.allow=c.allow;
    } else if(type==='agent.start') { if(body) copyText('text',textLimit); }
    else if(type==='agent.end') {
      if(stops.includes(c.reason)) out.reason=c.reason;
      copyNumbers('durationMs');
      copyUsage();
      if(c.text && body) copyText('text',textLimit);
    }
  } else if(type.startsWith('git.')) {
    if(!enhanced) return null;
    copyTree();
    if(typeof c.branch==='string') copyText('branch',60);
    if(/^[a-f0-9]{40}$/.test(c.commit)) out.commit=c.commit;
    copyNumbers('files','added','removed','conflicts');
    if(typeof c.text==='string') copyText('text',8192);
  } else if(sessionChanges.includes(type)) {
    copyTree();
    if(!enhanced) return null;
    if(!pi) { omit('restricted'); return unknown(); }
    for(const key of ['sessionId','requestId','forkOf']) if(uuid.test(c[key])) out[key]=c[key];
    if(c.fork===true) out.fork=true;
    if(['ask','auto'].includes(c.approval)) out.approval=c.approval;
    if(['off','minimal','low','medium','high','xhigh','max'].includes(c.effort)) out.effort=c.effort;
    if(typeof c.title==='string') copyText('title',80);
    copyNumbers('restored','kept');
  } else if (type.startsWith('chat.') || type.startsWith('staff.')) {
    if(type.startsWith('chat.')) {
      if(!['raon','antigravity','pi'].includes(provider) ||
          (source === 'acp') !== (provider === 'antigravity')) {
        omit('restricted');
        return unknown();
      }
      if(uuid.test(c.requestId)) out.requestId=c.requestId;
      if(enhanced && uuid.test(c.retryOf)) out.retryOf=c.retryOf;
      if(enhanced && pi && c.steer===true) out.steer=true;
      if(enhanced && pi) copyNumbers('images');
      if(enhanced) copyNumbers('durationMs');
      if(type==='chat.usage') copyNumbers('used','size');
      copyUsage();
      if(['end_turn','cancelled','interrupted','max_tokens','refusal','provider','timeout','sensitive','invalid','disconnected','conflict'].includes(c.reason)) out.reason=c.reason;
    }
    if(type.startsWith('staff.') && /^[a-z0-9][a-z0-9-]{0,39}$/.test(c.person)) out.person=c.person;
    if(type==='staff.send' && typeof c.quote==='string') copyText('quote',300);
    if(['staff.send','staff.message','chat.answer','chat.send'].includes(type)) copyText('text',512000);
  } else if (type==='web.action') {
    if(!basicActions.includes(c.action) && !(enhanced && fileActions.includes(c.action))) return unknown();
    out.action=c.action;
    if(enhanced && fileActions.includes(c.action)){
      if (c.path!==undefined) {
        if(typeof c.path !== 'string' || protectedPath(c.path)) return unknown();
        out.path=c.path;
      }
      copyNumbers('slot');
      if(c.action==='edit.end') copyNumbers('added','removed');
      if(c.action==='paste') copyNumbers('characters');
    }
  } else if(type==='file.excluded') {
    omit('sensitive');
  } else if(type.startsWith('file.') || type.startsWith('web.file.')) {
    if(typeof c.path !== 'string' || protectedPath(c.path)) {
      omit('sensitive');
      return unknown();
    }
    out.path=c.path;
    copyTree();
    if(uuid.test(c.requestId)) out.requestId=c.requestId;
    if(enhanced && type==='file.read' && c.automatic === true) out.automatic=true;
    if(enhanced) {
      for(const key of ['beforeSha256','afterSha256'])
        if(c[key]===null || hash.test(c[key])) out[key]=c[key];
    }
    if (source==='file') {
      copyNumbers('size','previousSize');
      out.binary = c.binary === true;
      if(out.binary) omit('binary');
      else if (c.diff && typeof c.diff==='object') {
        const {added,removed,start,offset}=c.diff;
        if(typeof added !== 'string'||typeof removed !== 'string'||(!number(start)&&!number(offset))) omit('missing');
        else if (added.length+removed.length>changeLimit) omit('oversize');
        else {
          const after=redactText(added), before=redactText(removed);
          if(after===null || before===null) omit('sensitive');
          else out.diff={...(number(start)?{start}:{offset}),added:after,removed:before};
          if(enhanced) {
            out.added=Array.from(added).length;
            out.removed=Array.from(removed).length;
          }
        }
      }
    }
  } else if (type==='tool.call'||type==='tool.result') {
    if(source==='runner' && (!enhanced || !['raon','pi'].includes(provider))) return null;
    if(source==='runner' && uuid.test(c.requestId)) out.requestId=c.requestId;
    out.tool=tools.has(c.tool)?c.tool:'other';
    if(pi) copyTree();
    if(source==='runner' && pi) {
      if(c.path!==undefined) {
        if(typeof c.path!=='string' || protectedPath(c.path)) {
          omit('sensitive');
          return {type,content:out,observation:'unobserved',omittedReason:reason};
        }
        out.path=c.path;
      }
      if(c.command!==undefined && body) copyText('command',textLimit);
      if(Array.isArray(c.changes) && body) {
        const size=c.changes.reduce((sum,e)=>sum+(e?.added?.length??0)+(e?.removed?.length??0),0);
        if(size>changeLimit || c.changes.length>200) omit('oversize');
        else {
          const changes=c.changes.filter(e=>typeof e?.added==='string'&&typeof e?.removed==='string')
            .map(e=>({removed:masked(e.removed,changeLimit),added:masked(e.added,changeLimit)}));
          if(changes.length!==c.changes.length) omit('missing');
          else if(changes.every(e=>e.removed!==undefined&&e.added!==undefined)) out.changes=changes;
        }
      }
      copyNumbers('exitCode','durationMs');
      if(['denied','restricted','cancelled'].includes(c.blocked)) out.blocked=c.blocked;
    }
    if(type==='tool.result' && ['error','success'].includes(c.outcome)) out.outcome=c.outcome;
  } else if(type==='tool.progress') {
    if(['pending','in_progress','completed','failed'].includes(c.status)) out.status=c.status;
    if(uuid.test(c.requestId)) out.requestId=c.requestId;
  } else if(type==='tool.decision') {
    if(typeof c.allow==='boolean') out.allow=c.allow;
  } else if(type==='terminal.command') copyText('text',8192);
  else if(type==='terminal.exit') copyNumbers('exitCode','durationMs');
  else if(type==='test.result'||type==='terminal.error') {
    if(type==='test.result'){
      if(['pytest','vitest','jest','unittest','node','go','cargo'].includes(c.framework)) out.framework=c.framework;
      copyNumbers('passed','failed','skipped','errors');
      if(typeof c.test==='string' && /^[\p{L}\p{N}_\-. /:>$]{1,180}$/u.test(c.test)) copyText('test',180);
      if(uuid.test(c.rerunOf)) out.rerunOf=c.rerunOf;
    }
    if(['assertion','timeout','syntax','import','runtime','compile','unknown'].includes(c.failure)) out.failure=c.failure;
    if(typeof c.error==='string') copyText('error',512);
  }
  if(source==='hook' && enhanced && cliDetails && ['codex','claude','antigravity'].includes(provider)) {
    const native=provider==='codex'||provider==='claude';
    if((native && ['prompt.submit','agent.stop'].includes(type)) ||
       (['tool.call','tool.result'].includes(type) && !['other','send_command_input','task_boundary','generate_image','browser_subagent'].includes(out.tool))) {
      copyText('text',128000);
    }
  }
  return {type,content:out,...(reason ? {observation:'unobserved',omittedReason:reason} : {observation:'observed'})};
}
