interface BrandMarkProps {
  readonly size?: number;
}

export function BrandMark({ size = 34 }: BrandMarkProps) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <rect width="40" height="40" rx="5" fill="var(--mark-blue)" />
      <path
        d="M9.6 12.1 18 20l-8.4 7.9M21.7 28H31"
        fill="none"
        stroke="var(--on-fill)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28.1 6.7q.8 5 5.5 5.6-4.7.9-5.5 5.6-.7-4.7-5.6-5.6 4.9-.6 5.6-5.6"
        fill="var(--on-fill)"
      />
    </svg>
  );
}
