import styles from './typing-dots.module.css';

/** 답을 기다리는 동안 차례로 튀어 오르는 점 세 개. 화면 낭독기에는 글로 알린다. */
export function TypingDots({ isSlow }: { readonly isSlow: boolean }) {
  return (
    <>
      <span className={styles.dots} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {isSlow ? (
        <span className={styles.note}>평소보다 오래 걸리고 있어요</span>
      ) : (
        <span className="visually-hidden">답변을 준비하고 있어요.</span>
      )}
    </>
  );
}
