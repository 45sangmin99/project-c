'use client';

import { useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Button } from '../ui/button';
import { TextArea } from '../ui/fields';
import { ActionRow, Panel } from '../ui/layout';
import { CodeView } from './code-view';
import styles from './post-questions.module.css';
import { TimeLeft } from './time-left';

interface PostQuestionsProps {
  readonly questions: readonly string[];
  readonly code: string;
  readonly secondsLeft: number;
  /** 답의 순서는 questions와 같다. 답하지 않은 질문은 빈 문자열이다. */
  readonly onSubmit: (answers: readonly string[]) => void;
}

/** 공통 질문과 코드에 관한 질문을 구분하지 않고 번호만 보여 준다. */
export function PostQuestions({
  questions,
  code,
  secondsLeft,
  onSubmit,
}: PostQuestionsProps) {
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<readonly string[]>(() =>
    questions.map(() => ''),
  );
  const question = questions[current];
  const isLast = current === questions.length - 1;

  return (
    <>
      <div className={styles.heading}>
        <div>
          <h1 className="title-list">제출한 결과물에 대한 질문</h1>
          <p>코드를 보면서 답할 수 있습니다. 작업 공간의 AI는 꺼졌습니다.</p>
        </div>
        <TimeLeft seconds={secondsLeft} />
      </div>
      <div className={styles.columns}>
        <div className={styles.code}>
          <CodeView label="제출한 코드" code={code} />
        </div>
        <Panel>
          <div className={styles.progress}>
            질문 {current + 1} / {questions.length}
            <div className={styles.numbers} role="group" aria-label="질문 번호">
              {answers.map((answer, index) => {
                const isAnswered = answer.trim() !== '';
                return (
                  <button
                    key={index}
                    type="button"
                    className={joinClassNames(isAnswered && styles.answered)}
                    aria-label={`${index + 1}번${isAnswered ? ' 답함' : ''}`}
                    aria-current={index === current ? 'step' : undefined}
                    onClick={() => setCurrent(index)}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
          </div>
          <h2 className={`title-section ${styles.question}`}>{question}</h2>
          <TextArea
            rows={6}
            aria-label="답변"
            placeholder="왜 이렇게 만들었는지 적어 주세요"
            value={answers[current]}
            onChange={(event) =>
              setAnswers(answers.with(current, event.target.value))
            }
          />
          <ActionRow>
            <Button
              disabled={current === 0}
              onClick={() => setCurrent(current - 1)}
            >
              이전
            </Button>
            <Button
              variant="primary"
              onClick={() =>
                isLast ? onSubmit(answers) : setCurrent(current + 1)
              }
            >
              {isLast ? '답변 제출하기' : '다음 질문'}
            </Button>
          </ActionRow>
        </Panel>
      </div>
    </>
  );
}
