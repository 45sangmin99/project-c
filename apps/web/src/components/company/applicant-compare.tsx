import {
  calculateTotal,
  SKILLS,
  type SkillScores,
  type SkillWeights,
} from '../report/skills';
import { joinClassNames } from '@/lib/class-names';
import { ApplicantMark } from './applicant-mark';

/** 좁은 화면에서는 이름과 총점을 한 줄에 두고 막대를 그 아래에 놓아 총점이 가려지지 않게 한다. */
const ROW_CLASS_NAME =
  'grid grid-cols-[128px_minmax(0,1fr)_92px] gap-[18px] max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-y-2';
const BARS_CLASS_NAME = 'max-lg:col-span-2 max-lg:row-start-2';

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

/** 칸의 너비로 비중을, 칠한 길이로 점수를 보여 준다. 순위나 합격 추천은 표시하지 않는다. */
export function ApplicantCompare({
  applicants,
  weights,
}: ApplicantCompareProps) {
  const skills = SKILLS.filter((skill) => weights[skill] > 0);
  const columns = {
    gridTemplateColumns: skills
      .map((skill) => `minmax(0, ${weights[skill]}fr)`)
      .join(' '),
  };
  return (
    <div className="border-t border-b border-t-ink border-b-line px-4 pt-3.5 pb-2.5 tabular-nums max-md:px-0">
      <div
        className={joinClassNames(
          ROW_CLASS_NAME,
          'text-caption items-end leading-[1.4]',
        )}
      >
        <span>평가 비중</span>
        <ul
          className={joinClassNames(
            'grid gap-[3px] max-lg:flex max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-0.5',
            BARS_CLASS_NAME,
          )}
          style={columns}
        >
          {skills.map((skill) => (
            <li
              key={skill}
              className="flex min-w-0 flex-col justify-end max-lg:flex-row max-lg:gap-1"
            >
              {skill}{' '}
              <strong className="font-bold text-ink">{weights[skill]}%</strong>
            </li>
          ))}
        </ul>
        <span className="text-end">총점</span>
      </div>
      <ul>
        {applicants.map(({ id, name, scores }, index) => (
          <li
            key={id}
            className={joinClassNames(ROW_CLASS_NAME, 'items-center py-[9px]')}
          >
            <span className="flex items-center gap-[9px] font-semibold text-ink">
              <ApplicantMark
                side={index === 0 ? 'first' : 'second'}
                name={name}
              />
              {name}
            </span>
            <span
              aria-hidden="true"
              className={joinClassNames('grid gap-[3px]', BARS_CLASS_NAME)}
              style={columns}
            >
              {skills.map((skill) => (
                <span key={skill} className="block h-[26px] bg-track">
                  <span
                    className={joinClassNames(
                      'block h-full',
                      index === 0 ? 'bg-blue' : 'bg-body',
                    )}
                    style={{ width: `${scores[skill]}%` }}
                  />
                </span>
              ))}
            </span>
            <strong className="number-stat text-end text-ink">
              {calculateTotal(scores, weights)}점
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
