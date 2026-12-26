interface PlacementOutlineProps {
  /** 휴대폰을 응시자의 왼쪽에 세우면 모니터가 오른쪽에 나온다. */
  readonly isMirrored: boolean;
}

/** 모니터, 상반신, 손이 들어올 자리. 정확히 겹치지 않아도 세 가지가 모두 보이면 된다. */
export function PlacementOutline({ isMirrored }: PlacementOutlineProps) {
  const flip = (x: number) => (isMirrored ? 160 - x : x);
  return (
    <svg
      viewBox="0 0 160 90"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full text-on-fill"
    >
      <g
        transform={isMirrored ? 'translate(160 0) scale(-1 1)' : undefined}
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 2"
        strokeLinejoin="round"
      >
        <path d="M18 14 L46 19 L46 52 L18 57 Z M32 55 L32 66 M23 67 L42 66" />
        <circle cx="116" cy="22" r="11" />
        <path d="M106 34 C96 37 94 46 95 56 L88 84 M126 33 C138 38 142 52 142 84 M97 44 C90 54 84 60 74 63" />
        <ellipse cx="66" cy="66" rx="13" ry="7" />
      </g>
      <g
        fill="currentColor"
        stroke="var(--ink)"
        strokeWidth="1.6"
        paintOrder="stroke"
        fontSize="6"
        textAnchor="middle"
      >
        <text x={flip(32)} y="38">
          모니터
        </text>
        <text x={flip(118)} y="60">
          상반신
        </text>
        <text x={flip(66)} y="68">
          손
        </text>
      </g>
    </svg>
  );
}
