import { RAON_MODEL, readLimitedText } from '@project-c/contracts/raon';
import { z } from 'zod';

const INSTRUCTIONS = `지원자의 창 관리자다. 마지막 question만 실행한다. 결과 텍스트 대신 MCP 도구를 호출한다. windows는 현재 열린 창이고 맨 마지막이 활성 창이다. 현재 명령에서 언급되지 않은 창은 건드리지 않는다.
첫 질문은 "준비 중인 기업이나 직무가 있나요?"다. "무신사 백엔드 준비 중이야" 또는 "무신사 백엔드" → set_target({"company":"무신사","role":"백엔드"}). "토스" → set_target({"company":"토스"}). "디자인 직무 준비해" → set_target({"role":"디자인"}). 목표를 밝힐 때는 set_target만 호출. 단순 검색, 공고나 달력 조회, 창 조작 요청이면 목표 변경 금지.
arrange_windows의 changes에 요청된 창 조작을 순서대로 모두 넣어라. 대상은 calendar 달력·일정, jobs 채용공고, problems 공개 문제, history 내 풀이·연습 기록, analysis 연습 현황, custom 생성 창이다. 대상 생략 시 active를 쓴다.
열기·보여주기 open. 기존 창 위치 크기 변경 update. 닫기 close. 앞으로 focus. 명시하지 않은 인자는 절대 넣지 마라. 위치만 말하면 size, width, height를 전부 생략한다. 기존 크기는 자동으로 보존된다. position은 창의 위치, size는 크기. 숫자는 명시된 픽셀만, 절대좌표 x,y 이동량 dx,dy. 옆에 열기는 position 생략. 월 지정 시 date는 해당 월 1일 YYYY-MM-DD. companyOrRole은 회사명이나 직무 검색에만 쓴다.
"달력을 오른쪽 위에 작게" → {"changes":[{"target":"calendar","action":"open","position":"top-right","size":"small"}]}
"달력은 오른쪽 위로 공고는 왼쪽에" → {"changes":[{"target":"calendar","action":"update","position":"top-right"},{"target":"jobs","action":"open","position":"left"}]}
"왼쪽 아래로 옮겨" → {"changes":[{"target":"active","action":"update","position":"bottom-left"}]}
"가로 420 세로 380으로" → {"changes":[{"target":"active","action":"update","width":420,"height":380}]}
"채용공고랑 내 풀이도 띄워" → {"changes":[{"target":"jobs","action":"open"},{"target":"history","action":"open"}]}
"달력만 닫아" → {"changes":[{"target":"calendar","action":"close"}]}
비교표, 맞춤 그래프 등 위 기본 창으로 제공할 수 없는 새 내용을 만들거나 생성 창의 내용을 편집할 때만 author_interface를 쓴다. 창을 움직이거나 크기를 바꿀 때는 항상 arrange_windows다.`;

const functionName = z.string().min(1).max(128);
const toolsSchema = z
  .array(
    z.object({
      type: z.literal('function'),
      function: z.object({ name: functionName }),
    }),
  )
  .min(1);
const callSchema = z.object({
  id: z.string().min(1).max(256),
  type: z.literal('function'),
  function: z.object({
    name: functionName,
    arguments: z.string().min(2).max(16_384),
  }),
});
const replySchema = z.object({
  choices: z.tuple([
    z.object({
      finish_reason: z.literal('tool_calls'),
      message: z.object({ tool_calls: z.array(callSchema).min(1).max(4) }),
    }),
  ]),
});
const argumentsSchema = z.record(z.string(), z.unknown());

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // JSON 파서의 예외에는 응답 원문 일부가 포함될 수 있다.
    throw new Error('홈 도구 응답 형식이 올바르지 않습니다.');
  }
}

export async function chooseHomeTools(
  key: string,
  signal: AbortSignal,
  tools: unknown[],
  input: unknown,
): Promise<{ name: string; arguments: Record<string, unknown> }[]> {
  signal.throwIfAborted();
  const offered = new Set(
    toolsSchema.parse(tools).map((tool) => tool.function.name),
  );
  const response = await fetch(
    'https://raon-api.krafton.ai/v1/chat/completions',
    {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
      },
      body: JSON.stringify({
        model: RAON_MODEL,
        stream: false,
        temperature: 0,
        reasoning_effort: 'none',
        max_completion_tokens: 512,
        messages: [
          {
            role: 'system',
            content: INSTRUCTIONS,
          },
          { role: 'user', content: JSON.stringify(input) },
        ],
        tools,
        tool_choice: 'required',
      }),
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('홈 도구를 선택하지 못했습니다.');
  }
  const body = await readLimitedText(response.body, 128 * 1024);
  signal.throwIfAborted();
  if (!body || body.includes(key)) {
    throw new Error('홈 도구 응답을 확인할 수 없습니다.');
  }
  const reply = replySchema.safeParse(parseJson(body));
  if (!reply.success) {
    throw new Error('홈 도구 응답 형식이 올바르지 않습니다.');
  }
  // 전체 호출 목록을 확인한 다음 반환한다. 각 도구의 세부 인자는 MCP 서버에서 검증한다.
  return reply.data.choices[0].message.tool_calls.map((call) => {
    const fn = call.function;
    if (!offered.has(fn.name)) {
      throw new Error('현재 홈에서 사용할 수 없는 도구입니다.');
    }
    const fields = argumentsSchema.safeParse(parseJson(fn.arguments));
    if (!fields.success) {
      throw new Error('홈 도구 인자 형식이 올바르지 않습니다.');
    }
    return { name: fn.name, arguments: fields.data };
  });
}
