import {
  calculateTotal,
  SKILLS,
  type SkillScores,
  type SkillWeights,
} from '../report/skills';
import { ButtonLink } from '../ui/button';
import { DataTable } from '../ui/data-table';
import tableStyles from '../ui/data-table.module.css';

export interface ApplicantScores {
  readonly id: string;
  readonly name: string;
  readonly tool: string;
  readonly scores: SkillScores;
}

interface ApplicantCompareProps {
  readonly applicants: readonly ApplicantScores[];
  readonly weights: SkillWeights;
}

/** 역량별 점수를 총점보다 앞에 두고, 순위나 합격 추천은 표시하지 않는다. */
export function ApplicantCompare({
  applicants,
  weights,
}: ApplicantCompareProps) {
  return (
    <DataTable caption="지원자 비교">
      <thead>
        <tr>
          <th scope="col">지원자</th>
          {SKILLS.map((skill) => (
            <th key={skill} scope="col" className={tableStyles.number}>
              {skill}
            </th>
          ))}
          <th scope="col" className={tableStyles.number}>
            총점
          </th>
          <th scope="col">
            <span className="visually-hidden">근거</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {applicants.map((applicant) => (
          <tr key={applicant.id}>
            <td>
              <strong>{applicant.name}</strong>
              <small>{applicant.tool}</small>
            </td>
            {SKILLS.map((skill) => (
              <td key={skill} className={tableStyles.number}>
                {applicant.scores[skill]}
              </td>
            ))}
            <td className={tableStyles.number}>
              <strong>{calculateTotal(applicant.scores, weights)}</strong>
            </td>
            <td className={tableStyles.number}>
              <ButtonLink size="small" href={`/reports/${applicant.id}`}>
                근거 보기
              </ButtonLink>
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
