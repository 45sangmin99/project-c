import type { ReactNode } from 'react';
import styles from './gallery.module.css';

export interface DemoGroupProps {
  /** 동작한 결과를 화면 아래에 잠깐 보여 준다. */
  readonly notify: (text: string) => void;
}

interface DemoProps {
  readonly name: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Demo({ name, className, children }: DemoProps) {
  return (
    <div className={styles.demo}>
      <h3>{name}</h3>
      <div className={className}>{children}</div>
    </div>
  );
}

interface GroupProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function Group({ title, children }: GroupProps) {
  return (
    <section className={styles.group}>
      <h2 className="title-list">{title}</h2>
      {children}
    </section>
  );
}
