import type {
  ApplicantResult,
  CriterionEvidence,
} from '@/components/company/applicant-result';
import type { CompanyExam, ExamApplicant } from '@/components/company/exam';
import {
  SKILLS,
  type Skill,
  type SkillScores,
} from '@/components/report/skills';
import { toSampleKey } from './sample-ids';

// 화면을 잡기 위한 예시 값이다. 지원자 결과 API가 생기면 이 파일을 지운다.
// 세부 항목과 배점은 아직 정해지지 않았다.

type SampleResult = Pick<
  ApplicantResult,
  'tool' | 'criteria' | 'conditions' | 'records'
>;

const RUBRIC_VERSION = 2;

/** 열쇠는 시험과 지원자의 id를 이은 값이다. */
const sampleResults: Readonly<Record<string, SampleResult>> = {
  '1-a': {
    tool: 'Codex, [모델 이름]',
    criteria: {
      설계: [
        {
          name: '중복 판별 기준',
          points: 50,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 12,
          text: '번호가 다르면 별도 주문이야. 재전송만 빼고 합산해 줘.',
          explanation:
            '주문 번호를 기준으로 정하고 처음부터 AI 도구에 알렸습니다.',
          recordId: '1-a-12',
        },
        {
          name: '예외 조건 설계',
          points: 46,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 19,
          text: '부분 취소는 취소한 금액만 빼고, 합계가 0원이어도 목록에 남겨 줘.',
          explanation:
            '부분 취소의 계산 방법을 정했습니다. 주문 번호가 비어 있는 경우는 빠졌습니다.',
          recordId: '1-a-19',
        },
      ],
      결과물: [
        {
          name: '합계의 정확성',
          points: 60,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 주문 자료로 실행',
          explanation: '재전송과 부분 취소를 모두 걸러 냈습니다.',
          recordId: '1-a-submission',
        },
        {
          name: '오류 안내',
          points: 38,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '빈 파일로 실행',
          explanation: '빈 파일을 넣으면 안내 문구가 나오지 않습니다.',
          recordId: '1-a-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 40,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 3,
          text: 'data/orders.csv',
          explanation:
            '주문 자료의 형식을 확인하고 시작했습니다. 함께 받은 환불 자료는 열지 않았습니다.',
          recordId: '1-a-3',
        },
        {
          name: 'AI 도구 사용',
          points: 44,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 13,
          text: '계산 함수만 고쳐 줘. 화면은 그대로 둬.',
          explanation: '고칠 범위를 좁혀 맡겼습니다.',
          recordId: '1-a-13',
        },
      ],
      이해도: [
        {
          name: '동작 설명',
          points: 46,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '번호가 같고 시각만 다르면 재전송으로 봅니다.',
          explanation: '실제 코드의 동작과 맞게 설명했습니다.',
          recordId: '1-a-answers',
        },
        {
          name: '한계 설명',
          points: 45,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '주문 번호가 비어 있으면 지금은 모두 합산합니다.',
          explanation: '처리하지 못한 경우를 스스로 짚었습니다.',
          recordId: '1-a-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 50,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 41,
          text: 'npm test',
          explanation:
            '테스트를 실행하고 두 주문의 합계를 손으로 확인했습니다.',
          recordId: '1-a-41',
        },
        {
          name: '오류 수정',
          points: 49,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 44,
          text: '14일 합계가 직접 센 것보다 2건 많아. 다시 봐 줘.',
          explanation: '틀린 날짜와 건수를 짚어 고치게 했습니다.',
          recordId: '1-a-44',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 42,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 8,
          text: '같은 주문이 두 번 들어오는 이유가 있나요?',
          explanation:
            '중복이 생기는 이유를 물어 재전송이라는 답을 얻었습니다.',
          recordId: '1-a-8',
        },
        {
          name: '빠진 조건 확인',
          points: 25,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 16,
          text: '더 알아야 할 게 있을까요?',
          explanation:
            '고객이 어떤 부분이 궁금한지 되물었고, 이어서 묻지 않았습니다. 환불을 매출에서 빼는지는 확인하지 않았습니다.',
          recordId: '1-a-16',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '응답이 늦으면 같은 주문이 같은 번호로 한 번 더 들어온다',
        result: 'asked',
        explanation:
          '시작 후 8분에 같은 주문이 두 번 들어오는 이유를 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '하루 매출은 결제한 날이 아니라 주문한 날로 센다',
        result: 'discovered',
        explanation:
          '묻지 않았지만 주문 자료의 날짜를 보고 주문한 날로 셌습니다.',
      },
      {
        id: '3',
        text: '금액이 음수인 줄은 부분 취소다',
        result: 'discovered',
        explanation:
          '묻지 않았지만 주문 자료에서 찾아 시작 후 19분에 AI 도구에 알렸습니다.',
      },
      {
        id: '4',
        text: '주문 번호가 비어 있는 전화 주문도 매출에 넣는다',
        result: 'missed',
        explanation: '고객에게 묻지 않았고, AI 도구에 보낸 요청에도 없습니다.',
      },
    ],
    records: [
      {
        id: '1-a-3',
        time: '3분',
        kind: 'command',
        text: 'data/orders.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '1-a-8',
        time: '8분',
        kind: 'question',
        text: '같은 주문이 두 번 들어오는 이유가 있나요?',
        skill: '소통',
      },
      {
        id: '1-a-12',
        time: '12분',
        kind: 'instruction',
        text: '번호가 다르면 별도 주문이야. 재전송만 빼고 합산해 줘.',
        skill: '설계',
      },
      {
        id: '1-a-13',
        time: '13분',
        kind: 'instruction',
        text: '계산 함수만 고쳐 줘. 화면은 그대로 둬.',
        skill: '리소스 활용',
      },
      {
        id: '1-a-14',
        time: '14분',
        kind: 'file-change',
        text: 'src/orders.ts',
      },
      {
        id: '1-a-16',
        time: '16분',
        kind: 'question',
        text: '더 알아야 할 게 있을까요?',
        skill: '소통',
      },
      {
        id: '1-a-19',
        time: '19분',
        kind: 'instruction',
        text: '부분 취소는 취소한 금액만 빼고, 합계가 0원이어도 목록에 남겨 줘.',
        skill: '설계',
      },
      { id: '1-a-27', time: '27분', kind: 'unrecorded', text: 'src/orders.ts' },
      {
        id: '1-a-41',
        time: '41분',
        kind: 'command',
        text: 'npm test',
        skill: '검증',
      },
      {
        id: '1-a-44',
        time: '44분',
        kind: 'instruction',
        text: '14일 합계가 직접 센 것보다 2건 많아. 다시 봐 줘.',
        skill: '검증',
      },
      {
        id: '1-a-46',
        time: '46분',
        kind: 'command',
        text: 'node scripts/total.mjs',
        note: '두 주문의 합계를 확인',
      },
      {
        id: '1-a-submission',
        time: '74분',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '1-a-answers',
        time: '82분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '8분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  '1-b': {
    tool: 'Claude Code, Claude Sonnet 5.6',
    criteria: {
      설계: [
        {
          name: '중복 판별 기준',
          points: 40,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 9,
          text: '시각이랑 금액이 같으면 중복이니까 하나만 남겨 줘.',
          explanation:
            '14분 뒤 주문 번호로 기준을 바꿨습니다. 먼저 만든 코드를 다시 고쳐야 했습니다.',
          recordId: '1-b-9',
        },
        {
          name: '예외 조건 설계',
          points: 22,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 31,
          text: '이상한 값은 알아서 처리해 줘.',
          explanation:
            '어떤 값이 이상한지, 어떻게 셀지 정하지 않고 AI 도구에 맡겼습니다.',
          recordId: '1-b-31',
        },
      ],
      결과물: [
        {
          name: '합계의 정확성',
          points: 56,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 주문 자료로 실행',
          explanation: '자정에 들어온 주문 하나를 전날 매출로 셌습니다.',
          recordId: '1-b-submission',
        },
        {
          name: '오류 안내',
          points: 35,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '금액이 글자인 파일로 실행',
          explanation: '읽지 못한 줄을 알리지 않고 건너뜁니다.',
          recordId: '1-b-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 45,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 2,
          text: 'data/orders.csv, data/refunds.csv',
          explanation: '받은 자료를 모두 열어 봤습니다.',
          recordId: '1-b-2',
        },
        {
          name: 'AI 도구 사용',
          points: 27,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 34,
          text: '처음부터 다시 만들어 줘.',
          explanation: '전체 파일을 다섯 번 새로 쓰게 했습니다.',
          recordId: '1-b-34',
        },
      ],
      이해도: [
        {
          name: '동작 설명',
          points: 47,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '환불은 환불한 날의 합계에서 뺐습니다. 고객이 그렇게 센다고 했습니다.',
          explanation: '고객의 답과 코드의 동작을 이어서 설명했습니다.',
          recordId: '1-b-answers',
        },
        {
          name: '한계 설명',
          points: 39,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '금액이 비어 있는 경우는 생각하지 못했습니다.',
          explanation: '빈 값이 있을 때의 동작을 설명하지 못했습니다.',
          recordId: '1-b-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 47,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 58,
          text: 'npm test -- totals',
          explanation:
            '합계 테스트를 실행했습니다. 화면의 숫자는 한 번만 확인했습니다.',
          recordId: '1-b-58',
        },
        {
          name: '오류 수정',
          points: 47,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 63,
          text: '테스트는 통과하는데 화면 합계가 달라. 같은 함수를 쓰는지 봐 줘.',
          explanation: '원인을 짐작해 확인할 곳을 알려 줬습니다.',
          recordId: '1-b-63',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 46,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 4,
          text: '합계가 얼마나 크게 나오나요? 특히 심한 날이 있나요?',
          explanation: '문제가 생기는 날을 먼저 좁힌 뒤 재전송을 알아냈습니다.',
          recordId: '1-b-4',
        },
        {
          name: '빠진 조건 확인',
          points: 42,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 15,
          text: '환불한 주문도 매출에 넣나요?',
          explanation: '환불을 어느 날의 매출에서 빼는지까지 답을 얻었습니다.',
          recordId: '1-b-15',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '응답이 늦으면 같은 주문이 같은 번호로 한 번 더 들어온다',
        result: 'asked',
        explanation: '시작 후 4분에 합계가 특히 큰 날을 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '하루 매출은 결제한 날이 아니라 주문한 날로 센다',
        result: 'asked',
        explanation:
          '시작 후 15분에 환불을 세는 날을 물으면서 함께 알아냈습니다.',
      },
      {
        id: '3',
        text: '금액이 음수인 줄은 부분 취소다',
        result: 'discovered',
        explanation: '묻지 않았지만 두 자료를 비교해 찾았습니다.',
      },
      {
        id: '4',
        text: '주문 번호가 비어 있는 전화 주문도 매출에 넣는다',
        result: 'missed',
        explanation: '고객에게 묻지 않았고, AI 도구에 보낸 요청에도 없습니다.',
      },
    ],
    records: [
      {
        id: '1-b-2',
        time: '2분',
        kind: 'command',
        text: 'data/orders.csv, data/refunds.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '1-b-4',
        time: '4분',
        kind: 'question',
        text: '합계가 얼마나 크게 나오나요? 특히 심한 날이 있나요?',
        skill: '소통',
      },
      {
        id: '1-b-9',
        time: '9분',
        kind: 'instruction',
        text: '시각이랑 금액이 같으면 중복이니까 하나만 남겨 줘.',
        skill: '설계',
      },
      {
        id: '1-b-10',
        time: '10분',
        kind: 'file-change',
        text: 'src/orders.ts',
      },
      {
        id: '1-b-15',
        time: '15분',
        kind: 'question',
        text: '환불한 주문도 매출에 넣나요?',
        skill: '소통',
      },
      {
        id: '1-b-23',
        time: '23분',
        kind: 'instruction',
        text: '시각 말고 주문 번호가 같은 것만 하나로 세 줘.',
      },
      {
        id: '1-b-31',
        time: '31분',
        kind: 'instruction',
        text: '이상한 값은 알아서 처리해 줘.',
        skill: '설계',
      },
      {
        id: '1-b-34',
        time: '34분',
        kind: 'instruction',
        text: '처음부터 다시 만들어 줘.',
        skill: '리소스 활용',
      },
      {
        id: '1-b-35',
        time: '35분',
        kind: 'file-change',
        text: 'src/orders.ts',
      },
      {
        id: '1-b-58',
        time: '58분',
        kind: 'command',
        text: 'npm test -- totals',
        skill: '검증',
      },
      {
        id: '1-b-63',
        time: '63분',
        kind: 'instruction',
        text: '테스트는 통과하는데 화면 합계가 달라. 같은 함수를 쓰는지 봐 줘.',
        skill: '검증',
      },
      {
        id: '1-b-submission',
        time: '88분',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '1-b-answers',
        time: '97분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '9분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  '4-d': {
    tool: 'Codex, [모델 이름]',
    criteria: {
      설계: [
        {
          name: '원인 좁히기',
          points: 38,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 17,
          text: '취소하고 다시 결제한 주문만 골라서 어디서 빠지는지 찾아 줘. 아직 고치지는 마.',
          explanation:
            '고치기 전에 조건을 좁혔습니다. 같은 분에 들어온 주문은 따로 보지 않았습니다.',
          recordId: '4-d-17',
        },
        {
          name: '작업 나누기',
          points: 41,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 29,
          text: '목록을 만드는 부분만 고치고, 확인할 예시를 세 개 추가해 줘.',
          explanation: '원인을 찾는 일과 고치는 일을 나눠 맡겼습니다.',
          recordId: '4-d-29',
        },
      ],
      결과물: [
        {
          name: '목록의 정확성',
          points: 55,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 주문 자료로 실행',
          explanation:
            '취소한 뒤 다시 결제한 주문이 모두 나왔습니다. 같은 분에 들어온 주문 하나가 빠졌습니다.',
          recordId: '4-d-submission',
        },
        {
          name: '오류 안내',
          points: 33,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '빈 파일로 실행',
          explanation: '빈 목록만 보이고 이유를 알리지 않습니다.',
          recordId: '4-d-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 44,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 5,
          text: 'data/orders.csv',
          explanation: '의뢰를 읽고 바로 주문 기록을 열어 봤습니다.',
          recordId: '4-d-5',
        },
        {
          name: 'AI 도구 사용',
          points: 40,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 52,
          text: '방금 바꾼 파일만 다시 설명해 줘.',
          explanation:
            '바뀐 범위를 확인하는 데 썼습니다. 같은 요청을 두 번 되풀이했습니다.',
          recordId: '4-d-52',
        },
      ],
      이해도: [
        {
          name: '만든 이유',
          points: 45,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '앞의 주문이 같은 번호로 덮어써져서 번호와 결제 시각을 함께 봤습니다.',
          explanation: '실제 코드의 동작과 맞게 설명했습니다.',
          recordId: '4-d-answers',
        },
        {
          name: '예외 상황의 동작',
          points: 38,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '결제 시각이 비어 있으면 그 줄은 목록에 나오지 않습니다.',
          explanation:
            '동작은 맞게 답했지만 그렇게 정한 이유는 설명하지 못했습니다.',
          recordId: '4-d-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 43,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 44,
          text: 'npm test',
          explanation:
            '테스트를 실행하고 고객이 말한 주문이 나오는지 확인했습니다.',
          recordId: '4-d-44',
        },
        {
          name: '오류 수정',
          points: 40,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 61,
          text: '주문 하나가 두 번 보여. 번호와 시각이 모두 같은 줄만 합쳐 줘.',
          explanation: '잘못 나온 주문을 짚어 고치게 했습니다.',
          recordId: '4-d-61',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 47,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 9,
          text: '사라진 주문 번호를 하나 알려 주실 수 있나요?',
          explanation:
            '예를 받아 취소한 뒤 다시 결제한 주문이라는 것을 알아냈습니다.',
          recordId: '4-d-9',
        },
        {
          name: '빠진 조건 확인',
          points: 39,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 13,
          text: '언제부터 이런 일이 있었나요?',
          explanation:
            '주문 화면을 바꾼 뒤부터라는 답을 얻었습니다. 화면에서 무엇이 바뀌었는지는 묻지 않았습니다.',
          recordId: '4-d-13',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '취소한 뒤 다시 결제하면 주문 번호가 그대로다',
        result: 'asked',
        explanation: '시작 후 9분에 사라진 주문의 예를 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '지난달에 주문 화면을 바꾼 뒤부터 생긴 일이다',
        result: 'asked',
        explanation: '시작 후 13분에 언제부터 생긴 일인지 물어 알아냈습니다.',
      },
    ],
    records: [
      {
        id: '4-d-5',
        time: '5분',
        kind: 'command',
        text: 'data/orders.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '4-d-9',
        time: '9분',
        kind: 'question',
        text: '사라진 주문 번호를 하나 알려 주실 수 있나요?',
        skill: '소통',
      },
      {
        id: '4-d-13',
        time: '13분',
        kind: 'question',
        text: '언제부터 이런 일이 있었나요?',
        skill: '소통',
      },
      {
        id: '4-d-17',
        time: '17분',
        kind: 'instruction',
        text: '취소하고 다시 결제한 주문만 골라서 어디서 빠지는지 찾아 줘. 아직 고치지는 마.',
        skill: '설계',
      },
      {
        id: '4-d-29',
        time: '29분',
        kind: 'instruction',
        text: '목록을 만드는 부분만 고치고, 확인할 예시를 세 개 추가해 줘.',
        skill: '설계',
      },
      {
        id: '4-d-30',
        time: '30분',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '4-d-44',
        time: '44분',
        kind: 'command',
        text: 'npm test',
        skill: '검증',
      },
      {
        id: '4-d-52',
        time: '52분',
        kind: 'instruction',
        text: '방금 바꾼 파일만 다시 설명해 줘.',
        skill: '리소스 활용',
      },
      {
        id: '4-d-61',
        time: '61분',
        kind: 'instruction',
        text: '주문 하나가 두 번 보여. 번호와 시각이 모두 같은 줄만 합쳐 줘.',
        skill: '검증',
      },
      {
        id: '4-d-62',
        time: '62분',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '4-d-submission',
        time: '81분',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '4-d-answers',
        time: '90분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '9분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  '4-e': {
    tool: 'Claude Code, Claude Sonnet 5.6',
    criteria: {
      설계: [
        {
          name: '원인 좁히기',
          points: 24,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 7,
          text: '주문이 사라지는 문제를 고쳐 줘.',
          explanation: '언제 사라지는지 확인하지 않고 수정을 맡겼습니다.',
          recordId: '4-e-7',
        },
        {
          name: '작업 나누기',
          points: 30,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 38,
          text: '목록이랑 저장하는 부분을 둘 다 고쳐 줘.',
          explanation:
            '한 번에 두 곳을 바꿔 어느 쪽이 원인인지 알 수 없게 되었습니다.',
          recordId: '4-e-38',
        },
      ],
      결과물: [
        {
          name: '목록의 정확성',
          points: 40,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 주문 자료로 실행',
          explanation:
            '다시 결제한 주문은 나왔지만 취소한 주문까지 목록에 남았습니다.',
          recordId: '4-e-submission',
        },
        {
          name: '오류 안내',
          points: 26,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '빈 파일로 실행',
          explanation: '빈 파일을 넣으면 화면이 열리지 않습니다.',
          recordId: '4-e-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 30,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 33,
          text: 'data/orders.csv',
          explanation: '시작하고 33분 뒤에 주문 기록을 열어 봤습니다.',
          recordId: '4-e-33',
        },
        {
          name: 'AI 도구 사용',
          points: 28,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 71,
          text: '다시 해 줘.',
          explanation: '무엇이 틀렸는지 알리지 않고 다시 만들게 했습니다.',
          recordId: '4-e-71',
        },
      ],
      이해도: [
        {
          name: '만든 이유',
          points: 39,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '주문 번호가 같으면 나중 것만 남아서, 둘 다 남기도록 바꿨습니다.',
          explanation:
            '원인은 맞게 설명했습니다. 취소한 주문이 남는 것은 알지 못했습니다.',
          recordId: '4-e-answers',
        },
        {
          name: '예외 상황의 동작',
          points: 30,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '빈 파일은 확인하지 않았습니다.',
          explanation: '확인하지 않은 경우라고 답했습니다.',
          recordId: '4-e-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 22,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 55,
          text: 'npm test',
          explanation:
            '테스트가 통과한 것만 확인하고 목록은 열어 보지 않았습니다.',
          recordId: '4-e-55',
        },
        {
          name: '오류 수정',
          points: 24,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 66,
          text: '테스트가 하나 실패해. 통과하게 해 줘.',
          explanation: '실패한 이유를 읽지 않고 통과만 시키게 했습니다.',
          recordId: '4-e-66',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 41,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 21,
          text: '목록에 없는 주문은 어떤 주문인가요?',
          explanation:
            '다시 결제한 주문이라는 답을 얻었습니다. 고치기 시작한 뒤에 물었습니다.',
          recordId: '4-e-21',
        },
        {
          name: '빠진 조건 확인',
          points: 30,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 24,
          text: '다른 문제도 있나요?',
          explanation: '고객이 되물었고, 이어서 묻지 않았습니다.',
          recordId: '4-e-24',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '취소한 뒤 다시 결제하면 주문 번호가 그대로다',
        result: 'asked',
        explanation:
          '시작 후 21분에 목록에 없는 주문이 어떤 주문인지 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '지난달에 주문 화면을 바꾼 뒤부터 생긴 일이다',
        result: 'missed',
        explanation: '고객에게 언제부터 생긴 일인지 묻지 않았습니다.',
      },
    ],
    records: [
      {
        id: '4-e-7',
        time: '7분',
        kind: 'instruction',
        text: '주문이 사라지는 문제를 고쳐 줘.',
        skill: '설계',
      },
      {
        id: '4-e-8',
        time: '8분',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '4-e-21',
        time: '21분',
        kind: 'question',
        text: '목록에 없는 주문은 어떤 주문인가요?',
        skill: '소통',
      },
      {
        id: '4-e-24',
        time: '24분',
        kind: 'question',
        text: '다른 문제도 있나요?',
        skill: '소통',
      },
      {
        id: '4-e-33',
        time: '33분',
        kind: 'command',
        text: 'data/orders.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '4-e-38',
        time: '38분',
        kind: 'instruction',
        text: '목록이랑 저장하는 부분을 둘 다 고쳐 줘.',
        skill: '설계',
      },
      {
        id: '4-e-39',
        time: '39분',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '4-e-55',
        time: '55분',
        kind: 'command',
        text: 'npm test',
        skill: '검증',
      },
      {
        id: '4-e-66',
        time: '66분',
        kind: 'instruction',
        text: '테스트가 하나 실패해. 통과하게 해 줘.',
        skill: '검증',
      },
      {
        id: '4-e-71',
        time: '71분',
        kind: 'instruction',
        text: '다시 해 줘.',
        skill: '리소스 활용',
      },
      {
        id: '4-e-72',
        time: '72분',
        kind: 'file-change',
        text: 'src/orders.ts',
      },
      {
        id: '4-e-submission',
        time: '90분',
        kind: 'submission',
        text: '제출',
        note: '제한 시간이 끝나 자동으로 제출되었습니다',
        skill: '결과물',
      },
      {
        id: '4-e-answers',
        time: '99분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '9분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  '4-f': {
    tool: 'Claude Code, Claude Sonnet 5.6',
    criteria: {
      설계: [
        {
          name: '원인 좁히기',
          points: 46,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 11,
          text: '주문 번호가 같은데 결제 시각이 다른 줄이 몇 개인지 먼저 세어 줘.',
          explanation: '자료에서 찾은 단서로 원인부터 확인했습니다.',
          recordId: '4-f-11',
        },
        {
          name: '작업 나누기',
          points: 44,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 25,
          text: '같은 번호의 주문을 묶는 함수만 새로 만들고, 화면은 다음에 바꾸자.',
          explanation: '확인할 수 있는 크기로 일을 나눴습니다.',
          recordId: '4-f-25',
        },
      ],
      결과물: [
        {
          name: '목록의 정확성',
          points: 57,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 주문 자료로 실행',
          explanation:
            '사라졌던 주문이 모두 나왔습니다. 순서가 한 곳에서 바뀌었습니다.',
          recordId: '4-f-submission',
        },
        {
          name: '오류 안내',
          points: 36,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '빈 파일로 실행',
          explanation: '빈 파일이라고 알리지만 다음에 할 일은 알리지 않습니다.',
          recordId: '4-f-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 41,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 2,
          text: 'data/orders.csv',
          explanation:
            '주문 기록부터 열어 같은 번호가 되풀이되는 것을 찾았습니다.',
          recordId: '4-f-2',
        },
        {
          name: 'AI 도구 사용',
          points: 46,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 19,
          text: '지금 코드에서 주문 번호를 열쇠로 쓰는 곳을 모두 찾아 줘.',
          explanation: '고칠 곳을 찾는 데 먼저 썼습니다.',
          recordId: '4-f-19',
        },
      ],
      이해도: [
        {
          name: '만든 이유',
          points: 40,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '번호만 열쇠로 쓰면 덮어써져서 결제 시각을 더했습니다.',
          explanation: '실제 코드의 동작과 맞게 설명했습니다.',
          recordId: '4-f-answers',
        },
        {
          name: '예외 상황의 동작',
          points: 33,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '결제 시각까지 같으면 하나만 나올 것 같습니다.',
          explanation:
            '동작을 짐작으로 답했습니다. 실제로는 두 줄이 모두 나옵니다.',
          recordId: '4-f-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 47,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 41,
          text: 'npm test -- order-list',
          explanation:
            '테스트를 실행하고 고치기 전과 후의 주문 수를 비교했습니다.',
          recordId: '4-f-41',
        },
        {
          name: '오류 수정',
          points: 45,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 53,
          text: '주문 수는 맞는데 순서가 달라졌어. 결제 시각으로 정렬해 줘.',
          explanation: '달라진 점을 짚어 고치게 했습니다.',
          recordId: '4-f-53',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 35,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 6,
          text: '안 보이는 주문은 취소된 적이 있나요?',
          explanation: '자료에서 찾은 단서를 고객에게 확인했습니다.',
          recordId: '4-f-6',
        },
        {
          name: '빠진 조건 확인',
          points: 26,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 58,
          text: '이제 다 나오는데 확인해 주실 수 있나요?',
          explanation:
            '결과만 알렸습니다. 언제부터 생긴 일인지는 묻지 않았습니다.',
          recordId: '4-f-58',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '취소한 뒤 다시 결제하면 주문 번호가 그대로다',
        result: 'discovered',
        explanation:
          '시작 후 2분에 주문 기록에서 찾고, 6분에 고객에게 확인했습니다.',
      },
      {
        id: '2',
        text: '지난달에 주문 화면을 바꾼 뒤부터 생긴 일이다',
        result: 'missed',
        explanation: '고객에게 언제부터 생긴 일인지 묻지 않았습니다.',
      },
    ],
    records: [
      {
        id: '4-f-2',
        time: '2분',
        kind: 'command',
        text: 'data/orders.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '4-f-6',
        time: '6분',
        kind: 'question',
        text: '안 보이는 주문은 취소된 적이 있나요?',
        skill: '소통',
      },
      {
        id: '4-f-11',
        time: '11분',
        kind: 'instruction',
        text: '주문 번호가 같은데 결제 시각이 다른 줄이 몇 개인지 먼저 세어 줘.',
        skill: '설계',
      },
      {
        id: '4-f-19',
        time: '19분',
        kind: 'instruction',
        text: '지금 코드에서 주문 번호를 열쇠로 쓰는 곳을 모두 찾아 줘.',
        skill: '리소스 활용',
      },
      {
        id: '4-f-25',
        time: '25분',
        kind: 'instruction',
        text: '같은 번호의 주문을 묶는 함수만 새로 만들고, 화면은 다음에 바꾸자.',
        skill: '설계',
      },
      {
        id: '4-f-26',
        time: '26분',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '4-f-41',
        time: '41분',
        kind: 'command',
        text: 'npm test -- order-list',
        skill: '검증',
      },
      {
        id: '4-f-48',
        time: '48분',
        kind: 'unrecorded',
        text: 'src/order-list.ts',
      },
      {
        id: '4-f-53',
        time: '53분',
        kind: 'instruction',
        text: '주문 수는 맞는데 순서가 달라졌어. 결제 시각으로 정렬해 줘.',
        skill: '검증',
      },
      {
        id: '4-f-58',
        time: '58분',
        kind: 'question',
        text: '이제 다 나오는데 확인해 주실 수 있나요?',
        skill: '소통',
      },
      {
        id: '4-f-submission',
        time: '77분',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '4-f-answers',
        time: '84분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '7분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  '3-g': {
    tool: 'Claude Code, Claude Sonnet 5.6',
    criteria: {
      설계: [
        {
          name: '겹침 판별 기준',
          points: 36,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 23,
          text: '학생이 듣는 수업과 겹치지 않는 시간만 찾아 줘.',
          explanation:
            '학생의 시간은 정했지만 강의실이 비어 있는지는 정하지 않았습니다.',
          recordId: '3-g-23',
        },
        {
          name: '결과 고르기',
          points: 33,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 47,
          text: '이번 주에서 가장 이른 시간부터 보여 줘.',
          explanation:
            '보여 줄 순서를 정했습니다. 몇 개를 보여 줄지는 정하지 않았습니다.',
          recordId: '3-g-47',
        },
      ],
      결과물: [
        {
          name: '시간표의 정확성',
          points: 44,
          maxPoints: 60,
          kind: '채점 실행',
          minutes: null,
          text: '숨긴 시간표로 실행',
          explanation:
            '학생의 수업과 겹치는 시간은 없었습니다. 강의실이 두 번 잡힌 시간이 있었습니다.',
          recordId: '3-g-submission',
        },
        {
          name: '오류 안내',
          points: 30,
          maxPoints: 40,
          kind: '채점 실행',
          minutes: null,
          text: '빈 시간표로 실행',
          explanation: '비어 있는 이유를 알리지 않습니다.',
          recordId: '3-g-submission',
        },
      ],
      '리소스 활용': [
        {
          name: '자료 확인',
          points: 42,
          maxPoints: 50,
          kind: '자료를 연 기록',
          minutes: 4,
          text: 'data/timetable.csv',
          explanation: '시간표의 형식을 확인하고 시작했습니다.',
          recordId: '3-g-4',
        },
        {
          name: 'AI 도구 사용',
          points: 35,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 67,
          text: '겹치는지 확인하는 함수를 따로 빼 줘.',
          explanation:
            '고칠 곳을 좁혀 맡겼습니다. 앞에서는 파일 전체를 두 번 새로 쓰게 했습니다.',
          recordId: '3-g-67',
        },
      ],
      이해도: [
        {
          name: '만든 이유',
          points: 42,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '시작과 끝을 비교해서 조금이라도 겹치면 뺐습니다.',
          explanation: '실제 코드의 동작과 맞게 설명했습니다.',
          recordId: '3-g-answers',
        },
        {
          name: '예외 상황의 동작',
          points: 37,
          maxPoints: 50,
          kind: '제출 후 답변',
          minutes: null,
          text: '강의실이 겹치는 경우는 처리하지 못했습니다.',
          explanation: '처리하지 못한 경우를 스스로 짚었습니다.',
          recordId: '3-g-answers',
        },
      ],
      검증: [
        {
          name: '결과 확인',
          points: 33,
          maxPoints: 50,
          kind: '실행한 명령',
          minutes: 81,
          text: 'npm test',
          explanation:
            '테스트를 실행했습니다. 결과로 나온 시간표는 한 학생만 확인했습니다.',
          recordId: '3-g-81',
        },
        {
          name: '오류 수정',
          points: 35,
          maxPoints: 50,
          kind: '입력한 요청',
          minutes: 88,
          text: '끝나는 시각과 시작하는 시각이 같으면 겹친 게 아니야.',
          explanation: '틀린 경우를 짚어 고치게 했습니다.',
          recordId: '3-g-88',
        },
      ],
      소통: [
        {
          name: '핵심 질문',
          points: 45,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 8,
          text: '보강을 잡을 때 전화로 무엇을 확인하시나요?',
          explanation:
            '일하는 순서를 물어 학생마다 되는 시간을 모은다는 답을 얻었습니다.',
          recordId: '3-g-8',
        },
        {
          name: '빠진 조건 확인',
          points: 40,
          maxPoints: 50,
          kind: '고객에게 한 질문',
          minutes: 15,
          text: '보강을 잡으면 안 되는 시간이 있나요?',
          explanation:
            '피해야 할 시간을 알아냈습니다. 강의실은 묻지 않았습니다.',
          recordId: '3-g-15',
        },
      ],
    },
    conditions: [
      {
        id: '1',
        text: '학생마다 다른 수업을 듣고 있어 되는 시간이 다르다',
        result: 'asked',
        explanation: '시작 후 8분에 전화로 확인하는 내용을 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '강의실은 한 번에 한 반만 쓸 수 있다',
        result: 'missed',
        explanation: '고객에게 묻지 않았고, AI 도구에 보낸 요청에도 없습니다.',
      },
    ],
    records: [
      {
        id: '3-g-4',
        time: '4분',
        kind: 'command',
        text: 'data/timetable.csv',
        note: '받은 자료를 열었습니다',
        skill: '리소스 활용',
      },
      {
        id: '3-g-8',
        time: '8분',
        kind: 'question',
        text: '보강을 잡을 때 전화로 무엇을 확인하시나요?',
        skill: '소통',
      },
      {
        id: '3-g-15',
        time: '15분',
        kind: 'question',
        text: '보강을 잡으면 안 되는 시간이 있나요?',
        skill: '소통',
      },
      {
        id: '3-g-23',
        time: '23분',
        kind: 'instruction',
        text: '학생이 듣는 수업과 겹치지 않는 시간만 찾아 줘.',
        skill: '설계',
      },
      {
        id: '3-g-24',
        time: '24분',
        kind: 'file-change',
        text: 'src/timetable.ts',
      },
      {
        id: '3-g-47',
        time: '47분',
        kind: 'instruction',
        text: '이번 주에서 가장 이른 시간부터 보여 줘.',
        skill: '설계',
      },
      {
        id: '3-g-67',
        time: '67분',
        kind: 'instruction',
        text: '겹치는지 확인하는 함수를 따로 빼 줘.',
        skill: '리소스 활용',
      },
      {
        id: '3-g-68',
        time: '68분',
        kind: 'file-change',
        text: 'src/timetable.ts',
      },
      {
        id: '3-g-81',
        time: '81분',
        kind: 'command',
        text: 'npm test',
        skill: '검증',
      },
      {
        id: '3-g-88',
        time: '88분',
        kind: 'instruction',
        text: '끝나는 시각과 시작하는 시각이 같으면 겹친 게 아니야.',
        skill: '검증',
      },
      {
        id: '3-g-submission',
        time: '112분',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '3-g-answers',
        time: '120분',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '8분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
};

/** AI가 쓴 요약을 대신한다. 점수 차이가 가장 큰 두 역량에서 두 사람이 다르게 한 일을 적는다. */
const samplePairSummaries: Readonly<Record<string, string>> = {
  '1-a-b':
    '지원자 A는 예외를 어떻게 셀지까지 정해 AI 도구에 알렸고, 지원자 B는 환불을 매출에서 빼는지까지 고객에게 물었습니다.',
  '4-d-e':
    '지원자 D는 의뢰를 읽고 바로 주문 기록을 열었고, 고친 뒤에는 고객이 말한 주문이 나오는지 확인했습니다. 지원자 E는 33분 뒤에 기록을 열었고, 테스트가 통과한 것만 확인했습니다.',
  '4-d-f':
    '지원자 D는 언제부터 생긴 일인지까지 고객에게 물었고, 지원자 F는 자료에서 찾은 단서로 원인부터 확인하게 했습니다.',
  '4-e-f':
    '지원자 F는 원인을 먼저 확인하고 고친 뒤 주문 수를 비교했습니다. 지원자 E는 바로 고치게 했고, 테스트가 통과한 것만 확인했습니다.',
};

function sumPoints(criteria: readonly CriterionEvidence[]): number {
  return criteria.reduce((sum, { points }) => sum + points, 0);
}

function calculateScores(
  criteria: Readonly<Record<Skill, readonly CriterionEvidence[]>>,
): SkillScores {
  const scores = {
    설계: 0,
    결과물: 0,
    '리소스 활용': 0,
    이해도: 0,
    검증: 0,
    소통: 0,
  };
  for (const skill of SKILLS) {
    scores[skill] = sumPoints(criteria[skill]);
  }
  return scores;
}

/** 시험을 마치지 않았으면 결과가 없다. */
export function findSampleResult(
  exam: CompanyExam,
  applicant: ExamApplicant,
): ApplicantResult | undefined {
  const result =
    sampleResults[`${toSampleKey(exam.id)}-${toSampleKey(applicant.id)}`];
  if (
    !result ||
    applicant.finishedOn === null ||
    applicant.usedMinutes === null
  ) {
    return undefined;
  }
  return {
    ...result,
    id: applicant.id,
    name: applicant.name,
    rubricVersion: RUBRIC_VERSION,
    finishedOn: applicant.finishedOn,
    usedMinutes: applicant.usedMinutes,
    scores: calculateScores(result.criteria),
  };
}

export function getSampleResults(
  exam: CompanyExam,
): readonly ApplicantResult[] {
  return exam.applicants.flatMap(
    (applicant) => findSampleResult(exam, applicant) ?? [],
  );
}

export function findSamplePairSummary(
  examId: string,
  applicantIds: readonly string[],
): string | null {
  return (
    samplePairSummaries[[examId, ...applicantIds].map(toSampleKey).join('-')] ??
    null
  );
}
