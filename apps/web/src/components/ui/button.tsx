import Link from 'next/link';
import type { ComponentProps } from 'react';
import { joinClassNames } from '@/lib/class-names';
import styles from './button.module.css';

interface ButtonStyleProps {
  readonly variant?: 'primary' | 'secondary' | 'subtle' | 'danger';
  readonly size?: 'small' | 'medium' | 'large';
}

type ButtonProps = ComponentProps<'button'> & ButtonStyleProps;
type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyleProps;

export function Button({
  variant = 'secondary',
  size = 'medium',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={joinClassNames(
        styles.button,
        styles[variant],
        styles[size],
        className,
      )}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = 'secondary',
  size = 'medium',
  className,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      className={joinClassNames(
        styles.button,
        styles[variant],
        styles[size],
        className,
      )}
      {...props}
    />
  );
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label'> {
  readonly label: string;
  /** 작업 화면처럼 좁은 곳에 쓰는 작은 크기 */
  readonly isCompact?: boolean;
}

export function IconButton({
  label,
  isCompact = false,
  type = 'button',
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={joinClassNames(
        styles.iconButton,
        isCompact && styles.compact,
        className,
      )}
      {...props}
    />
  );
}

export function TextButton({
  type = 'button',
  className,
  ...props
}: ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={joinClassNames(styles.text, className)}
      {...props}
    />
  );
}

export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={joinClassNames(styles.text, className)} {...props} />;
}
