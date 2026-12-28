'use client';

import { useEffect, useState } from 'react';
import type { ProblemDetails } from '../problems/problem';
import { Tabs } from '../ui/tabs';
import type { ActivityRecord } from './evidence-timeline';
import { readAnswers } from './submitted-answers';

interface SubmissionReviewProps {
  readonly problem: ProblemDetails;
  readonly questions: readonly string[];
  readonly chats: readonly ActivityRecord[];
  readonly commands: readonly ActivityRecord[];
}

type ReviewTab = 'answers' | 'problem' | 'chat' | 'cli';

export function SubmissionReview({
  problem,
  questions,
  chats,
  commands,
}: SubmissionReviewProps) {
  const [tab, setTab] = useState<ReviewTab>('answers');
  const [answers, setAnswers] = useState<readonly string[] | null>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let version = 0;
    function refresh() {
      const current = ++version;
      setAnswers(undefined);
      setUnavailable(false);
      void readAnswers(problem.id)
        .then((value) => {
          if (current === version) {
            setAnswers(value);
          }
        })
        .catch(() => {
          if (current === version) {
            setUnavailable(true);
          }
        });
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      version++;
      window.removeEventListener('focus', refresh);
    };
  }, [problem.id]);

  return (
    <section
      aria-label="풀이 상세 기록"
      className="rounded-panel border border-line px-7 pb-6 max-md:px-4"
    >
      <Tabs<ReviewTab>
        label="풀이 상세 기록"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'answers', label: '제출 답안' },
          { value: 'problem', label: '문제 설명' },
          { value: 'chat', label: '고객 채팅', count: chats.length },
          { value: 'cli', label: 'CLI 기록', count: commands.length },
        ]}
      />
      <div className="pt-5">
        {tab === 'answers' &&
          (answers ? (
            <ol className="grid gap-5">
              {questions.map((question, index) => (
                <li key={question}>
                  <h3 className="label-field">
                    {index + 1}. {question}
                  </h3>
                  <p className="mt-1.5 wrap-anywhere whitespace-pre-wrap">
                    {answers[index]?.trim()
                      ? answers[index]
                      : '답변하지 않았습니다.'}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted">
              {unavailable
                ? '저장한 답변을 불러오지 못했습니다.'
                : answers === undefined
                  ? '답변을 확인하고 있습니다.'
                  : '저장된 제출 답안이 없습니다.'}
            </p>
          ))}
        {tab === 'problem' && (
          <>
            <h3 className="label-field">{problem.client}의 요청</h3>
            <p className="mt-2">{problem.request}</p>
            {problem.materials.map((item) => (
              <p key={item.path} className="mt-3">
                <code className="text-cell mr-2">{item.path}</code>
                {item.description}
              </p>
            ))}
          </>
        )}
        {tab === 'chat' && <Records records={chats} />}
        {tab === 'cli' && <Records records={commands} />}
      </div>
    </section>
  );
}

function Records({ records }: { readonly records: readonly ActivityRecord[] }) {
  if (!records.length) {
    return <p className="text-muted">기록이 없습니다.</p>;
  }
  return (
    <ol className="grid gap-5">
      {records.map((record) => (
        <li key={record.id}>
          <h3 className="label-field flex items-center gap-2">
            <time className="text-caption text-muted">{record.time}</time>
            {record.kind === 'question'
              ? '고객에게 질문'
              : record.kind === 'command'
                ? '실행한 명령'
                : 'AI 도구에 지시'}
          </h3>
          <p className="mt-1.5 whitespace-pre-wrap">{record.text}</p>
          {record.note && (
            <p className="mt-2 rounded-control bg-soft px-4 py-3">
              {record.note}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
