// Simulate the downward API and only mount the environment for this container.
import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
const role=process.argv[2];
for(let i=0;i<1800 && !existsSync('/slot/ready.json');i++) await delay(500);
const env=JSON.parse(readFileSync('/slot/ready.json','utf8'));
if(role!=='sidecar'&&env.COLLECTOR_TOKEN)throw Error('unexpected collector token');
Object.assign(process.env,env);
await import('/opt/desktop/workspace/'+role+'.mjs');
