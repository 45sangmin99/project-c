'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Info, RotateCcw } from 'lucide-react';
import { INITIAL, loadLayout, saveLayout } from '../preferences';
import { evaluate, GRADING_NOTE, INITIAL_WORK, QUESTIONS } from '../session';
import { useWork } from '../work-session';
import styles from './analysis.module.css';

function Restart() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { setWork, persist } = useWork();
  const router = useRouter();

  function restart() {
    persist(INITIAL_WORK);
    setWork(INITIAL_WORK);
    try {
      const { preferences } = loadLayout();
      saveLayout(preferences, preferences.startup ?? INITIAL);
    } catch {
      // 창 배치를 저장할 수 없어도 새 풀이를 시작할 수 있다.
    }
    router.replace('/problems/1024');
  }

  return (
    <>
      <button onClick={() => dialogRef.current?.showModal()}>
        <RotateCcw size={16} /> 다시 풀기
      </button>
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby="restart-title"
      >
        <h2 id="restart-title">처음부터 다시 풀까요?</h2>
        <p>
          이 브라우저에 저장된 이번 과제의 대화, 작업물, 답변과 평가 결과를 모두
          지웁니다. 이 작업은 되돌릴 수 없어요.
        </p>
        <footer>
          <button onClick={() => dialogRef.current?.close()}>취소</button>
          <button className={styles.danger} onClick={restart}>
            지우고 다시 풀기
          </button>
        </footer>
      </dialog>
    </>
  );
}

export function Analysis() {
  const { work, isReady, canSave } = useWork();
  if (!isReady) {
    return <p role="status">평가 결과를 불러오고 있어요.</p>;
  }
  if (!work.submitted) {
    return (
      <section className={styles.empty}>
        <h1>
          {canSave
            ? '아직 제출한 풀이가 없어요'
            : '평가 결과를 불러올 수 없어요'}
        </h1>
        <p>
          {canSave
            ? '게임 어뷰징 조사 도구 과제에서 회고 답변을 제출하면 이곳에서 결과를 확인할 수 있어요.'
            : '제출할 때 사용한 브라우저와 저장 공간을 확인해 주세요.'}
        </p>
        <Link href="/problems/1024" className="btn primary">
          문제로 이동 <ArrowRight size={18} />
        </Link>
      </section>
    );
  }

  const grade = evaluate(work);
  return (
    <>
      <div className={styles.heading}>
        <div>
          <p>게임 어뷰징 조사 도구</p>
          <h1>모의 평가 결과</h1>
        </div>
        <div className={styles.actions}>
          <Restart />
          <Link href="/problems/1024">작업물 보기</Link>
          <Link href="/problems/1024/review" className={styles.primary}>
            풀이 사례 보기 <ArrowRight size={16} />
          </Link>
        </div>
      </div>
      {!canSave && (
        <p role="alert" className={styles.warning}>
          브라우저에 결과를 저장하지 못했어요. 새로고침하거나 페이지를 닫으면
          이번 풀이가 사라질 수 있어요.
        </p>
      )}
      <section className={styles.summary} aria-label="항목별 점수 분석">
        <div className={styles.score} data-passed={grade.passed}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="55" />
            <circle
              cx="60"
              cy="60"
              r="55"
              pathLength="100"
              strokeDasharray={grade.score + ' 100'}
            />
          </svg>
          <strong>
            {grade.score}
            <span>점</span>
          </strong>
          <b>{grade.passed ? '통과' : '미통과'}</b>
        </div>
        <div className={styles.parts}>
          {grade.parts.map((part) => (
            <div key={part.item}>
              <h2>{part.item}</h2>
              <span>
                <strong>{part.points}</strong> / {part.max}점
              </span>
              <p>{part.detail}</p>
            </div>
          ))}
        </div>
      </section>
      <p className={styles.note}>
        <Info size={16} />
        {GRADING_NOTE}
      </p>
      <section className={styles.answers}>
        <h2>내 회고 답변</h2>
        {QUESTIONS.map((question, index) => (
          <article key={question}>
            <span>Q{index + 1}</span>
            <h3>{question}</h3>
            <p>
              {work.answers[index]?.trim() ? work.answers[index] : '답변 없음'}
            </p>
          </article>
        ))}
      </section>
    </>
  );
}
