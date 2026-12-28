import { sampleAttempts } from '@/app/sample-attempts';
import { SKILLS, type SkillScores } from '@/components/report/skills';
import styles from './practice-overview.module.css';

const latest = sampleAttempts.find((attempt) => attempt.result)?.result;
// 비교 화면용 가상 점수. 지원자의 실제 합격 여부나 집계값이 아니다.
const exampleUsers: SkillScores = {
  설계: 68,
  결과물: 73,
  '리소스 활용': 61,
  이해도: 70,
  검증: 64,
  소통: 75,
};
const examplePassers: SkillScores = {
  설계: 88,
  결과물: 86,
  '리소스 활용': 83,
  이해도: 92,
  검증: 82,
  소통: 81,
};

function point(index: number, value: number) {
  const angle = (Math.PI * index) / 3;
  return {
    x: 160 + Math.round(Math.sin(angle) * value * 80) / 100,
    y: 111 - Math.round(Math.cos(angle) * value * 80) / 100,
  };
}
function polygon(values: number | SkillScores) {
  return SKILLS.map((skill, i) => {
    const { x, y } = point(
      i,
      typeof values === 'number' ? values : values[skill],
    );
    return [x.toFixed(2), y.toFixed(2)].join(',');
  }).join(' ');
}
function Radar({
  scores,
  users,
  passers,
}: {
  scores?: SkillScores;
  users?: SkillScores;
  passers?: SkillScores;
}) {
  return (
    <svg
      className={styles.radar}
      viewBox="0 0 320 222"
      role="img"
      aria-label={
        scores && users && passers
          ? '내 점수, 사용자 평균, 합격자 평균 순서. ' +
            SKILLS.map(
              (skill) =>
                skill +
                ' ' +
                [scores[skill], users[skill], passers[skill]].join(', '),
            ).join('. ')
          : '평가 전 · ' + SKILLS.join(', ')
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
      {SKILLS.map((skill, i) => {
        const edge = point(i, 100);
        return (
          <line
            key={skill}
            x1="160"
            y1="111"
            x2={edge.x}
            y2={edge.y}
            stroke="#dae4e0"
          />
        );
      })}
      {scores && (
        <polygon
          points={polygon(scores)}
          stroke="#087963"
          strokeWidth="2.3"
          fill="#17b58a"
          fillOpacity=".2"
        />
      )}
      {users && (
        <polygon
          points={polygon(users)}
          fill="none"
          stroke="#627491"
          strokeWidth="2"
          strokeDasharray="3 3"
        />
      )}
      {passers && (
        <polygon
          points={polygon(passers)}
          fill="none"
          stroke="#ce652a"
          strokeWidth="2"
          strokeDasharray="8 4"
        />
      )}
      {SKILLS.map((skill, i) => {
        const { x, y } = point(i, scores ? scores[skill] : 100);
        const label = point(i, 124);
        return (
          <g key={skill}>
            <circle
              cx={x}
              cy={y}
              r={scores ? 3.6 : 2.6}
              fill={scores ? '#087963' : '#fff'}
              stroke={scores ? '#fff' : '#96afa6'}
              strokeWidth="1.4"
            />
            <text
              x={label.x}
              y={label.y + 4}
              textAnchor={i % 3 === 0 ? 'middle' : i < 3 ? 'start' : 'end'}
              fontSize="13"
              fontWeight="600"
              fill="#39423f"
            >
              {skill}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function SkillOverview() {
  return (
    <section className={styles.skills}>
      <div className={styles.heading}>
        <h2>나의 AI 활용 역량</h2>
      </div>
      <Radar
        scores={latest?.scores}
        users={exampleUsers}
        passers={examplePassers}
      />
      <div className={styles.legend}>
        <span>내 점수</span>
        <span>사용자 평균</span>
        <span>합격자 평균</span>
      </div>
    </section>
  );
}
