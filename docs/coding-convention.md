# 코딩 컨벤션

`apps/`와 `packages/`의 TypeScript 코드에 적용한다.

TypeScript 코딩 표준 초안에서 이 프로젝트의 도구(NestJS, Next.js, Drizzle, Zod)와 맞고 실수를 줄여 주는 규칙만 골랐다. 고르지 않은 규칙과 이유는 [맨 아래](#가져오지-않은-규칙)에 있다.

## 원칙

1. 읽기 쉬운 코드를 가장 먼저 생각한다.
2. 서식은 Prettier에 맡기고 리뷰에서 다루지 않는다.
3. 프레임워크의 공식 방식과 이 문서가 다르면 프레임워크를 따른다.

## 1. 이름

| 대상 | 표기 | 예 |
|---|---|---|
| 클래스, 타입, React 컴포넌트 | 파스칼 | `HealthController`, `Health` |
| 변수, 함수, 메서드, 프로퍼티 | 카멜 | `createDatabase`, `connectionString` |
| 고정된 값을 담은 모듈 최상위 상수 | 대문자와 밑줄 | `MAX_TRIES` |
| Zod 스키마, Drizzle 테이블, 인스턴스 | 카멜 | `healthSchema`, `users` |
| 파일과 폴더 | 소문자와 하이픈 | `configure-app.ts`, `accept-button.tsx` |

- 함수 이름은 동사로 시작하고, 무엇을 하거나 돌려주는지 드러낸다. 예: `createDatabase`, `findUser`
- 부울 값과 부울을 돌려주는 함수는 `is`, `has`, `can`, `should`로 시작한다. 예: `isOpen`, `canEdit`
- 줄임말도 한 단어로 보고 첫 글자만 대문자로 쓴다. 예: `userId`, `apiUrl`
- `data`, `item`, `e`보다 담긴 내용을 알 수 있는 이름을 쓴다. 짧은 반복문의 `i`는 괜찮다.
- NestJS 파일은 역할을 붙인다. 예: `health.controller.ts`, `users.service.ts`
- 파일 이름에 대문자를 쓰지 않는다. macOS와 Windows는 보통 대소문자를 구분하지 않아, 배포 서버(Linux)에서만 import가 실패할 수 있다.

## 2. 타입

1. **`any`를 쓰지 않는다.** 모르는 값은 `unknown`으로 받고 검증한 뒤 쓴다.
2. **타입 단언(`as`)과 non-null 단언(`!`)을 쓰지 않는다.** 컴파일러의 검사를 끄기 때문이다. `as const`와 테스트 코드는 예외다.

    ```ts
    // 나쁜 예
    const user = usersById.get(userId)!;

    // 좋은 예
    const user = usersById.get(userId);
    if (!user) {
      throw new Error(`등록되지 않은 사용자: ${userId}`);
    }
    ```

3. `@ts-ignore` 대신 이유를 적은 `@ts-expect-error`를 쓴다.
4. `export`하는 함수에는 반환 타입을 적는다. React 컴포넌트와, `createDatabase()`처럼 라이브러리의 타입 추론에 기대는 함수는 예외다. 지역 변수는 추론에 맡긴다.
5. 개체를 만들 때는 타입을 적어 빠진 프로퍼티를 컴파일러가 찾게 한다. 빈 개체를 단언한 뒤 채우지 않는다.
6. `enum` 대신 문자열 유니언을 쓴다. 실행 중에 검증도 필요하면 Zod에서 타입을 뽑는다.

    ```ts
    export const userRoleSchema = z.enum(['admin', 'member']);
    export type UserRole = z.infer<typeof userRoleSchema>;
    ```

7. 여러 앱이 함께 쓰는 형식은 `packages/contracts`에 한 번만 정의한다.
8. 금액처럼 오차가 없어야 하는 값은 가장 작은 단위의 정수로 저장한다.

## 3. 변수와 빈 값

1. `const`를 기본으로 쓰고, 다시 대입할 때만 `let`을 쓴다. `var`는 쓰지 않는다.
2. 바뀌지 않는 멤버에는 `readonly`를 붙인다.
3. 변수는 처음 쓰는 곳 가까이에 선언하고, 바깥 변수와 같은 이름을 다시 쓰지 않는다.
4. 비교에는 `===`와 `!==`를 쓴다.
5. 기본값은 `??`로 넣는다. `||`는 `0`, `''`, `false`까지 빈 값으로 보므로 기본값을 넣을 때 쓰지 않는다.
6. DB와 JSON에서 "값이 없음"은 `null`로 표현한다. 코드 안에서는 라이브러리가 주는 `undefined`를 굳이 `null`로 바꾸지 않는다.

## 4. 함수

1. 이름 있는 함수는 `function`으로 선언하고, 콜백에는 화살표 함수를 쓴다. 콜백이 길어져 읽기 어려우면 이름을 붙여 뺀다.
2. 부울 매개변수가 둘 이상이거나 같은 타입이 이어져 순서를 헷갈릴 수 있으면 개체 하나로 받는다.
3. 매개변수로 받은 개체를 고쳐서 결과를 돌려주지 않는다. 결과가 여럿이면 개체로 반환한다.
4. 오버로딩 대신 이름을 나눈다. 예: `findUserById`, `findUserByEmail`
5. **`Promise`는 반드시 `await`하거나 반환한다.** 일부러 기다리지 않을 때는 그 자리에서 오류를 처리한다.

    ```ts
    // 나쁜 예: 실패해도 아무도 모른다
    saveUser(user);

    // 좋은 예
    saveUser(user).catch(reportError);
    ```

## 5. 클래스와 모듈

1. 클래스 밖에서 쓰지 않는 멤버에는 `private`을 붙인다. 기본값인 `public`은 적지 않는다.
2. NestJS의 의존성은 생성자에서 `private readonly`로 받는다.

    ```ts
    @Injectable()
    export class UsersService {
      constructor(private readonly mailer: MailerService) {}
    }
    ```

3. 타입만 가져올 때는 `import type`을 쓴다. **단, NestJS가 주입할 클래스는 일반 `import`로 가져온다.** `import type`으로 가져오면 실행할 때 클래스가 사라져 주입에 실패한다.
4. 단순히 값을 읽고 쓰는 `getName()`, `setName()`을 만들지 않고 프로퍼티를 쓴다.
5. 부모의 메서드를 다시 정의할 때는 `override`를 붙인다.
6. 정적 멤버만 있는 클래스와 `namespace`를 만들지 않는다. 모듈에서 함수를 `export`한다.
7. `export default` 대신 이름 있는 `export`를 쓴다. Next.js의 페이지와 레이아웃, 설정 파일처럼 도구가 요구하는 곳은 예외다.

## 6. 제어문

1. 본문이 한 줄이어도 중괄호를 쓴다.
2. 배열은 `for...of`나 배열 메서드로 순회한다. `for...in`은 쓰지 않는다.
3. 유니언을 `switch`로 나눌 때는 `default`에서 빠진 값을 확인한다. 유니언에 값이 추가되면 컴파일 오류가 난다.

    ```ts
    function roleLabel(role: UserRole): string {
      switch (role) {
        case 'admin':
          return '관리자';
        case 'member':
          return '회원';
        default:
          throw new Error(`처리하지 않은 역할: ${role satisfies never}`);
      }
    }
    ```

## 7. 검증과 오류

1. **밖에서 들어온 값은 경계에서 한 번 검증한다.** HTTP 요청, 환경 변수, 파일, 외부 API와 모델의 응답이 해당한다. 타입은 실행 중에 없으므로 `unknown`으로 받아 Zod로 확인한다.

    ```ts
    const result = userSchema.safeParse(JSON.parse(text));
    if (!result.success) {
      throw new Error('사용자 형식이 올바르지 않습니다');
    }
    ```

    `apps/api`의 HTTP 요청은 데코레이터에 스키마를 넣으면 자동으로 검증되고, 틀리면 400으로 응답한다. `@Param`과 `@Query`도 같다. **스키마를 넣지 않으면 검증하지 않는다.**

    ```ts
    @Post()
    create(@Body({ schema: userSchema }) user: User): Promise<void> {
      return this.users.save(user);
    }
    ```

2. 검증을 통과한 값은 내부에서 다시 검사하지 않는다.
3. 예상할 수 있는 실패는 반환값으로 나타낸다. 결과가 여러 형태면 구별된 유니언을 쓴다.

    ```ts
    type ParseResult =
      | { success: true; value: number }
      | { success: false; message: string };
    ```

4. 있을 수 없는 상태를 만나면 바로 `Error`를 던진다. `Error`나 그 자식 클래스가 아닌 값은 던지지 않는다.
5. 오류를 처리할 수 있는 곳에서만 `catch`한다. 잡아서 무시하지 않는다.

## 8. API 응답과 DB

DB를 다루는 자세한 규칙은 [Drizzle 사용 규칙](drizzle-convention.md)에 있다.

1. **DB에서 읽은 행을 응답으로 그대로 내보내지 않는다.** 보낼 프로퍼티를 하나씩 적는다. 그대로 내보내면 테이블에 컬럼을 추가했을 때 비공개 값이 함께 나갈 수 있다.
2. JSON에 넣는 날짜는 ISO 8601 문자열로, `bigint`는 문자열로 바꾼다.
3. 클래스 인스턴스를 JSON으로 바꾸지 않는다. TypeScript의 `private` 멤버도 그대로 나온다.
4. 경로 매개변수와 쿼리는 문자열로 들어온다. 컨트롤러에서 필요한 타입으로 바꿔 넘긴다.

## 9. React

1. props 타입의 이름은 컴포넌트 이름에 `Props`를 붙인다. 예: `AcceptButtonProps`
2. 상태와 setter는 같은 이름을 쓴다. 예: `const [isOpen, setIsOpen] = useState(false);`
3. 요소를 직접 다뤄야 할 때만 `ref`를 만들고, 이름은 `Ref`로 끝낸다.

## 10. 스타일

`apps/web`에 적용한다. 색, 글자, 모서리 값은 `src/app/tokens.css`에 있고, `src/app/theme.css`가 이 값을 Tailwind 클래스에 연결한다.

1. **새 화면은 Tailwind로 만든다.** CSS Modules로 된 기존 컴포넌트는 그대로 두고, 옮길 때는 그 컴포넌트를 통째로 옮긴다.
2. **한 컴포넌트에서 Tailwind와 CSS Modules를 섞지 않는다.** CSS Modules가 항상 이기므로 Tailwind 클래스가 적용되지 않을 수 있다. `title-page`나 `container` 같은 공통 클래스는 함께 써도 된다.
3. 디자인 토큰에 연결된 클래스를 쓴다. `bg-red-500`, `text-sm`, `rounded-lg` 같은 Tailwind의 기본 색, 글자 크기, 모서리는 없앴으므로 써도 적용되지 않는다.

    | 대상 | 쓰는 클래스 |
    |---|---|
    | 색 | `text-ink`, `bg-soft`, `border-line` |
    | 글자 | `title-page`, `text-reading`, `label-field` |
    | 모서리 | `rounded-small`(2px), `rounded-control`(4px), `rounded-panel`(6px) |
    | 간격 | `p-1`(4px), `gap-3.5`(14px) |
    | 화면 너비 | `max-md:`(700px 이하), `max-lg:`(1040px 이하) |

4. `theme.css`에 없는 토큰은 `bg-(--st-bg)`처럼 변수 이름으로 쓴다. 여러 화면에서 쓰게 되면 `theme.css`에 추가한다.
5. 클래스 이름은 전체를 적는다. `` `bg-${color}` ``처럼 이어 붙이면 Tailwind가 찾지 못한다.
6. 웹 개발 서버 시작, 타입 검사, 빌드 시 `typed-css-modules`가 각 `*.module.css` 옆에 `*.module.css.d.ts`를 생성한다. 생성 파일은 수정하거나 커밋하지 않는다. 개발 중 클래스 이름을 바꾼 뒤 편집기의 타입을 갱신하려면 `npm run css:types -w @project-c/web`을 실행한다.

## 검사

| 명령 | 하는 일 |
|---|---|
| `npm run format` | 서식을 Prettier에 맞춰 고친다 |
| `npm run lint` | `any` 사용과 흔한 실수를 찾는다 |
| `npm run typecheck` | 타입 오류를 찾는다 |

서식은 띄어쓰기 2칸, 작은따옴표, 세미콜론을 쓴다. 나머지 규칙은 아직 대부분 자동으로 검사하지 않으므로 코드 리뷰에서 확인한다.

## 가져오지 않은 규칙

| 원래 규칙 | 가져오지 않은 이유 |
|---|---|
| `m`, `b`, `mb`, `I`, `E` 접두사 | 편집기와 컴파일러가 타입과 접근 범위를 이미 알려 준다. NestJS, Drizzle, React의 이름 방식과도 섞이지 않는다 |
| `OrNull`, `Recursive`, `Flags` 접미사 | `null` 가능 여부는 반환 타입에 드러난다. 재귀 여부는 구현 방식이라 이름에 넣으면 구현을 바꿀 때 이름도 바꿔야 한다 |
| 줄임말을 모두 대문자로(`orderID`) | 표준 API(`getElementById`)와 다르고, 외부 형식의 `userId`와 두 표기가 섞인다 |
| 열거형을 `as const` 개체로 만들고 문자열을 직접 쓰지 않기 | 문자열 유니언도 오타를 컴파일러가 잡는다 |
| `??` 사용 제한 | `null`과 `undefined`에만 기본값을 넣으므로 `\|\|`보다 안전하다 |
| 생성자 매개변수로 멤버 만들기 금지 | NestJS가 의존성을 받는 기본 방식이다 |
| 모든 멤버에 `public` 적기 | 이미 기본값이라 정보가 늘지 않는다 |
| 모든 가정에 `assert()` 넣기 | 대부분 타입으로 막을 수 있다. 타입으로 막지 못하는 상태만 확인한다 |
| `JSON` wrapper, 브랜드 타입 | 지금 규모에서는 얻는 것보다 늘어나는 코드가 많다. 서로 다른 ID를 섞는 실수가 생기면 브랜드 타입을 다시 검토한다 |
| 한 줄짜리 람다만 허용 | 트랜잭션처럼 콜백이 여러 줄인 코드가 많다 |
| 클래스 이름과 같은 파일 이름, 들여쓰기 4칸 | NestJS와 Next.js가 만드는 파일의 기본 형식과 다르다 |
