# 내 컴퓨터에서 풀이 화면을 눌러 보기 위한 이미지다. 배포에는 쓰지 않는다.
# 배포 이미지의 컴파일러, JDK, 다른 AI의 CLI는 빼고 Pi를 돌리는 데 필요한 것만 넣는다.
FROM node:24-bookworm
WORKDIR /opt/desktop
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
WORKDIR /opt/pi
COPY pi/package.json pi/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
RUN groupadd -g 10000 sphinx && groupadd -g 12000 work && \
    useradd -u 11000 -g 12000 -m agent && useradd -u 11001 -g 12000 -m candidate && \
    chmod 0700 /home/agent /home/candidate && install -d -m 2770 -g work /workspace
WORKDIR /opt/desktop
# workspace/와 testing/은 실행할 때 연결한다. 코드를 고치면 컨테이너만 다시 켜면 된다.
ENTRYPOINT ["node","testing/local/server.mjs"]
