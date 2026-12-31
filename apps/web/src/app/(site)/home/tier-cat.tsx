import { IconChevronDown } from '@tabler/icons-react';
import { useState } from 'react';
import type { TriangleScores } from '@/components/report/triangle-scores';
import { skillTier, TIERS } from './practice-visuals';
import styles from './tier-cat.module.css';

function Cat({ stage }: { stage: number }) {
  const royal = stage >= 3;
  const sphinx = stage === 4;
  return (
    <svg className={styles.cat} viewBox="0 0 120 100" aria-hidden="true">
      <ellipse cx="60" cy="93" rx="42" ry="4" fill="#c0a975" opacity=".24" />
      {sphinx &&
        [1, -1].map((side) => (
          <g
            key={side}
            transform={side === 1 ? '' : 'translate(120) scale(-1 1)'}
          >
            <path
              d="M37 63Q15 56 2 33Q-1 59 11 65L5 65Q9 76 21 77L15 79Q24 89 41 86"
              fill="#f7bd41"
              stroke="#a6621c"
              strokeWidth="2"
            />
            <path
              d="M8 49Q19 64 33 65M13 67L32 74"
              stroke="#126579"
              strokeWidth="4"
              fill="none"
            />
          </g>
        ))}
      <g className={styles.head}>
        {royal && (
          <g>
            <path
              fill={sphinx ? '#ffcb4c' : '#095958'}
              d="M13 43Q22 14 60 14Q98 14 107 43L99 68L106 90H14L21 68Z"
            />
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                d={`M${15 + i * 1.5} ${46 + i * 11}h${90 - i * 3}`}
                stroke={sphinx ? '#154361' : '#f2b349'}
                strokeWidth="5"
              />
            ))}
          </g>
        )}
        <path
          d="M21 61Q18 37 26 16Q28 11 33 14L48 28Q60 25 72 28L87 14Q92 11 94 16Q102 37 99 61Q96 87 60 87Q24 87 21 61"
          fill="#101112"
        />
        {stage === 1 && (
          <g>
            <path fill="#eb7032" d="M26 71Q6 70 5 82L24 79 12 91 35 83Z" />
            <path fill="#f3843f" d="M24 69Q59 86 96 69L92 81Q60 95 28 81Z" />
            <path
              d="M21 39Q60 26 99 39"
              stroke="#93532f"
              strokeWidth="6"
              fill="none"
            />
            {[44, 76].map((x) => (
              <g key={x} transform={`translate(${x},33)`}>
                <circle
                  r="15"
                  stroke="#c9893d"
                  fill="#1b4144"
                  strokeWidth="4"
                />
                <circle r="10" fill="#59c5c2" />
                <path
                  d="M-8 2L1 -7M-3 6L6 -3"
                  stroke="#caefdd"
                  strokeWidth="3"
                />
              </g>
            ))}
          </g>
        )}
        {stage === 2 && (
          <g transform="rotate(-6 60 37)">
            <path
              d="M59 12V7"
              stroke="#976026"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path d="M24 38Q28 9 60 9Q92 9 96 38" fill="#efc477" />
            <path d="M43 36Q43 10 60 9Q77 10 77 36" fill="#ffe0a1" />
            <path d="M24 29Q60 23 96 29L97 39H23Z" fill="#986039" />
            <path
              d="M9 40Q18 29 60 31Q102 29 111 40Q100 49 61 42Q20 49 9 40"
              fill="#e9ad52"
            />
            <path
              d="M13 39Q60 29 107 39"
              fill="none"
              stroke="#ffdf94"
              strokeWidth="4"
            />
          </g>
        )}
        {royal && (
          <g>
            <path
              d="M19 46Q27 20 60 20Q93 20 101 46Q60 33 19 46"
              fill={sphinx ? '#143e5c' : '#007b6a'}
            />
            <path
              d="M21 40Q60 24 99 40"
              fill="none"
              stroke="#ffce62"
              strokeWidth="6"
            />
            {sphinx && (
              <g>
                <path
                  d="M40 32 34 13 55 24 60 5 65 24 86 13 80 32"
                  fill="#e8a32b"
                />
                <circle
                  cx="60"
                  cy="15"
                  r="11"
                  fill="#ed6240"
                  stroke="#ffd766"
                  strokeWidth="4"
                />
              </g>
            )}
            <path d="m60 17 12 15-12 16-12-16Z" fill="#ffce5e" />
            <path
              d="m60 24 6 8-6 9-6-9Z"
              fill={sphinx ? '#c63827' : '#007467'}
            />
            <path d="M60 24 66 32H60Z" fill="#fff8c9" />
          </g>
        )}
        <g className={styles.eyes}>
          <ellipse cx="46" cy="61" rx="12" ry="13" fill="white" />
          <ellipse cx="74" cy="61" rx="12" ry="13" fill="white" />
          <g className={styles.pupils} fill="#101112">
            <ellipse cx="50" cy="64" rx="5.6" ry="7" />
            <ellipse cx="70" cy="64" rx="5.6" ry="7" />
          </g>
        </g>
        {royal && (
          <path d="M32 77Q60 89 88 77L80 90 60 96 40 90Z" fill="#f9bf48" />
        )}
      </g>
      {[36, 84].map((x) => (
        <g key={x} transform={`translate(${x} 88)`}>
          <path
            d="M-13 1C-14 -15 14 -15 13 1Q13 7 5 6Q0 9 -5 6Q-13 7 -13 1"
            fill="#101112"
          />
          <path
            d="M-5 1V6M5 1V6"
            stroke="#393939"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      ))}
      {sphinx && (
        <path
          className={styles.spark}
          fill="#e8a327"
          d="M11 8Q11 18 19 18Q11 18 11 28Q11 18 3 18Q11 18 11 8M109 15Q109 23 116 23Q109 23 109 31Q109 23 102 23Q109 23 109 15"
        />
      )}
    </svg>
  );
}

export function TierBadge({ scores }: { scores?: TriangleScores }) {
  const rank = skillTier(scores);
  const [preview, setPreview] = useState<number>();
  const active = rank ? TIERS.indexOf(rank.tier) : -1;
  return (
    <details
      className={styles.tier}
      onToggle={(event) => {
        if (!event.currentTarget.open) setPreview(undefined);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}
    >
      <summary
        aria-label={
          rank
            ? rank.tier.name +
              ' 티어, 평균 ' +
              rank.average +
              '점. 성장 단계 보기'
            : '첫 평가 전, 성장 단계 보기'
        }
      >
        <Cat stage={preview ?? active} />
        <span>
          {preview === undefined
            ? (rank?.tier.name ?? '평가 전')
            : TIERS[preview].name}
        </span>
        <IconChevronDown size={14} stroke={2.4} />
      </summary>
      <div className={styles.collection}>
        <div className={styles.caption}>
          <strong>
            {rank
              ? '세 영역 평균 ' + rank.average + '점'
              : '첫 평가를 기다리고 있어요'}
          </strong>
          {rank && (
            <span>
              {rank.next
                ? rank.next.name +
                  '까지 ' +
                  (rank.next.min - rank.average) +
                  '점'
                : '최고 단계'}
            </span>
          )}
        </div>
        <ol onPointerLeave={() => setPreview(undefined)}>
          {TIERS.map(({ name, min }, i) => (
            <li key={name}>
              <button
                type="button"
                aria-current={active === i}
                aria-label={name + ' ' + min + '점 이상 미리 보기'}
                onPointerEnter={() => setPreview(i)}
                onFocus={() => setPreview(i)}
                onClick={() => setPreview(i)}
              >
                <Cat stage={i} />
                <span>{name}</span>
                <small>{min}점</small>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
