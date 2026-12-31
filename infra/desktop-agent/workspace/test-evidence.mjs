import {stripVTControlCharacters} from 'node:util';
import {randomUUID} from 'node:crypto';
import {hasMask,redactCommand,sensitive} from './privacy.mjs';

const suites = [
  ['pytest',/(?:^|\s)(?:\S*\/)?pytest(?:\s|$)/],
  ['unittest',/\bpython(?:3(?:\.\d+)?)?\s+-m\s+unittest\b/],
  ['vitest',/\bvitest\b/],['jest',/\bjest\b/],['node',/\bnode\s+.*--test\b/],
  ['go',/\bgo\s+test\b/],['cargo',/\bcargo\s+test\b/],
];
const errorKind = [
  ['assertion',/\b(?:assert|AssertionError|AssertionFailedError|Expected:|Received:)/i],
  ['timeout',/TimeoutError|timed out/i],['syntax',/SyntaxError/],
  ['import',/ImportError|ModuleNotFoundError|Cannot find module/],
  ['compile',/error\[\w+\]|Compilation failed/],
  ['runtime',/\b(?:Value|Type|Range|Reference|Runtime|Index|Key)Error\b/],
];

// 셸 출력은 재생용으로 저장하지 않는다. 마지막 요약과 실제 오류 한 줄만 추린다.
export function summarize(command, raw) {
  const text=stripVTControlCharacters(raw).replaceAll('\r','');
  const lines=text.split('\n').map(l=>l.trim()).filter(l=>l && l.length<2048);
  const failureLine=lines.find(line=>errorKind.some(([,rx])=>rx.test(line)));
  const failure=errorKind.find(([,rx])=>failureLine&&rx.test(failureLine))?.[0];
  const result={};
  if(failure){
    result.failure=failure;
    if(!sensitive(text) && failureLine.length<=512) result.error=failureLine;
  }
  let framework=suites.find(([,rx])=>rx.test(command))?.[0];
  if(!framework && /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b/.test(command)){
    if(/Test Files\s+|VITEST/.test(text)) framework='vitest';
    else if(/Test Suites:/.test(text)) framework='jest';
    else if(/^[#ℹ] tests \d+/m.test(text)) framework='node';
  }
  if(!framework) return failure?{type:'terminal.error',content:result}:null;
  result.framework=framework;
  const summary=lines.findLast(l=>/^(?:=*\s*\d+ (?:passed|failed|error|skipped)|Tests:?\s+\d+|test result: )/.test(l));
  for(const key of ['passed','failed','skipped','errors']){
    const value=summary?.match(new RegExp('(\\d+) '+(key==='errors'?'errors?':key)+'\\b'))?.[1];
    if(value) result[key]=Number(value);
  }
  if(framework==='node') {
    for (const [name,key] of [['pass','passed'],['fail','failed'],['skipped','skipped']]) {
      // Node 23부터는 화면이 없어도 '#' 대신 'ℹ'로 요약한다.
      const value=text.match(new RegExp('^[#ℹ] '+name+' (\\d+)$','m'))?.[1];
      if(value) result[key]=Number(value);
    }
  } else if(framework==='unittest') {
    const total=text.match(/^Ran (\d+) tests? in /m)?.[1];
    const status=lines.findLast(l=>/^(?:OK|FAILED)(?:$| \()/.test(l));
    if(total&&status){
      result.failed=Number(status.match(/failures=(\d+)/)?.[1]??0);
      result.errors=Number(status.match(/errors=(\d+)/)?.[1]??0);
      result.skipped=Number(status.match(/skipped=(\d+)/)?.[1]??0);
      result.passed=Number(total)-result.failed-result.errors-result.skipped;
    }
  }
  const name=lines.map(l=>l.match(/^(?:FAILED|FAIL|--- FAIL:|✖|❯|×|✕|✓|✔|ok \d+ -|not ok \d+ -)\s+(.+?)(?: - | \(|$)/u)?.[1]
    ?? l.match(/^(\S+::\S+) (?:PASSED|FAILED)/)?.[1]).find(Boolean)
    ?? command.match(/(\S+::[\w.:/-]+)/)?.[1];
  if(name && !sensitive(name)) result.test=name;
  const observed=['passed','failed','errors'].some(key=>Number.isInteger(result[key]));
  // 모두 통과했다면 테스트 이름이나 안내에 적힌 오류 이름은 실패가 아니다.
  if(result.passed>0 && !result.failed && !result.errors) {
    delete result.failure;
    delete result.error;
  }
  return {type:'test.result',content:result,...(!observed?{omittedReason:'missing'}:{})};
}

export class Runs {
  previous = new Map();
  start(text) {
    const runId=randomUUID();
    const command=redactCommand(text);
    return {runId,key:'bash/'+runId,text:command??'',secret:command===null,output:'',start:Date.now()};
  }
  finish(run,exitCode,record) {
    const base={source:'terminal',actor:'USER',runId:run.runId,parent:run.key};
    const result=run.secret?null:summarize(run.text,run.output);
    if(result) {
      // 셸이 마스킹 전 값을 오류나 동적 테스트 이름으로 재출력할 수 있다.
      if (hasMask(run.text)) {
        delete result.content.error;
        delete result.content.test;
      }
      if(result.type==='test.result') {
        const key=run.text.trim();
        const prior=this.previous.get(key);
        if(prior) result.content.rerunOf=prior;
        this.previous.set(key,run.runId);
      }
      record({...base,...result});
    }
    record({...base,type:'terminal.exit',content:{exitCode,durationMs:Math.max(0,Date.now()-run.start)}});
  }
}
