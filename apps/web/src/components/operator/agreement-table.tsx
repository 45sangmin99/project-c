import { DataTable } from '../ui/data-table';
import tableStyles from '../ui/data-table.module.css';
import { HelperText } from '../ui/layout';
import styles from './agreement-table.module.css';

export interface CriterionAgreement {
  readonly criterion: string;
  /** 백분율 */
  readonly aiAndHuman: number;
  readonly betweenHumans: number;
}

interface AgreementTableProps {
  readonly agreements: readonly CriterionAgreement[];
  readonly submissionCount: number;
  readonly graderCount: number;
}

/** 사람끼리도 갈리는 항목인지 함께 볼 수 있도록 두 값을 나란히 둔다. */
export function AgreementTable({
  agreements,
  submissionCount,
  graderCount,
}: AgreementTableProps) {
  return (
    <>
      <DataTable caption="채점 일치도">
        <thead>
          <tr>
            <th scope="col">항목</th>
            <th scope="col" className={tableStyles.number}>
              AI와 사람
            </th>
            <th scope="col" className={tableStyles.number}>
              사람끼리
            </th>
          </tr>
        </thead>
        <tbody>
          {agreements.map((agreement) => (
            <tr key={agreement.criterion}>
              <td>
                <strong>{agreement.criterion}</strong>
              </td>
              <td className={tableStyles.number}>{agreement.aiAndHuman}%</td>
              <td className={tableStyles.number}>{agreement.betweenHumans}%</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <div className={styles.caption}>
        <HelperText>
          제출물 {submissionCount}개를 채점자 {graderCount}명이 따로
          채점했습니다.
        </HelperText>
      </div>
    </>
  );
}
