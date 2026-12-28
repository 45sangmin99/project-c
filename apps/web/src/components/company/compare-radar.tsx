import { SKILLS } from '../report/skills';
import { getShortName } from './applicant-mark';
import type { ApplicantPair } from './applicant-result';

const WIDTH = 404;
const HEIGHT = 372;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2 + 4;
const RADIUS = 128;
const RINGS = [100, 80, 60, 40, 20];
const SQUARE_SIZE = 8;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** 0점은 가운데, 100점은 바깥 꼭짓점이다. */
function locate(skillIndex: number, score: number): Point {
  const angle = (skillIndex / SKILLS.length) * 2 * Math.PI - Math.PI / 2;
  const distance = (RADIUS * score) / 100;
  // 서버와 브라우저의 소수 끝자리가 달라 화면이 어긋나지 않도록 반올림한다.
  return {
    x: Math.round((CENTER_X + distance * Math.cos(angle)) * 10) / 10,
    y: Math.round((CENTER_Y + distance * Math.sin(angle)) * 10) / 10,
  };
}

function toPolygon(points: readonly Point[]): string {
  return points.map(({ x, y }) => `${x},${y}`).join(' ');
}

interface LabelPosition extends Point {
  readonly anchor: 'start' | 'middle' | 'end';
}

/** 역량 이름의 첫 줄 위치. 점수는 20 아래에 적는다. */
function locateLabel(skillIndex: number): LabelPosition {
  const { x, y } = locate(skillIndex, 100);
  if (skillIndex === 0) {
    return { x, y: y - 31, anchor: 'middle' };
  }
  if (skillIndex === SKILLS.length / 2) {
    return { x, y: y + 24, anchor: 'middle' };
  }
  return x > CENTER_X
    ? { x: x + 14, y: y - 4, anchor: 'start' }
    : { x: x - 14, y: y - 4, anchor: 'end' };
}

interface CompareRadarProps {
  readonly pair: ApplicantPair;
}

/** 두 사람을 겹쳐 그린다. 첫 사람은 실선과 원, 둘째 사람은 점선과 네모다. */
export function CompareRadar({ pair }: CompareRadarProps) {
  const [first, second] = pair;
  const firstPoints = SKILLS.map((skill, i) => locate(i, first.scores[skill]));
  const secondPoints = SKILLS.map((skill, i) =>
    locate(i, second.scores[skill]),
  );
  const description = SKILLS.map(
    (skill) =>
      `${skill} ${first.name} ${first.scores[skill]}점, ${second.name} ${second.scores[skill]}점`,
  ).join('. ');
  return (
    <svg
      role="img"
      aria-label={`두 지원자의 역량별 점수. ${description}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="mx-auto block w-full max-w-[460px] overflow-visible"
    >
      {RINGS.map((score, index) => (
        <polygon
          key={score}
          points={toPolygon(SKILLS.map((_, i) => locate(i, score)))}
          className={
            index % 2 === 0
              ? 'fill-(--chart-band) stroke-(--chart-line)'
              : 'fill-surface stroke-(--chart-line)'
          }
        />
      ))}
      {SKILLS.map((skill, index) => {
        const { x, y } = locate(index, 100);
        return (
          <path
            key={skill}
            d={`M${CENTER_X} ${CENTER_Y}L${x} ${y}`}
            className="stroke-(--chart-line)"
          />
        );
      })}
      <polygon
        points={toPolygon(firstPoints)}
        strokeWidth="2.25"
        strokeLinejoin="round"
        fillOpacity="0.1"
        className="fill-blue stroke-blue"
      />
      <polygon
        points={toPolygon(secondPoints)}
        strokeWidth="2"
        strokeDasharray="6 4"
        strokeLinejoin="round"
        className="fill-none stroke-ink"
      />
      {firstPoints.map(({ x, y }, index) => (
        <circle
          key={SKILLS[index]}
          cx={x}
          cy={y}
          r="4.5"
          className="fill-blue"
        />
      ))}
      {secondPoints.map(({ x, y }, index) => (
        <rect
          key={SKILLS[index]}
          x={x - SQUARE_SIZE / 2}
          y={y - SQUARE_SIZE / 2}
          width={SQUARE_SIZE}
          height={SQUARE_SIZE}
          strokeWidth="2"
          className="fill-surface stroke-ink"
        />
      ))}
      {SKILLS.map((skill, index) => {
        const { x, y, anchor } = locateLabel(index);
        return (
          <text key={skill} textAnchor={anchor} fontSize="14">
            <tspan x={x} y={y} className="fill-body font-medium">
              {skill}
            </tspan>
            <tspan x={x} y={y + 20} className="fill-ink font-bold">
              {`${getShortName(first.name)} ${first.scores[skill]}, ${getShortName(second.name)} ${second.scores[skill]}`}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}
