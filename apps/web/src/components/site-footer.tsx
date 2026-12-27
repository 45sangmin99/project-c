import styles from './site-footer.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`container text-caption ${styles.content}`}>
        <strong>Sphinx</strong>
        <p>요구사항을 알아내는 것부터 평가하는 AI 코딩 연습장</p>
      </div>
    </footer>
  );
}
