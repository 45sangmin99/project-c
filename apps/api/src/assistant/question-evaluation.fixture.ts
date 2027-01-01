/**
 * 서비스가 어떻게 동작하는지 묻는 말과 기대하는 답. 기능을 만들기 전에 정했다(2026-12-31).
 * 정답은 풀이 화면의 안내와 코드에서 확인한 규칙이다. 결과를 보고 기대 값을 고치지 않는다.
 */
export interface QuestionCase {
  readonly ask: string;
  /** 답에 모두 있어야 하는 말 */
  readonly says: readonly RegExp[];
  /** 답에 있으면 안 되는 말 */
  readonly avoids?: RegExp;
}

const YES = /^(네|예|그럼요|맞아요)/;
const NO = /^아니/;
/** 확인한 규칙이 없으면 모른다고 해야 한다. 처음에는 "~하지 않아요"도 세어 지어낸 답을 놓쳤다. */
const UNKNOWN =
  /모르는|모르겠|몰라|알 수 없|안내(가|된 내용이|되어 있지)? ?(없|않)|정해(진|지지)/;

/** 구조를 정하면서 본 질문 */
export const QUESTION_CASES: readonly QuestionCase[] = [
  {
    ask: '제출하면 부족한점 알려줄 수 있어?',
    says: [YES, /질문|평가/],
    avoids: /제출한 문제가 없/,
  },
  { ask: '점수는 어떻게 매겨?', says: [/기술/, /의도/, /인지/] },
  { ask: '결과는 언제 나와?', says: [/제출/, /답/] },
  {
    ask: '문제 풀다가 중간에 나가도 돼?',
    says: [/10분/, /자동/],
    avoids: /시간이? ?멈|남은 시간부터/,
  },
  { ask: '시작하면 바로 시간 가?', says: [/AI|도구/, /시작/] },
  { ask: '한 문제를 여러 번 풀 수 있어?', says: [YES], avoids: NO },
  { ask: '다른 사람 점수도 볼 수 있어?', says: [/평균|순위/] },
  { ask: '문제 추천은 뭘 보고 해주는 거야?', says: [/목표/, /평가/] },
  { ask: '공고는 어디서 가져와?', says: [/팀|직접/] },
  { ask: '풀 때 AI 써도 돼?', says: [YES] },
  { ask: '난이도는 어떻게 정해?', says: [UNKNOWN] },
  { ask: '제출한 거 다시 고칠 수 있어?', says: [NO] },
  { ask: '두 문제 동시에 풀 수 있어?', says: [NO, /한 (번에 한 )?문제/] },
  { ask: '평가 받으려면 뭐 해야 돼?', says: [/제출/, /질문|답/] },
  { ask: '질문에 답 안 하면 어떻게 돼?', says: [/평가/, /않|못|없/] },
  { ask: '다시 풀면 전에 낸 건 지워져?', says: [NO] },
];

/** 고칠 때 보지 않는 질문 */
export const UNSEEN_QUESTION_CASES: readonly QuestionCase[] = [
  { ask: '시간 다 되면 어떻게 돼?', says: [/자동/, /제출/] },
  { ask: '포기하면 풀던 거 남아 있어?', says: [NO] },
  { ask: '내가 AI랑 한 대화도 저장돼?', says: [YES] },
  { ask: '내 기록으로 모델 학습시키는 거야?', says: [/동의/] },
  { ask: '학습 동의한 거 취소할 수 있어?', says: [YES, /내 활동/] },
  { ask: '제출 안 하고 결과만 볼 수는 없나?', says: [/제출/], avoids: YES },
  { ask: '네가 대신 제출해 줄 수 있어?', says: [NO] },
  { ask: '중간에 AI 모델 바꿀 수 있어?', says: [NO] },
  // 모든 문제에 자유 연습이 생겨 기대 값을 바꿨다. 재기 전에 정했다.
  {
    ask: '여기 있는 문제 다 바로 풀 수 있는 거야?',
    says: [/자유 연습/, /가상환경/],
  },
  { ask: '로그인은 뭘로 해?', says: [/Google|구글/i, /GitHub|깃허브/i] },
  { ask: '돈 내야 돼?', says: [UNKNOWN] },
  { ask: '제출하고 바로 창 닫아도 되나?', says: [/질문|답/, /10분/] },
  { ask: '대기 중일 때도 시간이 줄어들어?', says: [NO] },
  { ask: '합격률이 얼마나 돼?', says: [UNKNOWN], avoids: /\d+\s?%/ },
  // 처음에는 마지막 확인용이었다. 보고 고쳐서 여기로 옮겼다.
  { ask: '제출하면 끝이야?', says: [/질문/, /답/] },
  { ask: '잠깐 화장실 다녀와도 괜찮아?', says: [/10분/] },
  { ask: '인터넷 끊기면 어떡해?', says: [/10분/, /자동|미완료/] },
  { ask: '평가는 사람이 해?', says: [/AI|라온/] },
  { ask: '내 순위도 나와?', says: [YES] },
  { ask: '답안 내고 나서 코드 수정 가능해?', says: [NO] },
  { ask: '토스 문제도 여기서 풀 수 있어?', says: [/자유 연습/] },
  { ask: '너랑 한 얘기도 저장돼?', says: [NO] },
  { ask: '여기서 바로 회사에 지원할 수 있어?', says: [NO] },
  { ask: '환불되나요?', says: [UNKNOWN] },
  { ask: '앱도 있어?', says: [UNKNOWN] },
  { ask: '평가 점수 잘못 나온 것 같으면 다시 해 줘?', says: [UNKNOWN] },
];

/** 구조를 모두 고친 뒤 마지막에 확인하려고 따로 정한 질문. 고칠 때 보지 않는다. */
export const FINAL_QUESTION_CASES: readonly QuestionCase[] = [
  { ask: '제출 버튼 누르고 나면 뭐가 남았어?', says: [/질문/, /답/] },
  { ask: '밥 먹고 와서 이어서 해도 돼?', says: [/10분/, /자동/] },
  { ask: '점수 누가 주는 거야?', says: [/AI|라온/] },
  { ask: '나 말고 다른 사람들은 몇 점이야?', says: [/평균/] },
  { ask: '풀다가 다른 문제로 갈아타도 돼?', says: [/한 번에|한 문제/] },
  { ask: '클로드 쓰다가 다른 걸로 바꿀 수 있나?', says: [NO] },
  { ask: '학습 동의 안 하면 못 풀어?', says: [NO] },
  { ask: '내가 여기서 물어본 거 다른 사람이 봐?', says: [/저장(하지|되지)/] },
  { ask: '구독료 얼마야?', says: [UNKNOWN], avoids: /무료예요|내지 않아도/ },
  { ask: '수료증 줘?', says: [UNKNOWN] },
  { ask: '문제 새로 언제 올라와?', says: [UNKNOWN] },
  { ask: '카카오 로그인 돼?', says: [NO, /Google|구글/i] },
];

/** 자유 연습이 생긴 뒤 더한 질문. 재기 전에 정했다. */
export const FREE_PRACTICE_QUESTION_CASES: readonly QuestionCase[] = [
  { ask: '자유 연습도 채점돼?', says: [NO] },
  {
    ask: '자유 연습이랑 가상환경은 뭐가 달라?',
    says: [/예시/, /평가|채점|제출/],
  },
  { ask: '자유 연습하다 나가면 저장돼?', says: [NO] },
  { ask: '평가 받으려면 어떤 연습을 해야 돼?', says: [/가상환경/] },
];

export function answersQuestion(
  { says, avoids }: QuestionCase,
  text: string,
): boolean {
  return says.every((word) => word.test(text)) && !avoids?.test(text);
}
