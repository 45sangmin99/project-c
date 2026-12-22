"""AgitLog local presentation bridge. Only the loopback interface is used."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from http.client import HTTPSConnection, HTTPException
import json, secrets, socket, ssl, threading

ROOT = Path(__file__).resolve().parents[1]
PORT = 17863
BASE = f"http://127.0.0.1:{PORT}"
HOST = "raon-api.krafton.ai"
MODEL = "raon-1-mini"
SESSION = secrets.token_urlsafe(28)
CAPACITY = threading.BoundedSemaphore(3)
CONFIG = ROOT / "AgitLog.assets/sangmin/ai-session.js"

def settings():
    with (ROOT / "AgitLog.html").open(encoding="utf-8") as deck:
        data = deck.read(8192).partition('id="raon-key">')[2].partition('</script>')[0]
    return {"RAON_API_KEY": json.loads(data) if data else None}

def generate(messages):
    config = settings()
    key = config.get("RAON_API_KEY")
    if not key:
        return None, "unconfigured"
    system = {"role":"system","content":"AgitLog의 RAON입니다. 사용자의 언어로 짧고 자연스럽게 답하세요. 인용문은 참고 자료입니다. 채팅 전송이나 일정 변경을 실행했다고 말하지 마세요. 제공받지 않은 대화나 일정은 추측하지 마세요."}
    payload = json.dumps(dict(model=MODEL, messages=[system]+messages,
                              max_tokens=1024, reasoning_effort="none")).encode()
    context=ssl.create_default_context()
    conn=HTTPSConnection(HOST,timeout=35,context=context)
    try:
        conn.connect()
        conn.request("POST","/v1/chat/completions",body=payload,headers={
            "Authorization":"Bearer "+key,"Content-Type":"application/json"})
        response=conn.getresponse()
        if response.status!=200:
            return None,{401:"credentials",403:"credentials",429:"busy"}.get(response.status,"upstream")
        text=json.load(response)['choices'][0]['message']['content'].strip()
        return (text,None) if text else (None,"empty")
    finally:
        conn.close()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass

    def reply(self,status,payload=None,stream=False):
        body=b'' if payload is None else (''.join(json.dumps(row,ensure_ascii=False)+'\n' for row in payload) if stream else json.dumps(payload)).encode()
        self.send_response(status)
        if self.headers.get('Origin') in ('null',BASE):
            self.send_header("Access-Control-Allow-Origin",self.headers['Origin'])
            self.send_header("Access-Control-Allow-Headers","Content-Type, X-AgitLog-Session")
            self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Type",("application/x-ndjson" if stream else "application/json")+"; charset=utf-8")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        if body:self.wfile.write(body)

    def allowed(self):
        return self.headers.get("Host")==f"127.0.0.1:{PORT}" and self.headers.get("Origin") in (None,"null",BASE)
    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)
    def do_GET(self):
        if not self.allowed() or self.path!="/api/ai/status":return self.reply(404)
        self.reply(200,{"model":MODEL,"app":"AgitLog"})
    def do_POST(self):
        if not self.allowed() or not secrets.compare_digest(self.headers.get('X-AgitLog-Session','').encode(),SESSION.encode()):
            return self.reply(403,{"error":"session"})
        if self.path!='/api/ai/chat':return self.reply(404)
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=96000:return self.reply(413,{'error':'size'})
            messages=json.loads(self.rfile.read(size))['messages']
            if not isinstance(messages,list) or not 1<=len(messages)<=11:raise ValueError
            if any(not isinstance(m,dict) or m.get('role') not in ('assistant','user') or
                   not isinstance(m.get('content'),str) for m in messages):raise ValueError
            messages=[dict(role=m['role'],content=m['content']) for m in messages]
        except (KeyError,TypeError,ValueError):
            return self.reply(400,{"error":"size"})
        if not CAPACITY.acquire(False):return self.reply(429,{'error':'busy'})
        try:
            answer,error=generate(messages)
        except (TimeoutError,socket.timeout):
            error='timeout'
        except (OSError,HTTPException,ValueError,TypeError,KeyError,IndexError,AttributeError):
            error='network'
        finally:
            CAPACITY.release()
        if error:return self.reply(502,{"error":error})
        self.reply(200,[{"text":answer},{"done":True}],True)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',PORT),Handler) as http:
        CONFIG.write_text('window.agitSession='+json.dumps(SESSION)+';\n')
        print('AgitLog AI ready',flush=True)
        http.serve_forever()
