import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDatabase, type Database } from './client.js';
import {
  addDefaultProblemTraits,
  DEFAULT_PROBLEM_TRAITS,
  readProblemTraits,
} from './problem-tags.js';
import { problems, problemTraits, tags } from './schema/index.js';

// 로컬 PostgreSQL이 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.
let db: Database;

beforeAll(() => {
  db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
});
afterAll(async () => {
  await db.$client.end();
});

class Rollback extends Error {}

test('등록된 문제에만 태그를 넣고, 다시 실행해도 고친 내용을 지키며 중복하지 않는다', async () => {
  // 개발하며 쌓은 자료를 바꾸지 않도록 모두 되돌린다.
  await expect(
    db.transaction(async (tx) => {
      await tx.delete(problemTraits);
      await tx
        .insert(problems)
        .values(
          ['musinsa', 'postmath-meetup'].map((id) => ({
            id,
            source: '기업 공개 과제',
          })),
        )
        .onConflictDoNothing();
      const registered = new Set(
        (await tx.select({ id: problems.id }).from(problems)).map(
          ({ id }) => id,
        ),
      );
      const expected = [...DEFAULT_PROBLEM_TRAITS.keys()].filter((id) =>
        registered.has(id),
      );

      // 트랜잭션 안에서 부르면 savepoint로 이어진다.
      const scoped = tx as unknown as Database;
      const first = await addDefaultProblemTraits(scoped);
      expect(first.added.toSorted()).toEqual(expected.toSorted());
      const go = (await readProblemTraits(scoped)).get('postmath-meetup');
      expect(go).toMatchObject({ job: '백엔드', deliverable: '코드' });
      expect(go?.tags.map(({ name }) => name)).toContain('Go');

      await tx
        .update(problemTraits)
        .set({ deliverable: '문서' })
        .where(eq(problemTraits.problemId, 'postmath-meetup'));
      const before = await tx.$count(tags);
      expect((await addDefaultProblemTraits(scoped)).added).toEqual([]);
      expect(await tx.$count(tags)).toBe(before);
      expect(
        (await readProblemTraits(scoped)).get('postmath-meetup')?.deliverable,
      ).toBe('문서');
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
});
