'use client';

import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import { useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Button } from '../ui/button';
import { TextArea } from '../ui/fields';
import { Icon } from '../ui/icon';

const RULES = [
  {
    title: '보지 않고 답합니다',
    description:
      '제출한 코드와 앱, 고객과 나눈 대화는 이 화면에 나오지 않습니다.',
  },
  {
    title: 'AI 없이 답합니다',
    description: '작업 공간의 AI는 꺼졌습니다.',
  },
  {
    title: '제출하기 전까지 고칠 수 있습니다',
    description:
      '시간이 끝나면 그때까지 쓴 답변으로 제출됩니다. 제출한 뒤에는 바꿀 수 없습니다.',
  },
];

function isAnswered(answer: string): boolean {
  return answer.trim() !== '';
}

function describeUnanswered(answers: readonly string[]): string {
  const numbers = answers.flatMap((answer, index) =>
    isAnswered(answer) ? [] : [`${index + 1}번`],
  );
  return numbers.length === 0
    ? '모든 질문에 답했습니다.'
    : `${numbers.join(', ')}은 아직 답하지 않았습니다.`;
}

interface PostQuestionsProps {
  readonly questions: readonly string[];
  /** 답의 순서는 questions와 같다. 답하지 않은 질문은 빈 문자열이다. */
  readonly answers: readonly string[];
  readonly initialCurrent?: number;
  readonly onChange: (answers: readonly string[], current: number) => void;
  readonly onSubmit: () => void;
}

/**
 * 이해도를 확인하는 질문. 힌트가 되는 코드와 대화는 보여 주지 않는다.
 * 공통 질문과 코드에 관한 질문도 구분하지 않고 번호만 보여 준다.
 */
export function PostQuestions({
  questions,
  answers,
  initialCurrent = 0,
  onChange,
  onSubmit,
}: PostQuestionsProps) {
  const [current, setCurrent] = useState(initialCurrent);
  const [hasMoved, setHasMoved] = useState(false);

  function select(index: number): void {
    setCurrent(index);
    onChange(answers, index);
    setHasMoved(true);
  }

  return (
    <div className="grid grid-cols-[minmax(0,30%)_minmax(0,1fr)] items-start gap-x-24 gap-y-8 max-lg:grid-cols-1">
      <div>
        <h2 className="title-page">제출한 결과물에 대한 질문</h2>
        <p className="mt-1.5 mb-6.5 leading-[1.7]">
          10분 동안 {questions.length}개의 질문에 답합니다. 답변은 이해도 평가에
          쓰입니다.
        </p>
        <ul className="divide-y divide-line border-t border-b border-t-ink border-b-line">
          {RULES.map(({ title, description }) => (
            <li key={title} className="py-4">
              <h3 className="label-field">{title}</h3>
              <p className="text-chat mt-0.5">{description}</p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <ol className="divide-y divide-line border-t border-b border-t-ink border-b-line">
          {questions.map((question, index) => (
            <Question
              key={question}
              number={index + 1}
              question={question}
              answer={answers[index]}
              isCurrent={index === current}
              shouldFocus={hasMoved}
              onSelect={() => select(index)}
              onChange={(answer) =>
                onChange(answers.with(index, answer), index)
              }
              onPrevious={index > 0 ? () => select(index - 1) : undefined}
              onNext={
                index < questions.length - 1
                  ? () => select(index + 1)
                  : undefined
              }
            />
          ))}
        </ol>
        <div className="mt-6.5 flex flex-wrap items-center justify-between gap-x-7 gap-y-4">
          <p className="text-chat font-semibold text-ink">
            {describeUnanswered(answers)}
          </p>
          <Button
            variant="primary"
            size="large"
            onClick={onSubmit}
            className="max-md:w-full"
          >
            답변 제출하기
          </Button>
        </div>
      </div>
    </div>
  );
}

interface QuestionProps {
  readonly number: number;
  readonly question: string;
  readonly answer: string;
  readonly isCurrent: boolean;
  /** 처음 화면을 열 때는 초점을 옮기지 않는다. */
  readonly shouldFocus: boolean;
  readonly onSelect: () => void;
  readonly onChange: (answer: string) => void;
  readonly onPrevious?: () => void;
  readonly onNext?: () => void;
}

function Question({
  number,
  question,
  answer,
  isCurrent,
  shouldFocus,
  onSelect,
  onChange,
  onPrevious,
  onNext,
}: QuestionProps) {
  const isDone = isAnswered(answer);
  const titleId = `question-${number}`;

  if (!isCurrent) {
    return (
      <li>
        <button
          type="button"
          onClick={onSelect}
          className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4 py-4 text-start max-md:gap-x-3"
        >
          <QuestionNumber
            number={number}
            className={isDone ? 'bg-(--done-bg) text-ink' : 'bg-soft'}
          />
          <span className="min-w-0 pt-0.5">
            <span className="label-row block text-ink group-hover:text-blue-hover">
              {question}
            </span>
            {isDone && (
              <span className="text-chat mt-1 block whitespace-pre-line">
                {answer}
              </span>
            )}
          </span>
          <span
            className={joinClassNames(
              'text-cell pt-1 font-medium',
              isDone && 'text-pass-ink',
            )}
          >
            {isDone ? '답함' : '답하기 전'}
          </span>
        </button>
      </li>
    );
  }
  return (
    <li aria-current="step" className="pt-6 pb-6.5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 max-md:gap-x-3">
        <QuestionNumber
          number={number}
          className="mt-0.5 bg-blue-hover text-on-fill"
        />
        <h3 id={titleId} className="title-list">
          {question}
        </h3>
      </div>
      <div className="mt-4 ps-11 max-lg:ps-0">
        <TextArea
          // 이동 버튼이 사라지면서 잃은 초점을 새 답변 칸으로 옮긴다.
          autoFocus={shouldFocus}
          rows={6}
          aria-labelledby={titleId}
          placeholder="답변을 적어 주세요"
          value={answer}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {onPrevious && (
            <Button onClick={onPrevious}>
              <Icon icon={IconArrowLeft} size={16} />
              이전 질문
            </Button>
          )}
          {onNext && (
            <Button onClick={onNext}>
              다음 질문
              <Icon icon={IconArrowRight} size={16} />
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

interface QuestionNumberProps {
  readonly number: number;
  readonly className: string;
}

function QuestionNumber({ number, className }: QuestionNumberProps) {
  return (
    <span
      className={joinClassNames(
        'grid size-7 place-items-center rounded-control text-cell font-bold tabular-nums',
        className,
      )}
    >
      {number}
    </span>
  );
}
