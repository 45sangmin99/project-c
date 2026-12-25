import type { UserAlert } from '@/components/account/alerts-menu';
import type { ChatMessage } from '@/components/attempt/client-chat';
import type { ProblemDetailContent } from '@/components/attempt/problem-detail';
import type { PostReply, PostSummary } from '@/components/community/post';
import type { ApplicantScores } from '@/components/company/applicant-compare';
import type { Invite } from '@/components/company/invite-table';
import type { HiddenCondition } from '@/components/report/condition-list';
import type { ActivityRecord } from '@/components/report/evidence-timeline';
import type { PastAttempt } from '@/components/report/growth-history';
import type { SkillEvidence } from '@/components/report/score-evidence';
import type {
  Skill,
  SkillScores,
  SkillWeights,
} from '@/components/report/skills';

// 컴포넌트의 모양을 확인하기 위한 예시 값이다.

export const TITLE = '고객센터의 대기 시간을 줄여라';
export const JOB_TITLE = '중복 주문을 걸러 매출 집계하기';

export const problem: ProblemDetailContent = {
  title: TITLE,
  difficulty: '보통',
  job: '개발',
  request:
    '상담 대기가 너무 길어요. 대기 시간을 줄일 수 있는 도구를 만들어 주세요.',
  client: '고객센터 운영팀장',
  timeLimitMinutes: 90,
  tools: 'Claude Code 또는 Codex',
  deliverables: ['source-code', 'app', 'tests', 'documents'],
};

export const code = `import { loadCalls } from './calls';

// 점심시간에는 상담원이 절반만 남는다
const LUNCH_HOURS = [12, 13];

export function countAgents(hour: number, total: number): number {
  return LUNCH_HOURS.includes(hour) ? total / 2 : total;
}`;

export const chatMessages: readonly ChatMessage[] = [
  { id: '1', author: 'candidate', text: '상담원 수가 시간대마다 다른가요?' },
  {
    id: '2',
    author: 'client',
    text: '네, 점심시간인 12시부터 2시까지는 절반만 남아요.',
  },
];

export const questions: readonly string[] = [
  '이 결과물이 고객의 어떤 문제를 해결하나요?',
  '가장 먼저 확인한 조건은 무엇이고, 왜 그것부터 확인했나요?',
  '점심시간의 상담원 수를 절반으로 계산한 이유는 무엇인가요?',
  '상담 기록이 비어 있으면 어떻게 동작하나요?',
  '대기 시간이 같은 두 상담의 순서는 어떻게 정해지나요?',
];

export const myScores: SkillScores = {
  설계: 62,
  결과물: 91,
  '리소스 활용': 72,
  이해도: 86,
  검증: 94,
  소통: 88,
};

export const applicantScores: SkillScores = {
  설계: 96,
  결과물: 98,
  '리소스 활용': 84,
  이해도: 91,
  검증: 99,
  소통: 67,
};

export const weights: SkillWeights = {
  설계: 20,
  결과물: 20,
  '리소스 활용': 10,
  이해도: 15,
  검증: 20,
  소통: 15,
};

export const evidences: Readonly<Record<Skill, SkillEvidence | null>> = {
  설계: {
    summary: '주문 번호를 기준으로 정했습니다',
    explanation:
      '중복 기준을 명확히 정했어요. 주문 번호가 비어 있는 경우의 처리 방식은 빠졌습니다.',
    record: {
      id: 'instruction',
      time: '01:12',
      kind: '입력한 요청',
      text: '번호가 다르면 별도 주문이야. 재전송만 빼고 합산해 줘.',
    },
    criteria: [
      { name: '중복 판별 기준', points: 50, maxPoints: 50 },
      { name: '예외 조건 설계', points: 46, maxPoints: 50 },
    ],
  },
  결과물: {
    summary: '숨긴 주문에서도 합계가 맞았습니다',
    explanation:
      '재전송과 부분 취소를 모두 걸러 냈어요. 빈 파일을 넣으면 안내 문구가 나오지 않습니다.',
    record: {
      id: 'file-change',
      time: '01:13',
      kind: '파일 변경',
      text: 'src/orders.ts',
    },
    criteria: [
      { name: '합계의 정확성', points: 60, maxPoints: 60 },
      { name: '오류 안내', points: 38, maxPoints: 40 },
    ],
  },
  '리소스 활용': {
    summary: '받은 자료를 먼저 살펴봤습니다',
    explanation:
      '주문 자료의 형식을 확인하고 시작했어요. 함께 받은 환불 자료는 열어 보지 않았습니다.',
    record: {
      id: 'file-change',
      time: '01:13',
      kind: '파일 변경',
      text: 'src/orders.ts',
    },
    criteria: [
      { name: '자료 확인', points: 40, maxPoints: 50 },
      { name: 'AI 도구 사용', points: 44, maxPoints: 50 },
    ],
  },
  이해도: null,
  검증: {
    summary: '합계를 직접 다시 계산했습니다',
    explanation: '테스트를 실행하고 두 주문의 합계를 손으로 확인했어요.',
    record: {
      id: 'command',
      time: '01:41',
      kind: '실행한 명령',
      text: 'npm test',
    },
    criteria: [
      { name: '결과 확인', points: 50, maxPoints: 50 },
      { name: '오류 수정', points: 49, maxPoints: 50 },
    ],
  },
  소통: {
    summary: '재전송을 물었지만 환불은 묻지 않았습니다',
    explanation:
      '중복이 생기는 이유를 물어 기준을 알아냈어요. 환불을 매출에서 빼는지는 확인하지 않았습니다.',
    record: {
      id: 'question',
      time: '01:08',
      kind: '고객에게 한 질문',
      text: '같은 주문이 두 번 들어오는 이유가 있나요?',
    },
    criteria: [
      { name: '핵심 질문', points: 42, maxPoints: 50 },
      { name: '빠진 조건 확인', points: 25, maxPoints: 50 },
    ],
  },
};

export const records: readonly ActivityRecord[] = [
  {
    id: 'question',
    time: '01:08',
    kind: 'question',
    text: '“같은 주문이 두 번 들어오는 이유가 있나요?”',
  },
  {
    id: 'instruction',
    time: '01:12',
    kind: 'instruction',
    text: '번호가 다르면 별도 주문이야. 재전송만 빼고 합산해 줘.',
  },
  {
    id: 'file-change',
    time: '01:13',
    kind: 'file-change',
    text: 'src/orders.ts',
  },
  {
    id: 'unrecorded',
    time: '01:27',
    kind: 'unrecorded',
    text: 'src/orders.ts',
  },
  { id: 'command', time: '01:41', kind: 'command', text: 'npm test' },
];

export const conditions: readonly HiddenCondition[] = [
  {
    id: '1',
    text: '점심시간에는 상담원이 절반만 남는다',
    result: 'asked',
    explanation: '14:08에 고객에게 물어 알아냈습니다.',
  },
  {
    id: '2',
    text: '환불 문의는 다른 문의보다 두 배 오래 걸린다',
    result: 'discovered',
    explanation: '상담 기록에서 찾아 코드에 반영했습니다.',
  },
  {
    id: '3',
    text: '오후 6시 이후에는 예약 상담만 받는다',
    result: 'missed',
    explanation: '운영 시간을 물어보면 알 수 있었습니다.',
  },
];

export const pastAttempts: readonly PastAttempt[] = [
  {
    id: '3',
    title: JOB_TITLE,
    date: '12월 22일',
    rubricVersion: 2,
    scores: myScores,
  },
  {
    id: '2',
    title: '겹치지 않는 회의 시간 찾기',
    date: '12월 18일',
    rubricVersion: 2,
    scores: {
      설계: 58,
      결과물: 84,
      '리소스 활용': 70,
      이해도: 81,
      검증: 85,
      소통: 82,
    },
  },
  {
    id: '1',
    title: '갑자기 사라진 주문을 찾아라',
    date: '12월 11일',
    rubricVersion: 1,
    scores: {
      설계: 45,
      결과물: 72,
      '리소스 활용': 60,
      이해도: 77,
      검증: 70,
      소통: 64,
    },
  },
];

export const applicants: readonly ApplicantScores[] = [
  { id: 'a', name: '지원자 A', tool: 'Codex', scores: applicantScores },
  { id: 'b', name: '지원자 B', tool: 'Claude Code', scores: myScores },
];

export const invites: readonly Invite[] = [
  {
    id: 'a',
    applicant: '지원자 A',
    state: 'completed',
    deadline: '1월 17일',
  },
  {
    id: 'b',
    applicant: '지원자 B',
    state: 'in-progress',
    deadline: '1월 17일',
  },
  {
    id: 'c',
    applicant: '지원자 C',
    state: 'not-started',
    deadline: '1월 17일',
  },
];

export const posts: readonly PostSummary[] = [
  {
    id: '1',
    category: '질문',
    title: '고객에게 첫 질문으로 무엇을 묻나요?',
    author: 'minsoo',
    postedAt: '12분 전',
    likeCount: 32,
    replyCount: 12,
    problem: { id: '1007', title: TITLE },
  },
  {
    id: '2',
    category: '풀이 공유',
    title: '데이터에서 숨은 조건을 찾은 방법',
    author: 'jungle_01',
    postedAt: '38분 전',
    likeCount: 48,
    replyCount: 8,
    problem: null,
  },
];

export const replies: readonly PostReply[] = [
  {
    id: '1',
    author: 'devjun',
    postedAt: '방금 전',
    text: '지금 가장 불편한 점이 언제 생기는지부터 물어봐요.',
  },
];

export const alerts: readonly UserAlert[] = [
  {
    id: '1',
    title: '리포트가 나왔어요',
    text: '겹치지 않는 회의 시간 찾기',
    href: '/reports/2',
    receivedAt: '2시간 전',
  },
  {
    id: '2',
    title: '이어서 풀 수 있는 문제가 있어요',
    text: TITLE,
    href: '/attempts/3',
    receivedAt: '3시간 전',
  },
];
