import { useId } from 'react';
import { SKILLS, type SkillScores } from './skills';

// 두 데모 화면의 공통 비교선. 합격 여부를 판정하지 않는다.
export const REFERENCE_SCORE = 60;

function point(index: number, score: number) {
  const angle = (index * Math.PI * 2) / SKILLS.length;
  return {
    x: 180 + Math.round(score * Math.sin(angle) * 9) / 10,
    y: 133 - Math.round(score * Math.cos(angle) * 9) / 10,
  };
}

function polygon(values: SkillScores | number) {
  return SKILLS.map((skill, index) => {
    const { x, y } = point(
      index,
      typeof values === 'number' ? values : values[skill],
    );
    return [x, y].join(',');
  }).join(' ');
}

const baseline = polygon(REFERENCE_SCORE);

interface ResultRadarProps {
  readonly scores: SkillScores;
  readonly showReference?: boolean;
}

export function ResultRadar({
  scores,
  showReference = true,
}: ResultRadarProps) {
  const clip = useId();
  const actual = polygon(scores);
  const description = SKILLS.map(
    (skill) =>
      `${skill} ${scores[skill]}점${showReference && scores[skill] < REFERENCE_SCORE ? ' 기준 미만' : ''}`,
  ).join(', ');

  return (
    <div className="mx-auto w-full max-w-[360px]">
      <svg
        viewBox="0 0 360 272"
        role="img"
        aria-label={description}
        className="block w-full"
      >
        <defs>
          <clipPath id={clip}>
            <polygon points={baseline} />
          </clipPath>
        </defs>
        {(showReference ? [100, 80, 40, 20] : [100, 80, 60, 40, 20]).map(
          (ring) => (
            <polygon
              key={ring}
              points={polygon(ring)}
              fill="none"
              stroke="var(--line)"
            />
          ),
        )}
        {SKILLS.map((skill, i) => {
          const { x, y } = point(i, 100);
          return (
            <line
              key={skill}
              x1={180}
              y1={133}
              x2={x}
              y2={y}
              stroke="var(--divider)"
              strokeDasharray="3 3"
            />
          );
        })}
        {/* 기준선 안에서 실제 점수 다각형이 덮지 않는 부분만 칠한다. */}
        {showReference && (
          <path
            d={`M${baseline}Z M${actual}Z`}
            fill="var(--improve-mark)"
            fillOpacity={0.22}
            fillRule="evenodd"
            clipPath={`url(#${clip})`}
          />
        )}
        <polygon
          points={actual}
          stroke="var(--green)"
          strokeWidth={2.4}
          fill="var(--green)"
          fillOpacity={0.16}
        />
        {showReference && (
          <polygon
            points={baseline}
            stroke="var(--muted)"
            strokeWidth={1.7}
            strokeDasharray="5 4"
            fill="none"
          />
        )}
        {SKILLS.map((skill, index) => {
          const { x, y } = point(index, scores[skill]);
          const label = point(index, 130);
          const labelX = label.x + Math.sign(label.x - 180) * 26;
          return (
            <g key={skill}>
              <circle
                cx={x}
                cy={y}
                r={4.5}
                fill="var(--green)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
              <text
                x={labelX}
                y={label.y}
                textAnchor="middle"
                fontSize={15}
                fontWeight={590}
                fill="var(--body)"
              >
                {skill}
                <tspan
                  x={labelX}
                  dy={17}
                  fontWeight={700}
                  fill={
                    showReference && scores[skill] < REFERENCE_SCORE
                      ? 'var(--improve)'
                      : 'var(--ink)'
                  }
                >
                  {scores[skill]}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>
      {showReference && (
        <div className="text-caption mt-2 flex justify-center gap-5 text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="w-5 border-t-2 border-dashed border-muted" />
            기준선 {REFERENCE_SCORE}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-[3px] bg-(--improve-mark) opacity-30" />
            기준 미만
          </span>
        </div>
      )}
    </div>
  );
}
