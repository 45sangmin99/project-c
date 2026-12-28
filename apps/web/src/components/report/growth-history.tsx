import { Fragment } from 'react';
import { DataTable } from '../ui/data-table';
import tableStyles from '../ui/data-table.module.css';
import { SKILLS, type SkillScores } from './skills';

export interface PastAttempt {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly rubricVersion: number;
  readonly scores: SkillScores;
}

interface GrowthHistoryProps {
  /** 최근 응시가 맨 앞에 온다. */
  readonly attempts: readonly PastAttempt[];
}

/** 채점 기준 버전이 다른 점수를 하나의 추세로 잇지 않도록 바뀐 곳에 구분 줄을 넣는다. */
export function GrowthHistory({ attempts }: GrowthHistoryProps) {
  return (
    <DataTable caption="성장 이력">
      <thead>
        <tr>
          <th scope="col">응시</th>
          {SKILLS.map((skill) => (
            <th key={skill} scope="col" className={tableStyles.number}>
              {skill}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {attempts.map((attempt, index) => {
          const newer = attempts[index - 1];
          return (
            <Fragment key={attempt.id}>
              {newer && newer.rubricVersion !== attempt.rubricVersion && (
                <tr>
                  <td colSpan={7} className={tableStyles.divider}>
                    아래 응시는 이전 채점 기준(버전 {attempt.rubricVersion}
                    )으로 채점했습니다. 위의 점수와 바로 비교하기 어렵습니다.
                  </td>
                </tr>
              )}
              <tr>
                <td>
                  <strong>{attempt.title}</strong>
                  <small>{attempt.date}</small>
                </td>
                {SKILLS.map((skill) => (
                  <td key={skill} className={tableStyles.number}>
                    {attempt.scores[skill]}
                  </td>
                ))}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </DataTable>
  );
}
