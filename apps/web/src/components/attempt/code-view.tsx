import styles from './editor.module.css';

interface CodeViewProps {
  readonly label: string;
  readonly code: string;
}

/** 읽기 전용 코드. 편집은 브라우저 IDE가 맡는다. */
export function CodeView({ label, code }: CodeViewProps) {
  const lineNumbers = code.split('\n').map((_, i) => i + 1);
  return (
    <div className={styles.code}>
      <pre className={styles.lines} aria-hidden="true">
        {lineNumbers.join('\n')}
      </pre>
      <pre tabIndex={0} aria-label={label}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
