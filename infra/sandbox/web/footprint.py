"""Offline Codex footprint test for the disposable CI image. Never use a real account."""
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

cg = Path('/sys/fs/cgroup')
wd = Path('/workspace')
if os.getuid() != 1000 or Path.cwd() != wd or os.environ.get('SPHINX_CI_FIXTURE') != '1':
    sys.exit('Run only in the isolated CI image')
if set(os.listdir('/sys/class/net')) != {'lo'} or any('API_KEY' in k or 'TOKEN' in k for k in os.environ):
    sys.exit('Expected no external network or credentials')

def read_map(path):
    return {k: int(v) for k, v in (line.split() for line in (cg / path).read_text().splitlines())}

def memory(kind):
    return round(int((cg / ('memory.' + kind)).read_text()) / 1048576, 2)

def cpu():
    return read_map('cpu.stat')['usage_usec']

case = sys.argv[1]
result = dict(case=case, limit=memory('max'), cpu=(cg/'cpu.max').read_text().strip(),
              swap=(cg/'memory.swap.max').read_text().strip(), harness=memory('current'))
assert result['swap'] == '0'
assert not Path('/var/run/docker.sock').exists()
home = Path('/home/node/.codex')
home.mkdir(mode=0o700)
for name in ('tracksuit', 'technology-advice'):
    for item in json.loads(Path('/opt/' + name + '.json').read_text()):
        dest = wd / name / item['path']
        if not dest.resolve().is_relative_to(wd / name):
            raise ValueError('Unexpected fixture path')
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('x') as f:
            f.write(item['text'])

# No repository-supplied code is executed. Only these fixed test commands may be replayed.
files = sorted((wd / 'tracksuit/data/raw').glob('*.csv'))
count = sum(sum(1 for _ in csv.reader(io.StringIO(f.read_text()))) for f in files)
commands = [
    'find technology-advice -type f | sort | head -10',
    """python3 -c "import csv,glob; print(sum(1 for p in glob.glob('tracksuit/data/raw/*.csv') for r in csv.reader(open(p))))" > rows.txt""",
    """node -e "const fs=require('fs');fs.mkdirSync('answer');fs.writeFileSync('answer/count.js','module.exports='+fs.readFileSync('rows.txt','utf8').trim())" """,
    """node --test check.cjs""",
]
Path('check.cjs').write_text("require('node:assert/strict').equal(require('./answer/count.js')," + str(count) + ")")
if case == 'compile':
    Path('example.ts').write_text('export const id = <T>(a:T):T => a;\n' +
                                  ''.join('export const a%d = id(%d);\n' % (i, i) for i in range(1000)))
    commands.append('tsc --noEmit --strict --target es2022 example.ts && touch compile.ok')
if case == 'repeat':
    commands.extend(['node --test check.cjs'] * 16)

def report():
    result.update(peak=memory('peak'), oom=read_map('memory.events')['oom_kill'],
                  end=memory('current'), anonymous=round(read_map('memory.stat')['anon']/1048576,2))
    print('FOOTPRINT ' + json.dumps(result), flush=True)

if case == 'idle':
    p = subprocess.Popen(['codex','app-server'], stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, text=True)
    try:
        init = dict(method='initialize',id=1,params=dict(clientInfo=dict(
            name='sphinx_ci',version='0.1.0',title='Sphinx CI')))
        print(json.dumps(init),file=p.stdin,flush=True)
        for line in p.stdout:
            reply = json.loads(line)
            if reply.get('id') == 1:
                assert 'result' in reply
                break
        else:
            raise RuntimeError('Initialization did not complete')
        print('{"method":"initialized"}',file=p.stdin,flush=True)
        time.sleep(2)
        result.update(status='pass', idle=memory('current'))
        report()
    finally:
        p.terminate()
        p.wait(timeout=6)
    sys.exit(0)

class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if not self.path.endswith('/responses'):
            self.send_error(404)
            return
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        index = result['steps']
        if index == 0:
            result['loaded'] = memory('current')
        result['steps'] += 1
        if index < len(commands):
            cmd = commands[index]
            names = {t.get('name') for t in body.get('tools',[])}
            if 'exec_command' in names:
                name, args = 'exec_command', dict(cmd=cmd, yield_time_ms=30000)
            elif 'shell_command' in names:
                name, args = 'shell_command', dict(command=cmd)
            elif 'shell' in names:
                name, args = 'shell', dict(command=['/bin/sh','-c',cmd])
            else:
                raise RuntimeError('No command tools ' + str(names))
            result['tool'] = name
            item = dict(type='function_call',call_id='call_' + str(index),
                        name=name,arguments=json.dumps(args))
        else:
            item = dict(type='message',role='assistant',id='msg_final',
                        content=[dict(type='output_text',text='fixture complete')])
        rid = 'resp_' + str(index)
        events = [dict(type='response.created',response=dict(id=rid)),
                  dict(type='response.output_item.done',item=item),
                  dict(type='response.completed',response=dict(id=rid,usage=dict(
                       input_tokens=0,output_tokens=0,total_tokens=0)))]
        payload = ''.join('event: '+e['type']+'\ndata: '+json.dumps(e)+'\n\n' for e in events).encode()
        self.send_response(200)
        self.send_header('Content-Type','text/event-stream')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

server = HTTPServer(('127.0.0.1',0), Fixture)
threading.Thread(target=server.serve_forever,daemon=True).start()
home.joinpath('config.toml').write_text(f"""
model_provider = "fixture"
model = "gpt-5.4"
[model_providers.fixture]
name = "CI replay"
base_url = "http://127.0.0.1:{server.server_port}/v1"
wire_api = "responses"
request_max_retries = 0
stream_max_retries = 0
""")
result['steps'] = 0
before = cpu()
start = time.monotonic()
# The entire process runs in a read-only, networkless container with no host mounts.
p = subprocess.run(['codex','exec','--skip-git-repo-check','--ephemeral','--json',
                    '--sandbox','danger-full-access','Replay fixed offline test inputs.'],
                   capture_output=True,text=True, timeout=75)
result.update(seconds=round(time.monotonic()-start,3),cpu_seconds=round((cpu()-before)/1e6,3))
events = [json.loads(line) for line in p.stdout.splitlines() if line.startswith('{')]
finished = [e['item'] for e in events if e.get('type')=='item.completed' and
            e.get('item',{}).get('type')=='command_execution']
result['successes'] = sum(item.get('exit_code')==0 for item in finished)
ok = (p.returncode == 0 and result['steps']==len(commands)+1
      and result['successes']==len(commands) and Path('answer/count.js').is_file()
      and Path('answer/count.js').read_text()=='module.exports='+str(count)
      and (case!='compile' or Path('compile.ok').exists()))
if ok:
    result['digest'] = hashlib.sha256(Path('answer/count.js').read_bytes()).hexdigest()[:12]
else:
    print('Offline failure:',p.returncode,p.stderr[-500:],p.stdout[-860:])
result['status'] = 'pass' if ok else 'fail'
report()
sys.exit(0 if ok else 1)
