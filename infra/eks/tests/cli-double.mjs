#!/usr/bin/env node
// 로컬 테스트 이미지에서만 쓰는 ACP 대역. 공급사 통신과 실제 인증은 하지 않는다.
import {createInterface} from 'node:readline';
import {execFileSync} from 'node:child_process';
import {hookCommand} from '/opt/desktop/workspace/hook-command.mjs';
import {existsSync,writeFileSync,rmSync} from 'node:fs';
const status='/home/agent/.test-session';
const args=process.argv.slice(2);
if(args[0]==='logout'){rmSync(status,{force:true});process.exit(0)}
if(args.includes('--status'))process.exit(existsSync(status)?0:1);
if(args[0]==='login'){
 process.stdout.write('TEST LOGIN\n');
 process.stdin.once('data',input=>{
   if(!input.toString().includes('login-canary'))process.exit(1);
   writeFileSync(status,'signed-in',{mode:0o600});
   process.exit(0);
 });
}else{
 const send=frame=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...frame})+'\n');
 for await(const line of createInterface({input:process.stdin})){
   const {method,id,params}=JSON.parse(line);
   let result={};
   if(method==='initialize')result={protocolVersion:1,agentCapabilities:{}};
   if(method==='session/new')result={sessionId:'local',models:{currentModelId:'local-test',availableModels:[{modelId:'local-test'}]}};
   if(method==='session/prompt'){
     if(params.prompt.at(-1).text!=='read starter.txt [가림] MAX_CREDITS=18') process.exit(3);
     for (const hookEventName of ['PreToolUse','PostToolUse']){
       const input=JSON.stringify({hookEventName,conversationId:'session-canary',
         toolCall:{id:'id-canary',name:'run_command',args:{CommandLine:'pytest -q'}},
         result:{output:'2 passed canary@example.org',headers:'private-canary'}});
       execFileSync('/bin/sh',['-c',hookCommand],{input});
     }
     send({method:'session/update',params:{sessionId:'local',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'LOCAL_RESPONSE'}}}});
     result={stopReason:'end_turn'};
   }
   if(id!==undefined)send({id,result});
 }
}
