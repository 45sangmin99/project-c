import { eq, inArray } from 'drizzle-orm';
import type { Database } from './client.js';
import {
  type ProblemDeliverable,
  type ProblemJob,
  problems,
  problemTags,
  problemTraits,
  tags as tagTable,
} from './schema/index.js';

/**
 * 문제를 조건으로 찾기 위한 태그. 원문은 옮기지 않고 확인한 사실만 적는다.
 * DB에 태그가 없는 문제(로컬의 파일 문제 등)는 여기 적은 것을 쓴다.
 */
export interface ProblemTag {
  readonly kind: 'language' | 'topic';
  readonly name: string;
  /** 같은 뜻으로 쓰는 말. 다른 태그의 이름이나 별칭과 겹치지 않게 한다. */
  readonly aliases: readonly string[];
}

export interface ProblemTraits {
  readonly job: ProblemJob;
  readonly deliverable: ProblemDeliverable;
  /** 쓸 수 있는 언어와 다루는 주제. 여러 언어 가운데 고를 수 있으면 모두 있다. */
  readonly tags: readonly ProblemTag[];
}

const TAGS = {
  java: { kind: 'language', name: 'Java', aliases: ['자바'] },
  kotlin: { kind: 'language', name: 'Kotlin', aliases: ['코틀린'] },
  python: { kind: 'language', name: 'Python', aliases: ['파이썬'] },
  javascript: {
    kind: 'language',
    name: 'JavaScript',
    aliases: ['자바스크립트', 'JS'],
  },
  typescript: {
    kind: 'language',
    name: 'TypeScript',
    aliases: ['타입스크립트', 'TS'],
  },
  go: { kind: 'language', name: 'Go', aliases: ['Golang', '고랭', 'Go 언어'] },
  spring: {
    kind: 'language',
    name: 'Spring Boot',
    aliases: ['Spring', '스프링', '스프링부트'],
  },
  nest: {
    kind: 'language',
    name: 'NestJS',
    aliases: ['Nest.js', '네스트', '네스트JS'],
  },
  node: {
    kind: 'language',
    name: 'Node.js',
    aliases: ['Node', '노드', '노드JS'],
  },
  fastapi: { kind: 'language', name: 'FastAPI', aliases: ['패스트API'] },
  reactNative: {
    kind: 'language',
    name: 'React Native',
    aliases: ['리액트 네이티브', 'RN'],
  },
  flutter: { kind: 'language', name: 'Flutter', aliases: ['플러터'] },
  concurrency: {
    kind: 'topic',
    name: '동시성',
    aliases: [
      '동시성 제어',
      '동시 요청',
      '동시 신청',
      '경쟁 상태',
      '레이스 컨디션',
      '선착순',
    ],
  },
  failure: {
    kind: 'topic',
    name: '외부 장애 대응',
    aliases: [
      '장애 대응',
      '외부 장애',
      'API 장애',
      '타임아웃',
      '재시도',
      '장애 격리',
    ],
  },
  queue: {
    kind: 'topic',
    name: '메시지 큐',
    aliases: [
      '메시지 브로커',
      'RabbitMQ',
      '래빗엠큐',
      'Kafka',
      '카프카',
      '비동기 큐',
    ],
  },
  redis: { kind: 'topic', name: 'Redis', aliases: ['레디스'] },
  cache: { kind: 'topic', name: '캐시', aliases: ['캐싱', '캐시 무효화'] },
  postgres: {
    kind: 'topic',
    name: 'PostgreSQL',
    aliases: ['Postgres', '포스트그레스'],
  },
  mysql: { kind: 'topic', name: 'MySQL', aliases: ['마이SQL'] },
  docker: {
    kind: 'topic',
    name: 'Docker',
    aliases: ['도커', 'Docker Compose'],
  },
  query: {
    kind: 'topic',
    name: '쿼리 수 줄이기',
    aliases: ['N+1', 'N+1 쿼리', '쿼리 최적화', '쿼리 성능'],
  },
  listing: {
    kind: 'topic',
    name: '검색·정렬·페이지 조회',
    aliases: ['페이징', '페이지네이션', '목록 조회', '정렬'],
  },
  rag: {
    kind: 'topic',
    name: 'RAG',
    aliases: ['문서 검색', '문서 질의응답', '벡터 검색', '챗봇'],
  },
  llm: {
    kind: 'topic',
    name: 'LLM 연동',
    aliases: ['LLM', '거대 언어 모델', '생성형 AI', '답변 스트리밍'],
  },
  prompt: {
    kind: 'topic',
    name: '프롬프트 설계',
    aliases: ['프롬프트', '프롬프트 엔지니어링'],
  },
  agent: {
    kind: 'topic',
    name: 'AI 에이전트',
    aliases: ['에이전트', 'AI Agent'],
  },
  payment: { kind: 'topic', name: '결제', aliases: ['결제 연동', 'PG 연동'] },
  commerce: {
    kind: 'topic',
    name: '커머스',
    aliases: ['쇼핑몰', '이커머스', 'e커머스', '장바구니', '주문'],
  },
  erp: { kind: 'topic', name: 'ERP', aliases: ['발주', '송장'] },
  permission: {
    kind: 'topic',
    name: '권한과 감사 로그',
    aliases: ['권한 관리', '감사 로그', 'RBAC'],
  },
  cloud: {
    kind: 'topic',
    name: '클라우드',
    aliases: ['AWS', 'NHN 클라우드', '오픈스택'],
  },
  migration: {
    kind: 'topic',
    name: '인프라 이전',
    aliases: ['클라우드 이전', '온프레미스', '클라우드 마이그레이션'],
  },
  iac: { kind: 'topic', name: 'IaC', aliases: ['테라폼', 'Terraform'] },
  tracking: {
    kind: 'topic',
    name: '광고·방문자 추적',
    aliases: [
      '광고 추적',
      '방문자 추적',
      '광고 성과',
      '어트리뷰션',
      '이벤트 추적',
    ],
  },
  pipeline: {
    kind: 'topic',
    name: '데이터 파이프라인',
    aliases: ['이벤트 수집', '데이터 정합성', '중복 이벤트'],
  },
  ocr: { kind: 'topic', name: 'OCR', aliases: ['문자 인식', '글자 인식'] },
  camera: { kind: 'topic', name: '카메라', aliases: ['사진 촬영'] },
  ux: {
    kind: 'topic',
    name: 'UX 설계',
    aliases: [
      'UX',
      'UI',
      '사용자 경험',
      '프로덕트 디자인',
      '피그마',
      'Figma',
      '프로토타입',
    ],
  },
} as const satisfies Readonly<Record<string, ProblemTag>>;
type TagId = keyof typeof TAGS;

/** 공개한 문제의 태그. 2026-12-31에 원문을 읽고 적었다. */
const PROBLEMS: Readonly<
  Record<
    string,
    Omit<ProblemTraits, 'tags'> & { readonly tags: readonly TagId[] }
  >
> = {
  musinsa: {
    job: '백엔드',
    deliverable: '코드',
    tags: ['java', 'kotlin', 'python', 'javascript', 'spring', 'concurrency'],
  },
  'toss-scheduling': {
    job: '디자인',
    deliverable: '디자인',
    tags: ['ux'],
  },
  'wishket-unicommerce': {
    job: 'AI 설계',
    deliverable: '문서',
    tags: ['prompt', 'agent', 'commerce', 'erp', 'permission'],
  },
  'opensurvey-list': {
    job: '백엔드',
    deliverable: '코드',
    tags: ['kotlin', 'java', 'spring', 'failure', 'listing'],
  },
  'artinus-ocr': {
    job: '모바일',
    deliverable: '코드',
    tags: ['reactNative', 'flutter', 'ocr', 'camera'],
  },
  'postmath-meetup': {
    job: '백엔드',
    deliverable: '코드',
    tags: ['go', 'postgres', 'docker', 'concurrency', 'query', 'listing'],
  },
  'babybilly-service': {
    job: '백엔드',
    deliverable: '코드',
    tags: [
      'typescript',
      'node',
      'nest',
      'mysql',
      'redis',
      'queue',
      'docker',
      'concurrency',
      'failure',
    ],
  },
  'officeagent-documents': {
    job: '백엔드',
    deliverable: '코드',
    tags: ['python', 'fastapi', 'rag', 'llm', 'cache', 'prompt'],
  },
  'officeagent-migration': {
    job: '인프라',
    deliverable: '문서',
    tags: ['cloud', 'migration', 'iac'],
  },
  'supalead-tracking': {
    job: '시스템 설계',
    deliverable: '문서',
    tags: ['tracking', 'pipeline', 'failure'],
  },
  'allra-basket': {
    job: '백엔드',
    deliverable: '코드',
    tags: [
      'java',
      'spring',
      'mysql',
      'payment',
      'commerce',
      'failure',
      'listing',
    ],
  },
};

/** 코드에 적어 둔 태그. 문제 번호로 찾는다. */
export const DEFAULT_PROBLEM_TRAITS: ReadonlyMap<string, ProblemTraits> =
  new Map(
    Object.entries(PROBLEMS).map(([id, { job, deliverable, tags }]) => [
      id,
      { job, deliverable, tags: tags.map((tag) => TAGS[tag]) },
    ]),
  );

/** DB에 저장한 태그를 문제별로 읽는다. */
export async function readProblemTraits(
  db: Database,
): Promise<ReadonlyMap<string, ProblemTraits>> {
  const rows = await db
    .select({
      problemId: problemTraits.problemId,
      job: problemTraits.job,
      deliverable: problemTraits.deliverable,
      kind: tagTable.kind,
      name: tagTable.name,
      aliases: tagTable.aliases,
    })
    .from(problemTraits)
    .leftJoin(problemTags, eq(problemTags.problemId, problemTraits.problemId))
    .leftJoin(tagTable, eq(tagTable.id, problemTags.tagId))
    .limit(100_000);
  const found = new Map<string, ProblemTraits & { tags: ProblemTag[] }>();
  for (const { problemId, job, deliverable, kind, name, aliases } of rows) {
    const traits = found.get(problemId) ?? { job, deliverable, tags: [] };
    if (kind !== null && name !== null && aliases !== null) {
      traits.tags.push({ kind, name, aliases });
    }
    found.set(problemId, traits);
  }
  return found;
}

/**
 * 코드에 적어 둔 태그를 DB에 넣는다. 이미 조건을 적은 문제와 태그는 고치지 않으므로 다시 실행해도 된다.
 * DB에 없는 문제는 건너뛴다.
 */
export async function addDefaultProblemTraits(
  db: Database,
): Promise<{ readonly added: string[]; readonly missing: string[] }> {
  return db.transaction(async (tx) => {
    const ids = [...DEFAULT_PROBLEM_TRAITS.keys()];
    const registered = new Set(
      (
        await tx
          .select({ id: problems.id })
          .from(problems)
          .where(inArray(problems.id, ids))
      ).map(({ id }) => id),
    );
    const missing = ids.filter((id) => !registered.has(id));
    if (registered.size === 0) {
      return { added: [], missing };
    }
    const added = (
      await tx
        .insert(problemTraits)
        .values(
          [...registered].flatMap((problemId) => {
            const traits = DEFAULT_PROBLEM_TRAITS.get(problemId);
            return traits
              ? [
                  {
                    problemId,
                    job: traits.job,
                    deliverable: traits.deliverable,
                  },
                ]
              : [];
          }),
        )
        .onConflictDoNothing()
        .returning({ id: problemTraits.problemId })
    ).map(({ id }) => id);
    if (added.length === 0) {
      return { added, missing };
    }
    await tx
      .insert(tagTable)
      .values(
        Object.values(TAGS).map(({ kind, name, aliases }) => ({
          kind,
          name,
          aliases: [...aliases],
        })),
      )
      .onConflictDoNothing();
    const tagIds = new Map(
      (
        await tx.select({ id: tagTable.id, name: tagTable.name }).from(tagTable)
      ).map(({ id, name }) => [name, id]),
    );
    await tx
      .insert(problemTags)
      .values(
        added.flatMap((problemId) =>
          (DEFAULT_PROBLEM_TRAITS.get(problemId)?.tags ?? []).flatMap(
            ({ name }) => {
              const tagId = tagIds.get(name);
              return tagId === undefined ? [] : [{ problemId, tagId }];
            },
          ),
        ),
      )
      .onConflictDoNothing();
    return { added, missing };
  });
}
