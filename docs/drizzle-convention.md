# Drizzle 사용 규칙

`packages/database`와, 이 패키지로 DB를 쓰는 앱에 적용한다. 일반적인 코드 규칙은 [코딩 컨벤션](coding-convention.md)을 따른다.

Drizzle 사용 규칙 초안에서 이 프로젝트에 필요한 것만 골라 우리 구조에 맞게 고쳤다. 고르지 않은 규칙과 이유는 [맨 아래](#가져오지-않은-규칙)에 있다.

## 꼭 지킬 것

1. 테이블의 행을 API 응답으로 그대로 내보내지 않는다.
2. `update`와 `delete`에는 항상 `where`를 붙인다.
3. 사용자나 기업의 자료를 읽고 고칠 때는 소유자 조건을 함께 건다.
4. 반복문 안에서 쿼리를 실행하지 않는다.
5. 트랜잭션 안에서는 `tx`만 쓰고, 외부 API를 부르지 않는다.
6. 마이그레이션 SQL을 직접 읽고 리뷰한다.

## 1. 테이블 정의

- 테이블은 `packages/database/src/schema/`에 영역별 파일로 나누고 `index.ts`에서 모아 내보낸다. 예: `users.ts`, `problems.ts`
- DB에서는 스네이크, TypeScript에서는 카멜 표기를 쓴다. 예: `userId: uuid('user_id')`
- 필수 값에는 `.notNull()`을 붙인다. 오류를 없애려고 `null`을 허용하지 않는다.
- 시각은 `timestamp(..., { withTimezone: true })`로 저장한다.
- 상태처럼 값이 정해진 컬럼은 `text({ enum: [...] })`로 만들고 `check`로 DB에서도 막는다.
- 다른 테이블을 가리키는 컬럼에는 `.references()`를 붙인다. PostgreSQL은 외래 키에 인덱스를 자동으로 만들지 않으므로, 조회 조건에 쓰면 인덱스도 추가한다.
- 다대다 관계는 연결 테이블을 직접 만든다.
- 중복되면 안 되는 값은 코드로만 확인하지 않고 unique 제약을 건다.

### ID

| 쓰는 곳 | 형식 |
|---|---|
| 주소나 API 응답에 드러나는 ID | ``uuid().primaryKey().default(sql`uuidv7()`)`` |
| 안에서만 쓰는 ID | `bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()` |

`uuidv7()`은 PostgreSQL 18부터 있다. UUID는 추측하기 어렵지만 권한 확인을 대신하지 못하므로 소유자 조건은 항상 건다.

### 수정 시각

`defaultNow()`는 행을 만들 때만 동작한다. 수정할 때도 바뀌도록 `$onUpdate`를 붙인다.

```ts
updatedAt: timestamp('updated_at', { withTimezone: true })
  .notNull()
  .defaultNow()
  .$onUpdate(() => sql`now()`),
```

`$onUpdate`는 Drizzle의 `update()`에서만 동작한다. Raw SQL로 고칠 때는 직접 넣는다.

## 2. 조회

- **필요한 컬럼만 고른다.** 조건 없이 전체를 고르면 나중에 추가한 비공개 컬럼까지 함께 읽는다.
- 비공개 컬럼은 사용자에게 응답하는 API의 쿼리에 넣지 않는다.
- 목록에는 정렬과 `limit`을 붙인다.
- 계속 쌓이는 목록은 `offset` 대신 마지막으로 읽은 ID를 기준으로 이어 읽는다.

    ```ts
    const rows = await db
      .select({ id: comments.id, body: comments.body })
      .from(comments)
      .where(and(eq(comments.postId, postId), gt(comments.id, lastId)))
      .orderBy(asc(comments.id))
      .limit(100);
    ```

- 관련된 자료는 `join`이나 `inArray`로 한 번에 읽는다. 목록을 읽은 뒤 행마다 다시 조회하지 않는다.
- 기본은 `select()`와 `join`이다. 상세 화면처럼 한 건과 딸린 자료를 함께 읽을 때는 `relations()`와 `with`를 써도 된다. 이때도 `columns`로 필요한 컬럼만 고른다.
- `relations()`는 조회를 돕는 기능일 뿐 DB 제약을 만들지 않는다. 외래 키는 `.references()`로 따로 건다.
- 쿼리를 실행하지 않은 채로 돌려주지 않는다. 함수는 실행한 결과를 반환한다.

## 3. 저장, 수정, 삭제

- 소유자가 있는 자료는 먼저 조회해서 확인하지 말고, 수정 조건에 소유자를 함께 넣는다.

    ```ts
    const updated = await db
      .update(posts)
      .set({ title })
      .where(and(eq(posts.id, postId), eq(posts.userId, userId)))
      .returning({ id: posts.id });
    if (updated.length === 0) {
      throw new NotFoundException();
    }
    ```

- 여러 행을 고칠 때는 읽어서 반복하지 않고 쿼리 하나로 처리한다.
- `returning()`은 결과가 필요할 때만 쓰고, 필요한 컬럼만 적는다.

## 4. 트랜잭션

- 함께 성공하거나 함께 실패해야 하는 쓰기가 둘 이상이면 트랜잭션으로 묶는다. 쿼리 하나면 필요 없다.
- 트랜잭션을 시작하는 곳은 서비스다. 그 안에서 부르는 함수에는 `tx`를 넘긴다. 안에서 `db`를 쓰면 그 쿼리만 되돌려지지 않는다.
- `tx`를 멤버 변수에 저장하지 않는다. 동시에 들어온 요청끼리 섞인다.
- 외부 API 호출은 트랜잭션 밖에서 한다. 응답을 기다리는 동안 DB 연결과 잠금을 붙잡기 때문이다.

## 5. 연결

- 앱마다 `createDatabase()`를 시작할 때 한 번만 부르고 NestJS 모듈로 주입한다. 요청마다 만들지 않는다.
- 앱을 끝낼 때 `db.$client.end()`로 닫는다.
- `web`은 DB에 직접 연결하지 않고 API 서버를 거친다.

## 6. 마이그레이션

1. `src/schema`를 고친다.
2. `npm run db:generate`로 SQL을 만든다.
3. **생긴 SQL을 읽는다.** 이름만 바꿨는데 컬럼을 지우고 새로 만들지 않는지, 이미 데이터가 있는 테이블에 기본값 없는 필수 컬럼을 추가하지 않는지 확인한다.
4. `npm run db:migrate`로 적용해 보고, 스키마와 `migrations/`를 함께 커밋한다.

- `dev`에 들어간 마이그레이션 파일은 고치거나 지우지 않는다. 바꿀 것이 있으면 새로 만든다.
- 두 사람이 동시에 마이그레이션을 만들면 번호가 겹친다. 나중에 합치는 사람이 자기 마이그레이션을 지우고, `dev`를 합친 뒤 다시 만든다.
- `drizzle-kit push`는 쓰지 않는다. DB는 바뀌지만 기록이 남지 않아 다른 사람의 DB와 어긋난다.
- 배포한 DB의 마이그레이션은 배포 단계에서 한 번 실행한다. 앱이 켜질 때 자동으로 적용하지 않는다.

## 7. Raw SQL

- 통계나 PostgreSQL 전용 기능처럼 Drizzle로 쓰면 더 읽기 어려운 쿼리는 `sql`로 써도 된다.
- 값은 `` sql`... ${value}` ``로 넣는다. 자동으로 매개변수가 된다. `sql.raw()`에는 밖에서 들어온 값을 넣지 않는다.
- 결과의 타입은 실행 중에 확인되지 않는다. 특히 `count`와 `sum`은 문자열로 올 수 있으므로 필요한 타입으로 바꿔서 반환한다.

## 8. 성능

- 자주 부르는 목록과 검색은 데이터를 충분히 넣고 `explain analyze`로 인덱스를 쓰는지 확인한다.
- 실행될 SQL은 쿼리 뒤에 `.toSQL()`을 붙여 볼 수 있다.
- 쿼리 로그에는 매개변수도 찍힌다. 운영 환경에서는 켜지 않는다.

## 가져오지 않은 규칙

| 원래 규칙 | 가져오지 않은 이유 |
|---|---|
| Service, QueryService, Repository로 나누기 | 처음부터 나누면 단순한 기능에도 파일이 셋씩 생긴다. 서비스에서 바로 조회하고, 조회가 복잡해지면 그 부분만 나눈다 |
| 내부 `id`와 외부 `publicId`를 함께 두기 | 드러나는 ID를 처음부터 UUID로 만들면 컬럼 하나로 충분하다 |
| 컬럼을 고르지 않은 `select()` 금지 | 안에서만 쓰고 행 전체가 필요할 때는 괜찮다. 응답으로 내보내는 것만 막는다 |
| 중첩 조회(`with`)와 양방향 `relations()` 제한 | Drizzle은 `with`를 SQL 하나로 실행한다. 컬럼과 개수만 제한하면 된다 |
| API마다 N+1 테스트 작성 | 지금 규모에는 부담이 크다. 반복문 안의 쿼리는 리뷰에서 막는다 |
| `updatedAt`을 모든 `update`에 직접 넣기 | `$onUpdate`로 빠뜨릴 일을 없앤다 |
| 리뷰 체크리스트와 최종 판단 질문 | 위 규칙과 내용이 겹친다. 꼭 볼 것은 맨 위 여섯 가지로 모았다 |
