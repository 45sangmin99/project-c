import type { ComponentProps, ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import styles from './fields.module.css';

export function TextInput({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input className={joinClassNames(styles.control, className)} {...props} />
  );
}

export function TextArea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={joinClassNames(styles.control, className)}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select className={joinClassNames(styles.control, className)} {...props} />
  );
}

export function FormLayout(props: Omit<ComponentProps<'form'>, 'className'>) {
  return <form className={styles.form} {...props} />;
}

interface FieldRowProps {
  readonly children: ReactNode;
}

/** 짧은 값 두 개를 나란히 놓는다. */
export function FieldRow({ children }: FieldRowProps) {
  return <div className={styles.row}>{children}</div>;
}

interface FieldProps {
  readonly label: string;
  readonly children: ReactNode;
}

/** 이름이 입력 칸 하나를 감싼다. */
export function Field({ label, children }: FieldProps) {
  return (
    <label className={styles.field}>
      <span className="label-field">{label}</span>
      {children}
    </label>
  );
}
