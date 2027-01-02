import type { AssessmentSheet } from '@project-c/contracts';
import { ChevronRight, Clock3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandMark } from '../../ui/brand-mark';
import { assessmentLabels } from './assessment-sheet';
import exam from './assessment-solver.module.css';
import styles from './assessment-loading.module.css';

interface ExamInfo {
  readonly title?: string;
  readonly minutes?: number;
  readonly assessment?: AssessmentSheet['assessment'];
}

export function AssessmentFrame({
  title,
  minutes,
  assessment,
  children,
}: ExamInfo & { readonly children: ReactNode }) {
  return (
    <main className={'personal-page ' + styles.page}>
      <header className={exam.top}>
        <div className={exam.brand}>
          <BrandMark size={24} />
          <b>Sphinx</b>
        </div>
        <ChevronRight className={exam.sep} size={17} aria-hidden />
        <span>{assessment ? assessmentLabels[assessment] : 'Sphinx 과제'}</span>
        {title && (
          <>
            <ChevronRight className={exam.sep} size={17} aria-hidden />
            <span className={styles.title}>{title}</span>
          </>
        )}
        {minutes && (
          <span className={exam.time}>
            <Clock3 size={15} aria-hidden />
            제한 시간 {minutes}분
          </span>
        )}
      </header>
      <div className={styles.center}>{children}</div>
    </main>
  );
}

const messages = {
  opening: ['시험지를 준비하고 있어요', '준비가 끝나면 풀이 화면이 열려요.'],
  submitting: [
    '답안을 제출하고 있어요',
    '제출이 끝날 때까지 이 창을 열어 두세요.',
  ],
  checking: ['응시 기록을 확인하고 있어요', '잠시만 기다려 주세요.'],
};

export function AssessmentLoading({
  phase,
  ...info
}: ExamInfo & { readonly phase: keyof typeof messages }) {
  const [heading, hint] = messages[phase];
  return (
    <AssessmentFrame {...info}>
      <div className={styles.loading} role="status" aria-atomic="true">
        <ExamMascot sending={phase !== 'opening'} />
        <h1>{heading}</h1>
        <p>{hint}</p>
        <span className={styles.track} aria-hidden />
      </div>
    </AssessmentFrame>
  );
}

function ExamMascot({ sending }: { readonly sending: boolean }) {
  return (
    <svg
      className={styles.art}
      viewBox="0 -11 260 185"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <ellipse
        cx="130"
        cy="158"
        rx="70"
        ry="5"
        fill="var(--track)"
        stroke="none"
      />
      <g className={styles.glints} stroke="none">
        <path
          d="M49 39q1 11 11 12-10 1-11 12-1-11-11-12 10-1 11-12M202 18q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9"
          fill="var(--accent)"
        />
        <circle cx="189" cy="48" r="3.5" fill="var(--marker)" />
        <circle cx="65" cy="24" r="3.5" fill="var(--green)" />
      </g>
      <g className={sending ? styles.flight : undefined}>
        <image href="/icon.svg" x="83" y="-3" width="94" height="75.2" />
        {sending ? (
          <>
            <path d="M32 102h29m-12 14h22m-5 14h17" stroke="var(--green)" />
            <path
              d="M47 79 225 56 162 146 122 116 94 137 99 100Z"
              fill="white"
            />
            <path d="M99 100 225 56 112 109 94 137Z" fill="var(--marker)" />
            <path d="M112 109 122 116 94 137Z" fill="var(--body)" />
            <path d="M112 109 225 56 162 146Z" fill="var(--accent-soft)" />
            <path d="m145 115 16 11" stroke="var(--accent)" />
          </>
        ) : (
          <>
            <rect
              x="66"
              y="69"
              width="122"
              height="80"
              rx="9"
              transform="rotate(-7 127 109)"
              fill="var(--blue-border)"
            />
            <rect x="73" y="67" width="121" height="83" rx="9" fill="white" />
            <path d="M92 89h31" strokeWidth="5" />
            <path d="M115 108h54m-54 20h35" stroke="#aab89f" strokeWidth="4" />
            <path
              d="m91 107 4 4 8-9m-12 25 4 4 8-9"
              stroke="var(--green)"
              strokeWidth="3.4"
            />
            <g className={styles.pencil}>
              <path
                d="m160 134 5-18 41-43q6-6 12 0t0 12l-42 44Z"
                fill="var(--marker)"
              />
              <path d="m165 116 11 13-16 5Z" fill="var(--paper)" />
              <path d="m200 80 12 12m-17-7 12 12" />
              <path d="m172 117 26-27" stroke="var(--accent)" />
            </g>
          </>
        )}
        <g
          fill="#080908"
          stroke="none"
          transform={sending ? 'rotate(-7 130 68)' : undefined}
        >
          <rect x="89" y="61" width="22" height="15" rx="7.5" />
          <rect x="149" y="61" width="22" height="15" rx="7.5" />
        </g>
      </g>
    </svg>
  );
}
