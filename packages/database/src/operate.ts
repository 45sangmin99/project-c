import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { createDatabase, type Database } from './client.js';
import { createInviteToken } from './invite-token.js';
import { addDefaultProblemTraits } from './problem-tags.js';
import {
  insertSampleCompany,
  SAMPLE_ORGANIZATION_ID,
} from './sample-company.js';
import {
  examInvites,
  exams,
  identityUsers,
  memberships,
  organizations,
} from './schema/index.js';

// 운영 화면에 없는 일을 하는 명령어. 관리자는 여기서만 정하고, 첫 관리자도 이 명령어로 넣는다. npm run operate -- <명령>

const LOCAL_DATABASE_URL =
  'postgres://postgres:postgres@127.0.0.1:5433/project_c';
/** 로컬 개발에서 “개발용 담당자”와 “개발용 관리자”로 로그인하는 계정. 웹의 identity-routes.ts와 같다. */
const DEV_REVIEWER = {
  provider: 'github',
  subject: 'dev:company',
  name: '개발용 담당자',
} as const;
const DEV_ADMIN = {
  provider: 'github',
  subject: 'dev:admin',
  name: '개발용 관리자',
  role: 'admin',
} as const;

const USAGE = `사용법
  sample                             예시 기업과 시험을 넣고 응시 링크를 보여 준다
  sample --dev                       개발용 담당자와 관리자도 넣는다 (로컬에서만)
  users                              로그인한 적이 있는 회원과 담당자를 보여 준다
  add-reviewer <회원 ID> [기업 ID]    담당자로 넣는다. 기업을 빼면 예시 기업이다
  remove-reviewer <회원 ID> [기업 ID] 담당자에서 뺀다
  add-admin <회원 ID>                 서비스 관리자로 정한다. 기업의 지원자는 볼 수 없다
  remove-admin <회원 ID>              관리자에서 뺀다
  add-invite <지원자 이름> [시험 ID]  초대를 만든다. 시험을 빼면 지금 응시할 수 있는 예시 시험이다
  add-problem-tags                   공개 문제의 언어와 주제 태그를 넣는다. 이미 적은 문제는 고치지 않는다`;

async function run(
  db: Database,
  [command, ...args]: readonly string[],
): Promise<void> {
  switch (command) {
    case 'sample':
      await insertSampleCompany(db);
      if (args.includes('--dev')) {
        await addDevReviewer(db);
        await db
          .insert(identityUsers)
          .values(DEV_ADMIN)
          .onConflictDoUpdate({
            target: [identityUsers.provider, identityUsers.subject],
            set: { role: DEV_ADMIN.role },
          });
      }
      return printInvites(db);
    case 'users':
      return printUsers(db);
    case 'add-reviewer': {
      const [userId, organizationId = SAMPLE_ORGANIZATION_ID] = args;
      await db
        .insert(memberships)
        .values({ userId, organizationId })
        .onConflictDoNothing();
      return console.log('담당자로 넣었습니다.');
    }
    case 'remove-reviewer': {
      const [userId, organizationId = SAMPLE_ORGANIZATION_ID] = args;
      const removed = await db
        .delete(memberships)
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.organizationId, organizationId),
          ),
        )
        .returning({ userId: memberships.userId });
      return console.log(
        removed.length > 0 ? '담당자에서 뺐습니다.' : '담당자가 아닙니다.',
      );
    }
    case 'add-admin':
      return setRole(db, args[0], 'admin');
    case 'remove-admin':
      return setRole(db, args[0], 'user');
    case 'add-invite': {
      const [applicantName, examId = await findOpenExam(db)] = args;
      if (!applicantName) {
        throw new Error('지원자 이름을 넣으세요.');
      }
      const token = createInviteToken();
      await db.insert(examInvites).values({ examId, applicantName, token });
      return console.log(`${applicantName}  /invite/${token}`);
    }
    case 'add-problem-tags': {
      const { added, missing } = await addDefaultProblemTraits(db);
      return console.log(
        `태그를 넣은 문제 ${added.length}개${missing.length > 0 ? `, DB에 없어 건너뛴 문제 ${missing.length}개` : ''}`,
      );
    }
    default:
      console.log(USAGE);
  }
}

async function setRole(
  db: Database,
  userId: string,
  role: 'user' | 'admin',
): Promise<void> {
  const changed = await db
    .update(identityUsers)
    .set({ role })
    .where(eq(identityUsers.id, userId))
    .returning({ name: identityUsers.name });
  console.log(
    changed.length > 0
      ? `${changed[0].name}: ${role === 'admin' ? '관리자로 정했습니다.' : '관리자에서 뺐습니다.'}`
      : '없는 회원입니다. 먼저 로그인해야 합니다.',
  );
}

async function addDevReviewer(db: Database): Promise<void> {
  const [{ id: userId }] = await db
    .insert(identityUsers)
    .values(DEV_REVIEWER)
    .onConflictDoUpdate({
      target: [identityUsers.provider, identityUsers.subject],
      set: { name: DEV_REVIEWER.name },
    })
    .returning({ id: identityUsers.id });
  await db
    .insert(memberships)
    .values({ userId, organizationId: SAMPLE_ORGANIZATION_ID })
    .onConflictDoNothing();
}

async function findOpenExam(db: Database): Promise<string> {
  const [exam] = await db
    .select({ id: exams.id })
    .from(exams)
    .where(
      and(
        eq(exams.organizationId, SAMPLE_ORGANIZATION_ID),
        sql`current_date between ${exams.startsOn} and ${exams.endsOn}`,
      ),
    )
    .limit(1);
  if (!exam) {
    throw new Error('지금 응시할 수 있는 예시 시험이 없습니다.');
  }
  return exam.id;
}

async function printInvites(db: Database): Promise<void> {
  const invites = await db
    .select({
      exam: exams.name,
      name: examInvites.applicantName,
      token: examInvites.token,
    })
    .from(examInvites)
    .innerJoin(exams, eq(exams.id, examInvites.examId))
    .where(
      and(
        eq(exams.organizationId, SAMPLE_ORGANIZATION_ID),
        eq(examInvites.state, 'not-started'),
      ),
    )
    .orderBy(desc(exams.startsOn), asc(examInvites.applicantName));
  for (const { exam, name, token } of invites) {
    console.log(`${exam}  ${name}  /invite/${token}`);
  }
}

async function printUsers(db: Database): Promise<void> {
  const users = await db
    .select({
      id: identityUsers.id,
      provider: identityUsers.provider,
      name: identityUsers.name,
      role: identityUsers.role,
      organization: organizations.name,
    })
    .from(identityUsers)
    .leftJoin(memberships, eq(memberships.userId, identityUsers.id))
    .leftJoin(organizations, eq(organizations.id, memberships.organizationId))
    .orderBy(asc(identityUsers.name))
    .limit(500);
  for (const { id, provider, name, role, organization } of users) {
    console.log(
      `${id}  ${provider}  ${name}${role === 'admin' ? '  관리자' : ''}${organization ? `  담당자: ${organization}` : ''}`,
    );
  }
}

const db = createDatabase(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, {
  max: 1,
});
try {
  await run(db, process.argv.slice(2));
} finally {
  await db.$client.end();
}
