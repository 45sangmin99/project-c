#!/bin/zsh
cd "${0:A:h}" || exit 1
agit_ready() {
  /usr/bin/curl -fsS --max-time 1 http://127.0.0.1:17863/api/ai/status 2>/dev/null | /usr/bin/grep -q AgitLog
}
if ! agit_ready; then
  /usr/bin/nohup /usr/bin/python3 "$PWD/server/raon.py" </dev/null >/dev/null 2>&1 &!
  for n in {1..50}; do
    agit_ready && break
    sleep 0.1
  done
fi
if ! agit_ready; then
  echo 'AI 서버를 시작하지 못했습니다. Python 3과 17863 포트를 확인해 주세요.'
  exit 1
fi
/usr/bin/open "$PWD/AgitLog.html"
