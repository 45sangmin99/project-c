/**
 * 응시 현황판에 문제가 얼마나 빨리 보이는지와 서버의 부담을 잰다.
 *
 *   npm run prepare && npm run build -w @project-c/api
 *   npm run load -w @project-c/api -- 100 500 1000
 *
 * --reviewers 0을 붙이면 현황판 없이 응시자의 요청만 잰다. 둘을 비교하면 현황판이 주는 부담을 알 수 있다.
 * machineIdleRatio가 0.2보다 작으면 다른 프로그램이 바빴을 수 있으므로 다시 잰다.
 * 개발 중인 DB와 저장소는 쓰지 않는다. PostgreSQL 17 컨테이너와 가짜 저장소, API를 따로 켜고 끝나면 지운다.
 */
import { execFile, fork, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import { createDatabase } from '@project-c/database';
import type { MonitoredAttempt } from '@project-c/contracts';
import { startFakeStorage } from './fake-storage.ts';
import {
  type ApplicantMessage,
  type ApplicantPlan,
  type ApplicantStats,
  getPercentiles,
  type IncidentReport,
  type IncidentType,
  MEASURE_MS,
  planIncidents,
  sleepUntil,
} from './plan.ts';
import { watchBoard } from './reviewers.ts';
import { seedApplicants } from './seed.ts';

const DB_PORT = 5497;
const STORAGE_PORT = 9197;
const API_PORT = 4097;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const CONTAINER = `project-c-load-${process.pid}`;
const PASSWORD = randomBytes(16).toString('hex');
const API_DIR = path.join(import.meta.dirname, '..');
const ROOT = path.join(API_DIR, '../..');
const DATABASE_URL = `postgres://postgres:load@127.0.0.1:${DB_PORT}/load`;
/** 응시자 1,000명의 기록을 채우는 시간보다 넉넉하게 잡는다. */
const SEED_MS_PER_APPLICANT = 60;

const execFileAsync = promisify(execFile);
const cleanups: (() => unknown)[] = [];

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { reviewers: { type: 'string', default: '10' } },
  });
  const counts = positionals.map(Number);
  const reviewerCount = Number(values.reviewers);
  if (counts.length === 0 || counts.some((count) => !(count >= 30))) {
    throw new Error('응시자 수를 30 이상으로 적으세요. 예: 100 500 1000');
  }
  await startDatabase();
  const storage = await startFakeStorage(STORAGE_PORT);
  cleanups.push(() => storage.close());
  const apiPid = await startApi();
  const results = [];
  for (const count of counts) {
    const result = await measure(count, reviewerCount, apiPid);
    results.push(result);
    console.log(JSON.stringify(result, null, 2));
  }
  const file = path.join(API_DIR, '.local', `load-${Date.now()}.json`);
  await writeFile(file, JSON.stringify(results, null, 2));
  console.log(`결과: ${file}`);
}

async function startDatabase(): Promise<void> {
  cleanups.push(() =>
    execFileAsync('docker', ['rm', '-f', '-v', CONTAINER]).catch(
      () => undefined,
    ),
  );
  await execFileAsync('docker', [
    'run',
    '--detach',
    `--name=${CONTAINER}`,
    '--env=POSTGRES_PASSWORD=load',
    '--env=POSTGRES_DB=load',
    `--publish=127.0.0.1:${DB_PORT}:5432`,
    'postgres:17-alpine',
    '-c',
    'shared_preload_libraries=pg_stat_statements',
  ]);
  await waitFor(() =>
    // 처음 만드는 동안에는 소켓으로만 열리므로 TCP로 확인한다.
    execFileAsync('docker', [
      'exec',
      CONTAINER,
      'pg_isready',
      '-h',
      '127.0.0.1',
    ]),
  );
  await execFileAsync('npm', ['run', 'db:migrate'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL },
  });
  await queryDb('create extension pg_stat_statements');
}

async function queryDb(query: string): Promise<string> {
  const { stdout } = await execFileAsync('docker', [
    'exec',
    CONTAINER,
    'psql',
    '--username=postgres',
    '--dbname=load',
    '--tuples-only',
    '--no-align',
    `--command=${query}`,
  ]);
  return stdout.trim();
}

/** 측정하는 동안 DB의 시간을 많이 쓴 쿼리 */
async function findHeavyQueries(): Promise<string[]> {
  const rows = await queryDb(`
    select round(total_exec_time)::text || 'ms / ' || calls || '번: ' ||
      left(regexp_replace(query, '\\s+', ' ', 'g'), 140)
    from pg_stat_statements order by total_exec_time desc limit 8`);
  return rows.split('\n');
}

/** 개발 서버가 dist를 다시 만들어도 되도록 복사본을 켠다. */
async function startApi(): Promise<number> {
  const directory = await mkdtemp(path.join(API_DIR, '.local', 'load-'));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  await cp(path.join(API_DIR, 'dist'), directory, { recursive: true });
  const log = createWriteStream(path.join(API_DIR, '.local', 'load-api.log'));
  const api = spawn(process.execPath, [path.join(directory, 'main.js')], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      PORT: String(API_PORT),
      DATABASE_URL,
      REVIEWER_PASSWORD: PASSWORD,
      MODELS_DIR: path.join(API_DIR, '.local', 'models'),
      S3_BUCKET: 'load',
      AWS_ENDPOINT_URL_S3: `http://127.0.0.1:${STORAGE_PORT}`,
      AWS_REGION: 'ap-northeast-2',
      AWS_ACCESS_KEY_ID: 'load',
      AWS_SECRET_ACCESS_KEY: 'load',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  api.stdout.pipe(log);
  api.stderr.pipe(log);
  cleanups.push(() => api.kill());
  if (api.pid === undefined) {
    throw new Error('API를 켜지 못했습니다.');
  }
  await waitFor(async () => {
    const response = await fetch(`${API_URL}/api/health`);
    if (!response.ok) {
      throw new Error(`API ${response.status}`);
    }
  });
  return api.pid;
}

async function measure(
  count: number,
  reviewerCount: number,
  apiPid: number,
): Promise<unknown> {
  const db = createDatabase(DATABASE_URL, { max: 1 });
  const startsAt = Date.now() + 15_000 + count * SEED_MS_PER_APPLICANT;
  const applicants = await seedApplicants(db, count, startsAt);
  await db.$client.end();
  if (Date.now() > startsAt - 1000) {
    throw new Error(
      '기록을 채우는 데 너무 오래 걸려 제때 시작하지 못했습니다.',
    );
  }
  const cookie = await login();
  const tracker = new IncidentTracker();
  const stopped = new AbortController();
  const openedMs: number[] = [];
  const failures: Record<string, number> = {};
  const reviewers = Array.from({ length: reviewerCount }, (_, index) =>
    watchBoard({
      apiUrl: API_URL,
      cookie,
      inviteTokens: applicants.map(({ inviteToken }) => inviteToken),
      // 담당자마다 다른 때에 화면을 연다.
      startsAt: startsAt + index * 1000,
      signal: stopped.signal,
      onAttempts: (attempts, seenAt) => tracker.see(index, attempts, seenAt),
      onOpened: (elapsedMs) => openedMs.push(elapsedMs),
      onFailure: (reason) => {
        failures[reason] = (failures[reason] ?? 0) + 1;
      },
    }),
  );
  const finished = runApplicants(
    {
      apiUrl: API_URL,
      startsAt,
      applicants,
      incidents: planIncidents(count),
    },
    tracker,
  );

  await sleepUntil(startsAt);
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  await queryDb('select pg_stat_statements_reset()');
  const usage = await UsageMeter.start(apiPid);
  await sleepUntil(startsAt + MEASURE_MS);
  const measuredUsage = await usage.stop();
  const heavyQueries = await findHeavyQueries();
  loopDelay.disable();
  stopped.abort();
  await Promise.all(reviewers);
  return {
    applicants: count,
    reviewers: reviewerCount,
    delayMs: tracker.summarize(reviewerCount),
    boardOpenMs: getPercentiles(openedMs),
    boardFailures: failures,
    applicantRequests: await finished,
    usage: measuredUsage,
    heavyQueries,
    measurerLoopDelayP99Ms: Math.round(loopDelay.percentile(99) / 1e6),
  };
}

async function login(): Promise<string> {
  const response = await fetch(`${API_URL}/api/proctoring/reviewer/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) {
    throw new Error(`담당자로 로그인하지 못했습니다. ${response.status}`);
  }
  return cookie;
}

function runApplicants(
  plan: ApplicantPlan,
  tracker: IncidentTracker,
): Promise<ApplicantStats> {
  const child = fork(path.join(import.meta.dirname, 'applicants.ts'));
  cleanups.push(() => child.kill());
  child.send(plan);
  return new Promise((resolve, reject) => {
    child.on('message', (message: ApplicantMessage) => {
      switch (message.kind) {
        case 'incident':
          tracker.open(message.incident);
          break;
        case 'incident-ended':
          tracker.close(message.inviteToken, message.endedAt);
          break;
        case 'finished':
          resolve(message.stats);
          break;
      }
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      reject(new Error(`응시자 프로세스가 끝났습니다. ${code}`));
    });
  });
}

interface TrackedIncident extends IncidentReport {
  endedAt: number | null;
  /** 담당자의 번호와 처음 본 시각 */
  readonly seenAt: Map<number, number>;
}

class IncidentTracker {
  private readonly incidents = new Map<string, TrackedIncident>();

  open(incident: IncidentReport): void {
    this.incidents.set(incident.inviteToken, {
      ...incident,
      endedAt: null,
      seenAt: new Map(),
    });
  }

  close(inviteToken: string, endedAt: number): void {
    const incident = this.incidents.get(inviteToken);
    if (incident) {
      incident.endedAt = endedAt;
    }
  }

  see(
    reviewer: number,
    attempts: readonly MonitoredAttempt[],
    seenAt: number,
  ): void {
    for (const { inviteToken, issues } of attempts) {
      const incident = this.incidents.get(inviteToken);
      if (
        incident &&
        issues.some(({ type }) => type === incident.type) &&
        !incident.seenAt.has(reviewer)
      ) {
        incident.seenAt.set(reviewer, seenAt);
      }
    }
  }

  summarize(reviewerCount: number): unknown {
    const types: readonly IncidentType[] = [
      'monitor-added',
      'window-left',
      'phone-lost',
    ];
    const all = [...this.incidents.values()];
    return Object.fromEntries(
      [...types, null].map((type) => {
        const incidents = all.filter(
          (incident) => type === null || incident.type === type,
        );
        const delays = incidents.flatMap(({ seenAt, visibleFrom }) =>
          [...seenAt.values()].map((at) => Math.max(0, at - visibleFrom)),
        );
        return [
          type ?? 'all',
          {
            ...getPercentiles(delays),
            /** 끝날 때까지 담당자가 “지금 문제”에서 보지 못한 비율 */
            missedRatio: round(
              1 -
                delays.length / (incidents.length * Math.max(1, reviewerCount)),
            ),
          },
        ];
      }),
    );
  }
}

/** API 프로세스와 PostgreSQL 컨테이너가 쓴 CPU와 메모리. CPU 1은 코어 하나를 계속 쓴 것이다. */
class UsageMeter {
  private readonly startedAt = performance.now();
  private readonly cpuTimes = readCpuTimes();
  private apiRssMb = 0;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly apiPid: number;
  private readonly apiSeconds: number;
  private readonly dbSeconds: number;

  private constructor(apiPid: number, apiSeconds: number, dbSeconds: number) {
    this.apiPid = apiPid;
    this.apiSeconds = apiSeconds;
    this.dbSeconds = dbSeconds;
    this.timer = setInterval(() => {
      readProcess(apiPid)
        .then(({ rssMb }) => {
          this.apiRssMb = Math.max(this.apiRssMb, rssMb);
        })
        .catch(() => undefined);
    }, 2000);
  }

  static async start(apiPid: number): Promise<UsageMeter> {
    const [api, dbSeconds] = await Promise.all([
      readProcess(apiPid),
      readDbSeconds(),
    ]);
    return new UsageMeter(apiPid, api.cpuSeconds, dbSeconds);
  }

  async stop(): Promise<unknown> {
    clearInterval(this.timer);
    const elapsed = (performance.now() - this.startedAt) / 1000;
    const [api, dbSeconds] = await Promise.all([
      readProcess(this.apiPid),
      readDbSeconds(),
    ]);
    const now = readCpuTimes();
    const idle = now.idle - this.cpuTimes.idle;
    return {
      apiCores: round((api.cpuSeconds - this.apiSeconds) / elapsed),
      apiMaxRssMb: Math.round(this.apiRssMb),
      dbCores: round((dbSeconds - this.dbSeconds) / elapsed),
      /** 컴퓨터 전체에서 쉬고 있던 비율. 낮으면 다른 프로그램 때문에 결과를 믿기 어렵다. */
      machineIdleRatio: round(idle / (now.total - this.cpuTimes.total)),
      loadAverage: loadavg().map(round),
    };
  }
}

async function readProcess(
  pid: number,
): Promise<{ cpuSeconds: number; rssMb: number }> {
  const { stdout } = await execFileAsync('ps', [
    '-o',
    'time=,rss=',
    '-p',
    String(pid),
  ]);
  const [time = '', rss] = stdout.trim().split(/\s+/);
  const cpuSeconds = time
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);
  return { cpuSeconds, rssMb: Number(rss) / 1024 };
}

async function readDbSeconds(): Promise<number> {
  const { stdout } = await execFileAsync('docker', [
    'exec',
    CONTAINER,
    'cat',
    '/sys/fs/cgroup/cpu.stat',
  ]);
  return Number(/usage_usec (\d+)/.exec(stdout)?.[1]) / 1e6;
}

function readCpuTimes(): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

async function waitFor(check: () => Promise<unknown>): Promise<void> {
  const until = Date.now() + 60_000;
  while (true) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > until) {
        throw error;
      }
      await sleep(500);
    }
  }
}

async function cleanUp(): Promise<void> {
  for (const clean of cleanups.toReversed()) {
    await clean();
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    cleanUp().finally(() => process.exit(1));
  });
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await cleanUp();
}
