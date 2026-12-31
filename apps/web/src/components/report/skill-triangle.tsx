import styles from './skill-triangle.module.css';

import { axes, type TriangleScores } from './triangle-scores';
const center = { x: 160, y: 139 };
function point(index: number, value: number) {
  const angle = (-2 * Math.PI * index) / axes.length;
  const distance = (value / 100) * 108;
  return {
    x: center.x + Math.sin(angle) * distance,
    y: center.y - Math.cos(angle) * distance,
  };
}
function polygon(values: number | TriangleScores) {
  return axes
    .map((skill, i) => {
      const { x, y } = point(
        i,
        typeof values === 'number' ? values : values[skill],
      );
      return [x.toFixed(2), y.toFixed(2)].join(',');
    })
    .join(' ');
}
export function SkillRadar({
  scores,
  users,
  animateScores = false,
  showScores = true,
}: {
  scores?: TriangleScores;
  users?: TriangleScores;
  animateScores?: boolean;
  showScores?: boolean;
}) {
  const scoreStyle = {
    stroke: '#087963',
    strokeWidth: 2.3,
    fill: '#17b58a',
    fillOpacity: '.2',
  };
  return (
    <svg
      className={styles.radar}
      viewBox="0 0 320 222"
      role="img"
      aria-label={
        scores && users
          ? '내 점수, 사용자 평균 순서. ' +
            axes
              .map(
                (skill) =>
                  skill + ' ' + [scores[skill], users[skill]].join(', '),
              )
              .join('. ')
          : scores
            ? axes.map((axis) => axis + ' ' + scores[axis] + '점').join(', ')
            : '기술, 의도, 인지 역량표. 아직 평가 점수가 없습니다.'
      }
    >
      {[100, 80, 60, 40, 20].map((v) => (
        <polygon
          key={v}
          points={polygon(v)}
          fill={v === 100 ? '#f8faf9' : 'none'}
          stroke={v === 100 ? '#bfcfc9' : '#dae4e0'}
        />
      ))}
      {axes.map((skill, i) => {
        const edge = point(i, 100);
        return (
          <line
            key={skill}
            x1={center.x}
            y1={center.y}
            x2={edge.x.toFixed(2)}
            y2={edge.y.toFixed(2)}
            stroke="#dae4e0"
          />
        );
      })}
      {scores &&
        (animateScores ? (
          <path d={'M' + polygon(scores) + 'Z'} {...scoreStyle} />
        ) : (
          <polygon points={polygon(scores)} {...scoreStyle} />
        ))}
      {users && (
        <polygon
          points={polygon(users)}
          fill="none"
          stroke="#627491"
          strokeWidth="2"
          strokeDasharray="3 3"
        />
      )}
      {axes.map((skill, i) => {
        const label = point(i, i === 0 ? 117 : 112);
        return (
          <text
            key={skill}
            x={label.x.toFixed(2)}
            y={(label.y + 4).toFixed(2)}
            textAnchor={i === 0 ? 'middle' : i === 1 ? 'end' : 'start'}
            fontSize="13"
            fontWeight="600"
            fill="#39423f"
          >
            {showScores && scores ? skill + ' ' + scores[skill] : skill}
          </text>
        );
      })}
    </svg>
  );
}

export function SkillTriangle({
  scores,
  users,
  animateScores = false,
  showScores = true,
}: {
  scores: TriangleScores;
  users?: TriangleScores;
  animateScores?: boolean;
  showScores?: boolean;
}) {
  return (
    <>
      <SkillRadar
        animateScores={animateScores}
        scores={scores}
        users={users}
        showScores={showScores}
      />
      <div className={styles.legend}>
        <span>내 점수</span>
        {users && <span>사용자 평균</span>}
      </div>
    </>
  );
}
