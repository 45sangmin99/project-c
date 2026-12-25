import { joinClassNames } from '@/lib/class-names';
import styles from './score-radar.module.css';
import { SKILLS, type Skill, type SkillScores } from './skills';

const WIDTH = 480;
const HEIGHT = 400;
const RADIUS = 130;
const RINGS = [100, 80, 60, 40, 20];

interface Point {
  readonly x: number;
  readonly y: number;
}

interface LabelPosition extends Point {
  readonly side?: 'left' | 'right';
}

const LABEL_POSITIONS: Readonly<Record<Skill, LabelPosition>> = {
  설계: { x: 240, y: 36 },
  결과물: { x: 366, y: 122, side: 'right' },
  '리소스 활용': { x: 366, y: 278, side: 'right' },
  이해도: { x: 240, y: 364 },
  검증: { x: 114, y: 278, side: 'left' },
  소통: { x: 114, y: 122, side: 'left' },
};

/** 0점은 가운데, 100점은 바깥 꼭짓점이다. */
function locate(skillIndex: number, score: number): Point {
  const angle = (skillIndex / SKILLS.length) * 2 * Math.PI - Math.PI / 2;
  const distance = (RADIUS * score) / 100;
  // 서버와 브라우저의 소수 끝자리가 달라 화면이 어긋나지 않도록 반올림한다.
  return {
    x: Math.round((WIDTH / 2 + distance * Math.cos(angle)) * 10) / 10,
    y: Math.round((HEIGHT / 2 + distance * Math.sin(angle)) * 10) / 10,
  };
}

function toPolygon(points: readonly Point[]): string {
  return points.map(({ x, y }) => `${x},${y}`).join(' ');
}

interface ScoreRadarProps {
  readonly scores: SkillScores;
  /** 개인 결과에서 “개선할 점”과 짝을 이루는 역량 */
  readonly improvement?: Skill;
  readonly selected?: Skill;
  /** 넣으면 역량을 눌러 근거를 고를 수 있다. */
  readonly onSelect?: (skill: Skill) => void;
}

/** 한 차트에는 한 사람만 그린다. 여러 사람은 ApplicantCompare의 표로 비교한다. */
export function ScoreRadar({
  scores,
  improvement,
  selected,
  onSelect,
}: ScoreRadarProps) {
  const points = SKILLS.map((skill, index) => ({
    skill,
    ...locate(index, scores[skill]),
  }));

  return (
    <div className={styles.radar}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {RINGS.map((score, index) => (
          <polygon
            key={score}
            className={index % 2 === 0 ? styles.band : styles.gap}
            points={toPolygon(SKILLS.map((_, i) => locate(i, score)))}
          />
        ))}
        {SKILLS.map((skill, index) => {
          const { x, y } = locate(index, 100);
          return (
            <path
              key={skill}
              className={styles.spoke}
              d={`M${WIDTH / 2} ${HEIGHT / 2}L${x} ${y}`}
            />
          );
        })}
        <polygon className={styles.area} points={toPolygon(points)} />
        {points.map(({ skill, x, y }) => (
          <circle
            key={skill}
            className={joinClassNames(
              styles.dot,
              skill === improvement && styles.lowDot,
            )}
            cx={x}
            cy={y}
            r={skill === selected ? 8 : 6}
          />
        ))}
      </svg>
      <ul>
        {SKILLS.map((skill) => {
          const { x, y, side } = LABEL_POSITIONS[skill];
          const className = joinClassNames(
            styles.label,
            skill === improvement && styles.lowLabel,
          );
          const content = (
            <>
              {skill} <strong>{scores[skill]}</strong>
            </>
          );
          return (
            <li
              key={skill}
              className={side && styles[side]}
              style={{
                left: `${(x / WIDTH) * 100}%`,
                top: `${(y / HEIGHT) * 100}%`,
              }}
            >
              {onSelect ? (
                <button
                  type="button"
                  className={className}
                  aria-pressed={skill === selected}
                  onClick={() => onSelect(skill)}
                >
                  {content}
                </button>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
