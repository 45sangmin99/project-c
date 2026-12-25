'use client';
import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import s from './replay.module.css';

type Props = {
  request: string;
  revision: string;
  before: string;
  after: string;
};
export function Replay({ request, revision, before, after }: Props) {
  const [index, setIndex] = useState(0);
  const steps = [
    {
      title: '문제 정의',
      label: '운영팀에 한 질문',
      quote: '오늘 보신 신고 중에 유독 손이 많이 간 건이 있었나요?',
      result: '오전에 다른 분이 보류하셨는데 저도 처음부터 다시 봤어요.',
      note: '신고가 밀린다는 말에서 출발해 최근 사례를 물었다. 다음 근무자가 이전 조사를 이어갈 수 있게 하는 것을 목표로 정했다.',
    },
    {
      title: '첫 구현',
      label: 'AI에 보낸 요청',
      quote: request,
      result: '메모와 검토 상태는 이 브라우저에 저장됩니다.',
      note: '어떤 기록을 함께 보여줄지는 직접 정했다. AI에는 기록을 연결하고 검토 결과를 저장하는 작업을 맡겼다.',
      app: before,
    },
    {
      title: '원본 대조',
      label: '검증할 가정',
      quote: '신고 건수가 많을수록 먼저 조사해야 할까?',
      result: '신고 86건을 신고자 ID로 다시 세니 4명이었다.',
      note: '목록 첫 항목을 원본과 대조했다. 같은 사람이 반복해서 신고해도 순위가 올라갔다. AI는 지시대로 정렬했지만 내가 정한 기준에 허점이 있었다.',
      app: before,
    },
    {
      title: '기준 수정',
      label: 'AI에 보낸 수정 요청',
      quote: revision,
      result:
        '신고 건수 대신 신고자 수를 표시하고, 신규 송금자 수가 많은 계정부터 보여준다.',
      note: '수정 전후에 어떤 계정이 먼저 나오는지 비교했다. 조사 순서가 바뀌더라도 실제 제재에는 추가 근거가 필요하다.',
      app: after,
    },
    {
      title: '놓친 검증',
      label: '처음 정한 목표',
      quote: '다음 근무자가 이전 조사를 이어갈 수 있는가?',
      result:
        '메모는 작성한 브라우저에만 남았다. 다른 PC에서는 이전 기록을 볼 수 없었다.',
      note: '목록의 숫자와 순서는 확인했지만 교대 상황은 시험하지 않았다. 한 PC에서 메모를 저장하고 다른 PC에서 같은 건을 열어 보는 검증이 필요했다.',
    },
  ];
  const step = steps[index];
  return (
    <main className={'wrap ' + s.page}>
      <a href="/problems">
        <ArrowLeft size={16} /> 연습 문제
      </a>
      <h1>
        게임 어뷰징 조사 도구 <span>시연 풀이</span>
      </h1>
      <div className={s.steps}>
        {steps.map((v, i) => (
          <button
            key={v.title}
            aria-current={i === index ? 'step' : undefined}
            onClick={() => setIndex(i)}
          >
            {i + 1}. {v.title}
          </button>
        ))}
      </div>
      <article aria-live="polite">
        <h2>{step.label}</h2>
        <p>{step.quote}</p>
        <h2>
          {
            [
              '운영팀 답변',
              'AI의 저장 방식 안내',
              '원본 기록',
              '실행 결과',
              '남은 문제',
            ][index]
          }
        </h2>
        <p>
          {step.result}{' '}
          {index === 2 && (
            <a href="/game-ops/reports.csv" download>
              reports.csv ↓
            </a>
          )}
        </p>
        <div className={s.note}>{step.note}</div>
      </article>
      <div className={s.buttons}>
        <button disabled={index === 0} onClick={() => setIndex(index - 1)}>
          이전
        </button>
        {index === steps.length - 1 ? (
          <a className="btn primary" href="/problems/1024">
            직접 풀어보기
          </a>
        ) : (
          <button className="btn primary" onClick={() => setIndex(index + 1)}>
            다음 단계
            <ArrowRight size={18} />
          </button>
        )}
      </div>
      {step.app && (
        <section>
          <h2>{index === 3 ? '수정 후' : '첫 구현'} · 실행 화면</h2>
          <iframe
            key={step.app === after ? 'after' : 'before'}
            title="조사 도구 실행 화면"
            sandbox="allow-scripts"
            srcDoc={step.app}
          />
        </section>
      )}
    </main>
  );
}
