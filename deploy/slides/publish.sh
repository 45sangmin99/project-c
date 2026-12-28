#!/bin/bash
# Update an existing standalone slide host. Never touch the website or its TLS container.
set -Eeuo pipefail

if [[ $EUID != 0 || $# != 3 ]]; then
  echo 'Usage: sudo bash publish.sh <dns-name> <standalone.html> <sha256>' >&2
  exit 2
fi

host=$1
source_file=$2
expected=$3
[[ $host =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ && $host == *.* && $expected =~ ^[a-f0-9]{64}$ ]]
[[ -s $source_file && -f $source_file ]]
here=$(cd -- "$(dirname -- "$0")" && pwd)
name=sphinx-assessment-slides
root=/opt/$name
tls=/etc/sphinx-https/tls
exec 9>"/run/lock/$name.lock"
flock -n 9
[[ -s $root/index.html && -s $root/nginx.conf ]]
[[ $(docker inspect -f '{{.State.Running}}' "$name") == true ]]
image=$(docker inspect -f '{{.Image}}' "$name")
[[ $image =~ ^sha256:[0-9a-f]{64}$ ]]

# Stage under the target filesystem so the final file move is atomic.
stage=$(mktemp -d "$root/.staging.XXXXXXXX")
probe=
backup=
old=
switching=false
finish() {
  local status=$?
  trap - EXIT
  set +e
  if [[ -n $probe ]]; then docker rm -f "$probe" >/dev/null; fi
  if $switching; then
    echo 'Slide verification failed. Restoring the previous version.' >&2
    for path in index.html nginx.conf; do
      install -m 0644 "$backup/$path" "$stage/$path" && mv -f "$stage/$path" "$root/$path"
    done
    if [[ -n $old ]]; then
      if docker inspect "$old" >/dev/null 2>&1; then
        if docker inspect "$name" >/dev/null 2>&1; then docker rm -f "$name" >/dev/null; fi
        docker rename "$old" "$name"
      fi
      docker start "$name" >/dev/null
    fi
  fi
  rm -f -- "$stage/index.html" "$stage/nginx.conf" "$stage/received"
  rmdir -- "$stage"
  exit "$status"
}
trap finish EXIT
trap 'exit 130' HUP INT TERM

install -m 0644 "$source_file" "$stage/index.html"
echo "$expected  $stage/index.html" | sha256sum -c -
sed "s/__SLIDE_HOST__/$host/g" "$here/nginx.conf.template" > "$stage/nginx.conf"
chmod 0644 "$stage/nginx.conf"
chmod 0755 "$stage"

serve() {
  local path=$1
  shift
  docker run -d "$@" --user 101:101 --read-only --cap-drop ALL \
    --security-opt no-new-privileges --memory 64m --pids-limit 64 \
    --tmpfs /tmp:rw,nosuid,nodev,noexec,size=8m,mode=1777 \
    --mount "type=bind,src=$path,dst=/srv/slides,readonly" \
    --mount "type=bind,src=$tls,dst=/etc/nginx/tls,readonly" \
    --log-opt max-size=3m --log-opt max-file=2 --entrypoint nginx \
    "$image" -c /srv/slides/nginx.conf -g 'daemon off;'
}

verify() {
  local port=$1
  local -a client=(curl --noproxy '*' --silent --show-error --max-time 8 --resolve "$host:$port:127.0.0.1")
  "${client[@]}" -f --retry 5 --retry-all-errors --retry-delay 1 "https://$host:$port/" -o "$stage/received"
  echo "$expected  $stage/received" | sha256sum -c -
  "${client[@]}" -f "https://$host:$port/AI-Demo.html" -o "$stage/received"
  echo "$expected  $stage/received" | sha256sum -c -
  [[ $("${client[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' "http://$host:$port/?check=1") == "308 https://$host:8080/?check=1" ]]
  [[ $("${client[@]}" -o /dev/null -w '%{http_code}' "https://$host:$port/nginx.conf") == 404 ]]
}

# Test with the same image and certificate on loopback before touching port 8080.
probe=$(serve "$stage" -p 127.0.0.1::8080)
binding=$(docker port "$probe" 8080/tcp)
[[ $binding =~ ^127\.0\.0\.1:[0-9]+$ ]]
verify "${binding##*:}"
docker rm -f "$probe" >/dev/null
probe=

if cmp -s "$stage/nginx.conf" "$root/nginx.conf" && cmp -s "$stage/index.html" "$root/index.html"; then
  verify 8080
  echo "Slides already current: $expected"
  exit 0
fi

install -d -m 0700 "/var/backups/$name"
backup=$(mktemp -d "/var/backups/$name/$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")
cp -p "$root/index.html" "$root/nginx.conf" "$backup/"
echo "Backup: $backup"
switching=true
if ! cmp -s "$stage/nginx.conf" "$root/nginx.conf"; then
  old="$name-${backup##*/}"
  docker stop -t 5 "$name" >/dev/null
  docker rename "$name" "$old"
  mv -f "$stage/nginx.conf" "$root/nginx.conf"
  mv -f "$stage/index.html" "$root/index.html"
  serve "$root" --name "$name" --restart unless-stopped -p 0.0.0.0:8080:8080 >/dev/null
else
  mv -f "$stage/index.html" "$root/index.html"
fi
verify 8080
switching=false
if [[ -n $old ]]; then echo "Previous container (stopped): $old"; fi
echo "Slides ready: $expected"
