import { joinClassNames } from '@/lib/class-names';

/** 나란히 놓은 두 지원자 가운데 어느 쪽인지 */
export type ApplicantSide = 'first' | 'second';

interface ApplicantMarkProps {
  readonly side: ApplicantSide;
  readonly name: string;
  readonly size?: number;
}

/** 이름의 끝 글자를 적는다. 채운 원과 테두리만 있는 네모라서 색을 못 봐도 구분된다. */
export function ApplicantMark({ side, name, size = 22 }: ApplicantMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={joinClassNames(
        'grid shrink-0 place-items-center border-2 leading-none font-[760] tracking-normal',
        side === 'first'
          ? 'rounded-round border-blue-hover bg-blue-hover text-on-fill'
          : 'rounded-small border-ink bg-surface text-ink',
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.54) }}
    >
      {getShortName(name)}
    </span>
  );
}

/** 예: 지원자 A → A */
export function getShortName(name: string): string {
  return name.slice(-1);
}
