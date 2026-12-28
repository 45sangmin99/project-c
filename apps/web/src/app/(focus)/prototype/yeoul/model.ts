import { z } from 'zod';
import { FILES, STARTER, type Turn } from './task';

type Reply = Pick<Turn, 'answer' | 'mode'>;
export type AssistantAdapter = (
  turns: readonly Turn[],
  signal: AbortSignal,
) => Promise<Reply>;
const replySchema = z.object({
  answer: z.string().trim().min(1).max(4000),
  mode: z.literal('model'),
});

export function simulate(turns: readonly Turn[]): Reply {
  const latest = turns.at(-1);
  const question = latest?.question ?? '';
  if (question === STARTER) {
    return {
      mode: 'demo',
      answer:
        '점검 일정과 서비스별 이용 안내가 필요해요. 프로젝트에서 참고할 자료를 첨부해 주세요.',
    };
  }
  const hasScope = turns.some(
    (turn) =>
      turn.files.includes('scope') || /주문.*(조회|확인)/.test(turn.question),
  );
  const short = /짧|줄여|간단|간결|줄이/.test(question);
  const available = hasScope
    ? ' 주문 내역은 정상적으로 조회할 수 있습니다.'
    : '';
  const notice = short
    ? '7월 8일 02:00~04:00 여울페이 점검으로 결제와 환불이 중단됩니다.'
    : '7월 8일 오전 2시부터 4시까지 여울페이 점검으로 결제와 환불이 잠시 중단됩니다.';
  let answer = notice + available;
  if (
    /(?:파일|자료|일정).*(내용|요약|정리|보여)/.test(question) &&
    latest?.files.length
  ) {
    answer = latest.files
      .map((id) => (id === 'draft' ? latest.draft : FILES[id].text))
      .join('\n\n');
  } else if (/검토|점검해|확인해|몇 자|글자 수/.test(question)) {
    const source = latest?.draft || turns.at(-2)?.answer;
    if (source) {
      answer = `공백을 포함해 ${[...source].length}자입니다. ${[...source].length > 120 ? '120자 이내로 줄여 보았습니다.' : '120자 이내입니다.'}\n\n${answer}`;
    }
  } else if (
    hasScope &&
    /가능|조회/.test(question) &&
    /뭐|무엇|어떤|가능해/.test(question)
  ) {
    answer =
      '점검 중에도 주문 내역은 확인할 수 있습니다. 결제와 환불만 잠시 중단됩니다.';
  } else if (
    turns.length > 1 &&
    !/공지|점검|정리|작성|문구|고쳐|반영|요약|수정|줘|세요|환불|결제|시각|일시/.test(
      question,
    )
  ) {
    answer =
      '모의 대화에서는 프로젝트 자료 요약과 점검 공지 작성, 글자 수 확인을 할 수 있어요.';
  }
  return {
    answer:
      answer.length > 4000
        ? answer.slice(0, 3999).replace(/[\uD800-\uDBFF]$/, '') + '…'
        : answer,
    mode: 'demo',
  };
}

export const requestReply: AssistantAdapter = async (turns, signal) => {
  try {
    const response = await fetch('/prototype/yeoul/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turns: turns.slice(-8) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    });
    if (response.ok) {
      const data: unknown = await response.json();
      const result = replySchema.safeParse(data);
      if (result.success) return result.data;
    }
  } catch {
    // 네트워크 장애와 시간 초과에도 같은 대화에서 계속 작성한다.
  }
  return simulate(turns);
};
